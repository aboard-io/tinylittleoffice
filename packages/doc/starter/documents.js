/**
 * The documents: rows in one SQLite file. Each holds its text, and every change ever made to it as the operations that
 * made it. The version is how many operations there have been, so a page or an assistant that knows an older version can
 * be brought up to date, and its own changes carried over what it missed.
 */
import { DatabaseSync } from 'node:sqlite';
import { applyAll, keptDoc, parse, plainText, rebase, textOf, write } from 'tinylittleoffice/doc';

/** Opens the store in a SQLite file, and makes its tables the first time. */
export function open(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, app TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS changes (n INTEGER PRIMARY KEY AUTOINCREMENT, doc TEXT NOT NULL, base INTEGER NOT NULL, version INTEGER NOT NULL, batch TEXT NOT NULL, ops TEXT NOT NULL, UNIQUE (doc, batch));
    CREATE INDEX IF NOT EXISTS changes_of ON changes (doc, version);
  `);
  const one = db.prepare('SELECT id, app, title, text, version FROM documents WHERE id = ?');
  const all = db.prepare(`SELECT id, app, title FROM documents WHERE title LIKE ?1 ESCAPE '\\' OR text LIKE ?1 ESCAPE '\\' ORDER BY rowid DESC LIMIT 200`);
  const last = db.prepare('SELECT coalesce(max(n), 0) AS n FROM changes WHERE doc = ?');
  const since = db.prepare('SELECT n, base, version, batch, ops FROM changes WHERE doc = ? AND n > ? ORDER BY n');
  const missed = db.prepare('SELECT base, ops FROM changes WHERE doc = ? AND version > ? ORDER BY n');
  const taken = db.prepare('SELECT 1 FROM changes WHERE doc = ? AND batch = ?');
  const insert = db.prepare('INSERT INTO documents (id, app, title, text, version) VALUES (?, ?, ?, ?, 0)');
  const update = db.prepare('UPDATE documents SET title = ?, text = ?, version = ? WHERE id = ?');
  const log = db.prepare('INSERT INTO changes (doc, base, version, batch, ops) VALUES (?, ?, ?, ?, ?)');
  /** Who is told of each document's changes: open pages. */
  const listeners = new Map();

  const documents = {
    /** A document, with `last`, the number of the last change in it. */
    get(id) {
      const doc = one.get(id);
      return doc && { ...doc, last: last.get(id).n };
    },
    list: (query = '') => all.all(`%${query.replace(/[\\%_]/g, '\\$&')}%`),
    add(app, text) {
      const id = crypto.randomUUID();
      const kept = write(parse(text));
      insert.run(id, app, titleOf(kept), kept);
      return documents.get(id);
    },

    /** The changes after the one numbered `n`, in order. */
    since: (id, n) => since.all(id, n).map((c) => ({ ...c, ops: JSON.parse(c.ops) })),

    /** The operations after a version, as one list. */
    after: (id, version) => missed.all(id, version).flatMap((c) => JSON.parse(c.ops).slice(Math.max(0, version - c.base))),

    /**
     * Takes operations written against version `base`, carries them over what came after it, keeps them and tells the open
     * pages. A batch sent twice is taken once. Throws, and changes nothing, if they no longer fit.
     */
    change(id, base, batch, ops) {
      if (taken.get(id, batch)) return;
      const doc = one.get(id);
      if (!doc || !Number.isInteger(base) || base < 0 || base > doc.version) throw new Error('No such document or version');
      // A lock names cells by their place, which moves under other people's changes.
      if (ops.some((op) => op.op === 'head' && op.key === 'lock')) throw new Error('A shared document has no lock');
      const landed = rebase(ops, documents.after(id, base));
      const text = write(applyAll(parse(doc.text), landed));
      keptDoc(parse(text));
      const version = doc.version + landed.length;
      let n;
      db.exec('BEGIN');
      try {
        update.run(titleOf(text), text, version, id);
        // Kept even when others' changes left nothing of it: the page that sent it waits to hear of it.
        n = Number(log.run(id, doc.version, version, batch, JSON.stringify(landed)).lastInsertRowid);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      const change = { n, base: doc.version, version, batch, ops: landed };
      for (const tell of listeners.get(id) ?? []) tell(change);
    },

    /** Calls `tell` with each change to a document from now on, until the function it returns is called. */
    follow(id, tell) {
      const set = listeners.get(id) ?? new Set();
      listeners.set(id, set.add(tell));
      return () => (set.delete(tell), set.size || listeners.delete(id));
    },
    close: () => db.close(),
  };
  return documents;
}

/** What a list calls a document: its title, or its first words. */
function titleOf(text) {
  const doc = parse(text);
  const first = textOf(doc).find((n) => n.runs && plainText(n.runs).trim());
  return (doc.head.title || (first ? plainText(first.runs).trim() : '') || 'Untitled').slice(0, 80);
}

/**
 * The documents as an assistant may see them. `person` is who it works for: check here what they may read and change.
 */
export const storeFor = (documents, person) => {
  void person;
  return {
    get(id) {
      const doc = documents.get(id);
      return doc && { app: doc.app, text: doc.text, version: String(doc.version) };
    },
    set(id, text, version, ops) {
      // Refused if someone has typed in the meantime. The edit is then carried over what they did, with `since`.
      if (String(documents.get(id)?.version) !== version) return undefined;
      documents.change(id, Number(version), crypto.randomUUID(), ops);
      return String(documents.get(id).version);
    },
    add(app, text) {
      const { id, version } = documents.add(app, text);
      return { id, version: String(version) };
    },
    since: (id, version) => documents.after(id, Number(version)),
    list: (query) => documents.list(query),
  };
};
