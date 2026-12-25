// The Playwright half of test/browser/egress.test.ts. It records all that the browser sends, from any page, frame or
// worker, outside the page, where a script cannot avoid it. Requests to the shortener's address are answered by the
// shortener's own code (backends/tinier/, with its landing page and headers), and requests to other addresses are
// blocked, so nothing leaves this machine.
import { readFileSync } from 'node:fs';
import type { BrowserContext, Request as Asked } from 'playwright';
import { handle } from '../backends/tinier/tinier.ts';
import { SITE } from '../backends/tinier/brake.ts';
import { MemStore } from './memstore.ts';

export interface Sent {
  method: string;
  url: string;
  headers: string;
  body: string;
}
interface Ctx {
  context: BrowserContext;
}

const TINIER = 'https://tinier.tinylittleoffice.com';
let server = '';
let asked: Asked[] = [];
let sockets: Sent[] = [];
const note = (r: Asked) => void asked.push(r);

export const egressCommands = {
  /**
   * Starts recording for a whole file. Adding and removing routes between tests could miss a request that is under way.
   * `here` is the test server's origin, whose requests are recorded and let through.
   */
  async egressStart({ context }: Ctx, here: string) {
    server = here;
    const page = readFileSync(new URL('../backends/tinier/page.html', import.meta.url), 'utf8');
    const store = new MemStore();
    await context.route(
      (url) => url.origin !== here && url.protocol.startsWith('http'),
      async (route, r) => {
        if (new URL(r.url()).origin !== TINIER) return route.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '' });
        const req = new Request(r.url(), { method: r.method(), headers: { ...(await r.allHeaders()), 'cf-connecting-ip': '1.2.3.4' }, body: r.postData() ?? undefined });
        const res = await handle(req, store, 'a-key', page, Date.now(), `${SITE},${here}`);
        return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
      },
    );
    await context.routeWebSocket(
      (url) => url.host !== new URL(here).host,
      (ws) => {
        sockets.push({ method: 'WEBSOCKET', url: ws.url(), headers: '', body: '' });
        ws.onMessage((m) => void sockets.push({ method: 'WEBSOCKET', url: ws.url(), headers: '', body: String(m) }));
      },
    );
    context.on('request', note);
  },
  /** Clears the record. */
  egressClear() {
    [asked, sockets] = [[], []];
  },
  /** All that was sent since the record was cleared. */
  async egressSent(): Promise<Sent[]> {
    const requests = asked.map(async (r) => ({ method: r.method(), url: r.url(), headers: JSON.stringify(await r.allHeaders().catch(() => r.headers())), body: r.postDataBuffer()?.toString() ?? '' }));
    return [...sockets, ...(await Promise.all(requests))];
  },
  /** Stops recording and unblocks the network. */
  async egressStop({ context }: Ctx) {
    context.off('request', note);
    await context.unrouteAll({ behavior: 'wait' });
  },
  /**
   * Opens an address in its own tab, and returns where it ended (outside the shortener) and what the sites in that tab
   * stored.
   */
  async egressVisit({ context }: Ctx, address: string): Promise<{ at: string; kept: string }> {
    const tab = await context.newPage();
    try {
      // A link to a document on the test server would open the tests' page, so the address is recorded and not the
      // page.
      await tab.route(
        (url) => url.origin === server,
        (route) => route.fulfill({ contentType: 'text/html', body: '' }),
      );
      await tab.goto(address);
      await tab.waitForURL((url) => url.origin !== TINIER);
      return { at: tab.url(), kept: JSON.stringify(await context.storageState()) };
    } finally {
      await tab.close();
    }
  },
};
