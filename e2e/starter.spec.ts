// The page of the starter (packages/doc/starter): two people and an assistant in one document, and no words lost.
// test/package.test.ts covers its server.
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { runStarter, type Starter } from '../test/starter-app.ts';

let app: Starter;
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  test.setTimeout(90_000);
  for (const part of ['build:cli', 'build:lib']) execFileSync('npm', ['run', '-s', part], { stdio: 'ignore' });
  app = await runStarter();
});
test.afterAll(() => app?.close());

test('what a person types and what an assistant adds at the same time are both kept, on every open page', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the editors on a phone have tests of their own');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const words = (p: Page) => p.locator('to-text .tx').first();
  const tool = async (name: string, input: unknown) => {
    const r = await fetch(`${app.url}mcp`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) });
    return (await r.json()).result;
  };

  await page.goto(app.url);
  await page.getByLabel('New').selectOption('write');
  await page.getByRole('button', { name: 'Make' }).click();
  await words(page).click();
  await page.keyboard.type('Launch plan');
  await expect(page.getByRole('status')).toHaveText('Saved');
  const id = page.url().split('/').pop()!;
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(words(other)).toContainText('Launch plan');

  const { version } = (await tool('doc_read', { id })).structuredContent;
  const [edit] = await Promise.all([tool('doc_edit', { id, version, ops: [{ op: 'put', at: 1, text: 'Closed on Monday.\n' }] }), page.keyboard.type(' for the bake sale', { delay: 5 })]);
  expect(edit.isError, JSON.stringify(edit)).toBeFalsy();
  const both = 'Launch plan for the bake sale\n\nClosed on Monday.\n';
  await expect.poll(() => app.documents.get(id).text).toBe(both);
  for (const p of [page, other]) await expect(words(p)).toHaveText(/Launch plan for the bake sale\s*Closed on Monday\./);

  // The list names the document by its first words.
  await page.getByRole('link', { name: 'Documents' }).click();
  await expect(page.getByRole('link', { name: 'Launch plan for the bake sale' })).toBeVisible();
  expect(errors).toEqual([]);
});
