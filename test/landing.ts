// The shortener in one process, and its landing page (backends/tinier/page.html) without a browser: the page as the
// service serves it at a short link, its own script run as it is, its fetches answered by the service too. The one
// decryption outside src/kit/share/box.ts is in that script, so what the kit seals is opened here by it.
// test/browser/egress.test.ts opens the same page in a real browser.
import { readFileSync } from 'node:fs';
import { SITE } from '../backends/tinier/brake.ts';
import { handle } from '../backends/tinier/tinier.ts';
import { shorten } from '../src/kit/share/short.ts';
import { MemStore } from './memstore.ts';

const PAGE = readFileSync(new URL('../backends/tinier/page.html', import.meta.url), 'utf8');

/** A shortener for `sites`, its rows in Maps: a request answered, and a link made short by the kit (each from an address of its own, so the daily brake is not met). */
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

/** A short link opened: where its page went, and what it said when it went nowhere. */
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
