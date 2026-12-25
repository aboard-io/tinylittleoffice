import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PACKAGE = resolve(import.meta.dirname, '../packages/doc');

export interface Starter {
  url: string;
  documents: { get(id: string): { text: string; version: number } };
  close(): Promise<void>;
}

/**
 * The starter (packages/doc/starter) running as someone who copied it would run it, in a folder of its own with the package
 * in its node_modules. Build the package first (npm run build:cli and build:lib).
 */
export async function runStarter(): Promise<Starter> {
  const dir = mkdtempSync(join(tmpdir(), 'tlo-starter-'));
  cpSync(join(PACKAGE, 'starter'), dir, { recursive: true });
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(PACKAGE, join(dir, 'node_modules/tinylittleoffice'));
  const { start } = await import(/* @vite-ignore */ join(dir, 'server.js'));
  const app = (await start({ port: 0, file: join(dir, 'documents.sqlite') })) as Starter;
  return {
    ...app,
    async close() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
