package com.luarunner.app;

oneway interface ILuaOutputCallback {
    void onStdout(String line);
    void onStderr(String line);
    void onFinished(int exitCode);
}
