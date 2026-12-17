import { committableFiles, read } from '@governance/lib/repo';
import { loadPublicEndpoints, ENDPOINTS_PATH } from '@governance/lib/endpoints';
import { publicEndpointProblems } from '@governance/lib/rules';

// Excepciones de host del escaner publico: declaradas dos veces, con caducidad, y confinadas a los archivos que las nombran.

const today = () => new Date().toISOString().slice(0, 10);

describe('hosts publicos declarados', () => {
  it('el ledger real es consistente con el arbol', () => {
    const entries = loadPublicEndpoints();
    expect(entries.length).toBeGreaterThan(0);
    const files = committableFiles()
      .filter((f) => f !== ENDPOINTS_PATH && f !== 'pnpm-lock.yaml' && !/\.(png|jpe?g|gif|ico|tgz|zip)$/i.test(f))
      .map((path) => ({ path, content: read(path) }));
    expect(files.length).toBeGreaterThan(20);
    expect(publicEndpointProblems(entries, files, today())).toEqual([]);
  });

  describe('en rojo', () => {
    const entry = { id: 'EP-X', host: 'eco.example.org', files: ['a.json'], reason: 'x'.repeat(30), owner: 'o', expires: '2999-01-01' };
    const withHost = [{ path: 'a.json', content: '{"url":"https://eco.example.org/x"}' }];
    it('el caso sano pasa', () => expect(publicEndpointProblems([entry], withHost, '2026-12-17')).toEqual([]));
    it('el host aparece en un archivo no declarado', () => {
      const problems = publicEndpointProblems([entry], [...withHost, { path: 'docs/otro.md', content: 'ver ECO.example.org' }], '2026-12-17');
      expect(problems.join()).toContain('docs/otro.md');
    });
    it('entrada obsoleta (archivo sin el host o inexistente)', () => {
      expect(publicEndpointProblems([entry], [{ path: 'a.json', content: '{}' }], '2026-12-17').join()).toContain('obsoleta');
      expect(publicEndpointProblems([{ ...entry, files: ['no.json'] }], withHost, '2026-12-17').join()).toContain('no.json');
    });
    it('vencida o con motivo corto', () => {
      expect(publicEndpointProblems([{ ...entry, expires: '2026-01-01' }], withHost, '2026-12-17').join()).toContain('vencida');
      expect(publicEndpointProblems([{ ...entry, reason: 'corto' }], withHost, '2026-12-17').join()).toContain('motivo');
    });
  });
});
