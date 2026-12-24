/**
 * The site's Worker on Cloudflare. dist/ is served as static assets, and this answers the preview cards' paths
 * (backends/cards/site.ts). The cards are in the shortener's D1 database and cached in caches.default.
 */
import { brakeKey } from '../../tinier/brake.ts';
import { D1Store } from '../../tinier/d1.ts';
import { handleSite } from '../../cards/site.ts';

declare global {
  interface Env {
    /** The secret for the cards' daily counts: `wrangler secret put BRAKE_KEY` in production, .dev.vars locally. Keep it out of the repo. */
    BRAKE_KEY: string;
  }
}

export default {
  fetch(req, env) {
    return handleSite(req, {
      assets: env.ASSETS,
      store: new D1Store(env.DB),
      // The suffix keeps cards' counts apart from links' even when both Workers have the same secret.
      key: `${brakeKey(env.BRAKE_KEY, 'backends/cloudflare/site/wrangler.jsonc', 'backends/cloudflare/site/.dev.vars', 'npm run site:dev')}\ncards`,
      edge: caches.default,
      now: Date.now(),
    });
  },
} satisfies ExportedHandler<Env>;
