import type { Context } from "@opencode/plugin/gui"
import { createSignal, For, onCleanup, Show } from "solid-js"
import { parseRecipe, type BuildRecipe } from "../recipes"
import type { Credential, RecipeBinding } from "../vault"
import type { PaneHeading } from "./pane-heading"

export type RecipeActions = {
  active(): boolean
  save(recipe: BuildRecipe, credentialId: string): Promise<boolean>
  remove(id: string): Promise<boolean>
}

export function RecipeView(props: {
  ctx: Pick<Context, "dialogs" | "ui" | "toast">
  credentials: readonly Credential[]; bindings?: readonly RecipeBinding[]; failed: boolean
  retry(): void; back(): void; actions(): RecipeActions | undefined; mountHeading(heading: PaneHeading): () => void
}) {
  const { dialogs, ui, toast } = props.ctx
  const [edit, setEdit] = createSignal<{ binding?: RecipeBinding }>()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  let live = true
  onCleanup(() => { live = false })

  async function remove(binding: RecipeBinding) {
    const actions = props.actions()
    if (busy() || !actions?.active()) return
    setBusy(true)
    setError("")
    try {
      if (!await dialogs.confirm({ title: "Delete build recipe?", description: "This removes the binding without deleting the credential.",
        confirm: "Delete recipe", danger: true }) || !live || !actions.active()) return
      if (await actions.remove(binding.recipe.id)) toast.show({ title: "Build recipe deleted", variant: "success" })
      else if (live) setError("Unable to delete build recipe.")
    } catch { if (live) setError("Unable to delete build recipe.") }
    finally { if (live) setBusy(false) }
  }

  onCleanup(props.mountHeading({
    get title() { return edit() ? (edit()?.binding ? "Edit build recipe" : "New build recipe") : "Build recipes" },
    back() { if (edit()) setEdit(undefined); else props.back() },
    actions: () => <Show when={!edit() && props.bindings && !props.failed}>
      <ui.Button variant="contrast" size="small" disabled={busy() || !props.credentials.length} onClick={() => setEdit({})}>New recipe</ui.Button>
    </Show>,
  }))

  return <>
    <Show when={edit()} keyed fallback={
      <Show when={!props.failed} fallback={<div>
        <p role="alert">Unable to load build recipes.</p>
        <ui.Button variant="contrast" onClick={props.retry}>Retry</ui.Button>
      </div>}>
        <Show when={props.bindings} fallback={<div role="status" aria-label="Loading recipes"><ui.Loader size="small" /></div>}>{(bindings) =>
          <For each={bindings()} fallback={<p>{props.credentials.length ? "No build recipes saved." : "Add a secret before creating a build recipe."}</p>}>
            {(binding) => <div class="opencode-secrets-field">
              <div class="opencode-secrets-actions">
                <h3>{binding.recipe.id}</h3>
                <ui.Menu label={`Actions for ${binding.recipe.id}`} disabled={busy()} items={[
                  { label: "Edit recipe…", onSelect: () => setEdit({ binding }) },
                  { label: "Delete recipe…", onSelect: () => void remove(binding) },
                ]} />
              </div>
              <small>{binding.recipe.owner}/{binding.recipe.repository} · {binding.recipe.workflow} at {binding.recipe.ref}</small>
              <small>Credential: {props.credentials.find(({ id }) => id === binding.credentialId)?.variable ?? "Unavailable"}</small>
            </div>}
          </For>
        }</Show>
      </Show>
    }>{(form) => <RecipeForm ui={ui} binding={form.binding} credentials={props.credentials} ids={(props.bindings ?? []).map(({ recipe }) => recipe.id)}
      cancel={() => setEdit(undefined)} submit={async (recipe, credentialId) => {
        const actions = props.actions()
        if (!actions?.active()) return false
        if (!await dialogs.confirm({
          title: form.binding ? "Save recipe changes?" : "Trust this build recipe?",
          description: `${recipe.owner}/${recipe.repository} · ${recipe.workflow} · ${recipe.ref}. ` +
            "The bound credential’s approval policy applies. With Always allow, an agent can request this workflow without another prompt.",
          confirm: "Save recipe",
        }) || !live || edit() !== form || !actions.active()) return false
        return actions.save(recipe, credentialId)
      }} saved={() => { setEdit(undefined); toast.show({ title: "Build recipe saved", variant: "success" }) }} />}
    </Show>
    <Show when={error()}><p role="alert" class="opencode-secrets-error">{error()}</p></Show>
  </>
}

function RecipeForm(props: {
  ui: Context["ui"]; binding?: RecipeBinding; credentials: readonly Credential[]; ids: string[]
  cancel(): void; saved(): void; submit(recipe: BuildRecipe, credentialId: string): Promise<boolean>
}) {
  const ui = props.ui
  const fields = [["id", "Recipe ID"], ["owner", "GitHub owner"], ["repository", "Repository"], ["workflow", "Workflow"], ["ref", "Git ref"]] as const
  const [draft, setDraft] = createSignal(props.binding?.recipe ?? { id: "", kind: "github-actions-dispatch", owner: "", repository: "", workflow: "", ref: "" })
  const [credential, setCredential] = createSignal<string>(props.binding?.credentialId ?? "")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal(false)
  let live = true
  onCleanup(() => { live = false })
  function validated() {
    if (!props.credentials.some(({ id }) => id === credential()) || (!props.binding && props.ids.includes(draft().id))) return
    try { return parseRecipe(draft()) } catch { return undefined }
  }
  async function save() {
    const recipe = validated()
    if (busy() || !recipe) return
    setBusy(true)
    setError(false)
    try {
      const ok = await props.submit(recipe, credential())
      if (live && ok) props.saved()
      else if (live) setError(true)
    } catch { if (live) setError(true) }
    finally { if (live) setBusy(false) }
  }
  return <form class="opencode-secrets-form" onSubmit={(event) => { event.preventDefault(); void save() }}>
    <small>GitHub Actions only. Define the repository, workflow and ref; credentials are never passed as workflow inputs.</small>
    <For each={fields}>{([key, label]) => <div class="opencode-secrets-field">
      <span>{label}</span>
      <ui.TextInput label={label} value={draft()[key]} disabled={busy() || (key === "id" && !!props.binding)}
        onInput={(input) => setDraft((current) => ({ ...current, [key]: input.trim() }))} />
    </div>}</For>
    <div class="opencode-secrets-field"><span>Bound credential</span>
      <ui.Select label="Bound credential" value={credential() || undefined} onChange={setCredential}
        options={props.credentials.map((item) => ({ value: item.id, label: item.variable }))} disabled={busy()} />
    </div>
    <Show when={error()}><p role="alert" class="opencode-secrets-error">Recipe not saved. Try again if you still trust this workflow.</p></Show>
    <div class="opencode-secrets-actions">
      <ui.Button variant="ghost" onClick={props.cancel}>Cancel</ui.Button>
      <ui.Button type="submit" variant="contrast" busy={busy()} disabled={!validated()}>Save recipe</ui.Button>
    </div>
  </form>
}
