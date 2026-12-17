import { generateKeyPairSync, sign, verify, createPublicKey, createPrivateKey } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "./util.mjs";
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v);
async function key() {
  const file = path.join(cache, "signing-key.pem");
  try { return createPrivateKey(await fs.readFile(file)); } catch {
    const { privateKey } = generateKeyPairSync("ed25519");
    await fs.mkdir(cache, { recursive: true });
    await fs.writeFile(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
    return privateKey;
  }
}
export async function signRecord(record) {
  const k = await key();
  return { record, signature: sign(null, Buffer.from(canonical(record)), k).toString("base64"), publicKey: createPublicKey(k).export({ type: "spki", format: "pem" }) };
}
// Pass the key you trust. Without it this only proves the record wasn't changed after signing.
export const verifyRecord = ({ record, signature, publicKey }, trusted = publicKey) => { try { return verify(null, Buffer.from(canonical(record)), createPublicKey(trusted), Buffer.from(signature, "base64")); } catch { return false; } };
