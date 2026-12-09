import { api, type GenerationRequest } from "./api";
const STORAGE_KEY = "coursecraft-generation";
type Pending = { fingerprint: string; key: string };
// Persist only a one-way fingerprint and idempotency key, never the course text.
// This allows a network-interrupted submission to be retried even after reload.
async function requestKey(payload: string): Promise<Pending> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  const fingerprint = Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) || "null",
    ) as Pending | null;
    if (
      saved?.fingerprint === fingerprint &&
      /^[a-zA-Z0-9_-]{16,100}$/.test(saved.key)
    )
      return saved;
  } catch {
    /* storage may be unavailable */
  }
  const pending = { fingerprint, key: crypto.randomUUID() };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    /* still usable during this request */
  }
  return pending;
}
export async function submitGeneration(request: GenerationRequest) {
  const payload = JSON.stringify(request);
  const pending = await requestKey(payload);
  const result = await api<{ id: string; status: string }>(
    "/courses/generate",
    {
      method: "POST",
      headers: { "Idempotency-Key": pending.key },
      body: payload,
    },
  );
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) || "null",
    ) as Pending | null;
    if (saved?.key === pending.key) sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage may be unavailable */
  }
  return result;
}
