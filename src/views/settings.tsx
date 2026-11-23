import type { Context, DialogHandle } from "@opencode/plugin/gui"
import { createSignal, onCleanup, Show } from "solid-js"
import { canChangePassphrase, confirmVaultReset, DATA_FOLDER, idleMinutes, IDLE_OPTIONS, RESET_CONFIRMATION, type IdleMinutes, type PassphraseChange } from "../settings-state"
import { passphraseState } from "../view-state"

type SettingsActions = {
  active(): boolean
  setAutoLock(minutes: IdleMinutes): Promise<boolean>
  change(input: PassphraseChange): Promise<boolean>
  reset(confirmation: typeof RESET_CONFIRMATION): Promise<boolean>
}

export function VaultSettings(props: {
  ctx: Pick<Context, "ui" | "dialogs" | "toast">
  idle: IdleMinutes
  actions(): SettingsActions | undefined
}) {
  const { ui, dialogs, toast } = props.ctx
  const [draft, setDraft] = createSignal<IdleMinutes>()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  let dialog: DialogHandle | undefined
  let live = true
  onCleanup(() => { live = false; dialog?.close() })

  async function save() {
    const actions = props.actions()
    const minutes = draft()
    if (busy() || !actions || minutes === undefined || minutes === props.idle) return
    setBusy(true)
    setError("")
    try {
      if (!await actions.setAutoLock(minutes)) {
        if (live) setError("Unable to update auto-lock.")
      } else if (live) {
        setDraft(undefined)
        toast.show({ title: "Auto-lock updated", variant: "success" })
      }
    } finally { if (live) setBusy(false) }
  }

  function change() {
    const actions = props.actions()
    if (!actions || busy()) return
    dialog?.close()
    dialog = dialogs.open((handle) => <ChangePassphrase ui={ui} handle={handle} change={actions.change}
      saved={() => toast.show({ title: "Passphrase changed", variant: "success" })} />)
  }

  async function reset() {
    const actions = props.actions()
    if (!actions || busy()) return
    setBusy(true)
    setError("")
    try {
      const result = await confirmVaultReset(
        () => dialogs.confirm({
          title: "Reset vault?", description: "This permanently deletes all saved secrets, recipes, and vault activity.",
          danger: true, confirm: "Continue to reset", cancel: "Cancel",
        }),
        () => dialogs.prompt({
          title: "Confirm vault reset", description: `Type ${RESET_CONFIRMATION} exactly to delete this vault.`,
          submit: "Reset vault",
        }),
        () => live && actions.active(),
        actions.reset,
      )
      if (result === "reset") toast.show({ title: "Vault reset", variant: "success" })
      else if (live && result !== "cancelled") setError(result === "mismatch"
        ? `Type ${RESET_CONFIRMATION} exactly. The vault was not reset.` : "Unable to reset vault.")
    } catch { if (live) setError("Unable to reset vault.") }
    finally { if (live) setBusy(false) }
  }

  return (
    <>
      <ui.SettingsSection title="Vault">
        <ui.SettingsRow title="Auto-lock" description="Lock the vault after inactivity.">
          <ui.Select label="Auto-lock" options={IDLE_OPTIONS} value={String(draft() ?? props.idle)}
            onChange={(value) => setDraft(idleMinutes(value))} disabled={busy()} />
        </ui.SettingsRow>
        <ui.SettingsRow title="Data directory" description="Your per-user app data folder. Set OPENCODE_SECRETS_DIR to use another absolute path.">
          <code>{DATA_FOLDER}</code>
        </ui.SettingsRow>
      </ui.SettingsSection>
      <Show when={error()}><p role="alert" class="opencode-secrets-error">{error()}</p></Show>
      <div class="opencode-secrets-actions">
        <ui.Menu label="Vault actions" disabled={busy()} items={[
          { label: "Change passphrase…", onSelect: change },
          { label: "Reset vault…", onSelect: () => void reset() },
        ]} />
        <ui.Button variant="contrast" busy={busy()} disabled={draft() === undefined || draft() === props.idle}
          onClick={() => void save()}>Save auto-lock</ui.Button>
      </div>
    </>
  )
}

function ChangePassphrase(props: {
  ui: Context["ui"]; handle: DialogHandle; change(input: PassphraseChange): Promise<boolean>; saved(): void
}) {
  const ui = props.ui
  const [old, setOld] = createSignal("")
  const [next, setNext] = createSignal("")
  const [confirmation, setConfirmation] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  const clear = () => { setOld(""); setNext(""); setConfirmation("") }
  let live = true
  onCleanup(() => { live = false; clear() })
  const ready = () => !busy() && canChangePassphrase({ old: old(), next: next(), confirmation: confirmation() })
  const hints = () => passphraseState(next(), confirmation(), true, busy())

  async function submit() {
    if (!ready()) return
    setBusy(true)
    setFailed(false)
    const input = { old: old(), next: next(), confirmation: confirmation() }
    clear()
    let success = false
    try { success = await props.change(input) }
    finally {
      input.old = input.next = input.confirmation = ""
      if (live) {
        setBusy(false)
        if (success) { props.saved(); props.handle.close() }
        else setFailed(true)
      }
    }
  }

  return (
    <ui.Dialog title="Change passphrase" description="The new passphrase replaces the current one. There is no recovery.">
      <div class="opencode-secrets-form opencode-secrets-dialog-content">
        <div class="opencode-secrets-field"><span>Current passphrase</span>
          <ui.TextInput type="password" label="Current passphrase" value={old()} onInput={setOld} disabled={busy()} autofocus />
        </div>
        <div class="opencode-secrets-field"><span>New passphrase</span>
          <ui.TextInput type="password" label="New passphrase" value={next()} onInput={setNext} disabled={busy()} />
          <small aria-live="polite">{hints().hint}</small>
        </div>
        <div class="opencode-secrets-field"><span>Confirm new passphrase</span>
          <ui.TextInput type="password" label="Confirm new passphrase" value={confirmation()} onInput={setConfirmation}
            disabled={busy()} onSubmit={() => void submit()} />
          <small aria-live="polite">{hints().match}</small>
        </div>
        <Show when={failed()}><p role="alert" class="opencode-secrets-error">Unable to change passphrase.</p></Show>
        <div class="opencode-secrets-actions">
          <ui.Button variant="ghost" onClick={props.handle.close}>Cancel</ui.Button>
          <ui.Button variant="contrast" busy={busy()} disabled={!ready()} onClick={() => void submit()}>
            {busy() ? "Changing passphrase…" : "Change passphrase"}
          </ui.Button>
        </div>
      </div>
    </ui.Dialog>
  )
}
