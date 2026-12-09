#pragma once

#include <android/asset_manager.h>
#include <atomic>
#include <cstdint>
#include <jni.h>
#include <string>

extern "C" {
#include "lua.h"
#include "lauxlib.h"
#include "lualib.h"
}

struct HostContext {
    JavaVM* jvm = nullptr;
    jobject assetManagerRef = nullptr;
    AAssetManager* assetManager = nullptr;
    jclass bridgeClassRef = nullptr;
    jmethodID onConsoleMethod = nullptr;
    std::string filesDir;
};

HostContext& getHostContext();

// RAII para obtener JNIEnv* y limpiar referencias locales sin fugas.
class JniLocalScope {
public:
    explicit JniLocalScope(JavaVM* vm, jint capacity = 16);
    ~JniLocalScope();

    JNIEnv* env() const { return env_; }
    bool valid() const { return env_ != nullptr; }

    JniLocalScope(const JniLocalScope&) = delete;
    JniLocalScope& operator=(const JniLocalScope&) = delete;

private:
    JavaVM* vm_ = nullptr;
    JNIEnv* env_ = nullptr;
    bool attachedHere_ = false;
    bool pushedFrame_ = false;
};

void emitHostConsole(const char* stream, const char* message);

class LuaSession {
public:
    // maxInstructions == 0 permite ejecución continua controlada únicamente por cancelFlag_.
    explicit LuaSession(uint64_t maxInstructions = 0, std::string targetPackage = "");
    ~LuaSession();

    bool runSource(const std::string& source, const std::string& chunkName, std::string& outResultOrError);
    bool runAssetScript(const std::string& assetName, std::string& outResultOrError);
    bool runFileScript(const std::string& filePath, std::string& outResultOrError);

    void requestCancel();
    bool isCancelRequested() const { return cancelFlag_.load(std::memory_order_acquire); }
    bool isRunning() const { return running_.load(std::memory_order_acquire); }
    const std::string& targetPackage() const { return targetPackage_; }

private:
    static void instructionHook(lua_State* L, lua_Debug* ar);
    static int tracebackHandler(lua_State* L);
    static void warnHandler(void* ud, const char* msg, int tocont);

    bool readAsset(const std::string& name, std::string& outBuffer);
    bool readFile(const std::string& path, std::string& outBuffer);
    bool createIsolatedEnv(lua_State* L);

    lua_State* L_ = nullptr;
    std::atomic<bool> cancelFlag_{false};
    std::atomic<bool> running_{false};
    uint64_t executedBatches_ = 0;
    uint64_t maxInstructions_ = 0;
    std::string targetPackage_;
    std::string warnBuffer_;
    static constexpr int kHookStep = 10000;
};

void registerSandboxLibraries(lua_State* L);
LuaSession* getSessionFromLua(lua_State* L);
