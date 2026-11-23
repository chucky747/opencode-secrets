import { expect, test } from "bun:test"
import { credentialRequest, fetchStatus, passphraseState, readStatus, retryLabel, SERVICE_UNAVAILABLE } from "./view-state"

test("first run counts Unicode code points rather than UTF-16 units", () => {
  const value = "😀".repeat(12)
  expect(passphraseState(value, value, true, false)).toEqual({
    hint: "At least 12 characters (12/12)", match: "Passphrases match.", ready: true, label: "Create vault",
  })
  expect(passphraseState(value.slice(2), value.slice(2), true, false).ready).toBe(false)
})

test("first run rejects whitespace-only and missing acknowledgement", () => {
  expect(passphraseState(" ".repeat(12), " ".repeat(12), true, false).ready).toBe(false)
  expect(passphraseState("not-a-real-passphrase", "not-a-real-passphrase", false, false).ready).toBe(false)
})

test("mismatch and empty confirmation have distinct accessible hints", () => {
  expect(passphraseState("not-a-real-passphrase", "", true, false).match).toBe("")
  expect(passphraseState("not-a-real-passphrase", "mismatch", true, false).match).toBe("Passphrases do not match.")
})

test("creation has idle, ready and busy labels; busy is not submittable", () => {
  expect(passphraseState("", "", false, false).label).toBe("Set a passphrase")
  expect(passphraseState("not-a-real-passphrase", "not-a-real-passphrase", true, false).label).toBe("Create vault")
  const busy = passphraseState("not-a-real-passphrase", "not-a-real-passphrase", true, true)
  expect(busy.label).toBe("Creating vault…")
  expect(busy.ready).toBe(false)
})

test("retry label shows the server countdown and does not suggest a retry at zero", () => {
  expect(retryLabel(5)).toBe("Try again in 5s")
  expect(retryLabel(1)).toBe("Try again in 1s")
  expect(retryLabel(0)).toBe("Unlock")
})

test("slash prefill accepts only a validated alias, not multiple arguments or reserved names", () => {
  expect(credentialRequest(" CI_TOKEN ")).toBe("CI_TOKEN")
  for (const input of ["CI_TOKEN extra", "OPENCODE_SERVER_PASSWORD", "wrong-hyphen", "", undefined]) {
    expect(credentialRequest(input)).toBeUndefined()
  }
})

test("GUI projects only validated public status fields", () => {
  const status = { initialized: true, locked: true, count: 0, idleMinutes: 15, retrySeconds: 4 } as const
  expect(readStatus({ ...status, unexpected: "ignored" })).toEqual(status)
  expect(() => readStatus({ ...status, retrySeconds: -1 })).toThrow(SERVICE_UNAVAILABLE)
})

test("a rejected or malformed status is a generic unavailable state", async () => {
  const degraded = { error: SERVICE_UNAVAILABLE } as const
  expect(await fetchStatus(async () => { throw new Error("internal exception") })).toEqual(degraded)
  expect(await fetchStatus(async () => ({ type: "rpc.unavailable" }))).toEqual(degraded)
})
