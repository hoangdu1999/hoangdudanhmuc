import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { loadStore } from './store';

const activeTokens = new Set<string>();
const ADMIN_EMAIL = 'hoangdu612@gmail.com';
const verifiedFirebaseCache = new Map<string, { email: string; expiresAt: number }>();

function readFirebaseApiKey(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' && parsed.apiKey ? parsed.apiKey : null;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function isAdminRequest(req: Request): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  return activeTokens.has(token);
}

export async function isFirebaseAdminToken(token: string): Promise<boolean> {
  const cached = verifiedFirebaseCache.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.email.toLowerCase() === ADMIN_EMAIL;
  }

  const apiKey = readFirebaseApiKey();
  if (!apiKey) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (
      user &&
      user.emailVerified &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === ADMIN_EMAIL
    ) {
      verifiedFirebaseCache.set(token, {
        email: user.email,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function isAnyAdminRequest(req: Request): Promise<boolean> {
  const token = extractBearerToken(req);
  if (!token) return false;
  if (activeTokens.has(token)) return true;
  return isFirebaseAdminToken(token);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  void isAnyAdminRequest(req)
    .then((ok) => {
      if (!ok) {
        res.status(401).json({
          error: 'Yêu cầu quyền Quản trị viên (Admin) để thực hiện thao tác này.',
        });
        return;
      }
      next();
    })
    .catch(() => {
      res.status(401).json({
        error: 'Yêu cầu quyền Quản trị viên (Admin) để thực hiện thao tác này.',
      });
    });
}

export function verifyPasscode(inputPasscode: string): boolean {
  const store = loadStore();
  const expected = process.env.ADMIN_PASSCODE || store.adminPasscode || 'hoangdu2026';
  return inputPasscode.trim() === expected;
}

export function createSessionToken(): string {
  const token = crypto.randomBytes(24).toString('hex');
  activeTokens.add(token);
  return token;
}

export function revokeSessionToken(token: string | null): void {
  if (token) {
    activeTokens.delete(token);
  }
}
