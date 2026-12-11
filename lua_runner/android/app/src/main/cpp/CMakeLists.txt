cmake_minimum_required(VERSION 3.22.1)
project(lua_sandbox LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(CMAKE_C_VISIBILITY_PRESET hidden)
set(CMAKE_CXX_VISIBILITY_PRESET hidden)
set(CMAKE_VISIBILITY_INLINES_HIDDEN ON)

file(GLOB LUA_SOURCES "${CMAKE_CURRENT_SOURCE_DIR}/lua/*.c")
list(REMOVE_ITEM LUA_SOURCES
    "${CMAKE_CURRENT_SOURCE_DIR}/lua/lua.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/lua/luac.c"
    "${CMAKE_CURRENT_SOURCE_DIR}/lua/onelua.c"
)

add_library(lua54 STATIC ${LUA_SOURCES})
target_include_directories(lua54 PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/lua")
target_compile_options(lua54 PRIVATE -fPIC -O2 -Wall)
target_compile_definitions(lua54 PRIVATE
    LUA_USE_POSIX
    LUA_COMPAT_5_3
)

add_library(lua_engine SHARED
    jni_bridge.cpp
    lua_host.cpp
    lua_sandbox_libs.cpp
)

target_include_directories(lua_engine PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_options(lua_engine PRIVATE -fPIC -fvisibility=hidden -O2 -Wall -Wextra)

find_library(log-lib log)
find_library(android-lib android)

target_link_libraries(lua_engine
    PRIVATE
        lua54
        ${android-lib}
        ${log-lib}
        m
)
