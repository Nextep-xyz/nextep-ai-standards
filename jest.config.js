// Suite que BLOQUEA el build (`pnpm test`; la corre el CI). Descubre los specs por disco:
//  - governance/gates : gates de invariantes del repo (publico, plugin, hooks, managed settings, ledger, layout)
//  - tools/**/test    : tests de las herramientas
module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/governance/gates/**/*.spec.ts', '<rootDir>/tools/**/test/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  // ts-jest (JS puro): el binario nativo de @swc/core lo bloquea Windows App Control en algunas maquinas de desarrollo.
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json', diagnostics: true }] },
  moduleNameMapper: {
    '^@governance/(.*)$': '<rootDir>/governance/$1',
    '^@tools/(.*)$': '<rootDir>/tools/$1',
  },
};
