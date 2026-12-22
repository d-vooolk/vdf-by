const STORAGE_KEY = "vdf_order_request";
const KEEP_MS = 60 * 60 * 1000;
const REQUEST_ID = /^[0-9a-f]{32}$/;

interface PendingRequest {
  id: string;
  signature: string;
  at: number;
}

export function parseRequestId(value: unknown): string | null {
  return typeof value === "string" && REQUEST_ID.test(value) ? value : null;
}

function signatureOf(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 33) ^ text.charCodeAt(index);
  return `${text.length}:${hash >>> 0}`;
}

function newRequestId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

let pending: PendingRequest | null = null;

function readPending(): PendingRequest | null {
  try {
    return (JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as PendingRequest | null) ?? pending;
  } catch {
    return pending;
  }
}

function writePending(next: PendingRequest | null): void {
  pending = next;
  try {
    if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}

export function orderBody(payload: Record<string, unknown>): string {
  const signature = signatureOf(JSON.stringify(payload));
  const previous = readPending();
  const reusable =
    previous !== null && previous.signature === signature && Date.now() - previous.at < KEEP_MS;
  const id = reusable ? previous.id : newRequestId();
  if (!reusable) writePending({ id, signature, at: Date.now() });
  return JSON.stringify({ ...payload, requestId: id });
}

export function forgetOrderRequest(): void {
  writePending(null);
}
