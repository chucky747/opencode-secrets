import { validPassphrase } from "./validation"

export const IDLE_OPTIONS = [
  { value: "0", label: "Off" }, { value: "15", label: "15 minutes" },
  { value: "60", label: "1 hour" }, { value: "240", label: "4 hours" },
] as const
export type IdleMinutes = 0 | 15 | 60 | 240
export type PassphraseChange = { old: string; next: string; confirmation: string }
export const RESET_CONFIRMATION = "RESET VAULT"
export const ISOLATED_VAULT_FOLDER = "isolated-vault"
/** Shown in Settings; the server resolves the actual per-platform path (see vaultDirectory). */
export const DATA_FOLDER = "opencode-secrets"

export function idleMinutes(value: string): IdleMinutes | undefined {
  return IDLE_OPTIONS.some((option) => option.value === value) ? Number(value) as IdleMinutes : undefined
}

export function canChangePassphrase(input: PassphraseChange): boolean {
  return input.old.length > 0 && input.old.length <= 1024 && validPassphrase(input.next, input.confirmation)
}

export async function confirmVaultReset(
  confirm: () => Promise<boolean>,
  prompt: () => Promise<string | undefined>,
  stillAuthorized: () => boolean,
  reset: (confirmation: typeof RESET_CONFIRMATION) => Promise<boolean>,
): Promise<"cancelled" | "mismatch" | "failed" | "reset"> {
  if (!stillAuthorized() || !await confirm() || !stillAuthorized()) return "cancelled"
  const typed = await prompt()
  if (typed === undefined || !stillAuthorized()) return "cancelled"
  if (typed !== RESET_CONFIRMATION) return "mismatch"
  return await reset(RESET_CONFIRMATION) ? "reset" : "failed"
}
