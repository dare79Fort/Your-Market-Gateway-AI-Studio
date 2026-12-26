-- Phase 4B.7 — Jurisdiction Eligibility Visibility, Evidence Freshness & Granular Governance
-- Strictly additive & backward-compatible D1 migration (sequence 0007).
-- Preserves all existing verification dates, evidence records, partnerships, and affiliate links.
-- Does NOT modify previously applied migrations (0001-0006) or reseed production data.

-- 1. Additive columns on broker_jurisdiction_eligibility to distinguish confirmed affiliate promotional
--    permission vs confirmed restriction vs unknown/not confirmed, plus confirmed CPA tier & commercial restrictions.
--    Does NOT alter existing eligibility_status or last_verified_at values.
ALTER TABLE broker_jurisdiction_eligibility ADD COLUMN affiliate_promotion_status TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE broker_jurisdiction_eligibility ADD COLUMN cpa_tier_summary TEXT NOT NULL DEFAULT '';
ALTER TABLE broker_jurisdiction_eligibility ADD COLUMN commercial_restrictions_note TEXT NOT NULL DEFAULT '';

-- Backfill affiliate_promotion_status ONLY where commercial_promotion_permitted was already explicitly 1
UPDATE broker_jurisdiction_eligibility
SET affiliate_promotion_status = 'permitted'
WHERE commercial_promotion_permitted = 1
  AND affiliate_promotion_status = 'unknown';

-- 2. Configurable risk-based review interval policies (distinct from authoritative eligibility records)
CREATE TABLE IF NOT EXISTS evidence_review_policies (
  category_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  review_interval_days INTEGER NOT NULL,
  approaching_window_days INTEGER NOT NULL DEFAULT 7,
  priority_rank INTEGER NOT NULL DEFAULT 50,
  description TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO evidence_review_policies (category_key, display_name, review_interval_days, approaching_window_days, priority_rank, description) VALUES
  ('regulatory_licence_status', 'Regulatory licence status', 30, 7, 10, 'Regulator register verification, licence numbers, permissions, and suspension/revocation status.'),
  ('active_affiliate_jurisdiction_eligibility', 'Active affiliate broker jurisdiction eligibility', 30, 7, 15, 'Jurisdiction client eligibility and legal entity mapping for brokers with active or approved affiliate links.'),
  ('restricted_prohibited_jurisdictions', 'Restricted or prohibited jurisdictions', 30, 7, 20, 'Countries where broker onboarding or financial promotion is restricted or prohibited.'),
  ('affiliate_promotional_permissions', 'Affiliate promotional permissions', 30, 7, 25, 'Country-specific affiliate marketing and financial promotion permissions and exclusions.'),
  ('other_broker_jurisdiction_eligibility', 'Other broker jurisdiction eligibility', 90, 14, 40, 'Jurisdiction eligibility for informational or non-active-affiliate brokers.'),
  ('cpa_rates_commercial_terms', 'CPA rates and commercial terms', 90, 14, 50, 'Confirmed CPA country tiers, revshare schedules, and qualifying deposit/trading terms.'),
  ('broker_products_trading_conditions', 'Broker products and trading conditions', 90, 14, 60, 'Instrument availability, leverage caps, spreads, accounts, and trading platform specifications.'),
  ('corporate_info_headquarters', 'Corporate information and headquarters', 180, 21, 75, 'Corporate group structure, headquarters, official websites, and contact details.'),
  ('general_educational_content', 'General educational content', 365, 30, 90, 'Evergreen educational guides, glossary definitions, and general trading reference material.');

-- 3. Resource-efficient official source monitoring state (deduplicated per canonical source URL)
CREATE TABLE IF NOT EXISTS source_monitor_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_url TEXT NOT NULL UNIQUE,
  last_checked_at TEXT,
  next_check_after TEXT,
  last_http_status INTEGER,
  etag TEXT NOT NULL DEFAULT '',
  last_modified TEXT NOT NULL DEFAULT '',
  content_fingerprint TEXT NOT NULL DEFAULT '',
  source_health TEXT NOT NULL DEFAULT 'unchecked'
    CHECK (source_health IN ('unchecked','healthy','potential_change_detected','source_unavailable')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  change_detected_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Scheduled & manual monitoring execution log (enforces daily scheduling cadence on free-tier Cron)
CREATE TABLE IF NOT EXISTS source_monitor_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_type TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (trigger_type IN ('scheduled','manual')),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','completed','skipped','failed')),
  batch_limit INTEGER NOT NULL DEFAULT 12,
  sources_due INTEGER NOT NULL DEFAULT 0,
  sources_checked INTEGER NOT NULL DEFAULT 0,
  sources_deduplicated INTEGER NOT NULL DEFAULT 0,
  potential_changes_detected INTEGER NOT NULL DEFAULT 0,
  sources_unavailable INTEGER NOT NULL DEFAULT 0,
  tasks_created INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  summary_json TEXT NOT NULL DEFAULT '{}'
);

-- 5. Evidence & Event-Driven Priority Review Tasks (extends Evidence Queue with deduplicated tasks)
CREATE TABLE IF NOT EXISTS evidence_review_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT UNIQUE,
  task_origin TEXT NOT NULL DEFAULT 'manual'
    CHECK (task_origin IN ('scheduled_freshness','source_change','event_driven','manual')),
  event_type TEXT NOT NULL DEFAULT 'manual_review'
    CHECK (event_type IN (
      'regulatory_warning','licence_suspension_or_change','broker_correspondence',
      'new_jurisdiction_restriction','affiliate_agreement_change','commercial_terms_change',
      'new_legal_entity','official_source_material_change','evidence_overdue',
      'evidence_approaching','source_unavailable','manual_review'
    )),
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('critical','high','medium','low')),
  workflow_status TEXT NOT NULL DEFAULT 'research_required'
    CHECK (workflow_status IN ('research_required','in_progress','awaiting_owner_approval','completed','dismissed')),
  broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
  jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
  evidence_record_id INTEGER REFERENCES evidence_records(id) ON DELETE SET NULL,
  partnership_evidence_id INTEGER REFERENCES partnership_evidence(id) ON DELETE SET NULL,
  category_key TEXT NOT NULL DEFAULT 'other_broker_jurisdiction_eligibility',
  source_url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  recommended_action TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  created_by TEXT NOT NULL DEFAULT 'system',
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Research Proposals (container for independently reviewable granular proposed changes)
CREATE TABLE IF NOT EXISTS research_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_code TEXT NOT NULL UNIQUE,
  broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
  jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
  review_task_id INTEGER REFERENCES evidence_review_tasks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  source_origin TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_origin IN ('manual','assisted_research','monitoring','event_driven')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','partially_resolved','completed','closed')),
  created_by_email TEXT NOT NULL DEFAULT 'system',
  created_by_role TEXT NOT NULL DEFAULT 'researcher',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Granular Proposed Changes (field/record-level independently reviewable changes)
CREATE TABLE IF NOT EXISTS research_proposal_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  change_uid TEXT NOT NULL UNIQUE,
  proposal_id INTEGER NOT NULL REFERENCES research_proposals(id) ON DELETE CASCADE,
  broker_id INTEGER REFERENCES brokers(id) ON DELETE CASCADE,
  jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
  target_table TEXT NOT NULL,
  target_record_id INTEGER,
  target_field TEXT NOT NULL,
  target_lookup_json TEXT NOT NULL DEFAULT '{}',
  current_value_json TEXT NOT NULL DEFAULT 'null',
  proposed_value_json TEXT NOT NULL DEFAULT 'null',
  supporting_evidence TEXT NOT NULL,
  official_source_url TEXT NOT NULL DEFAULT '',
  observation_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  change_category TEXT NOT NULL DEFAULT 'other_broker_jurisdiction_eligibility',
  risk_classification TEXT NOT NULL DEFAULT 'medium'
    CHECK (risk_classification IN ('low','medium','high','critical')),
  is_commercial_change INTEGER NOT NULL DEFAULT 0,
  public_impact_summary TEXT NOT NULL DEFAULT '',
  commercial_impact_summary TEXT NOT NULL DEFAULT '',
  indirect_commercial_impact_json TEXT NOT NULL DEFAULT '{}',
  dependency_group_key TEXT NOT NULL DEFAULT '',
  dependency_explanation TEXT NOT NULL DEFAULT '',
  depends_on_change_uids_json TEXT NOT NULL DEFAULT '[]',
  payload_hash TEXT NOT NULL,
  approval_state TEXT NOT NULL DEFAULT 'awaiting_owner_approval'
    CHECK (approval_state IN ('research_required','awaiting_owner_approval','approved','rejected','deferred','applied','application_failed')),
  approved_payload_hash TEXT NOT NULL DEFAULT '',
  commercial_auth_explicit INTEGER NOT NULL DEFAULT 0,
  commercial_impact_acknowledged INTEGER NOT NULL DEFAULT 0,
  decision_by_email TEXT NOT NULL DEFAULT '',
  decision_by_role TEXT NOT NULL DEFAULT '',
  decision_at TEXT,
  decision_notes TEXT NOT NULL DEFAULT '',
  apply_idempotency_key TEXT NOT NULL DEFAULT '',
  applied_by_email TEXT NOT NULL DEFAULT '',
  applied_at TEXT,
  implementation_result_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Individual Change-Level Audit History (immutable governance log)
CREATE TABLE IF NOT EXISTS research_change_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  change_id INTEGER REFERENCES research_proposal_changes(id) ON DELETE SET NULL,
  change_uid TEXT NOT NULL,
  proposal_id INTEGER REFERENCES research_proposals(id) ON DELETE SET NULL,
  broker_id INTEGER REFERENCES brokers(id) ON DELETE SET NULL,
  jurisdiction_id INTEGER REFERENCES jurisdictions(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  original_value_json TEXT NOT NULL DEFAULT 'null',
  proposed_value_json TEXT NOT NULL DEFAULT 'null',
  resulting_value_json TEXT NOT NULL DEFAULT 'null',
  supporting_evidence TEXT NOT NULL DEFAULT '',
  official_source_url TEXT NOT NULL DEFAULT '',
  research_timestamp TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  decision_timestamp TEXT,
  application_timestamp TEXT,
  application_outcome TEXT NOT NULL DEFAULT '',
  commercial_impact_authorised INTEGER NOT NULL DEFAULT 0,
  commercial_impact_summary TEXT NOT NULL DEFAULT '',
  dependency_info_json TEXT NOT NULL DEFAULT '{}',
  conflict_info_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sms_health ON source_monitor_state(source_health, next_check_after);
CREATE INDEX IF NOT EXISTS idx_smr_started ON source_monitor_runs(trigger_type, started_at);
CREATE INDEX IF NOT EXISTS idx_ert_status ON evidence_review_tasks(workflow_status, priority, broker_id);
CREATE INDEX IF NOT EXISTS idx_ert_broker_jur ON evidence_review_tasks(broker_id, jurisdiction_id);
CREATE INDEX IF NOT EXISTS idx_rp_broker ON research_proposals(broker_id, status);
CREATE INDEX IF NOT EXISTS idx_rpc_proposal ON research_proposal_changes(proposal_id, approval_state);
CREATE INDEX IF NOT EXISTS idx_rpc_broker ON research_proposal_changes(broker_id, approval_state);
CREATE INDEX IF NOT EXISTS idx_rpc_state ON research_proposal_changes(approval_state, is_commercial_change);
CREATE INDEX IF NOT EXISTS idx_rcal_change ON research_change_audit_log(change_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_rcal_broker ON research_change_audit_log(broker_id, created_at);
