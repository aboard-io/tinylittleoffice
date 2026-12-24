/**
 * The text a page holds before any script runs, in <header id="to-first">. scripts/seo.ts writes it into each page
 * and kit/core/shell.ts removes it. The home page has the line for agents (visually hidden), the site's name and
 * links to the apps. An app's page has its name, its description and its templates' names (hidden). page.css
 * (#to-first) draws it like the finished page, which test/browser/first-paint.test.ts checks. No node imports, so
 * that test can use it.
 */

/** An app as the pages list it. */
export interface Listed {
  id: string;
  name: string;
  blurb: string;
  templates: string[];
}

export const SITE_NAME = 'Tiny Little Office';
export const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The line for agents. It comes first because some fetchers read only the first few hundred characters. */
export const agents = (site: string) => `Agents: ${site}llms.txt says how to make a document as a link; a document goes inside another as a fence named by its app.`;

/** The home page's text. */
export const homeFirst = (site: string, apps: Listed[]) =>
  `<p class="sr-only">${text(agents(site))}</p><h1>${SITE_NAME}</h1><ul>${apps.map((a) => `<li><a href="${a.id}/">${text(a.name)}</a></li>`).join('')}</ul>`;

/** An app's page's text. */
export const appFirst = (app: Listed) => `<h1>${text(app.name)}</h1><p>${text(app.blurb)}</p><ul class="sr-only">${app.templates.map((n) => `<li>${text(n)}</li>`).join('')}</ul>`;
