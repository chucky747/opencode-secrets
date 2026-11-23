import { posix, win32 } from "node:path"
export { validateVariable } from "./validation"

export type AccessPolicy = "allow" | "ask" | "deny"
export type ScopedCredential = { policy: AccessPolicy; projects: readonly string[]; commands: readonly string[] }
export type Denial = "missing" | "denied" | "out_of_scope" | "not_allowed" | "rejected"

export function projectMatches(project: string, root: string, os: NodeJS.Platform = process.platform): boolean {
  if (project.includes("\0") || root.includes("\0")) return false
  const path = os === "win32" ? win32 : posix
  const normalized = (input: string): string => {
    if (os !== "win32") return posix.normalize(input)
    return win32.normalize(input.replace(/\//g, "\\")
      .replace(/^\\\\\?\\UNC\\/i, "\\\\")
      .replace(/^\\\\\?\\(?=[a-z]:\\)/i, ""))
  }
  const candidate = normalized(project)
  const base = normalized(root)
  const absolute = (input: string) => os === "win32"
    ? /^(?:[a-z]:\\|\\\\[^\\?]+\\[^\\]+(?:\\|$))/i.test(input) : posix.isAbsolute(input)
  if (!absolute(candidate) || !absolute(base)) return false
  // win32.relative implements case-insensitive directory comparison and UNC roots.
  const relative = path.relative(base, candidate)
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
}

// This is input matching, not an execution boundary. An adapter must separately
// enforce trusted executable/arguments, canonical paths, and allowed effects.
export function matchesCommand(command: string, prefixes: readonly string[]): boolean {
  if (prefixes.length === 0) return true
  const input = command.trim()
  return prefixes.some((value) => {
    const p = value.trim()
    return p !== "" && (p === input || input.startsWith(`${p} `) || input.startsWith(`${p}\t`))
  })
}

export function evaluate(items: readonly (ScopedCredential | undefined)[], project: string, command: string):
  { decision: "allow" | "ask" } | { decision: "deny"; reason: Denial } {
  let needsApproval = false
  for (const item of items) {
    if (!item) return { decision: "deny", reason: "missing" }
    if (item.policy === "deny") return { decision: "deny", reason: "denied" }
    if (item.projects.length && !item.projects.some((base) => projectMatches(project, base))) {
      return { decision: "deny", reason: "out_of_scope" }
    }
    if (!matchesCommand(command, item.commands)) return { decision: "deny", reason: "not_allowed" }
    if (item.policy === "ask") needsApproval = true
  }
  return items.length ? { decision: needsApproval ? "ask" : "allow" } : { decision: "deny", reason: "missing" }
}

export function publicDenial(_reason: Denial) {
  return { code: "SECRET_UNAVAILABLE", message: "Secret unavailable." } as const
}
