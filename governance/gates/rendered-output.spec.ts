import { committableFiles, read } from '@governance/lib/repo';
import { renderedOutputProblems } from '@governance/lib/rules';

// La salida de tools/render-managed-settings lleva el token de ingesta y NUNCA se versiona (el repo es publico). Este gate mira todo lo que
// PODRIA terminar en un commit (versionado o sin versionar y no ignorado) y falla si aparece un JSON renderizado, un nombre de salida del
// renderer o un patron de token. Lo que `.gitignore` excluye no cuenta: es la barrera que se comprueba.

const isText = (f: string) => !/\.(png|jpe?g|gif|ico|tgz|zip)$/i.test(f) && f !== 'pnpm-lock.yaml';

describe('la salida renderizada nunca se versiona', () => {
  it('el arbol real esta limpio', () => {
    const files = committableFiles().filter(isText);
    expect(files.length).toBeGreaterThan(20);
    expect(renderedOutputProblems(files.map((path) => ({ path, content: read(path) })))).toEqual([]);
  });

  describe('en rojo', () => {
    const token = 't'.repeat(32); // construido en tiempo de ejecucion: el escaner publico tambien lee estos tests
    const rendered = JSON.stringify({ env: { OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${token}` }, enabledPlugins: {} });

    it('un JSON renderizado con su token, nombrado como lo nombraria el CLI', () => {
      const problems = renderedOutputProblems([{ path: 'managed-settings.json', content: rendered }]);
      expect(problems.join('\n')).toContain('managed-settings.json');
      expect(problems.length).toBeGreaterThanOrEqual(2);
    });
    it('el mismo contenido con otro nombre se detecta por su forma y por el token', () => {
      const problems = renderedOutputProblems([{ path: 'docs/ejemplo.json', content: rendered }]);
      expect(problems.join('\n')).toContain('docs/ejemplo.json');
    });
    it('un token Bearer pegado en un documento', () => {
      expect(renderedOutputProblems([{ path: 'RUNBOOK.md', content: `curl -H "Authorization: Bearer ${token}"` }]).join()).toContain('RUNBOOK.md');
    });
    it('no salta con texto inocente', () => {
      expect(renderedOutputProblems([{ path: 'RUNBOOK.md', content: 'Authorization=Bearer <token>' }])).toEqual([]);
    });
  });
});
