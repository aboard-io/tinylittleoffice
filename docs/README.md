# The documents

Every current page in this folder. The repository's [README](../README.md) says what Tiny Little Office is. These pages
say how it works and how to run it.

## Design

- [kernel.md](kernel.md): how documents are read, changed and written; formulas; the site's shell; and which of the kit's six folders a new file goes in.
- [editing.md](editing.md): how editing works in every app, by keyboard, mouse and touch.
- [library.md](library.md): a guide to building on it: a starter app, the editors on your own page, tools that let a model work on your documents, and the kernel and commands on a server.
- [tlo.md](tlo.md): the document format.
- [exports.md](exports.md): the files each app can save, and the apps its documents open in (generated).
- [translation.md](translation.md): the twenty-one languages: how a string is written, translated and checked, and the fonts each language uses.

Each app's templates are described beside its code, as in [src/apps/write/templates.md](../src/apps/write/templates.md).

## Trust

- [threat-model.md](threat-model.md): what the defaults, passwords and short links protect against, what they do not, and how to check.
- [crypto/password.md](crypto/password.md): how a password seals a document, byte by byte, with test vectors.
- [crypto/short-links.md](crypto/short-links.md): how a short link is encrypted, what the service stores and for how long.
- [crypto/journal.md](crypto/journal.md): how a shared document's journal is encrypted and ordered, with test vectors.
- [network.md](network.md): every request the site can make, when, what it carries and what stops it (generated).
- [dependencies.md](dependencies.md): every package, its version and license, why it is used and its size (generated).

## Running it

- [self-host.md](self-host.md): how to run your own copy, on Cloudflare or on one machine, and how to deploy it from GitHub. The servers are in [backends/](../backends/README.md).
- [mirror.md](mirror.md): the mirror at https://aboard-io.github.io/tinylittleoffice/: what it lacks, and how its links map to tinylittleoffice.com's.

## History

- [history/README.md](history/README.md): plans, reviews and directives from when the project was built. Not maintained.
