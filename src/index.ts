import { Plugin } from "@opencode/plugin"
import { setupSecrets } from "./server"

// The server setup does nothing unless its process uses a disposable profile.
export default Plugin.define({ id: "opencode-secrets", setup: (ctx) => setupSecrets(ctx) })
