import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "STAFF";
};

export const AUTH_COOKIE = "sc_session";

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) {
    throw new Error("Server misconfigured: AUTH_SECRET is missing on Vercel");
  }
  return new TextEncoder().encode(s);
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSessionToken(user: AuthUser) {
  return new SignJWT({ ...user } as JWTPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
}

export async function readSessionToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.id || !payload.email || !payload.role) return null;
    return {
      id: String(payload.id),
      name: String(payload.name),
      email: String(payload.email),
      role: payload.role === "ADMIN" ? "ADMIN" : "STAFF",
    };
  } catch {
    return null;
  }
}

export async function setAuthCookie(user: AuthUser) {
  const token = await createSessionToken(user);
  const jar = await cookies();
  jar.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearAuthCookie() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const jar = await cookies();
  const token = jar.get(AUTH_COOKIE)?.value;
  if (!token) return null;
  return readSessionToken(token);
}

export function requireRole(user: AuthUser, roles: Array<"ADMIN" | "STAFF">) {
  if (!roles.includes(user.role)) {
    const err = new Error("Forbidden");
    err.name = "ForbiddenError";
    throw err;
  }
}

export const STAFF_ALLOWED = [
  "dashboard",
  "tables.start",
  "tables.stop",
  "customers.write",
  "payments.receive",
  "sessions.today",
  "products.sell",
] as const;
