import { Plugin } from "@opencode/plugin"
import { setupSecrets } from "./server"

// Uses the per-user vault directory; a test opt-in that fails validation leaves the plugin inert.
export default Plugin.define({ id: "opencode-secrets", setup: (ctx) => setupSecrets(ctx) })
