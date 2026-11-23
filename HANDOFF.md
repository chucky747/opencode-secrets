# Secrets handoff

Status: **open**. The binding acceptance plan is
`~/.opencode/plan/secrets-sidebar-plugin.md` in the monorepo. The monorepo's
`docs/planning/operations/ws-secrets-20261122.md` is the checkpoint log.

- The local vault, owner-managed GitHub Actions recipes, policy broker,
  approval queue and Desktop panel are implemented. Vault RPC and agent
  tools register only in disposable test profiles. Do not enable real
  credentials in the shared profile.
- The integrated toolchain passed on a fresh Windows UNC checkout, native
  Windows, and Linux-native WSL2 with an identical GUI bundle. See
  `docs/TESTING.md` for the UNC invocation. The full light/dark design and
  final-build portability gates remain open.
- Live clipboard, cooldown, agent toasts and Activity, two-window sync, and
  remaining entry-point checks need evidence. Never infer a live pass from a
  synthetic GUI fixture or from a unit test alone.
- Shared registration and the private component upstream are not delivered.
  Coordinate shared edits and keep unrelated staged/unstaged changes intact.
- Final committed-build parity and the stopped-profile S16 zero-hit canary
  sweep are open. Earlier zero-hit probes are not the S16 sweep.
