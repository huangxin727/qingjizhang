export const AUTH_COOKIE_NAME = "jizhang_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  uid: string;
  lid: string;
  exp: number;
}

function getSecret(): string {
  return process.env.AUTH_SECRET?.trim() || "default-jizhang-local-secret-change-me";
}

export function isAuthEnabled(): boolean {
  // Multi-user account mode is always enabled
  return true;
}

export function isInviteCodeRequired(): boolean {
  return Boolean(process.env.INVITE_CODE?.trim());
}

export function verifyInviteCode(code: string | undefined): boolean {
  const configured = process.env.INVITE_CODE?.trim();
  if (!configured) return true;
  return (code ?? "").trim() === configured;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): string | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export async function createSessionToken(uid: string, lid: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payloadStr = toBase64Url(JSON.stringify({ uid, lid, exp }));
  const sig = await hmacSha256Hex(getSecret(), payloadStr);
  return `${payloadStr}.${sig}`;
}

export async function parseSessionToken(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadStr, sig] = parts;
  if (!payloadStr || !sig) return null;

  const expected = await hmacSha256Hex(getSecret(), payloadStr);
  if (sig !== expected) return null;

  const decoded = fromBase64Url(payloadStr);
  if (!decoded) return null;

  try {
    const parsed = JSON.parse(decoded) as Partial<SessionPayload>;
    if (
      typeof parsed.uid !== "string" ||
      typeof parsed.lid !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (!Number.isFinite(parsed.exp) || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { uid: parsed.uid, lid: parsed.lid, exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  const parsed = await parseSessionToken(token);
  return parsed !== null;
}

export function extractBearerToken(authHeader: string | null): string {
  if (!authHeader) return "";
  return authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : authHeader.trim();
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.COOKIE_SECURE === "false" ? false : process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
