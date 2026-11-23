import { expect, test } from "bun:test"
import { dispatchBuild, parseRecipe, type BuildRecipe } from "./recipes"

const recipe: BuildRecipe = {
  id: "build", kind: "github-actions-dispatch", owner: "fixture-owner",
  repository: "fixture-repo", workflow: "ci.yml", ref: "main",
}
const canary = "GH_synthetic_canary_only"
const key = Buffer.from(canary)
const transport = (fn: (url: URL, init: RequestInit) => Response | Promise<Response>) => fn as typeof fetch

test("validates and freezes an owner recipe", () => {
  expect(parseRecipe(recipe)).toEqual(recipe)
  expect(Object.isFrozen(parseRecipe(recipe))).toBe(true)
})
test("rejects an arbitrary URL even as an extra field", () => expect(() => parseRecipe({ ...recipe, url: "https://example.invalid" })).toThrow())
test("rejects an agent-defined workflow input", () => expect(() => parseRecipe({ ...recipe, inputs: {} })).toThrow())
test("rejects path separators and dot-segments in endpoint segments", () => {
  for (const workflow of ["a/b", "..", "%2f", "a?x=1", "a\\b"]) expect(() => parseRecipe({ ...recipe, workflow })).toThrow()
})
test("allows fixed refs with slash but rejects invalid ref syntax", () => {
  expect(parseRecipe({ ...recipe, ref: "release/v2" }).ref).toBe("release/v2")
  for (const ref of ["a/../b", "a/.b", "a//b", "release/", "feature.lock"]) expect(() => parseRecipe({ ...recipe, ref })).toThrow()
})
test("only the authorized request header contains the value and the outcome is fixed", async () => {
  const before = process.env.CANARY_TOKEN
  const outcome = await dispatchBuild(recipe, key, { transport: transport((url, init) => {
    expect(url.toString()).toBe("https://api.github.com/repos/fixture-owner/fixture-repo/actions/workflows/ci.yml/dispatches")
    expect(url.toString()).not.toContain(canary)
    expect(init.method).toBe("POST")
    expect(init.redirect).toBe("error")
    expect(new Headers(init.headers).get("Authorization")).toBe(`Bearer ${canary}`)
    expect(init.body).toBe('{"ref":"main"}')
    return new Response(null, { status: 204 })
  }) })
  expect(outcome).toBe("accepted")
  expect(process.env.CANARY_TOKEN).toBe(before)
})
test("clears its local request headers on exit", async () => {
  let headers: Headers | undefined
  await dispatchBuild(recipe, key, { transport: transport((_, init) => {
    headers = init.headers as Headers
    return new Response(null, { status: 204 })
  }) })
  expect(headers?.has("Authorization")).toBe(false)
})
test("does not expose a response body or response headers", async () => {
  const outcome = await dispatchBuild(recipe, key, { transport: transport(() =>
    new Response(canary, { status: 403, headers: { "x-fixture": canary } })) })
  expect(outcome).toBe("not_accepted")
})
test("does not expose a transport failure message", async () => {
  expect(await dispatchBuild(recipe, key, { transport: transport(() => { throw new Error(canary) }) })).toBe("unavailable")
})
test("does not follow a redirect or return its destination", async () => {
  let count = 0
  expect(await dispatchBuild(recipe, key, { transport: transport((_, init) => {
    count++
    expect(init.redirect).toBe("error")
    return new Response(null, { status: 302, headers: { Location: `https://example.invalid/${canary}` } })
  }) })).toBe("not_accepted")
  expect(count).toBe(1)
})
test("pre-cancellation does not call transport", async () => {
  let attempted = false
  expect(await dispatchBuild(recipe, key, { signal: AbortSignal.abort(), transport: transport(() => {
    attempted = true
    return new Response()
  }) })).toBe("cancelled")
  expect(attempted).toBe(false)
})
test("active cancellation becomes a fixed outcome", async () => {
  const controller = new AbortController()
  expect(await dispatchBuild(recipe, key, { signal: controller.signal, transport: transport(async (_, init) => {
    controller.abort()
    init.signal?.throwIfAborted()
    return new Response()
  }) })).toBe("cancelled")
})
test("timeout becomes a fixed outcome", async () => {
  expect(await dispatchBuild(recipe, key, { timeoutMs: 1, transport: transport(async (_, init) => {
    await new Promise((resolve) => setTimeout(resolve, 20))
    init.signal?.throwIfAborted()
    return new Response()
  }) })).toBe("timed_out")
})
test("rejects malformed token before network use", async () => {
  let attempted = false
  expect(await dispatchBuild(recipe, Buffer.from("invalid\r\nsecret"), { transport: transport(() => {
    attempted = true
    return new Response()
  }) })).toBe("unavailable")
  expect(attempted).toBe(false)
})
