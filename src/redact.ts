export type RedactionSource = { variable: string; value: Uint8Array }

// Defense in depth for accidental disclosure only. Arbitrary encodings and
// side effects cannot be made safe by a text filter.
export function makeRedactor(sources: readonly RedactionSource[]): (value: string) => string {
  const markers = new Map<string, string>()
  for (const { value, variable } of sources) {
    if (!value.byteLength) continue
    const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    const raw = bytes.toString("utf8")
    const forms = [raw, bytes.toString("base64"), bytes.toString("base64url"),
      bytes.toString("hex"), bytes.toString("hex").toUpperCase(), encodeURIComponent(raw)]
    for (const form of forms) if (form && !markers.has(form)) {
      markers.set(form, `[REDACTED:${/^[A-Z_][A-Z0-9_]*$/i.test(variable) ? variable : "SECRET"}]`)
    }
  }
  const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  if (!markers.size) return (value) => value
  const pattern = new RegExp([...markers.keys()].sort((a, b) => b.length - a.length).map(quote).join("|"), "g")
  return (value) => value.replace(pattern, (match) => markers.get(match) ?? match)
}
