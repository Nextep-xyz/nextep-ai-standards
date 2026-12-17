// Reglas de los gates como funciones PURAS: cada una recibe contenido y devuelve la lista de problemas (vacia = cumple). Los gates las corren
// sobre el arbol real (descubierto por disco) y, ademas, sobre entradas rotas a proposito: asi cada gate queda verificado EN ROJO dentro de la
// propia suite, no solo una vez a mano. Los mensajes nombran el archivo culpable y nunca incluyen el valor sospechoso.

export interface SourceFile {
  path: string;
  content: string;
}

// ---------- GC17: hooks del plugin ----------

/** Herramientas y construcciones de red. Los hooks no hacen red (G2): el texto de un prompt o de una respuesta no puede salir de la laptop. */
export const NETWORK_RE = /\b(curl|wget|nc|ncat|netcat|ssh|scp|sftp|telnet|ftp|socat)\b|\/dev\/(tcp|udp)|Invoke-(WebRequest|RestMethod)|https?:\/\/|\bfetch\s*\(/i;
/** Lecturas del contenido de la conversacion: la respuesta del modelo, el texto del prompt o la transcripcion. */
export const CONTENT_READ_RE = /last_assistant_message|\bjson_string\s+(prompt|last_assistant_message|transcript_path)\b|"prompt"|transcript/i;

export const HOOK_EVENTS = ['SessionStart', 'PostToolUse', 'Stop'] as const;
export const MAX_HOOK_TIMEOUT_S = 10;

export function hookProblems(hooksJson: SourceFile, scripts: SourceFile[]): string[] {
  const problems: string[] = [];
  let doc: { hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ type?: string; command?: string; timeout?: number }> }>> };
  try {
    doc = JSON.parse(hooksJson.content);
  } catch {
    return [`${hooksJson.path}: no es JSON valido`];
  }
  const events = Object.keys(doc.hooks ?? {});
  if (events.length === 0) problems.push(`${hooksJson.path}: no declara ningun evento`);
  for (const event of events) {
    if (!(HOOK_EVENTS as readonly string[]).includes(event)) problems.push(`${hooksJson.path}: evento no permitido ${event}`);
    for (const group of doc.hooks?.[event] ?? []) {
      for (const hook of group.hooks ?? []) {
        if (hook.type !== 'command') problems.push(`${hooksJson.path}: ${event} usa un hook de tipo distinto de command`);
        if (typeof hook.timeout !== 'number' || hook.timeout <= 0 || hook.timeout > MAX_HOOK_TIMEOUT_S) {
          problems.push(`${hooksJson.path}: ${event} debe declarar timeout entre 1 y ${MAX_HOOK_TIMEOUT_S} s`);
        }
        const target = /\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([A-Za-z0-9._-]+\.sh)/.exec(hook.command ?? '')?.[1];
        if (!target) problems.push(`${hooksJson.path}: ${event} no apunta a un script de hooks/ por \${CLAUDE_PLUGIN_ROOT}`);
        else if (!scripts.some((s) => s.path.endsWith(`/${target}`))) problems.push(`${hooksJson.path}: ${event} apunta a ${target}, que no existe`);
      }
    }
  }
  for (const s of scripts) {
    if (NETWORK_RE.test(s.content)) problems.push(`${s.path}: contiene una llamada o referencia de red`);
    if (CONTENT_READ_RE.test(s.content)) problems.push(`${s.path}: lee el contenido de la conversacion (respuesta, prompt o transcripcion)`);
    if (/\bexit\s+2\b/.test(s.content)) problems.push(`${s.path}: sale con codigo 2 (un hook de Claude Code lo trata como bloqueo)`);
  }
  return problems;
}

/** El texto que SessionStart inyecta: fijo, corto, ASCII y sin secretos ni URLs. */
export const MAX_INJECTED_CHARS = 600;
export function injectedTextProblems(text: string): string[] {
  const problems: string[] = [];
  if (text.length === 0) problems.push('el texto inyectado esta vacio');
  if (text.length > MAX_INJECTED_CHARS) problems.push(`el texto inyectado mide ${text.length} caracteres (maximo ${MAX_INJECTED_CHARS})`);
  if (/[^\x20-\x7E]/.test(text)) problems.push('el texto inyectado no es ASCII imprimible');
  if (/:\/\/|Bearer|token|secret|password/i.test(text)) problems.push('el texto inyectado parece llevar una URL o un secreto');
  return problems;
}

// ---------- GC18: .mcp.json ----------

/** Nombres IRREVERSIBLES: viven en datos historicos, en el matcher de los hooks y en el `permissions.allow` de la consola. Renombrar es migrar. */
export const IRREVERSIBLE = { plugin: 'nextep-standards', server: 'nextep-actividad', tool: 'clasificar_actividad' } as const;

export function mcpConfigProblems(mcp: SourceFile): string[] {
  const problems: string[] = [];
  let doc: { mcpServers?: Record<string, Record<string, unknown>> };
  try {
    doc = JSON.parse(mcp.content);
  } catch {
    return [`${mcp.path}: no es JSON valido`];
  }
  const names = Object.keys(doc.mcpServers ?? {});
  if (names.length !== 1) problems.push(`${mcp.path}: se espera exactamente un servidor MCP`);
  for (const name of names) {
    const server = doc.mcpServers?.[name] ?? {};
    const keys = Object.keys(server).sort().join(',');
    if (keys !== 'type,url') problems.push(`${mcp.path}: ${name} solo puede llevar type y url (headers, env, command y args no existen aqui: ${keys})`);
    if (server['type'] !== 'http') problems.push(`${mcp.path}: ${name} debe ser type http`);
    try {
      const url = new URL(String(server['url']));
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) problems.push(`${mcp.path}: ${name} necesita una URL https sin credenciales, query ni fragmento`);
    } catch {
      problems.push(`${mcp.path}: ${name} no tiene una URL valida`);
    }
  }
  return problems;
}

// ---------- GC15 (parte repo): la salida renderizada nunca se versiona ----------

const TOKEN_RE = /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/;
const RENDERED_NAME_RE = /(^|\/)(managed-settings[^/]*\.json|[^/]*\.rendered\.json)$/i;

export function renderedOutputProblems(files: SourceFile[]): string[] {
  const problems: string[] = [];
  for (const f of files) {
    if (RENDERED_NAME_RE.test(f.path)) problems.push(`${f.path}: nombre de salida del renderer en el arbol versionable (lleva el token)`);
    if (TOKEN_RE.test(f.content)) problems.push(`${f.path}: contiene un patron de token Bearer`);
    if (f.path.endsWith('.json') && /"enabledPlugins"|"extraKnownMarketplaces"|"OTEL_EXPORTER_OTLP_HEADERS"/.test(f.content)) {
      problems.push(`${f.path}: parece un managed settings renderizado`);
    }
  }
  return problems;
}

// ---------- GC19 (repo): lo provisional esta declarado dos veces ----------

export interface LedgerRef {
  id: string;
  file: string;
  pattern: string;
}

const PLACEHOLDER_HOST_RE = /https?:\/\/[^\s"'<>]*?(\.example\.[a-z]+|example\.[a-z]+|\.invalid)(?=[/:\s"'<>]|$)/i;
const MARKER_RE = /provisional-ledger:\s*(PV-\d+)/g;

export function ledgerProblems(ledger: LedgerRef[], files: SourceFile[]): string[] {
  const problems: string[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  for (const e of ledger) {
    const content = byPath.get(e.file);
    if (content === undefined) problems.push(`${e.id}: el archivo ${e.file} no existe (entrada obsoleta: borrala del ledger)`);
    else if (!new RegExp(e.pattern).test(content)) problems.push(`${e.id}: el patron ya no aparece en ${e.file} (entrada obsoleta: borrala del ledger)`);
  }
  const declared = new Set(ledger.map((e) => e.id));
  for (const f of files) {
    for (const m of f.content.matchAll(MARKER_RE)) {
      if (!declared.has(m[1] as string)) problems.push(`${f.path}: marca ${m[1]} sin entrada en docs/provisional.yml`);
    }
    if (f.path.startsWith('claude/plugin/') && PLACEHOLDER_HOST_RE.test(f.content) && !ledger.some((e) => e.file === f.path)) {
      problems.push(`${f.path}: valor de ejemplo (host example/invalid) sin entrada en docs/provisional.yml`);
    }
  }
  return problems;
}

// ---------- hosts publicos declarados ----------

export interface PublicEndpoint {
  id: string;
  host: string;
  files: string[];
  reason: string;
  owner: string;
  expires: string;
}

/**
 * Un host fuera de la allowlist publica del escaner solo entra si esta DECLARADO (docs/public-endpoints.yml) y aparece en los archivos que la
 * entrada nombra: declarado dos veces, caduca, y no puede aparecer en ningun otro archivo del repo.
 */
export function publicEndpointProblems(entries: PublicEndpoint[], files: SourceFile[], today: string): string[] {
  const problems: string[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content.toLowerCase()]));
  for (const e of entries) {
    if (e.reason.length < 20) problems.push(`${e.id}: el motivo debe explicar por que el host es publico (>= 20 caracteres)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.expires) || e.expires < today) problems.push(`${e.id}: caducidad invalida o vencida (${e.expires}): renovala con una decision explicita`);
    for (const file of e.files) {
      const content = byPath.get(file);
      if (content === undefined) problems.push(`${e.id}: ${file} no existe (entrada obsoleta: borrala)`);
      else if (!content.includes(e.host.toLowerCase())) problems.push(`${e.id}: ${file} ya no contiene el host (entrada obsoleta: borrala)`);
    }
    for (const f of files) {
      if (!e.files.includes(f.path) && byPath.get(f.path)?.includes(e.host.toLowerCase())) problems.push(`${f.path}: contiene el host declarado en ${e.id}, que no figura en sus archivos`);
    }
  }
  return problems;
}

// ---------- callers de CI ----------

export function workflowCallerProblems(workflow: SourceFile): string[] {
  const problems: string[] = [];
  const p = workflow.path;
  const content = workflow.content
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n'); // los comentarios pueden NOMBRAR lo prohibido (p. ej. "never pull_request_target")
  if (/pull_request_target/.test(content)) problems.push(`${p}: usa pull_request_target (ejecutaria codigo de un fork con secretos)`);
  if (/secrets:\s*inherit/.test(content)) problems.push(`${p}: usa secrets: inherit (los secretos se nombran uno a uno)`);
  if (/^\s*(-\s*)?run:/m.test(content)) problems.push(`${p}: tiene pasos propios (run:); un caller solo invoca el workflow de la plataforma`);
  if (!/^\s*permissions:/m.test(content)) problems.push(`${p}: no declara permissions`);
  const uses = [...content.matchAll(/^\s*uses:\s*(\S+)/gm)].map((m) => m[1] as string);
  if (uses.length === 0) problems.push(`${p}: no invoca ningun workflow (uses:)`);
  for (const u of uses) {
    if (!/^Nextep-xyz\/nextep-platform-workflows\/\.github\/workflows\/[a-z0-9-]+\.yml@v\d+\.\d+\.\d+$/.test(u)) {
      problems.push(`${p}: uses debe ser un workflow de la plataforma fijado por tag exacto vX.Y.Z (ni rama, ni SHA, ni alias vN)`);
    }
  }
  return problems;
}
