# For coding agents

## Commands

Every button, menu item and key is a command in one registry (`src/kit/core/commands.ts`,
[docs/editing.md](docs/editing.md#10-the-commands)). The tests check it with
[command-graph](vendor/command-graph/README.md), a copy in `vendor/` that the site does not include. `COPIED.md` there
names the commit and says how to update it.

| Used | Where | For |
|---|---|---|
| `clashes` | `test/commands-graph.ts` | One key that reaches two commands |
| `smells` | `test/commands.test.ts` | A label that reads "undefined", "null" or "NaN" |
| `sweep` | `test/browser/commands-states.test.ts` | Runs each app's commands from many states. The text stays in its standard form, and one undo takes each command back |
| `explore`, `fuzz` | `test/browser/commands-states.test.ts` | Order rules: Trip Planner and Presentation Builder present only after their `present` command |

Its engine, command map, previews, goals and roles are not used: the registry, the bars and the drawer do that work.

Two things to know about `sweep`. Its `only` option leaves commands out of the report but still runs them, so leave them
out of the part. It lists a command that throws only as unreached, so the test collects what was thrown.

A new command needs:

- `label`, and a `hint` if the label is not enough: message ids in `src/i18n/en.ftl`, translated in every language
  ([docs/translation.md](docs/translation.md)).
- `where` it is drawn, and `keys` with the place (`at`) if it has keys.
- `when` it is available, or `disabled` if it stays visible but dimmed. Put the rule here, not in the button or a test.
- `press: true` if only its keys can run it, such as an arrow.
- `words` if people look for it by another name.
- `doc`, `input`, `output`, `reads` and `who` if a program can run it. `toolkit` in `src/mcp.ts` offers and runs only
  the commands whose `who` names the caller. `run()` does not check it, so a real permission belongs in the host or the server.
- A browser test that runs it. If `commands-states.test.ts` cannot reach it, give that test a text or a tap that does, or
  list it there with the reason.

An order rule ("B only after A") goes in `commands-states.test.ts`, in both `explore` and `fuzz`: `explore` takes one way
to each state, and `fuzz` takes random ones.

After changing a command, run `npm run commands`, `npm run skill`, `npm run i18n:check` and `npm test`.
