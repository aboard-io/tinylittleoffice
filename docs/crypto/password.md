# A password on a document

`src/kit/share/crypt.ts` seals and opens a document. It uses `src/kit/share/box.ts`, the one file of the site that calls
WebCrypto (`crypto.subtle`). There is no crypto library. `test/crypto-vectors.test.ts` checks the test vectors in
`test/vectors/password.json` against the kit and against WebCrypto called directly.

## The password is made by the app

A person cannot choose a password, because chosen passwords can be guessed.

- The Password dialog shows a password the app made, with Copy and Make another, and seals the document with it.
- The API's `link(app, text, { seal: true })` and `tinyoffice link --seal` return a password beside the link. They refuse
  one passed in ("The app makes the password; ask for one with seal.").
- A password is typed only to open a sealed link.

`generatePassword()` in `src/kit/share/passwords.ts` makes it: twenty-five characters from an alphabet of 56 (letters and
digits without the look-alikes `l`, `I`, `1`, `o`, `O` and `0`). Each is chosen by `crypto.getRandomValues` with rejection,
so every character is equally likely. They are written in five groups of five with dashes, and the dashes are part of the
password. That is 25 × log2(56), about **145 bits** of entropy.

Passwords made before 2026-12-03 have four groups (20 × log2(56), about 116 bits). They still open what they sealed,
because opening accepts any length. The fifth group is against a quantum computer. Grover's search takes about the square
root of the guesses, which halves the bits. Half of 116 is under the 64 that AES-128 keeps, the level of NIST's
post-quantum category 1. Half of 145 is about 72.

## The parameters

| | |
|---|---|
| Key derivation | HKDF with SHA-256 (RFC 5869), one pass |
| Input keying material | the password normalized to Unicode NFKC, then UTF-8 |
| Salt | 16 bytes from `crypto.getRandomValues`, made when the password is set |
| Info | the UTF-8 bytes of `tinylittleoffice sealed v1` |
| Derived key | 32 bytes, imported as a non-extractable AES-GCM key |
| Cipher | AES-256-GCM |
| IV | 12 bytes from `crypto.getRandomValues`, fresh for every seal |
| Tag | 16 bytes (WebCrypto's default), at the end of the ciphertext |
| Additional data | none |

NFKC makes a password typed with a full-width letter, or pasted from somewhere that changed a character's form, give the
same key. The second vector shows it.

## Why one HKDF pass is sound

A password hash (scrypt, Argon2) makes each guess expensive. It is needed when a person chose the password, because such a
password has little entropy and an attacker with the ciphertext can try the likely ones offline.

HKDF turns keying material that already has enough entropy, but may not be uniform or the right length, into a key. It has
an extract step (HMAC-SHA-256 keyed by the salt over the input) and an expand step (HMAC-SHA-256 keyed by that over the
info). Its security depends on the input being hard to guess, not on being slow.

Every password here is 145 random bits. Guessing one offline means searching 2^145 passwords. At 10^24 guesses a second,
half of them takes longer than the universe has existed. A slow hash would add nothing that matters, and would cost every
reader a second or more on a phone at every open.

The salt gives two documents sealed under one password different keys, so nothing computed for one link helps with
another. The info string names the format, so the key is of no use in any other.

## The sealed payload

The plaintext is one byte, the codec's flag (`r` raw UTF-8, `z` deflated, `y` deflated with the shared
dictionary; `src/kit/core/codec.ts`), followed by the document's bytes in that form. The flag is encrypted, so the tag
authenticates it too.

The bytes of a sealed payload, in order:

```
salt (16) | iv (12) | AES-256-GCM(key, iv, flag | bytes) with the 16-byte tag last
```

The link carries them as text, `#/b2/<app>/<payload>`, where the payload is:

```
"e" + check + base62(those bytes)
```

where `check` is CRC-16/CCITT-FALSE (polynomial 0x1021, from 0xFFFF) over the byte `e` and those bytes, written as
three base62 characters, and base62 is the alphabet `0-9A-Za-z`, big-endian, 32 bytes to 43 characters and a last
block of k bytes in the fewest characters c with 62^c ≥ 256^k (`wrap` in `src/kit/core/codec.ts`).

- **The check** is not for security, which is the work of AES-GCM's tag. It tells a wrong password from a link cut short in a
  chat or with a word joined to its end. The site then says the link is damaged, and does not ask for a password.
- **Version 1** links (`#/v1/<app>/<payload>`, made before 2026-11-28) carry the same bytes as `"E" + base64url(those
  bytes)`, without padding, and still open. Their base64url is RFC 4648's URL alphabet with `~` for 62 where the RFC has
  `-`, because a line can break at a hyphen. `-` is also read as 62.
- **Breaks.** The link has a `+` after every 300 characters of any payload, sealed or not (`withBreaks` in codec.ts, called
  by `routeHash`), because iMessage and Signal do not make a link of a run of more than 301 letters and digits. The
  breaks are not part of the payload. Reading removes them first, and a link without them reads the same.
- **The shortest** sealed payload is `e`, its check and 61 characters (16 + 12 + 1 + 16 = 45 bytes for an empty document),
  or in version 1 `E` and 60. Anything shorter, or whose check fails, is not a sealed payload.
- **There is no separate version byte.** `e` (or `E` in version 1) means sealed this way. The `2` in the route is the link
  format's version, outside the encryption. An unsealed payload starts with its flag letter, which is never `e` or `E`.

## What happens when

- **A password is set.** The app makes it, draws a new salt and derives the key. The document is sealed under a fresh IV.
  The dialog shows the password until it closes, and not again.
- **Each edit** seals the document with the same key and salt and a fresh IV, and puts the new payload in the address bar.
  Random 12-byte IVs are safe for about 2^32 seals under one key. A key belongs to one password and one salt, so a document
  would need billions of edits to reach that.
- **Opening.** The salt is read from the payload, the key is derived from the password typed, and AES-GCM decrypts. When the
  tag does not match, the password may be wrong or the link damaged, so the message names both: the password does not open
  this link, and if the person is sure of it, the link may have been cut short when it was copied, so they should ask for
  it again or for a short link.
- **The rest of the visit.** The key stays in memory as a non-extractable `CryptoKey`, so the document, and another link
  with the same salt, opens again without asking. The password is not kept, whether Save in browser is on or off. The key
  is not written anywhere.
- **The library.** With Save in browser on, a sealed document is kept as its payload, with no title and no first words.

## What someone with the link can do

They have the salt, the IV and the ciphertext, which is all that is needed to test guesses offline, with no limit. The tag
confirms a right guess. But the password is 145 random bits, so no guess is likelier than another.

The weak point is how the password is sent. The dialog says to send it another way than the link. Sent in the same message
as the link, it protects nothing.

A sealed link does not hide the document's length (the payload is the compressed document plus 45 bytes), the app it opens
in (in the route, outside the tag), or that it has a password.

## Checking it yourself

`test/vectors/password.json` gives, for two fixed passwords, salts and IVs: the NFKC bytes, the derived key,
the plaintext, the ciphertext with its tag, and the sealed text. With any HKDF and AES-GCM:

```
key    = HKDF-SHA-256(ikm = passwordNfkcHex, salt = saltHex, info = "tinylittleoffice sealed v1", 32)  == keyHex
out    = AES-256-GCM-encrypt(key, ivHex, plaintextHex, no AAD)                                        == ciphertextAndTagHex
sealed = "e" + check + base62(salt | iv | out)                                                        == sealed
         "E" + base64url(salt | iv | out), version 1's form                                          == sealedV1
```

The test writes the file from its own inputs (`TLO_WRITE_VECTORS=1 npx vitest run test/crypto-vectors.test.ts`) and fails
when the two disagree. The fixed salts and IVs exist only in the vectors. The test gives them to the kit in place of the
browser's random source, so the vectors are sealed as any document is. `sealAtIvForTests` in box.ts is the one function
that takes an IV. It is for AES-GCM's published vectors, and a test fails if any other file of the site or its services
names it.

- `test/box.test.ts` checks that a document opens to what was sealed, that nothing opens with another password, after a cut
  or with any one bit of the salt, the IV, the ciphertext or the tag changed, and that a thousand seals draw a thousand
  IVs.
- `test/browser/egress.test.ts` checks what the browser sends while a document is sealed, edited and opened
  ([threat-model.md](../threat-model.md), "Checking it yourself").
