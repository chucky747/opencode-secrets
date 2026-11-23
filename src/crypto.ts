import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto"

const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
export const SCRYPT_DEFAULT = Object.freeze({ N: 2 ** 17, r: 8, p: 1 })
export type ScryptParameters = typeof SCRYPT_DEFAULT
export type Envelope = Readonly<{ iv: string; ciphertext: string; tag: string }>

export function generateKey(): Buffer {
  return randomBytes(KEY_BYTES)
}

export function generateSalt(): Buffer {
  return randomBytes(32)
}

// Validate before calling scrypt: on disk these settings are not yet authenticated.
export function readScryptParameters(input: unknown): ScryptParameters {
  if (!input || typeof input !== "object") throw new Error("Invalid vault KDF")
  const { N, r, p } = input as Record<string, unknown>
  if ((N !== 2 ** 17 && N !== 2 ** 16) || r !== 8 || p !== 1) throw new Error("Invalid vault KDF")
  return { N, r, p }
}

export async function deriveKey(
  passphrase: Uint8Array,
  salt: Uint8Array,
  input: unknown = SCRYPT_DEFAULT,
): Promise<Buffer> {
  const { N, r, p } = readScryptParameters(input)
  if (salt.byteLength !== 32) throw new Error("Invalid vault KDF")
  return new Promise((resolve, reject) => {
    scrypt(passphrase, salt, KEY_BYTES, { N, r, p, maxmem: 128 * N * r + 8 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

function decodeEncoded(input: string, bytes?: number): Buffer {
  if (typeof input !== "string" || (bytes !== undefined && input.length !== 4 * Math.ceil(bytes / 3))) {
    throw new Error("Invalid encrypted record")
  }
  const decoded = Buffer.from(input, "base64")
  if (decoded.toString("base64") !== input || (bytes !== undefined && decoded.length !== bytes)) {
    throw new Error("Invalid encrypted record")
  }
  return decoded
}

export function encrypt(key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Envelope {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES })
  cipher.setAAD(aad)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return { iv: iv.toString("base64"), ciphertext: ciphertext.toString("base64"), tag: cipher.getAuthTag().toString("base64") }
}

export function decrypt(
  key: Uint8Array,
  encrypted: Envelope,
  aad: Uint8Array,
  observeWiped?: (chunks: readonly Buffer[]) => void,
): Buffer {
  const cipher = createDecipheriv("aes-256-gcm", key, decodeEncoded(encrypted.iv, IV_BYTES), { authTagLength: TAG_BYTES })
  cipher.setAAD(aad)
  cipher.setAuthTag(decodeEncoded(encrypted.tag, TAG_BYTES))
  const chunks: Buffer[] = []
  try {
    chunks.push(cipher.update(decodeEncoded(encrypted.ciphertext)))
    chunks.push(cipher.final())
    return Buffer.concat(chunks)
  } finally {
    for (const chunk of chunks) chunk.fill(0)
    observeWiped?.(chunks)
  }
}

export function itemAad(itemId: string, valueVersion: number, purpose: "value" | "key" = "value"): Buffer {
  if (!/^[a-z0-9_-]+$/i.test(itemId) || !Number.isSafeInteger(valueVersion) || valueVersion < 1) {
    throw new Error("Invalid encrypted item identity")
  }
  const domain = purpose === "value" ? "opencode-secrets/v1" : "opencode-secrets/v1/item-key"
  return Buffer.from(`${domain}|${itemId}|${valueVersion}`, "utf8")
}

export function wrapKey(kek: Uint8Array, key: Uint8Array, aad: Uint8Array): Envelope {
  if (key.byteLength !== KEY_BYTES) throw new Error("Invalid vault key")
  return encrypt(kek, key, aad)
}

export function unwrapKey(kek: Uint8Array, envelope: Envelope, aad: Uint8Array): Buffer {
  const key = decrypt(kek, envelope, aad)
  if (key.length === KEY_BYTES) return key
  key.fill(0)
  throw new Error("Invalid vault key")
}
