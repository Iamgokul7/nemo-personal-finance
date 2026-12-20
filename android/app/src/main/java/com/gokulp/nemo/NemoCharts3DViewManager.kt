package com.gokulp.nemo

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.view.MotionEvent
import android.view.View
import android.view.animation.DecelerateInterpolator
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.common.MapBuilder
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import org.json.JSONArray
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

class NemoCharts3DPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = emptyList()
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(
      NemoGoalRingsViewManager(),
      NemoDonut3DViewManager(),
      NemoBarChart3DViewManager(),
    )
}

private class SelectIndexEvent(
  surfaceId: Int,
  viewTag: Int,
  private val index: Int
) : Event<SelectIndexEvent>(surfaceId, viewTag) {
  override fun getEventName(): String = "topSelectIndex"
  override fun getEventData(): WritableMap = Arguments.createMap().apply { putInt("index", index) }
}

private fun dispatchSelectIndex(view: View, index: Int) {
  val ctx = view.context as? ReactContext ?: return
  val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(ctx, view.id) ?: return
  dispatcher.dispatchEvent(SelectIndexEvent(UIManagerHelper.getSurfaceId(view), view.id, index))
}

private fun parseColorSafe(hex: String?, fallback: Int): Int {
  return try {
    if (hex.isNullOrBlank()) fallback else Color.parseColor(hex)
  } catch (_: Throwable) {
    fallback
  }
}

private fun shadeColor(color: Int, factor: Float): Int {
  val a = Color.alpha(color)
  val r = (Color.red(color) * factor).toInt().coerceIn(0, 255)
  val g = (Color.green(color) * factor).toInt().coerceIn(0, 255)
  val b = (Color.blue(color) * factor).toInt().coerceIn(0, 255)
  return Color.argb(a, r, g, b)
}

private fun tintColor(color: Int, amount: Float): Int {
  val a = Color.alpha(color)
  val r = (Color.red(color) + (255 - Color.red(color)) * amount).toInt().coerceIn(0, 255)
  val g = (Color.green(color) + (255 - Color.green(color)) * amount).toInt().coerceIn(0, 255)
  val b = (Color.blue(color) + (255 - Color.blue(color)) * amount).toInt().coerceIn(0, 255)
  return Color.argb(a, r, g, b)
}

// ============================================================================
// 1. APPLE FITNESS-STYLE CONCENTRIC 3D TUBULAR GOAL RINGS
// ============================================================================

class NemoGoalRingsViewManager : SimpleViewManager<NemoGoalRingsView>() {
  override fun getName(): String = "NemoGoalRingsView"
  override fun createViewInstance(reactContext: ThemedReactContext): NemoGoalRingsView =
    NemoGoalRingsView(reactContext)

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    MapBuilder.of("topSelectIndex", MapBuilder.of("registrationName", "onSelectIndex"))

  @ReactProp(name = "itemsJson")
  fun setItemsJson(view: NemoGoalRingsView, json: String?) {
    view.setItemsJson(json ?: "[]")
  }

  @ReactProp(name = "selectedIndex", defaultInt = 0)
  fun setSelectedIndex(view: NemoGoalRingsView, index: Int) {
    view.setSelectedIndex(index)
  }

  @ReactProp(name = "darkMode", defaultBoolean = true)
  fun setDarkMode(view: NemoGoalRingsView, darkMode: Boolean) {
    view.setDarkMode(darkMode)
  }
}

class NemoGoalRingsView(context: Context) : View(context) {
  private data class RingItem(val label: String, val progress: Float, val color: Int)
  private var items: List<RingItem> = emptyList()
  private var selectedIndex: Int = 0
  private var darkMode: Boolean = true
  private var animFrac: Float = 1f
  private var animator: ValueAnimator? = null
  private var ringRadii: FloatArray = FloatArray(0)
  private var ringStroke: Float = 24f

  private val dp = resources.displayMetrics.density
  private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
  private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
  private val mainPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
  private val hiPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
  private val pctPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
  }
  private val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
  }
  private val arcRect = RectF()

  private val defaultPalette = intArrayOf(
    Color.parseColor("#3B82F6"),
    Color.parseColor("#22C55E"),
    Color.parseColor("#FB7185"),
    Color.parseColor("#F59E0B"),
  )

  fun setItemsJson(json: String) {
    val parsed = mutableListOf<RingItem>()
    try {
      val arr = JSONArray(json)
      val count = min(arr.length(), 4)
      for (i in 0 until count) {
        val obj = arr.getJSONObject(i)
        val label = obj.optString("label", "Goal ${i + 1}")
        val p = obj.optDouble("progress", 0.0).toFloat().coerceIn(0f, 1f)
        val c = parseColorSafe(obj.optString("color", ""), defaultPalette[i % defaultPalette.size])
        parsed.add(RingItem(label, p, c))
      }
    } catch (_: Throwable) {
    }
    items = parsed
    if (selectedIndex >= items.size) selectedIndex = max(0, items.size - 1)
    startReveal()
  }

  fun setSelectedIndex(index: Int) {
    selectedIndex = index.coerceIn(0, max(0, items.size - 1))
    invalidate()
  }

  fun setDarkMode(dark: Boolean) {
    darkMode = dark
    invalidate()
  }

  private fun startReveal() {
    animator?.cancel()
    animator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 760L
      interpolator = DecelerateInterpolator(2.2f)
      addUpdateListener {
        animFrac = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    super.onDetachedFromWindow()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (items.size <= 1) return false
    if (event.actionMasked == MotionEvent.ACTION_UP) {
      val cx = width * 0.5f
      val cy = height * 0.5f
      val dist = hypot((event.x - cx).toDouble(), (event.y - cy).toDouble()).toFloat()
      var bestIdx = -1
      var bestDiff = Float.MAX_VALUE
      for (i in ringRadii.indices) {
        val diff = abs(dist - ringRadii[i])
        if (diff < bestDiff && diff <= ringStroke * 0.95f) {
          bestDiff = diff
          bestIdx = i
        }
      }
      if (bestIdx >= 0) {
        selectedIndex = bestIdx
        dispatchSelectIndex(this, bestIdx)
        invalidate()
        return true
      }
    }
    return event.actionMasked == MotionEvent.ACTION_DOWN
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val count = items.size
    if (count == 0) return

    val size = min(width, height).toFloat()
    val cx = width * 0.5f
    val cy = height * 0.5f
    val stroke = when (count) {
      1 -> min(size * 0.135f, 22f * dp)
      2 -> min(size * 0.115f, 19f * dp)
      3 -> min(size * 0.095f, 16.5f * dp)
      else -> min(size * 0.082f, 14f * dp)
    }
    val gap = max(3.5f * dp, stroke * 0.26f)
    val outerRadius = size * 0.44f - stroke * 0.5f
    ringStroke = stroke
    ringRadii = FloatArray(count)

    for (i in 0 until count) {
      val item = items[i]
      val r = max(stroke * 1.1f, outerRadius - i * (stroke + gap))
      ringRadii[i] = r
      val isSel = i == selectedIndex
      val sweep = max(if (item.progress > 0.005f) 7f else 0f, item.progress * 360f * animFrac)

      // Recessed circular track
      trackPaint.strokeWidth = stroke
      trackPaint.color = if (darkMode) {
        Color.argb(if (isSel) 52 else 34, Color.red(item.color), Color.green(item.color), Color.blue(item.color))
      } else {
        Color.argb(if (isSel) 44 else 26, Color.red(item.color), Color.green(item.color), Color.blue(item.color))
      }
      canvas.drawCircle(cx, cy, r, trackPaint)

      if (sweep > 0.5f) {
        // 1. Soft 3D drop shadow under tubular arc
        arcRect.set(cx - r, cy - r + 2.5f * dp, cx + r, cy + r + 2.5f * dp)
        shadowPaint.strokeWidth = stroke * 1.02f
        shadowPaint.color = if (darkMode) Color.argb(120, 0, 0, 0) else Color.argb(45, 15, 23, 42)
        canvas.drawArc(arcRect, -90f, sweep, false, shadowPaint)

        // 2. Darker outer bevel rim
        arcRect.set(cx - r, cy - r, cx + r, cy + r)
        rimPaint.strokeWidth = stroke
        rimPaint.color = shadeColor(item.color, 0.72f)
        canvas.drawArc(arcRect, -90f, sweep, false, rimPaint)

        // 3. Vibrant main tubular body
        mainPaint.strokeWidth = stroke * 0.86f
        mainPaint.color = if (isSel) tintColor(item.color, 0.08f) else item.color
        canvas.drawArc(arcRect, -90f, sweep, false, mainPaint)

        // 4. Inner 3D cylindrical specular highlight ridge
        val hiOffset = stroke * 0.14f
        arcRect.set(cx - r - hiOffset * 0.25f, cy - r - hiOffset * 0.4f, cx + r - hiOffset * 0.25f, cy + r - hiOffset * 0.4f)
        hiPaint.strokeWidth = stroke * 0.24f
        hiPaint.color = Color.argb(if (isSel) 115 else 75, 255, 255, 255)
        canvas.drawArc(arcRect, -90f, sweep, false, hiPaint)
      }
    }

    // Center readout for the selected ring
    val sel = items[selectedIndex.coerceIn(0, count - 1)]
    val pct = min(100, Math.round(sel.progress * 100f))
    val innerHole = max(24f * dp, ringRadii.last() - stroke * 0.75f)
    pctPaint.color = if (darkMode) Color.parseColor("#F8FAFC") else Color.parseColor("#0F172A")
    pctPaint.textSize = min(innerHole * 0.52f, 24f * dp)
    canvas.drawText("$pct%", cx, cy + pctPaint.textSize * 0.22f, pctPaint)

    if (count > 1 && innerHole >= 28f * dp) {
      subPaint.color = if (darkMode) Color.parseColor("#94A0B8") else Color.parseColor("#64748B")
      subPaint.textSize = min(innerHole * 0.24f, 11f * dp)
      val shortLabel = if (sel.label.length > 9) sel.label.take(8) + "…" else sel.label
      canvas.drawText(shortLabel, cx, cy + pctPaint.textSize * 0.22f + subPaint.textSize * 1.35f, subPaint)
    }
  }
}

// ============================================================================
// 2. TRUE 3D EXTRUDED TILTED DONUT CHART
// ============================================================================

class NemoDonut3DViewManager : SimpleViewManager<NemoDonut3DView>() {
  override fun getName(): String = "NemoDonut3DView"
  override fun createViewInstance(reactContext: ThemedReactContext): NemoDonut3DView =
    NemoDonut3DView(reactContext)

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    MapBuilder.of("topSelectIndex", MapBuilder.of("registrationName", "onSelectIndex"))

  @ReactProp(name = "itemsJson")
  fun setItemsJson(view: NemoDonut3DView, json: String?) {
    view.setItemsJson(json ?: "[]")
  }

  @ReactProp(name = "selectedIndex", defaultInt = 0)
  fun setSelectedIndex(view: NemoDonut3DView, index: Int) {
    view.setSelectedIndex(index)
  }

  @ReactProp(name = "darkMode", defaultBoolean = true)
  fun setDarkMode(view: NemoDonut3DView, darkMode: Boolean) {
    view.setDarkMode(darkMode)
  }
}

class NemoDonut3DView(context: Context) : View(context) {
  private data class Slice(
    val label: String,
    val value: Double,
    val color: Int,
    var startDeg: Float = 0f,
    var sweepDeg: Float = 0f
  )

  private var slices: List<Slice> = emptyList()
  private var selectedIndex: Int = 0
  private var darkMode: Boolean = true
  private var revealFrac: Float = 1f
  private var popFrac: Float = 1f
  private var revealAnim: ValueAnimator? = null
  private var popAnim: ValueAnimator? = null

  private val dp = resources.displayMetrics.density
  private val tilt = 0.62f
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val path = Path()

  private val defaultPalette = intArrayOf(
    Color.parseColor("#7C5CFF"),
    Color.parseColor("#3B82F6"),
    Color.parseColor("#0EA5E9"),
    Color.parseColor("#F59E0B"),
    Color.parseColor("#FB7185"),
    Color.parseColor("#22C55E"),
  )

  fun setItemsJson(json: String) {
    val list = mutableListOf<Slice>()
    try {
      val arr = JSONArray(json)
      var total = 0.0
      for (i in 0 until arr.length()) {
        val o = arr.getJSONObject(i)
        val v = max(0.0, o.optDouble("value", 0.0))
        if (v > 0.0) {
          total += v
          list.add(
            Slice(
              o.optString("label", "Item"),
              v,
              parseColorSafe(o.optString("color", ""), defaultPalette[i % defaultPalette.size])
            )
          )
        }
      }
      var cur = -90f
      if (total > 0.0) {
        for (s in list) {
          val sw = ((s.value / total) * 360.0).toFloat()
          s.startDeg = cur
          s.sweepDeg = sw
          cur += sw
        }
      }
    } catch (_: Throwable) {
    }
    slices = list
    if (selectedIndex >= slices.size) selectedIndex = 0
    revealAnim?.cancel()
    revealAnim = ValueAnimator.ofFloat(0.15f, 1f).apply {
      duration = 700L
      interpolator = DecelerateInterpolator(2.0f)
      addUpdateListener {
        revealFrac = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  fun setSelectedIndex(index: Int) {
    val next = index.coerceIn(0, max(0, slices.size - 1))
    if (next == selectedIndex) {
      invalidate()
      return
    }
    selectedIndex = next
    animatePop()
  }

  fun setDarkMode(dark: Boolean) {
    darkMode = dark
    invalidate()
  }

  private fun animatePop() {
    popAnim?.cancel()
    popAnim = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 280L
      interpolator = DecelerateInterpolator(2.0f)
      addUpdateListener {
        popFrac = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onDetachedFromWindow() {
    revealAnim?.cancel()
    popAnim?.cancel()
    super.onDetachedFromWindow()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (slices.isEmpty()) return false
    if (event.actionMasked == MotionEvent.ACTION_UP) {
      val cx = width * 0.5f
      val cy = height * 0.44f
      val dx = event.x - cx
      val dy = (event.y - cy) / tilt
      val dist = hypot(dx.toDouble(), dy.toDouble()).toFloat()
      val rx = min(width * 0.42f, height * 0.48f)
      if (dist >= rx * 0.25f && dist <= rx * 1.15f) {
        var deg = Math.toDegrees(atan2(dy.toDouble(), dx.toDouble())).toFloat()
        if (deg < -90f) deg += 360f
        for (i in slices.indices) {
          val s = slices[i]
          val end = s.startDeg + s.sweepDeg
          if ((deg >= s.startDeg && deg <= end) || (deg + 360f >= s.startDeg && deg + 360f <= end)) {
            selectedIndex = i
            dispatchSelectIndex(this, i)
            animatePop()
            return true
          }
        }
      }
    }
    return event.actionMasked == MotionEvent.ACTION_DOWN
  }

  private fun buildAnnulusTop(cx: Float, cy: Float, rx: Float, ry: Float, irx: Float, iry: Float, startDeg: Float, sweepDeg: Float) {
    path.reset()
    val steps = max(8, (sweepDeg / 4f).toInt())
    for (k in 0..steps) {
      val rad = Math.toRadians((startDeg + sweepDeg * k / steps).toDouble())
      val x = cx + rx * cos(rad).toFloat()
      val y = cy + ry * sin(rad).toFloat()
      if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    for (k in steps downTo 0) {
      val rad = Math.toRadians((startDeg + sweepDeg * k / steps).toDouble())
      val x = cx + irx * cos(rad).toFloat()
      val y = cy + iry * sin(rad).toFloat()
      path.lineTo(x, y)
    }
    path.close()
  }

  private fun buildCurvedWall(cx: Float, cy: Float, rx: Float, ry: Float, depth: Float, a0: Float, a1: Float) {
    path.reset()
    val sweep = a1 - a0
    val steps = max(6, (abs(sweep) / 4f).toInt())
    for (k in 0..steps) {
      val rad = Math.toRadians((a0 + sweep * k / steps).toDouble())
      val x = cx + rx * cos(rad).toFloat()
      val y = cy + ry * sin(rad).toFloat()
      if (k == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    for (k in steps downTo 0) {
      val rad = Math.toRadians((a0 + sweep * k / steps).toDouble())
      val x = cx + rx * cos(rad).toFloat()
      val y = cy + ry * sin(rad).toFloat() + depth
      path.lineTo(x, y)
    }
    path.close()
  }

  private fun intersectArcRange(start: Float, sweep: Float, rangeStart: Float, rangeEnd: Float): List<Pair<Float, Float>> {
    val result = mutableListOf<Pair<Float, Float>>()
    val shifts = floatArrayOf(-360f, 0f, 360f)
    for (sh in shifts) {
      val s = max(start + sh, rangeStart)
      val e = min(start + sweep + sh, rangeEnd)
      if (e - s > 0.5f) result.add(Pair(s, e))
    }
    return result
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (slices.isEmpty()) return

    val cxBase = width * 0.5f
    val cyBase = height * 0.43f
    val rx = min(width * 0.40f, (height * 0.46f) / tilt) * revealFrac
    val ry = rx * tilt
    val irx = rx * 0.48f
    val iry = ry * 0.48f
    val depth = max(14f * dp, rx * 0.26f)
    val explodeDist = 9f * dp * popFrac

    // Soft elliptical drop shadow on studio floor
    fillPaint.shader = null
    fillPaint.color = if (darkMode) Color.argb(95, 0, 0, 0) else Color.argb(36, 15, 23, 42)
    canvas.drawOval(cxBase - rx * 0.96f, cyBase - ry * 0.92f + depth + 6f * dp, cxBase + rx * 0.96f, cyBase + ry * 0.96f + depth + 6f * dp, fillPaint)

    // Helper for slice offset (explode selected slice outward + slight lift)
    fun offsetFor(idx: Int): Pair<Float, Float> {
      if (idx != selectedIndex || slices.size <= 1) return Pair(cxBase, cyBase)
      val s = slices[idx]
      val midRad = Math.toRadians((s.startDeg + s.sweepDeg * 0.5f).toDouble())
      return Pair(
        cxBase + explodeDist * cos(midRad).toFloat(),
        cyBase + explodeDist * tilt * sin(midRad).toFloat() - 3f * dp * popFrac
      )
    }

    // PASS 1: Inner hole back walls (angles 180..360, visible inside the top cutout)
    for (i in slices.indices) {
      val s = slices[i]
      val (cx, cy) = offsetFor(i)
      val segs = intersectArcRange(s.startDeg, s.sweepDeg, 180f, 360f)
      for ((a0, a1) in segs) {
        buildCurvedWall(cx, cy, irx, iry, depth, a0, a1)
        fillPaint.shader = LinearGradient(
          cx - irx, cy, cx + irx, cy + depth,
          shadeColor(s.color, 0.42f), shadeColor(s.color, 0.68f),
          Shader.TileMode.CLAMP
        )
        canvas.drawPath(path, fillPaint)
      }
    }

    // PASS 2: Outer curved front walls (angles 0..180, facing the viewer)
    // Draw non-selected first, selected last so exploded wall layers cleanly in front
    val drawOrder = slices.indices.sortedBy { if (it == selectedIndex) 1 else 0 }
    for (i in drawOrder) {
      val s = slices[i]
      val (cx, cy) = offsetFor(i)
      val segs = intersectArcRange(s.startDeg, s.sweepDeg, 0f, 180f)
      for ((a0, a1) in segs) {
        buildCurvedWall(cx, cy, rx, ry, depth, a0, a1)
        fillPaint.shader = LinearGradient(
          cx - rx, cy, cx + rx, cy + depth,
          shadeColor(s.color, 0.68f), shadeColor(s.color, 0.46f),
          Shader.TileMode.CLAMP
        )
        canvas.drawPath(path, fillPaint)
      }
    }

    // PASS 3: Top beveled donut faces
    for (i in drawOrder) {
      val s = slices[i]
      val (cx, cy) = offsetFor(i)
      val isSel = i == selectedIndex
      val gapDeg = if (slices.size > 1) 1.4f else 0f
      val sw = max(1f, s.sweepDeg - gapDeg)
      buildAnnulusTop(cx, cy, rx, ry, irx, iry, s.startDeg + gapDeg * 0.5f, sw)

      fillPaint.shader = LinearGradient(
        cx - rx * 0.6f, cy - ry, cx + rx * 0.7f, cy + ry,
        tintColor(s.color, if (isSel) 0.24f else 0.14f),
        shadeColor(s.color, if (isSel) 0.96f else 0.86f),
        Shader.TileMode.CLAMP
      )
      canvas.drawPath(path, fillPaint)

      // Crisp subtle top bevel rim
      strokePaint.strokeWidth = if (isSel) 1.5f * dp else 0.8f * dp
      strokePaint.color = if (isSel) Color.argb(175, 255, 255, 255) else Color.argb(55, 255, 255, 255)
      canvas.drawPath(path, strokePaint)
    }
    fillPaint.shader = null
  }
}

// ============================================================================
// 3. TRUE ISOMETRIC 3D EXTRUDED PRISM BAR CHART ON PEDESTAL BASE
// ============================================================================

class NemoBarChart3DViewManager : SimpleViewManager<NemoBarChart3DView>() {
  override fun getName(): String = "NemoBarChart3DView"
  override fun createViewInstance(reactContext: ThemedReactContext): NemoBarChart3DView =
    NemoBarChart3DView(reactContext)

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    MapBuilder.of("topSelectIndex", MapBuilder.of("registrationName", "onSelectIndex"))

  @ReactProp(name = "itemsJson")
  fun setItemsJson(view: NemoBarChart3DView, json: String?) {
    view.setItemsJson(json ?: "[]")
  }

  @ReactProp(name = "selectedIndex", defaultInt = 0)
  fun setSelectedIndex(view: NemoBarChart3DView, index: Int) {
    view.setSelectedIndex(index)
  }

  @ReactProp(name = "darkMode", defaultBoolean = true)
  fun setDarkMode(view: NemoBarChart3DView, darkMode: Boolean) {
    view.setDarkMode(darkMode)
  }
}

class NemoBarChart3DView(context: Context) : View(context) {
  private data class BarItem(
    val label: String,
    val emoji: String,
    val budget: Double,
    val spent: Double,
    val valueText: String,
    val color: Int
  )

  private var items: List<BarItem> = emptyList()
  private var selectedIndex: Int = 0
  private var darkMode: Boolean = true
  private var animFrac: Float = 1f
  private var animator: ValueAnimator? = null
  private var colCenters: FloatArray = FloatArray(0)

  private val dp = resources.displayMetrics.density
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val valueTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textAlign = Paint.Align.CENTER
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
  }
  private val emojiPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
  private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
  private val path = Path()
  private val pillRect = RectF()

  private val defaultPalette = intArrayOf(
    Color.parseColor("#7C5CFF"),
    Color.parseColor("#3B82F6"),
    Color.parseColor("#0EA5E9"),
    Color.parseColor("#F59E0B"),
    Color.parseColor("#FB7185"),
    Color.parseColor("#22C55E"),
  )

  fun setItemsJson(json: String) {
    val parsed = mutableListOf<BarItem>()
    try {
      val arr = JSONArray(json)
      val count = min(arr.length(), 6)
      for (i in 0 until count) {
        val o = arr.getJSONObject(i)
        val fallbackVal = max(0.0, o.optDouble("value", 0.0))
        val budget = max(0.0, o.optDouble("budget", fallbackVal))
        val spent = max(0.0, o.optDouble("spent", 0.0))
        parsed.add(
          BarItem(
            label = o.optString("label", "Cat"),
            emoji = o.optString("emoji", ""),
            budget = budget,
            spent = spent,
            valueText = o.optString("valueText", "0"),
            color = parseColorSafe(o.optString("color", ""), defaultPalette[i % defaultPalette.size])
          )
        )
      }
    } catch (_: Throwable) {
    }
    items = parsed
    if (selectedIndex >= items.size) selectedIndex = max(0, items.size - 1)
    animator?.cancel()
    animator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 720L
      interpolator = DecelerateInterpolator(2.2f)
      addUpdateListener {
        animFrac = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  fun setSelectedIndex(index: Int) {
    selectedIndex = index.coerceIn(0, max(0, items.size - 1))
    invalidate()
  }

  fun setDarkMode(dark: Boolean) {
    darkMode = dark
    invalidate()
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    super.onDetachedFromWindow()
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (items.isEmpty()) return false
    if (event.actionMasked == MotionEvent.ACTION_UP) {
      var best = 0
      var bestDist = Float.MAX_VALUE
      for (i in colCenters.indices) {
        val d = abs(event.x - colCenters[i])
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      }
      selectedIndex = best
      dispatchSelectIndex(this, best)
      invalidate()
      return true
    }
    return event.actionMasked == MotionEvent.ACTION_DOWN
  }

  private fun drawPrism(
    canvas: Canvas,
    x0: Float,
    x1: Float,
    x2: Float,
    yTop: Float,
    yBot: Float,
    sideDx: Float,
    sideDy: Float,
    frontTop: Int,
    frontBot: Int,
    sideTop: Int,
    sideBot: Int,
    capCol: Int,
    edgeCol: Int,
    edgeWidth: Float
  ) {
    // 1. Front Face
    fillPaint.shader = LinearGradient(x0, yTop, x1, yBot, frontTop, frontBot, Shader.TileMode.CLAMP)
    canvas.drawRect(x0, yTop, x1, yBot, fillPaint)

    // 2. Right Shaded 3D Side Face
    path.reset()
    path.moveTo(x1, yTop)
    path.lineTo(x2, yTop - sideDy)
    path.lineTo(x2, yBot - sideDy)
    path.lineTo(x1, yBot)
    path.close()
    fillPaint.shader = LinearGradient(x1, yTop, x2, yBot, sideTop, sideBot, Shader.TileMode.CLAMP)
    canvas.drawPath(path, fillPaint)

    // 3. Top Isometric Cap
    path.reset()
    path.moveTo(x0, yTop)
    path.lineTo(x0 + sideDx, yTop - sideDy)
    path.lineTo(x2, yTop - sideDy)
    path.lineTo(x1, yTop)
    path.close()
    fillPaint.shader = null
    fillPaint.color = capCol
    canvas.drawPath(path, fillPaint)

    // 4. Crisp 3D Glass / Specular Edges
    if (edgeWidth > 0f) {
      strokePaint.strokeWidth = edgeWidth
      strokePaint.color = edgeCol
      canvas.drawRect(x0, yTop, x1, yBot, strokePaint)
      canvas.drawLine(x0, yTop, x0 + sideDx, yTop - sideDy, strokePaint)
      canvas.drawLine(x1, yTop, x2, yTop - sideDy, strokePaint)
      canvas.drawLine(x0 + sideDx, yTop - sideDy, x2, yTop - sideDy, strokePaint)
      canvas.drawLine(x2, yTop - sideDy, x2, yBot - sideDy, strokePaint)
      canvas.drawLine(x1, yBot, x2, yBot - sideDy, strokePaint)
    }
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val n = items.size
    if (n == 0) return

    val w = width.toFloat()
    val h = height.toFloat()
    val padX = 16f * dp
    val topCalloutSpace = 44f * dp
    val bottomLabelSpace = 44f * dp
    val baseY = h - bottomLabelSpace
    val maxBarH = max(40f * dp, baseY - topCalloutSpace)

    // Subtle 3D frosted floor pedestal slab
    val pedDepthY = 12f * dp
    val pedLeft = padX * 0.6f
    val pedRight = w - padX * 0.6f
    path.reset()
    path.moveTo(pedLeft + 10f * dp, baseY - 4f * dp)
    path.lineTo(pedRight - 2f * dp, baseY - 4f * dp)
    path.lineTo(pedRight - 10f * dp, baseY + pedDepthY)
    path.lineTo(pedLeft + 2f * dp, baseY + pedDepthY)
    path.close()
    fillPaint.shader = null
    fillPaint.color = if (darkMode) Color.parseColor("#1D2130") else Color.parseColor("#E6EAF4")
    canvas.drawPath(path, fillPaint)

    fillPaint.color = if (darkMode) Color.parseColor("#121520") else Color.parseColor("#D4DBE9")
    canvas.drawRect(pedLeft + 2f * dp, baseY + pedDepthY, pedRight - 10f * dp, baseY + pedDepthY + 4f * dp, fillPaint)

    val maxVal = max(1.0, items.maxOf { max(it.budget, it.spent) })
    val usableW = w - padX * 2f
    val slotW = usableW / n
    val frontW = min(32f * dp, slotW * 0.48f)
    val sideDx = frontW * 0.36f
    val sideDy = frontW * 0.24f

    colCenters = FloatArray(n)

    for (i in 0 until n) {
      val item = items[i]
      val cx = padX + slotW * (i + 0.5f)
      colCenters[i] = cx
      val isSel = i == selectedIndex

      val x0 = cx - (frontW + sideDx) * 0.5f
      val x1 = x0 + frontW
      val x2 = x1 + sideDx
      val yBot = baseY + 4f * dp

      // Outer translucent 3D glass prism height = budget capacity (or spent if unbudgeted)
      val outerVal = max(item.budget, item.spent)
      val outerFrac = (outerVal / maxVal).toFloat().coerceIn(0.14f, 1f)
      val outerH = max(24f * dp, maxBarH * outerFrac)
      val yOuterTop = yBot - outerH

      // Contact shadow on pedestal
      fillPaint.shader = null
      fillPaint.color = if (darkMode) Color.argb(105, 0, 0, 0) else Color.argb(40, 15, 23, 42)
      canvas.drawOval(x0 - 3f * dp, yBot - 2f * dp, x2 + 3f * dp, yBot + 6f * dp, fillPaint)

      // 1. Draw Inner Solid Colored 3D Prism ONLY up to actual amount spent!
      val spentH = if (item.spent > 0.0) {
        val rawSpentFrac = (item.spent / maxVal).toFloat().coerceIn(0.05f, 1f) * animFrac
        max(10f * dp, maxBarH * rawSpentFrac)
      } else {
        0f
      }

      // Draw translucent glass back-fill first so inner liquid prism glows inside it
      val glassFrontTop = if (darkMode) Color.argb(30, 226, 232, 240) else Color.argb(40, 100, 116, 139)
      val glassFrontBot = if (darkMode) Color.argb(14, 148, 163, 184) else Color.argb(22, 100, 116, 139)
      val glassSideTop = if (darkMode) Color.argb(20, 148, 163, 184) else Color.argb(52, 100, 116, 139)
      val glassSideBot = if (darkMode) Color.argb(10, 100, 116, 139) else Color.argb(30, 71, 85, 105)
      val glassCap = if (darkMode) Color.argb(38, 248, 250, 252) else Color.argb(34, 148, 163, 184)
      val glassEdge = if (isSel) {
        Color.argb(if (darkMode) 175 else 155, Color.red(item.color), Color.green(item.color), Color.blue(item.color))
      } else {
        if (darkMode) Color.argb(68, 226, 232, 240) else Color.argb(72, 100, 116, 139)
      }

      // Outer Transparent Glass Budget Prism
      drawPrism(
        canvas, x0, x1, x2, yOuterTop, yBot, sideDx, sideDy,
        glassFrontTop, glassFrontBot, glassSideTop, glassSideBot, glassCap,
        glassEdge, if (isSel) 1.35f * dp else 0.9f * dp
      )

      // Vivid Colored Inner Prism strictly for Actual Spent (inset 1.5dp inside glass walls)
      if (spentH > 1f) {
        val inset = 1.5f * dp
        val ix0 = x0 + inset
        val ix1 = x1 - inset * 0.6f
        val ix2 = x2 - inset
        val isideDx = ix2 - ix1
        val isideDy = sideDy * (isideDx / max(1f, sideDx))
        val iyTop = yBot - spentH
        drawPrism(
          canvas, ix0, ix1, ix2, iyTop, yBot - 0.5f * dp, isideDx, isideDy,
          tintColor(item.color, if (isSel) 0.18f else 0.08f),
          shadeColor(item.color, 0.82f),
          shadeColor(item.color, 0.72f),
          shadeColor(item.color, 0.46f),
          tintColor(item.color, if (isSel) 0.40f else 0.28f),
          Color.argb(if (isSel) 160 else 65, 255, 255, 255),
          if (isSel) 1.1f * dp else 0.6f * dp
        )
      }

      // 4. Floating callout stem + compact pill showing actual spent above the glass prism
      val stemTopX = cx
      val stemTopY = yOuterTop - sideDy - 12f * dp
      strokePaint.strokeWidth = 1.2f * dp
      strokePaint.color = if (isSel) item.color else Color.argb(120, Color.red(item.color), Color.green(item.color), Color.blue(item.color))
      canvas.drawLine(x0 + (frontW + sideDx) * 0.5f, yOuterTop - sideDy * 0.5f, stemTopX, stemTopY + 5f * dp, strokePaint)

      valueTextPaint.textSize = 10f * dp
      val txtW = valueTextPaint.measureText(item.valueText)
      val pillW = max(28f * dp, txtW + 10f * dp)
      val pillH = 17f * dp
      val pillCx = stemTopX.coerceIn(pillW * 0.5f + 4f * dp, w - pillW * 0.5f - 4f * dp)
      val pillTop = max(3f * dp, stemTopY - pillH + 5f * dp)
      pillRect.set(pillCx - pillW * 0.5f, pillTop, pillCx + pillW * 0.5f, pillTop + pillH)

      pillPaint.color = if (isSel) item.color else (if (darkMode) Color.parseColor("#232736") else Color.parseColor("#FFFFFF"))
      canvas.drawRoundRect(pillRect, pillH * 0.5f, pillH * 0.5f, pillPaint)
      if (!isSel) {
        strokePaint.strokeWidth = 1f * dp
        strokePaint.color = Color.argb(95, Color.red(item.color), Color.green(item.color), Color.blue(item.color))
        canvas.drawRoundRect(pillRect, pillH * 0.5f, pillH * 0.5f, strokePaint)
      }
      valueTextPaint.color = if (isSel) Color.WHITE else (if (darkMode) Color.parseColor("#E2E8F0") else Color.parseColor("#0F172A"))
      canvas.drawText(item.valueText, pillCx, pillTop + pillH * 0.72f, valueTextPaint)

      // 5. Category emoji + adaptive full-width label (fixes unnecessary "Transpo..." truncation!)
      if (item.emoji.isNotEmpty()) {
        emojiPaint.textSize = 14f * dp
        canvas.drawText(item.emoji, cx, baseY + pedDepthY + 18f * dp, emojiPaint)
      }
      labelPaint.textSize = 9.5f * dp
      labelPaint.color = if (isSel) {
        if (darkMode) Color.parseColor("#F8FAFC") else Color.parseColor("#0F172A")
      } else {
        if (darkMode) Color.parseColor("#94A0B8") else Color.parseColor("#64748B")
      }
      labelPaint.typeface = Typeface.create(Typeface.DEFAULT, if (isSel) Typeface.BOLD else Typeface.NORMAL)
      val maxChars = (slotW / (6.4f * dp)).toInt().coerceIn(6, 15)
      val shortName = if (item.label.length > maxChars) item.label.take(maxChars - 1) + "…" else item.label
      canvas.drawText(shortName, cx, baseY + pedDepthY + 31f * dp, labelPaint)
    }
    fillPaint.shader = null
  }
}
