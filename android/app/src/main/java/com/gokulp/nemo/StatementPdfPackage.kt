package com.gokulp.nemo

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.roundToInt

// Preserve word spacing within descriptions while separating visually distinct columns.
private class StatementTextStripper : PDFTextStripper() {
  val output = StringBuilder()
  private var previousRight: Float? = null
  override fun writeString(text: String, positions: MutableList<TextPosition>) {
    if (output.length >= 500000 || positions.isEmpty()) return
    val first = positions.first()
    val last = positions.last()
    previousRight?.let { right ->
      val gap = first.xDirAdj - right
      output.append(if (gap > max(4f, first.widthOfSpace * 2f)) "  " else " ")
    }
    output.append(text)
    previousRight = last.xDirAdj + last.widthDirAdj
  }
  override fun writeWordSeparator() = Unit
  override fun writeLineSeparator() {
    output.append('\n')
    previousRight = null
  }
  override fun writePageEnd() {
    output.append('\n')
    previousRight = null
  }
}

class StatementPdfPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(StatementPdfModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class StatementPdfModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  override fun getName() = "StatementPdf"

  private fun validatedCachedPdf(uri: String): File {
    val parsed = Uri.parse(uri)
    require(parsed.scheme == "file")
    val file = File(requireNotNull(parsed.path)).canonicalFile
    require(file.path.startsWith(context.cacheDir.canonicalPath + File.separator))
    require(file.isFile && file.length() <= 5L * 1024 * 1024)
    return file
  }

  private fun renderFirstPageThumbnail(file: File): String? {
    return try {
      ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { fd ->
        PdfRenderer(fd).use { renderer ->
          if (renderer.pageCount <= 0) return null
          renderer.openPage(0).use { page ->
            val targetWidth = 360
            val scale = targetWidth.toFloat() / max(1, page.width).toFloat()
            val targetHeight = max(1, (page.height * scale).roundToInt()).coerceAtMost(560)
            val bitmap = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            canvas.drawColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            val outFile = File(context.cacheDir, "nemo-pdf-preview-${System.currentTimeMillis()}.jpg")
            FileOutputStream(outFile).use { stream ->
              bitmap.compress(Bitmap.CompressFormat.JPEG, 84, stream)
            }
            bitmap.recycle()
            Uri.fromFile(outFile).toString()
          }
        }
      }
    } catch (_: Exception) {
      null
    }
  }

  @ReactMethod
  fun extract(uri: String, promise: Promise) {
    worker.execute {
      try {
        val file = validatedCachedPdf(uri)
        PDFBoxResourceLoader.init(context)
        val text = PDDocument.load(file).use { document ->
          require(!document.isEncrypted && document.numberOfPages <= 100)
          val stripper = StatementTextStripper().apply { sortByPosition = true }
          stripper.getText(document)
          stripper.output.toString().take(500000)
        }
        promise.resolve(text)
      } catch (e: Exception) { promise.reject("PDF_READ", "Unable to read this PDF.") }
    }
  }

  @ReactMethod
  fun inspect(uri: String, promise: Promise) {
    worker.execute {
      try {
        val file = validatedCachedPdf(uri)
        PDFBoxResourceLoader.init(context)
        var pageCount = 0
        val text = PDDocument.load(file).use { document ->
          require(!document.isEncrypted && document.numberOfPages <= 100)
          pageCount = document.numberOfPages
          val stripper = StatementTextStripper().apply { sortByPosition = true }
          stripper.getText(document)
          stripper.output.toString().take(500000)
        }
        val previewUri = renderFirstPageThumbnail(file)
        val hasExtractableText = text.replace(Regex("\\s+"), "").length >= 12
        val map = Arguments.createMap().apply {
          putString("text", text)
          putInt("pageCount", pageCount)
          putBoolean("hasExtractableText", hasExtractableText)
          if (previewUri != null) putString("previewUri", previewUri)
        }
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("PDF_READ", "Unable to read this PDF.")
      }
    }
  }
}
