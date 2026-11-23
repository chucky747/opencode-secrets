# Secrets architecture (work in progress)

`resolveProfile` (`src/isolation.ts`) chooses the vault location:
- **Normal profile:** server wiring is enabled and writes to the per-user
  `vaultDirectory()`. An absolute `OPENCODE_SECRETS_DIR` overrides it (owner
  decision 2026-11-23).
- **Disposable test profile:** set `OPENCODE_SECRETS_ISOLATED_PROFILE`. It must
  validate fully: matching `OPENCODE_TEST_HOME`, a contained canonical config and
  project, and the profile's own `opencode.db`. It then writes only to the
  profile's `isolated-vault` directory. If validation fails, the plugin registers
  no vault RPC or tools and never falls back to the user vault.

The Desktop pane has lifecycle, creation/list/detail,
recipe editing, approvals, Activity and Settings; it shows an unavailable
state when vault RPC is absent. The renderer persists only the selected tab.
Confirmation and reveal state are local to the detail view, and leaving
the view or hiding the pane invalidates pending disclosures. The rotating
capability is kept in memory. Final Desktop acceptance is still open.
See [PORTING.md](PORTING.md) for upstream sources.

## Storage foundation

The vault is local and passphrase-based. The file format uses asynchronous
scrypt, AES-256-GCM key envelopes, fresh nonces, and separate authenticated
domains for the vault key, document, item key and item value. Public listing
methods return metadata only. The internal lease must not cross an agent/tool
or RPC boundary; the owner releases it and lock also wipes outstanding
buffers. JavaScript cannot guarantee erasure of all runtime copies.

Writes serialize inside one `Vault` instance and use a private temporary
file, file sync and rename. The previous generation is ciphertext. Passphrase
change removes the prior backup rather than leaving a live copy accessible
with the old passphrase. An encrypted backup is not protection against local
rollback or deletion. A single writer and the actual Windows profile ACL
must be verified before enabling real use.

The owner selected trusted build recipes instead of shell execution. A process
that receives a credential can see it, and filtering its output cannot
control what it records, communicates, or transforms. The initial fixed
adapter uses a header to dispatch an owner-configured GitHub Actions workflow
and returns a fixed status, with no redirects, workflow inputs, body or
response headers returned. The real server integration was exercised
through Code Mode in an opted-in disposable profile, with a mock
transport; the shared profile and real GitHub were not involved.

## Verified host facts

| Fact | Result | Date | Evidence | Fallback adopted |
| --- | --- | --- | --- | --- |
| F1 Approval effects and saved rule scope | fail (host approvals usable for display, not as an owner boundary) | 2026-11-22 | An isolated live hook produced allow, deny and a pending Ask with recipe and destination metadata. `always` wrote a saved row with `projectID`, `action` and `resource`, so it is not session-only. A second session still prompted when the hook forced Ask. Desktop rendering is unverified. | Single-use, expiring vault-panel approvals bound to session, project, recipe revision, destination and version. See plan amendment `~/.opencode/plan/secrets-sidebar-plugin.md`, "Owner amendment - 2026-11-22: trusted build recipes"; verified live in [S16](../../../docs/planning/operations/ws-secrets-20261122/s16/live-acceptance.md) S16-1. |
| F2 Storage of rewritten built-in tool results | fail for shell delivery; pass for tool transcripts | 2026-11-22 | In an isolated 2.3.2 server using a loopback stub model, replaced `read` and `shell` results and a synthetic tool error; model payload and `session_message` contained only sanitized results. The normal shell tool still wrote raw data to a separate shell output file; the explicit Session Shell API also persisted raw data in its separate shell rows. See `SECURITY.md`. | No credential delivery through shell inputs, environment, argv or files. Fixed recipe adapter only (plan amendment `~/.opencode/plan/secrets-sidebar-plugin.md`, "Owner amendment - 2026-11-22: trusted build recipes"). Global after-tool scrubber verified live in [S16](../../../docs/planning/operations/ws-secrets-20261122/s16/live-acceptance.md) S16-2. |
| F3 Tool result persistence and trusted project identity | pass | 2026-11-22 | `ctx.session.get({sessionID: call.sessionID}).location.directory` returned canonical project A despite project B in tool input. Exact sanitized custom output persisted and reached the stub model; zero raw copies in the stopped profile scan. | — |
| F4 Host scrypt runtime | pass | 2026-11-22; 2026-11-23 | OpenCode 2.3.2 / Bun 1.4.4 derived 32 bytes with default scrypt `N=2^17` in 185 ms in the last recorded run (also 182–623 ms in preceding runs). On Desktop 2.4.0 the default-KDF vault creation and every unlock completed in each [S16](../../../docs/planning/operations/ws-secrets-20261122/s16/live-acceptance.md) and [lifecycle](../../../docs/planning/operations/ws-secrets-20261122/s11-s12-final/lifecycle.md) run. | — |
| F5 Desktop no-window and cancellation | pass | 2026-11-23 | Production adapter source has no child-process APIs, and `rg` finds no spawn or exec call in `src`. On Desktop 2.4.0 (final build), an in-process probe wrapped all 7 `node:child_process` entry points plus `Bun.spawn`/`Bun.spawnSync`. Across every recipe dispatch in light and dark S16 runs it recorded **0 calls from plugin code** (about 900 host git and shell spawns per run, none attributed to Secrets). No console window is possible without a spawn. Cancellation and timeout return fixed outcomes (recipes tests). [S16 process probe](../../../docs/planning/operations/ws-secrets-20261122/s16/live-acceptance.md). | — |
| F6 Management-channel separation | fail (host permission replies are not an owner boundary) | 2026-11-22 | On the disposable host, unauthenticated RPC was HTTP 401. The actual session shell also reached the protected API and received 401 without authentication, but had `OPENCODE_SERVER_PASSWORD` set. No password value was output or used by the shell. Use panel-based approvals guarded by the in-memory vault unlock capability instead. This does not protect against code that can inspect or modify the same-user Desktop or server process. | Panel-based approvals guarded by the in-memory vault unlock capability (plan amendment `~/.opencode/plan/secrets-sidebar-plugin.md`, "Owner amendment - 2026-11-22: trusted build recipes"). |
| F7 Management RPC persistence | pass | 2026-11-23 | Final-build Desktop 2.4.0 runs in light and dark, with the app and service stopped first, swept the database (-wal/-shm), logs, app data, vault and TEMP in UTF-8 and UTF-16LE: **0 hits** in every run. The runs covered management create, add, edit, replace, reveal, delete, change passphrase, reset, lock and unlock. [S16](../../../docs/planning/operations/ws-secrets-20261122/s16/live-acceptance.md), [lifecycle](../../../docs/planning/operations/ws-secrets-20261122/s11-s12-final/lifecycle.md). Earlier isolated probes (0 hits in 15 and 17 files) remain history. | — |

The temporary host profiles were removed. The plan's F1/F6 fallback applies;
the plugin is inert outside the isolated opt-in. See the repository evidence.

In the isolated follow-up the actual approval RPC schemas and capability
handlers rejected missing, wrong, post-lock and replayed decisions, and one
valid decision succeeded. After stopping the server the expanded sweep
found zero hits in 16 files and captured output. OpenCode 2.3.2 rejected
JSON Schema regex patterns on RPC contracts; the capability alphabet is
validated in the handler, not by a schema pattern.
