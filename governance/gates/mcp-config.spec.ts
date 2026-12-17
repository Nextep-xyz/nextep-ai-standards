import { discover, read, readJson } from '@governance/lib/repo';
import { IRREVERSIBLE, mcpConfigProblems } from '@governance/lib/rules';
import { loadPluginFacts, pluginToolName, TOOL_NAME } from '@tools/render-managed-settings/render';
import { REPO_ROOT } from '@governance/lib/repo';

// GC18: el .mcp.json del plugin lleva solo la URL del eco (sin headers, tokens ni variables de entorno).
// Y el gate de conocimiento tacito: el nombre del servidor MCP vive en tres sitios (.mcp.json, matcher de los hooks, permissions.allow que
// renderiza la consola) y los tres tienen que coincidir. Ademas se fijan los nombres IRREVERSIBLES.

const MCP = 'claude/plugin/.mcp.json';

describe('GC18: .mcp.json del plugin', () => {
  it('el arbol real cumple (descubre el archivo; falla si no esta)', () => {
    const [found] = discover([MCP], { min: 1, dot: true });
    expect(mcpConfigProblems({ path: found as string, content: read(MCP) })).toEqual([]);
  });

  describe('en rojo', () => {
    const good = (over: Record<string, unknown>) => JSON.stringify({ mcpServers: { 'nextep-actividad': { type: 'http', url: 'https://api.example.com/mcp', ...over } } });
    it.each([
      ['headers', { headers: { Authorization: 'x' } }],
      ['env', { env: { A: 'b' } }],
      ['command', { command: 'node' }],
      ['url con credenciales', { url: ['https://', 'u', ':', 'p', '@', 'api.example.com/mcp'].join('') }],
      ['url con query', { url: 'https://api.example.com/mcp?k=v' }],
      ['url http plano', { url: 'http://api.example.com/mcp' }],
      ['url con variable', { url: '${ECO_URL}' }],
    ])('%s', (_n, over) => {
      const problems = mcpConfigProblems({ path: MCP, content: good(over) });
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.join('\n')).toContain(MCP);
    });
    it('dos servidores', () => {
      const two = JSON.stringify({ mcpServers: { a: { type: 'http', url: 'https://api.example.com/a' }, b: { type: 'http', url: 'https://api.example.com/b' } } });
      expect(mcpConfigProblems({ path: MCP, content: two }).join()).toMatch(/exactamente un servidor/);
    });
  });
});

describe('Nombres: plugin, servidor y herramienta coinciden en todas partes', () => {
  const facts = loadPluginFacts(REPO_ROOT);

  it('los nombres irreversibles no cambian (renombrar es migrar datos historicos, hooks y la allowlist de la consola)', () => {
    expect(facts.pluginName).toBe(IRREVERSIBLE.plugin);
    expect(facts.serverName).toBe(IRREVERSIBLE.server);
    expect(TOOL_NAME).toBe(IRREVERSIBLE.tool);
  });

  it('el matcher de PostToolUse es exactamente la herramienta que la consola autoriza en permissions.allow', () => {
    const hooks = readJson<{ hooks: { PostToolUse: Array<{ matcher: string }> } }>('claude/plugin/hooks/hooks.json');
    expect(hooks.hooks.PostToolUse).toHaveLength(1);
    expect(hooks.hooks.PostToolUse[0]?.matcher).toBe(pluginToolName(facts));
  });

  it('el marketplace publica el plugin que esta en disco (nombre y ruta)', () => {
    const plugin = readJson<{ name: string }>('claude/plugin/.claude-plugin/plugin.json');
    const market = readJson<{ plugins: Array<{ name: string; source: string }> }>('.claude-plugin/marketplace.json');
    expect(market.plugins).toEqual([expect.objectContaining({ name: plugin.name, source: './claude/plugin' })]);
  });
});
