// Phase 4B.3 — Cross-runtime Crypto & SSRF Validation Helpers
// Uses Web Crypto API (standard in Node 22+ and Cloudflare Workers) — zero Node-only imports.

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Constant-time string equality check (avoids timing side-channels on HMAC/token hashes).
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Generates a high-entropy scoped API key for authorised external assistants.
 * Only the SHA-256 hash is persisted in the database.
 */
export function generateExternalApiToken(): { plaintext: string; prefix: string } {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const body = bytesToHex(bytes);
  const plaintext = `ymg_ext_${body}`;
  const prefix = plaintext.slice(0, 16);
  return { plaintext, prefix };
}

/**
 * Verifies an incoming webhook/postback HMAC-SHA256 signature and optional replay timestamp.
 * Accepts header signature formatted as either raw hex or `sha256=<hex>`.
 */
export async function verifyWebhookHmacSignature(params: {
  secret: string;
  rawBody: string;
  signatureHeader: string;
  timestampHeader?: string | null;
  maxClockSkewSeconds?: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const secret = (params.secret || '').trim();
  if (!secret) {
    return { ok: false, reason: 'Webhook secret is not configured on the server.' };
  }
  const rawSig = (params.signatureHeader || '').trim();
  if (!rawSig) {
    return { ok: false, reason: 'Missing X-YMG-Signature header.' };
  }
  const normalizedSig = rawSig.toLowerCase().startsWith('sha256=')
    ? rawSig.slice(7).trim().toLowerCase()
    : rawSig.toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(normalizedSig)) {
    return { ok: false, reason: 'Malformed HMAC-SHA256 signature header.' };
  }

  const maxSkew = params.maxClockSkewSeconds ?? 300;
  const tsHeader = (params.timestampHeader || '').trim();
  if (tsHeader) {
    const tsNum = Number(tsHeader);
    if (!Number.isFinite(tsNum)) {
      return { ok: false, reason: 'Invalid X-YMG-Timestamp header.' };
    }
    const tsSeconds = tsNum > 1e12 ? Math.floor(tsNum / 1000) : Math.floor(tsNum);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSeconds - tsSeconds) > maxSkew) {
      return {
        ok: false,
        reason: `Webhook timestamp outside allowed ±${maxSkew}s replay protection window.`,
      };
    }
    const expectedTimestamped = await hmacSha256Hex(secret, `${tsHeader}.${params.rawBody}`);
    if (constantTimeEqual(expectedTimestamped, normalizedSig)) {
      return { ok: true };
    }
    // Also allow pure rawBody HMAC when timestamp header is present for broker postback systems
    const expectedRaw = await hmacSha256Hex(secret, params.rawBody);
    if (constantTimeEqual(expectedRaw, normalizedSig)) {
      return { ok: true };
    }
    return { ok: false, reason: 'Invalid webhook HMAC signature.' };
  }

  const expected = await hmacSha256Hex(secret, params.rawBody);
  if (!constantTimeEqual(expected, normalizedSig)) {
    return { ok: false, reason: 'Invalid webhook HMAC signature.' };
  }
  return { ok: true };
}

/**
 * Validates that an external API/tracking URL is strict HTTPS and does NOT target
 * loopback, link-local, metadata, or RFC1918 private networks (SSRF defence).
 */
export function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
