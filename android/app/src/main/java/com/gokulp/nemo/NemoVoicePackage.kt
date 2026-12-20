package com.gokulp.nemo

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import java.util.Locale
import java.util.UUID

/**
 * Native Android SpeechRecognizer + TextToSpeech module with session-token isolation
 * and clean post-cancel cooldown so Android 15 never emits stale ERROR_CLIENT interruptions.
 */
class NemoVoicePackage : ReactPackage {
  @Suppress("DEPRECATION")
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(NemoVoiceModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class NemoVoiceModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), LifecycleEventListener {

  private var recognizer: SpeechRecognizer? = null
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var pendingSpeech: String? = null
  private var pendingSpeechPromise: Promise? = null
  private var lastRmsEmitMs = 0L
  private var active = true
  private var listenSessionId = 0L
  private var activeUtteranceId: String? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private var pendingListenRunnable: Runnable? = null

  init {
    context.addLifecycleEventListener(this)
  }

  override fun getName() = "NemoVoice"

  private fun emit(event: String, payload: Any?) {
    if (!active || !context.hasActiveReactInstance()) return
    context
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(event, payload)
  }

  private fun emitState(state: String) {
    emit("nemoVoiceState", state)
  }

  private fun emitError(code: Int, message: String) {
    val map = Arguments.createMap().apply {
      putInt("code", code)
      putString("message", message)
    }
    emit("nemoVoiceError", map)
    emitState("error")
  }

  private fun friendlyError(code: Int): String = when (code) {
    SpeechRecognizer.ERROR_AUDIO -> "Check your microphone and try speaking again."
    SpeechRecognizer.ERROR_CLIENT -> "Tap here to resume listening."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required for voice mode."
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
      "Internet connection needed for speech recognition, or type directly below."
    SpeechRecognizer.ERROR_NO_MATCH -> "Didn't catch that — speak again or type below."
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Preparing microphone… please speak in a moment."
    SpeechRecognizer.ERROR_SERVER -> "Speech service is temporarily unavailable."
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Still listening — speak whenever you're ready."
    else -> "Could not hear clearly. Tap to speak again."
  }

  private fun cancelPendingListen() {
    pendingListenRunnable?.let { mainHandler.removeCallbacks(it) }
    pendingListenRunnable = null
  }

  private fun destroyRecognizer() {
    val current = recognizer ?: return
    recognizer = null
    try {
      current.setRecognitionListener(null)
    } catch (_: Exception) {
    }
    try {
      current.cancel()
    } catch (_: Exception) {
    }
    try {
      current.destroy()
    } catch (_: Exception) {
    }
  }

  private fun createBoundRecognizer(sessionToken: Long): SpeechRecognizer {
    destroyRecognizer()
    val created = SpeechRecognizer.createSpeechRecognizer(context)
    created.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {
        if (sessionToken != listenSessionId) return
        emitState("listening")
      }

      override fun onBeginningOfSpeech() {
        if (sessionToken != listenSessionId) return
        emitState("listening")
      }

      override fun onRmsChanged(rmsdB: Float) {
        if (sessionToken != listenSessionId) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastRmsEmitMs < 50L) return
        lastRmsEmitMs = now
        val normalized = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f).toDouble()
        emit("nemoVoiceRms", normalized)
      }

      override fun onBufferReceived(buffer: ByteArray?) {}

      override fun onEndOfSpeech() {
        if (sessionToken != listenSessionId) return
        emit("nemoVoiceRms", 0.0)
        emitState("processing")
      }

      override fun onError(error: Int) {
        if (sessionToken != listenSessionId) return
        emit("nemoVoiceRms", 0.0)
        emitError(error, friendlyError(error))
      }

      override fun onResults(results: Bundle?) {
        if (sessionToken != listenSessionId) return
        emit("nemoVoiceRms", 0.0)
        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val best = matches?.firstOrNull()?.trim().orEmpty()
        if (best.isNotEmpty()) {
          emit("nemoVoiceResult", best)
          emitState("idle")
        } else {
          emitError(SpeechRecognizer.ERROR_NO_MATCH, friendlyError(SpeechRecognizer.ERROR_NO_MATCH))
        }
      }

      override fun onPartialResults(partialResults: Bundle?) {
        if (sessionToken != listenSessionId) return
        val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        val text = matches?.firstOrNull()?.trim().orEmpty()
        if (text.isNotEmpty()) {
          emit("nemoVoicePartial", text)
        }
      }

      override fun onEvent(eventType: Int, params: Bundle?) {}
    })
    recognizer = created
    return created
  }

  private fun speakInternal(text: String) {
    val engine = tts ?: return
    val id = UUID.randomUUID().toString()
    activeUtteranceId = id
    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
  }

  @ReactMethod
  fun isAvailable(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val stt = SpeechRecognizer.isRecognitionAvailable(context)
        val map = Arguments.createMap().apply {
          putBoolean("stt", stt)
          putBoolean("tts", true)
        }
        promise.resolve(map)
      } catch (_: Exception) {
        val map = Arguments.createMap().apply {
          putBoolean("stt", false)
          putBoolean("tts", false)
        }
        promise.resolve(map)
      }
    }
  }

  @ReactMethod
  fun startListening(locale: String?, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      if (!SpeechRecognizer.isRecognitionAvailable(context)) {
        promise.resolve(false)
        emitError(SpeechRecognizer.ERROR_CLIENT, "Speech recognition is not available on this device.")
        return@runOnUiThread
      }
      cancelPendingListen()
      activeUtteranceId = null
      try {
        tts?.stop()
      } catch (_: Exception) {
      }
      val token = ++listenSessionId
      val hadRecognizer = recognizer != null
      destroyRecognizer()

      emit("nemoVoicePartial", "")
      emit("nemoVoiceRms", 0.0)
      emitState("listening")

      val runnable = Runnable {
        if (!active || token != listenSessionId) return@Runnable
        try {
          val sr = createBoundRecognizer(token)
          val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 5500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 6500L)
            putExtra(
              RecognizerIntent.EXTRA_LANGUAGE,
              if (!locale.isNullOrBlank()) locale else Locale.getDefault().toLanguageTag(),
            )
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
          }
          sr.startListening(intent)
        } catch (_: Exception) {
          if (token == listenSessionId) {
            destroyRecognizer()
            emitError(SpeechRecognizer.ERROR_CLIENT, friendlyError(SpeechRecognizer.ERROR_CLIENT))
          }
        }
      }
      pendingListenRunnable = runnable
      // Clean cooldown prevents Android 15 SpeechRecognizer ERROR_CLIENT collisions
      mainHandler.postDelayed(runnable, if (hadRecognizer) 200L else 60L)
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun stopListening() {
    UiThreadUtil.runOnUiThread {
      cancelPendingListen()
      try {
        recognizer?.stopListening()
        emit("nemoVoiceRms", 0.0)
        emitState("processing")
      } catch (_: Exception) {
        emitState("idle")
      }
    }
  }

  @ReactMethod
  fun cancelListening() {
    UiThreadUtil.runOnUiThread {
      cancelPendingListen()
      listenSessionId++
      destroyRecognizer()
      emit("nemoVoiceRms", 0.0)
      emitState("idle")
    }
  }

  @ReactMethod
  fun speak(text: String, promise: Promise) {
    val clean = text.trim()
    if (clean.isEmpty()) {
      promise.resolve(false)
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        cancelPendingListen()
        listenSessionId++
        destroyRecognizer()
        if (ttsReady && tts != null) {
          speakInternal(clean)
          promise.resolve(true)
          return@runOnUiThread
        }
        pendingSpeech = clean
        pendingSpeechPromise?.resolve(false)
        pendingSpeechPromise = promise
        if (tts == null) {
          var engine: TextToSpeech? = null
          engine = TextToSpeech(context) { status ->
            UiThreadUtil.runOnUiThread {
              if (!active || tts !== engine) {
                pendingSpeechPromise?.resolve(false)
                pendingSpeechPromise = null
                pendingSpeech = null
                return@runOnUiThread
              }
              if (status == TextToSpeech.SUCCESS) {
                ttsReady = true
                engine?.language = Locale.getDefault()
                engine?.setSpeechRate(1.0f)
                engine?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                  override fun onStart(utteranceId: String?) {
                    if (utteranceId == null || utteranceId == activeUtteranceId) {
                      emitState("speaking")
                    }
                  }

                  override fun onDone(utteranceId: String?) {
                    if (utteranceId != null && utteranceId != activeUtteranceId) return
                    activeUtteranceId = null
                    emitState("idle")
                    emit("nemoVoiceSpeakDone", utteranceId ?: "")
                  }

                  @Deprecated("Deprecated in Java")
                  override fun onError(utteranceId: String?) {
                    if (utteranceId != null && utteranceId != activeUtteranceId) return
                    activeUtteranceId = null
                    emitState("idle")
                  }

                  override fun onError(utteranceId: String?, errorCode: Int) {
                    if (utteranceId != null && utteranceId != activeUtteranceId) return
                    activeUtteranceId = null
                    emitState("idle")
                  }
                })
                val queued = pendingSpeech
                val queuedPromise = pendingSpeechPromise
                pendingSpeech = null
                pendingSpeechPromise = null
                if (!queued.isNullOrBlank()) {
                  speakInternal(queued)
                  queuedPromise?.resolve(true)
                } else {
                  queuedPromise?.resolve(false)
                }
              } else {
                pendingSpeech = null
                pendingSpeechPromise?.resolve(false)
                pendingSpeechPromise = null
                emitState("idle")
              }
            }
          }
          tts = engine
        }
      } catch (_: Exception) {
        pendingSpeech = null
        pendingSpeechPromise = null
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun stopSpeaking() {
    UiThreadUtil.runOnUiThread {
      activeUtteranceId = null
      pendingSpeech = null
      pendingSpeechPromise?.resolve(false)
      pendingSpeechPromise = null
      try {
        tts?.stop()
      } catch (_: Exception) {
      }
      emitState("idle")
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  private fun shutdownAll() {
    cancelPendingListen()
    listenSessionId++
    activeUtteranceId = null
    destroyRecognizer()
    pendingSpeech = null
    pendingSpeechPromise?.resolve(false)
    pendingSpeechPromise = null
    ttsReady = false
    val engine = tts
    tts = null
    try {
      engine?.stop()
      engine?.shutdown()
    } catch (_: Exception) {
    }
  }

  override fun onHostResume() {
    active = true
  }

  override fun onHostPause() {
    cancelPendingListen()
    listenSessionId++
    activeUtteranceId = null
    destroyRecognizer()
    try {
      tts?.stop()
    } catch (_: Exception) {
    }
    emitState("idle")
  }

  override fun onHostDestroy() {
    active = false
    shutdownAll()
  }

  override fun invalidate() {
    active = false
    context.removeLifecycleEventListener(this)
    UiThreadUtil.runOnUiThread { shutdownAll() }
    super.invalidate()
  }
}
