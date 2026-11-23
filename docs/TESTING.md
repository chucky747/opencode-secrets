# Testing Secrets

Run from the plugin directory with the package's frozen dependencies:

```sh
npx --yes bun install --frozen-lockfile
npx --yes bun test
npx --yes bun run typecheck
npx --yes bun run build
node --check dist/gui-experimental.cjs
node tests/check-gui-bundle.mjs dist/gui-experimental.cjs
```

The unit tests cover crypto, storage, policies, redaction, the recipe adapter and
broker, approvals, management, isolation and pure view state. The bundle smoke
test checks GUI registration using mocked registries; it does not prove native
Desktop behavior. `OPENCODE_SECRETS_BUILD_OUTPUT` lets an isolated build use a
detached output file instead of rewriting `dist/`.

## Windows UNC checkouts

If Windows tools are running from a UNC checkout (including WSL's Windows
share), open a disposable PowerShell process at the plugin directory.
Use a native Windows drive for `TEMP`. Run:

```powershell
$env:npm_config_script_shell = (Get-Process -Id $PID).Path
npx --yes bun install --backend=copyfile --frozen-lockfile
npx --yes bun run typecheck
npx --yes bun run build
node --check dist/gui-experimental.cjs
node tests/check-gui-bundle.mjs dist/gui-experimental.cjs
```

The PowerShell setting is only for this process: npm's default Windows
shell drops UNC working directories. A locally installed Windows Bun can
run the same package scripts directly without that npm setting. The Node
wrapper runs the normal TypeScript and Vite configs from a unique temporary
native-drive copy, then writes the successful GUI bundle back to the
checkout and removes the copy. No drive mapping, WSL command, or global
configuration change is needed. Native Windows and POSIX builds run directly
in the checkout. The launcher uses the locked TypeScript compiler's platform
resolver; rerun these checks when updating TypeScript.

## Disposable Desktop acceptance

- Use a test-only home/profile and a project outside the shared checkout. All
  runtime files, including the service descriptor, config, database and vault,
  must stay inside the disposable profile. Bind a dedicated loopback port and
  verify the shared listener is unchanged. Do not use the Desktop `local`
  server channel to isolate a launch.
- The `OPENCODE_SECRETS_ISOLATED_PROFILE` and `OPENCODE_TEST_HOME` values must
  identify the same canonical test root. `OPENCODE_CONFIG_DIR` and project
  directories must be contained within it, and `OPENCODE_DB` must identify that
  root's `opencode.db`. A Desktop test launch also needs
  `OPENCODE_DESKTOP_TEST_ROOT` and separate user-data/state directories.
- Load only Secrets besides built-ins. Exercise both themes, entry points,
  lifecycle/management, approval actions, agent notices, Activity, two-window
  behavior, and the mobile entry. Use synthetic values only. Verify clipboard
  behavior only where the clipboard itself is isolated from the owner's data.
- For tool tests, use the trusted in-process transport seam and a synthetic
  provider/session. Assert the fixed origin, destination and authorization
  header without printing the header. Do not send a real GitHub dispatch.
- On the final build, stop the disposable app and server. Sweep the database
  (including WAL/SHM if present), logs, Desktop app data, vault and applicable
  temporary directories in UTF-8 and UTF-16LE. Generate a fresh canary in
  memory; do not put it in argv or print it. Record the scan command, roots,
  counts, skips/errors and hits without recording the raw value. A skipped
  required file or any hit is not a pass.

## Known host limitations

- Below 768 px, the host's **More…** trigger is keyboard reachable but has
  no visible focus cue in OpenCode Desktop 2.3.2. It is host chrome; the
  plugin does not style it. The Secrets row inside the host drawer shows
  the host's focus background.
- Destructive confirmations use the host danger dialog. It shows one
  danger action rather than a `contrast` button.

Checkpoint results belong with the binding plan, not this testing guide.
