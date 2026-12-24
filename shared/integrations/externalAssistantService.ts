// Phase 4B.3 — External Assistant Partnership Management API Service
// Shared across Express and Cloudflare Workers via YmgAsyncDb (zero Node-only imports).
//
// Security invariants:
// - Scoped Bearer API keys stored strictly as SHA-256 hex hashes.
// - Explicit scope checks: partnerships:read, partnerships:write, partnerships:draft_links.
// - External assistants CANNOT auto-publish affiliate links (link_enabled is HARD-LOCKED to 0).
// - Existing active affiliate links (IC Markets, Blueberry Markets, Tickmill, or any owner-published link)
//   are NEVER overwritten or deactivated by draft link additions.
// - Idempotency-Key support prevents duplicate writes on retries.
// - Every mutation writes an audit log entry.

import { z } from 'zod';
import type { YmgAsyncDb } from '../../worker/db.ts';
import { isSafeExternalHttpsUrl, sha256Hex } from './crypto.ts';
import type { ExternalApiScope } from './types.ts';

export const LIFECYCLE_STATES = [
  'programme_research_pending',
  'programme_discovered',
  'eligibility_research_in_progress',
  'direct_confirmation_required',
  'existing_partnership_identified',
  'application_eligibility_established',
  'application_preparation_pending',
  'application_prepared',
  'owner_review_required',
  'application_submitted',
  'email_verification_required',
  'identity_verification_required',
  'corporate_verification_required',
  'awaiting_broker_approval',
  'commercial_terms_under_review',
  'partnership_approved',
  'referral_links_received',
  'referral_links_verified',
  'compliance_review_required',
  'commercial_activation_eligible',
  'commercial_activation_authorised',
  'partnership_active',
  'partnership_suspended',
  'application_rejected',
  'partnership_terminated',
  'programme_unavailable',
  'not_currently_pursuing',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const draftTrackingLinkSchema = z.object({
  destination_url: z.string().trim().url().max(600),
  label: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  // Explicitly reject if caller tries to force publication
  link_enabled: z.boolean().optional(),
  publish: z.boolean().optional(),
});

export const externalPartnershipPatchSchema = z
  .object({
    applicant_type: z.enum(['individual', 'corporate']).optional(),
    application_status: z.enum(LIFECYCLE_STATES).optional(),
    submission_date: z.string().trim().regex(ISO_DATE_RE, 'submission_date must be YYYY-MM-DD').nullable().optional(),
    application_reference: z.string().trim().max(160).optional(),
    verification_status: z
      .enum(['not_started', 'pending', 'id_verified', 'address_verified', 'fully_verified', 'rejected'])
      .optional(),
    partnership_approval_status: z.enum(['pending', 'under_review', 'approved', 'rejected', 'suspended']).optional(),
    broker_response_summary: z.string().trim().max(3000).optional(),
    follow_up_date: z.string().trim().regex(ISO_DATE_RE, 'follow_up_date must be YYYY-MM-DD').nullable().optional(),
    outstanding_actions: z.string().trim().max(2000).optional(),
    contractual_requirements: z.string().trim().max(2000).optional(),
    manager_name: z.string().trim().max(160).optional(),
    manager_email: z.string().trim().email().max(180).or(z.literal('')).optional(),
    manager_contact_notes: z.string().trim().max(1000).optional(),
    api_availability: z
      .enum([
        'confirmed',
        'potentially_available',
        'awaiting_broker_confirmation',
        'not_publicly_documented',
        'confirmed_unavailable',
      ])
      .optional(),
    api_integration_notes: z.string().trim().max(2000).optional(),
    commercial_model: z
      .enum(['cpa', 'revenue_share', 'ib_rebates', 'hybrid', 'sub_affiliate', 'fixed_fee', 'other', 'unconfirmed'])
      .optional(),
    negotiated_terms_summary: z.string().trim().max(2000).optional(),
    draft_tracking_link: draftTrackingLinkSchema.optional(),
    notes: z.string().trim().max(3000).optional(),
    // Guard against unauthorised activation attempts
    owner_activation_authorised: z.boolean().optional(),
    publish_public_link: z.boolean().optional(),
  })
  .strict();

export const externalBatchUpdateSchema = z.object({
  updates: z
    .array(
      externalPartnershipPatchSchema.extend({
        broker_slug: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-z0-9-]{2,80}$/, 'broker_slug must be a valid lowercase slug'),
      })
    )
    .min(1)
    .max(50),
});

export interface AuthenticatedExternalToken {
  id: number;
  name: string;
  tokenPrefix: string;
  scopes: ExternalApiScope[];
}

export interface ServiceResponse {
  status: number;
  body: Record<string, unknown>;
}

export async function authenticateExternalBearerToken(
  db: YmgAsyncDb,
  authHeader: string | null | undefined
): Promise<{ ok: true; token: AuthenticatedExternalToken } | { ok: false; status: number; error: string }> {
  const header = (authHeader || '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, error: 'Missing or malformed Authorization: Bearer <token> header.' };
  }
  const plaintext = header.slice(7).trim();
  if (!plaintext || plaintext.length < 20 || plaintext.length > 256) {
    return { ok: false, status: 401, error: 'Invalid external API token.' };
  }

  const tokenHash = await sha256Hex(plaintext);
  const row = await db.get<{
    id: number;
    name: string;
    token_prefix: string;
    scopes_json: string;
    is_active: number;
    expires_at: string | null;
    revoked_at: string | null;
  }>(
    `SELECT id, name, token_prefix, scopes_json, is_active, expires_at, revoked_at
     FROM external_api_tokens
     WHERE token_hash = ?`,
    tokenHash
  );

  if (!row || row.is_active !== 1 || row.revoked_at) {
    return { ok: false, status: 401, error: 'Invalid or revoked external API token.' };
  }
  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
    return { ok: false, status: 401, error: 'External API token has expired.' };
  }

  let scopes: ExternalApiScope[] = [];
  try {
    const parsed = JSON.parse(row.scopes_json);
    if (Array.isArray(parsed)) {
      scopes = parsed.filter(
        (s): s is ExternalApiScope =>
          s === 'partnerships:read' || s === 'partnerships:write' || s === 'partnerships:draft_links'
      );
    }
  } catch {
    scopes = [];
  }

  await db.run(
    "UPDATE external_api_tokens SET last_used_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    row.id
  );

  return {
    ok: true,
    token: {
      id: row.id,
      name: row.name,
      tokenPrefix: row.token_prefix,
      scopes,
    },
  };
}

function hasScope(token: AuthenticatedExternalToken, scope: ExternalApiScope): boolean {
  return token.scopes.includes(scope);
}

async function writeExternalAudit(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
): Promise<void> {
  await db.run(
    `INSERT INTO audit_logs (actor_email, actor_role, action, target_type, target_id, details_json)
     VALUES (?, 'external_assistant', ?, ?, ?, ?)`,
    `assistant:${token.name} (${token.tokenPrefix})`,
    action,
    entityType,
    entityId,
    JSON.stringify(details)
  );
}

async function checkIdempotency(
  db: YmgAsyncDb,
  tokenId: number,
  key: string | null | undefined,
  method: string,
  path: string,
  rawBodyStr: string
): Promise<
  | { hit: true; response: ServiceResponse }
  | { hit: false; normalizedKey: string | null; requestHash: string }
  | { conflict: true; response: ServiceResponse }
> {
  const cleanKey = (key || '').trim();
  const requestHash = await sha256Hex(`${method}:${path}:${rawBodyStr}`);
  if (!cleanKey) {
    return { hit: false, normalizedKey: null, requestHash };
  }
  if (cleanKey.length < 8 || cleanKey.length > 128) {
    return {
      conflict: true,
      response: {
        status: 400,
        body: { error: 'Idempotency-Key header must be between 8 and 128 characters.' },
      },
    };
  }
  const existing = await db.get<{
    request_hash: string;
    response_status: number;
    response_body_json: string;
  }>(
    `SELECT request_hash, response_status, response_body_json
     FROM external_api_idempotency
     WHERE token_id = ? AND idempotency_key = ? AND method = ? AND path = ?`,
    tokenId,
    cleanKey,
    method,
    path
  );

  if (!existing) {
    return { hit: false, normalizedKey: cleanKey, requestHash };
  }
  if (existing.request_hash !== requestHash) {
    return {
      conflict: true,
      response: {
        status: 409,
        body: {
          error: 'Idempotency-Key was previously used with a different request payload.',
        },
      },
    };
  }
  let parsedBody: Record<string, unknown> = {};
  try {
    parsedBody = JSON.parse(existing.response_body_json);
  } catch {
    parsedBody = { ok: true };
  }
  return {
    hit: true,
    response: {
      status: existing.response_status,
      body: { ...parsedBody, idempotentReplay: true },
    },
  };
}

async function saveIdempotency(
  db: YmgAsyncDb,
  tokenId: number,
  normalizedKey: string | null,
  method: string,
  path: string,
  requestHash: string,
  res: ServiceResponse
): Promise<void> {
  if (!normalizedKey) return;
  await db.run(
    `INSERT OR IGNORE INTO external_api_idempotency (
      token_id, idempotency_key, method, path, request_hash, response_status, response_body_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    tokenId,
    normalizedKey,
    method,
    path,
    requestHash,
    res.status,
    JSON.stringify(res.body)
  );
}

export async function listExternalPartnerships(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  filters: { brokerSlug?: string | null; status?: string | null; limit?: number }
): Promise<ServiceResponse> {
  if (!hasScope(token, 'partnerships:read')) {
    return { status: 403, body: { error: 'Token lacks required scope: partnerships:read.' } };
  }

  const limit = Math.min(Math.max(Number(filters.limit || 100), 1), 200);
  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (filters.brokerSlug && filters.brokerSlug.trim()) {
    whereClauses.push('b.slug = ?');
    params.push(filters.brokerSlug.trim().toLowerCase());
  }
  if (filters.status && filters.status.trim()) {
    whereClauses.push('COALESCE(bp.lifecycle_state, bai.lifecycle_state) = ?');
    params.push(filters.status.trim());
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  params.push(limit);

  const rows = await db.all<Record<string, unknown>>(
    `SELECT
        b.id AS broker_id,
        b.slug AS broker_slug,
        b.name AS broker_name,
        b.official_website,
        bai.has_affiliate_programme,
        bai.programme_name,
        bai.programme_type,
        bai.lifecycle_state AS intelligence_status,
        bai.preferred_applicant_type,
        bai.follow_up_date AS intelligence_follow_up_date,
        bai.recommended_next_action,
        bp.id AS partnership_id,
        bp.applicant_type,
        bp.lifecycle_state AS application_status,
        bp.is_existing_relationship,
        bp.external_affiliate_id,
        bp.commercial_model,
        bp.negotiated_terms_summary,
        bp.follow_up_date AS partnership_follow_up_date,
        bp.notes AS partnership_notes,
        ext.submission_date,
        ext.application_reference,
        ext.verification_status,
        ext.partnership_approval_status,
        ext.broker_response_summary,
        ext.outstanding_actions,
        ext.contractual_requirements,
        ext.manager_name,
        ext.manager_email,
        ext.manager_contact_notes,
        ext.api_integration_notes,
        ext.last_external_update_at,
        bad.affiliate_tech_provider,
        bad.api_availability,
        bad.api_docs_url,
        bad.connection_status AS api_connection_status,
        (SELECT COUNT(*) FROM referral_links rl WHERE rl.broker_id = b.id AND rl.link_enabled = 1) AS active_public_links_count,
        (SELECT COUNT(*) FROM referral_links rl WHERE rl.broker_id = b.id AND rl.link_enabled = 0) AS draft_links_count
     FROM brokers b
     LEFT JOIN broker_affiliate_intelligence bai ON bai.broker_id = b.id
     LEFT JOIN broker_partnerships bp ON bp.id = (
       SELECT bp2.id FROM broker_partnerships bp2
       WHERE bp2.broker_id = b.id
       ORDER BY bp2.is_existing_relationship DESC, bp2.updated_at DESC, bp2.id DESC
       LIMIT 1
     )
     LEFT JOIN broker_partnership_automation_ext ext ON ext.partnership_id = bp.id
     LEFT JOIN broker_api_discovery bad ON bad.broker_id = b.id
     ${whereSql}
     ORDER BY b.name ASC
     LIMIT ?`,
    ...params
  );

  return {
    status: 200,
    body: {
      count: rows.length,
      brokers: rows,
    },
  };
}

export async function getExternalPartnershipBySlug(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  brokerSlug: string
): Promise<ServiceResponse> {
  if (!hasScope(token, 'partnerships:read')) {
    return { status: 403, body: { error: 'Token lacks required scope: partnerships:read.' } };
  }
  const slug = brokerSlug.trim().toLowerCase();
  const broker = await db.get<{ id: number; slug: string; name: string; official_website: string }>(
    'SELECT id, slug, name, official_website FROM brokers WHERE slug = ?',
    slug
  );
  if (!broker) {
    return { status: 404, body: { error: `Broker '${slug}' not found.` } };
  }

  const intelligence = await db.get<Record<string, unknown>>(
    `SELECT has_affiliate_programme, programme_name, programme_type, lifecycle_state,
            individual_eligibility_status, corporate_eligibility_status, preferred_applicant_type,
            affiliate_registration_url, partner_portal_url, contact_email, follow_up_date,
            recommended_next_action, last_researched_at
     FROM broker_affiliate_intelligence WHERE broker_id = ?`,
    broker.id
  );

  const partnerships = await db.all<Record<string, unknown>>(
    `SELECT bp.id, bp.relationship_name, bp.applicant_type, bp.lifecycle_state,
            bp.is_existing_relationship, bp.external_affiliate_id, bp.commercial_model,
            bp.negotiated_terms_summary, bp.follow_up_date, bp.notes, bp.updated_at,
            ext.submission_date, ext.application_reference, ext.verification_status,
            ext.partnership_approval_status, ext.broker_response_summary,
            ext.outstanding_actions, ext.contractual_requirements,
            ext.manager_name, ext.manager_email, ext.manager_contact_notes,
            ext.api_integration_notes, ext.last_external_update_at
     FROM broker_partnerships bp
     LEFT JOIN broker_partnership_automation_ext ext ON ext.partnership_id = bp.id
     WHERE bp.broker_id = ?
     ORDER BY bp.is_existing_relationship DESC, bp.updated_at DESC`,
    broker.id
  );

  const apiDiscovery = await db.get<Record<string, unknown>>(
    `SELECT affiliate_tech_provider, api_availability, api_docs_url, auth_method,
            available_api_operations, webhook_postback_availability, reporting_export_capabilities,
            credential_requirements, known_integration_costs, connection_status,
            last_verified_at, supporting_evidence, outstanding_enquiries, trading_api_distinction_note
     FROM broker_api_discovery WHERE broker_id = ?`,
    broker.id
  );

  const trackingLinks = await db.all<Record<string, unknown>>(
    `SELECT id, referral_code, destination_url, link_enabled, compliance_approved, updated_at
     FROM referral_links WHERE broker_id = ? ORDER BY link_enabled DESC, id DESC`,
    broker.id
  );

  return {
    status: 200,
    body: {
      broker_slug: broker.slug,
      broker,
      intelligence: intelligence || null,
      partnerships,
      api_discovery: apiDiscovery || null,
      tracking_links: trackingLinks,
    },
  };
}

async function applySingleBrokerUpdate(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  brokerSlug: string,
  patch: z.infer<typeof externalPartnershipPatchSchema>
): Promise<{ ok: true; result: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  // Hard server-side guardrail: external assistants NEVER publish, activate, suspend, or modify commercial controls
  if (
    patch.owner_activation_authorised !== undefined ||
    patch.publish_public_link === true ||
    patch.draft_tracking_link?.link_enabled === true ||
    patch.draft_tracking_link?.publish === true
  ) {
    return {
      ok: false,
      status: 403,
      error:
        'External assistants are prohibited from publishing, activating, suspending, or modifying public affiliate links or commercial controls. Owner publication happens exclusively in the YMG Admin Console.',
    };
  }

  if (patch.draft_tracking_link) {
    if (!hasScope(token, 'partnerships:draft_links')) {
      return {
        ok: false,
        status: 403,
        error: 'Token lacks required scope: partnerships:draft_links to store draft tracking links.',
      };
    }
    if (!isSafeExternalHttpsUrl(patch.draft_tracking_link.destination_url)) {
      return {
        ok: false,
        status: 400,
        error: 'draft_tracking_link.destination_url must be a valid public https:// URL.',
      };
    }
  }

  const slug = brokerSlug.trim().toLowerCase();
  const broker = await db.get<{ id: number; slug: string; name: string; official_website: string }>(
    'SELECT id, slug, name, official_website FROM brokers WHERE slug = ?',
    slug
  );
  if (!broker) {
    return { ok: false, status: 404, error: `Broker '${slug}' not found.` };
  }

  const intel = await db.get<{ id: number; lifecycle_state: string; programme_name: string }>(
    'SELECT id, lifecycle_state, programme_name FROM broker_affiliate_intelligence WHERE broker_id = ?',
    broker.id
  );

  // Locate existing partnership record for this broker without creating duplicates.
  // Prefer matching applicant_type if supplied, otherwise the primary/latest record.
  let existing = patch.applicant_type
    ? await db.get<{
        id: number;
        applicant_type: string;
        lifecycle_state: string;
        is_existing_relationship: number;
      }>(
        `SELECT id, applicant_type, lifecycle_state, is_existing_relationship
         FROM broker_partnerships
         WHERE broker_id = ? AND applicant_type = ?
         ORDER BY is_existing_relationship DESC, id DESC LIMIT 1`,
        broker.id,
        patch.applicant_type
      )
    : undefined;

  if (!existing) {
    existing = await db.get<{
      id: number;
      applicant_type: string;
      lifecycle_state: string;
      is_existing_relationship: number;
    }>(
      `SELECT id, applicant_type, lifecycle_state, is_existing_relationship
       FROM broker_partnerships
       WHERE broker_id = ?
       ORDER BY is_existing_relationship DESC, updated_at DESC, id DESC LIMIT 1`,
      broker.id
    );
  }

  const activeLinkRow = await db.get<{ c: number }>(
    'SELECT COUNT(*) as c FROM referral_links WHERE broker_id = ? AND link_enabled = 1',
    broker.id
  );
  const hasEnabledReferralLink = Number(activeLinkRow?.c || 0) > 0;
  const hasPreservedActiveLink = /[?&](camp|ref|aff|bta|partner|clickid)=|\/rc\/|\/go\/|\/visit\//i.test(
    broker.official_website || ''
  );
  const isActivePartnership =
    existing?.lifecycle_state === 'partnership_active' ||
    intel?.lifecycle_state === 'partnership_active' ||
    hasEnabledReferralLink ||
    hasPreservedActiveLink;

  // Phase 4B.6 Active Partnership Protection:
  // Permit safe administrative updates (correspondence, contacts, notes, follow-up dates, outstanding actions,
  // contractual requirements, verification status, verified 'approved' approval status, API notes)
  // while strictly blocking link additions/modifications and lifecycle/commercial status mutations.
  if (isActivePartnership) {
    if (patch.draft_tracking_link) {
      return {
        ok: false,
        status: 403,
        error:
          'External assistants cannot add, replace, or modify affiliate links for an active partnership. Existing live affiliate links are protected and may only be managed in the YMG Admin Console.',
      };
    }
    if (patch.application_status !== undefined && patch.application_status !== 'partnership_active') {
      return {
        ok: false,
        status: 403,
        error:
          'External assistants cannot change, downgrade, suspend, or terminate the lifecycle status of an active partnership. Omit application_status or keep it "partnership_active" when recording administrative updates.',
      };
    }
    if (patch.partnership_approval_status !== undefined && patch.partnership_approval_status !== 'approved') {
      return {
        ok: false,
        status: 403,
        error: `External assistants cannot set partnership_approval_status to "${patch.partnership_approval_status}" on an active partnership. Commercial suspension or revocation requires owner action in the YMG Admin Console.`,
      };
    }
  }

  const resolvedApplicantType = existing?.applicant_type || patch.applicant_type || 'individual';
  const derivedLifecycleFromApproval =
    isActivePartnership
      ? undefined
      : patch.partnership_approval_status === 'approved'
        ? 'partnership_approved'
        : patch.partnership_approval_status === 'rejected'
          ? 'application_rejected'
          : patch.partnership_approval_status === 'suspended'
            ? 'partnership_suspended'
            : undefined;

  const targetLifecycle = isActivePartnership
    ? existing?.lifecycle_state === 'partnership_active' || intel?.lifecycle_state === 'partnership_active'
      ? 'partnership_active'
      : existing?.lifecycle_state || intel?.lifecycle_state || 'partnership_active'
    : patch.application_status ||
      derivedLifecycleFromApproval ||
      existing?.lifecycle_state ||
      (patch.submission_date ? 'application_submitted' : 'application_preparation_pending');

  // Guard: never allow external assistant to force commercial_activation_authorised or partnership_active
  // on a brand-new or non-active relationship (owner controls live activation)
  const safeLifecycle = isActivePartnership
    ? targetLifecycle
    : (targetLifecycle === 'commercial_activation_authorised' || targetLifecycle === 'partnership_active') &&
        existing?.lifecycle_state !== 'partnership_active' &&
        existing?.is_existing_relationship !== 1
      ? 'partnership_approved'
      : targetLifecycle;

  let partnershipId: number;
  let createdNewPartnership = false;

  if (!existing) {
    const dupKey = `ext:${broker.slug}:${resolvedApplicantType}`;
    const insertRes = await db.run(
      `INSERT INTO broker_partnerships (
        broker_id, intelligence_id, relationship_name, applicant_type,
        provenance, is_existing_relationship, external_affiliate_id,
        lifecycle_state, commercial_model, negotiated_terms_summary,
        duplicate_guard_key, follow_up_date, notes, updated_at
      ) VALUES (?, ?, ?, ?, 'ymg_application', 0, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      broker.id,
      intel?.id ?? null,
      `${broker.name} (${resolvedApplicantType === 'individual' ? 'Individual' : 'Topquest Limited'})`,
      resolvedApplicantType,
      patch.application_reference || '',
      safeLifecycle,
      patch.commercial_model || 'unconfirmed',
      patch.negotiated_terms_summary || '',
      dupKey,
      patch.follow_up_date ?? null,
      patch.notes || ''
    );
    partnershipId = insertRes.lastInsertRowid;
    createdNewPartnership = true;
  } else {
    partnershipId = existing.id;
    const setParts: string[] = ["updated_at = datetime('now')"];
    const values: unknown[] = [];

    if (patch.applicant_type && existing.is_existing_relationship !== 1 && !isActivePartnership) {
      setParts.push('applicant_type = ?');
      values.push(patch.applicant_type);
    }
    if (!isActivePartnership && (patch.application_status || derivedLifecycleFromApproval)) {
      setParts.push('lifecycle_state = ?');
      values.push(safeLifecycle);
    }
    if (patch.application_reference !== undefined) {
      setParts.push('external_affiliate_id = ?');
      values.push(patch.application_reference);
    }
    if (patch.commercial_model !== undefined) {
      setParts.push('commercial_model = ?');
      values.push(patch.commercial_model);
    }
    if (patch.negotiated_terms_summary !== undefined) {
      setParts.push('negotiated_terms_summary = ?');
      values.push(patch.negotiated_terms_summary);
    }
    if (patch.follow_up_date !== undefined) {
      setParts.push('follow_up_date = ?');
      values.push(patch.follow_up_date);
    }
    if (patch.notes !== undefined) {
      setParts.push('notes = ?');
      values.push(patch.notes);
    }

    values.push(partnershipId);
    await db.run(`UPDATE broker_partnerships SET ${setParts.join(', ')} WHERE id = ?`, ...values);
  }

  // Upsert 1:1 extended automation metadata (submission date, verification, broker responses, manager contacts, API notes)
  const existingExt = await db.get<Record<string, unknown>>(
    'SELECT * FROM broker_partnership_automation_ext WHERE partnership_id = ?',
    partnershipId
  );

  const actorLabel = `assistant:${token.name}`;
  if (!existingExt) {
    await db.run(
      `INSERT INTO broker_partnership_automation_ext (
        partnership_id, submission_date, application_reference, verification_status,
        partnership_approval_status, broker_response_summary, outstanding_actions,
        contractual_requirements, manager_name, manager_email, manager_contact_notes,
        api_integration_notes, last_external_update_at, last_external_actor, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'))`,
      partnershipId,
      patch.submission_date ?? null,
      patch.application_reference ?? '',
      patch.verification_status ?? 'not_started',
      patch.partnership_approval_status ?? (isActivePartnership ? 'approved' : 'pending'),
      patch.broker_response_summary ?? '',
      patch.outstanding_actions ?? '',
      patch.contractual_requirements ?? '',
      patch.manager_name ?? '',
      patch.manager_email ?? '',
      patch.manager_contact_notes ?? '',
      patch.api_integration_notes ?? '',
      actorLabel
    );
  } else {
    const extSets: string[] = [
      "last_external_update_at = datetime('now')",
      'last_external_actor = ?',
      "updated_at = datetime('now')",
    ];
    const extVals: unknown[] = [actorLabel];

    const fieldMap: Array<[keyof typeof patch, string]> = [
      ['submission_date', 'submission_date'],
      ['application_reference', 'application_reference'],
      ['verification_status', 'verification_status'],
      ['partnership_approval_status', 'partnership_approval_status'],
      ['broker_response_summary', 'broker_response_summary'],
      ['outstanding_actions', 'outstanding_actions'],
      ['contractual_requirements', 'contractual_requirements'],
      ['manager_name', 'manager_name'],
      ['manager_email', 'manager_email'],
      ['manager_contact_notes', 'manager_contact_notes'],
      ['api_integration_notes', 'api_integration_notes'],
    ];

    for (const [k, col] of fieldMap) {
      if (patch[k] !== undefined) {
        extSets.push(`${col} = ?`);
        extVals.push(patch[k]);
      }
    }
    extVals.push(partnershipId);
    await db.run(
      `UPDATE broker_partnership_automation_ext SET ${extSets.join(', ')} WHERE partnership_id = ?`,
      ...extVals
    );
  }

  // Synchronise lifecycle/follow-up on broker_affiliate_intelligence without regressing active partnerships
  if (intel) {
    const intelSets: string[] = ["updated_at = datetime('now')"];
    const intelVals: unknown[] = [];
    if (
      !isActivePartnership &&
      (patch.application_status || derivedLifecycleFromApproval) &&
      intel.lifecycle_state !== 'partnership_active'
    ) {
      intelSets.push('lifecycle_state = ?');
      intelVals.push(safeLifecycle);
    }
    if (patch.follow_up_date !== undefined) {
      intelSets.push('follow_up_date = ?');
      intelVals.push(patch.follow_up_date);
    }
    if (patch.outstanding_actions !== undefined) {
      intelSets.push('recommended_next_action = ?');
      intelVals.push(patch.outstanding_actions.trim().slice(0, 500));
    }
    if (intelVals.length > 0) {
      intelVals.push(intel.id);
      await db.run(
        `UPDATE broker_affiliate_intelligence SET ${intelSets.join(', ')} WHERE id = ?`,
        ...intelVals
      );
    }
  }

  // Update Broker API Discovery if API fields were provided
  if (patch.api_availability || patch.api_integration_notes) {
    const disc = await db.get<{ id: number }>(
      'SELECT id FROM broker_api_discovery WHERE broker_id = ?',
      broker.id
    );
    if (!disc) {
      await db.run(
        `INSERT INTO broker_api_discovery (
          broker_id, api_availability, supporting_evidence, outstanding_enquiries, last_verified_at, updated_at
        ) VALUES (?, ?, ?, ?, date('now'), datetime('now'))`,
        broker.id,
        patch.api_availability || 'awaiting_broker_confirmation',
        patch.api_integration_notes || '',
        patch.outstanding_actions || ''
      );
    } else {
      const dSets: string[] = ["last_verified_at = date('now')", "updated_at = datetime('now')"];
      const dVals: unknown[] = [];
      if (patch.api_availability) {
        dSets.push('api_availability = ?');
        dVals.push(patch.api_availability);
      }
      if (patch.api_integration_notes) {
        dSets.push('supporting_evidence = ?');
        dVals.push(patch.api_integration_notes);
      }
      dVals.push(disc.id);
      await db.run(`UPDATE broker_api_discovery SET ${dSets.join(', ')} WHERE id = ?`, ...dVals);
    }
  }

  // Store approved tracking link strictly as DRAFT (link_enabled = 0, compliance_approved = 0)
  // NEVER touches existing enabled links!
  let draftLinkResult: Record<string, unknown> | null = null;
  if (patch.draft_tracking_link) {
    let prog = await db.get<{ id: number }>(
      'SELECT id FROM affiliate_programmes WHERE broker_id = ? ORDER BY id ASC LIMIT 1',
      broker.id
    );
    if (!prog) {
      const progRes = await db.run(
        `INSERT INTO affiliate_programmes (
          broker_id, programme_name, agreement_status, compliance_status, campaign_enabled, notes
        ) VALUES (?, ?, 'pending', 'unreviewed', 0, 'Created as draft container by external assistant')`,
        broker.id,
        `${broker.name} Partner Programme`
      );
      prog = { id: progRes.lastInsertRowid };
    }

    const destUrl = patch.draft_tracking_link.destination_url.trim();
    const existingSameDraft = await db.get<{ id: number; referral_code: string; link_enabled: number }>(
      `SELECT id, referral_code, link_enabled FROM referral_links
       WHERE broker_id = ? AND destination_url = ? LIMIT 1`,
      broker.id,
      destUrl
    );

    if (existingSameDraft) {
      draftLinkResult = {
        id: existingSameDraft.id,
        referral_code: existingSameDraft.referral_code,
        destination_url: destUrl,
        link_enabled: existingSameDraft.link_enabled,
        status: existingSameDraft.link_enabled === 1 ? 'already_active_preserved' : 'already_saved_as_draft',
      };
    } else {
      const entityRow =
        (await db.get<{ id: number; jurisdiction_id: number }>(
          'SELECT id, jurisdiction_id FROM legal_entities WHERE broker_id = ? ORDER BY id ASC LIMIT 1',
          broker.id
        )) ||
        (await db.get<{ id: number; jurisdiction_id: number }>(
          'SELECT id, jurisdiction_id FROM legal_entities ORDER BY id ASC LIMIT 1'
        ));
      const jurRow = entityRow
        ? { id: entityRow.jurisdiction_id }
        : await db.get<{ id: number }>('SELECT id FROM jurisdictions ORDER BY id ASC LIMIT 1');
      const prodRow =
        (await db.get<{ id: number }>("SELECT id FROM financial_products WHERE slug = 'forex' LIMIT 1")) ||
        (await db.get<{ id: number }>('SELECT id FROM financial_products ORDER BY id ASC LIMIT 1'));

      if (!entityRow || !jurRow || !prodRow) {
        return {
          ok: false,
          status: 422,
          error: `Cannot create draft tracking link for ${broker.name}: broker legal entity, jurisdiction, or product reference is missing.`,
        };
      }

      const draftCode = `draft-${broker.slug}-${Date.now().toString(36)}`.slice(0, 60);
      const linkRes = await db.run(
        `INSERT INTO referral_links (
          programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id,
          customer_category, referral_code, campaign_name, destination_url,
          link_enabled, compliance_approved, required_disclosure, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'retail', ?, ?, ?, 0, 0, ?, datetime('now'))`,
        prog.id,
        broker.id,
        entityRow.id,
        jurRow.id,
        prodRow.id,
        draftCode,
        patch.draft_tracking_link.label || `${broker.name} Assistant Draft Link`,
        destUrl,
        patch.draft_tracking_link.notes ||
          'Submitted via External Assistant API as DRAFT ONLY (link_enabled = 0). Requires explicit owner review to publish.'
      );
      draftLinkResult = {
        id: linkRes.lastInsertRowid,
        referral_code: draftCode,
        destination_url: destUrl,
        link_enabled: 0,
        status: 'saved_as_draft',
      };
    }
  }

  // Record lifecycle event & audit trail
  await db.run(
    `INSERT INTO partnership_lifecycle_events (
      broker_id, intelligence_id, partnership_id, from_state, to_state,
      action_type, actor_email, actor_role, owner_confirmed, notes
    ) VALUES (?, ?, ?, ?, ?, 'external_assistant_update', ?, 'external_assistant', 0, ?)`,
    broker.id,
    intel?.id ?? null,
    partnershipId,
    existing?.lifecycle_state || '',
    safeLifecycle,
    actorLabel,
    patch.broker_response_summary || patch.notes || 'Updated via External Assistant API'
  );

  await writeExternalAudit(db, token, 'EXTERNAL_PARTNERSHIP_UPDATE', 'broker_partnership', String(partnershipId), {
    brokerSlug: broker.slug,
    createdNewPartnership,
    applicationStatus: safeLifecycle,
    draftLinkSaved: Boolean(draftLinkResult),
  });

  return {
    ok: true,
    result: {
      broker_slug: broker.slug,
      broker_name: broker.name,
      partnership_id: partnershipId,
      created: createdNewPartnership,
      applicant_type: resolvedApplicantType,
      application_status: safeLifecycle,
      draft_tracking_link: draftLinkResult,
    },
  };
}

export async function updateExternalPartnershipSingle(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  brokerSlug: string,
  rawBody: unknown,
  idempotencyKey?: string | null
): Promise<ServiceResponse> {
  if (!hasScope(token, 'partnerships:write')) {
    return { status: 403, body: { error: 'Token lacks required scope: partnerships:write.' } };
  }

  const rawBodyStr = JSON.stringify(rawBody ?? {});
  const path = `/api/external/v1/partnerships/${brokerSlug.trim().toLowerCase()}`;
  const idemp = await checkIdempotency(db, token.id, idempotencyKey, 'PATCH', path, rawBodyStr);
  if ('conflict' in idemp) return idemp.response;
  if ('hit' in idemp && idemp.hit) return idemp.response;

  const parsed = externalPartnershipPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: 'Invalid partnership update payload.',
        issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
      },
    };
  }

  const outcome = await applySingleBrokerUpdate(db, token, brokerSlug, parsed.data);
  const res: ServiceResponse = outcome.ok
    ? { status: 200, body: { ok: true, ...outcome.result } }
    : { status: outcome.status, body: { ok: false, error: outcome.error } };

  if (res.status < 500) {
    await saveIdempotency(db, token.id, idemp.normalizedKey, 'PATCH', path, idemp.requestHash, res);
  }
  return res;
}

export async function updateExternalPartnershipsBatch(
  db: YmgAsyncDb,
  token: AuthenticatedExternalToken,
  rawBody: unknown,
  idempotencyKey?: string | null
): Promise<ServiceResponse> {
  if (!hasScope(token, 'partnerships:write')) {
    return { status: 403, body: { error: 'Token lacks required scope: partnerships:write.' } };
  }

  const rawBodyStr = JSON.stringify(rawBody ?? {});
  const path = '/api/external/v1/partnerships/batch';
  const idemp = await checkIdempotency(db, token.id, idempotencyKey, 'POST', path, rawBodyStr);
  if ('conflict' in idemp) return idemp.response;
  if ('hit' in idemp && idemp.hit) return idemp.response;

  const parsed = externalBatchUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: 'Invalid batch update payload.',
        issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
      },
    };
  }

  const results: Array<Record<string, unknown>> = [];
  let succeeded = 0;
  let failed = 0;

  for (const item of parsed.data.updates) {
    const { broker_slug, ...patch } = item;
    const outcome = await applySingleBrokerUpdate(db, token, broker_slug, patch);
    if (outcome.ok) {
      succeeded++;
      results.push({ ok: true, ...outcome.result });
    } else {
      failed++;
      results.push({
        ok: false,
        broker_slug,
        status: outcome.status,
        error: outcome.error,
      });
    }
  }

  const res: ServiceResponse = {
    status: 200,
    body: {
      ok: failed === 0,
      processed: parsed.data.updates.length,
      succeeded,
      failed,
      results,
    },
  };

  await saveIdempotency(db, token.id, idemp.normalizedKey, 'POST', path, idemp.requestHash, res);
  return res;
}
