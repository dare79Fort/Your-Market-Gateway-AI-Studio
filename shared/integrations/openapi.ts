// Phase 4B.3 — Machine-Readable OpenAPI 3.1.0 Specification for External Assistant API
// Designed for ChatGPT Custom GPT Actions and authorised automation assistants.

import { CORPORATE_INFO } from '../corporate.ts';

export function buildExternalAssistantOpenApiSpec(baseUrl: string): Record<string, unknown> {
  const cleanBase = (baseUrl || CORPORATE_INFO.websiteUrl).replace(/\/+$/, '');

  return {
    openapi: '3.1.0',
    info: {
      title: 'Your Market Gateway — External Assistant Partnership Management API',
      version: '1.0.0',
      description: [
        `Authorised external assistant API for ${CORPORATE_INFO.platformName} (${CORPORATE_INFO.legalOperator}, UK Company No. ${CORPORATE_INFO.companyRegistrationNumber}).`,
        'Enables authorised assistants (such as ChatGPT Actions) to retrieve broker partnership records, update application progress, record verification/approval details, log correspondence, follow-ups, outstanding actions and manager contacts, record affiliate API discovery notes, and store approved tracking links strictly as DRAFTS for non-active partnerships.',
        'Security guardrails: Scoped Bearer API token authentication (SHA-256 hashed server-side), mandatory Idempotency-Key deduplication support, strict input validation, full audit logging, hard server-side enforcement preventing auto-publication of public affiliate links, and active-partnership protection (administrative updates on active partnerships preserve active lifecycle status and never activate, suspend, terminate, replace, or modify affiliate links or commercial controls).',
      ].join('\n\n'),
      contact: {
        name: CORPORATE_INFO.platformName,
        url: CORPORATE_INFO.websiteUrl,
      },
    },
    servers: [
      {
        url: cleanBase,
        description: 'Your Market Gateway API Host',
      },
    ],
    security: [{ BearerApiKey: [] }],
    components: {
      securitySchemes: {
        BearerApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'YMG Scoped API Key',
          description:
            'Generate a scoped API key inside the YMG Admin Console -> Affiliate Integrations -> External Assistant API. Required scopes: partnerships:read, partnerships:write, and optionally partnerships:draft_links.',
        },
      },
      parameters: {
        BrokerSlugParam: {
          name: 'brokerSlug',
          in: 'path',
          required: true,
          description: 'Stable lowercase broker identifier (e.g., pepperstone, ic-markets, hfm, ig, xm, tickmill).',
          schema: { type: 'string', pattern: '^[a-z0-9-]+$', minLength: 2, maxLength: 80 },
        },
        IdempotencyKeyHeader: {
          name: 'Idempotency-Key',
          in: 'header',
          required: false,
          description:
            'Optional unique request key (8-128 chars) to guarantee duplicate-safe retries. Identical keys return the cached response without re-applying mutations.',
          schema: { type: 'string', minLength: 8, maxLength: 128 },
        },
      },
      schemas: {
        PartnershipUpdateRequest: {
          type: 'object',
          description: 'Partial update payload for a single broker partnership record.',
          properties: {
            applicant_type: {
              type: 'string',
              enum: ['individual', 'corporate'],
              description: 'Individual-first default where permitted; corporate (Topquest Limited) where required.',
            },
            application_status: {
              type: 'string',
              enum: [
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
              ],
              description: 'Current partnership lifecycle/application status.',
            },
            submission_date: {
              type: 'string',
              pattern: '^\\d{4}-\\d{2}-\\d{2}$',
              description: 'Application submission date in YYYY-MM-DD format.',
            },
            application_reference: {
              type: 'string',
              maxLength: 160,
              description: 'Broker-assigned application reference or external affiliate/partner ID.',
            },
            verification_status: {
              type: 'string',
              enum: ['not_started', 'pending', 'id_verified', 'address_verified', 'fully_verified', 'rejected'],
              description: 'Identity and address verification status.',
            },
            partnership_approval_status: {
              type: 'string',
              enum: ['pending', 'under_review', 'approved', 'rejected', 'suspended'],
              description: 'Broker approval state (automatically aligns lifecycle when appropriate).',
            },
            broker_response_summary: {
              type: 'string',
              maxLength: 3000,
              description: 'Summary of broker email/portal responses and correspondence.',
            },
            follow_up_date: {
              type: ['string', 'null'],
              pattern: '^\\d{4}-\\d{2}-\\d{2}$',
              description: 'Next follow-up date (YYYY-MM-DD) or null to clear.',
            },
            outstanding_actions: {
              type: 'string',
              maxLength: 2000,
              description: 'Outstanding tasks or broker requests.',
            },
            contractual_requirements: {
              type: 'string',
              maxLength: 2000,
              description: 'Recorded broker contractual or documentation requirements.',
            },
            manager_name: { type: 'string', maxLength: 160 },
            manager_email: { type: 'string', format: 'email', maxLength: 180 },
            manager_contact_notes: { type: 'string', maxLength: 1000 },
            api_availability: {
              type: 'string',
              enum: [
                'confirmed',
                'potentially_available',
                'awaiting_broker_confirmation',
                'not_publicly_documented',
                'confirmed_unavailable',
              ],
            },
            api_integration_notes: {
              type: 'string',
              maxLength: 2000,
              description: 'Notes on affiliate API availability, webhook/postback support, or integration requirements.',
            },
            commercial_model: {
              type: 'string',
              enum: ['cpa', 'revenue_share', 'ib_rebates', 'hybrid', 'sub_affiliate', 'fixed_fee', 'other', 'unconfirmed'],
            },
            negotiated_terms_summary: { type: 'string', maxLength: 2000 },
            draft_tracking_link: {
              type: 'object',
              description:
                'Requires scope partnerships:draft_links. Strictly stored as DRAFT (link_enabled = 0); NEVER auto-published. Rejected (403) on active partnerships so live affiliate links cannot be replaced or modified externally.',
              required: ['destination_url'],
              properties: {
                destination_url: {
                  type: 'string',
                  format: 'uri',
                  description: 'Must be a valid https:// URL supplied by the broker or affiliate network.',
                },
                label: { type: 'string', maxLength: 120 },
                notes: { type: 'string', maxLength: 500 },
              },
            },
            notes: { type: 'string', maxLength: 3000 },
          },
          example: {
            applicant_type: 'individual',
            application_status: 'awaiting_broker_approval',
            submission_date: '2026-04-12',
            application_reference: 'PEP-IMP-2026-00412',
            verification_status: 'fully_verified',
            broker_response_summary:
              'Pepperstone confirmed domain verification on Impact.com and requested standard compliance review (up to 5 business days).',
            follow_up_date: '2026-04-19',
            outstanding_actions: 'Confirm CPA schedule once Impact.com contract activates and request API credentials.',
            manager_name: 'Alex Morgan',
            manager_email: 'partners@pepperstone.com',
            api_availability: 'confirmed',
            api_integration_notes: 'Impact.com Media Partner REST API v16 confirmed once contract activates.',
          },
        },
        BatchPartnershipUpdateRequest: {
          type: 'object',
          required: ['updates'],
          properties: {
            updates: {
              type: 'array',
              minItems: 1,
              maxItems: 50,
              items: {
                allOf: [
                  {
                    type: 'object',
                    required: ['broker_slug'],
                    properties: {
                      broker_slug: {
                        type: 'string',
                        pattern: '^[a-z0-9-]+$',
                        description: 'Stable broker slug identifier.',
                      },
                    },
                  },
                  { $ref: '#/components/schemas/PartnershipUpdateRequest' },
                ],
              },
            },
          },
          example: {
            updates: [
              {
                broker_slug: 'pepperstone',
                applicant_type: 'individual',
                application_status: 'partnership_approved',
                partnership_approval_status: 'approved',
                verification_status: 'fully_verified',
                broker_response_summary: 'Impact.com contract approved; default tracking link issued.',
                draft_tracking_link: {
                  destination_url: 'https://pepperstone.sjv.io/c/example-draft',
                  label: 'Pepperstone Impact Draft Link',
                },
              },
              {
                broker_slug: 'xm',
                applicant_type: 'individual',
                application_status: 'application_submitted',
                submission_date: '2026-04-12',
                follow_up_date: '2026-04-17',
                outstanding_actions: 'Follow up with ib@xm.com regarding S2S postback configuration.',
              },
            ],
          },
        },
      },
    },
    paths: {
      '/api/external/v1/openapi.json': {
        get: {
          operationId: 'getOpenApiSpec',
          summary: 'Retrieve machine-readable OpenAPI 3.1.0 specification',
          security: [],
          responses: {
            '200': {
              description: 'OpenAPI 3.1.0 JSON specification',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/api/external/v1/partnerships': {
        get: {
          operationId: 'listBrokerPartnerships',
          summary: 'Retrieve broker partnership records and API discovery summaries',
          description: 'Requires scope: partnerships:read.',
          parameters: [
            {
              name: 'brokerSlug',
              in: 'query',
              schema: { type: 'string' },
              description: 'Optional exact broker slug filter.',
            },
            {
              name: 'status',
              in: 'query',
              schema: { type: 'string' },
              description: 'Optional lifecycle status filter.',
            },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 200, default: 100 },
            },
          ],
          responses: {
            '200': {
              description: 'List of broker partnership records with stable broker_slug identifiers',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      count: { type: 'integer' },
                      brokers: { type: 'array', items: { type: 'object' } },
                    },
                  },
                },
              },
            },
            '401': { description: 'Missing, invalid, expired, or revoked API token' },
            '403': { description: 'Insufficient API token scope' },
          },
        },
      },
      '/api/external/v1/partnerships/{brokerSlug}': {
        get: {
          operationId: 'getBrokerPartnership',
          summary: 'Retrieve a single broker partnership record by stable brokerSlug',
          description: 'Requires scope: partnerships:read.',
          parameters: [{ $ref: '#/components/parameters/BrokerSlugParam' }],
          responses: {
            '200': {
              description: 'Detailed broker partnership, API discovery, and draft/active link summary',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '404': { description: 'Broker not found' },
          },
        },
        patch: {
          operationId: 'updateBrokerPartnership',
          summary: 'Update a single broker partnership record (and optionally save a draft tracking link)',
          description:
            'Requires scope: partnerships:write (plus partnerships:draft_links if draft_tracking_link is provided). Never publishes public affiliate links automatically.',
          parameters: [
            { $ref: '#/components/parameters/BrokerSlugParam' },
            { $ref: '#/components/parameters/IdempotencyKeyHeader' },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PartnershipUpdateRequest' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Partnership record updated and audited',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': { description: 'Validation error' },
            '401': { description: 'Unauthorised' },
            '403': { description: 'Insufficient scope or prohibited public activation attempt' },
            '404': { description: 'Broker not found' },
          },
        },
      },
      '/api/external/v1/partnerships/batch': {
        post: {
          operationId: 'batchUpdateBrokerPartnerships',
          summary: 'Batch update up to 50 broker partnership records in one request',
          description:
            'Requires scope: partnerships:write (plus partnerships:draft_links if any item supplies draft_tracking_link). Processes items with per-broker error isolation and duplicate protection.',
          parameters: [{ $ref: '#/components/parameters/IdempotencyKeyHeader' }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BatchPartnershipUpdateRequest' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Batch processing summary with per-broker results',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': { description: 'Invalid batch request payload' },
            '401': { description: 'Unauthorised' },
            '403': { description: 'Insufficient scope' },
          },
        },
      },
    },
  };
}
