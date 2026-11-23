import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RecipeApprovals } from "./approvals"
import { VaultManagement } from "./management"
import type { Approval } from "./tools"
import { Vault } from "./vault"

const request: Approval = {
  sessionID: "ses_approval1", project: "/fixture/approval", agent: "build", operation: "build",
  variable: "CI_TOKEN", destination: "fixtures/repo/ci.yml", ref: "main",
  recipeRevision: "revision-1", valueVersion: 2,
}
const scratch = new Map<string, Vault>()
afterEach(async () => {
  for (const [dir, vault] of scratch) { await vault.lock(); await rm(dir, { force: true, recursive: true }) }
  scratch.clear()
})

test("approves one opaque ID only once and returns the bound details", async () => {
  const pending = new RecipeApprovals()
  const outcome = pending.ask(request, new AbortController().signal)
  const [entry] = pending.list()
  expect(entry.request).toEqual(request)
  expect(pending.decide("wrong-id", true)).toBe(false)
  expect(pending.decide(entry.id, true)).toBe(true)
  expect(await outcome).toBe(true)
  expect(pending.decide(entry.id, true)).toBe(false)
})

test("expiration fails closed even if the timeout callback has not fired", async () => {
  let at = 0
  const pending = new RecipeApprovals(undefined, 60_000, () => at)
  const controller = new AbortController()
  const outcome = pending.ask(request, controller.signal)
  const [entry] = pending.list()
  at = entry.expiresAt
  expect(pending.list()).toEqual([])
  expect(pending.decide(entry.id, true)).toBe(false)
  controller.abort()
  expect(await outcome).toBe(false)
})

test("absence of a panel denies by timeout", async () => {
  const pending = new RecipeApprovals(undefined, 2)
  expect(await pending.ask(request, new AbortController().signal)).toBe(false)
  expect(pending.list()).toEqual([])
})

test("cancellation and explicit rejection both settle as denial", async () => {
  const pending = new RecipeApprovals()
  const controller = new AbortController()
  const denied = pending.ask(request, controller.signal)
  expect(pending.decide(pending.list()[0].id, false)).toBe(true)
  expect(await denied).toBe(false)
  const aborted = pending.ask(request, controller.signal)
  controller.abort()
  expect(await aborted).toBe(false)
})

test("notification failure never creates approval", async () => {
  const pending = new RecipeApprovals(() => { throw new Error("no panel") }, 2)
  expect(await pending.ask(request, new AbortController().signal)).toBe(false)
})

test("only a current vault GUI token can see or reply to an approval", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencode-secrets-approval-test-"))
  const vault = new Vault(dir, { kdf: { N: 2 ** 16, r: 8, p: 1 } })
  scratch.set(dir, vault)
  const pending = new RecipeApprovals()
  const manager = new VaultManagement(vault, Date.now, pending)
  const phrase = "synthetic fixture passphrase"
  const { token } = await manager.create({ passphrase: phrase, confirmation: phrase, acknowledged: true })
  const outcome = pending.ask(request, new AbortController().signal)
  const [entry] = await manager.pendingApprovals({ token })
  await expect(manager.pendingApprovals({ token: "x".repeat(43) })).rejects.toMatchObject({ code: "UNAUTHORIZED" })
  await expect(manager.decideApproval({ token: "x".repeat(43), id: entry.id, approved: true })).rejects.toMatchObject({ code: "UNAUTHORIZED" })
  await manager.decideApproval({ token, id: entry.id, approved: true })
  expect(await outcome).toBe(true)
  await expect(manager.decideApproval({ token, id: entry.id, approved: true })).rejects.toMatchObject({ code: "UNAVAILABLE" })

  const stillPending = pending.ask(request, new AbortController().signal)
  const [another] = await manager.pendingApprovals({ token })
  await manager.lock({ token })
  expect(await stillPending).toBe(false)
  await expect(manager.decideApproval({ token, id: another.id, approved: true })).rejects.toMatchObject({ code: "UNAUTHORIZED" })
})
