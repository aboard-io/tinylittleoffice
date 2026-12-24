/**
 * Which build this is: /version.json, written by the build (scripts/version.ts) and read when About opens. It holds
 * the commit, its tag, its date and the policy's script hashes, so a running site can be checked against its source
 * (scripts/verify-deploy.ts). The date is the commit's, because two builds of one commit must be the same bytes.
 */
import { origin } from './network.ts';

export interface Version {
  /** The full commit id. */
  commit: string;
  /** The tag at that commit ("v1.0.0"), or "". */
  tag: string;
  /** The commit's date, ISO 8601. */
  built: string;
  csp: { scripts: string[] };
}

/** The repository the source is published in. */
export const REPO = 'aboard-io/tinylittleoffice';

/** The repository's page. */
export const repoUrl = () => `${origin('source')}/${REPO}`;

/** The page of a commit or a tag. */
export const commitUrl = (commit: string) => `${repoUrl()}/commit/${commit}`;

/** Whether a value has the shape of /version.json. */
export function isVersion(v: unknown): v is Version {
  const o = v as Version;
  return (
    !!o &&
    typeof o === 'object' &&
    typeof o.commit === 'string' &&
    typeof o.tag === 'string' &&
    typeof o.built === 'string' &&
    !!o.csp &&
    Array.isArray(o.csp.scripts) &&
    o.csp.scripts.every((s) => typeof s === 'string')
  );
}

let asked: Promise<Version | null> | null = null;

/** The site's /version.json, read once. Null when it is missing (the dev server) or unreadable; the next call then tries again. */
export function running(root: string): Promise<Version | null> {
  asked ??= fetch(new URL('version.json', root), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((v: unknown) => (isVersion(v) && v.commit ? v : null))
    .catch(() => null)
    .then((v) => ((asked = v ? asked : null), v));
  return asked;
}
