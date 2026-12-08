package com.luarunner.app;

interface ILuaUserService {
    void destroy();
    int executeCommand(String command);
    String executeCommandWithOutput(String command);
    boolean writeStagingScript(String targetPath, String content);
}
