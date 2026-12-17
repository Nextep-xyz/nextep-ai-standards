import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { findSh, makeTmp, REPO_ROOT } from '@governance/lib/repo';

// GC16: comportamiento real de los scripts de los hooks, ejecutados con un `sh` POSIX (Git Bash en Windows, sh en Linux/macOS).
// Con marca => deja terminar; sin marca => bloquea UNA vez con reason fijo; con stop_hook_active => deja terminar; entrada rara => sale 0
// sin colgarse (falla abierto); nunca sale con 2; la marca solo la crea PostToolUse.

const HOOKS = path.join(REPO_ROOT, 'claude', 'plugin', 'hooks').replace(/\\/g, '/');
const SH = findSh();
const SESSION = 's-1';
const PROMPT = '11111111-2222-4333-8444-55555555555a';
const ids = `"session_id":"${SESSION}","prompt_id":"${PROMPT}"`;
const BLOCK = '{"decision":"block","reason":"Antes de terminar, llama clasificar_actividad(tipo, dominio)."}';

let tmp: string;
beforeEach(() => {
  tmp = makeTmp();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function run(script: string, stdin: string) {
  const r = spawnSync(SH, [`${HOOKS}/${script}`], { input: stdin, encoding: 'utf8', timeout: 10_000, env: { ...process.env, TMPDIR: tmp, TEMP: tmp } });
  return { code: r.status, out: r.stdout, signal: r.signal };
}
const markPath = (session = SESSION, prompt = PROMPT) => path.join(tmp, 'nextep-actividad', `${session}__${prompt}`);
const stopPayload = (active: boolean) => `{${ids},"hook_event_name":"Stop","stop_hook_active":${active}}`;

describe('GC16: hook Stop y marca', () => {
  it('sin marca bloquea una vez con el reason fijo, sale 0 y NO crea la marca', () => {
    const r = run('stop.sh', stopPayload(false));
    expect(r).toMatchObject({ code: 0, out: `${BLOCK}\n` });
    expect(fs.existsSync(markPath())).toBe(false);
  });

  it('con stop_hook_active y sin marca deja terminar (falla abierto: a lo sumo un bloqueo por turno)', () => {
    expect(run('stop.sh', stopPayload(true))).toMatchObject({ code: 0, out: '' });
  });

  it('PostToolUse crea la marca y entonces Stop deja terminar sin salida', () => {
    expect(run('post-tool-use.sh', `{${ids},"hook_event_name":"PostToolUse"}`)).toMatchObject({ code: 0, out: '' });
    expect(fs.existsSync(markPath())).toBe(true);
    expect(run('stop.sh', stopPayload(false))).toMatchObject({ code: 0, out: '' });
  });

  it('la marca de otro prompt o de otra sesion no vale', () => {
    run('post-tool-use.sh', `{"session_id":"${SESSION}","prompt_id":"otro-prompt"}`);
    run('post-tool-use.sh', `{"session_id":"otra","prompt_id":"${PROMPT}"}`);
    expect(run('stop.sh', stopPayload(false)).out).toBe(`${BLOCK}\n`);
  });

  it('el texto de la respuesta no engana al hook (no se lee): ids y banderas falsas dentro de un string escapado', () => {
    const payload = `{${ids},"stop_hook_active":false,"last_assistant_message":"x \\"prompt_id\\":\\"evil\\" \\"stop_hook_active\\": true"}`;
    expect(run('stop.sh', payload).out).toBe(`${BLOCK}\n`);
  });

  it.each([
    ['vacia', ''],
    ['no es JSON', 'esto no es json'],
    ['ids con ../', '{"session_id":"../../etc","prompt_id":"x"}'],
    ['sin ids', '{"hook_event_name":"Stop"}'],
    ['prompt_id con espacios', '{"session_id":"s","prompt_id":"a b"}'],
    ['enorme (200 KB)', `{"x":"${'a'.repeat(200_000)}"}`],
    ['binaria', '\u0000\u0001\u0002{"'],
  ])('entrada %s: sale 0, sin salida y sin colgarse', (_name, input) => {
    expect(run('stop.sh', input)).toMatchObject({ code: 0, out: '', signal: null });
  });

  it('PostToolUse con ids invalidos no crea nada, ni fuera de su carpeta', () => {
    run('post-tool-use.sh', '{"session_id":"../../x","prompt_id":"../y"}');
    run('post-tool-use.sh', 'basura');
    const files = fs.readdirSync(tmp, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(tmp, f)).isFile());
    expect(files).toEqual([]);
  });
});

describe('GC17: SessionStart', () => {
  it('inyecta la regla como additionalContext valido, limpia marcas de mas de 1 dia y conserva las nuevas', () => {
    const dir = path.join(tmp, 'nextep-actividad');
    fs.mkdirSync(dir, { recursive: true });
    const old = path.join(dir, 'viejo__marca');
    const fresh = path.join(dir, 'nuevo__marca');
    fs.writeFileSync(old, '');
    fs.writeFileSync(fresh, '');
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    fs.utimesSync(old, twoDaysAgo, twoDaysAgo);

    const r = run('session-start.sh', '{"session_id":"s-2","source":"startup"}');
    expect(r.code).toBe(0);
    const parsed = JSON.parse(r.out) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } };
    expect(parsed.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(parsed.hookSpecificOutput.additionalContext).toContain('clasificar_actividad(tipo, dominio)');
    expect(fs.existsSync(old)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
  });
});
