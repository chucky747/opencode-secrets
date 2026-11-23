import { expect, test } from "bun:test"
import { canChangePassphrase, confirmVaultReset, idleMinutes, RESET_CONFIRMATION, type IdleMinutes } from "./settings-state"

test("auto-lock options map only exact UI values to RPC minutes", () => {
  expect(["0", "15", "60", "240"].map(idleMinutes)).toEqual([0, 15, 60, 240] as IdleMinutes[])
  for (const input of ["", " 15", "15.0", "20", "off"]) expect(idleMinutes(input)).toBeUndefined()
})

test("passphrase change checks re-entry, Unicode length and matching", () => {
  const valid = { old: "example old passphrase", next: "🔐".repeat(12), confirmation: "🔐".repeat(12) }
  expect(canChangePassphrase(valid)).toBe(true)
  expect(canChangePassphrase({ ...valid, old: "" })).toBe(false)
  expect(canChangePassphrase({ ...valid, old: "a".repeat(1025) })).toBe(false)
  expect(canChangePassphrase({ ...valid, confirmation: "different" })).toBe(false)
  expect(canChangePassphrase({ ...valid, next: " ".repeat(12), confirmation: " ".repeat(12) })).toBe(false)
})

test("declining the danger dialog never prompts or resets", async () => {
  const unreachable = async () => { throw new Error("must not run") }
  expect(await confirmVaultReset(async () => false, unreachable, () => true, unreachable)).toBe("cancelled")
})

test("reset refuses cancelled and inexact phrases without calling RPC", async () => {
  const reset = async () => { throw new Error("must not reset") }
  expect(await confirmVaultReset(async () => true, async () => undefined, () => true, reset)).toBe("cancelled")
  for (const input of ["reset vault", "RESET VAULT ", " RESET VAULT"]) {
    expect(await confirmVaultReset(async () => true, async () => input, () => true, reset)).toBe("mismatch")
  }
})

test("reset rechecks the window binding after both dialogs", async () => {
  const unreachable = async () => { throw new Error("must not run") }
  let active = true
  expect(await confirmVaultReset(async () => { active = false; return true }, unreachable, () => active, unreachable)).toBe("cancelled")
  active = true
  expect(await confirmVaultReset(async () => true, async () => {
    active = false
    return RESET_CONFIRMATION
  }, () => active, unreachable)).toBe("cancelled")
})

test("exact confirmed reset calls RPC once and reports its actual outcome", async () => {
  for (const success of [true, false]) {
    const sent: string[] = []
    const result = await confirmVaultReset(async () => true, async () => RESET_CONFIRMATION, () => true, async (phrase) => {
      sent.push(phrase)
      return success
    })
    expect(sent).toEqual(["RESET VAULT"])
    expect(result).toBe(success ? "reset" : "failed")
  }
})
