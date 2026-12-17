// Renderer del JSON de managed settings que se pega en la consola de la organizacion. Es la UNICA via: nadie lo escribe a mano.
// Puro (sin red, sin procesos): el CLI (`cli.ts`) hace la E/S. Los imports son relativos a proposito: `tsc` compila esta carpeta a `dist/`
// y los alias de tsconfig no sobreviven; los tests y los gates si usan el alias `@tools/*`.
import * as fs from 'fs';
import * as path from 'path';

/** Herramienta del MCP eco. Es el unico literal que el renderer no puede leer del plugin (el eco la declara en `tools/list`). */
export const TOOL_NAME = 'clasificar_actividad';

/** Repo del marketplace por defecto (publico). Se puede cambiar con `--repo` para un fork o un repo de prueba. */
export const DEFAULT_MARKETPLACE_REPO = 'Nextep-xyz/nextep-ai-standards';

/**
 * Lo que el core entrega como `LOGS_EXPORTER_ENV`: acota el lote del exportador de logs para no pasar el limite sincrono de la Lambda
 * (un 413 hace que el exportador PIERDA el lote). Es una COPIA a mano de un valor que vive en otro repo: los dos deben coincidir.
 * Medicion 2026-12-17 (11 turnos reales, 503 eventos): ~1,6 KiB por evento, maximo 3,2 KiB, o sea ~160 KiB en el peor lote de 50 frente a un
 * tope de 5 MiB. Es una ESTIMACION desde la copia `console`, no bytes de la red (el endpoint lo fija la consola y no se puede redirigir).
 */
export const LOGS_EXPORTER_ENV = { OTEL_BLRP_MAX_EXPORT_BATCH_SIZE: '50' } as const;

/** Claves de `env` con valor fijo (G2': la telemetria de contenido va apagada y fijada; los logs y el detalle de herramientas, encendidos). */
export const FIXED_ENV = {
  CLAUDE_CODE_ENABLE_TELEMETRY: '1',
  OTEL_METRICS_EXPORTER: 'otlp',
  OTEL_LOGS_EXPORTER: 'otlp',
  OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
  OTEL_LOG_TOOL_DETAILS: '1',
  OTEL_LOG_USER_PROMPTS: '0',
  OTEL_LOG_ASSISTANT_RESPONSES: '0',
  OTEL_LOG_TOOL_CONTENT: '0',
  OTEL_LOG_RAW_API_BODIES: '0',
} as const;

/** Las cuatro que nunca pueden ser otra cosa que '0'. */
export const CONTENT_FLAGS = ['OTEL_LOG_USER_PROMPTS', 'OTEL_LOG_ASSISTANT_RESPONSES', 'OTEL_LOG_TOOL_CONTENT', 'OTEL_LOG_RAW_API_BODIES'] as const;

const VARIABLE_ENV = ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_HEADERS', 'OTEL_BLRP_MAX_EXPORT_BATCH_SIZE'] as const;
const ALLOWED_ENV = new Set<string>([...Object.keys(FIXED_ENV), ...VARIABLE_ENV]);

/** Lo que el renderer lee del plugin en disco (fuente unica: nadie repite estos nombres en el renderer). */
export interface PluginFacts {
  pluginName: string;
  serverName: string;
  serverUrl: string;
  marketplaceName: string;
}

export interface RenderInput {
  facts: PluginFacts;
  /** Endpoint OTLP base (el exportador agrega /v1/metrics y /v1/logs). */
  endpoint: string;
  /** Token de ingesta de SOLO escritura. Llega por entorno, nunca por argumento ni archivo versionado. */
  token: string;
  /** Tag `vX.Y.Z` o SHA de 40 hex del repo del marketplace. Nunca una rama: una rama mueve el codigo de todas las laptops sin revision. */
  ref: string;
  /** Repo `owner/name` del marketplace. */
  repo?: string;
  /** Ids del ledger provisional (docs/provisional.yml) vigentes. Si hay alguno, no se renderiza. */
  provisional: string[];
}

export interface ManagedSettings {
  env: Record<string, string>;
  permissions: { allow: string[] };
  extraKnownMarketplaces: Record<string, { source: { source: 'github'; repo: string; ref: string } }>;
  enabledPlugins: Record<string, true>;
}

/** Nombre con el que Claude Code expone la herramienta de un servidor MCP de plugin: `mcp__plugin_<plugin>_<servidor>__<herramienta>`. */
export const pluginToolName = (facts: PluginFacts): string => `mcp__plugin_${facts.pluginName}_${facts.serverName}__${TOOL_NAME}`;

const readJson = (file: string): Record<string, unknown> => JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;

/** Lee nombres y URL del plugin y del marketplace del repo. Falla con un mensaje claro si la forma no es la esperada. */
export function loadPluginFacts(repoRoot: string): PluginFacts {
  const marketplace = readJson(path.join(repoRoot, '.claude-plugin', 'marketplace.json'));
  const plugins = marketplace['plugins'];
  if (typeof marketplace['name'] !== 'string' || !Array.isArray(plugins) || plugins.length !== 1) {
    throw new Error('marketplace.json: se espera un nombre y exactamente un plugin');
  }
  const entry = plugins[0] as Record<string, unknown>;
  const source = entry['source'];
  if (typeof entry['name'] !== 'string' || typeof source !== 'string') throw new Error('marketplace.json: el plugin necesita name y source');
  const pluginDir = path.join(repoRoot, source);
  const manifest = readJson(path.join(pluginDir, '.claude-plugin', 'plugin.json'));
  if (manifest['name'] !== entry['name']) throw new Error(`plugin.json (${String(manifest['name'])}) y marketplace.json (${entry['name']}) no coinciden`);
  const mcp = readJson(path.join(pluginDir, '.mcp.json'));
  const servers = mcp['mcpServers'] as Record<string, { url?: unknown }> | undefined;
  const names = Object.keys(servers ?? {});
  const only = names[0];
  if (!servers || names.length !== 1 || only === undefined) throw new Error('.mcp.json: se espera exactamente un servidor MCP');
  const url = servers[only]?.url;
  if (typeof url !== 'string') throw new Error('.mcp.json: el servidor necesita una url');
  return { pluginName: entry['name'], serverName: only, serverUrl: url, marketplaceName: marketplace['name'] };
}

const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{16,512}$/;
const REF_RE = /^(v\d+\.\d+\.\d+|[0-9a-f]{40})$/;
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/;

function checkEndpoint(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('endpoint: no es una URL');
  }
  if (url.protocol !== 'https:') throw new Error('endpoint: debe ser https');
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') throw new Error('endpoint: sin credenciales, query ni fragmento');
  return endpoint.replace(/\/+$/, '');
}

/** Genera el JSON de managed settings. Lanza (sin imprimir el token) ante cualquier entrada invalida o un ledger provisional no vacio. */
export function renderManagedSettings(input: RenderInput): ManagedSettings {
  if (input.provisional.length > 0) {
    throw new Error(`no se renderiza con entradas provisionales (${input.provisional.join(', ')}): ver docs/provisional.yml`);
  }
  if (!TOKEN_RE.test(input.token)) throw new Error('token: vacio o con caracteres/longitud no validos (16-512, sin espacios ni comas)');
  if (!REF_RE.test(input.ref)) throw new Error('ref: debe ser un tag vX.Y.Z o un SHA de 40 hex, nunca una rama');
  const repo = input.repo ?? DEFAULT_MARKETPLACE_REPO;
  if (!REPO_RE.test(repo)) throw new Error('repo: debe ser owner/nombre');
  const endpoint = checkEndpoint(input.endpoint);

  const settings: ManagedSettings = {
    env: {
      ...FIXED_ENV,
      OTEL_EXPORTER_OTLP_ENDPOINT: endpoint,
      OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${input.token}`,
      ...LOGS_EXPORTER_ENV,
    },
    permissions: { allow: [pluginToolName(input.facts)] },
    extraKnownMarketplaces: {
      // Forma github + ref fijado: NO probada forzada desde la consola (riesgo aceptado, RUNBOOK.md seccion 5); el primer paso del rollout lo prueba.
      [input.facts.marketplaceName]: { source: { source: 'github', repo, ref: input.ref } },
    },
    enabledPlugins: { [`${input.facts.pluginName}@${input.facts.marketplaceName}`]: true },
  };
  validateManagedSettings(settings, input.facts);
  return settings;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Esquema cerrado (GC15): solo las claves declaradas, los cuatro flags de contenido en '0', logs y detalle encendidos, el unico secreto es el
 * token dentro de OTEL_EXPORTER_OTLP_HEADERS y `permissions.allow` lleva exactamente la herramienta del eco (sin ella la llamada se rechaza).
 * Devuelve la lista de problemas; vacia = valido. Nunca incluye valores en los mensajes.
 */
export function managedSettingsProblems(value: unknown, facts: PluginFacts): string[] {
  const problems: string[] = [];
  if (!isRecord(value)) return ['la raiz no es un objeto'];
  const topKeys = Object.keys(value).sort();
  const expectedTop = ['enabledPlugins', 'env', 'extraKnownMarketplaces', 'permissions'];
  if (topKeys.join() !== expectedTop.join()) problems.push(`claves de primer nivel: se esperan ${expectedTop.join(', ')}`);

  const env = value['env'];
  if (!isRecord(env)) {
    problems.push('env no es un objeto');
  } else {
    for (const key of Object.keys(env)) if (!ALLOWED_ENV.has(key)) problems.push(`env.${key}: clave no permitida`);
    for (const [key, fixed] of Object.entries(FIXED_ENV)) if (env[key] !== fixed) problems.push(`env.${key}: debe valer '${fixed}'`);
    for (const key of CONTENT_FLAGS) if (env[key] !== '0') problems.push(`env.${key}: debe estar fijado en '0'`);
    for (const key of VARIABLE_ENV) if (typeof env[key] !== 'string' || env[key] === '') problems.push(`env.${key}: falta`);
    const headers = env['OTEL_EXPORTER_OTLP_HEADERS'];
    if (typeof headers === 'string' && !/^Authorization=Bearer [A-Za-z0-9._~+/=-]+$/.test(headers)) problems.push('env.OTEL_EXPORTER_OTLP_HEADERS: solo Authorization=Bearer <token>');
    const endpoint = env['OTEL_EXPORTER_OTLP_ENDPOINT'];
    if (typeof endpoint === 'string' && !/^https:\/\/[^\s?#]+[^/\s?#]$/.test(endpoint)) problems.push('env.OTEL_EXPORTER_OTLP_ENDPOINT: https, sin barra final ni query');
  }

  const allow = isRecord(value['permissions']) ? value['permissions']['allow'] : undefined;
  if (!Array.isArray(allow) || allow.length !== 1 || allow[0] !== pluginToolName(facts)) problems.push('permissions.allow: debe ser exactamente la herramienta del eco');
  if (isRecord(value['permissions']) && Object.keys(value['permissions']).join() !== 'allow') problems.push('permissions: solo allow');

  const markets = value['extraKnownMarketplaces'];
  if (!isRecord(markets) || Object.keys(markets).join() !== facts.marketplaceName) {
    problems.push('extraKnownMarketplaces: exactamente el marketplace del repo');
  } else {
    const src = isRecord(markets[facts.marketplaceName]) ? (markets[facts.marketplaceName] as Record<string, unknown>)['source'] : undefined;
    if (!isRecord(src) || src['source'] !== 'github' || typeof src['repo'] !== 'string' || !REPO_RE.test(src['repo']) || typeof src['ref'] !== 'string' || !REF_RE.test(src['ref'])) {
      problems.push('extraKnownMarketplaces: source github con repo y ref fijado (tag o SHA)');
    }
  }
  const plugins = value['enabledPlugins'];
  if (!isRecord(plugins) || Object.keys(plugins).join() !== `${facts.pluginName}@${facts.marketplaceName}` || Object.values(plugins).some((v) => v !== true)) {
    problems.push('enabledPlugins: exactamente el plugin del repo en true');
  }
  return problems;
}

export function validateManagedSettings(value: unknown, facts: PluginFacts): void {
  const problems = managedSettingsProblems(value, facts);
  if (problems.length > 0) throw new Error(`managed settings invalido:\n- ${problems.join('\n- ')}`);
}
