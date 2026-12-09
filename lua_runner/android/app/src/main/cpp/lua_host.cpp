#include "lua_host.hpp"
#include <cstdio>
#include <utility>

namespace {
constexpr const char* kSessionRegKey = "LUA_SESSION_PTR";
constexpr const char* kAllowlistRegKey = "SANDBOX_API_ALLOWLIST";
}

LuaSession* getSessionFromLua(lua_State* L) {
    lua_getfield(L, LUA_REGISTRYINDEX, kSessionRegKey);
    auto* session = static_cast<LuaSession*>(lua_touserdata(L, -1));
    lua_pop(L, 1);
    return session;
}

LuaSession::LuaSession(uint64_t maxInstructions, std::string targetPackage)
    : maxInstructions_(maxInstructions),
      targetPackage_(std::move(targetPackage)) {
    L_ = luaL_newstate();
    if (L_) {
        lua_pushlightuserdata(L_, this);
        lua_setfield(L_, LUA_REGISTRYINDEX, kSessionRegKey);

        lua_setwarnf(L_, &LuaSession::warnHandler, this);
        registerSandboxLibraries(L_);
        lua_sethook(L_, &LuaSession::instructionHook, LUA_MASKCOUNT, kHookStep);
    }
}

LuaSession::~LuaSession() {
    if (L_) {
        lua_close(L_);
        L_ = nullptr;
    }
}

void LuaSession::warnHandler(void* ud, const char* msg, int tocont) {
    auto* session = static_cast<LuaSession*>(ud);
    if (!session || !msg) return;
    session->warnBuffer_.append(msg);
    if (!tocont) {
        emitHostConsole("stderr", session->warnBuffer_.c_str());
        session->warnBuffer_.clear();
    }
}

void LuaSession::requestCancel() {
    cancelFlag_.store(true, std::memory_order_release);
}

void LuaSession::instructionHook(lua_State* L, lua_Debug*) {
    LuaSession* session = getSessionFromLua(L);
    if (!session) return;

    if (session->cancelFlag_.load(std::memory_order_acquire)) {
        luaL_error(L, "Ejecución cancelada por el usuario o ciclo de vida");
        return;
    }

    if (session->maxInstructions_ > 0) {
        session->executedBatches_ += kHookStep;
        if (session->executedBatches_ >= session->maxInstructions_) {
            luaL_error(L, "Límite máximo de instrucciones excedido");
        }
    }
}

int LuaSession::tracebackHandler(lua_State* L) {
    LuaSession* session = getSessionFromLua(L);
    if (session && session->isCancelRequested()) {
        lua_pushstring(L, "Ejecución detenida");
        return 1;
    }

    const char* msg = lua_tostring(L, 1);
    if (msg == nullptr) {
        if (luaL_callmeta(L, 1, "__tostring") && lua_type(L, -1) == LUA_TSTRING) {
            return 1;
        }
        msg = "(error sin mensaje)";
    }
    luaL_traceback(L, L, msg, 1);
    return 1;
}

bool LuaSession::readAsset(const std::string& name, std::string& outBuffer) {
    AAssetManager* mgr = getHostContext().assetManager;
    if (!mgr) return false;

    AAsset* asset = AAssetManager_open(mgr, name.c_str(), AASSET_MODE_BUFFER);
    if (!asset) return false;

    off64_t len = AAsset_getLength64(asset);
    if (len < 0 || len > 8 * 1024 * 1024) {
        AAsset_close(asset);
        return false;
    }

    outBuffer.resize(static_cast<size_t>(len));
    int rd = AAsset_read(asset, outBuffer.data(), static_cast<size_t>(len));
    AAsset_close(asset);
    if (rd < 0) return false;
    outBuffer.resize(static_cast<size_t>(rd));
    return true;
}

bool LuaSession::readFile(const std::string& path, std::string& outBuffer) {
    FILE* fp = std::fopen(path.c_str(), "rb");
    if (!fp) return false;

    std::fseek(fp, 0, SEEK_END);
    long sz = std::ftell(fp);
    std::fseek(fp, 0, SEEK_SET);
    if (sz < 0 || sz > 8 * 1024 * 1024) {
        std::fclose(fp);
        return false;
    }

    outBuffer.resize(static_cast<size_t>(sz));
    size_t rd = std::fread(outBuffer.data(), 1, static_cast<size_t>(sz), fp);
    std::fclose(fp);
    outBuffer.resize(rd);
    return true;
}

bool LuaSession::createIsolatedEnv(lua_State* L) {
    lua_newtable(L);
    lua_newtable(L);
    lua_getfield(L, LUA_REGISTRYINDEX, kAllowlistRegKey);
    lua_setfield(L, -2, "__index");
    lua_setmetatable(L, -2);

    const char* upName = lua_setupvalue(L, -2, 1);
    if (!upName) {
        lua_pop(L, 1);
        return false;
    }
    return true;
}

bool LuaSession::runAssetScript(const std::string& assetName, std::string& outResultOrError) {
    std::string source;
    if (!readAsset(assetName, source)) {
        outResultOrError = "No se pudo leer el asset: " + assetName;
        return false;
    }
    return runSource(source, "@" + assetName, outResultOrError);
}

bool LuaSession::runFileScript(const std::string& filePath, std::string& outResultOrError) {
    std::string source;
    if (!readFile(filePath, source)) {
        outResultOrError = "No se pudo leer el script: " + filePath;
        return false;
    }
    return runSource(source, "@" + filePath, outResultOrError);
}

bool LuaSession::runSource(
    const std::string& source,
    const std::string& chunkName,
    std::string& outResultOrError
) {
    if (!L_) {
        outResultOrError = "lua_State no inicializado";
        return false;
    }

    running_.store(true, std::memory_order_release);
    executedBatches_ = 0;

    const int baseTop = lua_gettop(L_);

    lua_pushcfunction(L_, &LuaSession::tracebackHandler);
    const int errIdx = lua_gettop(L_);

    int loadStatus = luaL_loadbufferx(L_, source.data(), source.size(), chunkName.c_str(), "t");
    if (loadStatus != LUA_OK) {
        outResultOrError = lua_tostring(L_, -1) ? lua_tostring(L_, -1) : "Error de sintaxis";
        lua_settop(L_, baseTop);
        running_.store(false, std::memory_order_release);
        return false;
    }

    if (!createIsolatedEnv(L_)) {
        outResultOrError = "Error asignando _ENV aislado";
        lua_settop(L_, baseTop);
        running_.store(false, std::memory_order_release);
        return false;
    }

    int callStatus = lua_pcallk(L_, 0, LUA_MULTRET, errIdx, 0, nullptr);
    if (callStatus != LUA_OK) {
        outResultOrError = lua_tostring(L_, -1) ? lua_tostring(L_, -1) : "Error de ejecución";
        lua_settop(L_, baseTop);
        running_.store(false, std::memory_order_release);
        return false;
    }

    if (lua_gettop(L_) > errIdx) {
        const char* ret = lua_tostring(L_, errIdx + 1);
        outResultOrError = ret ? ret : "OK";
    } else {
        outResultOrError = "OK";
    }

    lua_settop(L_, baseTop);
    running_.store(false, std::memory_order_release);
    return true;
}
