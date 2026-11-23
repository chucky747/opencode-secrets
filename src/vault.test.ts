import { afterEach, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { validPassphrase, Vault, vaultDirectory, VaultError } from "./vault"
import type { BuildRecipe } from "./recipes"

const pass = "synthetic passphrase only"
const newer = "different synthetic passphrase"
const value = Buffer.from("synthetic fixture canary")
const item = { name: "Fixture", variable: "FIXTURE_TOKEN" }
const roots = new Set<string>()
const instances = new Set<Vault>()
async function fixture(options: ConstructorParameters<typeof Vault>[1] = {}, create = true) {
  const dir = await mkdtemp(join(tmpdir(), "opencode-secrets-test-"))
  roots.add(dir)
  const vault = new Vault(dir, { kdf: { N: 2 ** 16, r: 8, p: 1 }, ...options })
  instances.add(vault)
  if (create) await vault.create(pass, pass, true)
  return { vault, dir, file: join(dir, "vault.json") }
}
afterEach(async () => {
  for (const vault of instances) await vault.lock()
  for (const dir of roots) await rm(dir, { recursive: true, force: true })
  instances.clear()
  roots.clear()
})

test("rejects 11 Unicode points", () => expect(validPassphrase("😀".repeat(11))).toBe(false))
test("accepts 12 emoji", () => expect(validPassphrase("😀".repeat(12))).toBe(true))
test("rejects whitespace only", () => expect(validPassphrase(" ".repeat(12))).toBe(false))
test("rejects mismatched confirmation", () => expect(validPassphrase(pass, newer)).toBe(false))
test("first run requires acknowledgement", async () => {
  const { vault } = await fixture({}, false)
  await expect(vault.create(pass, pass, false)).rejects.toThrow("Invalid vault input.")
  expect(await vault.status()).toMatchObject({ initialized: false, locked: true })
})
test("correct passphrase unlocks a sealed instance", async () => {
  const { vault } = await fixture()
  await vault.lock()
  await vault.unlock(pass)
  expect((await vault.status()).locked).toBe(false)
})
test("wrong passphrase returns a generic error", async () => {
  const { vault } = await fixture()
  await vault.lock()
  await expect(vault.unlock(newer)).rejects.toThrow("Unable to unlock vault.")
})
test("lock wipes the active key", async () => {
  let observed: Buffer | undefined
  const { vault } = await fixture({ observeWipedKey: (key) => { observed = key } })
  await vault.lock()
  expect(observed).toEqual(Buffer.alloc(32))
})
test("create and list expose metadata only", async () => {
  const { vault } = await fixture()
  const created = await vault.add(item, value)
  expect(created.policy).toBe("ask")
  const [listed] = await vault.list()
  expect(listed).not.toHaveProperty("value")
  expect(listed).not.toHaveProperty("key")
  expect(listed).toEqual(created)
})
test("updates metadata without changing the value version", async () => {
  const { vault } = await fixture()
  const entry = await vault.add(item, value)
  expect(await vault.update(entry.id, { ...item, name: "Updated" })).toMatchObject({ name: "Updated", valueVersion: 1 })
})
test("replacement advances the version and rejects stale leases", async () => {
  const { vault } = await fixture()
  const entry = await vault.add(item, value)
  await vault.replace(entry.id, value)
  await expect(vault.lease(entry.id, 1)).rejects.toThrow()
  const handle = await vault.lease(entry.id, 2)
  expect(handle.value).toEqual(value)
  handle.release()
  handle.release()
  expect(handle.value).toEqual(Buffer.alloc(value.length))
})
test("locking wipes an outstanding lease", async () => {
  const { vault } = await fixture()
  const entry = await vault.add(item, value)
  const handle = await vault.lease(entry.id, 1)
  await vault.lock()
  expect(handle.value).toEqual(Buffer.alloc(value.length))
})
test("delete removes the item", async () => {
  const { vault } = await fixture()
  await vault.remove((await vault.add(item, value)).id)
  expect(await vault.list()).toEqual([])
})
test("locked writes do not alter disk", async () => {
  const { vault, file } = await fixture()
  const before = await readFile(file)
  await vault.lock()
  await expect(vault.add(item, value)).rejects.toThrow("Vault is locked.")
  expect(await readFile(file)).toEqual(before)
})
test("current and previous generations omit plaintext", async () => {
  const { vault, file } = await fixture()
  await vault.add(item, value)
  for (const path of [file, `${file}.bak`]) {
    const disk = await readFile(path)
    expect(disk.includes(value)).toBe(false)
    expect(disk.includes(item.variable)).toBe(false)
    expect(disk.includes(pass)).toBe(false)
  }
})
test("one changed ciphertext byte fails closed without editing the file", async () => {
  const { vault, file } = await fixture()
  await vault.lock()
  const data = JSON.parse(await readFile(file, "utf8"))
  const bytes = Buffer.from(data.body.ciphertext, "base64")
  bytes[0] ^= 1
  data.body.ciphertext = bytes.toString("base64")
  const changed = JSON.stringify(data)
  await writeFile(file, changed)
  await expect(vault.unlock(pass)).rejects.toBeInstanceOf(VaultError)
  expect(await readFile(file, "utf8")).toBe(changed)
})
test("interrupted replacement leaves previous generation readable", async () => {
  let interrupt = false
  const { vault, file } = await fixture({ beforeReplace() { if (interrupt) throw new Error("test fixture") } })
  const before = await readFile(file)
  interrupt = true
  await expect(vault.add(item, value)).rejects.toThrow("Vault storage unavailable.")
  expect(await readFile(file)).toEqual(before)
  expect(await readFile(`${file}.bak`)).toEqual(before)
  await vault.lock()
  await vault.unlock(pass)
  expect(await vault.list()).toEqual([])
})
test("passphrase change keeps items, denies the old passphrase, and removes stale backup", async () => {
  const { vault, file } = await fixture()
  await vault.add(item, value)
  await vault.changePassphrase(pass, newer, newer)
  await expect(readFile(`${file}.bak`)).rejects.toThrow()
  await vault.lock()
  await expect(vault.unlock(pass)).rejects.toThrow("Unable to unlock vault.")
  await vault.unlock(newer)
  expect((await vault.list())[0]?.variable).toBe(item.variable)
})
test("reset requires exact confirmation", async () => {
  const { vault, file } = await fixture()
  await vault.add(item, value)
  await expect(vault.reset("reset vault")).rejects.toThrow()
  expect(await vault.list()).toHaveLength(1)
  await vault.reset("RESET VAULT")
  await expect(readFile(`${file}.bak`)).rejects.toThrow()
  expect(await vault.status()).toMatchObject({ initialized: false, locked: true })
})
test("five failures start cooldown", async () => {
  const { vault } = await fixture({ clock: { now: () => 0, schedule() {}, cancel() {} } })
  await vault.lock()
  for (let i = 0; i < 5; i++) await expect(vault.unlock(newer)).rejects.toThrow("Unable to unlock vault.")
  expect((await vault.status()).retrySeconds).toBe(5)
  await expect(vault.unlock(pass)).rejects.toThrow("Unable to unlock vault.")
})
test("auto-lock fires on the injected clock", async () => {
  let fire: (() => void) | undefined
  let delay = 0
  const { vault } = await fixture({ clock: {
    now: () => 1, schedule(callback, ms) { fire = callback; delay = ms; return 1 }, cancel() { fire = undefined },
  } })
  await vault.setAutoLock(15)
  expect(delay).toBe(900_000)
  fire?.()
  expect((await vault.status()).locked).toBe(true)
})
test("locked audit backlog caps at 1000 and flushes on unlock", async () => {
  const { vault } = await fixture()
  await vault.lock()
  for (let i = 0; i < 1002; i++) await vault.record({ at: i, variables: [], decision: "locked", exitCode: null })
  await vault.unlock(pass)
  const audit = await vault.activity()
  expect(audit).toHaveLength(1000)
  expect(audit[0]?.at).toBe(2)
})
test("use bookkeeping updates the counter and time", async () => {
  const { vault } = await fixture()
  const entry = await vault.add(item, value)
  await vault.record({ at: 7, variables: [entry.variable], decision: "approved", exitCode: 0, valueVersions: [1] }, [entry.id])
  expect((await vault.list())[0]).toMatchObject({ lastUsedAt: 7, useCount: 1 })
})
test("Windows path follows Local AppData or a different user's home", () => {
  expect(vaultDirectory("win32", { LOCALAPPDATA: "D:\\Fixture" }, "C:\\Users\\alex")).toBe("D:\\Fixture\\opencode-secrets")
  expect(vaultDirectory("win32", {}, "C:\\Users\\alex")).toBe("C:\\Users\\alex\\AppData\\Local\\opencode-secrets")
})
test("macOS path follows Application Support", () => {
  expect(vaultDirectory("darwin", {}, "/Users/alex")).toBe("/Users/alex/Library/Application Support/opencode-secrets")
})
test("Linux path follows XDG or a different user's home", () => {
  expect(vaultDirectory("linux", { XDG_DATA_HOME: "/fixture/xdg" }, "/home/alex")).toBe("/fixture/xdg/opencode-secrets")
  expect(vaultDirectory("linux", {}, "/home/alex")).toBe("/home/alex/.local/share/opencode-secrets")
})
test("absolute vault override works and relative override is refused", () => {
  expect(vaultDirectory("linux", { OPENCODE_SECRETS_DIR: "/fixture/vault" }, "/home/alex")).toBe("/fixture/vault")
  expect(() => vaultDirectory("linux", { OPENCODE_SECRETS_DIR: "relative" }, "/home/alex")).toThrow()
})

const recipe: BuildRecipe = {
  id: "build", kind: "github-actions-dispatch", owner: "fixtures", repository: "repo", workflow: "ci.yml", ref: "main",
}

test("an explicitly bound recipe does not disclose its value in the authorization", async () => {
  const { vault, dir } = await fixture()
  const entry = await vault.add(item, value)
  await vault.setRecipe(recipe, entry.id)
  const request = await vault.authorizeRecipe(recipe.id, dir)
  expect(request.policy).toBe("ask")
  expect(JSON.stringify(request)).not.toContain(value.toString())
  let observed: Buffer | undefined
  expect(await vault.beginRecipe(request, async (_, bytes) => {
    expect(bytes).toEqual(value)
    observed = bytes
    return "accepted"
  })).toBe("accepted")
  expect(observed).toEqual(Buffer.alloc(value.length))
})

test("recipe edits and credential replacements invalidate earlier authorizations", async () => {
  const { vault, dir } = await fixture()
  const entry = await vault.add(item, value)
  await vault.setRecipe(recipe, entry.id)
  const original = await vault.authorizeRecipe(recipe.id, dir)
  await vault.setRecipe({ ...recipe, ref: "release" }, entry.id)
  await expect(vault.beginRecipe(original, async () => "unexpected")).rejects.toThrow("Secret unavailable.")
  const current = await vault.authorizeRecipe(recipe.id, dir)
  await vault.replace(entry.id, value)
  await expect(vault.beginRecipe(current, async () => "unexpected")).rejects.toThrow("Secret unavailable.")
})

test("owner policy and directory scope are applied before the adapter is called", async () => {
  const { vault, dir } = await fixture()
  const entry = await vault.add({ ...item, projects: [dir], policy: "deny" }, value)
  await vault.setRecipe(recipe, entry.id)
  await expect(vault.authorizeRecipe(recipe.id, dir)).rejects.toThrow("Secret unavailable.")
  await vault.update(entry.id, { ...item, projects: [dir], policy: "allow" })
  await expect(vault.authorizeRecipe(recipe.id, `${dir}-sibling`)).rejects.toThrow("Secret unavailable.")
  expect((await vault.authorizeRecipe(recipe.id, dir)).policy).toBe("allow")
})

test("locking cancels active adapter leases and invalidates pending authorizations", async () => {
  const { vault, dir } = await fixture()
  const entry = await vault.add(item, value)
  await vault.setRecipe(recipe, entry.id)
  const approval = await vault.authorizeRecipe(recipe.id, dir)
  let observeStart!: () => void
  const started = new Promise<void>((resolve) => { observeStart = resolve })
  const active = vault.beginRecipe(approval, async (_, bytes, signal) => {
    observeStart()
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }))
    expect(bytes).toEqual(Buffer.alloc(value.length))
  })
  await started
  await vault.lock()
  await active
  await vault.unlock(pass)
  await expect(vault.beginRecipe(approval, async () => "unexpected")).rejects.toThrow("Secret unavailable.")
})
