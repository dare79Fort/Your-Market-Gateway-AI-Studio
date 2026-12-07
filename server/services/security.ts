import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type Database from 'better-sqlite3';

export type AdminRole = 'super_admin' | 'researcher' | 'editor' | 'compliance' | 'commercial';

export interface AuthenticatedAdmin {
  userId: number | null;
  email: string;
  displayName: string;
  role: AdminRole;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyEnvPasscode(candidate: string): boolean {
  const envPass = process.env.YMG_ADMIN_PASSCODE?.trim();
  if (!envPass) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(envPass).digest();
  return crypto.timingSafeEqual(a, b);
}

export function verifyBootstrapSecret(candidate: string): boolean {
  const configured = process.env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim();
  if (!configured || !candidate) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

const RUNTIME_SESSION_FALLBACK = crypto.randomBytes(32).toString('hex');

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashSessionToken(rawToken: string): string {
  const pepper = process.env.YMG_SESSION_SECRET?.trim() || RUNTIME_SESSION_FALLBACK;
  return crypto.createHash('sha256').update(`${pepper}:${rawToken}`).digest('hex');
}

export function isSafeHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseJsonArray<T = string>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function recordAuditLog(
  db: Database.Database,
  actor: { email: string; role: string },
  action: string,
  targetType: string,
  targetId: string | number = '',
  details: Record<string, unknown> = {}
): void {
  db.prepare(`
    INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    actor.email,
    actor.role,
    action,
    targetType,
    String(targetId),
    JSON.stringify(details)
  );
}

export function createAuthMiddleware(db: Database.Database) {
  function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const rawToken = header.slice('Bearer '.length).trim();
    if (!rawToken || rawToken.length < 32) {
      res.status(401).json({ error: 'Invalid session token.' });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = db
      .prepare(
        `SELECT user_id, role, display_name, email, expires_at
         FROM admin_sessions
         WHERE token_hash = ?`
      )
      .get(tokenHash) as
      | {
          user_id: number | null;
          role: AdminRole;
          display_name: string;
          email: string;
          expires_at: string;
        }
      | undefined;

    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }

    if (new Date(session.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    req.admin = {
      userId: session.user_id,
      email: session.email,
      displayName: session.display_name,
      role: session.role,
    };
    next();
  }

  function requireRole(...allowedRoles: AdminRole[]) {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!req.admin) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (req.admin.role === 'super_admin' || allowedRoles.includes(req.admin.role)) {
        next();
        return;
      }
      res.status(403).json({
        error: `Insufficient permissions. Requires role: ${allowedRoles.join(' or ')}.`,
      });
    };
  }

  return { requireAuth, requireRole };
}
