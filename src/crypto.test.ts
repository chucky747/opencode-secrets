import { expect, test } from "bun:test"
import { decrypt, deriveKey, encrypt, generateKey, generateSalt, itemAad, readScryptParameters, SCRYPT_DEFAULT, unwrapKey, wrapKey } from "./crypto"

const aad = itemAad("fixture", 1)

test("scrypt matches the independently calculated fixture", async () => {
  const key = await deriveKey(Buffer.from("fixture passphrase"), Buffer.from(Array.from({ length: 32 }, (_, i) => i)), { N: 2 ** 16, r: 8, p: 1 })
  expect(key.toString("hex")).toBe("cf8964455953e41c3c4b63f1a6db5412c151819aa0573a87d7adf59f0957f28d")
})

for (const [name, clear] of [
  ["ASCII", Buffer.from("ordinary fixture")],
  ["empty input", Buffer.alloc(0)],
  ["Unicode", Buffer.from("é😀漢字")],
  ["10 KB", Buffer.alloc(10 * 1024, 65)],
] as const) {
  test(`AES-GCM round-trips ${name}`, () => {
    const key = generateKey()
    expect(decrypt(key, encrypt(key, clear, aad), aad)).toEqual(clear)
  })
}

test("each encryption uses a fresh 12-byte nonce and a 16-byte tag", () => {
  const key = generateKey()
  const enc = () => encrypt(key, Buffer.from("canary"), aad)
  const one = enc()
  expect(one.iv).not.toBe(enc().iv)
  expect(Buffer.from(one.iv, "base64")).toHaveLength(12)
  expect(Buffer.from(one.tag, "base64")).toHaveLength(16)
})

test("rejects changed ciphertext", () => {
  const key = generateKey()
  const record = encrypt(key, Buffer.from("synthetic canary"), aad)
  const bytes = Buffer.from(record.ciphertext, "base64")
  bytes[0] ^= 1
  expect(() => decrypt(key, { ...record, ciphertext: bytes.toString("base64") }, aad)).toThrow()
})

test("rejects mismatched item ID", () => {
  const key = generateKey()
  expect(() => decrypt(key, encrypt(key, Buffer.alloc(1), aad), itemAad("other", 1))).toThrow()
})

test("rejects mismatched item version", () => {
  const key = generateKey()
  expect(() => decrypt(key, encrypt(key, Buffer.alloc(1), aad), itemAad("fixture", 2))).toThrow()
})

test("wraps and unwraps DEKs in a distinct domain", () => {
  const kek = generateKey()
  const dek = generateKey()
  const keyAad = itemAad("fixture", 1, "key")
  const wrapped = wrapKey(kek, dek, keyAad)
  expect(unwrapKey(kek, wrapped, keyAad)).toEqual(dek)
  expect(() => unwrapKey(kek, wrapped, aad)).toThrow()
})

test("rejects the incorrect wrapping key", () => {
  const wrapped = wrapKey(generateKey(), generateKey(), aad)
  expect(() => unwrapKey(generateKey(), wrapped, aad)).toThrow()
})

test("generates distinct 32-byte salts", () => {
  const salt = generateSalt()
  expect(salt).toHaveLength(32)
  expect(salt).not.toEqual(generateSalt())
})

test("wipes internal plaintext chunks after successful decryption", () => {
  const key = generateKey()
  const clear = Buffer.from("should not remain in the intermediate buffer")
  let observed = false
  const result = decrypt(key, encrypt(key, clear, aad), aad, (chunks) => {
    expect(chunks[0]).toEqual(Buffer.alloc(clear.length))
    observed = true
  })
  expect(observed).toBe(true)
  expect(result).toEqual(clear)
})

test("wipes intermediate plaintext even when authentication fails", () => {
  const key = generateKey()
  const clear = Buffer.from("should be cleared on authentication failure")
  const envelope = encrypt(key, clear, aad)
  let observed = false
  expect(() => decrypt(key, envelope, itemAad("elsewhere", 1), (chunks) => {
    expect(chunks[0]).toEqual(Buffer.alloc(clear.length))
    observed = true
  })).toThrow()
  expect(observed).toBe(true)
})

test("accepts approved KDF settings read back from a header and rejects resource abuse", () => {
  expect(readScryptParameters(JSON.parse(JSON.stringify(SCRYPT_DEFAULT)))).toEqual(SCRYPT_DEFAULT)
  expect(readScryptParameters({ N: 2 ** 16, r: 8, p: 1 })).toEqual({ N: 2 ** 16, r: 8, p: 1 })
  expect(() => readScryptParameters({ N: 2 ** 30, r: 8, p: 1 })).toThrow("Invalid vault KDF")
})

test("rejects a noncanonical IV or shortened tag", () => {
  const key = generateKey()
  const enc = encrypt(key, Buffer.alloc(1), aad)
  expect(() => decrypt(key, { ...enc, iv: ` ${enc.iv}` }, aad)).toThrow()
  expect(() => decrypt(key, { ...enc, tag: enc.tag.slice(4) }, aad)).toThrow()
})
