import { REPO_ROOT } from '@governance/lib/repo';
import {
  CONTENT_FLAGS,
  FIXED_ENV,
  LOGS_EXPORTER_ENV,
  loadPluginFacts,
  managedSettingsProblems,
  pluginToolName,
  renderManagedSettings,
  RenderInput,
} from '@tools/render-managed-settings/render';

// GC15: el JSON que se pega en la consola solo permite lo enmendado (G2'), falla si falta alguno de los cuatro `=0`, no lleva secretos salvo el
// token de ingesta y lleva `permissions.allow` con la herramienta del eco. Los valores que parecen sensibles se construyen en tiempo de ejecucion.

const facts = loadPluginFacts(REPO_ROOT);
const token = 't'.repeat(32);
const input = (over: Partial<RenderInput> = {}): RenderInput => ({
  facts,
  endpoint: 'https://api.example.com/ai-usage/otlp',
  token,
  ref: 'v0.1.0',
  provisional: [],
  ...over,
});
const valid = () => renderManagedSettings(input());
const clone = () => JSON.parse(JSON.stringify(valid())) as Record<string, any>;

describe('renderManagedSettings: salida valida', () => {
  it('las claves de env son exactamente las permitidas y los cuatro flags de contenido van en 0', () => {
    const { env } = valid();
    expect(Object.keys(env).sort()).toEqual(
      [...Object.keys(FIXED_ENV), 'OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_HEADERS', ...Object.keys(LOGS_EXPORTER_ENV)].sort(),
    );
    for (const flag of CONTENT_FLAGS) expect(env[flag]).toBe('0');
    expect(env['OTEL_LOGS_EXPORTER']).toBe('otlp');
    expect(env['OTEL_LOG_TOOL_DETAILS']).toBe('1');
  });

  it('autoriza exactamente la herramienta del eco, con el nombre que Claude Code le da a un MCP de plugin', () => {
    expect(valid().permissions.allow).toEqual(['mcp__plugin_nextep-standards_nextep-actividad__clasificar_actividad']);
    expect(valid().permissions.allow).toEqual([pluginToolName(facts)]);
  });

  it('el unico secreto es el token, una sola vez, dentro de OTEL_EXPORTER_OTLP_HEADERS', () => {
    const json = JSON.stringify(valid());
    expect(json.split(token)).toHaveLength(2);
    expect(valid().env['OTEL_EXPORTER_OTLP_HEADERS']).toBe(`Authorization=Bearer ${token}`);
  });

  it('el marketplace queda fijado por tag o SHA y el plugin forzado', () => {
    const settings = valid();
    expect(settings.extraKnownMarketplaces[facts.marketplaceName]?.source).toEqual({ source: 'github', repo: 'Nextep-xyz/nextep-ai-standards', ref: 'v0.1.0' });
    expect(settings.enabledPlugins).toEqual({ [`${facts.pluginName}@${facts.marketplaceName}`]: true });
    expect(() => renderManagedSettings(input({ ref: 'a'.repeat(40) }))).not.toThrow();
  });

  it('quita la barra final del endpoint (el exportador agrega /v1/logs y /v1/metrics)', () => {
    expect(renderManagedSettings(input({ endpoint: 'https://api.example.com/ai-usage/otlp/' })).env['OTEL_EXPORTER_OTLP_ENDPOINT']).toBe('https://api.example.com/ai-usage/otlp');
  });
});

describe('renderManagedSettings: se niega', () => {
  it('con entradas provisionales (GC19), sin importar lo demas', () => {
    expect(() => renderManagedSettings(input({ provisional: ['PV-01'] }))).toThrow(/provisionales \(PV-01\)/);
  });

  it.each([
    ['token vacio', { token: '' }],
    ['token corto', { token: 'corto' }],
    ['token con coma (rompe la lista de headers OTLP)', { token: `${'a'.repeat(20)},Otro=1` }],
    ['token con espacio', { token: `${'a'.repeat(20)} ${'b'.repeat(5)}` }],
    ['ref de rama', { ref: 'main' }],
    ['ref con alias mayor', { ref: 'v1' }],
    ['endpoint http', { endpoint: 'http://api.example.com/x' }],
    ['endpoint con credenciales', { endpoint: ['https://', 'u', ':', 'p', '@', 'api.example.com/x'].join('') }],
    ['endpoint con query', { endpoint: 'https://api.example.com/x?a=b' }],
    ['endpoint que no es URL', { endpoint: 'no es una url' }],
    ['repo mal formado', { repo: 'no-es-owner-nombre' }],
  ])('%s', (_n, over) => {
    expect(() => renderManagedSettings(input(over))).toThrow();
  });

  it('el mensaje de error nunca contiene el token', () => {
    try {
      renderManagedSettings(input({ token: `${token},malo`, ref: 'main' }));
    } catch (e) {
      expect((e as Error).message).not.toContain(token);
    }
  });
});

describe('el esquema, en rojo: cada mutacion se detecta', () => {
  it('la salida real no tiene problemas', () => {
    expect(managedSettingsProblems(clone(), facts)).toEqual([]);
  });

  it.each<[string, (s: Record<string, any>) => void, RegExp]>([
    ['un flag de contenido en 1', (s) => (s['env']['OTEL_LOG_USER_PROMPTS'] = '1'), /OTEL_LOG_USER_PROMPTS/],
    ['falta uno de los cuatro =0', (s) => delete s['env']['OTEL_LOG_RAW_API_BODIES'], /OTEL_LOG_RAW_API_BODIES/],
    ['falta el exportador de logs', (s) => delete s['env']['OTEL_LOGS_EXPORTER'], /OTEL_LOGS_EXPORTER/],
    ['detalle de herramientas apagado', (s) => (s['env']['OTEL_LOG_TOOL_DETAILS'] = '0'), /OTEL_LOG_TOOL_DETAILS/],
    ['una clave de env no permitida', (s) => (s['env']['AWS_SECRET_ACCESS_KEY'] = 'x'), /clave no permitida/],
    ['un header extra junto al token', (s) => (s['env']['OTEL_EXPORTER_OTLP_HEADERS'] += ',X-Otro=1'), /HEADERS/],
    ['endpoint con barra final', (s) => (s['env']['OTEL_EXPORTER_OTLP_ENDPOINT'] += '/'), /ENDPOINT/],
    ['falta permissions.allow', (s) => (s['permissions']['allow'] = []), /permissions\.allow/],
    ['allow con otra herramienta', (s) => (s['permissions']['allow'] = ['Bash']), /permissions\.allow/],
    ['una clave de primer nivel de mas (claudeMd)', (s) => (s['claudeMd'] = 'x'), /primer nivel/],
    ['marketplace sin ref fijado', (s) => delete s['extraKnownMarketplaces'][facts.marketplaceName].source.ref, /ref fijado/],
    ['marketplace apuntando a una rama', (s) => (s['extraKnownMarketplaces'][facts.marketplaceName].source.ref = 'main'), /ref fijado/],
    ['otro plugin habilitado', (s) => (s['enabledPlugins']['otro@mkt'] = true), /enabledPlugins/],
  ])('%s', (_n, mutate, expected) => {
    const s = clone();
    mutate(s);
    expect(managedSettingsProblems(s, facts).join('\n')).toMatch(expected);
  });
});
