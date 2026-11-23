import { expect, test } from "bun:test"
import { COPIED_MS, filterSecrets, makeExpiry, REVEAL_MS, validMetadata, validProject, validSecretValue } from "./secret-view-state"

const sample = { name: "Build CI", variable: "BUILD_CI", description: "Synthetic deployment credential",
  projects: ["/projects/build"], policy: "ask" as const }
test("filter matches names, aliases and descriptions case-insensitively", () => {
  for (const term of [" BUILD ci ", "build_ci", "deployment"]) expect(filterSecrets([sample], term)).toEqual([sample])
})
test("sorting is deterministic and leaves the supplied array untouched", () => {
  const rows = [sample, { ...sample, variable: "ALPHA" }, { ...sample, name: "A first" }]
  expect(filterSecrets(rows, "")).toEqual([rows[2], rows[1], rows[0]])
  expect(rows[0]).toBe(sample)
})
test("metadata rejects blank name, duplicate and reserved aliases", () => {
  expect(validMetadata(sample)).toBe(true)
  expect(validMetadata({ ...sample, name: " " })).toBe(false)
  expect(validMetadata(sample, ["build_ci"])).toBe(false)
  expect(validMetadata({ ...sample, variable: "OPENCODE_TOKEN" })).toBe(false)
})
test("project validation supports POSIX, Windows and WSL project paths", () => {
  for (const path of ["/projects/ci", "C:\\code", "C:/code", "\\\\wsl.localhost\\Ubuntu\\projects\\ci"]) expect(validProject(path)).toBe(true)
  for (const path of ["projects/ci", "C:code", "\\server", "/code\0fixture"]) expect(validProject(path)).toBe(false)
  expect(validMetadata({ ...sample, projects: Array(33).fill("/projects/ci") })).toBe(false)
})
test("value validation measures UTF-8 bytes and refuses NUL", () => {
  expect(validSecretValue("🔐🔐")).toBe(true)
  expect(validSecretValue("1234567")).toBe(false)
  expect(validSecretValue("1234567\0")).toBe(false)
  expect(validSecretValue("🔐".repeat(16_384))).toBe(true)
  expect(validSecretValue("🔐".repeat(16_385))).toBe(false)
})

function fixture(duration: number) {
  const queued: Array<{ callback(): void; delay: number }> = []
  const cancelled: number[] = []
  let expired = 0
  const timer = makeExpiry((callback, delay) => queued.push({ callback, delay }) - 1,
    (id) => { cancelled.push(id) }, () => { expired++ }, duration)
  return { timer, queued, cancelled, expired: () => expired }
}
test("reveal schedules a single 30-second timer", () => {
  const { timer, queued, cancelled, expired } = fixture(REVEAL_MS)
  timer.start()
  expect(queued.map(({ delay }) => delay)).toEqual([30_000])
  expect(cancelled).toEqual([])
  queued[0].callback()
  expect(expired()).toBe(1)
})
test("a replaced reveal timer cannot hide a newer disclosure", () => {
  const { timer, queued, cancelled, expired } = fixture(REVEAL_MS)
  timer.start()
  timer.start()
  expect(cancelled).toEqual([0])
  queued[0].callback()
  expect(expired()).toBe(0)
  queued[1].callback()
  expect(expired()).toBe(1)
})
test("navigation cancels reveal even when an old callback is already queued", () => {
  const { timer, queued, cancelled, expired } = fixture(REVEAL_MS)
  timer.start()
  timer.clear()
  timer.clear()
  queued[0].callback()
  expect(cancelled).toEqual([0])
  expect(expired()).toBe(0)
})
test("copy feedback expires independently after two seconds", () => {
  const { timer, queued, expired } = fixture(COPIED_MS)
  timer.start()
  expect(queued[0].delay).toBe(2_000)
  queued[0].callback()
  queued[0].callback()
  expect(expired()).toBe(1)
})
