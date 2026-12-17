import * as fs from 'fs';
import * as path from 'path';
import { committableFiles, REPO_ROOT, read } from '@governance/lib/repo';

// Estructura del repo hecha cumplir (no solo escrita):
//  - Una carpeta por herramienta se crea cuando EXISTE la herramienta, no "por si acaso": relleno vacio es conocimiento tacito que nadie hace cumplir.
//  - El plugin es autocontenido: Claude Code copia SOLO su directorio a la cache de la laptop; lo que apunte fuera no llega.

/** Carpetas de primer nivel permitidas. Una nueva se agrega aqui, con su motivo, en el mismo commit que la crea. */
const TOP_LEVEL_DIRS: Record<string, string> = {
  '.claude-plugin': 'marketplace.json: Claude Code lo busca en la raiz, no en otro lado',
  '.github': 'callers de CI',
  claude: 'todo lo especifico de Claude Code (hoy: plugin/)',
  docs: 'ledger de lo provisional',
  governance: 'gates que bloquean el build',
  tools: 'render-managed-settings',
};
/** Subcarpetas permitidas de claude/. Otra herramienta (codex/, gemini/...) tendra su carpeta hermana de claude/, nunca dentro. */
const CLAUDE_DIRS = ['plugin'];

describe('layout del repositorio', () => {
  const files = committableFiles();

  it('descubre sujetos', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('solo hay carpetas de primer nivel declaradas (y todas tienen contenido)', () => {
    const dirs = new Set(files.filter((f) => f.includes('/')).map((f) => f.split('/')[0] as string));
    const undeclared = [...dirs].filter((d) => !(d in TOP_LEVEL_DIRS));
    expect(undeclared).toEqual([]);
    const stale = Object.keys(TOP_LEVEL_DIRS).filter((d) => !dirs.has(d));
    expect(stale).toEqual([]);
  });

  it('claude/ contiene solo las carpetas declaradas', () => {
    const sub = new Set(files.filter((f) => f.startsWith('claude/')).map((f) => f.split('/')[1] as string));
    expect([...sub].sort()).toEqual(CLAUDE_DIRS);
  });

  it('el plugin es autocontenido: ningun archivo apunta fuera de su carpeta', () => {
    const pluginFiles = files.filter((f) => f.startsWith('claude/plugin/'));
    expect(pluginFiles.length).toBeGreaterThan(5);
    const offenders = pluginFiles.filter((f) => /(^|[\\/"' =])\.\.[\\/]/.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('los scripts de shell son LF (un CRLF rompe `sh` en macOS y Linux)', () => {
    const sh = files.filter((f) => f.endsWith('.sh'));
    expect(sh.length).toBeGreaterThan(0);
    expect(sh.filter((f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').includes('\r'))).toEqual([]);
  });
});
