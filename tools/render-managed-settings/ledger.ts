// Lector del ledger de lo provisional (docs/provisional.yml). Lo usan el CLI (se niega a renderizar con entradas) y el gate `provisional-ledger`.
import * as fs from 'fs';
import * as path from 'path';
import { parse } from 'yaml';

export interface LedgerEntry {
  id: string;
  file: string;
  pattern: string;
  what: string;
  replace: string;
}

export const LEDGER_PATH = path.join('docs', 'provisional.yml');

export function loadLedger(repoRoot: string): LedgerEntry[] {
  const doc = parse(fs.readFileSync(path.join(repoRoot, LEDGER_PATH), 'utf8')) as { version?: unknown; entries?: unknown } | null;
  if (!doc || doc.version !== 1 || !Array.isArray(doc.entries)) throw new Error(`${LEDGER_PATH}: se espera version 1 y una lista entries`);
  const seen = new Set<string>();
  return doc.entries.map((raw: unknown, i: number) => {
    const e = raw as Record<string, unknown>;
    for (const key of ['id', 'file', 'pattern', 'what', 'replace']) {
      if (typeof e[key] !== 'string' || e[key] === '') throw new Error(`${LEDGER_PATH}: la entrada ${i + 1} no tiene ${key}`);
    }
    const id = e['id'] as string;
    if (seen.has(id)) throw new Error(`${LEDGER_PATH}: id repetido ${id}`);
    seen.add(id);
    return { id, file: e['file'] as string, pattern: e['pattern'] as string, what: e['what'] as string, replace: e['replace'] as string };
  });
}
