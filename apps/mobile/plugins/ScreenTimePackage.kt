package com.macr0nnie.lifeos

import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Process
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import kotlin.math.max

class ScreenTimePackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ScreenTimeModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class ScreenTimeModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "LifeOSScreenTime"

  private fun permitted(): Boolean {
    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
  }

  @ReactMethod fun hasPermission(promise: Promise) { promise.resolve(permitted()) }
  @ReactMethod fun backgroundRestricted(promise: Promise) {
    promise.resolve((context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).isBackgroundRestricted)
  }
  @ReactMethod fun openSettings(promise: Promise) {
    try {
      context.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(true)
    } catch (e: Exception) { promise.reject("SETTINGS", "Could not open Android Usage Access") }
  }

  // One active foreground package at a time. No timestamps, raw events or contents leave this native module.
  @ReactMethod fun readWeek(promise: Promise) {
    if (!permitted()) { promise.reject("DENIED", "Usage Access is not granted"); return }
    try {
      val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val now = System.currentTimeMillis()
      val formatter = SimpleDateFormat("yyyy-MM-dd", Locale.US)
      val days = Arguments.createArray()
      for (ago in 6 downTo 0) {
        val day = Calendar.getInstance().apply {
          set(Calendar.HOUR_OF_DAY,0);set(Calendar.MINUTE,0);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
          add(Calendar.DAY_OF_YEAR,-ago)
        }
        val start=day.timeInMillis
        val end= minOf(now,(day.clone() as Calendar).apply{ add(Calendar.DAY_OF_YEAR,1) }.timeInMillis)
        if (end<=start) continue
        // Warm up from the preceding day to establish state across midnight, without assuming any usage in gaps.
        val warm=(day.clone() as Calendar).apply{add(Calendar.DAY_OF_YEAR,-1)}.timeInMillis
        val events=manager.queryEvents(warm,end) ?: continue
        var active:String?=null
        var began=start
        val spans=mutableMapOf<String,Long>()
        fun close(at:Long) {
          val name=active
          if(name!=null) {
            val elapsed=max(0L,minOf(at,end)-max(began,start))
            if(elapsed>0) spans[name]=(spans[name]?:0L)+elapsed
          }
          active=null
        }
        val e=UsageEvents.Event()
        while(events.hasNextEvent()) {
          events.getNextEvent(e)
          when(e.eventType) {
            UsageEvents.Event.MOVE_TO_FOREGROUND -> {
              if(active!=e.packageName){ close(e.timeStamp);active=e.packageName;began=e.timeStamp }
            }
            UsageEvents.Event.MOVE_TO_BACKGROUND -> if(active==e.packageName) close(e.timeStamp)
            UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_SHOWN, UsageEvents.Event.DEVICE_SHUTDOWN -> close(e.timeStamp)
          }
        }
        close(end)
        val apps=Arguments.createArray()
        // Labels/categories are optional fallbacks; Android package visibility may restrict either.
        val pm=context.packageManager
        for((pkg,ms) in spans.entries.sortedByDescending{it.value}) {
          val seconds=(ms/1000L).toInt()
          if(seconds<=0) continue
          val item=Arguments.createMap()
          item.putString("packageName",pkg)
          item.putInt("seconds",seconds)
          try {
            val info=pm.getApplicationInfo(pkg,0)
            item.putString("label",pm.getApplicationLabel(info).toString().take(120))
            val cat=when(info.category){
              ApplicationInfo.CATEGORY_GAME -> "game"
              ApplicationInfo.CATEGORY_AUDIO -> "audio"
              ApplicationInfo.CATEGORY_VIDEO -> "video"
              ApplicationInfo.CATEGORY_IMAGE -> "image"
              ApplicationInfo.CATEGORY_SOCIAL -> "social"
              ApplicationInfo.CATEGORY_NEWS -> "news"
              ApplicationInfo.CATEGORY_MAPS -> "maps"
              ApplicationInfo.CATEGORY_PRODUCTIVITY -> "productivity"
              ApplicationInfo.CATEGORY_ACCESSIBILITY -> "accessibility"
              else -> null
            }
            if(cat!=null)item.putString("category",cat) else item.putNull("category")
          } catch(ex:Exception){item.putNull("label");item.putNull("category")}
          apps.pushMap(item)
        }
        // Empty event history is unknown, not a zero-minute day.
        if(apps.size()>0){val row=Arguments.createMap();row.putString("date",formatter.format(day.time));row.putArray("apps",apps);days.pushMap(row)}
      }
      if(!permitted()){promise.reject("DENIED","Usage Access was revoked");return}
      promise.resolve(days)
    } catch(e:Exception) { promise.reject("READ_FAILED","Could not read Android screen usage") }
  }
}