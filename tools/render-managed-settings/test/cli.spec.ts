import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { REPO_ROOT } from '@governance/lib/repo';
import { isInside, main } from '@tools/render-managed-settings/cli';
import { loadLedger } from '@tools/render-managed-settings/ledger';

// El CLI: el token solo entra por entorno, la salida nunca cae dentro del repo, y el ledger provisional lo detiene.

const token = 't'.repeat(32);
const out: string[] = [];
const err: string[] = [];
let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-cli-'));
  out.length = 0;
  err.length = 0;
  jest.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true));
  jest.spyOn(process.stderr, 'write').mockImplementation((s) => (err.push(String(s)), true));
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Un repo minimo con el plugin real y un ledger vacio: el caso del dia en que ya no queda nada provisional. */
function cleanRepo(): string {
  const root = path.join(tmp, 'repo');
  for (const f of ['.claude-plugin/marketplace.json', 'claude/plugin/.claude-plugin/plugin.json', 'claude/plugin/.mcp.json']) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, f), path.join(root, f));
  }
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'provisional.yml'), 'version: 1\nentries: []\n');
  return root;
}
const args = (outFile: string) => ['--endpoint', 'https://api.example.com/ai-usage/otlp', '--ref', 'v0.1.0', '--out', outFile];

describe('CLI de render-managed-settings', () => {
  it('con una entrada provisional en el ledger se niega y no escribe nada', () => {
    const root = cleanRepo();
    fs.writeFileSync(path.join(root, 'docs', 'provisional.yml'), "version: 1\nentries:\n  - { id: PV-99, file: a, pattern: b, what: c, replace: d }\n");
    const file = path.join(tmp, 'managed.json');
    expect(main(args(file), { NEXTEP_OTLP_TOKEN: token }, root)).toBe(1);
    expect(err.join('')).toMatch(/provisionales \(PV-99\)/);
    expect(fs.existsSync(file)).toBe(false);
    expect(err.join('') + out.join('')).not.toContain(token);
  });

  it('el ledger real del repo esta vacio: el renderer no esta bloqueado (si vuelve a tener entradas, este test avisa)', () => {
    expect(loadLedger(REPO_ROOT)).toEqual([]);
  });

  it('con el ledger vacio escribe fuera del repo, sin imprimir el token', () => {
    const root = cleanRepo();
    const file = path.join(tmp, 'managed.json');
    expect(main(args(file), { NEXTEP_OTLP_TOKEN: token }, root)).toBe(0);
    const written = fs.readFileSync(file, 'utf8');
    expect(JSON.parse(written).env.OTEL_EXPORTER_OTLP_HEADERS).toBe(`Authorization=Bearer ${token}`);
    expect(out.join('') + err.join('')).not.toContain(token);
  });

  it('se niega a escribir dentro del repositorio (la salida lleva el token)', () => {
    const root = cleanRepo();
    expect(main(args(path.join(root, 'managed-settings.json')), { NEXTEP_OTLP_TOKEN: token }, root)).toBe(1);
    expect(err.join('')).toMatch(/dentro del repositorio/);
    expect(fs.existsSync(path.join(root, 'managed-settings.json'))).toBe(false);
  });

  it('rechaza el token por argumento y exige --endpoint, --ref y --out', () => {
    const root = cleanRepo();
    expect(main([...args(path.join(tmp, 'a.json')), '--token', token], {}, root)).toBe(1);
    expect(err.join('')).toMatch(/NEXTEP_OTLP_TOKEN/);
    expect(err.join('')).not.toContain(token);
    expect(main(['--ref', 'v0.1.0'], { NEXTEP_OTLP_TOKEN: token }, root)).toBe(1);
  });

  it('sin token en el entorno falla sin escribir', () => {
    const root = cleanRepo();
    const file = path.join(tmp, 'sin-token.json');
    expect(main(args(file), {}, root)).toBe(1);
    expect(fs.existsSync(file)).toBe(false);
  });
});

describe('isInside', () => {
  it('detecta rutas dentro, incluso inexistentes, y distingue hermanos de prefijo comun', () => {
    const root = path.join(tmp, 'repo');
    fs.mkdirSync(root, { recursive: true });
    fs.mkdirSync(path.join(tmp, 'repo-otro'), { recursive: true });
    expect(isInside(root, path.join(root, 'a', 'b.json'))).toBe(true);
    expect(isInside(root, path.join(tmp, 'repo-otro', 'x.json'))).toBe(false);
    expect(isInside(root, path.join(root, '..', 'fuera.json'))).toBe(false);
  });
});
