---
{"updated":"2026-11-22","claims":[{"evidence":["src/recipes.ts","src/server.ts","SECURITY.md"],"id":"trusted-build-recipes","type":"decision","supersedes":["shell-delivery-proposal","dedicated-tool-original"]}],"id":"trusted-build-recipes","kind":"decision","version":1,"sources":["src/recipes.ts","src/server.ts","SECURITY.md"],"tags":["secrets","vault"],"owner":"opencode-memory","scope":"repo","verified":"2026-11-23","title":"Use fixed trusted build recipes, never credential-bearing shells"}
---

# Use fixed trusted build recipes, never credential-bearing shells

Agents request only a recipe ID. The owner binds the credential, destination and ref. The fixed GitHub Actions dispatch adapter puts the value only in the authorized HTTPS header, rejects redirects, and returns a bounded result. No secrets in agent commands, process environment, argv or files.
