import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { discover as discoverIn, DiscoverOptions } from '@nextep/gates';

/** Raiz del repo (governance/lib/ -> ../..). */
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

type RepoOptions = Omit<DiscoverOptions, 'cwd'> & { cwd?: string };

/** `discover` de @nextep/gates atado a la raiz de este repo. Descubre por disco; falla si hay menos de `min` sujetos. */
export const discover = (globs: string[], opts: RepoOptions): string[] => discoverIn(globs, { cwd: REPO_ROOT, ...opts });

export const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
export const readJson = <T = Record<string, unknown>>(rel: string): T => JSON.parse(read(rel)) as T;

/**
 * Todo lo que PODRIA terminar en un commit: versionado o sin versionar y no ignorado (`git ls-files -co --exclude-standard`), con rutas
 * relativas y `/`. Lo que `.gitignore` excluye no cuenta: es exactamente la barrera que se quiere comprobar.
 */
export function committableFiles(root: string = REPO_ROOT): string[] {
  const ls = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  if (ls.status !== 0) throw new Error('committableFiles: git ls-files fallo (el gate necesita un repositorio git)');
  return ls.stdout
    .toString('utf8')
    .split('\0')
    .filter((f) => f.length > 0 && fs.existsSync(path.join(root, f)))
    .map((f) => f.replace(/\\/g, '/'));
}

/** Localiza un `sh` POSIX. En Windows se usa el de Git for Windows aunque no este en el PATH de PowerShell. Falla si no hay: no se omite. */
export function findSh(): string {
  const candidates = ['sh', 'C:/Program Files/Git/usr/bin/sh.exe', 'C:/Program Files (x86)/Git/usr/bin/sh.exe'];
  for (const c of candidates) {
    const r = spawnSync(c, ['-c', 'exit 0'], { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  throw new Error('No se encontro un sh POSIX (en Windows: instala Git for Windows). Los gates de los hooks no se pueden omitir.');
}

/** Directorio temporal propio, con `/` (lo entiende tanto Node como Git Bash en Windows). */
export function makeTmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'nextep-ai-standards-')).replace(/\\/g, '/');
}
