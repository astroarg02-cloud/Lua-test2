# Ejecutor Lua (Android)

Aplicación Flutter + Kotlin con estética iOS sobre Material 3 para gestionar y ejecutar scripts Lua vinculados a `com.dts.freefireth` o `com.dts.freefiremax` mediante **Root** o **Shizuku**, con servicio en primer plano (`specialUse`).

## Compilar el APK en GitHub

1. Sube la carpeta `lua_runner` como raíz de tu repositorio en GitHub (`main`).
2. Abre la pestaña **Actions** y ejecuta **Compilar APK Android** (o haz `git push` a `main`).
3. El flujo descarga Lua 5.4.7, compila `liblua.so` con el NDK para `arm64-v8a` y `armeabi-v7a`, ejecuta `flutter analyze` y genera `app-release.apk` en **Artifacts**.
