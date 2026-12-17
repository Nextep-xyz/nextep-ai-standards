# RUNBOOK — publicar, verificar y revertir

Todos los comandos son PowerShell (Windows PowerShell 5.1: sin `&&` ni `||`). Los hooks y los gates necesitan un `sh` POSIX (Git for Windows).

> **Alcance de un cambio.** Los managed settings de una organización Team **no se segmentan**: lo que se publica llega a todas las laptops en ≤ 1 h. Por eso cada paso es **una clave, con su rollback**, y se acepta antes en una sola laptop (ver «Probar sin publicar»).

## 0. Antes de publicar nada

1. `docs/provisional.yml` **vacío** (lo está desde 2026-12-17). Si vuelve a tener entradas, `pnpm render` se niega a generar el JSON (a propósito); cada entrada dice qué reemplazar y cómo.
2. `pnpm test` y `pnpm typecheck` en verde, con `INTERNAL_DENYLIST` definida (sin ella el gate público solo corre los detectores genéricos).
3. `OTEL_BLRP_MAX_EXPORT_BATCH_SIZE` de `tools/render-managed-settings/render.ts` **igual** al `LOGS_EXPORTER_ENV` del core. No hay gate entre repos: esta comparación es manual y es parte de este paso.
4. La URL de `claude/plugin/.mcp.json` es la del eco desplegado y responde. Comprobación (visto el 2026-12-17: `initialize` → servidor `nextep-actividad`, `tools/list` → una herramienta con un `enum` por campo, `GET` → 405); repítela antes de publicar:

   ```powershell
   $u = (Get-Content claude\plugin\.mcp.json -Raw | ConvertFrom-Json).mcpServers.'nextep-actividad'.url
   $r = Invoke-RestMethod -Method Post -Uri $u -ContentType 'application/json' -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
   $r.result.tools | ForEach-Object { $_.name; $_.inputSchema.required; $_.inputSchema.properties.tipo.enum; $_.inputSchema.properties.dominio.enum }
   ```

## 1. Probar sin publicar (laptop de quien mantiene)

El `managed-settings.json` local **no manda** sobre el de la consola de una cuenta Team (la consola gana, y fija el endpoint y el token). Sin tocar la consola, y con la sesión que ya tiene endpoint y token:

```powershell
# En una terminal nueva. Los cuatro flags de contenido SIEMPRE en 0; solo se encienden los logs y el detalle de herramientas.
$env:OTEL_LOGS_EXPORTER = 'otlp'
$env:OTEL_LOG_TOOL_DETAILS = '1'
$env:OTEL_LOG_USER_PROMPTS = '0'
$env:OTEL_LOG_ASSISTANT_RESPONSES = '0'
$env:OTEL_LOG_TOOL_CONTENT = '0'
$env:OTEL_LOG_RAW_API_BODIES = '0'
$env:OTEL_BLRP_MAX_EXPORT_BATCH_SIZE = '50'   # el mismo valor que LOGS_EXPORTER_ENV del core
claude --plugin-dir <ruta-del-repo>\claude\plugin
```

La primera llamada a `clasificar_actividad` pide permiso (el `permissions.allow` solo lo pone la consola): acepta «siempre» en esa sesión. Luego:

1. Trabajar ~10 turnos reales y comprobar en la vista de actividad (`/aiops/equipo/actividad`, solo Dirección y C-Level) que cada uno quedó etiquetado. Un turno interrumpido con Esc queda sin etiqueta (es lo esperado).
2. Con el eco inalcanzable, `Stop` debe dejar terminar (falla abierto).
3. Medición S-C7 (hecha el 2026-12-17 con 11 turnos headless, ver el spec): ~1,6 KiB por evento, máximo 3,2 KiB, ~160 KiB en el peor lote de 50 frente a un tope de 5 MiB. Es una **estimación** desde la copia `console` (el endpoint lo fija la consola, no se puede capturar en la red). Repítela con tráfico real tras el rollout y, si cambia el valor, igualar `LOGS_EXPORTER_ENV` del core y el renderer.
4. Esta misma prueba confirma que el plugin carga y que los hooks corren. La forma **forzada** (`source: github` + `ref`) no se pudo probar sin una cuenta fuera de Team: se aceptó el riesgo (ver sección 5) y **el primer paso del rollout es la prueba** (sección 2, paso 4).

> **Mientras dura la prueba**, comandos, rutas y URLs de las herramientas de esa sesión viajan al receptor (que los descarta al parsear): usa una sesión de bajo riesgo.

## 2. Publicar (una clave por paso)

1. **Avisar al equipo** qué se registra y quién lo ve (lo decide quien gobierna la organización; no es un paso de ingeniería).
2. Un mantenedor empuja el tag `vX.Y.Z` (con `version` de `claude/plugin/.claude-plugin/plugin.json` igual al tag). **No muevas ni borres tags.**
3. Generar el JSON (fuera del árbol del repo; lleva el token):

   ```powershell
   $env:NEXTEP_OTLP_TOKEN = Read-Host 'Token de ingesta (solo escritura)'   # nunca por argumento: queda en el historial
   pnpm render --endpoint https://<host>/<ruta-otlp> --ref vX.Y.Z --out "$env:TEMP\managed.json"
   Get-Content "$env:TEMP\managed.json" -Raw | Set-Clipboard
   ```

4. **Fusionar, no reemplazar:** el JSON trae solo las claves de este repo (`env` de OTel, `permissions.allow`, `extraKnownMarketplaces`, `enabledPlugins`). La consola puede tener otras claves (p. ej. `claudeMd`) y el endpoint y el token de las métricas de hoy: conserva las ajenas y reutiliza el mismo token de ingesta. Pegar en la consola, **primero el plugin** (`extraKnownMarketplaces` + `enabledPlugins` + `permissions.allow`) y, minutos después, el bloque `env` de logs. Dos pasos, dos rollbacks.
5. Borrar el archivo y limpiar el portapapeles y la variable:

   ```powershell
   Remove-Item "$env:TEMP\managed.json"
   Set-Clipboard -Value $null
   Remove-Item Env:NEXTEP_OTLP_TOKEN
   ```

## 3. Verificar (la hora siguiente)

- Llegan turnos con etiqueta de ≥ N personas distintas y la cobertura coincide con la línea base medida en el spike.
- El log del receptor de logs **no tiene cuerpos** (solo contadores y mensajes fijos).
- Una laptop con Claude Code: `/status` muestra el plugin y la regla de `SessionStart` llega al modelo.

## 4. Rollback

| Qué se quiere apagar | Cómo |
|---|---|
| Solo el flujo de logs | Vaciar la clave `env` de logs en la consola (corta el envío; el plugin sigue y los turnos se etiquetan sin que viaje) |
| Hooks y MCP | Quitar `enabledPlugins` de la consola (apaga ambos) |
| Un plugin defectuoso | Volver a renderizar con `--ref` del tag anterior. **Los tags no se reescriben**: el arreglo es un patch nuevo |
| Todo | Vaciar `env`, `enabledPlugins` y `extraKnownMarketplaces` |

## 5. Lo que no se ha verificado todavía

- Que una cuenta Team **cargue el plugin forzado** desde `extraKnownMarketplaces` con `source: github` + `ref` fijado (riesgo aceptado el 2026-12-17: el primer paso del rollout, una sola clave, es la prueba; si no carga, se ajusta el renderer y su test).
- Que un desarrollador **no pueda apagar** los hooks de un plugin forzado con `disableAllHooks`. Si pudiera, los hooks pasan al managed settings.
- Los hooks en **macOS** y en **Linux**: solo se probaron con Git Bash en Windows. Linux lo cubre el CI al correr `pnpm test`; macOS no lo cubre nada.
