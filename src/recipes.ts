export type BuildRecipe = Readonly<{
  id: string
  kind: "github-actions-dispatch"
  owner: string
  repository: string
  workflow: string
  ref: string
}>

export type RecipeOutcome = "accepted" | "not_accepted" | "unavailable" | "cancelled" | "timed_out"

const segment = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/
const refPattern = /^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,254}$/
const keys = ["id", "kind", "owner", "ref", "repository", "workflow"]

// Only use records loaded from the owner-managed, authenticated vault. Validating
// the shape here does not authorize untrusted/agent-supplied recipe definitions.
export function parseRecipe(input: unknown): BuildRecipe {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    Object.keys(input).sort().join(",") !== keys.join(",")) throw new Error("Invalid build recipe.")
  const { id, kind, owner, repository, workflow, ref } = input as Record<string, unknown>
  const safeSegment = (candidate: unknown): candidate is string => typeof candidate === "string" && segment.test(candidate)
  if (kind !== "github-actions-dispatch" || !safeSegment(id) || !safeSegment(owner) ||
    !safeSegment(repository) || !safeSegment(workflow) || typeof ref !== "string" || !refPattern.test(ref) ||
    ref.includes("..") || ref.includes("//") || ref.endsWith("/") || ref.endsWith(".") ||
    ref.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))) throw new Error("Invalid build recipe.")
  return Object.freeze({ id, kind, owner, repository, workflow, ref })
}

interface DispatchOptions {
  signal?: AbortSignal
  timeoutMs?: number
  transport?: typeof fetch
}

// Called only after trusted project and approval checks. The agent supplies
// neither the recipe record nor any of these options.
export async function dispatchBuild(recipe: BuildRecipe, secret: Uint8Array, opts: DispatchOptions = {}): Promise<RecipeOutcome> {
  if (opts.signal?.aborted) return "cancelled"
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(opts.timeoutMs ?? 30_000, 60_000)))
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  let headers: Headers | undefined
  try {
    const fixed = parseRecipe(recipe)
    const value = Buffer.from(secret.buffer, secret.byteOffset, secret.byteLength).toString("utf8")
    if (value.length < 8 || value.length > 512 || !/^[A-Za-z0-9_]+$/.test(value)) return "unavailable"
    const endpoint = new URL(`/repos/${fixed.owner}/${fixed.repository}/actions/workflows/${fixed.workflow}/dispatches`, "https://api.github.com")
    headers = new Headers({
      Authorization: `Bearer ${value}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
    })
    const response = await (opts.transport ?? fetch)(endpoint, {
      method: "POST", redirect: "error", signal, headers, body: JSON.stringify({ ref: fixed.ref }),
    })
    if (response.body) void response.body.cancel().catch(() => undefined)
    if (opts.signal?.aborted) return "cancelled"
    if (timeout.aborted) return "timed_out"
    return response.status === 204 ? "accepted" : "not_accepted"
  } catch {
    if (opts.signal?.aborted) return "cancelled"
    if (timeout.aborted) return "timed_out"
    return "unavailable"
  } finally {
    headers?.delete("Authorization")
  }
}
