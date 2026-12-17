import { committableFiles, read, REPO_ROOT } from '@governance/lib/repo';
import { ledgerProblems } from '@governance/lib/rules';
import { loadLedger } from '@tools/render-managed-settings/ledger';

// GC19 (lado repo): lo provisional se declara DOS veces (en el archivo y en docs/provisional.yml). El gate falla con una entrada obsoleta, una
// marca sin entrada o un valor de ejemplo en el plugin sin entrada. Mientras haya entradas, el renderer no genera nada (ver su test).

describe('GC19: nada provisional sin declarar', () => {
  it('el ledger real es consistente con el arbol', () => {
    const files = committableFiles()
      .filter((f) => /\.(json|ts|sh|yml|md)$/.test(f) && !f.startsWith('governance/') && f !== 'docs/provisional.yml' && !f.includes('/test/'))
      .map((path) => ({ path, content: read(path) }));
    expect(files.length).toBeGreaterThan(10);
    expect(ledgerProblems(loadLedger(REPO_ROOT), files)).toEqual([]);
  });

  describe('en rojo', () => {
    const files = [{ path: 'tools/x.ts', content: '// provisional-ledger: PV-09\n' }, { path: 'claude/plugin/.mcp.json', content: '{"url":"https://api.example.com/mcp"}' }];

    it('una marca sin entrada', () => {
      expect(ledgerProblems([], [files[0] as { path: string; content: string }]).join()).toContain('tools/x.ts');
    });
    it('un valor de ejemplo en el plugin sin entrada', () => {
      expect(ledgerProblems([], [files[1] as { path: string; content: string }]).join()).toContain('claude/plugin/.mcp.json');
    });
    it('una entrada obsoleta (el patron ya no aparece o el archivo no existe)', () => {
      const stale = [{ id: 'PV-01', file: 'tools/x.ts', pattern: 'ya-no-esta' }, { id: 'PV-02', file: 'no/existe.ts', pattern: 'x' }];
      const problems = ledgerProblems(stale, files).join('\n');
      expect(problems).toContain('PV-01');
      expect(problems).toContain('PV-02');
    });
    it('el caso sano pasa', () => {
      expect(ledgerProblems([{ id: 'PV-09', file: 'tools/x.ts', pattern: 'PV-09' }, { id: 'PV-10', file: 'claude/plugin/.mcp.json', pattern: 'example' }], files)).toEqual([]);
    });
  });
});
