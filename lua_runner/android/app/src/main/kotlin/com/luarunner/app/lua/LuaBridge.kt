package com.luarunner.app.lua

import android.content.res.AssetManager
import com.luarunner.app.logging.NativeEventBus

object LuaBridge {
    init {
        System.loadLibrary("lua_engine")
    }

    @JvmStatic
    external fun nativeInit(assetManager: AssetManager, filesDirPath: String)

    @JvmStatic
    external fun nativeRunFile(
        filePath: String,
        targetPackage: String,
        maxInstructions: Long
    ): Boolean

    @JvmStatic
    external fun nativeRunAssetSync(
        assetName: String,
        targetPackage: String,
        maxInstructions: Long
    ): String

    @JvmStatic
    external fun nativeCancel()

    @JvmStatic
    external fun nativeShutdown()

    @JvmStatic
    fun onNativeConsole(stream: String, message: String) {
        NativeEventBus.emitConsole(stream, message)
    }
}
