import { expect, test } from "bun:test"
import { evaluate, matchesCommand, projectMatches, publicDenial, validateVariable, type AccessPolicy, type Denial } from "./policy"

const root = process.platform === "win32" ? "C:\\fixture\\project" : "/fixture/project"
const outside = `${root}-other`
for (const policy of ["allow", "ask", "deny"] as const satisfies AccessPolicy[]) {
  test(`${policy}: inside scope`, () => {
    expect(evaluate([{ policy, projects: [root], commands: [] }], root, "build").decision).toBe(policy)
  })
  test(`${policy}: outside scope is denied`, () => {
    expect(evaluate([{ policy, projects: [root], commands: [] }], outside, "build").decision).toBe("deny")
  })
}
test("Windows path comparison is case insensitive", () => expect(projectMatches("c:\\PrOj", "C:\\proj", "win32")).toBe(true))
test("normalizes Windows separators and trailing slashes", () => expect(projectMatches("C:/proj/src/", "c:\\proj\\", "win32")).toBe(true))
test("normalizes Windows extended disk and UNC paths", () => {
  expect(projectMatches("\\\\?\\C:\\proj", "C:\\proj", "win32")).toBe(true)
  expect(projectMatches("\\\\?\\UNC\\host\\share\\repo", "\\\\host\\share\\repo", "win32")).toBe(true)
})
test("refuses drive-relative and root-relative paths", () => {
  expect(projectMatches("C:proj", "C:\\proj", "win32")).toBe(false)
  expect(projectMatches("\\proj", "C:\\proj", "win32")).toBe(false)
})
test("POSIX paths preserve case", () => expect(projectMatches("/Repo", "/repo", "linux")).toBe(false))
test("WSL UNC includes directories but not a different distro", () => {
  expect(projectMatches("\\\\wsl.localhost\\Distro\\one\\src", "\\\\wsl.localhost\\Distro\\one", "win32")).toBe(true)
  expect(projectMatches("\\\\wsl.localhost\\Other\\one\\src", "\\\\wsl.localhost\\Distro\\one", "win32")).toBe(false)
})
test("subdirectories match and sibling prefixes do not", () => {
  expect(projectMatches("/repo/src", "/repo", "linux")).toBe(true)
  expect(projectMatches("/repository", "/repo", "linux")).toBe(false)
})
test("traversal outside a project is denied", () => expect(projectMatches("/repo/../outside", "/repo", "linux")).toBe(false))
test("invalid and reserved variable names are refused", () => {
  for (const value of ["", "1invalid", "A-B", "PATH", "node_options", "dyld_inject", "OPENCODE_EXAMPLE"]) expect(validateVariable(value)).toBe(false)
  expect(validateVariable("BUILD_TOKEN_1")).toBe(true)
})
test("duplicates are refused without case distinctions", () => expect(validateVariable("Custom_Token", ["CUSTOM_TOKEN"])).toBe(false))
test("command prefix needs a token boundary", () => {
  expect(matchesCommand("npm publish", ["npm"])).toBe(true)
  expect(matchesCommand("npmx publish", ["npm"])).toBe(false)
  expect(matchesCommand("build", [])).toBe(true)
})
test("strictest policy applies across all selected secrets", () => {
  const item = (policy: AccessPolicy) => ({ policy, projects: [], commands: [] })
  expect(evaluate([item("allow"), item("ask")], root, "build").decision).toBe("ask")
  expect(evaluate([item("ask"), item("deny")], root, "build").decision).toBe("deny")
  expect(evaluate([undefined, item("allow")], root, "build").decision).toBe("deny")
})
test("all denial causes have the same public message and code", () => {
  const causes: Denial[] = ["missing", "denied", "out_of_scope", "not_allowed", "rejected"]
  for (const cause of causes) expect(publicDenial(cause)).toEqual(publicDenial("missing"))
})
