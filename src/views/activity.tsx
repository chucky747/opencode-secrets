import type { Context } from "@opencode/plugin/gui"
import { For, Show } from "solid-js"
import type { AuditEvent } from "../vault"

const decisions: Record<AuditEvent["decision"], string> = {
  allowed: "Allowed", approved: "Approved", denied: "Denied", locked: "Locked",
  out_of_scope: "Outside project scope", not_allowed: "Not allowed",
}

export function ActivityView(props: {
  ui: Context["ui"]; entries?: readonly AuditEvent[]; failed: boolean; pending: boolean; openChat(id: string): void
}) {
  const ui = props.ui
  return <div class="opencode-secrets-activity" aria-busy={props.pending}>
    <Show when={!props.failed} fallback={<p role="alert">Unable to load vault activity.</p>}>
      <Show when={props.entries} fallback={<div role="status" aria-label="Loading activity"><ui.Loader size="small" /></div>}>{(entries) =>
        <For each={entries()} fallback={<p>No vault activity yet.</p>}>{(entry) => (
          <article class="opencode-secrets-field opencode-secrets-audit">
            <h3>{decisions[entry.decision]}{entry.variables.length ? ` · ${entry.variables.join(", ")}` : ""}</h3>
            <time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleString()}</time>
            <Show when={entry.operation}><small>Recipe: {entry.operation}</small></Show>
            <Show when={entry.agent}><small>Agent: {entry.agent}</small></Show>
            <Show when={entry.cwd}><small>Project: {entry.cwd}</small></Show>
            <Show when={entry.exitCode !== null}><small>Exit code: {entry.exitCode}</small></Show>
            <Show when={entry.valueVersions?.length}><small>Credential versions: {entry.valueVersions?.join(", ")}</small></Show>
            <Show when={entry.session}>{(session) => <div><ui.Button variant="ghost" size="small"
              onClick={() => props.openChat(session())}>Open chat</ui.Button></div>}</Show>
          </article>
        )}</For>
      }</Show>
    </Show>
  </div>
}
