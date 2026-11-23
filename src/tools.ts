import { realpath } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { dispatchBuild, type RecipeOutcome } from "./recipes"
import { Vault, VaultError, type AuditEvent, type RecipeAuthorization } from "./vault"

const recipeId = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/
const safeSession = /^ses_[a-zA-Z0-9]+$/
const agentId = /^[A-Za-z0-9 _./-]{1,128}$/
const unavailable = () => ({ status: "unavailable", message: "Secret unavailable." } as const)
const locked = () => ({ status: "locked", message: "The vault is locked. Ask the user to unlock it in the Secrets panel." } as const)

export type Invocation = Readonly<{ sessionID: string; agent: string; signal: AbortSignal }>
export type Approval = Readonly<{
  sessionID: string; project: string; agent: string; operation: string; variable: string;
  destination: string; ref: string; recipeRevision: string; valueVersion: number;
}>
type ToolServices = {
  directory(sessionId: string): Promise<string | undefined>
  approve(request: Approval, signal: AbortSignal): Promise<boolean>
  emit(event: "unlock-requested" | "secret-requested", payload: { sessionID: string; variable?: string }): Promise<void>
  adapter?: typeof dispatchBuild
  now?: () => number
}

export class RecipeTools {
  constructor(private readonly vault: Vault, private readonly services: ToolServices) {}

  private async emit(event: "unlock-requested" | "secret-requested", payload: { sessionID: string; variable?: string }) {
    if (safeSession.test(payload.sessionID)) await this.services.emit(event, payload).catch(() => undefined)
  }

  private async project(context: Invocation) {
    if (!safeSession.test(context.sessionID)) return undefined
    const directory = await this.services.directory(context.sessionID)
    if (!directory || !isAbsolute(directory)) return undefined
    return realpath(directory)
  }

  async run(input: unknown, context: Invocation): Promise<{ status: RecipeOutcome | "locked"; message?: string }> {
    let project: string | undefined
    let snapshot: RecipeAuthorization | undefined
    let operation: string | undefined
    let decision: AuditEvent["decision"] = "denied"
    let outcome: RecipeOutcome | "locked" = "unavailable"
    let used = false
    try {
      if (!input || typeof input !== "object" || Object.keys(input).join(",") !== "recipe") return unavailable()
      const { recipe } = input as { recipe: unknown }
      if (typeof recipe !== "string" || !recipeId.test(recipe) || context.signal.aborted) return unavailable()
      if ((await this.vault.status()).locked) {
        decision = outcome = "locked"
        await this.emit("unlock-requested", { sessionID: context.sessionID })
        return locked()
      }
      project = await this.project(context)
      if (!project) return unavailable()
      snapshot = await this.vault.authorizeRecipe(recipe, project)
      operation = snapshot.recipe.id
      if (snapshot.policy === "ask") {
        const request = Object.freeze({
          sessionID: context.sessionID, project, agent: context.agent, operation, variable: snapshot.variable,
          destination: `${snapshot.recipe.owner}/${snapshot.recipe.repository}/${snapshot.recipe.workflow}`,
          ref: snapshot.recipe.ref, recipeRevision: snapshot.revision, valueVersion: snapshot.valueVersion,
        })
        if (!(await this.services.approve(request, context.signal))) return unavailable()
      }
      if (context.signal.aborted || await this.project(context) !== project) return unavailable()
      outcome = await this.vault.beginRecipe(snapshot, (record, secret, leaseSignal) => {
        const signal = AbortSignal.any([context.signal, leaseSignal])
        if (signal.aborted) return Promise.resolve("cancelled" as const)
        used = true
        return (this.services.adapter ?? dispatchBuild)(record, secret, { signal })
      })
      decision = snapshot.policy === "ask" ? "approved" : "allowed"
      return { status: outcome }
    } catch (err) {
      if (err instanceof VaultError && err.code === "LOCKED") {
        decision = outcome = "locked"
        await this.emit("unlock-requested", { sessionID: context.sessionID })
        return locked()
      }
      return unavailable()
    } finally {
      // Only a fixed observation enters the audit; never the exception, the
      // raw model input, or a response from the provider.
      await this.vault.record({
        at: (this.services.now ?? Date.now)(), decision,
        ...(operation === undefined ? {} : { operation }),
        ...(project === undefined ? {} : { cwd: project.slice(0, 1024) }),
        ...(safeSession.test(context.sessionID) ? { session: context.sessionID } : {}),
        ...(agentId.test(context.agent) ? { agent: context.agent } : {}),
        variables: snapshot ? [snapshot.variable] : [],
        valueVersions: snapshot ? [snapshot.valueVersion] : [],
        exitCode: used ? outcome === "accepted" ? 0 : 1 : null,
      }, used && snapshot ? [snapshot.credentialId] : []).catch(() => undefined)
    }
  }

  async list(context: Invocation) {
    try {
      if ((await this.vault.status()).locked) return locked()
      const project = await this.project(context)
      if (!project) return unavailable()
      const recipes = await this.vault.listRecipes()
      const included = await Promise.all(recipes.map(async (binding) => {
        try { return (await this.vault.authorizeRecipe(binding.recipe.id, project)).recipe.id }
        catch { return undefined }
      }))
      return { status: "ready" as const, recipes: included.filter((id): id is string => id !== undefined) }
    } catch { return unavailable() }
  }

  async request(input: unknown, context: Invocation) {
    if (!input || typeof input !== "object" || Object.keys(input).join(",") !== "variable") return unavailable()
    const { variable } = input as { variable: unknown }
    if (typeof variable !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(variable) ||
        !safeSession.test(context.sessionID) || context.signal.aborted) return unavailable()
    await this.emit("secret-requested", { sessionID: context.sessionID, variable })
    return { status: "requested" as const }
  }
}
