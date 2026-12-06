import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for secrets users store with us (LLM API keys, SMTP passwords).
 * Format: "v1.<iv>.<auth tag>.<ciphertext>", each part base64url. The version
 * prefix leaves room to rotate keys later. `context` (for example the user id
 * and field name) is bound as additional authenticated data, so a ciphertext
 * copied into another user's row or another column fails to decrypt.
 */

const VERSION = "v1";
const IV_BYTES = 12;

function loadKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new Error("Encryption key must be 32 bytes (base64-encoded).");
  }
  return key;
}

export function encryptSecret(plaintext: string, context: string, keyBase64: string): string {
  const key = loadKey(keyBase64);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

export function decryptSecret(payload: string, context: string, keyBase64: string): string {
  const [version, ivPart, tagPart, dataPart] = payload.split(".");
  if (version !== VERSION || !ivPart || !tagPart || dataPart === undefined) {
    throw new Error("Unrecognised secret format.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    loadKey(keyBase64),
    Buffer.from(ivPart, "base64url")
  );
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
