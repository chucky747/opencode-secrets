import { expect, test } from "bun:test"
import { makeRedactor } from "./redact"

const token = "fixture+/é%"
const value = Buffer.from(token)
const redact = makeRedactor([{ value, variable: "CANARY" }])
const marker = "[REDACTED:CANARY]"

for (const [name, encoded] of [
  ["literal", token],
  ["base64", value.toString("base64")],
  ["base64url", value.toString("base64url")],
  ["URL encoding", encodeURIComponent(token)],
  ["lowercase hex", value.toString("hex")],
  ["uppercase hex", value.toString("hex").toUpperCase()],
]) test(`redacts ${name}`, () => expect(redact(`before ${encoded}!`)).toBe(`before ${marker}!`))

test("redacts multiple credential values independently", () => {
  const both = makeRedactor([{ value, variable: "CANARY" }, { value: Buffer.from("second synthetic fixture"), variable: "SECOND" }])
  expect(both(`${token} and second synthetic fixture`)).toBe(`${marker} and [REDACTED:SECOND]`)
})
test("matches the longest overlapping value first", () => {
  const both = makeRedactor([{ value: Buffer.from("overlap"), variable: "SHORT" }, { value: Buffer.from("overlap extended"), variable: "LONG" }])
  expect(both("overlap extended : overlap")).toBe("[REDACTED:LONG] : [REDACTED:SHORT]")
})
test("buffered output redacts a value split inside a multibyte character", () => {
  const split = value.indexOf(0xc3) + 1
  expect(redact(Buffer.concat([value.subarray(0, split), value.subarray(split)]).toString("utf8"))).toBe(marker)
})
test("markers use the variable name exactly", () => expect(redact(token)).toBe("[REDACTED:CANARY]"))
test("redaction is idempotent", () => expect(redact(redact(token))).toBe(marker))
test("preserves adjacent Unicode", () => expect(redact(`漢${token}😀`)).toBe(`漢${marker}😀`))
test("escapes regex metacharacters in a token", () => {
  const filter = makeRedactor([{ variable: "ONE", value: Buffer.from("fixture.[x]*") }])
  expect(filter("fixture.[x]* fixturezx")).toBe("[REDACTED:ONE] fixturezx")
})
test("empty source set leaves output unchanged", () => expect(makeRedactor([])(token)).toBe(token))
