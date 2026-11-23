import type { Context } from "@opencode/plugin/gui"
import { createSignal, For, onCleanup, Show } from "solid-js"
import type { Credential, CredentialInput } from "../vault"
import { POLICIES, validMetadata, validProject, validSecretValue } from "../secret-view-state"

export function NewSecretView(props: {
  ui: Context["ui"]; initialVariable: string; project?: string
  existing?: readonly string[]; item?: Credential
  submit(item: CredentialInput, value: string): Promise<boolean>; cancel(): void; saved(): void
}) {
  const ui = props.ui
  const editing = props.item
  const [name, setName] = createSignal(editing?.name ?? "")
  const [variable, setVariable] = createSignal(editing?.variable ?? props.initialVariable)
  const [description, setDescription] = createSignal(editing?.description ?? "")
  const [value, setValue] = createSignal("")
  const [show, setShow] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  const [policy, setPolicy] = createSignal<"ask" | "allow" | "deny">(editing?.policy ?? "ask")
  const [projects, setProjects] = createSignal<string[]>([...editing?.projects ?? []])
  const [projectInput, setProjectInput] = createSignal("")
  const metadata = () => ({ name: name().trim(), variable: variable(), description: description(), policy: policy(),
    projects: projects(), commands: editing?.commands ?? [] })
  function canAddProject(path: string) { return validProject(path) && projects().length < 32 && !projects().includes(path) }
  function addProject(path: string) {
    if (!canAddProject(path)) return
    setProjects((current) => [...current, path])
    setProjectInput("")
  }
  let active = true
  onCleanup(() => { active = false; setValue("") })
  const ready = () => !busy() && !projectInput().trim() && validMetadata(metadata(), props.existing) &&
    (editing !== undefined || validSecretValue(value()))

  async function save() {
    if (!ready()) return
    setBusy(true)
    setFailed(false)
    const result = props.submit(metadata(), value())
    setShow(false)
    setValue("")
    const saved = await result.catch(() => false)
    if (!active) return
    setBusy(false)
    if (saved) props.saved()
    else setFailed(true)
  }

  return (
    <form class="opencode-secrets-form" onSubmit={(event) => { event.preventDefault(); void save() }}>
      <div class="opencode-secrets-field"><span>Name</span>
        <ui.TextInput label="Name" value={name()} onInput={setName} autofocus disabled={busy()} />
      </div>
      <div class="opencode-secrets-field"><span>Variable name</span>
        <ui.TextInput label="Variable name" value={variable()} onInput={setVariable} disabled={busy()} />
      </div>
      <div class="opencode-secrets-field"><span>Description</span>
        <ui.TextInput label="Description" value={description()} onInput={setDescription} disabled={busy()} />
        <small>Do not put credentials in names or descriptions.</small>
      </div>
      <Show when={!editing}><div class="opencode-secrets-field"><span>Credential value</span>
        <ui.TextInput label="Credential value" type={show() ? "text" : "password"} value={value()} onInput={setValue} disabled={busy()} />
        <div><ui.Button variant="ghost" size="small" onClick={() => setShow(!show())} disabled={busy()}>
          {show() ? "Hide value" : "Show value"}
        </ui.Button></div>
      </div></Show>
      <div class="opencode-secrets-field"><span>Approval policy</span>
        <ui.Select label="Approval policy" value={policy()} onChange={setPolicy} disabled={busy()}
          options={POLICIES} />
      </div>
      <div class="opencode-secrets-field">
        <h3>Project limits</h3>
        <small>{projects().length ? "Only these directories and their subdirectories can use this secret." : "This secret is available in all projects."}</small>
        <For each={projects()}>{(path) => <div class="opencode-secrets-actions">
          <code>{path}</code>
          <ui.IconButton icon="close-small" label={`Remove project ${path}`} disabled={busy()}
            onClick={() => setProjects((current) => current.filter((entry) => entry !== path))} />
        </div>}</For>
        <ui.TextInput label="Project directory" placeholder="Absolute project directory" value={projectInput()}
          onInput={setProjectInput} onSubmit={(input) => addProject(input.trim())} disabled={busy()} />
        <div class="opencode-secrets-actions">
          <ui.Button variant="neutral" disabled={busy() || !canAddProject(projectInput().trim())}
            onClick={() => addProject(projectInput().trim())}>Add project</ui.Button>
          <Show when={props.project}>{(project) => <ui.Button variant="ghost" disabled={busy() || !canAddProject(project())}
            onClick={() => addProject(project())}>Use current project</ui.Button>}</Show>
        </div>
      </div>
      <Show when={failed()}><p role="alert" class="opencode-secrets-error">{editing
        ? "Unable to save secret details." : "Unable to add secret. Check the name and enter the value again."}</p></Show>
      <div class="opencode-secrets-actions">
        <ui.Button variant="ghost" onClick={props.cancel}>Cancel</ui.Button>
        <ui.Button type="submit" variant="contrast" busy={busy()} disabled={!ready()}>{editing ? "Save details" : "Add secret"}</ui.Button>
      </div>
    </form>
  )
}
