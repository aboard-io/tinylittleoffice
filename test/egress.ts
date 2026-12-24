// The Playwright side of test/browser/egress.test.ts: everything the browser sends, as the browser sends it, from any
// page, frame or worker, recorded outside the page where nothing in it can be missed or turned off. The shortener's
// address is answered by the shortener itself (backends/tinier/, its landing page with its own headers), and every
// other address but the test server's by nothing, so no request leaves this machine.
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
  /** Start recording, for a whole file: ways laid and taken up between its tests would drop a request on its way. `here`: the test server's origin, which is let through (and recorded). */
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
  /** The record begun again. */
  egressClear() {
    [asked, sockets] = [[], []];
  },
  /** Everything sent since the record was begun, still recording. */
  async egressSent(): Promise<Sent[]> {
    const requests = asked.map(async (r) => ({ method: r.method(), url: r.url(), headers: JSON.stringify(await r.allHeaders().catch(() => r.headers())), body: r.postDataBuffer()?.toString() ?? '' }));
    return [...sockets, ...(await Promise.all(requests))];
  },
  /** No longer recorded, and the web itself again. */
  async egressStop({ context }: Ctx) {
    context.off('request', note);
    await context.unrouteAll({ behavior: 'wait' });
  },
  /** An address opened in a tab of its own: where it ended, off the shortener, and what that tab's sites keep. */
  async egressVisit({ context }: Ctx, address: string): Promise<{ at: string; kept: string }> {
    const tab = await context.newPage();
    try {
      // A link to a document of the test server's leads to its tests: the address is what is asked, not the page.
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
