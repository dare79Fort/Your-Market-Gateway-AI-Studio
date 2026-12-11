import type { YmgAsyncDb, WorkerEnv } from './db.ts';

export type AdminRole = 'super_admin' | 'researcher' | 'editor' | 'compliance' | 'commercial';

export interface AuthenticatedAdmin {
  userId: number | null;
  email: string;
  displayName: string;
  role: AdminRole;
}

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return new Uint8Array(digest);
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await sha256Bytes(input));
}

// PBKDF2-SHA256 at 100,000 iterations (Web Crypto standard, native on Cloudflare Workers Free Plan & Node 20+)
const PBKDF2_ITERATIONS = 100_000;

export async function hashPassword(
  password: string,
  existingSalt?: string
): Promise<{ hash: string; salt: string }> {
  const saltBytes = existingSalt ? fromHex(existingSalt) : crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSalt || toHex(saltBytes!);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return { hash: `pbkdf2$${toHex(new Uint8Array(derivedBits))}`, salt };
}

export async function verifyPassword(
  password: string,
  storedHash: string,
  salt: string
): Promise<boolean> {
  if (!storedHash || !salt) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const { hash } = await hashPassword(password, salt);
    const a = encoder.encode(hash);
    const b = encoder.encode(storedHash);
    return constantTimeEqual(a, b);
  }
  return false;
}

export async function verifyEnvPasscode(candidate: string, env: WorkerEnv): Promise<boolean> {
  const envPass = env.YMG_ADMIN_PASSCODE?.trim();
  if (!envPass) return false;
  const [a, b] = await Promise.all([sha256Bytes(candidate), sha256Bytes(envPass)]);
  return constantTimeEqual(a, b);
}

export async function verifyBootstrapSecret(candidate: string, env: WorkerEnv): Promise<boolean> {
  const configured = env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim();
  if (!configured || !candidate) return false;
  const [a, b] = await Promise.all([sha256Bytes(candidate), sha256Bytes(configured)]);
  return constantTimeEqual(a, b);
}

// Per-isolate random fallback secret when YMG_SESSION_SECRET is not set as a Worker secret
let fallbackSessionSecret: string | null = null;
function getSessionSecret(env: WorkerEnv): string {
  const configured = env.YMG_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!fallbackSessionSecret) {
    fallbackSessionSecret = toHex(crypto.getRandomValues(new Uint8Array(32)));
  }
  return fallbackSessionSecret;
}

export async function hashSessionToken(rawToken: string, env: WorkerEnv): Promise<string> {
  return sha256Hex(`${getSessionSecret(env)}:${rawToken}`);
}

export async function generateSessionToken(
  env: WorkerEnv
): Promise<{ rawToken: string; tokenHash: string }> {
  const rawToken = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await hashSessionToken(rawToken, env);
  return { rawToken, tokenHash };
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

export async function recordAuditLog(
  db: YmgAsyncDb,
  actor: { email: string; role: string },
  action: string,
  targetType: string,
  targetId: string | number = '',
  details: Record<string, unknown> = {}
): Promise<void> {
  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
    actor.email,
    actor.role,
    action,
    targetType,
    String(targetId),
    JSON.stringify(details)
  );
}

export async function authenticateRequest(
  db: YmgAsyncDb,
  request: Request,
  env: WorkerEnv
): Promise<{ admin?: AuthenticatedAdmin; error?: string; status?: number }> {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return { error: 'Authentication required.', status: 401 };
  }

  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 32) {
    return { error: 'Invalid session token.', status: 401 };
  }

  const tokenHash = await hashSessionToken(rawToken, env);
  const session = await db.get<{
    user_id: number | null;
    role: AdminRole;
    display_name: string;
    email: string;
    expires_at: string;
  }>(
    `SELECT user_id, role, display_name, email, expires_at
     FROM admin_sessions
     WHERE token_hash = ?`,
    tokenHash
  );

  if (!session) {
    return { error: 'Session expired or invalid.', status: 401 };
  }

  if (new Date(session.expires_at).getTime() < Date.now()) {
    await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', tokenHash);
    return { error: 'Session expired. Please sign in again.', status: 401 };
  }

  return {
    admin: {
      userId: session.user_id,
      email: session.email,
      displayName: session.display_name,
      role: session.role,
    },
  };
}

export function hasAllowedRole(admin: AuthenticatedAdmin, allowedRoles: AdminRole[]): boolean {
  return admin.role === 'super_admin' || allowedRoles.includes(admin.role);
}
