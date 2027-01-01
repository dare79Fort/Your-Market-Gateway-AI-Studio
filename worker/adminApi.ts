import { EDUCATION_CATEGORIES, normalizeEducationCategory } from '../shared/education/categories.ts';
import { z } from 'zod';
import { YMG_EDITORIAL_BYLINE } from '../shared/education/byline.ts';
import type { WorkerEnv, YmgAsyncDb } from './db.ts';
import {
  authenticateRequest,
  generateSessionToken,
  hasAllowedRole,
  hashPassword,
  hashSessionToken,
  isSafeHttpUrl,
  recordAuditLog,
  verifyBootstrapSecret,
  verifyEnvPasscode,
  verifyPassword,
  type AdminRole,
} from './crypto.ts';
import { evaluateReferralLinkById, evaluateReferralLinkByCode, findSafePublicReferralForBroker, checkJurisdictionReferralRestrictions } from './commercialEngine.ts';
import { referralSimulationSchema, simulatorOptions, simulateReferral, SimulationInputError } from '../shared/commercial/referralSimulator.ts';
import { escapeCsvCell, jsonResponse, readJsonBody, slugify, textResponse } from './http.ts';
import {
  ensureBrokerQueuedForAffiliateResearchAsync,
  handlePartnershipAdminRequest,
} from './partnershipApi.ts';
import { handleIntegrationAdminRequest } from './integrationApi.ts';
import { handleGovernanceAdminRequest } from './governanceApi.ts';

const NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function adminJson(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return jsonResponse(body, status, extraHeaders ? { ...NO_STORE, ...extraHeaders } : NO_STORE);
}

const WORKER_AUTH_MAX_FAILURES = 8;

function getWorkerClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || 'unknown';
}

async function isWorkerAuthRateLimited(db: YmgAsyncDb, ip: string, email?: string): Promise<boolean> {
  const ipKey = `ip:${ip}`;
  const normEmail = (email || '').trim().toLowerCase();
  const row = normEmail
    ? await db.get<{ c: number }>(
        `SELECT COUNT(*) as c FROM audit_logs
         WHERE action IN ('ADMIN_LOGIN_FAILED', 'ADMIN_BOOTSTRAP_REJECTED')
           AND created_at >= datetime('now', '-15 minutes')
           AND (target_id = ? OR LOWER(actor_email) = ?)`,
        ipKey,
        normEmail
      )
    : await db.get<{ c: number }>(
        `SELECT COUNT(*) as c FROM audit_logs
         WHERE action IN ('ADMIN_LOGIN_FAILED', 'ADMIN_BOOTSTRAP_REJECTED')
           AND created_at >= datetime('now', '-15 minutes')
           AND target_id = ?`,
        ipKey
      );
  return Number(row?.c ?? 0) >= WORKER_AUTH_MAX_FAILURES;
}

const bootstrapSchema = z.object({
  email: z.string().trim().email().max(180),
  displayName: z.string().trim().min(2).max(100),
  password: z.string().min(10).max(128),
  bootstrapSecret: z.string().min(1).max(256),
});

const loginSchema = z.object({
  email: z.string().trim().max(180).optional().default(''),
  password: z.string().min(1).max(200),
});

const brokerCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(100).optional(),
  brand_monogram: z.string().trim().min(1).max(3).optional().default('BR'),
  founded_year: z.number().int().min(1800).max(2030).nullable().optional(),
  headquarters: z.string().trim().max(150).optional().default(''),
  official_website: z.string().trim().url().max(300),
  overview: z.string().trim().min(10).max(2000),
  admission_status: z
    .enum(['research_candidate', 'informational_listing', 'verified_comparison', 'commercially_eligible'])
    .optional()
    .default('research_candidate'),
  publication_status: z.enum(['draft', 'published', 'archived']).optional().default('draft'),
  info_limitations: z.string().trim().max(1000).optional().default(''),
});

const brokerPatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  headquarters: z.string().trim().max(150).optional(),
  overview: z.string().trim().min(10).max(2000).optional(),
  admission_status: z
    .enum(['research_candidate', 'informational_listing', 'verified_comparison', 'commercially_eligible'])
    .optional(),
  publication_status: z.enum(['draft', 'published', 'archived']).optional(),
  editorial_review_status: z.enum(['pending', 'in_review', 'verified', 'needs_update']).optional(),
  info_limitations: z.string().trim().max(1000).optional(),
  verification_date: z.string().trim().max(30).nullable().optional(),
});

const entityCreateSchema = z.object({
  broker_id: z.number().int().positive(),
  legal_name: z.string().trim().min(2).max(200),
  jurisdiction_id: z.number().int().positive(),
  regulator_id: z.number().int().positive(),
  licence_number: z.string().trim().min(1).max(120),
  licence_type: z.string().trim().max(150).optional().default('Authorised Financial Firm'),
  licence_status: z
    .enum(['active', 'suspended', 'revoked', 'unverified', 'representative_office'])
    .optional()
    .default('unverified'),
  verification_status: z
    .enum(['unverified', 'verified', 'disputed', 'inactive'])
    .optional()
    .default('unverified'),
  compensation_scheme: z.string().trim().max(200).optional().default('None verified'),
  negative_balance_protection: z.string().trim().max(120).optional().default('Not verified'),
  max_retail_leverage: z.string().trim().max(120).optional().default('Not verified'),
});

const jurisdictionCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  official_name: z.string().trim().min(2).max(180),
  iso2: z.string().trim().length(2),
  iso3: z.string().trim().length(3),
  flag_emoji: z.string().trim().max(8).optional().default(''),
  region: z.string().trim().min(2).max(80),
  continent: z.string().trim().min(2).max(60),
  local_currency: z.string().trim().min(2).max(10),
  forex_regulation: z.string().trim().max(1500).optional().default(''),
  cfd_regulation: z.string().trim().max(1500).optional().default(''),
  research_status: z
    .enum([
      'discovered',
      'research_only',
      'verified_info',
      'verified_brokers',
      'verified_comparison',
      'commercial_permitted',
      'restricted',
    ])
    .optional()
    .default('discovered'),
  publication_status: z.enum(['draft', 'published', 'archived']).optional().default('draft'),
});

const evidenceCreateSchema = z.object({
  entity_type: z.string().trim().min(2).max(60).default('broker_licence'),
  broker_id: z.number().int().positive().nullable().optional(),
  legal_entity_id: z.number().int().positive().nullable().optional(),
  jurisdiction_id: z.number().int().positive().nullable().optional(),
  source_url: z.string().trim().url().max(400),
  source_organisation: z.string().trim().min(2).max(160),
  verified_fact: z.string().trim().min(5).max(1500),
  verification_date: z.string().trim().min(8).max(20),
  expiry_date: z.string().trim().max(20).nullable().optional(),
  evidence_status: z.enum(['verified', 'unverified', 'expired', 'conflicting']).default('verified'),
  conflicting_notes: z.string().trim().max(1000).optional().default(''),
});

const referralCreateSchema = z.object({
  programme_id: z.number().int().positive(),
  broker_id: z.number().int().positive(),
  legal_entity_id: z.number().int().positive(),
  jurisdiction_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  customer_category: z.enum(['retail', 'professional', 'institutional']).default('retail'),
  referral_code: z.string().trim().min(3).max(80),
  campaign_name: z.string().trim().max(120).optional().default(''),
  destination_url: z.string().trim().url().max(500),
  required_disclosure: z.string().trim().min(10).max(1000),
  required_risk_warning: z.string().trim().min(10).max(1000),
});

const toggleSchema = z.object({
  level: z.enum([
    'global',
    'customer_category',
    'broker',
    'legal_entity',
    'jurisdiction',
    'product',
    'campaign',
    'referral_link',
    'eligibility_promotion',
  ]),
  targetId: z.union([z.number().int().positive(), z.string().min(1)]),
  enabled: z.boolean(),
  reason: z.string().trim().max(300).optional().default(''),
});

const EXPORTABLE_TABLES = {
  brokers:
    'SELECT id, slug, name, founded_year, headquarters, official_website, admission_status, publication_status, verification_date FROM brokers ORDER BY id ASC',
  jurisdictions:
    'SELECT id, slug, name, official_name, iso2, iso3, region, continent, local_currency, research_status, publication_status, last_verified_at FROM jurisdictions ORDER BY id ASC',
  regulators:
    'SELECT id, slug, official_name, abbreviation, jurisdiction_id, official_website, register_url, verification_status, last_verified_at FROM regulators ORDER BY id ASC',
  legal_entities:
    'SELECT id, slug, broker_id, legal_name, jurisdiction_id, verification_status, negative_balance_protection, compensation_scheme, max_retail_leverage, last_verified_at FROM legal_entities ORDER BY id ASC',
  evidence:
    'SELECT id, entity_type, broker_id, legal_entity_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, expiry_date, evidence_status FROM evidence_records ORDER BY id ASC',
} as const;

export async function handleAdminRequest(
  request: Request,
  url: URL,
  db: YmgAsyncDb,
  env: WorkerEnv
): Promise<Response | null> {
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/admin')) return null;

  const method = request.method.toUpperCase();

  // --- UNAUTHENTICATED AUTH ROUTES ---
  if (method === 'GET' && pathname === '/api/admin/auth/status') {
    const row = await db.get<{ c: number }>('SELECT COUNT(*) as c FROM admin_users');
    const userCount = Number(row?.c ?? 0);
    const envConfigured = Boolean(env.YMG_ADMIN_PASSCODE?.trim());
    const bootstrapSecretConfigured = Boolean(env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim());
    const canBootstrap = userCount === 0 && !envConfigured && bootstrapSecretConfigured;
    const bootstrapLocked = userCount === 0 && !envConfigured && !bootstrapSecretConfigured;
    return adminJson({
      requiresSetup: canBootstrap,
      bootstrapSecretRequired: canBootstrap,
      bootstrapLocked,
      envPasscodeConfigured: envConfigured,
      hasAdminUsers: userCount > 0,
    });
  }

  if (method === 'POST' && pathname === '/api/admin/auth/bootstrap') {
    const envConfigured = Boolean(env.YMG_ADMIN_PASSCODE?.trim());
    const bootstrapSecretConfigured = Boolean(env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim());
    const row = await db.get<{ c: number }>('SELECT COUNT(*) as c FROM admin_users');
    const userCount = Number(row?.c ?? 0);

    if (userCount > 0 || envConfigured) {
      return adminJson(
        {
          error: 'Initial administrator setup is already locked. Please sign in with your credentials.',
        },
        409
      );
    }

    // Fail-closed in production: unauthorised visitors cannot claim the initial admin account
    // unless the owner explicitly provisioned YMG_ADMIN_BOOTSTRAP_SECRET as a Worker secret.
    if (!bootstrapSecretConfigured) {
      return adminJson(
        {
          error:
            'Initial administrator setup is locked in production. Configure the server-side YMG_ADMIN_BOOTSTRAP_SECRET or YMG_ADMIN_PASSCODE Worker secret before creating the first administrator.',
        },
        403
      );
    }

    const parsed = bootstrapSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson(
        {
          error:
            'Provide the server bootstrap secret, a valid email, display name, and a password of at least 10 characters.',
          details: parsed.error.flatten(),
        },
        400
      );
    }

    const bootIp = getWorkerClientIp(request);
    if (await isWorkerAuthRateLimited(db, bootIp, parsed.data.email)) {
      return adminJson(
        { error: 'Too many failed authentication attempts. Please wait 15 minutes before trying again.' },
        429,
        { 'Retry-After': '900' }
      );
    }

    if (!(await verifyBootstrapSecret(parsed.data.bootstrapSecret, env))) {
      await recordAuditLog(
        db,
        { email: parsed.data.email.toLowerCase(), role: 'unauthenticated' },
        'ADMIN_BOOTSTRAP_REJECTED',
        'admin_users',
        `ip:${bootIp}`,
        { reason: 'invalid_bootstrap_secret' }
      );
      return adminJson(
        {
          error: 'Invalid bootstrap secret. Initial administrator creation was denied.',
        },
        403
      );
    }

    const { hash, salt } = await hashPassword(parsed.data.password);
    const emailLower = parsed.data.email.toLowerCase();
    // Atomic conditional insert prevents duplicate initial Super Admins under concurrent requests
    const info = await db.run(
      `INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active)
       SELECT ?, ?, 'super_admin', ?, ?, 1
       WHERE NOT EXISTS (SELECT 1 FROM admin_users)`,
      emailLower,
      parsed.data.displayName,
      hash,
      salt
    );

    if (info.changes === 0) {
      return adminJson(
        {
          error: 'Initial administrator setup is already locked. Please sign in with your credentials.',
        },
        409
      );
    }

    const userId = info.lastInsertRowid;
    const { rawToken, tokenHash } = await generateSessionToken(env);
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    await db.run(
      `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
       VALUES (?, ?, 'super_admin', ?, ?, ?)`,
      tokenHash,
      userId,
      parsed.data.displayName,
      emailLower,
      expiresAt
    );

    await recordAuditLog(
      db,
      { email: emailLower, role: 'super_admin' },
      'ADMIN_BOOTSTRAP',
      'admin_users',
      userId,
      { displayName: parsed.data.displayName, protectedByBootstrapSecret: true }
    );

    return adminJson(
      {
        token: rawToken,
        expiresAt,
        user: {
          id: userId,
          email: emailLower,
          displayName: parsed.data.displayName,
          role: 'super_admin',
        },
      },
      201
    );
  }

  if (method === 'POST' && pathname === '/api/admin/auth/login') {
    const parsed = loginSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid login payload.' }, 400);
    }

    const { email, password } = parsed.data;
    const clientIp = getWorkerClientIp(request);
    if (await isWorkerAuthRateLimited(db, clientIp, email)) {
      return adminJson(
        { error: 'Too many failed login attempts. Please wait 15 minutes before trying again.' },
        429,
        { 'Retry-After': '900' }
      );
    }

    if (await verifyEnvPasscode(password, env)) {
      const { rawToken, tokenHash } = await generateSessionToken(env);
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
      const actorEmail = email || 'master-admin@yourmarketgateway.com';
      await db.run(
        `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
         VALUES (?, NULL, 'super_admin', 'Master Administrator', ?, ?)`,
        tokenHash,
        actorEmail,
        expiresAt
      );
      await recordAuditLog(
        db,
        { email: actorEmail, role: 'super_admin' },
        'ADMIN_LOGIN_ENV',
        'session',
        '',
        {}
      );
      return adminJson({
        token: rawToken,
        expiresAt,
        user: {
          id: null,
          email: actorEmail,
          displayName: 'Master Administrator',
          role: 'super_admin',
        },
      });
    }

    if (!email) {
      await recordAuditLog(db, { email: 'unknown', role: 'unauthenticated' }, 'ADMIN_LOGIN_FAILED', 'auth', `ip:${clientIp}`, { reason: 'missing_email' });
      return adminJson({ error: 'Invalid email or password.' }, 401);
    }

    const user = await db.get<any>(
      'SELECT * FROM admin_users WHERE LOWER(email) = LOWER(?) AND is_active = 1',
      email
    );
    if (!user || !(await verifyPassword(password, user.password_hash, user.password_salt))) {
      await recordAuditLog(db, { email: email.toLowerCase(), role: 'unauthenticated' }, 'ADMIN_LOGIN_FAILED', 'auth', `ip:${clientIp}`, { reason: 'invalid_credentials' });
      return adminJson({ error: 'Invalid email or password.' }, 401);
    }

    const { rawToken, tokenHash } = await generateSessionToken(env);
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await db.batch([
      {
        sql: `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        params: [tokenHash, user.id, user.role, user.display_name, user.email, expiresAt],
      },
      {
        sql: "UPDATE admin_users SET last_login_at = datetime('now') WHERE id = ?",
        params: [user.id],
      },
    ]);
    await recordAuditLog(db, { email: user.email, role: user.role }, 'ADMIN_LOGIN', 'admin_users', user.id, {});

    return adminJson({
      token: rawToken,
      expiresAt,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
      },
    });
  }

  // --- AUTHENTICATION REQUIRED FOR ALL ROUTES BELOW ---
  const auth = await authenticateRequest(db, request, env);
  if (!auth.admin) {
    return adminJson({ error: auth.error || 'Authentication required.' }, auth.status || 401);
  }
  const admin = auth.admin;

  const denyRole = (...allowed: AdminRole[]) => {
    if (hasAllowedRole(admin, allowed)) return null;
    return adminJson(
      { error: `Insufficient permissions. Requires role: ${allowed.join(' or ')}.` },
      403
    );
  };

  if (method === 'POST' && pathname === '/api/admin/auth/logout') {
    const header = request.headers.get('authorization') || '';
    const rawToken = header.slice('Bearer '.length).trim();
    if (rawToken) {
      await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', await hashSessionToken(rawToken, env));
    }
    await recordAuditLog(db, admin, 'ADMIN_LOGOUT', 'session', '', {});
    return adminJson({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/admin/auth/me') {
    return adminJson({ user: admin });
  }

  // --- PHASE 4B.7 JURISDICTION ELIGIBILITY VISIBILITY, FRESHNESS & GOVERNANCE ---
  if (
    pathname.startsWith('/api/admin/governance') ||
    /^\/api\/admin\/partnerships\/brokers\/\d+\/jurisdictions$/.test(pathname)
  ) {
    const govRes = await handleGovernanceAdminRequest(request, url, db, admin);
    if (govRes) return govRes;
  }

  // --- PHASE 4A / 4B GLOBAL AFFILIATE INTELLIGENCE & PARTNERSHIP MANAGEMENT ---
  if (pathname.startsWith('/api/admin/partnerships')) {
    return await handlePartnershipAdminRequest(request, url, db, admin, env);
  }

  // --- OVERVIEW ---
  if (method === 'GET' && pathname === '/api/admin/overview') {
    const today = new Date().toISOString().slice(0, 10);
    const [qRow, allLinks, recentAudits] = await Promise.all([
      db.get<Record<string, number>>(
        `SELECT
          (SELECT COUNT(*) FROM brokers) as discoveredBrokers,
          (SELECT COUNT(*) FROM brokers WHERE admission_status IN ('verified_comparison','commercially_eligible')) as verifiedBrokers,
          (SELECT COUNT(*) FROM brokers WHERE admission_status = 'informational_listing') as informationalListings,
          (SELECT COUNT(*) FROM brokers WHERE admission_status = 'research_candidate') as researchCandidates,
          (SELECT COUNT(*) FROM legal_entities) as legalEntitiesTotal,
          (SELECT COUNT(*) FROM legal_entities WHERE verification_status = 'verified') as legalEntitiesVerified,
          (SELECT COUNT(*) FROM jurisdictions) as discoveredJurisdictions,
          (SELECT COUNT(*) FROM jurisdictions WHERE research_status IN ('discovered','research_only')) as researchOnlyJurisdictions,
          (SELECT COUNT(*) FROM jurisdictions WHERE research_status IN ('verified_info','verified_brokers','verified_comparison','commercial_permitted')) as verifiedJurisdictions,
          (SELECT COUNT(*) FROM jurisdictions WHERE research_status = 'restricted') as restrictedJurisdictions,
          (SELECT COUNT(*) FROM regulators) as regulatorsTotal,
          (SELECT COUNT(*) FROM evidence_records) as evidenceTotal,
          (SELECT COUNT(*) FROM evidence_records WHERE evidence_status IN ('unverified','conflicting','expired') OR (expiry_date IS NOT NULL AND expiry_date < ?)) as evidenceGaps,
          (SELECT COUNT(*) FROM affiliate_programmes) as affiliateProgrammes,
          (SELECT COUNT(*) FROM referral_links) as referralLinksTotal,
          (SELECT COUNT(*) FROM referral_clicks) as referralClicksTotal,
          (SELECT COUNT(*) FROM education_articles WHERE publication_status = 'published') as articlesPublished,
          (SELECT COUNT(*) FROM education_articles WHERE publication_status = 'draft') as articlesDraft,
          (SELECT COUNT(*) FROM contact_submissions WHERE status = 'new') as unreadContacts,
          COALESCE((SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'), 0) as globalCommercialInt`,
        today
      ),
      db.all<{ id: number }>('SELECT id FROM referral_links WHERE link_enabled = 1'),
      db.all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12'),
    ]);

    let liveEligibleReferrals = 0;
    if (Number(qRow?.globalCommercialInt ?? 0) === 1) {
      for (const l of allLinks) {
        if ((await evaluateReferralLinkById(db, l.id)).allowed) liveEligibleReferrals++;
      }
    }

    return adminJson({
      quality: {
        discoveredBrokers: Number(qRow?.discoveredBrokers ?? 0),
        verifiedBrokers: Number(qRow?.verifiedBrokers ?? 0),
        informationalListings: Number(qRow?.informationalListings ?? 0),
        researchCandidates: Number(qRow?.researchCandidates ?? 0),
        legalEntitiesTotal: Number(qRow?.legalEntitiesTotal ?? 0),
        legalEntitiesVerified: Number(qRow?.legalEntitiesVerified ?? 0),
        discoveredJurisdictions: Number(qRow?.discoveredJurisdictions ?? 0),
        researchOnlyJurisdictions: Number(qRow?.researchOnlyJurisdictions ?? 0),
        verifiedJurisdictions: Number(qRow?.verifiedJurisdictions ?? 0),
        restrictedJurisdictions: Number(qRow?.restrictedJurisdictions ?? 0),
        regulatorsTotal: Number(qRow?.regulatorsTotal ?? 0),
        evidenceTotal: Number(qRow?.evidenceTotal ?? 0),
        evidenceGaps: Number(qRow?.evidenceGaps ?? 0),
        affiliateProgrammes: Number(qRow?.affiliateProgrammes ?? 0),
        referralLinksTotal: Number(qRow?.referralLinksTotal ?? 0),
        referralClicksTotal: Number(qRow?.referralClicksTotal ?? 0),
        articlesPublished: Number(qRow?.articlesPublished ?? 0),
        articlesDraft: Number(qRow?.articlesDraft ?? 0),
        unreadContacts: Number(qRow?.unreadContacts ?? 0),
        liveEligibleReferrals,
        globalCommercialEnabled: Number(qRow?.globalCommercialInt ?? 0) === 1,
      },
      recentAudits,
    });
  }

  // --- BROKERS ---
  if (method === 'GET' && pathname === '/api/admin/brokers') {
    const brokers = await db.all(
      `SELECT b.*,
         (SELECT COUNT(*) FROM legal_entities le WHERE le.broker_id = b.id) as entity_count,
         (SELECT COUNT(*) FROM evidence_records er WHERE er.broker_id = b.id AND er.evidence_status = 'verified') as evidence_count
       FROM brokers b
       ORDER BY b.id DESC`
    );
    return adminJson({ brokers });
  }

  if (method === 'POST' && pathname === '/api/admin/brokers') {
    const denied = denyRole('researcher', 'editor');
    if (denied) return denied;
    const parsed = brokerCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid broker details.', details: parsed.error.flatten() }, 400);
    }
    if (!isSafeHttpUrl(parsed.data.official_website)) {
      return adminJson({ error: 'Official website must use http:// or https://.' }, 400);
    }
    const slug = parsed.data.slug ? slugify(parsed.data.slug) : slugify(parsed.data.name);
    const duplicate = await db.get(
      'SELECT id, name FROM brokers WHERE slug = ? OR LOWER(name) = LOWER(?)',
      slug,
      parsed.data.name
    );
    if (duplicate) {
      return adminJson({ error: 'A broker with this name or slug already exists.' }, 409);
    }
    const info = await db.run(
      `INSERT INTO brokers (slug, name, brand_monogram, founded_year, headquarters, official_website, overview, admission_status, publication_status, info_limitations, commercial_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      slug,
      parsed.data.name,
      parsed.data.brand_monogram.toUpperCase(),
      parsed.data.founded_year ?? null,
      parsed.data.headquarters,
      parsed.data.official_website,
      parsed.data.overview,
      parsed.data.admission_status,
      parsed.data.publication_status,
      parsed.data.info_limitations
    );
    await ensureBrokerQueuedForAffiliateResearchAsync(
      db,
      info.lastInsertRowid,
      parsed.data.name,
      admin.email,
      admin.role
    );
    await recordAuditLog(db, admin, 'CREATE_BROKER', 'brokers', info.lastInsertRowid, {
      name: parsed.data.name,
      slug,
    });
    return adminJson({ id: info.lastInsertRowid, slug }, 201);
  }

  const brokerPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/brokers\/(\d+)$/);
  if (brokerPatchMatch) {
    const denied = denyRole('researcher', 'editor', 'compliance');
    if (denied) return denied;
    const id = Number(brokerPatchMatch[1]);
    const parsed = brokerPatchSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid broker update payload.', details: parsed.error.flatten() }, 400);
    }
    const existing = await db.get('SELECT id FROM brokers WHERE id = ?', id);
    if (!existing) return adminJson({ error: 'Broker not found.' }, 404);

    if (
      parsed.data.admission_status === 'verified_comparison' ||
      parsed.data.admission_status === 'commercially_eligible'
    ) {
      const [ent, ev] = await Promise.all([
        db.get<{ c: number }>(
          "SELECT COUNT(*) as c FROM legal_entities WHERE broker_id = ? AND verification_status = 'verified'",
          id
        ),
        db.get<{ c: number }>(
          "SELECT COUNT(*) as c FROM evidence_records WHERE broker_id = ? AND evidence_status = 'verified'",
          id
        ),
      ]);
      if (!ent?.c || !ev?.c) {
        return adminJson(
          {
            error:
              'Cannot promote broker to verified comparison or commercially eligible without at least one verified legal entity and verified supporting evidence.',
          },
          400
        );
      }
    }

    const allowedCols: Array<keyof typeof parsed.data> = [
      'name',
      'headquarters',
      'overview',
      'admission_status',
      'publication_status',
      'editorial_review_status',
      'info_limitations',
      'verification_date',
    ];
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const col of allowedCols) {
      if (parsed.data[col] !== undefined) {
        updates.push(`${col} = ?`);
        values.push(parsed.data[col]);
      }
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE brokers SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_BROKER', 'brokers', id, parsed.data);
    }
    return adminJson({ ok: true });
  }

  // --- LEGAL ENTITIES ---
  if (method === 'GET' && pathname === '/api/admin/entities') {
    const entities = await db.all(
      `SELECT le.*, b.name as broker_name, b.slug as broker_slug,
              j.name as jurisdiction_name, j.iso2,
              rl.licence_number, rl.status as licence_status, rl.licence_type,
              r.abbreviation as regulator_abbr
       FROM legal_entities le
       JOIN brokers b ON b.id = le.broker_id
       JOIN jurisdictions j ON j.id = le.jurisdiction_id
       LEFT JOIN regulatory_licences rl ON rl.legal_entity_id = le.id
       LEFT JOIN regulators r ON r.id = rl.regulator_id
       ORDER BY b.name ASC, le.id ASC`
    );
    return adminJson({ entities });
  }

  if (method === 'POST' && pathname === '/api/admin/entities') {
    const denied = denyRole('researcher', 'compliance');
    if (denied) return denied;
    const parsed = entityCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid legal entity payload.', details: parsed.error.flatten() }, 400);
    }
    const slug = slugify(`${parsed.data.legal_name}-${Date.now().toString(36).slice(-4)}`);
    const today = new Date().toISOString().slice(0, 10);
    const eInfo = await db.run(
      `INSERT INTO legal_entities (slug, broker_id, legal_name, jurisdiction_id, verification_status, commercial_enabled, negative_balance_protection, compensation_scheme, max_retail_leverage, last_verified_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      slug,
      parsed.data.broker_id,
      parsed.data.legal_name,
      parsed.data.jurisdiction_id,
      parsed.data.verification_status,
      parsed.data.negative_balance_protection,
      parsed.data.compensation_scheme,
      parsed.data.max_retail_leverage,
      parsed.data.verification_status === 'verified' ? today : null
    );
    const entityId = eInfo.lastInsertRowid;
    await db.run(
      `INSERT INTO regulatory_licences (legal_entity_id, regulator_id, licence_number, licence_type, status, verified_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      entityId,
      parsed.data.regulator_id,
      parsed.data.licence_number,
      parsed.data.licence_type,
      parsed.data.licence_status,
      parsed.data.licence_status === 'active' ? today : null
    );
    await recordAuditLog(db, admin, 'CREATE_LEGAL_ENTITY', 'legal_entities', entityId, {
      legal_name: parsed.data.legal_name,
    });
    return adminJson({ id: entityId, slug }, 201);
  }

  // --- JURISDICTIONS ---
  if (method === 'GET' && pathname === '/api/admin/jurisdictions') {
    const jurisdictions = await db.all('SELECT * FROM jurisdictions ORDER BY continent ASC, name ASC');
    return adminJson({ jurisdictions });
  }

  if (method === 'POST' && pathname === '/api/admin/jurisdictions') {
    const denied = denyRole('researcher', 'compliance');
    if (denied) return denied;
    const parsed = jurisdictionCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid jurisdiction data.', details: parsed.error.flatten() }, 400);
    }
    const slug = slugify(parsed.data.name);
    const dup = await db.get(
      'SELECT id FROM jurisdictions WHERE slug = ? OR UPPER(iso2) = UPPER(?)',
      slug,
      parsed.data.iso2
    );
    if (dup) return adminJson({ error: 'Jurisdiction or ISO2 code already exists.' }, 409);

    const info = await db.run(
      `INSERT INTO jurisdictions (slug, name, official_name, iso2, iso3, flag_emoji, region, continent, local_currency, forex_regulation, cfd_regulation, research_status, publication_status, commercial_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      slug,
      parsed.data.name,
      parsed.data.official_name,
      parsed.data.iso2.toUpperCase(),
      parsed.data.iso3.toUpperCase(),
      parsed.data.flag_emoji,
      parsed.data.region,
      parsed.data.continent,
      parsed.data.local_currency.toUpperCase(),
      parsed.data.forex_regulation,
      parsed.data.cfd_regulation,
      parsed.data.research_status,
      parsed.data.publication_status
    );
    await recordAuditLog(db, admin, 'CREATE_JURISDICTION', 'jurisdictions', info.lastInsertRowid, {
      name: parsed.data.name,
      iso2: parsed.data.iso2,
    });
    return adminJson({ id: info.lastInsertRowid, slug }, 201);
  }

  const jurPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/jurisdictions\/(\d+)$/);
  if (jurPatchMatch) {
    const denied = denyRole('researcher', 'compliance');
    if (denied) return denied;
    const id = Number(jurPatchMatch[1]);
    const schema = z.object({
      research_status: z
        .enum([
          'discovered',
          'research_only',
          'verified_info',
          'verified_brokers',
          'verified_comparison',
          'commercial_permitted',
          'restricted',
        ])
        .optional(),
      publication_status: z.enum(['draft', 'published', 'archived']).optional(),
      forex_regulation: z.string().max(1500).optional(),
      cfd_regulation: z.string().max(1500).optional(),
      leverage_restrictions: z.string().max(1000).optional(),
      investor_compensation: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid jurisdiction update.' }, 400);

    const cols: Array<keyof typeof parsed.data> = [
      'research_status',
      'publication_status',
      'forex_regulation',
      'cfd_regulation',
      'leverage_restrictions',
      'investor_compensation',
    ];
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const c of cols) {
      if (parsed.data[c] !== undefined) {
        updates.push(`${c} = ?`);
        values.push(parsed.data[c]);
      }
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE jurisdictions SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_JURISDICTION', 'jurisdictions', id, parsed.data);
    }
    return adminJson({ ok: true });
  }

  // --- EVIDENCE ---
  if (method === 'GET' && pathname === '/api/admin/evidence') {
    const evidence = await db.all(
      `SELECT er.*, b.name as broker_name, le.legal_name, j.name as jurisdiction_name
       FROM evidence_records er
       LEFT JOIN brokers b ON b.id = er.broker_id
       LEFT JOIN legal_entities le ON le.id = er.legal_entity_id
       LEFT JOIN jurisdictions j ON j.id = er.jurisdiction_id
       ORDER BY er.id DESC`
    );
    return adminJson({ evidence });
  }

  if (method === 'POST' && pathname === '/api/admin/evidence') {
    const denied = denyRole('researcher', 'compliance');
    if (denied) return denied;
    const parsed = evidenceCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isSafeHttpUrl(parsed.data.source_url)) {
      return adminJson({ error: 'Invalid evidence record or unsafe URL.' }, 400);
    }
    const info = await db.run(
      `INSERT INTO evidence_records (entity_type, broker_id, legal_entity_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, expiry_date, evidence_status, conflicting_notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      parsed.data.entity_type,
      parsed.data.broker_id ?? null,
      parsed.data.legal_entity_id ?? null,
      parsed.data.jurisdiction_id ?? null,
      parsed.data.source_url,
      parsed.data.source_organisation,
      parsed.data.verified_fact,
      parsed.data.verification_date,
      parsed.data.expiry_date ?? null,
      parsed.data.evidence_status,
      parsed.data.conflicting_notes,
      admin.email
    );
    await recordAuditLog(db, admin, 'CREATE_EVIDENCE', 'evidence_records', info.lastInsertRowid, {
      source: parsed.data.source_organisation,
    });
    return adminJson({ id: info.lastInsertRowid }, 201);
  }

  const evPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/evidence\/(\d+)$/);
  if (evPatchMatch) {
    const denied = denyRole('researcher', 'compliance');
    if (denied) return denied;
    const id = Number(evPatchMatch[1]);
    const schema = z.object({
      evidence_status: z.enum(['verified', 'unverified', 'expired', 'conflicting']),
      conflicting_notes: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid evidence status update.' }, 400);
    await db.run(
      'UPDATE evidence_records SET evidence_status = ?, conflicting_notes = COALESCE(?, conflicting_notes) WHERE id = ?',
      parsed.data.evidence_status,
      parsed.data.conflicting_notes ?? null,
      id
    );
    await recordAuditLog(db, admin, 'UPDATE_EVIDENCE', 'evidence_records', id, parsed.data);
    return adminJson({ ok: true });
  }

  // --- AFFILIATES & REFERRAL LINKS ---
  if (method === 'GET' && pathname === '/api/admin/affiliates') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const [programmes, linksRaw] = await Promise.all([
      db.all(
        `SELECT ap.*, b.name as broker_name, le.legal_name
         FROM affiliate_programmes ap
         JOIN brokers b ON b.id = ap.broker_id
         LEFT JOIN legal_entities le ON le.id = ap.legal_entity_id
         ORDER BY ap.id DESC`
      ),
      db.all<any>(
        `SELECT rl.*, ap.programme_name, b.name as broker_name, le.legal_name,
                j.name as jurisdiction_name, j.iso2, fp.name as product_name, fp.slug as product_slug,
                (SELECT COUNT(*) FROM referral_clicks rc WHERE rc.referral_link_id = rl.id) as click_count
         FROM referral_links rl
         JOIN affiliate_programmes ap ON ap.id = rl.programme_id
         JOIN brokers b ON b.id = rl.broker_id
         JOIN legal_entities le ON le.id = rl.legal_entity_id
         JOIN jurisdictions j ON j.id = rl.jurisdiction_id
         JOIN financial_products fp ON fp.id = rl.product_id
         ORDER BY rl.id DESC`
      ),
    ]);
    const links = await Promise.all(
      linksRaw.map(async (l) => ({
        ...l,
        gateEvaluation: await evaluateReferralLinkById(db, l.id),
      }))
    );
    return adminJson({ programmes, links });
  }

  const affPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/affiliates\/(\d+)$/);
  if (affPatchMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const id = Number(affPatchMatch[1]);
    const schema = z.object({
      affiliate_id: z.string().max(120).optional(),
      agreement_status: z.enum(['none', 'research_only', 'pending', 'active', 'suspended', 'expired']).optional(),
      compliance_status: z.enum(['unreviewed', 'pending', 'approved', 'rejected']).optional(),
      campaign_enabled: z.boolean().optional(),
      effective_date: z.string().nullable().optional(),
      expiry_date: z.string().nullable().optional(),
      promotional_restrictions: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid affiliate update payload.' }, 400);
    if (parsed.data.compliance_status && !['compliance', 'super_admin'].includes(admin.role)) {
      return adminJson(
        { error: 'Only Compliance or Super Admin may modify compliance approval status.' },
        403
      );
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    if (parsed.data.affiliate_id !== undefined) { updates.push('affiliate_id = ?'); values.push(parsed.data.affiliate_id); }
    if (parsed.data.agreement_status !== undefined) { updates.push('agreement_status = ?'); values.push(parsed.data.agreement_status); }
    if (parsed.data.compliance_status !== undefined) { updates.push('compliance_status = ?'); values.push(parsed.data.compliance_status); }
    if (parsed.data.campaign_enabled !== undefined) { updates.push('campaign_enabled = ?'); values.push(parsed.data.campaign_enabled ? 1 : 0); }
    if (parsed.data.effective_date !== undefined) { updates.push('effective_date = ?'); values.push(parsed.data.effective_date); }
    if (parsed.data.expiry_date !== undefined) { updates.push('expiry_date = ?'); values.push(parsed.data.expiry_date); }
    if (parsed.data.promotional_restrictions !== undefined) { updates.push('promotional_restrictions = ?'); values.push(parsed.data.promotional_restrictions); }

    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE affiliate_programmes SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_AFFILIATE_PROGRAMME', 'affiliate_programmes', id, parsed.data);
    }
    return adminJson({ ok: true });
  }

  if (method === 'POST' && pathname === '/api/admin/referral-links') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const parsed = referralCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success || !isSafeHttpUrl(parsed.data.destination_url)) {
      return adminJson({ error: 'Invalid referral link details or unsafe URL.' }, 400);
    }
    const code = slugify(parsed.data.referral_code);
    const dup = await db.get('SELECT id FROM referral_links WHERE referral_code = ?', code);
    if (dup) return adminJson({ error: 'Referral code already exists.' }, 409);

    const info = await db.run(
      `INSERT INTO referral_links (programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id, customer_category, referral_code, campaign_name, destination_url, link_enabled, compliance_approved, required_disclosure, required_risk_warning)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      parsed.data.programme_id,
      parsed.data.broker_id,
      parsed.data.legal_entity_id,
      parsed.data.jurisdiction_id,
      parsed.data.product_id,
      parsed.data.customer_category,
      code,
      parsed.data.campaign_name,
      parsed.data.destination_url,
      parsed.data.required_disclosure,
      parsed.data.required_risk_warning
    );
    await recordAuditLog(db, admin, 'CREATE_REFERRAL_LINK', 'referral_links', info.lastInsertRowid, { code });
    return adminJson(
      {
        id: info.lastInsertRowid,
        referral_code: code,
        gateEvaluation: await evaluateReferralLinkById(db, info.lastInsertRowid),
      },
      201
    );
  }

  const refPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/referral-links\/(\d+)$/);
  if (refPatchMatch) {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const id = Number(refPatchMatch[1]);
    const schema = z.object({
      link_enabled: z.boolean().optional(),
      compliance_approved: z.boolean().optional(),
      destination_url: z.string().url().optional(),
      effective_date: z.string().nullable().optional(),
      expiry_date: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid referral link update.' }, 400);
    if (parsed.data.compliance_approved !== undefined && !['compliance', 'super_admin'].includes(admin.role)) {
      return adminJson(
        { error: 'Only Compliance or Super Admin may grant referral compliance approval.' },
        403
      );
    }
    if (parsed.data.destination_url && !isSafeHttpUrl(parsed.data.destination_url)) {
      return adminJson({ error: 'Unsafe destination URL.' }, 400);
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    if (parsed.data.link_enabled !== undefined) { updates.push('link_enabled = ?'); values.push(parsed.data.link_enabled ? 1 : 0); }
    if (parsed.data.compliance_approved !== undefined) { updates.push('compliance_approved = ?'); values.push(parsed.data.compliance_approved ? 1 : 0); }
    if (parsed.data.destination_url !== undefined) { updates.push('destination_url = ?'); values.push(parsed.data.destination_url); }
    if (parsed.data.effective_date !== undefined) { updates.push('effective_date = ?'); values.push(parsed.data.effective_date); }
    if (parsed.data.expiry_date !== undefined) { updates.push('expiry_date = ?'); values.push(parsed.data.expiry_date); }

    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE referral_links SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_REFERRAL_LINK', 'referral_links', id, parsed.data);
    }
    return adminJson({ ok: true, gateEvaluation: await evaluateReferralLinkById(db, id) });
  }

  // Authenticated read-only simulation. Only these diagnostics receive simulated visitor context.
  if (method === 'GET' && pathname === '/api/admin/referral-simulator/options') {
    const denied = denyRole('compliance', 'commercial');
    if (denied) return denied;
    return adminJson(await simulatorOptions(db));
  }
  if (method === 'POST' && pathname === '/api/admin/referral-simulator/evaluate') {
    const denied = denyRole('compliance', 'commercial');
    if (denied) return denied;
    const parsed = referralSimulationSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid referral simulation input.' }, 400);
    try {
      return adminJson(await simulateReferral(db, {
        publicReferral: (id, jurisdictionId, context) => findSafePublicReferralForBroker(db, id, jurisdictionId, null, 'retail', context),
        restrictions: (brokerId, jurisdictionId, context) => checkJurisdictionReferralRestrictions(db, { brokerId, jurisdictionId, customerCategory: 'retail', ...context }),
        redirect: (code, context) => evaluateReferralLinkByCode(db, code, context),
      }, parsed.data));
    } catch (error) {
      if (error instanceof SimulationInputError) return adminJson({ error: error.message }, 400);
      throw error;
    }
  }

  // --- COMMERCIAL SETTINGS & DIAGNOSTICS (preserves /api/admin/activation contract + additive diagnostics) ---
  if (method === 'GET' && pathname === '/api/admin/activation') {
    const denied = denyRole('compliance', 'commercial');
    if (denied) return denied;
    const [
      controls,
      brokers,
      entities,
      jurisdictions,
      products,
      campaigns,
      linksRaw,
      eligibilityRestrictions,
      recentCommercialAudit,
    ] = await Promise.all([
      db.all('SELECT * FROM activation_controls ORDER BY scope_type, scope_key'),
      db.all<any>('SELECT id, name, slug, admission_status, commercial_enabled, official_website FROM brokers ORDER BY name ASC'),
      db.all(
        `SELECT le.id, le.legal_name, b.name as broker_name, j.iso2, le.verification_status, le.commercial_enabled
         FROM legal_entities le
         JOIN brokers b ON b.id = le.broker_id
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         ORDER BY b.name ASC`
      ),
      db.all<any>('SELECT id, name, iso2, research_status, forex_regulation, cfd_regulation, commercial_enabled FROM jurisdictions ORDER BY name ASC'),
      db.all<any>('SELECT id, name, slug, commercial_enabled FROM financial_products ORDER BY name ASC'),
      db.all('SELECT id, programme_name, agreement_status, compliance_status, campaign_enabled FROM affiliate_programmes ORDER BY id DESC'),
      db.all<any>('SELECT id, referral_code, campaign_name, link_enabled, compliance_approved FROM referral_links ORDER BY id DESC'),
      db.all(
        `SELECT bje.id, b.name as broker_name, b.slug as broker_slug,
                j.name as jurisdiction_name, j.iso2,
                bje.customer_category, bje.eligibility_status,
                bje.leverage_cap, bje.explanation, bje.products_available_json
         FROM broker_jurisdiction_eligibility bje
         JOIN brokers b ON b.id = bje.broker_id
         JOIN jurisdictions j ON j.id = bje.jurisdiction_id
         WHERE bje.eligibility_status IN ('restricted', 'prohibited')
         ORDER BY j.name ASC, b.name ASC`
      ),
      db.all(
        `SELECT id, actor_email, actor_role, action, target_type, target_id, details_json, created_at
         FROM audit_logs
         WHERE action IN (
           'GLOBAL_COMMERCIAL_KILL_SWITCH',
           'TOGGLE_COMMERCIAL_ACTIVATION',
           'UPDATE_REFERRAL_LINK',
           'CREATE_REFERRAL_LINK',
           'UPDATE_AFFILIATE_PROGRAMME',
           'UPSERT_BROKER_AFFILIATE_LINK',
           'TOGGLE_BROKER_AFFILIATE_LINK',
           'DELETE_BROKER_AFFILIATE_LINK',
           'UPDATE_PARTNERSHIP_SIMPLE_STATUS'
         )
         ORDER BY id DESC
         LIMIT 25`
      ),
    ]);

    const links = await Promise.all(
      linksRaw.map(async (l) => ({
        ...l,
        gateEvaluation: await evaluateReferralLinkById(db, l.id),
      }))
    );

    const restrictedJurisdictions = jurisdictions.filter((j) => j.research_status === 'restricted');
    const preservedExistingLinks = brokers
      .filter((b) => /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(b.official_website || ''))
      .map((b) => ({
        broker_id: b.id,
        broker_name: b.name,
        broker_slug: b.slug,
        official_website: b.official_website,
      }));

    const summary = {
      activeManagedLinks: links.filter((l) => l.gateEvaluation?.allowed).length,
      inactiveManagedLinks: links.filter((l) => !l.gateEvaluation?.allowed && l.gateEvaluation?.statusSummary === 'inactive').length,
      restrictedManagedLinks: links.filter((l) => !l.gateEvaluation?.allowed && l.gateEvaluation?.statusSummary === 'restricted').length,
      preservedDirectLinks: preservedExistingLinks.length,
      restrictedJurisdictionsCount: restrictedJurisdictions.length,
      eligibilityRestrictionsCount: eligibilityRestrictions.length,
    };

    return adminJson({
      controls,
      brokers,
      entities,
      jurisdictions,
      products,
      campaigns,
      links,
      restrictedJurisdictions,
      eligibilityRestrictions,
      preservedExistingLinks,
      recentCommercialAudit,
      summary,
    });
  }

  if (method === 'POST' && pathname === '/api/admin/activation/toggle') {
    const denied = denyRole('compliance');
    if (denied) return denied;
    const parsed = toggleSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid activation toggle payload.' }, 400);

    const { level, targetId, enabled, reason } = parsed.data;
    const bit = enabled ? 1 : 0;

    if (level === 'global') {
      if (admin.role !== 'super_admin') {
        return adminJson(
          { error: 'Only Super Admin may toggle the Global Platform commercial switch.' },
          403
        );
      }
      await db.run(
        `UPDATE activation_controls SET is_enabled = ?, updated_by = ?, updated_at = datetime('now'), reason = ?
         WHERE scope_type = 'global' AND scope_key = 'platform'`,
        bit,
        admin.email,
        reason
      );
    } else if (level === 'customer_category') {
      await db.run(
        `UPDATE activation_controls SET is_enabled = ?, updated_by = ?, updated_at = datetime('now'), reason = ?
         WHERE scope_type = 'customer_category' AND scope_key = ?`,
        bit,
        admin.email,
        reason,
        String(targetId)
      );
    } else if (level === 'broker') {
      await db.run('UPDATE brokers SET commercial_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'legal_entity') {
      await db.run('UPDATE legal_entities SET commercial_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'jurisdiction') {
      await db.run('UPDATE jurisdictions SET commercial_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'product') {
      await db.run('UPDATE financial_products SET commercial_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'campaign') {
      await db.run('UPDATE affiliate_programmes SET campaign_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'referral_link') {
      await db.run('UPDATE referral_links SET link_enabled = ? WHERE id = ?', bit, Number(targetId));
    } else if (level === 'eligibility_promotion') {
      await db.run(
        'UPDATE broker_jurisdiction_eligibility SET commercial_promotion_permitted = ? WHERE id = ?',
        bit,
        Number(targetId)
      );
    }

    await recordAuditLog(db, admin, 'TOGGLE_COMMERCIAL_ACTIVATION', level, String(targetId), {
      enabled,
      reason,
    });
    return adminJson({ ok: true, level, targetId, enabled });
  }

  if (method === 'POST' && pathname === '/api/admin/activation/kill-switch') {
    const denied = denyRole('compliance', 'commercial');
    if (denied) return denied;
    await db.batch([
      {
        sql: "UPDATE activation_controls SET is_enabled = 0, updated_by = ?, updated_at = datetime('now'), reason = 'Emergency global deactivation'",
        params: [admin.email],
      },
      { sql: 'UPDATE referral_links SET link_enabled = 0' },
      { sql: 'UPDATE affiliate_programmes SET campaign_enabled = 0' },
    ]);
    await recordAuditLog(db, admin, 'GLOBAL_COMMERCIAL_KILL_SWITCH', 'platform', 'all', {});
    return adminJson({
      ok: true,
      message: 'All commercial referral links and platform switches have been immediately disabled.',
    });
  }

  // --- COMMERCIAL REPORTS ---
  if (method === 'GET' && pathname === '/api/admin/commercial-reports') {
    const denied = denyRole('commercial', 'compliance');
    if (denied) return denied;
    const [clickBreakdown, partnerReports] = await Promise.all([
      db.all(
        `SELECT b.name as broker_name, j.name as jurisdiction_name, fp.name as product_name, COUNT(rc.id) as clicks
         FROM referral_clicks rc
         JOIN brokers b ON b.id = rc.broker_id
         JOIN jurisdictions j ON j.id = rc.jurisdiction_id
         JOIN financial_products fp ON fp.id = rc.product_id
         GROUP BY rc.broker_id, rc.jurisdiction_id, rc.product_id
         ORDER BY clicks DESC`
      ),
      db.all(
        `SELECT cr.*, b.name as broker_name, j.name as jurisdiction_name, fp.name as product_name
         FROM commercial_reports cr
         JOIN brokers b ON b.id = cr.broker_id
         LEFT JOIN jurisdictions j ON j.id = cr.jurisdiction_id
         LEFT JOIN financial_products fp ON fp.id = cr.product_id
         ORDER BY cr.period_month DESC, cr.id DESC`
      ),
    ]);
    return adminJson({ clickBreakdown, partnerReports });
  }

  if (method === 'POST' && pathname === '/api/admin/commercial-reports') {
    const denied = denyRole('commercial');
    if (denied) return denied;
    const schema = z.object({
      broker_id: z.number().int().positive(),
      jurisdiction_id: z.number().int().positive().nullable().optional(),
      product_id: z.number().int().positive().nullable().optional(),
      period_month: z.string().regex(/^\d{4}-\d{2}$/),
      clicks: z.number().int().min(0),
      qualified_accounts: z.number().int().min(0),
      commission_amount: z.number().min(0),
      commission_currency: z.string().length(3).default('GBP'),
      source_note: z.string().max(300).optional().default('Manual partner statement import'),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid commercial report entry.' }, 400);
    const info = await db.run(
      `INSERT INTO commercial_reports (broker_id, jurisdiction_id, product_id, period_month, clicks, qualified_accounts, commission_amount, commission_currency, source_note, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      parsed.data.broker_id,
      parsed.data.jurisdiction_id ?? null,
      parsed.data.product_id ?? null,
      parsed.data.period_month,
      parsed.data.clicks,
      parsed.data.qualified_accounts,
      parsed.data.commission_amount,
      parsed.data.commission_currency.toUpperCase(),
      parsed.data.source_note,
      admin.email
    );
    await recordAuditLog(db, admin, 'RECORD_COMMERCIAL_REPORT', 'commercial_reports', info.lastInsertRowid, parsed.data);
    return adminJson({ id: info.lastInsertRowid }, 201);
  }

  // --- EDUCATION CMS ---
  if (method === 'GET' && pathname === '/api/admin/education') {
    const articles = await db.all('SELECT * FROM education_articles ORDER BY id DESC');
    return adminJson({ articles });
  }

  if (method === 'POST' && pathname === '/api/admin/education') {
    const denied = denyRole('editor', 'researcher');
    if (denied) return denied;
    const schema = z.object({
      title: z.string().trim().min(5).max(180),
      category: z.preprocess(normalizeEducationCategory, z.enum(EDUCATION_CATEGORIES)),
      content_type: z.enum(['article', 'guide', 'tutorial', 'protection']).default('article'),
      summary: z.string().trim().min(10).max(600),
      body_markdown: z.string().trim().min(20).max(20000),
      reading_time_minutes: z.number().int().min(1).max(60).default(5),
      publication_status: z.enum(['draft', 'published', 'archived']).default('draft'),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid educational article data.', details: parsed.error.flatten() }, 400);
    }
    const slug = slugify(parsed.data.title);
    const dup = await db.get('SELECT id FROM education_articles WHERE slug = ?', slug);
    if (dup) return adminJson({ error: 'An article with this title/slug already exists.' }, 409);

    const info = await db.run(
      `INSERT INTO education_articles (slug, title, category, content_type, summary, body_markdown, reading_time_minutes, publication_status, author_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      slug,
      parsed.data.title,
      parsed.data.category,
      parsed.data.content_type,
      parsed.data.summary,
      parsed.data.body_markdown,
      parsed.data.reading_time_minutes,
      parsed.data.publication_status,
      YMG_EDITORIAL_BYLINE
    );
    await recordAuditLog(db, admin, 'CREATE_ARTICLE', 'education_articles', info.lastInsertRowid, {
      slug,
      status: parsed.data.publication_status,
    });
    return adminJson({ id: info.lastInsertRowid, slug }, 201);
  }

  const eduPatchMatch = method === 'PATCH' && pathname.match(/^\/api\/admin\/education\/(\d+)$/);
  if (eduPatchMatch) {
    const denied = denyRole('editor');
    if (denied) return denied;
    const id = Number(eduPatchMatch[1]);
    const schema = z.object({
      publication_status: z.enum(['draft', 'published', 'archived']).optional(),
      title: z.string().min(5).max(180).optional(),
      summary: z.string().min(10).max(600).optional(),
      author_name: z.literal(YMG_EDITORIAL_BYLINE).optional(),
      category: z.preprocess(normalizeEducationCategory, z.enum(EDUCATION_CATEGORIES)).optional(),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid article update.' }, 400);

    if ((parsed.data.author_name !== undefined || parsed.data.category !== undefined) && !await db.get('SELECT id FROM education_articles WHERE id = ?', id)) {
      return adminJson({ error: 'Educational article not found.' }, 404);
    }
    const cols: Array<keyof typeof parsed.data> = ['publication_status', 'title', 'summary', 'author_name', 'category'];
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const c of cols) {
      if (parsed.data[c] !== undefined) {
        updates.push(`${c} = ?`);
        values.push(parsed.data[c]);
      }
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      await db.run(`UPDATE education_articles SET ${updates.join(', ')} WHERE id = ?`, ...values);
      await recordAuditLog(db, admin, 'UPDATE_ARTICLE', 'education_articles', id, parsed.data);
    }
    return adminJson({ ok: true });
  }

  // --- EXPORT / IMPORT ---
  const exportMatch = method === 'GET' && pathname.match(/^\/api\/admin\/export\/([a-z_]+)$/);
  if (exportMatch) {
    const denied = denyRole('researcher', 'compliance', 'editor');
    if (denied) return denied;
    const resource = exportMatch[1] as keyof typeof EXPORTABLE_TABLES;
    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    const sql = EXPORTABLE_TABLES[resource];
    if (!sql) return adminJson({ error: 'Unsupported export resource.' }, 400);

    const rows = await db.all<Record<string, unknown>>(sql);
    await recordAuditLog(db, admin, 'EXPORT_DATA', resource, format, { count: rows.length });

    if (format === 'csv') {
      const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
      const csvLines = [
        headers.join(','),
        ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
      ];
      return textResponse(csvLines.join('\n'), 'text/csv; charset=utf-8', 200, {
        ...NO_STORE,
        'Content-Disposition': `attachment; filename="ymg-${resource}.csv"`,
      });
    }
    return adminJson({ resource, exportedAt: new Date().toISOString(), count: rows.length, records: rows });
  }

  if (method === 'POST' && pathname === '/api/admin/import/jurisdictions') {
    const denied = denyRole('researcher');
    if (denied) return denied;
    const schema = z.object({
      dryRun: z.boolean().optional().default(true),
      records: z.array(jurisdictionCreateSchema).min(1).max(100),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return adminJson({ error: 'Invalid import payload.', details: parsed.error.flatten() }, 400);
    }

    const existingRows = await db.all<{ slug: string; iso2: string }>('SELECT slug, iso2 FROM jurisdictions');
    const existingSlugs = new Set(existingRows.map((r) => r.slug));
    const existingIso2 = new Set(existingRows.map((r) => r.iso2.toUpperCase()));

    const preview = parsed.data.records.map((rec) => {
      const slug = slugify(rec.name);
      const exists = existingSlugs.has(slug) || existingIso2.has(rec.iso2.toUpperCase());
      return {
        name: rec.name,
        iso2: rec.iso2.toUpperCase(),
        status: exists ? 'duplicate_skipped' : 'ready_to_insert',
      };
    });

    if (parsed.data.dryRun) {
      return adminJson({
        dryRun: true,
        preview,
        insertable: preview.filter((p) => p.status === 'ready_to_insert').length,
      });
    }

    let inserted = 0;
    for (const rec of parsed.data.records) {
      const info = await db.run(
        `INSERT OR IGNORE INTO jurisdictions (slug, name, official_name, iso2, iso3, flag_emoji, region, continent, local_currency, forex_regulation, cfd_regulation, research_status, publication_status, commercial_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        slugify(rec.name),
        rec.name,
        rec.official_name,
        rec.iso2.toUpperCase(),
        rec.iso3.toUpperCase(),
        rec.flag_emoji,
        rec.region,
        rec.continent,
        rec.local_currency.toUpperCase(),
        rec.forex_regulation,
        rec.cfd_regulation,
        rec.research_status,
        rec.publication_status
      );
      if (info.changes > 0) inserted++;
    }

    await recordAuditLog(db, admin, 'IMPORT_JURISDICTIONS', 'jurisdictions', '', {
      inserted,
      submitted: parsed.data.records.length,
    });
    return adminJson(
      { dryRun: false, inserted, skippedDuplicates: parsed.data.records.length - inserted },
      201
    );
  }

  // --- BACKUP (Cloudflare D1 logical snapshot summary + Time Travel note) ---
  if (method === 'POST' && pathname === '/api/admin/backup') {
    const denied = denyRole('super_admin');
    if (denied) return denied;
    const [brokers, jurisdictions, entities, evidence] = await Promise.all([
      db.all('SELECT * FROM brokers'),
      db.all('SELECT * FROM jurisdictions'),
      db.all('SELECT * FROM legal_entities'),
      db.all('SELECT * FROM evidence_records'),
    ]);
    const snapshot = JSON.stringify({ brokers, jurisdictions, entities, evidence });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `ymg-d1-snapshot-${stamp}.json`;
    const sizeBytes = new TextEncoder().encode(snapshot).byteLength;
    await recordAuditLog(db, admin, 'DATABASE_BACKUP', 'database', filename, { sizeBytes });
    return adminJson({ filename, sizeBytes, createdAt: new Date().toISOString() }, 201);
  }

  // --- USERS, AUDIT LOGS & CONTACTS ---
  if (method === 'GET' && pathname === '/api/admin/users') {
    const denied = denyRole('super_admin');
    if (denied) return denied;
    const users = await db.all(
      'SELECT id, email, display_name, role, is_active, created_at, last_login_at FROM admin_users ORDER BY id ASC'
    );
    return adminJson({ users });
  }

  if (method === 'POST' && pathname === '/api/admin/users') {
    const denied = denyRole('super_admin');
    if (denied) return denied;
    const schema = z.object({
      email: z.string().trim().email().max(180),
      displayName: z.string().trim().min(2).max(100),
      role: z.enum(['super_admin', 'researcher', 'editor', 'compliance', 'commercial']),
      password: z.string().min(10).max(128),
    });
    const parsed = schema.safeParse(await readJsonBody(request));
    if (!parsed.success) return adminJson({ error: 'Invalid user payload (password min 10 chars).' }, 400);
    const existing = await db.get(
      'SELECT id FROM admin_users WHERE LOWER(email) = LOWER(?)',
      parsed.data.email
    );
    if (existing) return adminJson({ error: 'An admin user with this email already exists.' }, 409);

    const { hash, salt } = await hashPassword(parsed.data.password);
    const info = await db.run(
      'INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      parsed.data.email.toLowerCase(),
      parsed.data.displayName,
      parsed.data.role,
      hash,
      salt
    );
    await recordAuditLog(db, admin, 'CREATE_ADMIN_USER', 'admin_users', info.lastInsertRowid, {
      email: parsed.data.email,
      role: parsed.data.role,
    });
    return adminJson({ id: info.lastInsertRowid }, 201);
  }

  if (method === 'GET' && pathname === '/api/admin/audit-logs') {
    const denied = denyRole('super_admin', 'compliance');
    if (denied) return denied;
    const logs = await db.all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150');
    return adminJson({ logs });
  }

  if (method === 'GET' && pathname === '/api/admin/contacts') {
    const denied = denyRole('super_admin', 'editor', 'compliance');
    if (denied) return denied;
    const contacts = await db.all('SELECT * FROM contact_submissions ORDER BY id DESC LIMIT 100');
    return adminJson({ contacts });
  }

  if (
    pathname.startsWith('/api/admin/integrations') ||
    pathname === '/api/admin/reports/unified'
  ) {
    const intRes = await handleIntegrationAdminRequest(request, url, db, env, admin);
    if (intRes) return intRes;
  }

  return adminJson({ error: 'Admin endpoint not found.' }, 404);
}
