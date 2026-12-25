// The shortener and its landing page (backends/tinier/page.html) without a browser. The page is served by the service,
// its own script is run, and its requests are answered by the service. The page's script has the only decryption
// outside src/kit/share/box.ts, so this checks that it can open what the kit encrypts. test/browser/egress.test.ts
// opens the same page in a real browser.
import { readFileSync } from 'node:fs';
import { SITE } from '../backends/tinier/brake.ts';
import { handle } from '../backends/tinier/tinier.ts';
import { shorten } from '../src/kit/share/short.ts';
import { MemStore } from './memstore.ts';

const PAGE = readFileSync(new URL('../backends/tinier/page.html', import.meta.url), 'utf8');

/**
 * A shortener for `sites` with its rows in Maps: answers a request, and makes a short link with the kit. Each link
 * comes from a new address, so that the daily limit is not reached.
 */
export function shortener(sites = SITE) {
  const store = new MemStore();
  const service = (req: Request) => handle(req, store, 'a-key', PAGE, Date.now(), sites);
  let made = 0;
  const short = async (long: string): Promise<string> => {
    const real = globalThis.fetch;
    globalThis.fetch = (url, init) => service(new Request(url as string, { ...init, headers: { ...init?.headers, 'cf-connecting-ip': String(made++) } }));
    try {
      return (await shorten(long, 3600, 'https://tinier.test/')).short;
    } finally {
      globalThis.fetch = real;
    }
  };
  return { store, service, short };
}

/** Opens a short link, and returns where the page went, or what it said if it stayed. */
export async function land(short: string, service: (req: Request) => Promise<Response>): Promise<{ went: string; said: string }> {
  const at = new URL(short);
  const html = await (await service(new Request(at.origin + at.pathname))).text();
  const script = /<script>([\s\S]*)<\/script>/.exec(html)![1].trim().replace(/;$/, '');
  let went = '';
  const els: Record<string, { textContent: string; hidden: boolean; href: string }> = {};
  await new Function('document', 'location', 'fetch', `return ${script}`)(
    { getElementById: (id: string) => (els[id] ??= { textContent: '', hidden: true, href: '' }) },
    { pathname: at.pathname, hash: at.hash, replace: (to: string) => void (went = to) },
    (path: string) => service(new Request(new URL(path, at))),
  );
  return { went, said: els.err.hidden ? '' : els.err.textContent };
}
