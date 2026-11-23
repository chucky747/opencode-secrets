import type { Context } from "@opencode/plugin/gui"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { COPIED_MS, makeExpiry, REVEAL_MS, validSecretValue } from "../secret-view-state"
import type { Credential, CredentialInput } from "../vault"
import { NewSecretView } from "./secrets"
import type { PaneHeading } from "./pane-heading"

export type DetailActions = {
  active(): boolean
  update(item: CredentialInput): Promise<boolean>
  replace(value: string): Promise<boolean>
  remove(): Promise<boolean>
  reveal(version: number, passphrase: string): Promise<string | undefined>
}

export function SecretDetail(props: {
  ctx: Pick<Context, "ui" | "dialogs" | "system" | "toast">
  item: Credential; project?: string; existing: readonly string[]; visible: boolean
  actions(): DetailActions | undefined; back(): void; mountHeading(heading: PaneHeading): () => void
}) {
  const { ui, dialogs, system, toast } = props.ctx
  const [mode, setMode] = createSignal<"detail" | "edit" | "replace">("detail")
  const [clearValue, setClearValue] = createSignal<string>()
  const [copied, setCopied] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [replacement, setReplacement] = createSignal("")
  const [showReplacement, setShowReplacement] = createSignal(false)
  let live = true
  let disclosure = 0
  const revealTimer = makeExpiry(setTimeout, clearTimeout, () => setClearValue(undefined), REVEAL_MS)
  const copyTimer = makeExpiry(setTimeout, clearTimeout, () => setCopied(false), COPIED_MS)
  const hide = () => { ++disclosure; revealTimer.clear(); setClearValue(undefined) }
  const clearCopy = () => { copyTimer.clear(); setCopied(false) }
  function clearFields() { hide(); clearCopy(); setReplacement(""); setShowReplacement(false) }
  onCleanup(() => { live = false; clearFields() })
  // Catalog polling supplies fresh metadata objects even when the value is unchanged.
  const credentialID = createMemo(() => props.item.id)
  const valueVersion = createMemo(() => props.item.valueVersion)
  const visible = createMemo(() => props.visible)
  createEffect(() => { credentialID(); valueVersion(); visible(); clearFields() })

  function navigate(next: "detail" | "edit" | "replace") {
    clearFields()
    setError("")
    setMode(next)
  }

  async function disclose(copy: boolean) {
    const actions = props.actions()
    if (busy() || !props.visible || !actions?.active()) return
    hide()
    clearCopy()
    setBusy(true)
    setError("")
    const request = disclosure
    const version = props.item.valueVersion
    const valid = () => live && request === disclosure && props.visible && actions.active() && props.item.valueVersion === version
    let passphrase: string | undefined
    let value: string | undefined
    try {
      passphrase = await dialogs.prompt({
        title: copy ? "Confirm to copy" : "Confirm to reveal",
        description: copy ? "Copies to your system clipboard. Other apps and clipboard history may retain the value."
          : "Enter the master passphrase to show this value for 30 seconds.",
        secret: true, submit: copy ? "Copy secret" : "Reveal secret",
      })
      if (passphrase === undefined || !valid()) return
      value = await actions.reveal(version, passphrase)
      passphrase = undefined
      if (!valid()) return
      if (value === undefined) throw new Error()
      if (copy) {
        await system.copy(value)
        if (valid()) { setCopied(true); copyTimer.start() }
      } else { setClearValue(value); revealTimer.start() }
    } catch { if (valid()) setError(copy ? "Unable to copy secret." : "Unable to reveal secret.") }
    finally {
      passphrase = value = undefined
      if (live) setBusy(false)
    }
  }

  async function replace() {
    const actions = props.actions()
    if (busy() || !actions?.active() || !validSecretValue(replacement())) return
    setError("")
    setBusy(true)
    try {
      const result = actions.replace(replacement())
      clearFields()
      if (await result) {
        if (live) { toast.show({ title: "Secret value replaced", variant: "success" }); navigate("detail") }
      } else if (live) setError("Unable to replace secret value.")
    } catch { if (live) setError("Unable to replace secret value.") }
    finally { if (live) setBusy(false) }
  }

  async function remove() {
    const actions = props.actions()
    if (busy() || !actions?.active()) return
    hide()
    setBusy(true)
    setError("")
    try {
      if (!await dialogs.confirm({ title: "Delete secret?", description: "This also removes any recipes bound to this secret.",
        danger: true, confirm: "Delete secret" }) || !live || !actions.active()) return
      if (await actions.remove()) {
        toast.show({ title: "Secret deleted", variant: "success" })
        if (live) props.back()
      } else if (live) setError("Unable to delete secret.")
    } catch { if (live) setError("Unable to delete secret.") }
    finally { if (live) setBusy(false) }
  }

  onCleanup(props.mountHeading({
    get title() { return props.item.name },
    back() { clearFields(); props.back() },
    actions: () => <ui.Menu label="Secret actions" disabled={busy()} items={[
      { label: "Edit details…", onSelect: () => navigate("edit") },
      { label: "Replace value…", onSelect: () => navigate("replace") },
      { label: "Delete secret…", onSelect: () => void remove() },
    ]} />,
  }))

  return (
    <>
      <Show when={mode() === "detail"}>
        <div class="opencode-secrets-major-groups">
          <ui.SettingsSection>
            <ui.SettingsRow title="Variable"><code class="opencode-secrets-row-value">{props.item.variable}</code></ui.SettingsRow>
            <ui.SettingsRow title="Description"><span class="opencode-secrets-row-value">{props.item.description || "None"}</span></ui.SettingsRow>
            <ui.SettingsRow title="Policy">{props.item.policy === "ask" ? "Ask each time" : props.item.policy === "allow" ? "Always allow" : "Deny"}</ui.SettingsRow>
            <ui.SettingsRow title="Projects"><div class="opencode-secrets-row-value"><For each={props.item.projects} fallback="All projects">{(path) => <div>{path}</div>}</For></div></ui.SettingsRow>
            <ui.SettingsRow title="Value version">{props.item.valueVersion}</ui.SettingsRow>
            <ui.SettingsRow title="Last used">{props.item.lastUsedAt === null ? "Never" : new Date(props.item.lastUsedAt).toLocaleString()}</ui.SettingsRow>
            <ui.SettingsRow title="Uses">{props.item.useCount}</ui.SettingsRow>
          </ui.SettingsSection>
          <div class="opencode-secrets-field">
            <h3>Credential value</h3>
            <Show when={clearValue()} fallback={<small>Value hidden</small>}><span class="opencode-secrets-value">{clearValue()}</span></Show>
            <div class="opencode-secrets-actions">
              <ui.Button variant="contrast" busy={busy()} onClick={() => clearValue() === undefined ? void disclose(false) : hide()}>
                {clearValue() === undefined ? "Reveal value" : "Hide value"}
              </ui.Button>
              <ui.Button variant="neutral" disabled={busy()} onClick={() => void disclose(true)}>Copy value</ui.Button>
              <small aria-live="polite">{copied() ? "Copied!" : ""}</small>
            </div>
          </div>
        </div>
      </Show>
      <Show when={mode() === "edit"}>
        <NewSecretView ui={ui} item={props.item} initialVariable="" existing={props.existing} project={props.project}
          submit={(item) => props.actions()?.update(item) ?? Promise.resolve(false)}
          cancel={() => navigate("detail")} saved={() => { toast.show({ title: "Secret details saved", variant: "success" }); navigate("detail") }} />
      </Show>
      <Show when={mode() === "replace"}>
        <form class="opencode-secrets-form" onSubmit={(event) => { event.preventDefault(); void replace() }}>
          <ui.TextInput label="New credential value" type={showReplacement() ? "text" : "password"} autofocus
            disabled={busy()} value={replacement()} onInput={setReplacement} />
          <div class="opencode-secrets-actions">
            <ui.Button variant="ghost" onClick={() => setShowReplacement(!showReplacement())}>{showReplacement() ? "Hide value" : "Show value"}</ui.Button>
            <ui.Button variant="ghost" onClick={() => navigate("detail")}>Cancel</ui.Button>
            <ui.Button variant="contrast" type="submit" busy={busy()} disabled={!validSecretValue(replacement())}>Replace value</ui.Button>
          </div>
        </form>
      </Show>
      <Show when={error()}><p role="alert" class="opencode-secrets-error">{error()}</p></Show>
    </>
  )
}
