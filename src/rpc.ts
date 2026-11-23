import { Rpc } from "@opencode/plugin/rpc"

const str = (maxLength: number) => ({ type: "string", maxLength } as const)
const integer = { type: "integer" } as const
const bool = { type: "boolean" } as const
const nullableInt = { anyOf: [integer, { type: "null" }] } as const
const arr = <const T>(items: T, maxItems: number) => ({ type: "array", items, maxItems } as const)
const obj = <const P, const R extends readonly (keyof P & string)[]>(properties: P, ...required: R) =>
  ({ type: "object", properties, required, additionalProperties: false } as const)
// OpenCode 2.3.2 disallows JSON Schema patterns on RPC contracts.
// The management handler enforces the alphabet as well as checking the token.
const token = { type: "string", minLength: 43, maxLength: 43 } as const
const id = str(100)
const password = str(1024)
const minutes = { type: "integer", enum: [0, 15, 60, 240] } as const
const policy = { type: "string", enum: ["ask", "allow", "deny"] } as const
const fields = { name: str(128), variable: str(128), description: str(512), projects: arr(str(1024), 32),
  commands: arr(str(512), 32), policy } as const
const item = obj(fields, "name", "variable")
const itemMetadata = obj({
  ...fields, id, valueVersion: integer, createdAt: integer, updatedAt: integer, lastUsedAt: nullableInt, useCount: integer,
}, "id", "name", "variable", "description", "projects", "commands", "policy", "valueVersion", "createdAt", "updatedAt", "lastUsedAt", "useCount")
const recipe = obj({
  id, kind: { const: "github-actions-dispatch" }, owner: str(100), repository: str(100), workflow: str(100), ref: str(255),
}, "id", "kind", "owner", "repository", "workflow", "ref")
const recipeBinding = obj({ recipe, credentialId: id, revision: id }, "recipe", "credentialId", "revision")
const tokenObject = obj({ token }, "token")
const idToken = obj({ id, token }, "id", "token")
const ok = obj({ ok: { const: true } }, "ok")
const audit = obj({
  at: integer, decision: { type: "string", enum: ["allowed", "approved", "denied", "locked", "out_of_scope", "not_allowed"] },
  variables: arr(str(128), 16), exitCode: nullableInt, session: id, agent: str(128), operation: id,
  cwd: str(1024), valueVersions: arr(integer, 16),
}, "at", "decision", "variables", "exitCode")
const approvalRequest = obj({
  sessionID: id, project: str(1024), agent: str(128), operation: id, variable: str(128),
  destination: str(512), ref: str(255), recipeRevision: id, valueVersion: integer,
}, "sessionID", "project", "agent", "operation", "variable", "destination", "ref", "recipeRevision", "valueVersion")
const approval = obj({ id, request: approvalRequest, expiresAt: integer }, "id", "request", "expiresAt")
const managementErrors = { unavailable: obj({ retrySeconds: integer }) } as const

const methods = {
    status: { input: obj({}), output: obj({ initialized: bool, locked: bool, count: integer, idleMinutes: minutes, retrySeconds: integer }, "initialized", "locked", "count", "idleMinutes", "retrySeconds") },
    activity: { input: obj({}), output: obj({ entries: arr(audit, 1000) }, "entries") },
    create: { input: obj({ passphrase: password, confirmation: password, acknowledged: bool }, "passphrase", "confirmation", "acknowledged"), output: tokenObject },
    unlock: { input: obj({ passphrase: password }, "passphrase"), output: tokenObject },
    lock: { input: tokenObject, output: ok },
    reset: { input: obj({ token, confirmation: str(32) }, "token", "confirmation"), output: ok },
    change: { input: obj({ token, old: password, next: password, confirmation: password }, "token", "old", "next", "confirmation"), output: tokenObject },
    setAutoLock: { input: obj({ token, minutes }, "token", "minutes"), output: ok },
    list: { input: tokenObject, output: obj({ items: arr(itemMetadata, 4096) }, "items") },
    add: { input: obj({ token, item, value: str(65_536) }, "token", "item", "value"), output: itemMetadata },
    update: { input: obj({ token, id, item }, "token", "id", "item"), output: itemMetadata },
    replace: { input: obj({ token, id, value: str(65_536) }, "token", "id", "value"), output: itemMetadata },
    remove: { input: idToken, output: ok },
    reveal: { input: obj({ token, id, version: integer, passphrase: password }, "token", "id", "version"), output: obj({ value: str(65_536) }, "value") },
    recipes: { input: tokenObject, output: obj({ recipes: arr(recipeBinding, 64) }, "recipes") },
    setRecipe: { input: obj({ token, recipe, credentialId: id }, "token", "recipe", "credentialId"), output: recipeBinding },
    removeRecipe: { input: idToken, output: ok },
    pendingApprovals: { input: tokenObject, output: obj({ approvals: arr(approval, 32) }, "approvals"), errors: managementErrors },
    decideApproval: { input: obj({ token, id, approved: bool }, "token", "id", "approved"), output: ok, errors: managementErrors },
} as const

export const SecretsRpc = Rpc.define({
  id: "opencode-secrets.vault",
  methods: Object.fromEntries(Object.entries(methods).map(([key, method]) =>
    [key, { ...method, errors: managementErrors }])) as {
    [K in keyof typeof methods]: (typeof methods)[K] & { errors: typeof managementErrors }
  },
  events: {
    "approval-requested": { schema: obj({}) },
    "unlock-requested": { schema: obj({ sessionID: id }, "sessionID") },
    "secret-requested": { schema: obj({ sessionID: id, variable: str(128) }, "sessionID", "variable") },
  },
})
