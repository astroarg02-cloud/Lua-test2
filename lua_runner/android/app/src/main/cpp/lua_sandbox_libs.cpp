#include "lua_host.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <string>
#include <thread>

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

double interruptibleSleepMs(lua_State* L, double totalMs) {
    auto start = std::chrono::steady_clock::now();
    if (!std::isfinite(totalMs) || totalMs <= 0.0) {
        LuaSession* session = getSessionFromLua(L);
        if (session && session->isCancelRequested()) {
            luaL_error(L, "Ejecución cancelada por el usuario o ciclo de vida");
        }
        return 0.0;
    }

    const double clampedMs = std::min(totalMs, 86400000.0); // máx 24h por llamada
    LuaSession* session = getSessionFromLua(L);
    long long remainingUs = static_cast<long long>(std::llround(clampedMs * 1000.0));
    while (remainingUs > 0) {
        if (session && session->isCancelRequested()) {
            luaL_error(L, "Ejecución cancelada por el usuario o ciclo de vida");
            return 0.0;
        }
        long long stepUs = remainingUs > 50000 ? 50000 : remainingUs;
        std::this_thread::sleep_for(std::chrono::microseconds(stepUs));
        remainingUs -= stepUs;
    }

    auto elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - start);
    return elapsed.count();
}

uint32_t toU32(lua_State* L, int idx) {
    if (lua_isinteger(L, idx)) {
        return static_cast<uint32_t>(lua_tointeger(L, idx));
    }
    return static_cast<uint32_t>(static_cast<int64_t>(luaL_checknumber(L, idx)));
}

int runThreadWithArgs(lua_State* L, int fnIdx, int firstArgIdx, int lastArgIdx) {
    luaL_checktype(L, fnIdx, LUA_TFUNCTION);
    const int nargs = (lastArgIdx >= firstArgIdx) ? (lastArgIdx - firstArgIdx + 1) : 0;

    lua_State* co = lua_newthread(L);
    lua_pushvalue(L, fnIdx);
    for (int i = firstArgIdx; i <= lastArgIdx; ++i) {
        lua_pushvalue(L, i);
    }
    lua_xmove(L, co, nargs + 1);

    int nres = 0;
    int status = lua_resume(co, L, nargs, &nres);
    if (status != LUA_OK && status != LUA_YIELD) {
        const char* err = lua_tostring(co, -1);
        luaL_traceback(L, co, err ? err : "Error en tarea", 1);
        const char* tb = lua_tostring(L, -1);
        emitHostConsole("stderr", tb ? tb : "Error en tarea");
        lua_pop(L, 1);
    }
    return 1; // Devuelve el thread en el tope de la pila
}

void pushIsolatedChildEnv(lua_State* L) {
    lua_newtable(L);
    lua_newtable(L);
    lua_getfield(L, LUA_REGISTRYINDEX, kAllowlistRegKey);
    lua_setfield(L, -2, "__index");
    lua_setmetatable(L, -2);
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
    lua_pop(L, 1);
    emitHostConsole("stdout", line.c_str());
    return 0;
}

extern "C" int l_global_wait(lua_State* L) {
    double seconds = lua_isnoneornil(L, 1) ? 0.016 : luaL_checknumber(L, 1);
    if (seconds <= 0.0) seconds = 0.016;
    double elapsed = interruptibleSleepMs(L, seconds * 1000.0);
    lua_pushnumber(L, elapsed);
    lua_pushnumber(L, static_cast<lua_Number>(std::clock()) / CLOCKS_PER_SEC);
    return 2;
}

extern "C" int l_global_sleep(lua_State* L) {
    double ms = lua_isnoneornil(L, 1) ? 1.0 : luaL_checknumber(L, 1);
    if (ms < 0.0) ms = 0.0;
    interruptibleSleepMs(L, ms);
    return 0;
}

extern "C" int l_global_usleep(lua_State* L) {
    double us = lua_isnoneornil(L, 1) ? 0.0 : luaL_checknumber(L, 1);
    if (us > 0.0) {
        interruptibleSleepMs(L, us / 1000.0);
    }
    return 0;
}

extern "C" int l_global_tick(lua_State* L) {
    auto now = std::chrono::system_clock::now().time_since_epoch();
    double sec = std::chrono::duration<double>(now).count();
    lua_pushnumber(L, sec);
    return 1;
}

extern "C" int l_safe_load(lua_State* L) {
    size_t len = 0;
    const char* chunk = luaL_checklstring(L, 1, &len);
    const char* chunkName = luaL_optstring(L, 2, "=(load)");
    const char* mode = luaL_optstring(L, 3, "t");

    if (std::strchr(mode, 't') == nullptr) {
        lua_pushnil(L);
        lua_pushstring(L, "Modo binario deshabilitado en sandbox");
        return 2;
    }

    int status = luaL_loadbufferx(L, chunk, len, chunkName, "t");
    if (status != LUA_OK) {
        lua_pushnil(L);
        lua_insert(L, -2);
        return 2;
    }

    if (!lua_isnoneornil(L, 4)) {
        luaL_checktype(L, 4, LUA_TTABLE);
        lua_pushvalue(L, 4);
        lua_setupvalue(L, -2, 1);
        return 1;
    }

    bool boundCallerEnv = false;
    lua_Debug ar;
    if (lua_getstack(L, 1, &ar) && lua_getinfo(L, "f", &ar)) {
        const char* upName = lua_getupvalue(L, -1, 1);
        if (upName && std::strcmp(upName, "_ENV") == 0 && lua_istable(L, -1)) {
            lua_remove(L, -2);
            lua_setupvalue(L, -2, 1);
            boundCallerEnv = true;
        } else {
            if (upName) lua_pop(L, 1);
            lua_pop(L, 1);
        }
    }

    if (!boundCallerEnv) {
        pushIsolatedChildEnv(L);
        lua_setupvalue(L, -2, 1);
    }
    return 1;
}

extern "C" int l_task_wait(lua_State* L) {
    return l_global_wait(L);
}

extern "C" int l_task_spawn(lua_State* L) {
    return runThreadWithArgs(L, 1, 2, lua_gettop(L));
}

extern "C" int l_task_delay(lua_State* L) {
    double seconds = lua_isnoneornil(L, 1) ? 0.0 : luaL_checknumber(L, 1);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    if (seconds > 0.0) {
        interruptibleSleepMs(L, seconds * 1000.0);
    }
    return runThreadWithArgs(L, 2, 3, lua_gettop(L));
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

extern "C" int l_io_write(lua_State* L) {
    int n = lua_gettop(L);
    std::string out;
    for (int i = 1; i <= n; ++i) {
        size_t len = 0;
        const char* s = luaL_checklstring(L, i, &len);
        out.append(s, len);
    }
    if (!out.empty()) {
        emitHostConsole("stdout", out.c_str());
    }
    lua_pushboolean(L, 1);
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

extern "C" int l_safe_date(lua_State* L) {
    const char* s = luaL_optstring(L, 1, "%c");
    time_t t = lua_isnoneornil(L, 2) ? std::time(nullptr) : static_cast<time_t>(luaL_checkinteger(L, 2));

    struct tm tmBuf {};
    struct tm* stm = nullptr;
    if (s[0] == '!') {
        stm = gmtime_r(&t, &tmBuf);
        ++s;
    } else {
        stm = localtime_r(&t, &tmBuf);
    }

    if (!stm) {
        lua_pushnil(L);
        return 1;
    }

    if (std::strcmp(s, "*t") == 0) {
        lua_createtable(L, 0, 9);
        lua_pushinteger(L, stm->tm_year + 1900); lua_setfield(L, -2, "year");
        lua_pushinteger(L, stm->tm_mon + 1); lua_setfield(L, -2, "month");
        lua_pushinteger(L, stm->tm_mday); lua_setfield(L, -2, "day");
        lua_pushinteger(L, stm->tm_hour); lua_setfield(L, -2, "hour");
        lua_pushinteger(L, stm->tm_min); lua_setfield(L, -2, "min");
        lua_pushinteger(L, stm->tm_sec); lua_setfield(L, -2, "sec");
        lua_pushinteger(L, stm->tm_wday + 1); lua_setfield(L, -2, "wday");
        lua_pushinteger(L, stm->tm_yday + 1); lua_setfield(L, -2, "yday");
        lua_pushboolean(L, stm->tm_isdst > 0); lua_setfield(L, -2, "isdst");
        return 1;
    }

    char buf[256];
    size_t n = std::strftime(buf, sizeof(buf), s, stm);
    lua_pushlstring(L, buf, n);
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
    double ms = lua_isnoneornil(L, 1) ? 0.0 : luaL_checknumber(L, 1);
    if (ms > 0.0) {
        interruptibleSleepMs(L, ms);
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

extern "C" int l_table_getn(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    lua_pushinteger(L, luaL_len(L, 1));
    return 1;
}

extern "C" int l_table_foreach(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    lua_pushnil(L);
    while (lua_next(L, 1) != 0) {
        lua_pushvalue(L, 2);
        lua_pushvalue(L, -3);
        lua_pushvalue(L, -3);
        lua_call(L, 2, 1);
        if (!lua_isnil(L, -1)) return 1;
        lua_pop(L, 2);
    }
    return 0;
}

extern "C" int l_table_foreachi(lua_State* L) {
    luaL_checktype(L, 1, LUA_TTABLE);
    luaL_checktype(L, 2, LUA_TFUNCTION);
    lua_Integer n = luaL_len(L, 1);
    for (lua_Integer i = 1; i <= n; ++i) {
        lua_pushvalue(L, 2);
        lua_pushinteger(L, i);
        lua_geti(L, 1, i);
        lua_call(L, 2, 1);
        if (!lua_isnil(L, -1)) return 1;
        lua_pop(L, 1);
    }
    return 0;
}

// Compatibilidad bit32 / bit (Lua 5.1 / 5.2 / LuaJIT)
template <bool Signed>
int pushBitResult(lua_State* L, uint32_t res) {
    if constexpr (Signed) {
        lua_pushinteger(L, static_cast<lua_Integer>(static_cast<int32_t>(res)));
    } else {
        lua_pushinteger(L, static_cast<lua_Integer>(res));
    }
    return 1;
}

template <bool Signed>
int bitAnd(lua_State* L) {
    int n = lua_gettop(L);
    uint32_t r = ~0u;
    for (int i = 1; i <= n; ++i) r &= toU32(L, i);
    return pushBitResult<Signed>(L, r);
}

template <bool Signed>
int bitOr(lua_State* L) {
    int n = lua_gettop(L);
    uint32_t r = 0u;
    for (int i = 1; i <= n; ++i) r |= toU32(L, i);
    return pushBitResult<Signed>(L, r);
}

template <bool Signed>
int bitXor(lua_State* L) {
    int n = lua_gettop(L);
    uint32_t r = 0u;
    for (int i = 1; i <= n; ++i) r ^= toU32(L, i);
    return pushBitResult<Signed>(L, r);
}

template <bool Signed>
int bitNot(lua_State* L) {
    return pushBitResult<Signed>(L, ~toU32(L, 1));
}

template <bool Signed>
int bitLShift(lua_State* L) {
    uint32_t x = toU32(L, 1);
    lua_Integer disp = luaL_checkinteger(L, 2);
    if constexpr (Signed) disp &= 31;
    uint32_t res = 0;
    if (disp >= 0 && disp < 32) res = x << disp;
    else if (disp < 0 && disp > -32) res = x >> (-disp);
    return pushBitResult<Signed>(L, res);
}

template <bool Signed>
int bitRShift(lua_State* L) {
    uint32_t x = toU32(L, 1);
    lua_Integer disp = luaL_checkinteger(L, 2);
    if constexpr (Signed) disp &= 31;
    uint32_t res = 0;
    if (disp >= 0 && disp < 32) res = x >> disp;
    else if (disp < 0 && disp > -32) res = x << (-disp);
    return pushBitResult<Signed>(L, res);
}

template <bool Signed>
int bitArShift(lua_State* L) {
    int32_t x = static_cast<int32_t>(toU32(L, 1));
    lua_Integer disp = luaL_checkinteger(L, 2);
    if constexpr (Signed) disp &= 31;
    uint32_t res = 0;
    if (disp < 0) {
        res = (disp > -32) ? (static_cast<uint32_t>(x) << (-disp)) : 0u;
    } else if (disp < 32) {
        res = static_cast<uint32_t>(x >> disp);
    } else {
        res = (x < 0) ? ~0u : 0u;
    }
    return pushBitResult<Signed>(L, res);
}

template <bool Signed>
int bitLRotate(lua_State* L) {
    uint32_t x = toU32(L, 1);
    unsigned int disp = static_cast<unsigned int>(luaL_checkinteger(L, 2)) & 31u;
    uint32_t res = (disp == 0) ? x : ((x << disp) | (x >> (32u - disp)));
    return pushBitResult<Signed>(L, res);
}

template <bool Signed>
int bitRRotate(lua_State* L) {
    uint32_t x = toU32(L, 1);
    unsigned int disp = static_cast<unsigned int>(luaL_checkinteger(L, 2)) & 31u;
    uint32_t res = (disp == 0) ? x : ((x >> disp) | (x << (32u - disp)));
    return pushBitResult<Signed>(L, res);
}

extern "C" int l_bit32_band(lua_State* L) { return bitAnd<false>(L); }
extern "C" int l_bit32_bor(lua_State* L) { return bitOr<false>(L); }
extern "C" int l_bit32_bxor(lua_State* L) { return bitXor<false>(L); }
extern "C" int l_bit32_bnot(lua_State* L) { return bitNot<false>(L); }
extern "C" int l_bit32_lshift(lua_State* L) { return bitLShift<false>(L); }
extern "C" int l_bit32_rshift(lua_State* L) { return bitRShift<false>(L); }
extern "C" int l_bit32_arshift(lua_State* L) { return bitArShift<false>(L); }
extern "C" int l_bit32_lrotate(lua_State* L) { return bitLRotate<false>(L); }
extern "C" int l_bit32_rrotate(lua_State* L) { return bitRRotate<false>(L); }

extern "C" int l_bit32_btest(lua_State* L) {
    int n = lua_gettop(L);
    uint32_t r = ~0u;
    for (int i = 1; i <= n; ++i) r &= toU32(L, i);
    lua_pushboolean(L, r != 0u);
    return 1;
}

extern "C" int l_bit32_extract(lua_State* L) {
    uint32_t r = toU32(L, 1);
    int field = static_cast<int>(luaL_checkinteger(L, 2));
    int width = static_cast<int>(luaL_optinteger(L, 3, 1));
    if (field < 0 || width <= 0 || field + width > 32) {
        return luaL_error(L, "Campo o ancho fuera de rango en bit32.extract");
    }
    uint32_t mask = (width == 32) ? 0xFFFFFFFFu : ((1u << width) - 1u);
    return pushBitResult<false>(L, (r >> field) & mask);
}

extern "C" int l_bit32_replace(lua_State* L) {
    uint32_t r = toU32(L, 1);
    uint32_t v = toU32(L, 2);
    int field = static_cast<int>(luaL_checkinteger(L, 3));
    int width = static_cast<int>(luaL_optinteger(L, 4, 1));
    if (field < 0 || width <= 0 || field + width > 32) {
        return luaL_error(L, "Campo o ancho fuera de rango en bit32.replace");
    }
    uint32_t mask = (width == 32) ? 0xFFFFFFFFu : ((1u << width) - 1u);
    uint32_t res = (r & ~(mask << field)) | ((v & mask) << field);
    return pushBitResult<false>(L, res);
}

extern "C" int l_bit_tobit(lua_State* L) { return pushBitResult<true>(L, toU32(L, 1)); }
extern "C" int l_bit_band(lua_State* L) { return bitAnd<true>(L); }
extern "C" int l_bit_bor(lua_State* L) { return bitOr<true>(L); }
extern "C" int l_bit_bxor(lua_State* L) { return bitXor<true>(L); }
extern "C" int l_bit_bnot(lua_State* L) { return bitNot<true>(L); }
extern "C" int l_bit_lshift(lua_State* L) { return bitLShift<true>(L); }
extern "C" int l_bit_rshift(lua_State* L) { return bitRShift<true>(L); }
extern "C" int l_bit_arshift(lua_State* L) { return bitArShift<true>(L); }
extern "C" int l_bit_rol(lua_State* L) { return bitLRotate<true>(L); }
extern "C" int l_bit_ror(lua_State* L) { return bitRRotate<true>(L); }

extern "C" int l_bit_bswap(lua_State* L) {
    uint32_t x = toU32(L, 1);
    uint32_t res = ((x & 0x000000FFu) << 24) |
                   ((x & 0x0000FF00u) << 8) |
                   ((x & 0x00FF0000u) >> 8) |
                   ((x & 0xFF000000u) >> 24);
    return pushBitResult<true>(L, res);
}

extern "C" int l_bit_tohex(lua_State* L) {
    uint32_t x = toU32(L, 1);
    int n = static_cast<int>(luaL_optinteger(L, 2, 8));
    bool upper = n < 0;
    if (n < 0) n = -n;
    n = std::clamp(n, 1, 8);
    if (n < 8) x &= ((1u << (n * 4)) - 1u);

    char fmt[16];
    std::snprintf(fmt, sizeof(fmt), upper ? "%%0%dX" : "%%0%dx", n);
    char out[16];
    std::snprintf(out, sizeof(out), fmt, x);
    lua_pushstring(L, out);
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
    {"write", l_io_write},
    {nullptr, nullptr}
};

const luaL_Reg kSafeOsLib[] = {
    {"clock", l_safe_clock},
    {"time", l_safe_time},
    {"difftime", l_safe_difftime},
    {"date", l_safe_date},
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

const luaL_Reg kTaskLib[] = {
    {"wait", l_task_wait},
    {"spawn", l_task_spawn},
    {"defer", l_task_spawn},
    {"delay", l_task_delay},
    {nullptr, nullptr}
};

const luaL_Reg kBit32Lib[] = {
    {"band", l_bit32_band},
    {"bor", l_bit32_bor},
    {"bxor", l_bit32_bxor},
    {"bnot", l_bit32_bnot},
    {"lshift", l_bit32_lshift},
    {"rshift", l_bit32_rshift},
    {"arshift", l_bit32_arshift},
    {"lrotate", l_bit32_lrotate},
    {"rrotate", l_bit32_rrotate},
    {"btest", l_bit32_btest},
    {"extract", l_bit32_extract},
    {"replace", l_bit32_replace},
    {nullptr, nullptr}
};

const luaL_Reg kBitLib[] = {
    {"tobit", l_bit_tobit},
    {"band", l_bit_band},
    {"bor", l_bit_bor},
    {"bxor", l_bit_bxor},
    {"bnot", l_bit_bnot},
    {"lshift", l_bit_lshift},
    {"rshift", l_bit_rshift},
    {"arshift", l_bit_arshift},
    {"rol", l_bit_rol},
    {"ror", l_bit_ror},
    {"bswap", l_bit_bswap},
    {"tohex", l_bit_tohex},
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
            const char* blocked[] = {"dofile", "loadfile", nullptr};
            for (int i = 0; blocked[i] != nullptr; ++i) {
                lua_pushnil(L);
                lua_setfield(L, -2, blocked[i]);
            }
            lua_pushcfunction(L, l_sandbox_print);
            lua_setfield(L, -2, "print");

            lua_pushcfunction(L, l_safe_load);
            lua_setfield(L, -2, "load");

            lua_pushcfunction(L, l_safe_load);
            lua_setfield(L, -2, "loadstring");

            lua_pushcfunction(L, l_global_wait);
            lua_setfield(L, -2, "wait");

            lua_pushcfunction(L, l_global_sleep);
            lua_setfield(L, -2, "sleep");

            lua_pushcfunction(L, l_global_sleep);
            lua_setfield(L, -2, "msleep");

            lua_pushcfunction(L, l_global_usleep);
            lua_setfield(L, -2, "usleep");

            lua_pushcfunction(L, l_global_tick);
            lua_setfield(L, -2, "tick");

            lua_pushnil(L);
            while (lua_next(L, -2) != 0) {
                lua_pushvalue(L, -2);
                lua_insert(L, -2);
                lua_settable(L, -5);
            }
            lua_pop(L, 1);
        } else {
            if (std::string(lib->name) == LUA_TABLIBNAME) {
                // Alias global unpack = table.unpack (Lua 5.1/LuaJIT) y helpers clásicos
                lua_getfield(L, -1, "unpack");
                lua_setfield(L, -3, "unpack");

                lua_pushcfunction(L, l_table_getn);
                lua_setfield(L, -2, "getn");
                lua_pushcfunction(L, l_table_foreach);
                lua_setfield(L, -2, "foreach");
                lua_pushcfunction(L, l_table_foreachi);
                lua_setfield(L, -2, "foreachi");
            } else if (std::string(lib->name) == LUA_MATHLIBNAME) {
                lua_getfield(L, -1, "fmod");
                lua_setfield(L, -2, "mod");
            }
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

    luaL_newlib(L, kTaskLib);
    lua_setfield(L, -2, "task");

    luaL_newlib(L, kBit32Lib);
    lua_setfield(L, -2, "bit32");

    luaL_newlib(L, kBitLib);
    lua_setfield(L, -2, "bit");

    lua_setfield(L, LUA_REGISTRYINDEX, kAllowlistRegKey);
}
