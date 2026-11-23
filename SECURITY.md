# Security boundary

The vault is enabled in your normal OpenCode profile. Its data lives in the per-user directory:
- Windows: `%LOCALAPPDATA%\opencode-secrets`
- macOS: `~/Library/Application Support/opencode-secrets`
- Linux: `$XDG_DATA_HOME/opencode-secrets`, or `~/.local/share/opencode-secrets` if that is unset

An absolute `OPENCODE_SECRETS_DIR` overrides that location. Test runs opt in to a disposable profile with
`OPENCODE_SECRETS_ISOLATED_PROFILE`. A test profile that fails validation leaves the plugin inert; it never
falls back to your real vault. Read the limits below before storing a real token.

## Protected channels

Credentials and the vault passphrase must not enter model context, agent tool
arguments or results (including metadata or errors), chat/database rows or
database sidecars, logs, persistent renderer storage, RPC events, process
argv, plaintext vault bytes, or temporary files. The only intentional
plaintext paths are the owner's management interface and its authenticated
RPC, working memory, explicit owner reveal/copy, and the fixed adapter's
authorized HTTPS request. Owners must not paste values into searchable or
agent-visible metadata.

## Controls and limits

- Only the vault owner enters values; model-facing tools must never load or
  return plaintext for display. A trusted recipe adapter uses a credential
  only at its fixed authorized destination and returns a limited outcome
  rather than forwarding provider output.
- Never deliver a credential through the OpenCode shell tool, the Session
  Shell API, process arguments, environment variables, or secret-bearing
  files. In an isolated OpenCode 2.3.2 test, an after-tool hook sanitized the
  model payload and tool transcript, but the shell spool retained the raw
  synthetic output. The Session Shell API also kept raw output in a separate
  `shell` message. Redaction is defense in depth, not a security boundary.
- Base project authorization on the live host session's canonical directory,
  never on a directory supplied by a model or tool argument. Refuse uncertain
  or missing locations and recheck the scope after approval.
- The shell may inherit the local server password; host approval replies
  alone do not prove owner intent. Use a single-use, expiring approval tied
  to the panel's in-memory vault capability. This does not protect against
  malicious code that can read or alter the Desktop or server process.
  The disposable S0 host test observed an unauthenticated HTTP 401 and the
  presence of the server password in the shell environment; it did not
  retrieve or use its value.
- The fixed adapter sends the token only as the HTTPS Authorization header to
  `api.github.com`; it rejects redirects and discards response data. The
  destination can see the token. Review the repository, workflow, ref and
  token scope before authorizing a recipe. Cancellation does not undo a dispatch
  an endpoint already accepted.
- Redaction tests cover literal, base64, base64url, URL-encoded and hex forms.
  They do not prove arbitrary transforms are safe.
- While the vault is unlocked, a global `tool.execute.after` hook rewrites known
  values in every tool's result and error to `[REDACTED:VARIABLE]` before the
  model and transcript see them. It decrypts the stored values for each call
  and wipes the buffers once its patterns are built. It is inactive while the
  vault is locked, and it cannot cover shell spools or other host-side copies
  made before the hook runs. Recipes must not depend on it.
- Lock releases and wipes owned key/value buffers, not all JavaScript strings
  or native runtime copies. The vault is not a sandbox against the same OS
  account, an administrator, debugger, compromised host or compromised
  endpoint. Encrypted backups provide no rollback protection or guarantee of
  secure deletion.
- The owner can explicitly reveal or copy after passphrase re-entry. Reveal
  is cleared on timeout, navigation or lock. Copy writes to the system
  clipboard; other applications and clipboard history can retain it. The
  two-second “Copied!” label is feedback, not a clipboard expiration timer.

See [Architecture](docs/ARCHITECTURE.md) for the host check matrix.
