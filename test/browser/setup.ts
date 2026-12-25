// Runs in each browser test file. When the file ends, the site's commands that it ran (`trace` in
// src/kit/core/commands.ts) are added to test/commands-covered.json, which the registry's lint reads (recordCommands in
// vitest.config.ts). Commands in other scopes, such as a page's `host` scope or the outside app in kit.test.ts, are
// left out.
import { afterAll } from 'vitest';
import { commands } from 'vitest/browser';
import { trace } from '../../src/kit/core/commands.ts';
import { size } from '../../src/kit/ui/zoom.ts';
import { theme } from '../../src/kit/ui/theme.ts';

const ran = new Set<string>();
trace.ran = (id) => void ran.add(id);
afterAll(async () => {
  if (!ran.size) return;
  const { apps } = await import('../../src/kit/core/apps.ts');
  const site = new Set(['kit', 'text', 'rows', ...apps().map((a) => a.id)]);
  const ids = [...ran].filter((id) => site.has(id.slice(0, id.indexOf('.'))));
  if (ids.length) await (commands as unknown as { recordCommands(ids: string[]): Promise<void> }).recordCommands(ids);
});

// The size and the theme are stored on the device in all modes (kit/core/store.ts), and all test files share this
// origin's localStorage. Each file must start at the normal size and the device's theme. The modules read their setting
// once, on import, so the stored keys are removed, the modules are made to read, and the keys are restored, in one
// synchronous turn that no other file on this thread sees.
const PREFS = ['tinyoffice.size', 'to-theme'];
const held = PREFS.map((k) => localStorage.getItem(k));
for (const k of PREFS) localStorage.removeItem(k);
size();
theme();
PREFS.forEach((k, i) => held[i] !== null && localStorage.setItem(k, held[i]!));
