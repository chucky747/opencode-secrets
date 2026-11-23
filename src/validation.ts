const RESERVED = /^(PATH|HOME|USERPROFILE|SYSTEMROOT|COMSPEC|PATHEXT|TEMP|TMP|SHELL|NODE_OPTIONS|LD_.*|DYLD_.*|BUN_.*|OPENCODE_.*)$/i

export function validateVariable(variable: string, existing: readonly string[] = []): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(variable) &&
    !RESERVED.test(variable) && !existing.some((value) => value.toUpperCase() === variable.toUpperCase())
}

export function validPassphrase(value: string, confirmation = value): boolean {
  return value === confirmation && !!value.trim() && value.length <= 1024 && [...value].length >= 12
}
