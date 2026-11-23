// Run against an already built bundle: node tests/check-gui-bundle.mjs <bundle>
// Checks the artifact's contribution wiring without starting or reloading Desktop.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"

const registryNames = ["Command", "MenuItem", "Panel", "Slot", "Style"]
const registries = Object.fromEntries(registryNames.map((name) => [name, Symbol(name)]))
const fakeGui = { ...registries, Plugin: { define: (definition) => definition }, Store: { global: (schema, initial) => ({ schema, initial }) } }
const fakeSolid = {
  createSignal: (initial) => {
    let value = initial
    return [() => value, (next) => { value = typeof next === "function" ? next(value) : next }]
  },
  createEffect: () => {}, onCleanup: () => {},
}
const hostModules = {
  "@opencode/plugin/gui": fakeGui,
  "@opencode/plugin/rpc": { Rpc: { define: (definition) => definition } },
  effect: { Schema: { Struct: (fields) => fields, Literals: (values) => values } },
  "solid-js": fakeSolid,
  "solid-js/web": {
    template: () => () => { throw new Error("This registry-only test does not render the DOM.") },
    delegateEvents: () => {},
  },
}
const exports = {}
const file = process.argv[2] ?? "dist/gui-experimental.cjs"
const sandbox = {
  exports,
  require(name) {
    assert.ok(Object.hasOwn(hostModules, name), `unexpected window dependency: ${name}`)
    return hostModules[name]
  },
  setInterval: () => 0,
  clearInterval: () => {},
}
vm.runInNewContext(readFileSync(file, "utf8"), sandbox, { filename: file })
assert.deepEqual(Object.keys(exports.default.stores.ui.schema), ["tab"], "persistent store may contain only the tab")

const items = Object.fromEntries(registryNames.map((name) => [name, []]))
const session = { id: "ses_fixture", visit: {}, directory: "fixture-project" }
let current = session
const hits = { panel: 0, dialog: 0, invalid: 0, status: 0 }
const stop = exports.default.setup({
  id: "opencode-secrets",
  client: { rpc: () => ({ status: async () => {
    hits.status++
    return { initialized: true, locked: true, count: 0, idleMinutes: 0, retrySeconds: 0 }
  } }) },
  ui: {},
  sessions: { current: () => current },
  dialogs: { open: () => { hits.dialog++; return { close() {} } } },
  layout: { state: () => "closed", open: (id, target, options) => {
    assert.equal(id, "opencode-secrets:main")
    assert.equal(target, session)
    assert.equal(options.background, true)
    hits.panel++
  } },
  toast: { show: ({ variant }) => { assert.equal(variant, "error"); hits.invalid++ } },
  add: (registry, item) => items[registry.description].push(item),
})
try {
  const [panel] = items.Panel
  assert.equal(panel.region, "side")
  assert.equal(panel.width, 560)
  assert.equal(panel.mobile.kind, "menu")
  const opened = panel.list({ open: ["main"] })
  assert.equal(opened[0].title, "Secrets")
  assert.equal(opened[0], panel.list({ open: ["main"] })[0], "panel tab must be reused")
  assert.equal(panel.list({ open: [] }).length, 0)
  assert.equal(items.Slot[0].at, "session.header")
  assert.match(items.Style[0], /--v2-text-text-base/)
  const commands = new Map(items.Command.map((item) => {
    const command = typeof item === "function" ? item() : item
    return [command.id, command]
  }))
  assert.equal([...commands.keys()].sort().join(","), "add,lock,open,unlock")
  assert.equal(commands.get("open").bind, "mod+alt+shift+g")
  assert.equal(commands.get("add").slash.name, "secret")
  assert.equal(commands.get("add").slash.arguments, true)
  commands.get("open").run()
  assert.equal(items.MenuItem[0]().menu, "session.panel")
  items.MenuItem[0]().run()
  commands.get("add").run("CI_TOKEN")
  commands.get("add").run("CI_TOKEN extra")
  current = undefined
  commands.get("unlock").run()
  assert.deepEqual(hits, { panel: 3, dialog: 1, invalid: 1, status: 4 })
  console.log("GUI bundle registry: stable tab, mobile menu, header slot, 4 commands, 3 panel opens, 1 dialog fallback, invalid alias refused.")
} finally { stop() }
