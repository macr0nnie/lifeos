package com.macr0nnie.lifeos

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.security.MessageDigest
import java.util.concurrent.Executors

class AppUpdatePackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(AppUpdateModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class AppUpdateModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "LifeOSAppUpdate"
  private val worker = Executors.newSingleThreadExecutor()
  private val limit = 200L * 1024 * 1024
  private fun installed() = ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
  private fun file(code: Long) = File(File(ctx.cacheDir, "lifeos-updates").apply { mkdirs() }, "lifeos-$code.apk")
  private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it.toInt() and 255) }
  private fun sha(f: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    f.inputStream().use { stream ->
      val buffer = ByteArray(65536)
      while (true) { val n = stream.read(buffer); if (n < 0) break; digest.update(buffer, 0, n) }
    }
    return hex(digest.digest())
  }
  private fun valid(f: File, code: Long, bytes: Long, expected: String): Boolean {
    if (!f.isFile || f.length() != bytes || code <= installed().longVersionCode || bytes !in 1..limit || !expected.matches(Regex("[a-f0-9]{64}"))) return false
    if (sha(f) != expected) return false
    val info = ctx.packageManager.getPackageArchiveInfo(f.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES) ?: return false
    val current = installed().signingInfo?.apkContentsSigners?.map { hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }?.toSet() ?: return false
    val candidate = info.signingInfo?.apkContentsSigners?.map { hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }?.toSet() ?: return false
    return info.packageName == ctx.packageName && info.longVersionCode == code && candidate.isNotEmpty() && candidate == current
  }
  @ReactMethod fun installedVersion(promise: Promise) {
    try { val p = installed(); val value = Arguments.createMap(); value.putDouble("code", p.longVersionCode.toDouble()); value.putString("name", p.versionName); promise.resolve(value) }
    catch (e: Exception) { promise.reject("VERSION", "Could not read installed version") }
  }
  @ReactMethod fun download(origin: String, version: Double, length: Double, digest: String, promise: Promise) {
    worker.execute {
      val code = version.toLong(); val bytes = length.toLong(); var tmp: File? = null
      try {
        if (code.toDouble() != version || length.toLong().toDouble() != length || code <= installed().longVersionCode || code > Int.MAX_VALUE || bytes !in 1..limit || !digest.matches(Regex("[a-f0-9]{64}"))) throw IllegalArgumentException()
        val uri = java.net.URI(origin)
        if (uri.scheme != "https" || uri.host == null || uri.userInfo != null || uri.rawQuery != null || uri.rawFragment != null || (uri.rawPath != "" && uri.rawPath != "/")) throw IllegalArgumentException()
        val target = file(code)
        if (valid(target,code,bytes,digest)) { promise.resolve(true); return@execute }
        val part = File(target.parentFile, target.name + ".part")
        tmp = part
        part.delete()
        val url = URL(origin.trimEnd('/') + "/android-updates/lifeos-$code.apk")
        val conn = url.openConnection() as HttpsURLConnection
        conn.instanceFollowRedirects = false
        conn.connectTimeout = 12000; conn.readTimeout = 30000
        try {
          if (conn.responseCode != 200 || (conn.contentLengthLong >= 0 && conn.contentLengthLong != bytes)) throw IllegalStateException()
          conn.inputStream.use { input -> part.outputStream().use { output ->
            val buffer = ByteArray(65536); var total = 0L
            while (true) { val n = input.read(buffer); if (n < 0) break; total += n; if (total > bytes) throw IllegalStateException(); output.write(buffer,0,n) }
            if (total != bytes) throw IllegalStateException()
          } }
        } finally { conn.disconnect() }
        if (!valid(part,code,bytes,digest)) throw IllegalStateException()
        target.delete()
        if (!part.renameTo(target)) throw IllegalStateException()
        target.parentFile?.listFiles()?.filter { it.isFile && it != target && it.name.matches(Regex("lifeos-[0-9]+\\.apk(\\.part)?")) }?.forEach { it.delete() }
        promise.resolve(true)
      } catch (e: Exception) { tmp?.delete(); promise.reject("DOWNLOAD", "Update download or verification failed. Retry when connected.") }
    }
  }
  @ReactMethod fun install(version: Double, length: Double, digest: String, promise: Promise) {
    worker.execute {
      try {
        val code = version.toLong(); val bytes = length.toLong()
        val apk = file(code)
        if (code.toDouble() != version || bytes.toDouble() != length || !valid(apk,code,bytes,digest)) throw IllegalStateException()
        if (!ctx.packageManager.canRequestPackageInstalls()) {
          ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          promise.resolve("permission"); return@execute
        }
        val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".updates", apk)
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(intent)
        promise.resolve("installer")
      } catch (e: Exception) { promise.reject("INSTALL", "Update could not be opened. Check for updates again.") }
    }
  }
}
