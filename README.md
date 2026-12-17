# nextep-ai-standards

Estándares de Nextep para trabajar con asistentes de código con IA, abiertos para que cualquiera los use o los adapte.

Hoy cubre **Claude Code**. Lo específico de cada herramienta vive en su carpeta (`claude/`); una herramienta nueva tendrá la suya cuando exista, no antes.

## Qué hay

```
.claude-plugin/marketplace.json   marketplace de Claude Code (tiene que estar en la raíz del repo)
claude/plugin/                    plugin `nextep-standards`: MCP de clasificación de actividad + hooks
tools/render-managed-settings/    genera el JSON de managed settings que despliega el plugin y la telemetría
governance/gates/                 gates de invariantes: bloquean el build
docs/provisional.yml              ledger de lo provisional (el renderer no genera nada mientras haya entradas)
RUNBOOK.md                        publicar, verificar y revertir un cambio
```

## El plugin `nextep-standards`

Pide a Claude que, en cada turno de trabajo, declare **qué tipo de actividad hace** (investigación, diseño, feature, bugfix, refactor, revisión u otro) y **sobre qué dominio** (front, backend, infra, datos, docs o transversal), llamando una herramienta de un servidor MCP. Tres hooks lo hacen cumplir:

| Hook | Qué hace |
|---|---|
| `SessionStart` | Inyecta la regla fija (≤ 600 caracteres) |
| `PostToolUse` (solo la herramienta de clasificación, solo si tuvo éxito) | Crea una marca local vacía para ese turno |
| `Stop` | Sin marca, pide **una vez** que se etiquete; con marca, o si ya pidió, deja terminar |

Los hooks son `sh` POSIX sin dependencias, **no hacen red** y no leen el texto del prompt ni de la respuesta; fallan abiertos. El servidor MCP es un eco sin estado: valida el par y responde «ok».

**Qué se registra:** únicamente el par `tipo` y `dominio` de cada turno (más el uso asociado, que ya medía la telemetría existente). No se guarda el contenido de prompts, respuestas, comandos, rutas ni salidas de herramientas.

## Para quien lo mantiene

Lee [AGENTS.md](AGENTS.md): reglas del repo, qué es irreversible y cómo correr los gates. Para publicar o revertir: [RUNBOOK.md](RUNBOOK.md).

```powershell
pnpm install
pnpm test
pnpm typecheck
```

## Licencia

[Apache-2.0](LICENSE): uso, modificación y redistribución libres. Se ofrece «tal cual», sin garantía. Sin derecho sobre el nombre ni las marcas de Nextep. Avisos en [NOTICE](NOTICE).
