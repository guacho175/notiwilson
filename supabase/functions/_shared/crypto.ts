function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function encryptionKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, usages);
}

export async function encryptBotToken(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedWithTag = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      await encryptionKey(secret, ["encrypt"]),
      new TextEncoder().encode(plain),
    ),
  );
  const encrypted = encryptedWithTag.slice(0, -16);
  const tag = encryptedWithTag.slice(-16);
  return `${encodeBase64(iv)}:${encodeBase64(tag)}:${encodeBase64(encrypted)}`;
}

export async function decryptBotToken(payload: string, secret: string): Promise<string> {
  const [ivValue, tagValue, encryptedValue] = payload.split(":");
  if (!ivValue || !tagValue || !encryptedValue) {
    throw new Error("Invalid encrypted bot token");
  }

  const key = await encryptionKey(secret, ["decrypt"]);
  const encrypted = decodeBase64(encryptedValue);
  const tag = decodeBase64(tagValue);
  const combined = new Uint8Array(encrypted.length + tag.length);
  combined.set(encrypted);
  combined.set(tag, encrypted.length);
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decodeBase64(ivValue),
      tagLength: 128,
    },
    key,
    combined,
  );
  return new TextDecoder().decode(plain);
}
