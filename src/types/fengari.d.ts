declare module 'fengari' {
  export const to_luastring: (str: string) => Uint8Array;
  export const to_jsstring: (str: Uint8Array) => string;

  export const lua: {
    LUA_OK: number;
    LUA_YIELD: number;
    LUA_MASKCOUNT: number;
    LUA_REGISTRYINDEX: number;
    LUA_TNIL: number;
    LUA_TTABLE: number;
    LUA_TFUNCTION: number;
    lua_gettop: (L: unknown) => number;
    lua_settop: (L: unknown, idx: number) => void;
    lua_pop: (L: unknown, n: number) => void;
    lua_pushvalue: (L: unknown, idx: number) => void;
    lua_insert: (L: unknown, idx: number) => void;
    lua_remove: (L: unknown, idx: number) => void;
    lua_type: (L: unknown, idx: number) => number;
    lua_isnil: (L: unknown, idx: number) => boolean;
    lua_isnoneornil: (L: unknown, idx: number) => boolean;
    lua_isinteger: (L: unknown, idx: number) => boolean;
    lua_istable: (L: unknown, idx: number) => boolean;
    lua_isfunction: (L: unknown, idx: number) => boolean;
    lua_toboolean: (L: unknown, idx: number) => boolean;
    lua_tonumber: (L: unknown, idx: number) => number;
    lua_tointeger: (L: unknown, idx: number) => number;
    lua_tojsstring: (L: unknown, idx: number) => string | null;
    lua_pushnil: (L: unknown) => void;
    lua_pushboolean: (L: unknown, b: boolean | number) => void;
    lua_pushnumber: (L: unknown, n: number) => void;
    lua_pushinteger: (L: unknown, n: number) => void;
    lua_pushstring: (L: unknown, s: Uint8Array) => void;
    lua_pushcfunction: (L: unknown, fn: (L: unknown) => number) => void;
    lua_newtable: (L: unknown) => void;
    lua_createtable: (L: unknown, narr: number, nrec: number) => void;
    lua_getglobal: (L: unknown, name: Uint8Array) => number;
    lua_setglobal: (L: unknown, name: Uint8Array) => void;
    lua_getfield: (L: unknown, idx: number, k: Uint8Array) => number;
    lua_setfield: (L: unknown, idx: number, k: Uint8Array) => void;
    lua_geti: (L: unknown, idx: number, n: number) => number;
    lua_settable: (L: unknown, idx: number) => void;
    lua_next: (L: unknown, idx: number) => number;
    lua_call: (L: unknown, nargs: number, nresults: number) => void;
    lua_newthread: (L: unknown) => unknown;
    lua_xmove: (from: unknown, to: unknown, n: number) => void;
    lua_resume: (L: unknown, from: unknown, nargs: number) => number;
    lua_yield: (L: unknown, nresults: number) => number;
    lua_yieldk: (
      L: unknown,
      nresults: number,
      ctx: unknown,
      k: (L: unknown, status: number, ctx: unknown) => number
    ) => number;
    lua_sethook: (L: unknown, func: ((L: unknown, ar: unknown) => void) | null, mask: number, count: number) => void;
    lua_setupvalue: (L: unknown, funcindex: number, n: number) => Uint8Array | null;
    lua_getupvalue: (L: unknown, funcindex: number, n: number) => Uint8Array | null;
    lua_setmetatable: (L: unknown, objindex: number) => number;
  };

  export const lauxlib: {
    luaL_newstate: () => unknown;
    luaL_requiref: (L: unknown, modname: Uint8Array, openf: (L: unknown) => number, glb: number) => void;
    luaL_newlib: (L: unknown, l: Record<string, (L: unknown) => number>) => void;
    luaL_newmetatable: (L: unknown, tname: Uint8Array) => number;
    luaL_setmetatable: (L: unknown, tname: Uint8Array) => void;
    luaL_loadbufferx: (
      L: unknown,
      buff: Uint8Array,
      sz: number | null,
      name: Uint8Array | null,
      mode: Uint8Array | null
    ) => number;
    luaL_checkstring: (L: unknown, arg: number) => Uint8Array;
    luaL_optstring: (L: unknown, arg: number, d: Uint8Array) => Uint8Array;
    luaL_checknumber: (L: unknown, arg: number) => number;
    luaL_optinteger: (L: unknown, arg: number, d: number) => number;
    luaL_checkinteger: (L: unknown, arg: number) => number;
    luaL_checktype: (L: unknown, arg: number, t: number) => void;
    luaL_len: (L: unknown, idx: number) => number;
    luaL_error: (L: unknown, fmt: Uint8Array, ...args: unknown[]) => number;
    luaL_traceback: (L: unknown, L1: unknown, msg: Uint8Array | null, level: number) => void;
  };

  export const lualib: {
    LUA_TABLIBNAME: string;
    LUA_STRLIBNAME: string;
    LUA_MATHLIBNAME: string;
    LUA_UTF8LIBNAME: string;
    LUA_COLIBNAME: string;
    luaopen_base: (L: unknown) => number;
    luaopen_table: (L: unknown) => number;
    luaopen_string: (L: unknown) => number;
    luaopen_math: (L: unknown) => number;
    luaopen_utf8: (L: unknown) => number;
    luaopen_coroutine: (L: unknown) => number;
  };
}
