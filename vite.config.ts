import { gui } from "@opencode/plugin/gui/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [gui({ entry: "src/gui.tsx", outFile: process.env.OPENCODE_SECRETS_BUILD_OUTPUT || "dist/gui-experimental.cjs" })],
})
