---
{"updated":"2026-11-23","claims":[{"evidence":["src/isolation.ts","SECURITY.md"],"id":"enabled-normal-profile","type":"decision"}],"id":"enabled-normal-profile","kind":"decision","version":1,"sources":["src/isolation.ts","SECURITY.md"],"tags":["secrets","vault","activation"],"owner":"opencode-memory","scope":"repo","verified":"2026-11-23","title":"Enable the vault in the normal profile"}
---

# Enable the vault in the normal profile

On 2026-11-23, after the plan closed, the owner chose to enable Secrets in their normal OpenCode
profile instead of keeping it test-only.

- `resolveProfile` uses the per-user `vaultDirectory()` when `OPENCODE_SECRETS_ISOLATED_PROFILE` is
  unset. An absolute `OPENCODE_SECRETS_DIR` overrides the location.
- When the test opt-in is set, it must validate completely. Otherwise the plugin stays inert and never
  falls back to the real vault.
