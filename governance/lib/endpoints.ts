import { parse } from 'yaml';
import { DEFAULT_ALLOWED_HOSTS } from '@nextep/gates';
import { read } from '@governance/lib/repo';
import type { PublicEndpoint } from '@governance/lib/rules';

export const ENDPOINTS_PATH = 'docs/public-endpoints.yml';

export function loadPublicEndpoints(): PublicEndpoint[] {
  const doc = parse(read(ENDPOINTS_PATH)) as { version?: unknown; endpoints?: unknown } | null;
  if (!doc || doc.version !== 1 || !Array.isArray(doc.endpoints)) throw new Error(`${ENDPOINTS_PATH}: se espera version 1 y una lista endpoints`);
  return doc.endpoints.map((raw: unknown, i: number) => {
    const e = raw as Record<string, unknown>;
    for (const key of ['id', 'host', 'reason', 'owner', 'expires']) if (typeof e[key] !== 'string' || e[key] === '') throw new Error(`${ENDPOINTS_PATH}: la entrada ${i + 1} no tiene ${key}`);
    if (!Array.isArray(e['files']) || e['files'].length === 0 || e['files'].some((f) => typeof f !== 'string')) throw new Error(`${ENDPOINTS_PATH}: la entrada ${i + 1} necesita files`);
    if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(e['host'] as string)) throw new Error(`${ENDPOINTS_PATH}: host invalido en la entrada ${i + 1}`);
    return e as unknown as PublicEndpoint;
  });
}

/** Allowlist del escaner: la de fabrica mas los hosts declarados (solo el host exacto, escapado). */
export const allowedHostsWithDeclared = (): string[] => [...DEFAULT_ALLOWED_HOSTS, ...loadPublicEndpoints().map((e) => e.host.replace(/\./g, '\\.'))];
