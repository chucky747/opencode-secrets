import { Error as ToolError } from "@opencode/plugin/promise/tool"

export type Redact = (value: string) => string
const MAX_DEPTH = 32

// Rewrites strings in plain JSON-like values. Other objects are left as they
// are: this is defense in depth for accidental disclosure, not a boundary.
export function redactDeep(value: unknown, redact: Redact, depth = 0): unknown {
  if (typeof value === "string") return redact(value)
  if (depth >= MAX_DEPTH || value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return value.map((entry) => redactDeep(entry, redact, depth + 1))
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return value
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, redactDeep(entry, redact, depth + 1)]))
}

type Completed = { readonly status: "completed"; result: unknown }
type Failed = { readonly status: "error"; error: ToolError }
export type AfterInput = Completed | Failed

function defectText(defect: unknown) {
  if (defect instanceof Error) return [String(defect), defect.stack ?? ""].join("\n")
  try { return typeof defect === "string" ? defect : JSON.stringify(defect) ?? String(defect) } catch { return String(defect) }
}

/** Mutates the `tool.execute.after` input so the model and transcript see markers instead of known values. */
export function scrubAfter(input: AfterInput, redact: Redact) {
  if (input.status === "completed") {
    input.result = redactDeep(input.result, redact)
    return
  }
  const error = input.error
  const message = redact(error.message)
  const metadata = error.metadata === undefined ? undefined : redactDeep(error.metadata, redact) as Record<string, unknown>
  // A defect whose text would change is dropped rather than partially rewritten.
  const defect = error.error !== undefined && redact(defectText(error.error)) === defectText(error.error) ? error.error : undefined
  input.error = new ToolError({
    message,
    ...(metadata === undefined ? {} : { metadata }),
    ...(defect === undefined ? {} : { error: defect }),
  })
}
