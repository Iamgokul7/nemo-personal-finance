package com.gokulp.nemo

import android.content.Context
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES30
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.MotionEvent
import android.view.TextureView
import android.view.ViewConfiguration
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

class Nemo3DPackage : ReactPackage {
  @Suppress("DEPRECATION")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = emptyList()
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(Nemo3DViewManager())
}

class Nemo3DViewManager : SimpleViewManager<Nemo3DTextureView>() {
  override fun getName(): String = "Nemo3DView"

  override fun createViewInstance(reactContext: ThemedReactContext): Nemo3DTextureView {
    return Nemo3DTextureView(reactContext)
  }

  @ReactProp(name = "pose")
  fun setPose(view: Nemo3DTextureView, pose: String?) {
    view.setPose(pose ?: "wave")
  }

  @ReactProp(name = "variant")
  fun setVariant(view: Nemo3DTextureView, variant: String?) {
    view.setVariant(variant ?: "hero")
  }

  @ReactProp(name = "voiceState")
  fun setVoiceState(view: Nemo3DTextureView, state: String?) {
    view.setVoiceState(state ?: "idle")
  }

  @ReactProp(name = "rms", defaultFloat = 0f)
  fun setRms(view: Nemo3DTextureView, rms: Float) {
    view.setRms(rms)
  }

  @ReactProp(name = "animated", defaultBoolean = true)
  fun setAnimated(view: Nemo3DTextureView, animated: Boolean) {
    view.setAnimated(animated)
  }

  @ReactProp(name = "interactive", defaultBoolean = true)
  fun setInteractive(view: Nemo3DTextureView, interactive: Boolean) {
    view.setInteractive(interactive)
  }

  @ReactProp(name = "darkMode", defaultBoolean = true)
  fun setDarkMode(view: Nemo3DTextureView, darkMode: Boolean) {
    view.setDarkMode(darkMode)
  }

  override fun onDropViewInstance(view: Nemo3DTextureView) {
    view.releaseRenderer()
    super.onDropViewInstance(view)
  }
}

class Nemo3DTextureView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener {
  @Volatile private var poseCode: Int = 0 // 0=wave,1=jar,2=celebrate,3=think,4=calm,5=empathy
  @Volatile private var variantCode: Int = 0 // 0=hero(Official Mint),1=success(Pearl Mint),2=thinking(Midnight Mint)
  @Volatile private var voiceCode: Int = 0 // 0=idle,1=listening,2=processing,3=speaking,4=error
  @Volatile private var targetRms: Float = 0f
  @Volatile private var animatedFlag: Boolean = true
  @Volatile private var interactiveFlag: Boolean = true
  @Volatile private var darkModeFlag: Boolean = true

  @Volatile private var userYaw: Float = 0f
  @Volatile private var yawVelocity: Float = 0f
  @Volatile private var isDragging: Boolean = false
  @Volatile private var lastTouchUpMs: Long = 0L
  @Volatile private var boingEnergy: Float = 0f
  @Volatile private var dirtyFrame: Boolean = true

  private var downX = 0f
  private var downY = 0f
  private var lastX = 0f
  private var lastMoveTimeMs = 0L
  private var dragStarted = false
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop

  private var renderThread: RenderThread? = null

  init {
    isOpaque = false
    surfaceTextureListener = this
  }

  fun setPose(pose: String) {
    poseCode = when (pose) {
      "jar" -> 1
      "celebrate" -> 2
      "think" -> 3
      "calm" -> 4
      "empathy" -> 5
      else -> 0
    }
    dirtyFrame = true
  }

  fun setVariant(variant: String) {
    variantCode = when (variant) {
      "success" -> 1
      "thinking" -> 2
      else -> 0
    }
    dirtyFrame = true
  }

  fun setVoiceState(state: String) {
    voiceCode = when (state) {
      "listening" -> 1
      "processing" -> 2
      "speaking" -> 3
      "error" -> 4
      else -> 0
    }
    dirtyFrame = true
  }

  fun setRms(rms: Float) {
    targetRms = rms.coerceIn(0f, 1f)
    dirtyFrame = true
  }

  fun setAnimated(animated: Boolean) {
    animatedFlag = animated
    dirtyFrame = true
  }

  fun setInteractive(interactive: Boolean) {
    interactiveFlag = interactive
  }

  fun setDarkMode(darkMode: Boolean) {
    darkModeFlag = darkMode
    dirtyFrame = true
  }

  private fun triggerTapHaptic() {
    try {
      @Suppress("DEPRECATION")
      val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator.vibrate(VibrationEffect.createOneShot(10, VibrationEffect.DEFAULT_AMPLITUDE))
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(10)
      }
    } catch (_: Throwable) {
    }
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!interactiveFlag) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        lastX = event.x
        lastMoveTimeMs = SystemClock.uptimeMillis()
        dragStarted = false
        isDragging = true
        yawVelocity = 0f
        return true
      }
      MotionEvent.ACTION_MOVE -> {
        val dxTotal = event.x - downX
        val dyTotal = event.y - downY
        if (!dragStarted) {
          if (abs(dxTotal) > touchSlop * 0.7f && abs(dxTotal) >= abs(dyTotal) * 0.85f) {
            dragStarted = true
            parent?.requestDisallowInterceptTouchEvent(true)
          } else if (abs(dyTotal) > touchSlop * 1.4f) {
            isDragging = false
            parent?.requestDisallowInterceptTouchEvent(false)
            return false
          }
        }
        if (dragStarted) {
          val now = SystemClock.uptimeMillis()
          val dt = max(8L, now - lastMoveTimeMs) / 1000f
          val dx = event.x - lastX
          val w = max(1f, width.toFloat())
          val dYaw = (dx / w) * 4.4f
          userYaw += dYaw
          yawVelocity = (dYaw / dt).coerceIn(-14f, 14f)
          lastX = event.x
          lastMoveTimeMs = now
          dirtyFrame = true
        }
        return true
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        isDragging = false
        lastTouchUpMs = SystemClock.uptimeMillis()
        parent?.requestDisallowInterceptTouchEvent(false)
        if (!dragStarted && event.actionMasked == MotionEvent.ACTION_UP) {
          boingEnergy = 1.0f
          triggerTapHaptic()
          dirtyFrame = true
        }
        dragStarted = false
        return true
      }
    }
    return super.onTouchEvent(event)
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    releaseRenderer()
    val thread = RenderThread(surface, width, height)
    renderThread = thread
    thread.start()
  }

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
    renderThread?.resize(width, height)
  }

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    releaseRenderer()
    return true
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {}

  fun releaseRenderer() {
    val thread = renderThread
    renderThread = null
    thread?.requestStop()
  }

  private inner class RenderThread(
    private val surfaceTexture: SurfaceTexture,
    @Volatile private var viewW: Int,
    @Volatile private var viewH: Int
  ) : Thread("Nemo3DRender") {

    @Volatile private var running = true
    @Volatile private var sizeChanged = true

    fun resize(w: Int, h: Int) {
      viewW = w
      viewH = h
      sizeChanged = true
      dirtyFrame = true
    }

    fun requestStop() {
      running = false
      interrupt()
    }

    override fun run() {
      var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
      var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
      var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
      var program = 0

      try {
        eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        val version = IntArray(2)
        if (!EGL14.eglInitialize(eglDisplay, version, 0, version, 1)) return

        val attribList = intArrayOf(
          EGL14.EGL_RED_SIZE, 8,
          EGL14.EGL_GREEN_SIZE, 8,
          EGL14.EGL_BLUE_SIZE, 8,
          EGL14.EGL_ALPHA_SIZE, 8,
          EGL14.EGL_RENDERABLE_TYPE, 0x0040,
          EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
          EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val numConfigs = IntArray(1)
        EGL14.eglChooseConfig(eglDisplay, attribList, 0, configs, 0, 1, numConfigs, 0)
        val config = configs[0] ?: return

        val ctxAttribs = intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE)
        eglContext = EGL14.eglCreateContext(eglDisplay, config, EGL14.EGL_NO_CONTEXT, ctxAttribs, 0)
        if (eglContext == EGL14.EGL_NO_CONTEXT) return

        val surfAttribs = intArrayOf(EGL14.EGL_NONE)
        eglSurface = EGL14.eglCreateWindowSurface(eglDisplay, config, surfaceTexture, surfAttribs, 0)
        if (eglSurface == EGL14.EGL_NO_SURFACE) return

        if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) return

        program = buildProgram(VERTEX_SHADER, FRAGMENT_SHADER)
        if (program == 0) return

        val quad = floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)
        val vb: FloatBuffer = ByteBuffer.allocateDirect(quad.size * 4)
          .order(ByteOrder.nativeOrder())
          .asFloatBuffer()
          .put(quad)
        vb.position(0)

        val uRes = GLES30.glGetUniformLocation(program, "uRes")
        val uTime = GLES30.glGetUniformLocation(program, "uTime")
        val uYaw = GLES30.glGetUniformLocation(program, "uYaw")
        val uBoing = GLES30.glGetUniformLocation(program, "uBoing")
        val uPose = GLES30.glGetUniformLocation(program, "uPose")
        val uVariant = GLES30.glGetUniformLocation(program, "uVariant")
        val uVoice = GLES30.glGetUniformLocation(program, "uVoice")
        val uRms = GLES30.glGetUniformLocation(program, "uRms")
        val uDark = GLES30.glGetUniformLocation(program, "uDark")

        var smoothRms = 0f
        var boingPhase = 0f
        val startMs = SystemClock.uptimeMillis()
        var lastFrameMs = startMs

        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        GLES30.glDisable(GLES30.GL_BLEND)

        while (running) {
          val nowMs = SystemClock.uptimeMillis()
          val dt = ((nowMs - lastFrameMs).coerceIn(1L, 50L)) / 1000f
          lastFrameMs = nowMs

          val isStaticIdle = !animatedFlag && !isDragging && abs(yawVelocity) < 0.01f && boingEnergy < 0.01f
          if (isStaticIdle && !dirtyFrame && !sizeChanged) {
            try {
              sleep(60)
            } catch (_: InterruptedException) {
              if (!running) break
            }
            continue
          }

          if (!isDragging) {
            userYaw += yawVelocity * dt
            yawVelocity *= Math.pow(0.06, dt.toDouble()).toFloat()
            if (abs(yawVelocity) < 0.02f) yawVelocity = 0f

            val sinceRelease = nowMs - lastTouchUpMs
            if (sinceRelease > 1400L && abs(yawVelocity) < 0.08f) {
              val twoPi = (2.0 * PI).toFloat()
              var wrapped = userYaw % twoPi
              if (wrapped > PI.toFloat()) wrapped -= twoPi
              if (wrapped < -PI.toFloat()) wrapped += twoPi
              userYaw = wrapped * Math.pow(0.08, dt.toDouble()).toFloat()
              if (abs(userYaw) < 0.002f) userYaw = 0f
            }
          }

          if (boingEnergy > 0.001f) {
            boingPhase += dt * 16f
            boingEnergy *= Math.pow(0.025, dt.toDouble()).toFloat()
            if (boingEnergy < 0.005f) {
              boingEnergy = 0f
              boingPhase = 0f
            }
          }
          val boingWave = sin(boingPhase.toDouble()).toFloat() * boingEnergy
          smoothRms += (targetRms - smoothRms) * min(1f, dt * 12f)

          val w = max(2, viewW)
          val h = max(2, viewH)
          if (sizeChanged) sizeChanged = false

          GLES30.glViewport(0, 0, w, h)
          GLES30.glClearColor(0f, 0f, 0f, 0f)
          GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)

          GLES30.glUseProgram(program)
          GLES30.glEnableVertexAttribArray(0)
          GLES30.glVertexAttribPointer(0, 2, GLES30.GL_FLOAT, false, 0, vb)

          val animTime = if (animatedFlag) (nowMs - startMs) / 1000f else 0.45f
          GLES30.glUniform2f(uRes, w.toFloat(), h.toFloat())
          GLES30.glUniform1f(uTime, animTime)
          GLES30.glUniform1f(uYaw, userYaw)
          GLES30.glUniform1f(uBoing, boingWave)
          GLES30.glUniform1i(uPose, poseCode)
          GLES30.glUniform1i(uVariant, variantCode)
          GLES30.glUniform1i(uVoice, voiceCode)
          GLES30.glUniform1f(uRms, smoothRms)
          GLES30.glUniform1f(uDark, if (darkModeFlag) 1f else 0f)

          GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4)
          EGL14.eglSwapBuffers(eglDisplay, eglSurface)
          dirtyFrame = false

          val elapsed = SystemClock.uptimeMillis() - nowMs
          val sleepMs = 16L - elapsed
          if (sleepMs > 1L) {
            try {
              sleep(sleepMs)
            } catch (_: InterruptedException) {
              if (!running) break
            }
          }
        }
      } catch (_: Throwable) {
      } finally {
        if (program != 0) GLES30.glDeleteProgram(program)
        if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
          EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
          if (eglSurface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(eglDisplay, eglSurface)
          if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext)
          EGL14.eglTerminate(eglDisplay)
        }
      }
    }

    private fun compileShader(type: Int, src: String): Int {
      val s = GLES30.glCreateShader(type)
      GLES30.glShaderSource(s, src)
      GLES30.glCompileShader(s)
      val status = IntArray(1)
      GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, status, 0)
      if (status[0] == 0) {
        GLES30.glDeleteShader(s)
        return 0
      }
      return s
    }

    private fun buildProgram(vs: String, fs: String): Int {
      val v = compileShader(GLES30.GL_VERTEX_SHADER, vs)
      val f = compileShader(GLES30.GL_FRAGMENT_SHADER, fs)
      if (v == 0 || f == 0) return 0
      val p = GLES30.glCreateProgram()
      GLES30.glAttachShader(p, v)
      GLES30.glAttachShader(p, f)
      GLES30.glBindAttribLocation(p, 0, "aPos")
      GLES30.glLinkProgram(p)
      val status = IntArray(1)
      GLES30.glGetProgramiv(p, GLES30.GL_LINK_STATUS, status, 0)
      GLES30.glDeleteShader(v)
      GLES30.glDeleteShader(f)
      if (status[0] == 0) {
        GLES30.glDeleteProgram(p)
        return 0
      }
      return p
    }
  }

  companion object {
    private const val VERTEX_SHADER = """#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
"""

    // Exact Reference 3D Volumetric Nemo:
    // - Smooth rounded short-cylinder / plump marshmallow silhouette (NOT a pointy egg!)
    // - Slightly increased height, luminous aqua-mint translucent glow, upper-left double gloss
    // - Big warm espresso eyes with crisp catchlights, soft rosy oval cheeks, cute U-smile
    // - Stubby cute rounded hands + 3 floating golden wave rays on wave pose
    // - Translucent 3D glass coin jar with gold coin-slot lid & stacked coins on jar pose
    private const val FRAGMENT_SHADER = """#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uYaw;
uniform float uBoing;
uniform int uPose;
uniform int uVariant;
uniform int uVoice;
uniform float uRms;
uniform float uDark;

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-4);
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdRoundedCylinder(vec3 p, float ra, float rb, float h) {
  vec2 d = vec2(length(p.xz) - ra + rb, abs(p.y) - h + rb);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rb;
}

// matId:
// 1.0 = Nemo aqua-mint translucent body
// 2.0 = big glossy espresso-dark eyes
// 3.0 = friendly U-smile & cute arched brows
// 4.0 = warm gold wave rays / coin-jar lid / sparkles
// 5.0 = translucent glass coin jar with stacked gold coins & piggy patch
vec2 mapScene(vec3 p) {
  float speakPulse = (uVoice == 3) ? sin(uTime * 10.0) * 0.020 : 0.0;
  float breathe = sin(uTime * 2.2) * 0.025 + uRms * 0.048;
  p.y -= breathe + speakPulse * 0.32;

  // Tap boing squash-and-stretch
  float sx = 1.0 + uBoing * 0.12 - breathe * 0.12;
  float sy = 1.0 - uBoing * 0.12 + breathe * 0.16;
  p.x /= sx;
  p.y /= sy;
  p.z /= sx;

  // Gentle organic tilt
  float tilt = sin(uTime * 1.4) * 0.04;
  if (uPose == 3) tilt += 0.11;
  if (uPose == 5) tilt -= 0.08;
  p.xy = rot(tilt) * p.xy;

  // 360-degree user horizontal spin + gentle life sway
  float autoYaw = sin(uTime * 0.85) * 0.075;
  p.xz = rot(-(uYaw + autoYaw)) * p.xz;

  // Smooth rounded short-cylindrical marshmallow body (slightly taller, wide domed crown — ZERO egg point!)
  vec3 bp = p - vec3(0.0, 0.04, 0.0);
  bp.z *= 1.07; // gently plump front-to-back depth
  float cylBody = sdRoundedCylinder(bp, 0.72, 0.45, 0.80);
  float softCrown = sdEllipsoid(bp, vec3(0.75, 0.82, 0.70));
  float body = mix(cylBody, softCrown, 0.30);

  // Two cute short plump rounded feet cleanly tucked under the cylindrical base
  float footL = sdEllipsoid(p - vec3(-0.29, -0.74, 0.06), vec3(0.17, 0.12, 0.19));
  float footR = sdEllipsoid(p - vec3(0.29, -0.74, 0.06), vec3(0.17, 0.12, 0.19));
  body = smin(body, footL, 0.08);
  body = smin(body, footR, 0.08);

  // Cute stubby plump rounded flipper-paws matching the exact reference silhouette!
  float armL;
  float armR;

  if (uPose == 0) {
    // Reference #2: tiny stubby left paw low-left, plump upright waving right flipper-hand!
    float wv = sin(uTime * 4.0);
    armL = sdCapsule(p, vec3(-0.66, -0.22, 0.08), vec3(-0.77, -0.34, 0.13), 0.115);
    vec3 rBase = vec3(0.66, -0.08, 0.14);
    vec3 rTip  = vec3(0.84 + wv * 0.045, 0.15 + wv * 0.055, 0.24);
    armR = sdCapsule(p, rBase, rTip, 0.138);
  } else if (uPose == 1) {
    // Reference #1: both plump rounded paws hugging the 3D glass coin jar!
    armL = sdEllipsoid(p - vec3(-0.34, -0.28, 0.64), vec3(0.165, 0.145, 0.15));
    armR = sdEllipsoid(p - vec3(0.46, -0.22, 0.56), vec3(0.155, 0.17, 0.15));
  } else if (uPose == 2) {
    // Celebrate: both cute plump flippers raised happily
    float bob = sin(uTime * 4.8) * 0.04;
    armL = sdCapsule(p, vec3(-0.66, -0.04, 0.12), vec3(-0.84, 0.20 + bob, 0.22), 0.132);
    armR = sdCapsule(p, vec3(0.66, -0.04, 0.12), vec3(0.84, 0.20 - bob, 0.22), 0.132);
  } else if (uPose == 3) {
    // Thinking: right paw near chin, left stubby paw resting
    armL = sdCapsule(p, vec3(-0.66, -0.22, 0.08), vec3(-0.76, -0.34, 0.13), 0.115);
    armR = sdCapsule(p, vec3(0.62, -0.14, 0.22), vec3(0.28, -0.12, 0.66), 0.125);
  } else if (uPose == 4) {
    // Calm: both little stubby paws relaxed at sides
    armL = sdCapsule(p, vec3(-0.66, -0.20, 0.10), vec3(-0.75, -0.34, 0.16), 0.118);
    armR = sdCapsule(p, vec3(0.66, -0.20, 0.10), vec3(0.75, -0.34, 0.16), 0.118);
  } else {
    // Empathy: warm open paws
    armL = sdCapsule(p, vec3(-0.66, -0.14, 0.16), vec3(-0.78, -0.18, 0.30), 0.122);
    armR = sdCapsule(p, vec3(0.66, -0.14, 0.16), vec3(0.78, -0.18, 0.30), 0.122);
  }

  body = smin(body, armL, 0.10);
  body = smin(body, armR, 0.10);

  vec2 res = vec2(body, 1.0);

  // Big soulful glossy espresso-brown round eyes with natural blink
  float blinkCycle = mod(uTime, 4.0);
  float blink = 1.0 - smoothstep(3.78, 3.86, blinkCycle) * (1.0 - smoothstep(3.90, 3.98, blinkCycle));
  float eyeScaleY = max(0.16, blink * (uPose == 4 ? 0.52 : 1.0));

  vec3 eL = p - vec3(-0.255, 0.09, 0.635);
  vec3 eR = p - vec3(0.255, 0.09, 0.635);
  eL.y /= eyeScaleY;
  eR.y /= eyeScaleY;
  float eyes = min(
    sdEllipsoid(eL, vec3(0.115, 0.122, 0.072)),
    sdEllipsoid(eR, vec3(0.115, 0.122, 0.072))
  );
  if (eyes < res.x) res = vec2(eyes, 2.0);

  // Cute curved happy U-smile centered between lower half of eyes (exact reference!)
  float talkOpen = (uVoice == 3) ? (0.022 + abs(sin(uTime * 11.0)) * 0.040) : (uVoice == 1 ? uRms * 0.028 : 0.0);
  vec3 mp = p - vec3(0.0, -0.025, 0.688);
  float smileCurve = (uPose == 5) ? -0.030 : (uPose == 3 ? 0.008 : 0.078);
  mp.y -= smileCurve * (mp.x * mp.x * 16.0);
  float mouth = sdEllipsoid(mp, vec3(0.088, 0.021 + talkOpen, 0.028));
  if (mouth < res.x) res = vec2(mouth, 3.0);

  // Cute short arched brows above eyes
  float browTilt = (uPose == 5) ? 0.24 : (uPose == 3 ? -0.14 : 0.16);
  vec3 bL = p - vec3(-0.26, 0.295, 0.59);
  bL.xy = rot(browTilt) * bL.xy;
  bL.y += bL.x * bL.x * 2.6;
  vec3 bR = p - vec3(0.26, 0.295, 0.59);
  bR.xy = rot(-browTilt) * bR.xy;
  bR.y += bR.x * bR.x * 2.6;
  float brows = min(
    sdCapsule(bL, vec3(-0.045, 0.0, 0.0), vec3(0.045, 0.006, 0.0), 0.015),
    sdCapsule(bR, vec3(-0.045, 0.006, 0.0), vec3(0.045, 0.0, 0.0), 0.015)
  );
  if (brows < res.x) res = vec2(brows, 3.0);

  // Reference-faithful 3D accents per pose
  if (uPose == 0) {
    // Three cute floating golden wave motion rays beside the waving right hand (Reference #2!)
    float rayPulse = sin(uTime * 4.0) * 0.025;
    float r1 = sdCapsule(p, vec3(0.84, 0.36 + rayPulse, 0.18), vec3(0.88, 0.48 + rayPulse, 0.18), 0.024);
    float r2 = sdCapsule(p, vec3(0.93, 0.30 + rayPulse * 0.6, 0.18), vec3(1.02, 0.40 + rayPulse * 0.6, 0.18), 0.024);
    float r3 = sdCapsule(p, vec3(0.97, 0.20, 0.18), vec3(1.08, 0.24, 0.18), 0.024);
    float rays = min(r1, min(r2, r3));
    if (rays < res.x) res = vec2(rays, 4.0);
  } else if (uPose == 1) {
    // Reference #1: Translucent 3D Glass Coin Jar with Golden Coin-Slot Lid!
    vec3 jp = p - vec3(0.08, -0.34, 0.66);
    float jarBody = sdRoundedCylinder(jp, 0.28, 0.085, 0.245);
    float jarLid = sdRoundedCylinder(jp - vec3(0.0, 0.265, 0.0), 0.23, 0.036, 0.056);
    if (jarBody < res.x) res = vec2(jarBody, 5.0);
    if (jarLid < res.x) res = vec2(jarLid, 4.0);
  } else if (uPose == 3) {
    float orb = length(p - vec3(0.72, 0.78 + sin(uTime * 3.0) * 0.04, 0.10)) - 0.072;
    if (orb < res.x) res = vec2(orb, 4.0);
  } else if (uPose == 2) {
    float orb = length(p - vec3(0.0, 1.02 + sin(uTime * 4.2) * 0.04, 0.06)) - 0.072;
    if (orb < res.x) res = vec2(orb, 4.0);
  }

  return res;
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.0022, -0.0022);
  return normalize(
    e.xyy * mapScene(p + e.xyy).x +
    e.yyx * mapScene(p + e.yyx).x +
    e.yxy * mapScene(p + e.yxy).x +
    e.xxx * mapScene(p + e.xxx).x
  );
}

float calcAO(vec3 pos, vec3 nor) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 4; i++) {
    float h = 0.04 + 0.14 * float(i) / 3.0;
    float d = mapScene(pos + h * nor).x;
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 1.45 * occ, 0.30, 1.0);
}

void main() {
  vec2 uv = (vUv - 0.5) * 2.0;
  float aspect = uRes.x / max(uRes.y, 1.0);
  uv.x *= aspect;

  // Seamless radial voice halo (strict falloff -> zero bounding box)
  vec3 bgCol = vec3(0.0);
  float bgAlpha = 0.0;

  if (uVoice > 0) {
    float r = length(uv);
    float edgeMask = smoothstep(0.97, 0.62, r);
    float pulse = 0.62 + sin(uTime * 3.4) * 0.04 + uRms * 0.14;
    float ring = exp(-pow((r - pulse) * 8.0, 2.0)) * edgeMask;
    float glow = exp(-r * r * 3.2) * (0.22 + uRms * 0.20) * edgeMask;
    vec3 haloHue = (uVoice == 4) ? vec3(0.96, 0.62, 0.06) : vec3(0.32, 0.90, 0.80);
    bgAlpha = clamp(glow + ring * 0.38, 0.0, 0.65);
    bgCol = haloHue;
  }

  // Soft studio ground contact shadow under Nemo's feet
  vec2 shUv = (uv - vec2(0.0, -0.76)) / vec2(0.48, 0.095);
  float shDist = length(shUv);
  float shAlpha = smoothstep(1.12, 0.0, shDist) * (uDark > 0.5 ? 0.36 : 0.18);
  vec3 shCol = vec3(0.02, 0.04, 0.06);

  vec3 outCol = mix(bgCol, shCol, shAlpha);
  float outAlpha = max(bgAlpha, shAlpha);

  // Camera framed cleanly for rounded short-cylinder Nemo + floating wave rays
  vec3 ro = vec3(0.0, 0.04, 3.18);
  vec3 rd = normalize(vec3(uv, -2.18));

  float t = 0.0;
  float matId = 0.0;
  bool hit = false;
  for (int i = 0; i < 68; i++) {
    vec3 p = ro + rd * t;
    vec2 h = mapScene(p);
    if (h.x < 0.0022) {
      hit = true;
      matId = h.y;
      break;
    }
    t += h.x * 0.90;
    if (t > 5.6) break;
  }

  if (hit) {
    vec3 pos = ro + rd * t;
    vec3 nor = calcNormal(pos);
    vec3 viewDir = normalize(ro - pos);
    float ao = calcAO(pos, nor);

    vec3 keyDir = normalize(vec3(-0.55, 0.78, 0.66));
    vec3 fillDir = normalize(vec3(0.72, -0.18, 0.48));
    vec3 rimDir = normalize(vec3(0.18, 0.62, -0.75));

    float diffKey = clamp(dot(nor, keyDir) * 0.5 + 0.5, 0.0, 1.0);
    diffKey = pow(diffKey, 1.2);
    float diffFill = max(dot(nor, fillDir), 0.0);
    float fresnel = pow(1.0 - max(dot(nor, viewDir), 0.0), 2.3);
    float rim = max(dot(nor, rimDir), 0.0) * fresnel;

    vec3 lp = pos;
    lp.xz = rot(-(uYaw + sin(uTime * 0.85) * 0.075)) * lp.xz;

    vec3 col = vec3(0.5);

    if (matId < 1.5) {
      vec3 baseTop;
      vec3 baseMid;
      vec3 shadowTint;
      vec3 rimTint;
      vec3 blushCol;

      if (uVariant == 1) {
        // Pearl Mint
        baseTop = vec3(0.88, 0.98, 0.95);
        baseMid = vec3(0.70, 0.93, 0.89);
        shadowTint = vec3(0.38, 0.68, 0.66);
        rimTint = vec3(0.58, 0.98, 0.92);
        blushCol = vec3(0.99, 0.64, 0.68);
      } else if (uVariant == 2) {
        // Midnight Mint
        baseTop = vec3(0.22, 0.35, 0.46);
        baseMid = vec3(0.14, 0.23, 0.32);
        shadowTint = vec3(0.06, 0.10, 0.17);
        rimTint = vec3(0.34, 0.95, 0.84);
        blushCol = vec3(0.88, 0.50, 0.58);
      } else {
        // Official Mint (Exact luminous aqua-mint reference!)
        baseTop = vec3(0.62, 0.99, 0.91);
        baseMid = vec3(0.24, 0.90, 0.79);
        shadowTint = vec3(0.08, 0.62, 0.58);
        rimTint = vec3(0.76, 1.0, 0.96);
        blushCol = vec3(1.0, 0.62, 0.66);
      }

      float yGrad = smoothstep(-0.62, 0.74, lp.y);
      vec3 bodyBase = mix(baseMid, baseTop, yGrad);

      // Exact soft oval coral-pink cheeks outside & below the eyes
      vec3 cL = (lp - vec3(-0.42, -0.05, 0.54)) / vec3(1.25, 0.88, 1.0);
      vec3 cR = (lp - vec3(0.42, -0.05, 0.54)) / vec3(1.25, 0.88, 1.0);
      float cheekL = exp(-dot(cL, cL) * 26.0);
      float cheekR = exp(-dot(cR, cR) * 26.0);
      float cheek = clamp((cheekL + cheekR) * 0.72, 0.0, 0.72);
      bodyBase = mix(bodyBase, blushCol, cheek);

      // Iconic upper-left double translucent white gloss highlights (exact reference!)
      vec3 g1 = (lp - vec3(-0.34, 0.52, 0.44)) / vec3(0.24, 0.11, 0.20);
      g1.xy = rot(-0.55) * g1.xy;
      float glossMain = smoothstep(1.0, 0.25, length(g1)) * smoothstep(0.10, 0.35, lp.z);
      vec3 g2 = (lp - vec3(-0.52, 0.31, 0.46)) / vec3(0.075, 0.065, 0.16);
      float glossDot = smoothstep(1.0, 0.25, length(g2)) * smoothstep(0.10, 0.35, lp.z);
      float refGloss = clamp(glossMain * 0.58 + glossDot * 0.48, 0.0, 0.68);

      vec3 lit = mix(shadowTint, bodyBase, diffKey) * ao;
      lit += bodyBase * diffFill * 0.18;
      lit += baseTop * pow(max(dot(nor, viewDir), 0.0), 1.5) * 0.12;
      lit += rimTint * fresnel * (uDark > 0.5 ? 0.42 : 0.26);
      lit += vec3(1.0) * rim * 0.22;
      lit = mix(lit, vec3(0.96, 1.0, 0.99), refGloss);

      col = lit;
    } else if (matId < 2.5) {
      // Big warm glossy espresso-brown eyes with prominent white catchlight + lower honey iris sheen
      vec3 eyeBase = (uVariant == 2) ? vec3(0.42, 0.96, 0.86) : vec3(0.13, 0.07, 0.05);
      vec3 lowerWarm = (uVariant == 2) ? vec3(0.65, 1.0, 0.94) : vec3(0.32, 0.18, 0.11);
      float lowerIris = smoothstep(0.08, -0.05, lp.y - 0.09);
      vec3 irisCol = mix(eyeBase, lowerWarm, lowerIris * 0.55);
      vec3 h1 = normalize(normalize(vec3(-0.34, 0.52, 0.78)) + viewDir);
      vec3 h2 = normalize(normalize(vec3(0.38, -0.28, 0.88)) + viewDir);
      float spec1 = pow(max(dot(nor, h1), 0.0), 34.0);
      float spec2 = pow(max(dot(nor, h2), 0.0), 86.0);
      col = irisCol * (0.72 + 0.28 * diffKey) + vec3(1.0) * (spec1 * 1.05 + spec2 * 0.52);
    } else if (matId < 3.5) {
      // Cute dark espresso smile & arched brows
      col = (uVariant == 2) ? vec3(0.55, 0.96, 0.88) : vec3(0.19, 0.12, 0.10);
      col *= (0.78 + 0.22 * diffKey);
    } else if (matId < 4.5) {
      // Warm cheerful gold wave rays / coin-jar lid / sparkles
      vec3 goldBase = vec3(1.0, 0.82, 0.28);
      vec3 goldDark = vec3(0.70, 0.48, 0.10);
      vec3 h = normalize(keyDir + viewDir);
      float spec = pow(max(dot(nor, h), 0.0), 28.0);
      col = mix(goldDark, goldBase, diffKey) * ao + vec3(1.0, 0.97, 0.82) * spec * 0.60 + vec3(1.0, 0.88, 0.46) * fresnel * 0.26;
    } else {
      // Translucent Glass Coin Jar with stacked gleaming gold coins & cute cream piggy label!
      vec3 jp = lp - vec3(0.08, -0.34, 0.66);
      float inCoins = smoothstep(0.10, -0.02, jp.y);
      float coinLayers = 0.5 + 0.5 * sin(jp.y * 56.0 + jp.x * 5.0);
      vec3 coinColor = mix(vec3(0.86, 0.60, 0.10), vec3(1.0, 0.84, 0.30), coinLayers);
      float labelMask = smoothstep(0.155, 0.132, abs(jp.x)) * smoothstep(0.10, 0.078, abs(jp.y + 0.01)) * smoothstep(0.08, 0.18, jp.z);
      vec3 jarInterior = mix(vec3(0.80, 0.94, 0.97), coinColor, inCoins);
      jarInterior = mix(jarInterior, vec3(0.99, 0.96, 0.92), labelMask * 0.92);
      float emblem = smoothstep(0.052, 0.034, length(jp.xy - vec2(0.0, -0.01))) * labelMask;
      jarInterior = mix(jarInterior, vec3(0.95, 0.54, 0.54), emblem * 0.88);

      vec3 h = normalize(keyDir + viewDir);
      float glassSpec = pow(max(dot(nor, h), 0.0), 46.0);
      col = jarInterior * (0.64 + 0.36 * diffKey) * ao
          + vec3(0.90, 0.98, 1.0) * fresnel * 0.52
          + vec3(1.0) * glassSpec * 0.78;
    }

    col = col / (col + vec3(0.24)) * 1.20;
    col = clamp(col, 0.0, 1.0);
    float edgeAA = smoothstep(0.0, 0.14, max(dot(nor, viewDir), 0.0));
    float charAlpha = mix(0.86, 1.0, edgeAA);

    outCol = mix(outCol, col, charAlpha);
    outAlpha = max(outAlpha, charAlpha);
  }

  fragColor = vec4(outCol * outAlpha, outAlpha);
}
"""
  }
}
