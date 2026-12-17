// CLI del renderer. Uso (PowerShell, desde la raiz del repo):
//   $env:NEXTEP_OTLP_TOKEN = '<token de ingesta>'
//   pnpm render --endpoint https://<host>/ai-usage/otlp --ref v0.1.0 --out "$env:TEMP\managed.json"
// El token SOLO entra por entorno (un argumento queda en el historial de la shell). La salida SOLO se escribe fuera del arbol del repo
// (lleva el token) y con permisos de la cuenta; no hay modo stdout.
import * as fs from 'fs';
import * as path from 'path';
import { loadLedger } from './ledger';
import { loadPluginFacts, renderManagedSettings } from './render';

/** Sube desde este archivo hasta la raiz del repo (la que tiene el marketplace). Sirve igual desde el codigo fuente (tests) y desde dist/. */
function findRepoRoot(): string {
  let dir = __dirname;
  for (;;) {
    if (fs.existsSync(path.join(dir, '.claude-plugin', 'marketplace.json'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error('no se encontro la raiz del repositorio (.claude-plugin/marketplace.json)');
    dir = up;
  }
}
const REPO_ROOT = findRepoRoot();

/** Verdadero si `target` (ya resuelto) esta dentro de `root`. Compara con el sistema de archivos real (symlinks y mayusculas de Windows). */
export function isInside(root: string, target: string): boolean {
  const real = (p: string): string => {
    const missing: string[] = [];
    let cur = path.resolve(p);
    while (!fs.existsSync(cur)) {
      missing.unshift(path.basename(cur));
      const up = path.dirname(cur);
      if (up === cur) break;
      cur = up;
    }
    return path.join(fs.realpathSync.native(cur), ...missing);
  };
  const rel = path.relative(real(root).toLowerCase(), real(target).toLowerCase());
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function main(argv: string[], env: NodeJS.ProcessEnv, repoRoot: string = REPO_ROOT): number {
  const fail = (msg: string): number => {
    process.stderr.write(`render-managed-settings: ${msg}\n`);
    return 1;
  };
  const endpoint = arg(argv, '--endpoint') ?? env['NEXTEP_OTLP_ENDPOINT'];
  const ref = arg(argv, '--ref');
  const out = arg(argv, '--out');
  if (argv.includes('--token')) return fail('el token no se pasa por argumento: usa la variable NEXTEP_OTLP_TOKEN');
  if (!endpoint || !ref || !out) return fail('faltan --endpoint (o NEXTEP_OTLP_ENDPOINT), --ref y --out');
  if (isInside(repoRoot, path.resolve(out))) return fail('--out cae dentro del repositorio: la salida lleva el token y no se versiona; usa una ruta fuera (p. ej. la carpeta temporal)');
  try {
    const settings = renderManagedSettings({
      facts: loadPluginFacts(repoRoot),
      endpoint,
      token: env['NEXTEP_OTLP_TOKEN'] ?? '',
      ref,
      repo: arg(argv, '--repo'),
      provisional: loadLedger(repoRoot).map((e) => e.id),
    });
    fs.writeFileSync(path.resolve(out), `${JSON.stringify(settings, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch (e) {
    return fail((e as Error).message);
  }
  process.stdout.write(`render-managed-settings: escrito ${path.resolve(out)} (lleva el token: pegalo en la consola y borralo)\n`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2), process.env));
