import { randomUUID } from "node:crypto"
import type { Approval } from "./tools"

export type PendingApproval = Readonly<{ id: string; request: Approval; expiresAt: number }>

// The server owns this queue. Transport handlers must authenticate the
// panel's vault capability before reading or deciding any request.
export class RecipeApprovals {
  private readonly pending = new Map<string, { entry: PendingApproval; finish(approved: boolean): void }>()

  constructor(
    private readonly notify: () => void = () => {},
    private readonly timeoutMs = 120_000,
    private readonly now = Date.now,
  ) {}

  ask(request: Approval, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted || this.pending.size >= 32) return Promise.resolve(false)
    const entry = Object.freeze({ id: randomUUID(), request: Object.freeze({ ...request }), expiresAt: this.now() + this.timeoutMs })
    return new Promise((resolve) => {
      const onAbort = () => finish(false)
      const finish = (approved: boolean) => {
        if (!this.pending.delete(entry.id)) return
        clearTimeout(timer)
        signal.removeEventListener("abort", onAbort)
        resolve(approved && !signal.aborted && this.now() < entry.expiresAt)
        this.publish()
      }
      const timer = setTimeout(onAbort, this.timeoutMs)
      this.pending.set(entry.id, { entry, finish })
      signal.addEventListener("abort", onAbort, { once: true })
      if (signal.aborted) onAbort()
      else this.publish()
    })
  }

  list() {
    return [...this.pending.values()].filter(({ entry }) => entry.expiresAt > this.now()).map(({ entry }) => entry)
  }

  decide(id: string, approved: boolean): boolean {
    const pending = this.pending.get(id)
    if (!pending || pending.entry.expiresAt <= this.now() || typeof approved !== "boolean") return false
    pending.finish(approved)
    return true
  }

  cancel() {
    for (const { finish } of this.pending.values()) finish(false)
  }

  private publish() {
    try { this.notify() } catch { /* A missing panel cannot approve; the request expires. */ }
  }
}
