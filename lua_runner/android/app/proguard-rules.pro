-keepattributes Signature,InnerClasses,EnclosingMethod,Exceptions
-keep class com.luarunner.app.lua.LuaBridge { *; }
-keep class com.luarunner.app.service.LuaUserService {
    public <init>(...);
    *;
}
-keep interface com.luarunner.app.ILuaUserService { *; }
-keep class com.luarunner.app.ILuaUserService** { *; }
-keep interface com.luarunner.app.ILuaOutputCallback { *; }
-keep class com.luarunner.app.ILuaOutputCallback** { *; }
-keep class rikka.shizuku.** { *; }
-keep class moe.shizuku.** { *; }
-dontwarn rikka.shizuku.**
-dontwarn moe.shizuku.**
