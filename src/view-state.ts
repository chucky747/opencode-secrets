import { validPassphrase, validateVariable } from "./validation"

export const SERVICE_UNAVAILABLE = "Secrets service unavailable"
export const OPEN_KEYBIND = "mod+alt+shift+g"

export type VaultStatus = {
  initialized: boolean; locked: boolean; count: number; idleMinutes: 0 | 15 | 60 | 240; retrySeconds: number
}

export function readStatus(value: unknown): VaultStatus {
  if (value && typeof value === "object") {
    const { initialized, locked, count, idleMinutes, retrySeconds } = value as VaultStatus
    if (typeof initialized === "boolean" && typeof locked === "boolean" &&
        Number.isSafeInteger(count) && count >= 0 && Number.isSafeInteger(retrySeconds) && retrySeconds >= 0 &&
        [0, 15, 60, 240].includes(idleMinutes)) return { initialized, locked, count, idleMinutes, retrySeconds }
  }
  throw new Error(SERVICE_UNAVAILABLE)
}

export async function fetchStatus(fetch: () => Promise<unknown>) {
  try { return { status: readStatus(await fetch()) } as const }
  catch { return { error: SERVICE_UNAVAILABLE } as const }
}

export function credentialRequest(input?: string) {
  const variable = input?.trim() ?? ""
  return validateVariable(variable) ? variable : undefined
}

export function passphraseState(value: string, confirmation: string, acknowledged: boolean, busy: boolean) {
  const count = [...value].length
  return {
    hint: `At least 12 characters (${count}/12)`,
    match: confirmation ? (value === confirmation ? "Passphrases match." : "Passphrases do not match.") : "",
    ready: !busy && acknowledged && validPassphrase(value, confirmation),
    label: busy ? "Creating vault…" : validPassphrase(value, confirmation) ? "Create vault" : "Set a passphrase",
  }
}

export function retryLabel(seconds: number) {
  return seconds > 0 ? `Try again in ${seconds}s` : "Unlock"
}
