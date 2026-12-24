/**
 * The inline scripts of pages that apps make (a shop's cart, a game). Each is a fixed text registered at module
 * level, so that the build can list its hash in the site's Content-Security-Policy (public/_headers, written by
 * vite.config.ts). No other inline script can run, except the theme script in index.html, and that holds inside a
 * framed page too. A page's data goes in pageData(), never in the script. No DOM, because the build imports this.
 */
const SCRIPTS = new Set<string>();

export function pageScript(code: string): string {
  SCRIPTS.add(code);
  return `<script>${code}</script>`;
}
export const pageScripts = (): string[] => [...SCRIPTS];
