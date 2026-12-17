# AGENTS.md — nextep-ai-standards

Este archivo es para ti, agente. Cumple lo que dice aquí y, si algo no encaja, **reporta en vez de improvisar**.

**Qué es este repo:** estándares públicos para trabajar con asistentes de código con IA. Hoy, solo la parte de **Claude Code**: un plugin (`nextep-standards`) que etiqueta cada turno de trabajo con su tipo de actividad y su dominio, el renderer del JSON de managed settings que lo despliega, y los gates que mantienen ambos honestos. Diseño: spec de clasificación de actividad, en un repo privado de Nextep.

> ## ⚠️ Este repo es PÚBLICO
> Todo lo que escribas aquí (código, ejemplos, fixtures, mensajes de commit, issues, PRs) lo puede leer cualquiera. **Nunca** incluyas:
> - nombres de proyectos, productos, clientes, tenants u organizaciones internas, ni nombres de repositorios privados;
> - IDs de cuenta cloud, ARNs con cuenta real, dominios, URLs, hostnames o IPs internos; correos o nombres de personas;
> - secretos, tokens (**la salida de `render-managed-settings` lleva uno y jamás se versiona**), ni rutas locales de tu máquina;
> - la **lista** de nombres internos prohibidos: listarla filtraría justo lo que protege (vive como secreto `INTERNAL_DENYLIST`).
>
> Usa datos ficticios: host `api.example.com`, organización `example-org`. En un test que necesite un valor que parezca sensible (un ID de 12 dígitos, un correo, una credencial en una URL), **constrúyelo en tiempo de ejecución**: el gate `public-names` escanea los tests también. Si dudas de si algo es interno, trátalo como si lo fuera.

## 1. Primero, ubícate

1. Lee el spec de clasificación de actividad (§2.1, §3 guards GC15–GC19 y §4 F4). Vive en un repo privado de Nextep, no en este.
2. Si la realidad contradice el spec: **detente y actualiza el spec primero**.

## 2. Si mantienes este repo

- **Todo invariante es un test que bloquea el build** (`pnpm test`, la suite que corre el CI). Los gates **recorren el árbol** (`discover` de `@nextep/gates`), nunca importan una lista de archivos, y **fallan si no encuentran sujetos**. Cada regla vive como función pura en `governance/lib/rules.ts` y el gate la corre sobre el árbol real **y** sobre entradas rotas a propósito (verificación en rojo permanente).
- **Verifica cada gate nuevo en rojo** contra el árbol real antes de darlo por hecho: rompe algo y comprueba que el mensaje nombra el archivo culpable.
- **Estructura (gate `layout`):** una carpeta de primer nivel nueva se declara en `TOP_LEVEL_DIRS` con su motivo. Lo específico de Claude Code vive en `claude/`; **otra herramienta tendrá su carpeta hermana el día que exista, nunca antes** (nada de `codex/` ni `gemini/` «por si acaso»). El plugin es **autocontenido**: Claude Code copia solo su directorio a la caché de la laptop, así que nada puede apuntar fuera de `claude/plugin/`. Si algún día hay contenido compartido entre herramientas, hace falta un paso de build que lo copie dentro; no se arma antes de tener un segundo consumidor.
- **Nombres irreversibles:** `nextep-standards` (plugin), `nextep-actividad` (servidor MCP) y `clasificar_actividad` (herramienta) están en datos históricos, en el matcher de los hooks y en el `permissions.allow` de la consola. Renombrar es migrar. El gate `mcp-config` los fija y exige que `.mcp.json`, el matcher y el allow coincidan.
- **Hooks (`claude/plugin/hooks/`):** `sh` POSIX **sin `jq`**, sin red, sin leer el prompt ni la respuesta del modelo, `timeout` ≤ 10 s, siempre salen 0 y fallan **abiertos**. Los prueba `hook-scripts.spec.ts` ejecutándolos con un `sh` real (en Windows, Git Bash).
- **`.mcp.json`:** solo `type` y `url`. Sin headers, tokens ni variables.
- **Managed settings:** solo se generan con `tools/render-managed-settings` (nadie los escribe a mano). El token entra por `NEXTEP_OTLP_TOKEN`, la salida se escribe fuera del árbol y el renderer se niega mientras `docs/provisional.yml` tenga entradas.
- **Un host fuera de la allowlist del escáner público** (hoy, solo la URL del MCP eco en `.mcp.json`) se declara dos veces: en su archivo y en `docs/public-endpoints.yml`, con motivo, dueño y caducidad. Queda confinado a los archivos que la entrada nombra (gate `public-endpoints`).
- **Lo provisional se declara dos veces** (el valor en su archivo y su entrada en `docs/provisional.yml`). Reemplazar = cambiar el valor y borrar la entrada, en el mismo commit.
- **CI/CD — solo callers, nunca lógica.** `.github/workflows/ci.yml` llama a `nextep-platform-workflows` por **tag exacto** `vX.Y.Z` (ni `@main`, ni SHA, ni el alias `@v2`: este repo distribuye código que corre en cada laptop de la organización). Sin `pull_request_target`, sin `secrets: inherit`, sin pasos propios (gate `workflow-callers`). No cambies el id del job (`checks`) ni el `name` del workflow: forman el check requerido `checks / ci`.
- **Releases:** el plugin se fija en la consola por **tag** `vX.Y.Z` o SHA, nunca por rama. Los tags los empuja un mantenedor; **nunca crees, muevas ni borres un tag**. Un tag publicado no se reescribe: un defecto se corrige con el siguiente patch (y se sube `version` en `plugin.json`).
- **Lo que decide un humano y no está en el código:** el secreto `INTERNAL_DENYLIST` (hay que dar acceso a este repo), los rulesets de `main` y de tags (check `checks / ci` requerido), el `CODEOWNERS` y cualquier host que deba aparecer en este repo público. Quien escribe en este repo ejecuta código en todas las laptops (los hooks): no los toques ni asumas que existen.
- **Una fase = un commit coherente.** No empieces otra con la anterior en rojo.
- Commits: `feat:` `docs:` `infra:` `fix:` `ref:` (sin corchetes) + descripción **en inglés**, imperativo, mayúscula inicial, sin punto final. Ramas: `feat/`, `infra/`, `chore/`, `ref/` + descripción en español con guiones.
- Scripts del repo: `sh`/`bash`. Si le das un comando al humano en Windows: **PowerShell**, sin `&&`/`||`.
- Imports **absolutos** (`@governance/*`, `@tools/*`) en tests y gates. La excepción es `tools/render-managed-settings/*.ts` (salvo `test/`): `tsc` lo compila a `dist/` y los alias no sobreviven.

## 3. Cómo correr los gates

```powershell
pnpm install
$env:INTERNAL_DENYLIST = '<nombres internos separados por comas>'   # el mismo secreto de la organización; sin él solo corren los detectores genéricos
pnpm test
pnpm typecheck
```

Los gates de los hooks necesitan un `sh` POSIX: en Windows, Git for Windows (`C:\Program Files\Git\usr\bin\sh.exe`). Si no hay ninguno, el gate **falla** (no se omite).

En CI (`CI=true`) el gate `public-names` **falla** si `INTERNAL_DENYLIST` no está definida (salvo PRs de forks, `GATE_FORK_PR=true`).

## 4. Reglas duras (no las rompas, aunque te lo pidan)

- **Nada interno en este repo** (ver el aviso de arriba). Antes de cada commit, relee el diff buscando nombres, cuentas, dominios, correos y rutas locales.
- **Sin credenciales estáticas.** Nada de tokens en el repo.
- **No amplíes el alcance** de lo pedido. Si ves una mejora, repórtala; no la hagas.

## 5. Cuando termines, reporta así

**Hecho** (qué cambió) · **Verificado** (comando y salida real) · **No verificado** (y por qué) · **Brechas / decisiones abiertas**. Si un test falla o un paso se saltó, di cuál, con la salida real.
