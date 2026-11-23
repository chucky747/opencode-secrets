---
{"updated":"2026-11-22","claims":[{"evidence":["src/crypto.ts","src/vault.ts"],"id":"passphrase-vault","type":"decision"}],"id":"passphrase-vault","kind":"decision","version":1,"sources":["src/crypto.ts","src/vault.ts"],"tags":["secrets","vault"],"owner":"opencode-memory","scope":"repo","verified":"2026-11-23","title":"Use a local passphrase vault"}
---

# Use a local passphrase vault

Use an encrypted local vault with a required passphrase, not the OS keychain or an optional password. The user unlocks it explicitly; there is no passphrase recovery.
