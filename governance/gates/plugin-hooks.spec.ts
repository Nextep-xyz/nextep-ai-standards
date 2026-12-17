import { discover, read } from '@governance/lib/repo';
import { hookProblems, injectedTextProblems, NETWORK_RE, CONTENT_READ_RE } from '@governance/lib/rules';

// GC17: todo hook del plugin declara timeout <= 10 s, no hace red, no lee la respuesta del modelo ni el prompt, y el texto que inyecta es
// fijo. Se descubre por disco: un hook nuevo queda sujeto con solo aparecer en claude/plugin/hooks/.

const HOOKS_JSON = 'claude/plugin/hooks/hooks.json';
const load = (paths: string[]) => paths.map((path) => ({ path, content: read(path) }));

describe('GC17: hooks del plugin', () => {
  it('el arbol real cumple (descubre hooks.json y todos los scripts; falla si no hay)', () => {
    const [hooksJson] = discover([HOOKS_JSON], { min: 1 });
    const scripts = discover(['claude/plugin/hooks/*.sh'], { min: 4 }); // lib + session-start + post-tool-use + stop
    expect(hookProblems({ path: hooksJson as string, content: read(HOOKS_JSON) }, load(scripts))).toEqual([]);
  });

  describe('en rojo: cada regla nombra el archivo culpable', () => {
    const goodJson = read(HOOKS_JSON);
    const good = [{ path: 'claude/plugin/hooks/stop.sh', content: 'exit 0\n' }, { path: 'claude/plugin/hooks/session-start.sh', content: 'exit 0\n' }, { path: 'claude/plugin/hooks/post-tool-use.sh', content: 'exit 0\n' }];
    const bad = (content: string) => hookProblems({ path: HOOKS_JSON, content: goodJson }, [...good.slice(0, 2), { path: 'claude/plugin/hooks/post-tool-use.sh', content }]);

    it.each([
      ['curl', 'curl -s example.com'],
      ['url', 'echo ' + 'http' + '://example.com'],
      ['/dev/tcp', 'exec 3<>/dev/tcp/host/80'],
      ['last_assistant_message', 'x=last_assistant_message'],
      ['lectura del prompt', 'json_string prompt "$input"'],
      ['exit 2', 'exit 2'],
    ])('%s', (_name, content) => {
      const problems = bad(content);
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.join('\n')).toContain('claude/plugin/hooks/post-tool-use.sh');
    });

    it('un hook sin timeout, con timeout > 10 o de tipo distinto de command', () => {
      const without = goodJson.replace(/, "timeout": 5/, '');
      expect(hookProblems({ path: HOOKS_JSON, content: without }, good).join()).toMatch(/timeout/);
      const slow = goodJson.replace('"timeout": 5', '"timeout": 600');
      expect(hookProblems({ path: HOOKS_JSON, content: slow }, good).join()).toMatch(/timeout/);
      const http = goodJson.replace('"type": "command"', '"type": "http"');
      expect(hookProblems({ path: HOOKS_JSON, content: http }, good).join()).toMatch(/distinto de command/);
    });

    it('un evento no permitido o un script inexistente', () => {
      expect(hookProblems({ path: HOOKS_JSON, content: goodJson.replace('"Stop"', '"UserPromptSubmit"') }, good).join()).toMatch(/evento no permitido/);
      expect(hookProblems({ path: HOOKS_JSON, content: goodJson }, good.slice(0, 2)).join()).toMatch(/no existe/);
    });

    it('los detectores no son triviales (no casan con texto inocente)', () => {
      expect(NETWORK_RE.test('mkdir -p "$MARK_DIR"')).toBe(false);
      expect(CONTENT_READ_RE.test('json_string prompt_id "$input"')).toBe(false);
    });
  });

  it('el texto de SessionStart es fijo, corto y ASCII (se valida el real y uno roto)', () => {
    const script = read('claude/plugin/hooks/session-start.sh');
    const rule = /rule='([^']*)'/.exec(script)?.[1] ?? '';
    expect(injectedTextProblems(rule)).toEqual([]);
    expect(injectedTextProblems('x'.repeat(601)).join()).toMatch(/601 caracteres/);
    expect(injectedTextProblems('acción').join()).toMatch(/ASCII/);
    expect(injectedTextProblems('usa Bearer abc').join()).toMatch(/secreto/);
  });
});
