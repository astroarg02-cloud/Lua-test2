#include "lua_host.hpp"
#include <cstdio>
#include <ctime>
#include <string>
#include <thread>
#include <chrono>

namespace {

constexpr const char* kAssetHandleMt = "AndroidAssetHandle";
constexpr const char* kAllowlistRegKey = "SANDBOX_API_ALLOWLIST";

struct AssetUserdata {
    AAsset* asset = nullptr;
};

bool resolveSafeFilesPath(const char* relPath, std::string& outFullPath) {
    if (!relPath || relPath[0] == '\0' || relPath[0] == '/') return false;
    std::string rel(relPath);
    if (rel.find("..") != std::string::npos || rel.find('\\') != std::string::npos) {
        return false;
    }
    const std::string& base = getHostContext().filesDir;
    if (base.empty()) return false;
    outFullPath = base + "/" + rel;
    return true;
}

extern "C" int l_sandbox_print(lua_State* L) {
    int n = lua_gettop(L);
    std::string line;
    lua_getglobal(L, "tostring");
    for (int i = 1; i <= n; ++i) {
        lua_pushvalue(L, -1);
        lua_pushvalue(L, i);
        lua_call(L, 1, 1);
        size_t len = 0;
        const char* s = lua_tolstring(L, -1, &len);
        if (s == nullptr) {
            lua_pop(L, 1);
            return luaL_error(L, "'tostring' debe devolver una cadena");
        }
        if (i > 1) line.push_back('\t');
        line.append(s, len);
        lua_pop(L, 1);
    }
    lua_pop(L, 1); // pop tostring
    emitHostConsole("stdout", line.c_str());
    return 0;
}

extern "C" int l_asset_open(lua_State* L) {
    const char* name = luaL_checkstring(L, 1);
    AAssetManager* mgr = getHostContext().assetManager;
    if (!mgr) return luaL_error(L, "AssetManager no inicializado");

    AAsset* asset = AAssetManager_open(mgr, name, AASSET_MODE_STREAMING);
    if (!asset) {
        lua_pushnil(L);
        lua_pushstring(L, "No se pudo abrir el asset");
        return 2;
    }

    auto* ud = static_cast<AssetUserdata*>(lua_newuserdatauv(L, sizeof(AssetUserdata), 0));
    ud->asset = asset;
    luaL_setmetatable(L, kAssetHandleMt);
    return 1;
}

extern "C" int l_asset_read_all(lua_State* L) {
    auto* ud = static_cast<AssetUserdata*>(luaL_checkudata(L, 1, kAssetHandleMt));
    if (!ud->asset) return luaL_error(L, "Asset ya cerrado");

    off64_t len = AAsset_getLength64(ud->asset);
    if (len < 0 || len > 16 * 1024 * 1024) {
        return luaL_error(L, "Tamaño de asset inválido");
    }
    std::string buf(static_cast<size_t>(len), '\0');
    int readBytes = AAsset_read(ud->asset, buf.data(), static_cast<size_t>(len));
    if (readBytes < 0) return luaL_error(L, "Error leyendo asset");

    lua_pushlstring(L, buf.data(), static_cast<size_t>(readBytes));
    return 1;
}

extern "C" int l_asset_close(lua_State* L) {
    auto* ud = static_cast<AssetUserdata*>(luaL_checkudata(L, 1, kAssetHandleMt));
    if (ud->asset) {
        AAsset_close(ud->asset);
        ud->asset = nullptr;
    }
    return 0;
}

extern "C" int l_file_write(lua_State* L) {
    const char* rel = luaL_checkstring(L, 1);
    size_t len = 0;
    const char* data = luaL_checklstring(L, 2, &len);

    std::string fullPath;
    if (!resolveSafeFilesPath(rel, fullPath)) {
        return luaL_error(L, "Ruta fuera de filesDir no permitida");
    }

    FILE* fp = std::fopen(fullPath.c_str(), "wb");
    if (!fp) {
        lua_pushboolean(L, 0);
        return 1;
    }
    size_t written = std::fwrite(data, 1, len, fp);
    std::fclose(fp);
    lua_pushboolean(L, written == len ? 1 : 0);
    return 1;
}

extern "C" int l_file_read(lua_State* L) {
    const char* rel = luaL_checkstring(L, 1);
    std::string fullPath;
    if (!resolveSafeFilesPath(rel, fullPath)) {
        return luaL_error(L, "Ruta fuera de filesDir no permitida");
    }

    FILE* fp = std::fopen(fullPath.c_str(), "rb");
    if (!fp) {
        lua_pushnil(L);
        return 1;
    }
    std::fseek(fp, 0, SEEK_END);
    long sz = std::ftell(fp);
    std::fseek(fp, 0, SEEK_SET);
    if (sz < 0 || sz > 16 * 1024 * 1024) {
        std::fclose(fp);
        return luaL_error(L, "Archivo demasiado grande");
    }
    std::string buf(static_cast<size_t>(sz), '\0');
    size_t rd = std::fread(buf.data(), 1, static_cast<size_t>(sz), fp);
    std::fclose(fp);
    lua_pushlstring(L, buf.data(), rd);
    return 1;
}

extern "C" int l_safe_clock(lua_State* L) {
    lua_pushnumber(L, static_cast<lua_Number>(std::clock()) / CLOCKS_PER_SEC);
    return 1;
}

extern "C" int l_safe_time(lua_State* L) {
    lua_pushinteger(L, static_cast<lua_Integer>(std::time(nullptr)));
    return 1;
}

extern "C" int l_safe_difftime(lua_State* L) {
    lua_Integer t2 = luaL_checkinteger(L, 1);
    lua_Integer t1 = luaL_optinteger(L, 2, 0);
    lua_pushnumber(L, std::difftime(static_cast<time_t>(t2), static_cast<time_t>(t1)));
    return 1;
}

extern "C" int l_safe_traceback(lua_State* L) {
    const char* msg = lua_tostring(L, 1);
    luaL_traceback(L, L, msg, 1);
    return 1;
}

extern "C" int l_host_log(lua_State* L) {
    const char* msg = luaL_checkstring(L, 1);
    emitHostConsole("stdout", msg);
    return 0;
}

extern "C" int l_host_sleep(lua_State* L) {
    lua_Integer ms = luaL_checkinteger(L, 1);
    if (ms <= 0) return 0;

    LuaSession* session = getSessionFromLua(L);
    lua_Integer remaining = ms;
    while (remaining > 0) {
        if (session && session->isCancelRequested()) {
            return luaL_error(L, "Ejecución cancelada durante sleep");
        }
        lua_Integer step = remaining > 50 ? 50 : remaining;
        std::this_thread::sleep_for(std::chrono::milliseconds(step));
        remaining -= step;
    }
    return 0;
}

extern "C" int l_host_target_package(lua_State* L) {
    LuaSession* session = getSessionFromLua(L);
    if (session && !session->targetPackage().empty()) {
        lua_pushstring(L, session->targetPackage().c_str());
    } else {
        lua_pushnil(L);
    }
    return 1;
}

const luaL_Reg kAssetMethods[] = {
    {"read_all", l_asset_read_all},
    {"close", l_asset_close},
    {nullptr, nullptr}
};

const luaL_Reg kAndroidIoLib[] = {
    {"open_asset", l_asset_open},
    {"read_file", l_file_read},
    {"write_file", l_file_write},
    {nullptr, nullptr}
};

const luaL_Reg kSafeOsLib[] = {
    {"clock", l_safe_clock},
    {"time", l_safe_time},
    {"difftime", l_safe_difftime},
    {nullptr, nullptr}
};

const luaL_Reg kSafeDebugLib[] = {
    {"traceback", l_safe_traceback},
    {nullptr, nullptr}
};

const luaL_Reg kHostApiLib[] = {
    {"log", l_host_log},
    {"sleep", l_host_sleep},
    {"target_package", l_host_target_package},
    {nullptr, nullptr}
};

} // namespace

void registerSandboxLibraries(lua_State* L) {
    if (luaL_newmetatable(L, kAssetHandleMt)) {
        lua_pushcfunction(L, l_asset_close);
        lua_setfield(L, -2, "__gc");
        luaL_newlib(L, kAssetMethods);
        lua_setfield(L, -2, "__index");
    }
    lua_pop(L, 1);

    // Tabla maestra de APIs permitidas guardada en el registro de Lua
    lua_newtable(L);

    const luaL_Reg safeStdLibs[] = {
        {LUA_GNAME, luaopen_base},
        {LUA_TABLIBNAME, luaopen_table},
        {LUA_STRLIBNAME, luaopen_string},
        {LUA_MATHLIBNAME, luaopen_math},
        {LUA_UTF8LIBNAME, luaopen_utf8},
        {LUA_COLIBNAME, luaopen_coroutine},
        {nullptr, nullptr}
    };

    for (const luaL_Reg* lib = safeStdLibs; lib->func != nullptr; ++lib) {
        luaL_requiref(L, lib->name, lib->func, 1);
        if (std::string(lib->name) == LUA_GNAME) {
            const char* blocked[] = {"dofile", "loadfile", "load", nullptr};
            for (int i = 0; blocked[i] != nullptr; ++i) {
                lua_pushnil(L);
                lua_setfield(L, -2, blocked[i]);
            }
            // Reemplaza print global con salida directa hacia NativeEventBus
            lua_pushcfunction(L, l_sandbox_print);
            lua_setfield(L, -2, "print");

            lua_pushnil(L);
            while (lua_next(L, -2) != 0) {
                lua_pushvalue(L, -2);
                lua_insert(L, -2);
                lua_settable(L, -5);
            }
            lua_pop(L, 1);
        } else {
            lua_setfield(L, -2, lib->name);
        }
    }

    luaL_newlib(L, kAndroidIoLib);
    lua_setfield(L, -2, "io");

    luaL_newlib(L, kSafeOsLib);
    lua_setfield(L, -2, "os");

    luaL_newlib(L, kSafeDebugLib);
    lua_setfield(L, -2, "debug");

    luaL_newlib(L, kHostApiLib);
    lua_setfield(L, -2, "host");

    lua_setfield(L, LUA_REGISTRYINDEX, kAllowlistRegKey);
}
