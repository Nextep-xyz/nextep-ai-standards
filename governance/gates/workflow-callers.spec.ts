import { discover, read } from '@governance/lib/repo';
import { workflowCallerProblems } from '@governance/lib/rules';

// CI/CD: este repo no define su pipeline, solo lo llama por tag exacto (estandar de la plataforma). Sin pull_request_target, sin secrets: inherit
// y sin pasos propios. Descubre por disco: un workflow nuevo queda sujeto con solo aparecer.

describe('callers de CI', () => {
  it('todo workflow del repo cumple', () => {
    const workflows = discover(['.github/workflows/*.yml'], { min: 1, dot: true });
    expect(workflows.flatMap((path) => workflowCallerProblems({ path, content: read(path) }))).toEqual([]);
  });

  describe('en rojo', () => {
    const ok = 'permissions:\n  contents: read\njobs:\n  checks:\n    uses: Nextep-xyz/nextep-platform-workflows/.github/workflows/lego-node-ci.yml@v2.4.0\n';
    const wf = (content: string) => workflowCallerProblems({ path: '.github/workflows/x.yml', content });
    it('el caso sano pasa', () => expect(wf(ok)).toEqual([]));
    it.each([
      ['rama', ok.replace('@v2.4.0', '@main')],
      ['alias mayor', ok.replace('@v2.4.0', '@v2')],
      ['SHA', ok.replace('@v2.4.0', `@${'a'.repeat(40)}`)],
      ['pull_request_target', `on:\n  pull_request_target:\n${ok}`],
      ['secrets: inherit', `${ok}    secrets: inherit\n`],
      ['paso propio', `${ok}    steps:\n      - run: echo hola\n`],
      ['otro repo de workflows', ok.replace('Nextep-xyz/nextep-platform-workflows', 'otra-org/otro-repo')],
    ])('%s', (_n, content) => {
      const problems = wf(content);
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.join('\n')).toContain('.github/workflows/x.yml');
    });
  });
});
