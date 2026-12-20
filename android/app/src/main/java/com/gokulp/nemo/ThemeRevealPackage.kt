package com.gokulp.nemo

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager
import kotlin.math.hypot
import kotlin.math.max

/**
 * Hardware-accelerated button-origin circular theme wipe overlay.
 * Captures a 0.5x downscaled ARGB_8888 snapshot (fully PixelCopy-compatible on Android 15
 * while cutting GPU memory bandwidth 4x for smooth 60 FPS on budget phones) and expands
 * a smooth circular reveal directly from the tapped sun/moon toggle button.
 */
class ThemeRevealPackage : ReactPackage {
  @Suppress("DEPRECATION")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(ThemeRevealModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class ThemeRevealModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), LifecycleEventListener {

  private var overlay: RevealView? = null
  private var host: ViewGroup? = null
  private var animator: ValueAnimator? = null
  private val expiry = Runnable { clear() }
  private val mainHandler = Handler(Looper.getMainLooper())

  init {
    context.addLifecycleEventListener(this)
  }

  override fun getName() = "NemoThemeReveal"

  private fun attachOverlay(root: ViewGroup, bitmap: Bitmap, x: Double, y: Double) {
    val density = context.resources.displayMetrics.density
    val view = RevealView(context, bitmap, (x * density).toFloat(), (y * density).toFloat())
    host = root
    overlay = view
    root.addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    root.postDelayed(expiry, 2000)
  }

  @ReactMethod
  fun capture(x: Double, y: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      clear()
      val activity = context.currentActivity
      val window = activity?.window
      val root = window?.decorView as? ViewGroup
      if (root == null || root.width <= 0 || root.height <= 0) {
        promise.resolve(false)
        return@runOnUiThread
      }
      try {
        // 0.5x ARGB_8888: 100% PixelCopy compatible on Android 15 + 4x lower memory bandwidth!
        val scaledW = max(1, root.width / 2)
        val scaledH = max(1, root.height / 2)
        val bitmap = Bitmap.createBitmap(scaledW, scaledH, Bitmap.Config.ARGB_8888)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && window != null) {
          PixelCopy.request(
            window,
            bitmap,
            { result ->
              if (result == PixelCopy.SUCCESS) {
                attachOverlay(root, bitmap, x, y)
                promise.resolve(true)
              } else {
                try {
                  val c = Canvas(bitmap)
                  c.scale(0.5f, 0.5f)
                  root.draw(c)
                  attachOverlay(root, bitmap, x, y)
                  promise.resolve(true)
                } catch (_: Exception) {
                  bitmap.recycle()
                  clear()
                  promise.resolve(false)
                }
              }
            },
            mainHandler,
          )
        } else {
          val c = Canvas(bitmap)
          c.scale(0.5f, 0.5f)
          root.draw(c)
          attachOverlay(root, bitmap, x, y)
          promise.resolve(true)
        }
      } catch (_: OutOfMemoryError) {
        clear()
        promise.resolve(false)
      } catch (_: Exception) {
        clear()
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun reveal() {
    UiThreadUtil.runOnUiThread {
      val view = overlay ?: return@runOnUiThread
      animator?.cancel()
      animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 780
        interpolator = PathInterpolator(0.16f, 1f, 0.3f, 1f)
        addUpdateListener {
          view.fraction = it.animatedValue as Float
          view.invalidate()
        }
        addListener(object : AnimatorListenerAdapter() {
          override fun onAnimationEnd(animation: Animator) {
            clear()
          }
        })
        start()
      }
    }
  }

  @ReactMethod
  fun cancel() {
    UiThreadUtil.runOnUiThread { clear() }
  }

  private fun clear() {
    val run = animator
    animator = null
    run?.removeAllListeners()
    run?.cancel()
    host?.removeCallbacks(expiry)
    overlay?.let {
      host?.removeView(it)
      it.release()
    }
    overlay = null
    host = null
  }

  override fun onHostResume() {}
  override fun onHostPause() { clear() }
  override fun onHostDestroy() { clear() }

  override fun invalidate() {
    context.removeLifecycleEventListener(this)
    UiThreadUtil.runOnUiThread { clear() }
    super.invalidate()
  }

  private class RevealView(
    context: ReactApplicationContext,
    private var image: Bitmap?,
    private val x: Float,
    private val y: Float,
  ) : View(context) {
    var fraction = 0f
    private val path = Path()
    private val bmpPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val dstRect = Rect()

    init {
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      isClickable = true
      setLayerType(LAYER_TYPE_HARDWARE, null)
    }

    override fun onDraw(canvas: Canvas) {
      val bitmap = image ?: return
      dstRect.set(0, 0, width, height)
      path.reset()
      val maxR = hypot(max(x, width - x), max(y, height - y)) * 1.04f
      val radius = maxR * fraction
      path.addCircle(x, y, radius, Path.Direction.CW)
      canvas.save()
      canvas.clipOutPath(path)
      canvas.drawBitmap(bitmap, null, dstRect, bmpPaint)
      canvas.restore()
    }

    fun release() {
      image?.recycle()
      image = null
    }
  }
}
