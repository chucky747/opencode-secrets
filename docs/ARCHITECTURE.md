# Secrets architecture (work in progress)

The server wiring is available only in an explicitly opted-in disposable
OpenCode 2.3.2 profile. It requires `OPENCODE_SECRETS_ISOLATED_PROFILE`,
matching `OPENCODE_TEST_HOME`, a contained canonical config and project,
and the profile's own `opencode.db`. It writes only to the profile's
`isolated-vault` directory. The shared profile cannot register vault RPC
or recipe tools. The Desktop pane has lifecycle, creation/list/detail,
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

| Fact | State (2026-11-22) | Evidence or next check |
| --- | --- | --- |
| F1 Approval effects and saved rule scope | Observed; fallback required | An isolated live hook produced allow, deny and a pending Ask with recipe and destination metadata. `always` wrote a saved row with `projectID`, `action` and `resource`, so it is not session-only. A second session still prompted when the hook forced Ask. Desktop rendering is unverified. |
| F2 Storage of rewritten built-in tool results | Tool transcript verified; shell fallback required | In an isolated 2.3.2 server using a loopback stub model, replaced `read` and `shell` results and a synthetic tool error; model payload and `session_message` contained only sanitized results. The normal shell tool still wrote raw data to a separate shell output file; the explicit Session Shell API also persisted raw data in its separate shell rows. See `SECURITY.md`. |
| F3 Tool result persistence and trusted project identity | Pass for disposable direct tool | `ctx.session.get({sessionID: call.sessionID}).location.directory` returned canonical project A despite project B in tool input. Exact sanitized custom output persisted and reached the stub model; zero raw copies in the stopped profile scan. |
| F4 Host scrypt runtime | Pass in disposable server | OpenCode 2.3.2 / Bun 1.4.4 derived 32 bytes with default scrypt `N=2^17` in 185 ms in the last recorded run (also 182–623 ms in preceding runs). |
| F5 Desktop no-window and cancellation | Non-spawning adapter verified in disposable server; Desktop not tested | Production adapter source has no child-process APIs and opted-in full recipe run emitted no shell artifacts. No OS process-trace or Desktop console-window claim. |
| F6 Management-channel separation | Host permission replies are not a suitable owner boundary | On the disposable host, unauthenticated RPC was HTTP 401. The actual session shell also reached the protected API and received 401 without authentication, but had `OPENCODE_SERVER_PASSWORD` set. No password value was output or used by the shell. Use panel-based approvals guarded by the in-memory vault unlock capability instead. This does not protect against code that can inspect or modify the same-user Desktop or server process. |
| F7 Management RPC persistence | Isolated probes passed; final Desktop path unverified | The disposable management probe found 0 hits in 15 files after authenticated create/add/list/reveal/lock. A later opted-in production-contract run covered create/add/approval/lock and found 0 hits in 17 files plus captured output. Neither is the final Desktop sweep. |

The temporary host profiles were removed. The plan's F1/F6 fallback applies;
the plugin is inert outside the isolated opt-in. See the repository evidence.

In the isolated follow-up the actual approval RPC schemas and capability
handlers rejected missing, wrong, post-lock and replayed decisions, and one
valid decision succeeded. After stopping the server the expanded sweep
found zero hits in 16 files and captured output. OpenCode 2.3.2 rejected
JSON Schema regex patterns on RPC contracts; the capability alphabet is
validated in the handler, not by a schema pattern.
