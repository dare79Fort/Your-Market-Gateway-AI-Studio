import type Database from 'better-sqlite3';

export const TICKMILL_UNTRACKED_WEBSITE = 'https://www.tickmill.com';
export const TICKMILL_AFFILIATE_ID = '37570';
export const TICKMILL_TRACKING_URL = 'https://go.tickmill.com/visit/?bta=37570&brand=tickmill';
export const TICKMILL_REFERRAL_CODE = 'tickmill-cpa-37570';
export const TICKMILL_MIGRATION_DATE = '2026-12-28';

export const TICKMILL_PROMOTIONAL_RESTRICTIONS =
  'Excluded markets: ES, FR, PT, JP, AU, US, CA, PK, IN, BD, SG; Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation. Strict ban on PPC brand bidding on "Tickmill" without written consent; no unapproved bonus/incentive wording; UK/EU/ZA financial promotion compliance required.';

export const TICKMILL_REQUIRED_DISCLOSURE =
  'Affiliate disclosure: Your Market Gateway (operated by Topquest Limited) may earn a referral fee if you open an account via an enabled Tickmill partner link. Commercial relationships do not influence our independent research, regulatory assessments, or broker rankings.';

export const TICKMILL_REQUIRED_RISK_WARNING =
  'CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. Consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.';

export interface TickmillCountryExclusionSpec {
  iso2: string;
  restrictionReason: string;
  evidenceReference: string;
}

export const TICKMILL_EXCLUDED_MARKETS: TickmillCountryExclusionSpec[] = [
  {
    iso2: 'ES',
    restrictionReason: 'Spain (ES) is an excluded market under Tickmill affiliate promotional restrictions (CNMV retail CFD marketing restrictions).',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'FR',
    restrictionReason: 'France (FR) is an excluded market under Tickmill affiliate promotional restrictions (AMF retail CFD advertising restrictions).',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'PT',
    restrictionReason: 'Portugal (PT) is an excluded market under Tickmill affiliate promotional restrictions.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'JP',
    restrictionReason: 'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions (JFSA domestic registration required).',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'AU',
    restrictionReason: 'Australia (AU) is an excluded market under Tickmill affiliate promotional restrictions; Tickmill does not serve Australian retail clients.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG broker research',
  },
  {
    iso2: 'US',
    restrictionReason: 'United States (US) is an excluded market under Tickmill affiliate promotional restrictions; US residents are prohibited.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG broker research',
  },
  {
    iso2: 'CA',
    restrictionReason: 'Canada (CA) is an excluded market under Tickmill affiliate promotional restrictions; Canadian retail residents are restricted.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG broker research',
  },
  {
    iso2: 'PK',
    restrictionReason: 'Pakistan (PK) is an excluded market under Tickmill affiliate promotional restrictions.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'IN',
    restrictionReason: 'India (IN) is an excluded market under Tickmill affiliate promotional restrictions and a YMG restricted jurisdiction (RBI/FEMA retail overseas FX rules).',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'BD',
    restrictionReason: 'Bangladesh (BD) is an excluded market under Tickmill affiliate promotional restrictions.',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'SG',
    restrictionReason: 'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions (MAS CMS licence required for local solicitation).',
    evidenceReference: 'Tickmill CPA Affiliate Programme exclusions & YMG jurisdiction governance',
  },
  {
    iso2: 'BR',
    restrictionReason: 'Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation or affiliate promotion targeting Brazilian residents without CVM registration.',
    evidenceReference: 'CVM Brazil public enforcement Stop Order & Phase 4B.8 jurisdiction evidence',
  },
];

export interface TickmillRestrictedEligibilitySpec {
  iso2: string;
  consumerProtectionSummary: string;
  explanation: string;
  commercialRestrictionsNote: string;
}

export const TICKMILL_RESTRICTED_DB_JURISDICTIONS: TickmillRestrictedEligibilitySpec[] = [
  {
    iso2: 'AU',
    consumerProtectionSummary: 'No ASIC AFSL authorisation; Australian retail clients are not served by Tickmill.',
    explanation: 'Tickmill does not serve Australian retail clients and excludes Australia (AU) from affiliate promotion.',
    commercialRestrictionsNote: 'Australia (AU) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
  {
    iso2: 'US',
    consumerProtectionSummary: 'Not CFTC/NFA registered for US retail FX; United States residents are restricted.',
    explanation: 'Tickmill excludes US residents and prohibits affiliate promotion targeting the United States.',
    commercialRestrictionsNote: 'United States (US) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
  {
    iso2: 'CA',
    consumerProtectionSummary: 'Not a CIRO Dealer Member; Canadian retail residents are restricted.',
    explanation: 'Tickmill does not serve Canadian retail clients and excludes Canada (CA) from affiliate promotion.',
    commercialRestrictionsNote: 'Canada (CA) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
  {
    iso2: 'JP',
    consumerProtectionSummary: 'No JFSA domestic retail FX registration; Japan is excluded from Tickmill affiliate promotion.',
    explanation: 'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions (JFSA domestic registration required).',
    commercialRestrictionsNote: 'Japan (JP) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
  {
    iso2: 'IN',
    consumerProtectionSummary: 'Overseas retail margin FX is restricted under RBI/FEMA; India is excluded from Tickmill affiliate promotion.',
    explanation: 'India (IN) is both a YMG restricted jurisdiction and an excluded market under Tickmill affiliate promotional restrictions.',
    commercialRestrictionsNote: 'India (IN) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
  {
    iso2: 'SG',
    consumerProtectionSummary: 'No MAS Capital Markets Services retail FX licence; Singapore is excluded from Tickmill affiliate promotion.',
    explanation: 'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions (MAS CMS licence required).',
    commercialRestrictionsNote: 'Singapore (SG) is an excluded market under Tickmill affiliate promotional restrictions.',
  },
];

/**
 * Idempotent, strictly non-destructive migration of Tickmill's confirmed CPA affiliate URL
 * (bta=37570) from legacy brokers.official_website into the managed affiliate_programmes +
 * referral_links system, separating https://www.tickmill.com as the untracked official website,
 * preserving Affiliate ID 37570 and the existing partnership record, retaining owner activation
 * control (link_enabled = 0 by default), and enforcing documented country promotional exclusions.
 */
export function seedTickmillManagedReferralMigration(db: Database.Database): void {
  const broker = db
    .prepare("SELECT id, official_website FROM brokers WHERE slug = 'tickmill'")
    .get() as { id: number; official_website: string } | undefined;
  if (!broker) return;

  const tx = db.transaction(() => {
    // 1. Separate untracked official website on brokers & corporate_groups (never touches other brokers)
    if (
      broker.official_website.includes('go.tickmill.com') ||
      broker.official_website.includes('bta=37570')
    ) {
      db.prepare(
        "UPDATE brokers SET official_website = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(TICKMILL_UNTRACKED_WEBSITE, broker.id);
    }
    db.prepare(
      `UPDATE corporate_groups
       SET website = ?
       WHERE slug = 'tickmill-group'
         AND (website LIKE '%go.tickmill.com%' OR website LIKE '%bta=37570%')`
    ).run(TICKMILL_UNTRACKED_WEBSITE);

    // 2. Resolve anchor entity, jurisdiction, and product for Tickmill
    const primaryEntity =
      (db
        .prepare("SELECT id, jurisdiction_id FROM legal_entities WHERE slug = 'tickmill-uk' LIMIT 1")
        .get() as { id: number; jurisdiction_id: number } | undefined) ||
      (db
        .prepare('SELECT id, jurisdiction_id FROM legal_entities WHERE broker_id = ? ORDER BY id ASC LIMIT 1')
        .get(broker.id) as { id: number; jurisdiction_id: number } | undefined);

    const forexProduct =
      (db
        .prepare("SELECT id FROM financial_products WHERE slug = 'forex' LIMIT 1")
        .get() as { id: number } | undefined) ||
      (db
        .prepare('SELECT id FROM financial_products ORDER BY id ASC LIMIT 1')
        .get() as { id: number } | undefined);

    if (!primaryEntity || !forexProduct) return;

    // 3. Create or preserve Tickmill's managed affiliate_programmes row (never creates duplicates)
    let programme = db
      .prepare('SELECT id, affiliate_id, agreement_status FROM affiliate_programmes WHERE broker_id = ? ORDER BY id ASC LIMIT 1')
      .get(broker.id) as { id: number; affiliate_id: string; agreement_status: string } | undefined;

    if (!programme) {
      const info = db
        .prepare(
          `INSERT INTO affiliate_programmes (
            broker_id, legal_entity_id, programme_name, affiliate_id,
            agreement_status, compliance_status, promotional_restrictions,
            required_disclosure, required_risk_warning, campaign_enabled, review_date, notes
          ) VALUES (?, ?, ?, ?, 'active', 'pending', ?, ?, ?, 0, '2027-06-28', ?)`
        )
        .run(
          broker.id,
          primaryEntity.id,
          'Tickmill Affiliate Programme (CPA — ID 37570)',
          TICKMILL_AFFILIATE_ID,
          TICKMILL_PROMOTIONAL_RESTRICTIONS,
          TICKMILL_REQUIRED_DISCLOSURE,
          TICKMILL_REQUIRED_RISK_WARNING,
          'Existing approved YMG CPA affiliate partnership (Affiliate ID: 37570). Migrated from legacy official_website field into managed referral controls; owner activation control retained (link_enabled = 0 by default).'
        );
      programme = {
        id: Number(info.lastInsertRowid),
        affiliate_id: TICKMILL_AFFILIATE_ID,
        agreement_status: 'active',
      };
    } else if (!programme.affiliate_id) {
      db.prepare(
        "UPDATE affiliate_programmes SET affiliate_id = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(TICKMILL_AFFILIATE_ID, programme.id);
    }

    // 4. Create Tickmill's managed referral_links row ONLY if none exists yet (preserves owner edits & activation state)
    const existingLink = db
      .prepare('SELECT id FROM referral_links WHERE broker_id = ? ORDER BY id ASC LIMIT 1')
      .get(broker.id) as { id: number } | undefined;

    if (!existingLink) {
      db.prepare(
        `INSERT INTO referral_links (
          programme_id, broker_id, legal_entity_id, jurisdiction_id, product_id,
          customer_category, referral_code, campaign_name, destination_url,
          link_enabled, compliance_approved, required_disclosure, required_risk_warning
        ) VALUES (?, ?, ?, ?, ?, 'retail', ?, ?, ?, 0, 0, ?, ?)`
      ).run(
        programme.id,
        broker.id,
        primaryEntity.id,
        primaryEntity.jurisdiction_id,
        forexProduct.id,
        TICKMILL_REFERRAL_CODE,
        'Tickmill Managed CPA Partner Link (ID 37570)',
        TICKMILL_TRACKING_URL,
        TICKMILL_REQUIRED_DISCLOSURE,
        TICKMILL_REQUIRED_RISK_WARNING
      );
    }

    // 5. Link existing Tickmill broker_partnerships row to the managed affiliate_programmes row
    //    WITHOUT creating a duplicate partnership or overwriting existing owner approvals/notes.
    db.prepare(
      `UPDATE broker_partnerships
       SET existing_affiliate_programme_id = COALESCE(existing_affiliate_programme_id, ?),
           external_affiliate_id = CASE WHEN TRIM(COALESCE(external_affiliate_id, '')) = '' THEN ? ELSE external_affiliate_id END,
           commercial_model = CASE WHEN commercial_model = 'unconfirmed' THEN 'cpa' ELSE commercial_model END,
           referral_link_verified = 1,
           updated_at = datetime('now')
       WHERE broker_id = ?`
    ).run(programme.id, TICKMILL_AFFILIATE_ID, broker.id);

    // 6. Seed structured programme-level excluded countries (covers both DB & non-DB ISO2 markets)
    const hasExclTable = Boolean(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'affiliate_programme_country_exclusions'")
        .get()
    );
    if (hasExclTable) {
      const insertExcl = db.prepare(
        `INSERT OR IGNORE INTO affiliate_programme_country_exclusions (
          programme_id, broker_id, country_iso2, restriction_reason, evidence_reference
        ) VALUES (?, ?, ?, ?, ?)`
      );
      for (const excl of TICKMILL_EXCLUDED_MARKETS) {
        insertExcl.run(
          programme.id,
          broker.id,
          excl.iso2.toUpperCase(),
          excl.restrictionReason,
          excl.evidenceReference
        );
      }
    }

    // 7. Apply documented promotional restrictions on broker_jurisdiction_eligibility
    const bjeCols = db
      .prepare('PRAGMA table_info(broker_jurisdiction_eligibility)')
      .all() as Array<{ name: string }>;
    const hasAffPromoCol = bjeCols.some((c) => c.name === 'affiliate_promotion_status');

    // 7a. Brazil (BR): preserve eligibility_status = 'informational_only' and last_verified_at,
    //     explicitly mark affiliate_promotion_status = 'restricted' due to CVM Stop Order.
    if (hasAffPromoCol) {
      db.prepare(
        `UPDATE broker_jurisdiction_eligibility
         SET commercial_promotion_permitted = 0,
             affiliate_promotion_status = 'restricted',
             commercial_restrictions_note = CASE
               WHEN TRIM(COALESCE(commercial_restrictions_note, '')) = ''
               THEN 'Brazil (BR) CVM Declaratory Act / Stop Order prohibits active solicitation or affiliate promotion targeting Brazilian residents without CVM registration.'
               ELSE commercial_restrictions_note
             END
         WHERE broker_id = ?
           AND jurisdiction_id = (SELECT id FROM jurisdictions WHERE UPPER(iso2) = 'BR')
           AND customer_category = 'retail'`
      ).run(broker.id);
    }

    // 7b. Insert explicit restricted rows for the 6 DB jurisdictions in Tickmill's excluded list
    //     (AU, US, CA, JP, IN, SG) — INSERT OR IGNORE preserves any pre-existing owner rows.
    for (const spec of TICKMILL_RESTRICTED_DB_JURISDICTIONS) {
      const jur = db
        .prepare('SELECT id FROM jurisdictions WHERE UPPER(iso2) = UPPER(?)')
        .get(spec.iso2) as { id: number } | undefined;
      if (!jur) continue;

      if (hasAffPromoCol) {
        db.prepare(
          `INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
            broker_id, legal_entity_id, jurisdiction_id, customer_category,
            eligibility_status, products_available_json, leverage_cap,
            consumer_protection_summary, explanation, commercial_promotion_permitted,
            affiliate_promotion_status, commercial_restrictions_note, last_verified_at
          ) VALUES (?, NULL, ?, 'retail', 'restricted', '[]', 'N/A', ?, ?, 0, 'restricted', ?, ?)`
        ).run(
          broker.id,
          jur.id,
          spec.consumerProtectionSummary,
          spec.explanation,
          spec.commercialRestrictionsNote,
          TICKMILL_MIGRATION_DATE
        );

        // If a row already existed for one of these excluded markets, enforce promotional restriction
        db.prepare(
          `UPDATE broker_jurisdiction_eligibility
           SET commercial_promotion_permitted = 0,
               affiliate_promotion_status = 'restricted',
               commercial_restrictions_note = CASE
                 WHEN TRIM(COALESCE(commercial_restrictions_note, '')) = '' THEN ?
                 ELSE commercial_restrictions_note
               END
           WHERE broker_id = ? AND jurisdiction_id = ? AND customer_category = 'retail'`
        ).run(spec.commercialRestrictionsNote, broker.id, jur.id);
      } else {
        db.prepare(
          `INSERT OR IGNORE INTO broker_jurisdiction_eligibility (
            broker_id, legal_entity_id, jurisdiction_id, customer_category,
            eligibility_status, products_available_json, leverage_cap,
            consumer_protection_summary, explanation, commercial_promotion_permitted,
            last_verified_at
          ) VALUES (?, NULL, ?, 'retail', 'restricted', '[]', 'N/A', ?, ?, 0, ?)`
        ).run(
          broker.id,
          jur.id,
          spec.consumerProtectionSummary,
          spec.explanation,
          TICKMILL_MIGRATION_DATE
        );
      }
    }
  });

  tx();
}
