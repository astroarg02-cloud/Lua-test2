# Lua6 (Web)

Aplicación web React + TypeScript con estética iOS sobre Material 3 para gestionar y ejecutar scripts Lua en sandbox sobre un entorno Android simulado (`com.dts.freefireth` y `com.dts.freefiremax`), migrada desde Flutter + Android nativo.

## Características portadas

- **Gestor de scripts Lua**: importar archivos `.lua`, pegar código desde texto, editar código en vivo, renombrar, seleccionar y eliminar scripts (persistidos en `localStorage`, precargado con `demo_sandbox.lua`).
- **Motor Lua embebido (Fengari)**: ejecución en sandbox con soporte para `print`, `wait`, `sleep`, `msleep`, `usleep`, `tick`, `host.target_package()`, `host.sleep()`, `host.log()`, `task.spawn`/`defer`/`delay`/`wait`, `bit32`, `bit`, `io.read_file`/`write_file`/`open_asset`, `os.clock`/`time`/`date`/`difftime` y `debug.traceback`.
- **Consola en tiempo real**: salida diferenciada para `stdout`, `stderr` y mensajes `system` con limpieza y desplazamiento automático.
- **Control de privilegios y objetivo**: evaluación de modos `Automático`, `Shizuku` y `Root`, detección simulada de `Free Fire` y `Free Fire Max`, watchdog con reintentos y backoff exponencial, y ajustes de apariencia (colores de acento y tema claro/oscuro automático).

## Desarrollo

```bash
npm install
npm run dev
```
