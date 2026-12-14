import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "gv_admin_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function isAdminAuthEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim());
}

function getSessionSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    ""
  );
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function verifyAdminPassword(candidate: string): boolean {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (!configured || !candidate) return false;
  return crypto.timingSafeEqual(
    sha256Buffer(candidate),
    sha256Buffer(configured)
  );
}

export function createAdminSessionToken(): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("ADMIN_PASSWORD não configurada.");
  }
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!isAdminAuthEnabled()) return true;
  const secret = getSessionSecret();
  if (!token || !secret) return false;

  const lastDot = token.lastIndexOf(".");
  if (lastDot <= 0) return false;

  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  if (!payload.startsWith("admin.")) return false;

  const expiresAt = Number(payload.slice("admin.".length));
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  return crypto.timingSafeEqual(
    sha256Buffer(sig),
    sha256Buffer(expectedSig)
  );
}

export async function isAdminSession(): Promise<boolean> {
  if (!isAdminAuthEnabled()) return true;
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

export async function requireAdmin(
  request: NextRequest
): Promise<NextResponse | null> {
  if (!isAdminAuthEnabled()) return null;
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (verifyAdminSessionToken(token)) {
    return null;
  }
  return NextResponse.json(
    {
      error:
        "Acesso restrito ao administrador. Faça login para editar o catálogo.",
    },
    { status: 401 }
  );
}
