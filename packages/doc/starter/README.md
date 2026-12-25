# Documents, with an assistant

Documents in SQLite that several people and an assistant can edit at once. It needs Node 24.

```sh
npm install
npm start          # http://localhost:3000
```

The assistant's address is `http://localhost:3000/mcp` (Model Context Protocol, over HTTP). Open a document, connect a model
to that address and ask it to change something: the change appears as you watch.

| file | what it does |
| --- | --- |
| `documents.js` | the documents and every change to them, in SQLite; what an assistant may see |
| `server.js` | the page, the API and `/mcp` |
| `page.html` | the list, the editor, and shared editing |

It has no sign-in and listens to this machine only. Before others use it, write `personOf` in `server.js` and check in
`storeFor` what that person may read and change. `PORT`, `DB` (the SQLite file) and `URL` (the address a browser uses, behind
a proxy) are settings in the environment.

The guide: https://github.com/aboard-io/tinylittleoffice/blob/main/docs/library.md
