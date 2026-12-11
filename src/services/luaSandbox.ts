import { lauxlib, lua, lualib, to_jsstring, to_luastring } from 'fengari';

export interface LuaRunCallbacks {
  targetPackage: string;
  onConsole: (stream: 'stdout' | 'stderr', message: string) => void;
  readVirtualFile: (relPath: string) => string | null;
  writeVirtualFile: (relPath: string, data: string) => boolean;
  readAsset: (name: string) => string | null;
}

export interface LuaExecutionHandle {
  cancel: () => void;
  promise: Promise<{ ok: boolean; cancelled: boolean; error?: string }>;
}

const SLEEP_SENTINEL = '__LUA6_SLEEP__';

function isSafeRelativePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.includes('..') || relPath.includes('\\')) {
    return false;
  }
  return true;
}

function toU32(L: unknown, idx: number): number {
  if (lua.lua_isinteger(L, idx)) {
    return lua.lua_tointeger(L, idx) >>> 0;
  }
  return Math.trunc(lauxlib.luaL_checknumber(L, idx)) >>> 0;
}

function toI32(n: number): number {
  return n | 0;
}

function formatLuaDate(fmt: string, timestampSec: number): string {
  const isUtc = fmt.startsWith('!');
  const pattern = isUtc ? fmt.slice(1) : fmt;
  const d = new Date(timestampSec * 1000);

  const get = {
    Y: isUtc ? d.getUTCFullYear() : d.getFullYear(),
    m: (isUtc ? d.getUTCMonth() : d.getMonth()) + 1,
    d: isUtc ? d.getUTCDate() : d.getDate(),
    H: isUtc ? d.getUTCHours() : d.getHours(),
    M: isUtc ? d.getUTCMinutes() : d.getMinutes(),
    S: isUtc ? d.getUTCSeconds() : d.getSeconds(),
    w: isUtc ? d.getUTCDay() : d.getDay(),
  };

  if (pattern === '%c') {
    return isUtc ? d.toUTCString() : d.toLocaleString('es-ES');
  }

  const pad = (v: number, len = 2) => String(v).padStart(len, '0');
  return pattern.replace(/%([YmdHMSy%])/g, (_, code: string) => {
    switch (code) {
      case 'Y':
        return String(get.Y);
      case 'y':
        return pad(get.Y % 100);
      case 'm':
        return pad(get.m);
      case 'd':
        return pad(get.d);
      case 'H':
        return pad(get.H);
      case 'M':
        return pad(get.M);
      case 'S':
        return pad(get.S);
      case '%':
        return '%';
      default:
        return `%${code}`;
    }
  });
}

export function runSandboxedLua(
  scriptName: string,
  code: string,
  callbacks: LuaRunCallbacks
): LuaExecutionHandle {
  let cancelled = false;
  const timers = new Set<number>();
  const activeThreads = new Set<{
    co: unknown;
    wakeAt: number;
    sleepStart?: number;
    isWait?: boolean;
  }>();

  let resolvePromise: ((val: { ok: boolean; cancelled: boolean; error?: string }) => void) | null = null;
  let settled = false;

  const finish = (val: { ok: boolean; cancelled: boolean; error?: string }) => {
    if (settled) return;
    settled = true;
    for (const id of timers) {
      window.clearTimeout(id);
    }
    timers.clear();
    resolvePromise?.(val);
  };

  const cancel = () => {
    cancelled = true;
    finish({ ok: false, cancelled: true });
  };

  const promise = new Promise<{ ok: boolean; cancelled: boolean; error?: string }>((resolve) => {
    resolvePromise = resolve;
    const startClockMs = performance.now();
    const L = lauxlib.luaL_newstate();

    const getClockSec = () => (performance.now() - startClockMs) / 1000;

    // Register standard safe libraries into sandbox environment table
    const sandboxLibs: [string, (L: unknown) => number][] = [
      ['_G', lualib.luaopen_base],
      [lualib.LUA_TABLIBNAME, lualib.luaopen_table],
      [lualib.LUA_STRLIBNAME, lualib.luaopen_string],
      [lualib.LUA_MATHLIBNAME, lualib.luaopen_math],
      [lualib.LUA_UTF8LIBNAME, lualib.luaopen_utf8],
      [lualib.LUA_COLIBNAME, lualib.luaopen_coroutine],
    ];

    for (const [name, openf] of sandboxLibs) {
      lauxlib.luaL_requiref(L, to_luastring(name), openf, 1);
      lua.lua_pop(L, 1);
    }

    const pushErrorIfCancelled = (threadL: unknown) => {
      if (cancelled) {
        lauxlib.luaL_error(threadL, to_luastring('Ejecución cancelada por el usuario o ciclo de vida'));
      }
    };

    const scheduleYieldSleep = (threadL: unknown, ms: number, isWait: boolean): number => {
      pushErrorIfCancelled(threadL);
      const clampedMs = Math.min(Math.max(0, ms), 86_400_000);
      const sleepStart = performance.now();
      lua.lua_pushstring(threadL, to_luastring(SLEEP_SENTINEL));
      lua.lua_pushnumber(threadL, clampedMs);
      lua.lua_pushnumber(threadL, sleepStart);
      lua.lua_pushboolean(threadL, isWait ? 1 : 0);

      return lua.lua_yieldk(threadL, 4, null, (resumedL: unknown) => {
        pushErrorIfCancelled(resumedL);
        if (isWait) {
          const elapsed = (performance.now() - sleepStart) / 1000;
          lua.lua_pushnumber(resumedL, elapsed);
          lua.lua_pushnumber(resumedL, getClockSec());
          return 2;
        }
        return 0;
      });
    };

    // Override print
    lua.lua_pushcfunction(L, (threadL: unknown) => {
      const n = lua.lua_gettop(threadL);
      const parts: string[] = [];
      lua.lua_getglobal(threadL, to_luastring('tostring'));
      for (let i = 1; i <= n; i++) {
        lua.lua_pushvalue(threadL, -1);
        lua.lua_pushvalue(threadL, i);
        lua.lua_call(threadL, 1, 1);
        const s = lua.lua_tojsstring(threadL, -1);
        if (s === null) {
          lua.lua_pop(threadL, 1);
          return lauxlib.luaL_error(threadL, to_luastring("'tostring' debe devolver una cadena"));
        }
        parts.push(s);
        lua.lua_pop(threadL, 1);
      }
      lua.lua_pop(threadL, 1);
      callbacks.onConsole('stdout', parts.join('\t'));
      return 0;
    });
    lua.lua_setglobal(L, to_luastring('print'));

    // Block unsafe base globals
    for (const blocked of ['dofile', 'loadfile', 'require']) {
      lua.lua_pushnil(L);
      lua.lua_setglobal(L, to_luastring(blocked));
    }

    // Safe load / loadstring (text mode only)
    const safeLoad = (threadL: unknown): number => {
      const chunkBytes = lauxlib.luaL_checkstring(threadL, 1);
      const chunkNameBytes = lauxlib.luaL_optstring(threadL, 2, to_luastring('=(load)'));
      const modeBytes = lauxlib.luaL_optstring(threadL, 3, to_luastring('t'));
      const modeStr = to_jsstring(modeBytes);
      if (!modeStr.includes('t')) {
        lua.lua_pushnil(threadL);
        lua.lua_pushstring(threadL, to_luastring('Modo binario deshabilitado en sandbox'));
        return 2;
      }
      const status = lauxlib.luaL_loadbufferx(
        threadL,
        chunkBytes,
        chunkBytes.length,
        chunkNameBytes,
        to_luastring('t')
      );
      if (status !== lua.LUA_OK) {
        lua.lua_pushnil(threadL);
        lua.lua_insert(threadL, -2);
        return 2;
      }
      if (!lua.lua_isnoneornil(threadL, 4)) {
        lauxlib.luaL_checktype(threadL, 4, lua.LUA_TTABLE);
        lua.lua_pushvalue(threadL, 4);
        lua.lua_setupvalue(threadL, -2, 1);
      }
      return 1;
    };
    lua.lua_pushcfunction(L, safeLoad);
    lua.lua_setglobal(L, to_luastring('load'));
    lua.lua_pushcfunction(L, safeLoad);
    lua.lua_setglobal(L, to_luastring('loadstring'));

    // Global wait / sleep / msleep / usleep / tick
    lua.lua_pushcfunction(L, (threadL: unknown) => {
      let seconds = lua.lua_isnoneornil(threadL, 1) ? 0.016 : lauxlib.luaL_checknumber(threadL, 1);
      if (!Number.isFinite(seconds) || seconds <= 0) seconds = 0.016;
      return scheduleYieldSleep(threadL, seconds * 1000, true);
    });
    lua.lua_setglobal(L, to_luastring('wait'));

    const sleepFn = (threadL: unknown) => {
      let ms = lua.lua_isnoneornil(threadL, 1) ? 1 : lauxlib.luaL_checknumber(threadL, 1);
      if (!Number.isFinite(ms) || ms < 0) ms = 0;
      return scheduleYieldSleep(threadL, ms, false);
    };
    lua.lua_pushcfunction(L, sleepFn);
    lua.lua_setglobal(L, to_luastring('sleep'));
    lua.lua_pushcfunction(L, sleepFn);
    lua.lua_setglobal(L, to_luastring('msleep'));

    lua.lua_pushcfunction(L, (threadL: unknown) => {
      const us = lua.lua_isnoneornil(threadL, 1) ? 0 : lauxlib.luaL_checknumber(threadL, 1);
      if (us > 0) {
        return scheduleYieldSleep(threadL, us / 1000, false);
      }
      return 0;
    });
    lua.lua_setglobal(L, to_luastring('usleep'));

    lua.lua_pushcfunction(L, (threadL: unknown) => {
      lua.lua_pushnumber(threadL, Date.now() / 1000);
      return 1;
    });
    lua.lua_setglobal(L, to_luastring('tick'));

    // Lua 5.1 table compatibility + global unpack
    lua.lua_getglobal(L, to_luastring('table'));
    lua.lua_getfield(L, -1, to_luastring('unpack'));
    lua.lua_setglobal(L, to_luastring('unpack'));

    lua.lua_pushcfunction(L, (threadL: unknown) => {
      lauxlib.luaL_checktype(threadL, 1, lua.LUA_TTABLE);
      lua.lua_pushinteger(threadL, lauxlib.luaL_len(threadL, 1));
      return 1;
    });
    lua.lua_setfield(L, -2, to_luastring('getn'));

    lua.lua_pushcfunction(L, (threadL: unknown) => {
      lauxlib.luaL_checktype(threadL, 1, lua.LUA_TTABLE);
      lauxlib.luaL_checktype(threadL, 2, lua.LUA_TFUNCTION);
      lua.lua_pushnil(threadL);
      while (lua.lua_next(threadL, 1) !== 0) {
        lua.lua_pushvalue(threadL, 2);
        lua.lua_pushvalue(threadL, -3);
        lua.lua_pushvalue(threadL, -3);
        lua.lua_call(threadL, 2, 1);
        if (!lua.lua_isnil(threadL, -1)) return 1;
        lua.lua_pop(threadL, 2);
      }
      return 0;
    });
    lua.lua_setfield(L, -2, to_luastring('foreach'));

    lua.lua_pushcfunction(L, (threadL: unknown) => {
      lauxlib.luaL_checktype(threadL, 1, lua.LUA_TTABLE);
      lauxlib.luaL_checktype(threadL, 2, lua.LUA_TFUNCTION);
      const n = lauxlib.luaL_len(threadL, 1);
      for (let i = 1; i <= n; i++) {
        lua.lua_pushvalue(threadL, 2);
        lua.lua_pushinteger(threadL, i);
        lua.lua_geti(threadL, 1, i);
        lua.lua_call(threadL, 2, 1);
        if (!lua.lua_isnil(threadL, -1)) return 1;
        lua.lua_pop(threadL, 1);
      }
      return 0;
    });
    lua.lua_setfield(L, -2, to_luastring('foreachi'));
    lua.lua_pop(L, 1);

    // math.mod alias
    lua.lua_getglobal(L, to_luastring('math'));
    lua.lua_getfield(L, -1, to_luastring('fmod'));
    lua.lua_setfield(L, -2, to_luastring('mod'));
    lua.lua_pop(L, 1);

    // Safe os lib
    lauxlib.luaL_newlib(L, {
      clock: (threadL) => {
        lua.lua_pushnumber(threadL, getClockSec());
        return 1;
      },
      time: (threadL) => {
        lua.lua_pushinteger(threadL, Math.floor(Date.now() / 1000));
        return 1;
      },
      difftime: (threadL) => {
        const t2 = lauxlib.luaL_checkinteger(threadL, 1);
        const t1 = lauxlib.luaL_optinteger(threadL, 2, 0);
        lua.lua_pushnumber(threadL, t2 - t1);
        return 1;
      },
      date: (threadL) => {
        const fmt = to_jsstring(lauxlib.luaL_optstring(threadL, 1, to_luastring('%c')));
        const ts = lua.lua_isnoneornil(threadL, 2)
          ? Math.floor(Date.now() / 1000)
          : lauxlib.luaL_checkinteger(threadL, 2);
        if (fmt === '*t' || fmt === '!*t') {
          const isUtc = fmt.startsWith('!');
          const d = new Date(ts * 1000);
          lua.lua_createtable(threadL, 0, 9);
          lua.lua_pushinteger(threadL, isUtc ? d.getUTCFullYear() : d.getFullYear());
          lua.lua_setfield(threadL, -2, to_luastring('year'));
          lua.lua_pushinteger(threadL, (isUtc ? d.getUTCMonth() : d.getMonth()) + 1);
          lua.lua_setfield(threadL, -2, to_luastring('month'));
          lua.lua_pushinteger(threadL, isUtc ? d.getUTCDate() : d.getDate());
          lua.lua_setfield(threadL, -2, to_luastring('day'));
          lua.lua_pushinteger(threadL, isUtc ? d.getUTCHours() : d.getHours());
          lua.lua_setfield(threadL, -2, to_luastring('hour'));
          lua.lua_pushinteger(threadL, isUtc ? d.getUTCMinutes() : d.getMinutes());
          lua.lua_setfield(threadL, -2, to_luastring('min'));
          lua.lua_pushinteger(threadL, isUtc ? d.getUTCSeconds() : d.getSeconds());
          lua.lua_setfield(threadL, -2, to_luastring('sec'));
          lua.lua_pushinteger(threadL, (isUtc ? d.getUTCDay() : d.getDay()) + 1);
          lua.lua_setfield(threadL, -2, to_luastring('wday'));
          lua.lua_pushboolean(threadL, 0);
          lua.lua_setfield(threadL, -2, to_luastring('isdst'));
          return 1;
        }
        lua.lua_pushstring(threadL, to_luastring(formatLuaDate(fmt, ts)));
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('os'));

    // Safe debug lib
    lauxlib.luaL_newlib(L, {
      traceback: (threadL) => {
        const msg = lua.lua_isnoneornil(threadL, 1)
          ? null
          : to_luastring(lua.lua_tojsstring(threadL, 1) ?? '');
        lauxlib.luaL_traceback(threadL, threadL, msg, 1);
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('debug'));

    // Safe io lib (virtual sandbox filesDir)
    const assetMt = 'AndroidAssetHandle';
    if (lauxlib.luaL_newmetatable(L, to_luastring(assetMt))) {
      lauxlib.luaL_newlib(L, {
        read_all: (threadL) => {
          lua.lua_getfield(threadL, 1, to_luastring('_content'));
          return 1;
        },
        close: () => 0,
      });
      lua.lua_setfield(L, -2, to_luastring('__index'));
    }
    lua.lua_pop(L, 1);

    lauxlib.luaL_newlib(L, {
      write: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let out = '';
        for (let i = 1; i <= n; i++) {
          out += to_jsstring(lauxlib.luaL_checkstring(threadL, i));
        }
        if (out.length > 0) callbacks.onConsole('stdout', out);
        lua.lua_pushboolean(threadL, 1);
        return 1;
      },
      write_file: (threadL) => {
        const rel = to_jsstring(lauxlib.luaL_checkstring(threadL, 1));
        const data = to_jsstring(lauxlib.luaL_checkstring(threadL, 2));
        if (!isSafeRelativePath(rel)) {
          return lauxlib.luaL_error(threadL, to_luastring('Ruta fuera de filesDir no permitida'));
        }
        lua.lua_pushboolean(threadL, callbacks.writeVirtualFile(rel, data) ? 1 : 0);
        return 1;
      },
      read_file: (threadL) => {
        const rel = to_jsstring(lauxlib.luaL_checkstring(threadL, 1));
        if (!isSafeRelativePath(rel)) {
          return lauxlib.luaL_error(threadL, to_luastring('Ruta fuera de filesDir no permitida'));
        }
        const content = callbacks.readVirtualFile(rel);
        if (content === null) {
          lua.lua_pushnil(threadL);
        } else {
          lua.lua_pushstring(threadL, to_luastring(content));
        }
        return 1;
      },
      open_asset: (threadL) => {
        const name = to_jsstring(lauxlib.luaL_checkstring(threadL, 1));
        const content = callbacks.readAsset(name);
        if (content === null) {
          lua.lua_pushnil(threadL);
          lua.lua_pushstring(threadL, to_luastring('No se pudo abrir el asset'));
          return 2;
        }
        lua.lua_newtable(threadL);
        lua.lua_pushstring(threadL, to_luastring(content));
        lua.lua_setfield(threadL, -2, to_luastring('_content'));
        lauxlib.luaL_setmetatable(threadL, to_luastring(assetMt));
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('io'));

    // Host API lib
    lauxlib.luaL_newlib(L, {
      log: (threadL) => {
        const msg = to_jsstring(lauxlib.luaL_checkstring(threadL, 1));
        callbacks.onConsole('stdout', msg);
        return 0;
      },
      sleep: (threadL) => {
        const ms = lua.lua_isnoneornil(threadL, 1) ? 0 : lauxlib.luaL_checknumber(threadL, 1);
        if (ms > 0) return scheduleYieldSleep(threadL, ms, false);
        return 0;
      },
      target_package: (threadL) => {
        if (callbacks.targetPackage) {
          lua.lua_pushstring(threadL, to_luastring(callbacks.targetPackage));
        } else {
          lua.lua_pushnil(threadL);
        }
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('host'));

    // Coroutine scheduler helper for task.spawn / task.defer / task.delay
    const stepThread = (co: unknown, nargs: number, onDone?: () => void) => {
      if (cancelled) return;
      const status = lua.lua_resume(co, L, nargs);
      if (status === lua.LUA_YIELD) {
        const top = lua.lua_gettop(co);
        if (top >= 4 && lua.lua_tojsstring(co, top - 3) === SLEEP_SENTINEL) {
          const ms = lua.lua_tonumber(co, top - 2);
          lua.lua_pop(co, 4);
          const id = window.setTimeout(() => {
            timers.delete(id);
            stepThread(co, 0, onDone);
          }, ms);
          timers.add(id);
        } else {
          // User called coroutine.yield directly; yield 16ms tick
          const id = window.setTimeout(() => {
            timers.delete(id);
            stepThread(co, 0, onDone);
          }, 16);
          timers.add(id);
        }
      } else if (status !== lua.LUA_OK) {
        const err = lua.lua_tojsstring(co, -1) ?? 'Error desconocido';
        lauxlib.luaL_traceback(L, co, to_luastring(err), 1);
        const tb = lua.lua_tojsstring(L, -1) ?? err;
        lua.lua_pop(L, 1);
        callbacks.onConsole('stderr', tb);
        onDone?.();
      } else {
        onDone?.();
      }
    };

    const spawnTask = (threadL: unknown, fnIdx: number, firstArgIdx: number): number => {
      lauxlib.luaL_checktype(threadL, fnIdx, lua.LUA_TFUNCTION);
      const lastArgIdx = lua.lua_gettop(threadL);
      const nargs = lastArgIdx >= firstArgIdx ? lastArgIdx - firstArgIdx + 1 : 0;
      const co = lua.lua_newthread(threadL);
      lua.lua_pushvalue(threadL, fnIdx);
      for (let i = firstArgIdx; i <= lastArgIdx; i++) {
        lua.lua_pushvalue(threadL, i);
      }
      lua.lua_xmove(threadL, co, nargs + 1);
      const entry = { co, wakeAt: 0 };
      activeThreads.add(entry);
      const id = window.setTimeout(() => {
        timers.delete(id);
        stepThread(co, nargs, () => activeThreads.delete(entry));
      }, 0);
      timers.add(id);
      return 1;
    };

    lauxlib.luaL_newlib(L, {
      wait: (threadL) => {
        let seconds = lua.lua_isnoneornil(threadL, 1) ? 0.016 : lauxlib.luaL_checknumber(threadL, 1);
        if (!Number.isFinite(seconds) || seconds <= 0) seconds = 0.016;
        return scheduleYieldSleep(threadL, seconds * 1000, true);
      },
      spawn: (threadL) => spawnTask(threadL, 1, 2),
      defer: (threadL) => spawnTask(threadL, 1, 2),
      delay: (threadL) => {
        const seconds = lua.lua_isnoneornil(threadL, 1) ? 0 : lauxlib.luaL_checknumber(threadL, 1);
        lauxlib.luaL_checktype(threadL, 2, lua.LUA_TFUNCTION);
        const lastArgIdx = lua.lua_gettop(threadL);
        const nargs = lastArgIdx >= 3 ? lastArgIdx - 2 : 0;
        const co = lua.lua_newthread(threadL);
        lua.lua_pushvalue(threadL, 2);
        for (let i = 3; i <= lastArgIdx; i++) {
          lua.lua_pushvalue(threadL, i);
        }
        lua.lua_xmove(threadL, co, nargs + 1);
        const entry = { co, wakeAt: 0 };
        activeThreads.add(entry);
        const id = window.setTimeout(() => {
          timers.delete(id);
          stepThread(co, nargs, () => activeThreads.delete(entry));
        }, Math.max(0, seconds * 1000));
        timers.add(id);
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('task'));

    // bit32 library (unsigned 32-bit)
    lauxlib.luaL_newlib(L, {
      band: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0xffffffff;
        for (let i = 1; i <= n; i++) r = (r & toU32(threadL, i)) >>> 0;
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bor: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0;
        for (let i = 1; i <= n; i++) r = (r | toU32(threadL, i)) >>> 0;
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bxor: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0;
        for (let i = 1; i <= n; i++) r = (r ^ toU32(threadL, i)) >>> 0;
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bnot: (threadL) => {
        lua.lua_pushinteger(threadL, (~toU32(threadL, 1)) >>> 0);
        return 1;
      },
      lshift: (threadL) => {
        const x = toU32(threadL, 1);
        const disp = lauxlib.luaL_checkinteger(threadL, 2);
        let res = 0;
        if (disp >= 0 && disp < 32) res = (x << disp) >>> 0;
        else if (disp < 0 && disp > -32) res = x >>> -disp;
        lua.lua_pushinteger(threadL, res);
        return 1;
      },
      rshift: (threadL) => {
        const x = toU32(threadL, 1);
        const disp = lauxlib.luaL_checkinteger(threadL, 2);
        let res = 0;
        if (disp >= 0 && disp < 32) res = x >>> disp;
        else if (disp < 0 && disp > -32) res = (x << -disp) >>> 0;
        lua.lua_pushinteger(threadL, res);
        return 1;
      },
      arshift: (threadL) => {
        const x = toI32(toU32(threadL, 1));
        const disp = lauxlib.luaL_checkinteger(threadL, 2);
        let res = 0;
        if (disp < 0) res = disp > -32 ? (x << -disp) >>> 0 : 0;
        else if (disp < 32) res = (x >> disp) >>> 0;
        else res = x < 0 ? 0xffffffff : 0;
        lua.lua_pushinteger(threadL, res);
        return 1;
      },
      lrotate: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, d === 0 ? x : ((x << d) | (x >>> (32 - d))) >>> 0);
        return 1;
      },
      rrotate: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, d === 0 ? x : ((x >>> d) | (x << (32 - d))) >>> 0);
        return 1;
      },
      btest: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0xffffffff;
        for (let i = 1; i <= n; i++) r = (r & toU32(threadL, i)) >>> 0;
        lua.lua_pushboolean(threadL, r !== 0 ? 1 : 0);
        return 1;
      },
      extract: (threadL) => {
        const r = toU32(threadL, 1);
        const field = lauxlib.luaL_checkinteger(threadL, 2);
        const width = lauxlib.luaL_optinteger(threadL, 3, 1);
        if (field < 0 || width <= 0 || field + width > 32) {
          return lauxlib.luaL_error(threadL, to_luastring('Campo o ancho fuera de rango en bit32.extract'));
        }
        const mask = width === 32 ? 0xffffffff : ((1 << width) - 1) >>> 0;
        lua.lua_pushinteger(threadL, ((r >>> field) & mask) >>> 0);
        return 1;
      },
      replace: (threadL) => {
        const r = toU32(threadL, 1);
        const v = toU32(threadL, 2);
        const field = lauxlib.luaL_checkinteger(threadL, 3);
        const width = lauxlib.luaL_optinteger(threadL, 4, 1);
        if (field < 0 || width <= 0 || field + width > 32) {
          return lauxlib.luaL_error(threadL, to_luastring('Campo o ancho fuera de rango en bit32.replace'));
        }
        const mask = width === 32 ? 0xffffffff : ((1 << width) - 1) >>> 0;
        const res = ((r & ~(mask << field)) | ((v & mask) << field)) >>> 0;
        lua.lua_pushinteger(threadL, res);
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('bit32'));

    // bit library (LuaJIT signed 32-bit)
    lauxlib.luaL_newlib(L, {
      tobit: (threadL) => {
        lua.lua_pushinteger(threadL, toI32(toU32(threadL, 1)));
        return 1;
      },
      band: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = -1;
        for (let i = 1; i <= n; i++) r &= toI32(toU32(threadL, i));
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bor: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0;
        for (let i = 1; i <= n; i++) r |= toI32(toU32(threadL, i));
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bxor: (threadL) => {
        const n = lua.lua_gettop(threadL);
        let r = 0;
        for (let i = 1; i <= n; i++) r ^= toI32(toU32(threadL, i));
        lua.lua_pushinteger(threadL, r);
        return 1;
      },
      bnot: (threadL) => {
        lua.lua_pushinteger(threadL, ~toI32(toU32(threadL, 1)));
        return 1;
      },
      lshift: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, toI32(x << d));
        return 1;
      },
      rshift: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, toI32(x >>> d));
        return 1;
      },
      arshift: (threadL) => {
        const x = toI32(toU32(threadL, 1));
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, x >> d);
        return 1;
      },
      rol: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, toI32(d === 0 ? x : (x << d) | (x >>> (32 - d))));
        return 1;
      },
      ror: (threadL) => {
        const x = toU32(threadL, 1);
        const d = lauxlib.luaL_checkinteger(threadL, 2) & 31;
        lua.lua_pushinteger(threadL, toI32(d === 0 ? x : (x >>> d) | (x << (32 - d))));
        return 1;
      },
      bswap: (threadL) => {
        const x = toU32(threadL, 1);
        const res =
          ((x & 0x000000ff) << 24) |
          ((x & 0x0000ff00) << 8) |
          ((x & 0x00ff0000) >>> 8) |
          ((x & 0xff000000) >>> 24);
        lua.lua_pushinteger(threadL, toI32(res));
        return 1;
      },
      tohex: (threadL) => {
        let x = toU32(threadL, 1);
        let n = lauxlib.luaL_optinteger(threadL, 2, 8);
        const upper = n < 0;
        if (n < 0) n = -n;
        n = Math.min(8, Math.max(1, n));
        if (n < 8) x &= (1 << (n * 4)) - 1;
        let hex = (x >>> 0).toString(16).padStart(n, '0');
        if (hex.length > n) hex = hex.slice(-n);
        if (upper) hex = hex.toUpperCase();
        lua.lua_pushstring(threadL, to_luastring(hex));
        return 1;
      },
    });
    lua.lua_setglobal(L, to_luastring('bit'));

    // Main coroutine thread
    const mainCo = lua.lua_newthread(L);
    const codeBytes = to_luastring(code);
    const chunkLabel = to_luastring(`@${scriptName}`);
    const loadStatus = lauxlib.luaL_loadbufferx(mainCo, codeBytes, codeBytes.length, chunkLabel, to_luastring('t'));

    if (loadStatus !== lua.LUA_OK) {
      const err = lua.lua_tojsstring(mainCo, -1) ?? 'Error de sintaxis en script Lua';
      callbacks.onConsole('stderr', err);
      finish({ ok: false, cancelled: false, error: err });
      return;
    }

    // Hook to catch runaway synchronous loops and cancellation
    let syncSliceStart = performance.now();
    lua.lua_sethook(
      mainCo,
      (threadL: unknown) => {
        if (cancelled) {
          lauxlib.luaL_error(threadL, to_luastring('Ejecución cancelada por el usuario o ciclo de vida'));
          return;
        }
        if (performance.now() - syncSliceStart > 1500) {
          lauxlib.luaL_error(
            threadL,
            to_luastring('Tiempo de ejecución síncrono excedido (usa wait/sleep en bucles largos)')
          );
        }
      },
      lua.LUA_MASKCOUNT,
      20000
    );

    const runMainStep = () => {
      if (cancelled) {
        finish({ ok: false, cancelled: true });
        return;
      }
      syncSliceStart = performance.now();
      const status = lua.lua_resume(mainCo, L, 0);
      if (status === lua.LUA_YIELD) {
        const top = lua.lua_gettop(mainCo);
        if (top >= 4 && lua.lua_tojsstring(mainCo, top - 3) === SLEEP_SENTINEL) {
          const ms = lua.lua_tonumber(mainCo, top - 2);
          lua.lua_pop(mainCo, 4);
          const id = window.setTimeout(() => {
            timers.delete(id);
            runMainStep();
          }, ms);
          timers.add(id);
        } else {
          const id = window.setTimeout(() => {
            timers.delete(id);
            runMainStep();
          }, 16);
          timers.add(id);
        }
      } else if (status === lua.LUA_OK) {
        finish({ ok: true, cancelled: false });
      } else {
        const err = lua.lua_tojsstring(mainCo, -1) ?? 'Error en ejecución Lua';
        lauxlib.luaL_traceback(L, mainCo, to_luastring(err), 1);
        const tb = lua.lua_tojsstring(L, -1) ?? err;
        lua.lua_pop(L, 1);
        callbacks.onConsole('stderr', tb);
        finish({ ok: false, cancelled, error: tb });
      }
    };

    const startId = window.setTimeout(() => {
      timers.delete(startId);
      runMainStep();
    }, 0);
    timers.add(startId);
  });

  return { cancel, promise };
}
