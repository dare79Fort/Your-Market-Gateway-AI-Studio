import { EDUCATION_CATEGORIES, normalizeEducationCategory } from '../../shared/education/categories.ts';
import { Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { YMG_EDITORIAL_BYLINE } from '../../shared/education/byline.ts';
import { createDatabaseBackup } from '../db/schema.ts';
import {
  createAuthMiddleware,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isSafeHttpUrl,
  recordAuditLog,
  verifyBootstrapSecret,
  verifyEnvPasscode,
  verifyPassword,
  type AdminRole,
} from '../services/security.ts';
import { evaluateReferralLinkById, evaluateReferralLinkByCode, findSafePublicReferralForBroker, checkJurisdictionReferralRestrictions } from '../services/commercialEngine.ts';
import { referralSimulationSchema, simulatorOptions, simulateReferral, SimulationInputError, type SimulatorReadDb } from '../../shared/commercial/referralSimulator.ts';
import {
  createPartnershipRouter,
  ensureBrokerQueuedForAffiliateResearch,
} from './partnershipRoutes.ts';
import { createGovernanceRouter } from './governanceRoutes.ts';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function createAdminRouter(db: Database.Database): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(db);

  // Enforce non-cacheable, non-indexable headers on all private admin API responses
  router.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // Sliding-window failed-attempt rate limiter for admin authentication endpoints
  const AUTH_WINDOW_MS = 15 * 60 * 1000;
  const AUTH_MAX_FAILURES = 8;
  const authFailures = new Map<string, number[]>();

  function getAuthClientKey(req: { ip?: string; headers: Record<string, unknown> }, email?: string): string[] {
    const cfIp = typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'].trim() : '';
    const fwd = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : '';
    const ip = cfIp || fwd || req.ip || 'unknown';
    const keys = [`ip:${ip}`];
    const normEmail = (email || '').trim().toLowerCase();
    if (normEmail) keys.push(`email:${normEmail}`);
    return keys;
  }

  function isAuthRateLimited(keys: string[]): boolean {
    const now = Date.now();
    for (const key of keys) {
      const recent = (authFailures.get(key) || []).filter((t) => now - t < AUTH_WINDOW_MS);
      if (recent.length > 0) authFailures.set(key, recent);
      else authFailures.delete(key);
      if (recent.length >= AUTH_MAX_FAILURES) return true;
    }
    return false;
  }

  function recordAuthFailure(keys: string[]): void {
    const now = Date.now();
    for (const key of keys) {
      const recent = (authFailures.get(key) || []).filter((t) => now - t < AUTH_WINDOW_MS);
      recent.push(now);
      authFailures.set(key, recent);
    }
  }

  function clearAuthFailures(keys: string[]): void {
    for (const key of keys) authFailures.delete(key);
  }

  // --- AUTHENTICATION & FIRST-RUN BOOTSTRAP ---
  router.get('/api/admin/auth/status', (_req, res) => {
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number }).c;
    const envConfigured = Boolean(process.env.YMG_ADMIN_PASSCODE?.trim());
    const bootstrapSecretConfigured = Boolean(process.env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim());
    const isProduction = process.env.NODE_ENV === 'production';
    const bootstrapLocked = isProduction && userCount === 0 && !envConfigured && !bootstrapSecretConfigured;
    const requiresSetup = userCount === 0 && !envConfigured && !bootstrapLocked;
    res.json({
      requiresSetup,
      bootstrapSecretRequired: requiresSetup && (isProduction || bootstrapSecretConfigured),
      bootstrapLocked,
      envPasscodeConfigured: envConfigured,
      hasAdminUsers: userCount > 0,
    });
  });

  const bootstrapSchema = z.object({
    email: z.string().trim().email().max(180),
    displayName: z.string().trim().min(2).max(100),
    password: z.string().min(10).max(128),
    bootstrapSecret: z.string().max(256).optional(),
  });

  router.post('/api/admin/auth/bootstrap', (req, res) => {
    const envConfigured = Boolean(process.env.YMG_ADMIN_PASSCODE?.trim());
    const bootstrapSecretConfigured = Boolean(process.env.YMG_ADMIN_BOOTSTRAP_SECRET?.trim());
    const isProduction = process.env.NODE_ENV === 'production';
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number }).c;

    if (userCount > 0 || envConfigured) {
      res.status(409).json({
        error: 'Initial administrator setup is already locked. Please sign in with your credentials.',
      });
      return;
    }

    if (isProduction && !bootstrapSecretConfigured) {
      res.status(403).json({
        error:
          'Initial administrator setup is locked in production. Configure YMG_ADMIN_BOOTSTRAP_SECRET or YMG_ADMIN_PASSCODE on the server.',
      });
      return;
    }

    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide a valid email, name, and a password of at least 10 characters.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const bootKeys = getAuthClientKey(req, parsed.data.email);
    if (isAuthRateLimited(bootKeys)) {
      res.setHeader('Retry-After', '900');
      res.status(429).json({
        error: 'Too many failed authentication attempts. Please wait 15 minutes before trying again.',
      });
      return;
    }

    if ((isProduction || bootstrapSecretConfigured) && !verifyBootstrapSecret(parsed.data.bootstrapSecret || '')) {
      recordAuthFailure(bootKeys);
      recordAuditLog(
        db,
        { email: parsed.data.email.toLowerCase(), role: 'unauthenticated' },
        'ADMIN_BOOTSTRAP_REJECTED',
        'admin_users',
        '',
        { reason: 'invalid_bootstrap_secret' }
      );
      res.status(403).json({
        error: 'Invalid bootstrap secret. Initial administrator creation was denied.',
      });
      return;
    }

    const { hash, salt } = hashPassword(parsed.data.password);
    const info = db
      .prepare(
        `INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active)
         SELECT ?, ?, 'super_admin', ?, ?, 1
         WHERE NOT EXISTS (SELECT 1 FROM admin_users)`
      )
      .run(parsed.data.email.toLowerCase(), parsed.data.displayName, hash, salt);

    if (info.changes === 0) {
      res.status(409).json({
        error: 'Initial administrator setup is already locked. Please sign in with your credentials.',
      });
      return;
    }

    const userId = Number(info.lastInsertRowid);
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
       VALUES (?, ?, 'super_admin', ?, ?, ?)`
    ).run(tokenHash, userId, parsed.data.displayName, parsed.data.email.toLowerCase(), expiresAt);

    recordAuditLog(
      db,
      { email: parsed.data.email.toLowerCase(), role: 'super_admin' },
      'ADMIN_BOOTSTRAP',
      'admin_users',
      userId,
      { displayName: parsed.data.displayName, protectedByBootstrapSecret: bootstrapSecretConfigured }
    );

    res.status(201).json({
      token: rawToken,
      expiresAt,
      user: {
        id: userId,
        email: parsed.data.email.toLowerCase(),
        displayName: parsed.data.displayName,
        role: 'super_admin',
      },
    });
  });

  const loginSchema = z.object({
    email: z.string().trim().max(180).optional().default(''),
    password: z.string().min(1).max(200),
  });

  router.post('/api/admin/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload.' });
      return;
    }

    const { email, password } = parsed.data;
    const rateKeys = getAuthClientKey(req, email);
    if (isAuthRateLimited(rateKeys)) {
      res.setHeader('Retry-After', '900');
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
      });
      return;
    }

    // 1. Check server-configured master passcode override first
    if (verifyEnvPasscode(password)) {
      clearAuthFailures(rateKeys);
      const { rawToken, tokenHash } = generateSessionToken();
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
      const actorEmail = email || 'master-admin@yourmarketgateway.com';
      db.prepare(
        `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
         VALUES (?, NULL, 'super_admin', 'Master Administrator', ?, ?)`
      ).run(tokenHash, actorEmail, expiresAt);

      recordAuditLog(db, { email: actorEmail, role: 'super_admin' }, 'ADMIN_LOGIN_ENV', 'session', '', {});
      res.json({
        token: rawToken,
        expiresAt,
        user: { id: null, email: actorEmail, displayName: 'Master Administrator', role: 'super_admin' },
      });
      return;
    }

    // 2. Check database admin_users with scrypt verification
    if (!email) {
      recordAuthFailure(rateKeys);
      recordAuditLog(db, { email: 'unknown', role: 'unauthenticated' }, 'ADMIN_LOGIN_FAILED', 'auth', rateKeys[0], { reason: 'missing_email' });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM admin_users WHERE LOWER(email) = LOWER(?) AND is_active = 1')
      .get(email) as any;

    if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
      recordAuthFailure(rateKeys);
      recordAuditLog(db, { email: email.toLowerCase(), role: 'unauthenticated' }, 'ADMIN_LOGIN_FAILED', 'auth', rateKeys[0], { reason: 'invalid_credentials' });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    clearAuthFailures(rateKeys);
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO admin_sessions (token_hash, user_id, role, display_name, email, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(tokenHash, user.id, user.role, user.display_name, user.email, expiresAt);
    db.prepare("UPDATE admin_users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);

    recordAuditLog(db, { email: user.email, role: user.role }, 'ADMIN_LOGIN', 'admin_users', user.id, {});

    res.json({
      token: rawToken,
      expiresAt,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
      },
    });
  });

  router.post('/api/admin/auth/logout', requireAuth, (req, res) => {
    const header = req.headers.authorization || '';
    const rawToken = header.slice('Bearer '.length).trim();
    if (rawToken) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
    }
    recordAuditLog(db, req.admin!, 'ADMIN_LOGOUT', 'session', '', {});
    res.json({ ok: true });
  });

  router.get('/api/admin/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.admin });
  });

  // --- ALL ROUTES BELOW REQUIRE AUTHENTICATION ---
  router.use('/api/admin', requireAuth);
  router.use(createGovernanceRouter(db));
  router.use(createPartnershipRouter(db));

  // Dashboard Overview & Data Quality Metrics
  router.get('/api/admin/overview', (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const quality = {
      discoveredBrokers: (db.prepare('SELECT COUNT(*) as c FROM brokers').get() as { c: number }).c,
      verifiedBrokers: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE admission_status IN ('verified_comparison','commercially_eligible')").get() as { c: number }).c,
      informationalListings: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE admission_status = 'informational_listing'").get() as { c: number }).c,
      researchCandidates: (db.prepare("SELECT COUNT(*) as c FROM brokers WHERE admission_status = 'research_candidate'").get() as { c: number }).c,
      legalEntitiesTotal: (db.prepare('SELECT COUNT(*) as c FROM legal_entities').get() as { c: number }).c,
      legalEntitiesVerified: (db.prepare("SELECT COUNT(*) as c FROM legal_entities WHERE verification_status = 'verified'").get() as { c: number }).c,
      discoveredJurisdictions: (db.prepare('SELECT COUNT(*) as c FROM jurisdictions').get() as { c: number }).c,
      researchOnlyJurisdictions: (db.prepare("SELECT COUNT(*) as c FROM jurisdictions WHERE research_status IN ('discovered','research_only')").get() as { c: number }).c,
      verifiedJurisdictions: (db.prepare("SELECT COUNT(*) as c FROM jurisdictions WHERE research_status IN ('verified_info','verified_brokers','verified_comparison','commercial_permitted')").get() as { c: number }).c,
      restrictedJurisdictions: (db.prepare("SELECT COUNT(*) as c FROM jurisdictions WHERE research_status = 'restricted'").get() as { c: number }).c,
      regulatorsTotal: (db.prepare('SELECT COUNT(*) as c FROM regulators').get() as { c: number }).c,
      evidenceTotal: (db.prepare('SELECT COUNT(*) as c FROM evidence_records').get() as { c: number }).c,
      evidenceGaps: (db.prepare("SELECT COUNT(*) as c FROM evidence_records WHERE evidence_status IN ('unverified','conflicting','expired') OR (expiry_date IS NOT NULL AND expiry_date < ?)").get(today) as { c: number }).c,
      affiliateProgrammes: (db.prepare('SELECT COUNT(*) as c FROM affiliate_programmes').get() as { c: number }).c,
      referralLinksTotal: (db.prepare('SELECT COUNT(*) as c FROM referral_links').get() as { c: number }).c,
      referralClicksTotal: (db.prepare('SELECT COUNT(*) as c FROM referral_clicks').get() as { c: number }).c,
      articlesPublished: (db.prepare("SELECT COUNT(*) as c FROM education_articles WHERE publication_status = 'published'").get() as { c: number }).c,
      articlesDraft: (db.prepare("SELECT COUNT(*) as c FROM education_articles WHERE publication_status = 'draft'").get() as { c: number }).c,
      unreadContacts: (db.prepare("SELECT COUNT(*) as c FROM contact_submissions WHERE status = 'new'").get() as { c: number }).c,
    };

    const allLinks = db.prepare('SELECT id FROM referral_links').all() as { id: number }[];
    let liveEligibleReferrals = 0;
    for (const l of allLinks) {
      if (evaluateReferralLinkById(db, l.id).allowed) liveEligibleReferrals++;
    }

    const globalSwitch = (
      db.prepare("SELECT is_enabled FROM activation_controls WHERE scope_type = 'global' AND scope_key = 'platform'").get() as
        | { is_enabled: number }
        | undefined
    )?.is_enabled === 1;

    const recentAudits = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12')
      .all();

    res.json({
      quality: { ...quality, liveEligibleReferrals, globalCommercialEnabled: globalSwitch },
      recentAudits,
    });
  });

  // --- BROKER MANAGEMENT ---
  router.get('/api/admin/brokers', (_req, res) => {
    const brokers = db
      .prepare(
        `SELECT b.*,
           (SELECT COUNT(*) FROM legal_entities le WHERE le.broker_id = b.id) as entity_count,
           (SELECT COUNT(*) FROM evidence_records er WHERE er.broker_id = b.id AND er.evidence_status = 'verified') as evidence_count
         FROM brokers b
         ORDER BY b.id DESC`
      )
      .all();
    res.json({ brokers });
  });

  const brokerCreateSchema = z.object({
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().max(100).optional(),
    brand_monogram: z.string().trim().min(1).max(3).optional().default('BR'),
    founded_year: z.number().int().min(1800).max(2030).nullable().optional(),
    headquarters: z.string().trim().max(150).optional().default(''),
    official_website: z.string().trim().url().max(300),
    overview: z.string().trim().min(10).max(2000),
    admission_status: z.enum(['research_candidate', 'informational_listing', 'verified_comparison', 'commercially_eligible']).optional().default('research_candidate'),
    publication_status: z.enum(['draft', 'published', 'archived']).optional().default('draft'),
    info_limitations: z.string().trim().max(1000).optional().default(''),
  });

  router.post('/api/admin/brokers', requireRole('researcher', 'editor'), (req, res) => {
    const parsed = brokerCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid broker details.', details: parsed.error.flatten() });
      return;
    }
    if (!isSafeHttpUrl(parsed.data.official_website)) {
      res.status(400).json({ error: 'Official website must use http:// or https://.' });
      return;
    }

    const slug = parsed.data.slug ? slugify(parsed.data.slug) : slugify(parsed.data.name);
    const duplicate = db.prepare('SELECT id, name FROM brokers WHERE slug = ? OR LOWER(name) = LOWER(?)').get(slug, parsed.data.name);
    if (duplicate) {
      res.status(409).json({ error: 'A broker with this name or slug already exists.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO brokers (slug, name, brand_monogram, founded_year, headquarters, official_website, overview, admission_status, publication_status, info_limitations, commercial_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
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

    const id = Number(info.lastInsertRowid);
    ensureBrokerQueuedForAffiliateResearch(db, id, parsed.data.name, req.admin!.email, req.admin!.role);
    recordAuditLog(db, req.admin!, 'CREATE_BROKER', 'brokers', id, { name: parsed.data.name, slug });
    res.status(201).json({ id, slug });
  });

  const brokerPatchSchema = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    headquarters: z.string().trim().max(150).optional(),
    overview: z.string().trim().min(10).max(2000).optional(),
    admission_status: z.enum(['research_candidate', 'informational_listing', 'verified_comparison', 'commercially_eligible']).optional(),
    publication_status: z.enum(['draft', 'published', 'archived']).optional(),
    editorial_review_status: z.enum(['pending', 'in_review', 'verified', 'needs_update']).optional(),
    info_limitations: z.string().trim().max(1000).optional(),
    verification_date: z.string().trim().max(30).nullable().optional(),
  });

  router.patch('/api/admin/brokers/:id', requireRole('researcher', 'editor', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const parsed = brokerPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid broker update payload.', details: parsed.error.flatten() });
      return;
    }
    const existing = db.prepare('SELECT id FROM brokers WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Broker not found.' });
      return;
    }

    // Publication admission validation: verified_comparison/commercially_eligible requires at least 1 verified legal entity & evidence
    if (
      parsed.data.admission_status === 'verified_comparison' ||
      parsed.data.admission_status === 'commercially_eligible'
    ) {
      const verifiedEntities = (
        db.prepare("SELECT COUNT(*) as c FROM legal_entities WHERE broker_id = ? AND verification_status = 'verified'").get(id) as { c: number }
      ).c;
      const verifiedEvidence = (
        db.prepare("SELECT COUNT(*) as c FROM evidence_records WHERE broker_id = ? AND evidence_status = 'verified'").get(id) as { c: number }
      ).c;
      if (verifiedEntities === 0 || verifiedEvidence === 0) {
        res.status(400).json({
          error: 'Cannot promote broker to verified comparison or commercially eligible without at least one verified legal entity and verified supporting evidence.',
        });
        return;
      }
    }

    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }
    if (updates.length === 0) {
      res.json({ ok: true });
      return;
    }
    updates.push("updated_at = datetime('now')");
    values.push(id);

    db.prepare(`UPDATE brokers SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    recordAuditLog(db, req.admin!, 'UPDATE_BROKER', 'brokers', id, parsed.data);
    res.json({ ok: true });
  });

  // --- LEGAL ENTITIES & LICENCES ---
  router.get('/api/admin/entities', (_req, res) => {
    const entities = db
      .prepare(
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
      )
      .all();
    res.json({ entities });
  });

  const entityCreateSchema = z.object({
    broker_id: z.number().int().positive(),
    legal_name: z.string().trim().min(2).max(200),
    jurisdiction_id: z.number().int().positive(),
    regulator_id: z.number().int().positive(),
    licence_number: z.string().trim().min(1).max(120),
    licence_type: z.string().trim().max(150).optional().default('Authorised Financial Firm'),
    licence_status: z.enum(['active', 'suspended', 'revoked', 'unverified', 'representative_office']).optional().default('unverified'),
    verification_status: z.enum(['unverified', 'verified', 'disputed', 'inactive']).optional().default('unverified'),
    compensation_scheme: z.string().trim().max(200).optional().default('None verified'),
    negative_balance_protection: z.string().trim().max(120).optional().default('Not verified'),
    max_retail_leverage: z.string().trim().max(120).optional().default('Not verified'),
  });

  router.post('/api/admin/entities', requireRole('researcher', 'compliance'), (req, res) => {
    const parsed = entityCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid legal entity payload.', details: parsed.error.flatten() });
      return;
    }

    const slug = slugify(`${parsed.data.legal_name}-${Date.now().toString(36).slice(-4)}`);
    const tx = db.transaction(() => {
      const eInfo = db
        .prepare(
          `INSERT INTO legal_entities (slug, broker_id, legal_name, jurisdiction_id, verification_status, commercial_enabled, negative_balance_protection, compensation_scheme, max_retail_leverage, last_verified_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
        )
        .run(
          slug,
          parsed.data.broker_id,
          parsed.data.legal_name,
          parsed.data.jurisdiction_id,
          parsed.data.verification_status,
          parsed.data.negative_balance_protection,
          parsed.data.compensation_scheme,
          parsed.data.max_retail_leverage,
          parsed.data.verification_status === 'verified' ? new Date().toISOString().slice(0, 10) : null
        );
      const entityId = Number(eInfo.lastInsertRowid);

      db.prepare(
        `INSERT INTO regulatory_licences (legal_entity_id, regulator_id, licence_number, licence_type, status, verified_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        entityId,
        parsed.data.regulator_id,
        parsed.data.licence_number,
        parsed.data.licence_type,
        parsed.data.licence_status,
        parsed.data.licence_status === 'active' ? new Date().toISOString().slice(0, 10) : null
      );
      return entityId;
    });

    const entityId = tx();
    recordAuditLog(db, req.admin!, 'CREATE_LEGAL_ENTITY', 'legal_entities', entityId, { legal_name: parsed.data.legal_name });
    res.status(201).json({ id: entityId, slug });
  });

  // --- JURISDICTION MANAGEMENT ---
  router.get('/api/admin/jurisdictions', (_req, res) => {
    const jurisdictions = db.prepare('SELECT * FROM jurisdictions ORDER BY continent ASC, name ASC').all();
    res.json({ jurisdictions });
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
    research_status: z.enum(['discovered', 'research_only', 'verified_info', 'verified_brokers', 'verified_comparison', 'commercial_permitted', 'restricted']).optional().default('discovered'),
    publication_status: z.enum(['draft', 'published', 'archived']).optional().default('draft'),
  });

  router.post('/api/admin/jurisdictions', requireRole('researcher', 'compliance'), (req, res) => {
    const parsed = jurisdictionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid jurisdiction data.', details: parsed.error.flatten() });
      return;
    }
    const slug = slugify(parsed.data.name);
    const dup = db
      .prepare('SELECT id FROM jurisdictions WHERE slug = ? OR UPPER(iso2) = UPPER(?)')
      .get(slug, parsed.data.iso2);
    if (dup) {
      res.status(409).json({ error: 'Jurisdiction or ISO2 code already exists.' });
      return;
    }

    const info = db
      .prepare(
        `INSERT INTO jurisdictions (slug, name, official_name, iso2, iso3, flag_emoji, region, continent, local_currency, forex_regulation, cfd_regulation, research_status, publication_status, commercial_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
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

    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_JURISDICTION', 'jurisdictions', id, { name: parsed.data.name, iso2: parsed.data.iso2 });
    res.status(201).json({ id, slug });
  });

  router.patch('/api/admin/jurisdictions/:id', requireRole('researcher', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      research_status: z.enum(['discovered', 'research_only', 'verified_info', 'verified_brokers', 'verified_comparison', 'commercial_permitted', 'restricted']).optional(),
      publication_status: z.enum(['draft', 'published', 'archived']).optional(),
      forex_regulation: z.string().max(1500).optional(),
      cfd_regulation: z.string().max(1500).optional(),
      leverage_restrictions: z.string().max(1000).optional(),
      investor_compensation: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid jurisdiction update.' });
      return;
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) {
        updates.push(`${k} = ?`);
        values.push(v);
      }
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE jurisdictions SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_JURISDICTION', 'jurisdictions', id, parsed.data);
    }
    res.json({ ok: true });
  });

  // --- EVIDENCE MANAGEMENT ---
  router.get('/api/admin/evidence', (_req, res) => {
    const evidence = db
      .prepare(
        `SELECT er.*, b.name as broker_name, le.legal_name, j.name as jurisdiction_name
         FROM evidence_records er
         LEFT JOIN brokers b ON b.id = er.broker_id
         LEFT JOIN legal_entities le ON le.id = er.legal_entity_id
         LEFT JOIN jurisdictions j ON j.id = er.jurisdiction_id
         ORDER BY er.id DESC`
      )
      .all();
    res.json({ evidence });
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

  router.post('/api/admin/evidence', requireRole('researcher', 'compliance'), (req, res) => {
    const parsed = evidenceCreateSchema.safeParse(req.body);
    if (!parsed.success || !isSafeHttpUrl(parsed.data.source_url)) {
      res.status(400).json({ error: 'Invalid evidence record or unsafe URL.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO evidence_records (entity_type, broker_id, legal_entity_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, expiry_date, evidence_status, conflicting_notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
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
        req.admin!.email
      );
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_EVIDENCE', 'evidence_records', id, { source: parsed.data.source_organisation });
    res.status(201).json({ id });
  });

  router.patch('/api/admin/evidence/:id', requireRole('researcher', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      evidence_status: z.enum(['verified', 'unverified', 'expired', 'conflicting']),
      conflicting_notes: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid evidence status update.' });
      return;
    }
    db.prepare('UPDATE evidence_records SET evidence_status = ?, conflicting_notes = COALESCE(?, conflicting_notes) WHERE id = ?').run(
      parsed.data.evidence_status,
      parsed.data.conflicting_notes ?? null,
      id
    );
    recordAuditLog(db, req.admin!, 'UPDATE_EVIDENCE', 'evidence_records', id, parsed.data);
    res.json({ ok: true });
  });

  // --- AFFILIATE PROGRAMMES, REFERRAL LINKS & 8-LEVEL COMMERCIAL ACTIVATION ---
  router.get('/api/admin/affiliates', requireRole('commercial', 'compliance'), (_req, res) => {
    const programmes = db
      .prepare(
        `SELECT ap.*, b.name as broker_name, le.legal_name
         FROM affiliate_programmes ap
         JOIN brokers b ON b.id = ap.broker_id
         LEFT JOIN legal_entities le ON le.id = ap.legal_entity_id
         ORDER BY ap.id DESC`
      )
      .all();

    const links = (
      db
        .prepare(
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
        )
        .all() as any[]
    ).map((l) => ({
      ...l,
      gateEvaluation: evaluateReferralLinkById(db, l.id),
    }));

    res.json({ programmes, links });
  });

  router.patch('/api/admin/affiliates/:id', requireRole('commercial', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      affiliate_id: z.string().max(120).optional(),
      agreement_status: z.enum(['none', 'research_only', 'pending', 'active', 'suspended', 'expired']).optional(),
      compliance_status: z.enum(['unreviewed', 'pending', 'approved', 'rejected']).optional(),
      campaign_enabled: z.boolean().optional(),
      effective_date: z.string().nullable().optional(),
      expiry_date: z.string().nullable().optional(),
      promotional_restrictions: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid affiliate update payload.' });
      return;
    }

    // Only compliance or super_admin may change compliance_status to approved
    if (parsed.data.compliance_status && !['compliance', 'super_admin'].includes(req.admin!.role)) {
      res.status(403).json({ error: 'Only Compliance or Super Admin may modify compliance approval status.' });
      return;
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
      db.prepare(`UPDATE affiliate_programmes SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_AFFILIATE_PROGRAMME', 'affiliate_programmes', id, parsed.data);
    }
    res.json({ ok: true });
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

  router.post('/api/admin/referral-links', requireRole('commercial', 'compliance'), (req, res) => {
    const parsed = referralCreateSchema.safeParse(req.body);
    if (!parsed.success || !isSafeHttpUrl(parsed.data.destination_url)) {
      res.status(400).json({ error: 'Invalid referral link details or unsafe URL.' });
      return;
    }
    const code = slugify(parsed.data.referral_code);
    const dup = db.prepare('SELECT id FROM referral_links WHERE referral_code = ?').get(code);
    if (dup) {
      res.status(409).json({ error: 'Referral code already exists.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO referral_links (programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id, customer_category, referral_code, campaign_name, destination_url, link_enabled, compliance_approved, required_disclosure, required_risk_warning)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
      )
      .run(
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
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_REFERRAL_LINK', 'referral_links', id, { code });
    res.status(201).json({ id, referral_code: code, gateEvaluation: evaluateReferralLinkById(db, id) });
  });

  router.patch('/api/admin/referral-links/:id', requireRole('commercial', 'compliance'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      link_enabled: z.boolean().optional(),
      compliance_approved: z.boolean().optional(),
      destination_url: z.string().url().optional(),
      effective_date: z.string().nullable().optional(),
      expiry_date: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid referral link update.' });
      return;
    }
    if (parsed.data.compliance_approved !== undefined && !['compliance', 'super_admin'].includes(req.admin!.role)) {
      res.status(403).json({ error: 'Only Compliance or Super Admin may grant referral compliance approval.' });
      return;
    }
    if (parsed.data.destination_url && !isSafeHttpUrl(parsed.data.destination_url)) {
      res.status(400).json({ error: 'Unsafe destination URL.' });
      return;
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
      db.prepare(`UPDATE referral_links SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_REFERRAL_LINK', 'referral_links', id, parsed.data);
    }

    res.json({ ok: true, gateEvaluation: evaluateReferralLinkById(db, id) });
  });

  // Authenticated read-only simulation. Do not call the public redirect route.
  const simulatorDb: SimulatorReadDb = {
    get: <T,>(sql: string, ...params: unknown[]) => db.prepare(sql).get(...params) as T | undefined,
    all: <T,>(sql: string, ...params: unknown[]) => db.prepare(sql).all(...params) as T[],
  };
  router.get('/api/admin/referral-simulator/options', requireRole('compliance', 'commercial'), async (_req, res, next) => {
    try {
      res.json(await simulatorOptions(simulatorDb));
    } catch (error) { next(error); }
  });
  router.post('/api/admin/referral-simulator/evaluate', requireRole('compliance', 'commercial'), async (req, res, next) => {
    const parsed = referralSimulationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid referral simulation input.' });
      return;
    }
    try {
      res.json(await simulateReferral(simulatorDb, {
        publicReferral: (id, jurisdictionId, context) => findSafePublicReferralForBroker(db, id, jurisdictionId, null, 'retail', context),
        restrictions: (brokerId, jurisdictionId, context) => checkJurisdictionReferralRestrictions(db, { brokerId, jurisdictionId, customerCategory: 'retail', ...context }),
        redirect: (code, context) => evaluateReferralLinkByCode(db, code, context),
      }, parsed.data));
    } catch (error) {
      if (error instanceof SimulationInputError) res.status(400).json({ error: error.message });
      else next(error);
    }
  });

  // Commercial Settings & Diagnostics (preserves legacy /api/admin/activation contract + additive diagnostics)
  router.get('/api/admin/activation', requireRole('compliance', 'commercial'), (_req, res) => {
    const controls = db.prepare('SELECT * FROM activation_controls ORDER BY scope_type, scope_key').all();
    const brokers = db
      .prepare('SELECT id, name, slug, admission_status, commercial_enabled, official_website FROM brokers ORDER BY name ASC')
      .all() as any[];
    const entities = db
      .prepare(
        `SELECT le.id, le.legal_name, b.name as broker_name, j.iso2, le.verification_status, le.commercial_enabled
         FROM legal_entities le
         JOIN brokers b ON b.id = le.broker_id
         JOIN jurisdictions j ON j.id = le.jurisdiction_id
         ORDER BY b.name ASC`
      )
      .all();
    const jurisdictions = db
      .prepare('SELECT id, name, iso2, research_status, forex_regulation, cfd_regulation, commercial_enabled FROM jurisdictions ORDER BY name ASC')
      .all() as any[];
    const products = db
      .prepare('SELECT id, name, slug, commercial_enabled FROM financial_products ORDER BY name ASC')
      .all() as any[];
    const campaigns = db
      .prepare('SELECT id, programme_name, agreement_status, compliance_status, campaign_enabled FROM affiliate_programmes ORDER BY id DESC')
      .all();
    const links = (
      db
        .prepare('SELECT id, referral_code, campaign_name, link_enabled, compliance_approved FROM referral_links ORDER BY id DESC')
        .all() as any[]
    ).map((l) => ({
      ...l,
      gateEvaluation: evaluateReferralLinkById(db, l.id),
    }));

    const restrictedJurisdictions = jurisdictions.filter((j) => j.research_status === 'restricted');
    const eligibilityRestrictions = db
      .prepare(
        `SELECT bje.id, b.name as broker_name, b.slug as broker_slug,
                j.name as jurisdiction_name, j.iso2,
                bje.customer_category, bje.eligibility_status,
                bje.leverage_cap, bje.explanation, bje.products_available_json
         FROM broker_jurisdiction_eligibility bje
         JOIN brokers b ON b.id = bje.broker_id
         JOIN jurisdictions j ON j.id = bje.jurisdiction_id
         WHERE bje.eligibility_status IN ('restricted', 'prohibited')
         ORDER BY j.name ASC, b.name ASC`
      )
      .all();

    const preservedExistingLinks = brokers
      .filter((b) => /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(b.official_website || ''))
      .map((b) => ({
        broker_id: b.id,
        broker_name: b.name,
        broker_slug: b.slug,
        official_website: b.official_website,
      }));

    const recentCommercialAudit = db
      .prepare(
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
      )
      .all();

    const summary = {
      activeManagedLinks: links.filter((l) => l.gateEvaluation?.allowed).length,
      inactiveManagedLinks: links.filter((l) => !l.gateEvaluation?.allowed && l.gateEvaluation?.statusSummary === 'inactive').length,
      restrictedManagedLinks: links.filter((l) => !l.gateEvaluation?.allowed && l.gateEvaluation?.statusSummary === 'restricted').length,
      preservedDirectLinks: preservedExistingLinks.length,
      restrictedJurisdictionsCount: restrictedJurisdictions.length,
      eligibilityRestrictionsCount: eligibilityRestrictions.length,
    };

    res.json({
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
  });

  const toggleSchema = z.object({
    level: z.enum(['global', 'customer_category', 'broker', 'legal_entity', 'jurisdiction', 'product', 'campaign', 'referral_link', 'eligibility_promotion']),
    targetId: z.union([z.number().int().positive(), z.string().min(1)]),
    enabled: z.boolean(),
    reason: z.string().trim().max(300).optional().default(''),
  });

  router.post('/api/admin/activation/toggle', requireRole('compliance'), (req, res) => {
    const parsed = toggleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid activation toggle payload.' });
      return;
    }

    const { level, targetId, enabled, reason } = parsed.data;
    const bit = enabled ? 1 : 0;

    if (level === 'global') {
      if (req.admin!.role !== 'super_admin') {
        res.status(403).json({ error: 'Only Super Admin may toggle the Global Platform commercial switch.' });
        return;
      }
      db.prepare(
        `UPDATE activation_controls SET is_enabled = ?, updated_by = ?, updated_at = datetime('now'), reason = ?
         WHERE scope_type = 'global' AND scope_key = 'platform'`
      ).run(bit, req.admin!.email, reason);
    } else if (level === 'customer_category') {
      db.prepare(
        `UPDATE activation_controls SET is_enabled = ?, updated_by = ?, updated_at = datetime('now'), reason = ?
         WHERE scope_type = 'customer_category' AND scope_key = ?`
      ).run(bit, req.admin!.email, reason, String(targetId));
    } else if (level === 'broker') {
      db.prepare('UPDATE brokers SET commercial_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'legal_entity') {
      db.prepare('UPDATE legal_entities SET commercial_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'jurisdiction') {
      db.prepare('UPDATE jurisdictions SET commercial_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'product') {
      db.prepare('UPDATE financial_products SET commercial_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'campaign') {
      db.prepare('UPDATE affiliate_programmes SET campaign_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'referral_link') {
      db.prepare('UPDATE referral_links SET link_enabled = ? WHERE id = ?').run(bit, Number(targetId));
    } else if (level === 'eligibility_promotion') {
      db.prepare('UPDATE broker_jurisdiction_eligibility SET commercial_promotion_permitted = ? WHERE id = ?').run(bit, Number(targetId));
    }

    recordAuditLog(db, req.admin!, 'TOGGLE_COMMERCIAL_ACTIVATION', level, String(targetId), { enabled, reason });
    res.json({ ok: true, level, targetId, enabled });
  });

  // Immediate Global Commercial Kill Switch
  router.post('/api/admin/activation/kill-switch', requireRole('compliance', 'commercial'), (req, res) => {
    const tx = db.transaction(() => {
      db.prepare("UPDATE activation_controls SET is_enabled = 0, updated_by = ?, updated_at = datetime('now'), reason = 'Emergency global deactivation'").run(req.admin!.email);
      db.prepare('UPDATE referral_links SET link_enabled = 0').run();
      db.prepare('UPDATE affiliate_programmes SET campaign_enabled = 0').run();
    });
    tx();
    recordAuditLog(db, req.admin!, 'GLOBAL_COMMERCIAL_KILL_SWITCH', 'platform', 'all', {});
    res.json({ ok: true, message: 'All commercial referral links and platform switches have been immediately disabled.' });
  });

  // --- COMMERCIAL ANALYTICS & PARTNER REPORTS ---
  router.get('/api/admin/commercial-reports', requireRole('commercial', 'compliance'), (_req, res) => {
    const clickBreakdown = db
      .prepare(
        `SELECT b.name as broker_name, j.name as jurisdiction_name, fp.name as product_name, COUNT(rc.id) as clicks
         FROM referral_clicks rc
         JOIN brokers b ON b.id = rc.broker_id
         JOIN jurisdictions j ON j.id = rc.jurisdiction_id
         JOIN financial_products fp ON fp.id = rc.product_id
         GROUP BY rc.broker_id, rc.jurisdiction_id, rc.product_id
         ORDER BY clicks DESC`
      )
      .all();

    const partnerReports = db
      .prepare(
        `SELECT cr.*, b.name as broker_name, j.name as jurisdiction_name, fp.name as product_name
         FROM commercial_reports cr
         JOIN brokers b ON b.id = cr.broker_id
         LEFT JOIN jurisdictions j ON j.id = cr.jurisdiction_id
         LEFT JOIN financial_products fp ON fp.id = cr.product_id
         ORDER BY cr.period_month DESC, cr.id DESC`
      )
      .all();

    res.json({ clickBreakdown, partnerReports });
  });

  router.post('/api/admin/commercial-reports', requireRole('commercial'), (req, res) => {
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
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid commercial report entry.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO commercial_reports (broker_id, jurisdiction_id, product_id, period_month, clicks, qualified_accounts, commission_amount, commission_currency, source_note, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        parsed.data.broker_id,
        parsed.data.jurisdiction_id ?? null,
        parsed.data.product_id ?? null,
        parsed.data.period_month,
        parsed.data.clicks,
        parsed.data.qualified_accounts,
        parsed.data.commission_amount,
        parsed.data.commission_currency.toUpperCase(),
        parsed.data.source_note,
        req.admin!.email
      );
    recordAuditLog(db, req.admin!, 'RECORD_COMMERCIAL_REPORT', 'commercial_reports', Number(info.lastInsertRowid), parsed.data);
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  // --- EDUCATION CMS ---
  router.get('/api/admin/education', (_req, res) => {
    const articles = db.prepare('SELECT * FROM education_articles ORDER BY id DESC').all();
    res.json({ articles });
  });

  router.post('/api/admin/education', requireRole('editor', 'researcher'), (req, res) => {
    const schema = z.object({
      title: z.string().trim().min(5).max(180),
      category: z.preprocess(normalizeEducationCategory, z.enum(EDUCATION_CATEGORIES)),
      content_type: z.enum(['article', 'guide', 'tutorial', 'protection']).default('article'),
      summary: z.string().trim().min(10).max(600),
      body_markdown: z.string().trim().min(20).max(20000),
      reading_time_minutes: z.number().int().min(1).max(60).default(5),
      publication_status: z.enum(['draft', 'published', 'archived']).default('draft'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid educational article data.', details: parsed.error.flatten() });
      return;
    }
    const slug = slugify(parsed.data.title);
    const dup = db.prepare('SELECT id FROM education_articles WHERE slug = ?').get(slug);
    if (dup) {
      res.status(409).json({ error: 'An article with this title/slug already exists.' });
      return;
    }
    const info = db
      .prepare(
        `INSERT INTO education_articles (slug, title, category, content_type, summary, body_markdown, reading_time_minutes, publication_status, author_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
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
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_ARTICLE', 'education_articles', id, { slug, status: parsed.data.publication_status });
    res.status(201).json({ id, slug });
  });

  router.patch('/api/admin/education/:id', requireRole('editor'), (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      publication_status: z.enum(['draft', 'published', 'archived']).optional(),
      title: z.string().min(5).max(180).optional(),
      summary: z.string().min(10).max(600).optional(),
      author_name: z.literal(YMG_EDITORIAL_BYLINE).optional(),
      category: z.preprocess(normalizeEducationCategory, z.enum(EDUCATION_CATEGORIES)).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid article update.' });
      return;
    }
    if ((parsed.data.author_name !== undefined || parsed.data.category !== undefined) && !db.prepare('SELECT id FROM education_articles WHERE id = ?').get(id)) {
      res.status(404).json({ error: 'Educational article not found.' });
      return;
    }
    const updates: string[] = [];
    const values: unknown[] = [];
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) { updates.push(`${k} = ?`); values.push(v); }
    }
    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE education_articles SET ${updates.join(', ')} WHERE id = ?`).run(...values);
      recordAuditLog(db, req.admin!, 'UPDATE_ARTICLE', 'education_articles', id, parsed.data);
    }
    res.json({ ok: true });
  });

  // --- STRUCTURED EXPORT (JSON / CSV) & IMPORT WITH PREVIEW & DUPLICATE DETECTION ---
  const EXPORTABLE_TABLES = {
    brokers: 'SELECT id, slug, name, founded_year, headquarters, official_website, admission_status, publication_status, verification_date FROM brokers ORDER BY id ASC',
    jurisdictions: 'SELECT id, slug, name, official_name, iso2, iso3, region, continent, local_currency, research_status, publication_status, last_verified_at FROM jurisdictions ORDER BY id ASC',
    regulators: 'SELECT id, slug, official_name, abbreviation, jurisdiction_id, official_website, register_url, verification_status, last_verified_at FROM regulators ORDER BY id ASC',
    legal_entities: 'SELECT id, slug, broker_id, legal_name, jurisdiction_id, verification_status, negative_balance_protection, compensation_scheme, max_retail_leverage, last_verified_at FROM legal_entities ORDER BY id ASC',
    evidence: 'SELECT id, entity_type, broker_id, legal_entity_id, jurisdiction_id, source_url, source_organisation, verified_fact, verification_date, expiry_date, evidence_status FROM evidence_records ORDER BY id ASC',
  } as const;

  router.get('/api/admin/export/:resource', requireRole('researcher', 'compliance', 'editor'), (req, res) => {
    const resource = req.params.resource as keyof typeof EXPORTABLE_TABLES;
    const format = String(req.query.format || 'json').toLowerCase();
    const sql = EXPORTABLE_TABLES[resource];
    if (!sql) {
      res.status(400).json({ error: 'Unsupported export resource.' });
      return;
    }

    const rows = db.prepare(sql).all() as Record<string, unknown>[];
    recordAuditLog(db, req.admin!, 'EXPORT_DATA', resource, format, { count: rows.length });

    if (format === 'csv') {
      const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
      const csvLines = [
        headers.join(','),
        ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ymg-${resource}.csv"`);
      res.send(csvLines.join('\n'));
      return;
    }

    res.json({ resource, exportedAt: new Date().toISOString(), count: rows.length, records: rows });
  });

  router.post('/api/admin/import/jurisdictions', requireRole('researcher'), (req, res) => {
    const schema = z.object({
      dryRun: z.boolean().optional().default(true),
      records: z.array(jurisdictionCreateSchema).min(1).max(100),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import payload.', details: parsed.error.flatten() });
      return;
    }

    const preview = parsed.data.records.map((rec) => {
      const slug = slugify(rec.name);
      const exists = db.prepare('SELECT id, name FROM jurisdictions WHERE slug = ? OR UPPER(iso2) = UPPER(?)').get(slug, rec.iso2);
      return {
        name: rec.name,
        iso2: rec.iso2.toUpperCase(),
        status: exists ? 'duplicate_skipped' : 'ready_to_insert',
      };
    });

    if (parsed.data.dryRun) {
      res.json({ dryRun: true, preview, insertable: preview.filter((p) => p.status === 'ready_to_insert').length });
      return;
    }

    let inserted = 0;
    const tx = db.transaction(() => {
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO jurisdictions (slug, name, official_name, iso2, iso3, flag_emoji, region, continent, local_currency, forex_regulation, cfd_regulation, research_status, publication_status, commercial_enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      );
      for (const rec of parsed.data.records) {
        const info = stmt.run(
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
    });
    tx();
    recordAuditLog(db, req.admin!, 'IMPORT_JURISDICTIONS', 'jurisdictions', '', { inserted, submitted: parsed.data.records.length });
    res.status(201).json({ dryRun: false, inserted, skippedDuplicates: parsed.data.records.length - inserted });
  });

  // --- BACKUP, USERS, AUDIT LOGS & CONTACTS ---
  router.post('/api/admin/backup', requireRole('super_admin'), async (req, res) => {
    try {
      const backup = await createDatabaseBackup(db, 'admin');
      recordAuditLog(db, req.admin!, 'DATABASE_BACKUP', 'database', backup.filename, { sizeBytes: backup.sizeBytes });
      res.status(201).json(backup);
    } catch (err) {
      res.status(500).json({ error: 'Database backup failed.' });
    }
  });

  router.get('/api/admin/users', requireRole('super_admin'), (_req, res) => {
    const users = db
      .prepare('SELECT id, email, display_name, role, is_active, created_at, last_login_at FROM admin_users ORDER BY id ASC')
      .all();
    res.json({ users });
  });

  router.post('/api/admin/users', requireRole('super_admin'), (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(180),
      displayName: z.string().trim().min(2).max(100),
      role: z.enum(['super_admin', 'researcher', 'editor', 'compliance', 'commercial']),
      password: z.string().min(10).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user payload (password min 10 chars).' });
      return;
    }
    const existing = db.prepare('SELECT id FROM admin_users WHERE LOWER(email) = LOWER(?)').get(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'An admin user with this email already exists.' });
      return;
    }
    const { hash, salt } = hashPassword(parsed.data.password);
    const info = db
      .prepare('INSERT INTO admin_users (email, display_name, role, password_hash, password_salt, is_active) VALUES (?, ?, ?, ?, ?, 1)')
      .run(parsed.data.email.toLowerCase(), parsed.data.displayName, parsed.data.role as AdminRole, hash, salt);
    const id = Number(info.lastInsertRowid);
    recordAuditLog(db, req.admin!, 'CREATE_ADMIN_USER', 'admin_users', id, { email: parsed.data.email, role: parsed.data.role });
    res.status(201).json({ id });
  });

  router.get('/api/admin/audit-logs', requireRole('super_admin', 'compliance'), (_req, res) => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all();
    res.json({ logs });
  });

  router.get('/api/admin/contacts', requireRole('super_admin', 'editor', 'compliance'), (_req, res) => {
    const contacts = db.prepare('SELECT * FROM contact_submissions ORDER BY id DESC LIMIT 100').all();
    res.json({ contacts });
  });

  return router;
}
