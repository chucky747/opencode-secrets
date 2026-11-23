import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RecipeTools, type Invocation } from "./tools"
import { Vault } from "./vault"
import { scrubAfter, type AfterInput } from "./scrub"
import { Error as ToolError } from "@opencode/plugin/promise/tool"

const fixturePassphrase = "synthetic fixture only"
const value = Buffer.from("fixture_credential_canary")
const recipe = { id: "build", kind: "github-actions-dispatch", owner: "fixtures", repository: "repo", workflow: "ci.yml", ref: "main" } as const
const item = { name: "Fixture", variable: "CI_TOKEN" }
const context: Invocation = { sessionID: "ses_Fixture123", agent: "build", signal: new AbortController().signal }
const dirs = new Map<string, Vault>()
async function fixture(params: Partial<ConstructorParameters<typeof RecipeTools>[1]> = {}, policy: "ask" | "deny" | "allow" = "ask") {
  const scratch = await mkdtemp(join(tmpdir(), "opencode-secrets-tools-"))
  const project = await realpath(scratch)
  const vault = new Vault(project, { kdf: { N: 2 ** 16, r: 8, p: 1 } })
  dirs.set(scratch, vault)
  await vault.create(fixturePassphrase, fixturePassphrase, true)
  const entry = await vault.add({ ...item, projects: [project], policy }, value)
  await vault.setRecipe(recipe, entry.id)
  const events: unknown[] = []
  const calls = { adapter: 0, approval: 0 }
  const tools = new RecipeTools(vault, {
    directory: async () => project,
    approve: async () => { calls.approval++; return true },
    emit: async (event, payload) => { events.push({ event, payload }) },
    adapter: async () => { calls.adapter++; return "accepted" },
    ...params,
  })
  return { vault, entry, project, tools, events, calls }
}
afterEach(async () => {
  for (const [dir, vault] of dirs) { await vault.lock(); await rm(dir, { recursive: true, force: true }) }
  dirs.clear()
})

test("raw values and extra parameters are not accepted by run", async () => {
  const { tools, calls } = await fixture()
  expect((await tools.run({ recipe: recipe.id, value: value.toString() }, context)).status).toBe("unavailable")
  expect((await tools.run({ recipe: recipe.id, args: ["extra"] }, context)).status).toBe("unavailable")
  expect(calls.adapter).toBe(0)
})
test("Ask binds approval to the exact destination, ref, project, session and version", async () => {
  let approved: unknown
  const { tools, project } = await fixture({ approve: async (request) => { approved = request; return true } })
  expect(await tools.run({ recipe: recipe.id }, context)).toEqual({ status: "accepted" })
  expect(approved).toMatchObject({ sessionID: context.sessionID, project, operation: recipe.id, variable: "CI_TOKEN",
    destination: "fixtures/repo/ci.yml", ref: "main", valueVersion: 1 })
})
test("rejected approval never calls the adapter", async () => {
  const { tools, calls } = await fixture({ approve: async () => false })
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect(calls.adapter).toBe(0)
})
test("Deny does not ask or dispatch", async () => {
  const { tools, calls } = await fixture({}, "deny")
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect(calls).toEqual({ adapter: 0, approval: 0 })
})
test("Always allow skips Ask, not scope or binding", async () => {
  const { tools, calls } = await fixture({}, "allow")
  expect(await tools.run({ recipe: recipe.id }, context)).toEqual({ status: "accepted" })
  expect(calls).toEqual({ adapter: 1, approval: 0 })
})
test("locked vault emits a notice and never dispatches", async () => {
  const { vault, tools, calls, events } = await fixture()
  await vault.lock()
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("locked")
  expect(calls.adapter).toBe(0)
  expect(events).toEqual([{ event: "unlock-requested", payload: { sessionID: context.sessionID } }])
})
test("scope mismatch refuses before Ask or dispatch", async () => {
  let path: string | undefined
  const { project, tools, calls } = await fixture({ directory: async () => path })
  path = join(project, "..")
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect(calls).toEqual({ adapter: 0, approval: 0 })
})
test("does not use a relative directory or absent session", async () => {
  const { tools, calls } = await fixture({ directory: async () => "." })
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect((await tools.run({ recipe: recipe.id }, { ...context, sessionID: "invalid" })).status).toBe("unavailable")
  expect(calls.adapter).toBe(0)
})
test("re-checks session location after initial permission", async () => {
  let nextPath = ""
  const { project, tools, calls } = await fixture({
    directory: async () => nextPath,
    approve: async () => { nextPath = join(nextPath, "child"); return true },
  })
  nextPath = project
  await mkdir(join(project, "child"))
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect(calls.adapter).toBe(0)
})
test("replaces pending capability when the owner edits a recipe", async () => {
  let update: () => Promise<unknown> = async () => {}
  const { vault, tools, calls, entry } = await fixture({ approve: async () => { await update(); return true } })
  update = () => vault.setRecipe({ ...recipe, ref: "different" }, entry.id)
  expect((await tools.run({ recipe: recipe.id }, context)).status).toBe("unavailable")
  expect(calls.adapter).toBe(0)
})
test("audit records only bounded use metadata", async () => {
  const { tools, vault } = await fixture()
  await tools.run({ recipe: recipe.id }, context)
  const entries = await vault.activity()
  expect(entries).toHaveLength(1)
  expect(entries[0]).toMatchObject({ decision: "approved", variables: ["CI_TOKEN"], exitCode: 0, operation: recipe.id, valueVersions: [1] })
  expect(JSON.stringify(entries)).not.toContain(value.toString())
})
test("provider failure cannot expose a raw value through an error or audit", async () => {
  const { tools, vault } = await fixture({ adapter: async () => { throw new Error(value.toString()) } })
  const result = await tools.run({ recipe: recipe.id }, context)
  expect(result.status).toBe("unavailable")
  expect(JSON.stringify([result, await vault.activity()])).not.toContain(value.toString())
})
test("list returns recipe names alone and hides all names while locked", async () => {
  const { vault, tools } = await fixture()
  expect(await tools.list(context)).toEqual({ status: "ready", recipes: [recipe.id] })
  await vault.lock()
  expect(await tools.list(context)).not.toHaveProperty("recipes")
})
test("request sends only validated alias and session metadata", async () => {
  const { tools, events } = await fixture()
  expect(await tools.request({ variable: "NPM_TOKEN" }, context)).toEqual({ status: "requested" })
  expect(events).toEqual([{ event: "secret-requested", payload: { sessionID: context.sessionID, variable: "NPM_TOKEN" } }])
})
test("request refuses unknown fields and malformed aliases", async () => {
  const { tools, events } = await fixture()
  expect((await tools.request({ variable: "token", value: value.toString() }, context)).status).toBe("unavailable")
  expect((await tools.request({ variable: "not valid" }, context)).status).toBe("unavailable")
  expect(events).toEqual([])
})
test("cancelled tool cannot dispatch", async () => {
  const { tools, calls } = await fixture()
  await tools.run({ recipe: recipe.id }, { ...context, signal: AbortSignal.abort() })
  expect(calls.adapter).toBe(0)
})

test("scrubber rewrites a canary in a fake read result's content, output and error.message", async () => {
  const { vault } = await fixture()
  const redact = await vault.redactor()
  expect(redact).toBeDefined()
  const raw = value.toString(), marker = "[REDACTED:CI_TOKEN]"
  const completed: AfterInput = { status: "completed", result: {
    content: [{ type: "text", text: `line ${raw}` }], output: { text: raw, nested: [Buffer.from(raw).toString("base64")] },
    metadata: { preview: raw },
  } }
  scrubAfter(completed, redact!)
  const text = JSON.stringify(completed)
  expect(text).not.toContain(raw)
  expect(text).not.toContain(Buffer.from(raw).toString("base64"))
  expect(completed).toEqual({ status: "completed", result: {
    content: [{ type: "text", text: `line ${marker}` }], output: { text: marker, nested: [marker] }, metadata: { preview: marker },
  } })
  const stringContent: AfterInput = { status: "completed", result: { content: `read: ${raw}` } }
  scrubAfter(stringContent, redact!)
  expect(stringContent).toEqual({ status: "completed", result: { content: `read: ${marker}` } })
  const failed: AfterInput = { status: "error", error: new ToolError({ message: `cannot read ${raw}`, metadata: { path: raw }, error: new Error(raw) }) }
  scrubAfter(failed, redact!)
  if (failed.status !== "error") throw new Error("expected error")
  expect(failed.error).toBeInstanceOf(ToolError)
  expect(failed.error.message).toBe(`cannot read ${marker}`)
  expect(failed.error.metadata).toEqual({ path: marker })
  expect(failed.error.error).toBeUndefined()
})
test("scrubber set is empty after lock", async () => {
  const { vault } = await fixture()
  expect(await vault.redactor()).toBeDefined()
  await vault.lock()
  expect(await vault.redactor()).toBeUndefined()
})
