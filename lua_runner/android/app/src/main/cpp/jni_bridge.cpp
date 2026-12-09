#include "lua_host.hpp"
#include <android/asset_manager_jni.h>
#include <android/log.h>
#include <condition_variable>
#include <memory>
#include <mutex>

namespace {
std::mutex g_sessionMutex;
std::condition_variable g_idleCv;
std::shared_ptr<LuaSession> g_activeSession;
}

HostContext& getHostContext() {
    static HostContext ctx;
    return ctx;
}

JniLocalScope::JniLocalScope(JavaVM* vm, jint capacity) : vm_(vm) {
    if (!vm_) return;
    jint res = vm_->GetEnv(reinterpret_cast<void**>(&env_), JNI_VERSION_1_6);
    if (res == JNI_EDETACHED) {
        if (vm_->AttachCurrentThread(&env_, nullptr) == JNI_OK) {
            attachedHere_ = true;
        } else {
            env_ = nullptr;
            return;
        }
    } else if (res != JNI_OK) {
        env_ = nullptr;
        return;
    }

    if (env_ && env_->PushLocalFrame(capacity) == JNI_OK) {
        pushedFrame_ = true;
    }
}

JniLocalScope::~JniLocalScope() {
    if (env_ && pushedFrame_) {
        env_->PopLocalFrame(nullptr);
    }
    if (attachedHere_ && vm_) {
        vm_->DetachCurrentThread();
    }
}

void emitHostConsole(const char* stream, const char* message) {
    auto& ctx = getHostContext();
    if (!ctx.jvm || !ctx.bridgeClassRef || !ctx.onConsoleMethod) {
        __android_log_print(ANDROID_LOG_INFO, "LuaEngine", "[%s] %s", stream, message);
        return;
    }

    JniLocalScope scope(ctx.jvm, 8);
    if (!scope.valid()) return;

    jstring jStream = scope.env()->NewStringUTF(stream ? stream : "stdout");
    jstring jMsg = scope.env()->NewStringUTF(message ? message : "");
    scope.env()->CallStaticVoidMethod(ctx.bridgeClassRef, ctx.onConsoleMethod, jStream, jMsg);
}

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    getHostContext().jvm = vm;
    return JNI_VERSION_1_6;
}

extern "C" JNIEXPORT void JNICALL
Java_com_luarunner_app_lua_LuaBridge_nativeInit(
    JNIEnv* env,
    jclass clazz,
    jobject assetManager,
    jstring filesDirPath
) {
    auto& ctx = getHostContext();
    if (ctx.assetManagerRef != nullptr) {
        env->DeleteGlobalRef(ctx.assetManagerRef);
        ctx.assetManagerRef = nullptr;
    }
    ctx.assetManagerRef = env->NewGlobalRef(assetManager);
    ctx.assetManager = AAssetManager_fromJava(env, ctx.assetManagerRef);

    if (ctx.bridgeClassRef == nullptr) {
        ctx.bridgeClassRef = static_cast<jclass>(env->NewGlobalRef(clazz));
        ctx.onConsoleMethod = env->GetStaticMethodID(
            ctx.bridgeClassRef,
            "onNativeConsole",
            "(Ljava/lang/String;Ljava/lang/String;)V"
        );
    }

    const char* rawDir = env->GetStringUTFChars(filesDirPath, nullptr);
    if (rawDir) {
        ctx.filesDir = rawDir;
        env->ReleaseStringUTFChars(filesDirPath, rawDir);
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_luarunner_app_lua_LuaBridge_nativeRunFile(
    JNIEnv* env,
    jclass,
    jstring filePath,
    jstring targetPackage,
    jlong maxInstructions
) {
    const char* rawPath = env->GetStringUTFChars(filePath, nullptr);
    std::string path = rawPath ? rawPath : "";
    if (rawPath) env->ReleaseStringUTFChars(filePath, rawPath);

    const char* rawPkg = targetPackage ? env->GetStringUTFChars(targetPackage, nullptr) : nullptr;
    std::string pkg = rawPkg ? rawPkg : "";
    if (rawPkg) env->ReleaseStringUTFChars(targetPackage, rawPkg);

    std::shared_ptr<LuaSession> session;
    {
        std::unique_lock<std::mutex> lock(g_sessionMutex);
        if (g_activeSession) {
            g_activeSession->requestCancel();
            g_idleCv.wait(lock, [] { return g_activeSession == nullptr; });
        }
        session = std::make_shared<LuaSession>(
            maxInstructions > 0 ? static_cast<uint64_t>(maxInstructions) : 0ULL,
            pkg
        );
        g_activeSession = session;
    }

    std::string result;
    const bool ok = session->runFileScript(path, result);

    if (!ok) {
        if (!session->isCancelRequested()) {
            emitHostConsole("stderr", result.c_str());
        }
    } else if (result != "OK") {
        emitHostConsole("stdout", result.c_str());
    }

    {
        std::lock_guard<std::mutex> lock(g_sessionMutex);
        if (g_activeSession == session) {
            g_activeSession.reset();
        }
    }
    session.reset();
    g_idleCv.notify_all();
    return ok ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_luarunner_app_lua_LuaBridge_nativeRunAssetSync(
    JNIEnv* env,
    jclass,
    jstring assetName,
    jstring targetPackage,
    jlong maxInstructions
) {
    const char* rawName = env->GetStringUTFChars(assetName, nullptr);
    std::string name = rawName ? rawName : "";
    if (rawName) env->ReleaseStringUTFChars(assetName, rawName);

    const char* rawPkg = targetPackage ? env->GetStringUTFChars(targetPackage, nullptr) : nullptr;
    std::string pkg = rawPkg ? rawPkg : "";
    if (rawPkg) env->ReleaseStringUTFChars(targetPackage, rawPkg);

    std::shared_ptr<LuaSession> session;
    {
        std::unique_lock<std::mutex> lock(g_sessionMutex);
        if (g_activeSession) {
            g_activeSession->requestCancel();
            g_idleCv.wait(lock, [] { return g_activeSession == nullptr; });
        }
        session = std::make_shared<LuaSession>(
            maxInstructions > 0 ? static_cast<uint64_t>(maxInstructions) : 0ULL,
            pkg
        );
        g_activeSession = session;
    }

    std::string output;
    session->runAssetScript(name, output);

    {
        std::lock_guard<std::mutex> lock(g_sessionMutex);
        if (g_activeSession == session) {
            g_activeSession.reset();
        }
    }
    session.reset();
    g_idleCv.notify_all();
    return env->NewStringUTF(output.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_com_luarunner_app_lua_LuaBridge_nativeCancel(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> lock(g_sessionMutex);
    if (g_activeSession) {
        g_activeSession->requestCancel();
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_luarunner_app_lua_LuaBridge_nativeShutdown(JNIEnv* env, jclass) {
    {
        std::unique_lock<std::mutex> lock(g_sessionMutex);
        if (g_activeSession) {
            g_activeSession->requestCancel();
            g_idleCv.wait(lock, [] { return g_activeSession == nullptr; });
        }
    }

    auto& ctx = getHostContext();
    if (ctx.assetManagerRef != nullptr) {
        env->DeleteGlobalRef(ctx.assetManagerRef);
        ctx.assetManagerRef = nullptr;
        ctx.assetManager = nullptr;
    }
    if (ctx.bridgeClassRef != nullptr) {
        env->DeleteGlobalRef(ctx.bridgeClassRef);
        ctx.bridgeClassRef = nullptr;
        ctx.onConsoleMethod = nullptr;
    }
}
