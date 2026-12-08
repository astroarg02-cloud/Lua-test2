package com.luarunner.app;

import com.luarunner.app.ILuaOutputCallback;

interface ILuaUserService {
    void destroy();
    int executeCommand(String command);
    String executeCommandWithOutput(String command);
    boolean writeStagingScript(String targetPath, String content);
    boolean stageExecutable(String sourcePath, String targetPath);
    void startStreamingCommand(String command, ILuaOutputCallback callback);
    void stopStreamingCommand();
}
