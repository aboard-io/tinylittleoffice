/** The shortener (tinier.ts) on Cloudflare, with its rows and daily counts in D1. An hourly cron deletes expired links and cards and old counts. */
import PAGE from '../../tinier/page.html';
import { brakeKey, SITE } from '../../tinier/brake.ts';
import { D1Store } from '../../tinier/d1.ts';
import { handle } from '../../tinier/tinier.ts';

// SITE (brake.ts) is a var in wrangler.jsonc, declared by `wrangler types`. `npm run tinier:dev` sets it to a local
// copy.
declare global {
  interface Env {
    /**
     * The secret for the daily counts: `wrangler secret put BRAKE_KEY` in production,
     * backends/cloudflare/tinier/.dev.vars locally. Keep it out of the repo.
     */
    BRAKE_KEY: string;
  }
}

export default {
  fetch(req, env) {
    return handle(req, new D1Store(env.DB), brakeKey(env.BRAKE_KEY), PAGE, Date.now(), env.SITE || SITE);
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(new D1Store(env.DB).sweep(Date.now()));
  },
} satisfies ExportedHandler<Env>;
