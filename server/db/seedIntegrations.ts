// Phase 4B.3 — SQLite Seeding for Universal Provider Connections & Priority Broker Affiliate API Discovery
// Strictly idempotent (INSERT OR IGNORE): never overwrites owner-maintained settings or research.

import type Database from 'better-sqlite3';
import { SEED_BROKER_API_DISCOVERY, SEED_PROVIDER_CONNECTIONS } from '../../shared/integrations/seedData.ts';

export function seedIntegrationsIfEmpty(db: Database.Database): void {
  const selectBrokerId = db.prepare('SELECT id FROM brokers WHERE slug = ?');

  const insertProvider = db.prepare(`
    INSERT OR IGNORE INTO affiliate_provider_connections (
      provider_key, display_name, adapter_type, broker_id, enabled, connection_status,
      schedule_enabled, schedule_interval_minutes, base_url, config_json,
      secret_env_vars_json, capabilities_json, outstanding_requirements
    ) VALUES (
      @provider_key, @display_name, @adapter_type, @broker_id, @enabled, @connection_status,
      @schedule_enabled, @schedule_interval_minutes, @base_url, @config_json,
      @secret_env_vars_json, @capabilities_json, @outstanding_requirements
    )
  `);

  for (const conn of SEED_PROVIDER_CONNECTIONS) {
    const brokerRow = conn.brokerSlug
      ? (selectBrokerId.get(conn.brokerSlug) as { id: number } | undefined)
      : undefined;
    insertProvider.run({
      provider_key: conn.providerKey,
      display_name: conn.displayName,
      adapter_type: conn.adapterType,
      broker_id: brokerRow ? brokerRow.id : null,
      enabled: conn.enabled,
      connection_status: conn.connectionStatus,
      schedule_enabled: conn.scheduleEnabled,
      schedule_interval_minutes: conn.scheduleIntervalMinutes,
      base_url: conn.baseUrl,
      config_json: conn.configJson,
      secret_env_vars_json: conn.secretEnvVarsJson,
      capabilities_json: conn.capabilitiesJson,
      outstanding_requirements: conn.outstandingRequirements,
    });
  }

  const insertDiscovery = db.prepare(`
    INSERT OR IGNORE INTO broker_api_discovery (
      broker_id, affiliate_tech_provider, api_availability, api_docs_url, auth_method,
      available_api_operations, webhook_postback_availability, reporting_export_capabilities,
      credential_requirements, known_integration_costs, connection_status, last_verified_at,
      supporting_evidence, outstanding_enquiries, trading_api_distinction_note
    ) VALUES (
      @broker_id, @affiliate_tech_provider, @api_availability, @api_docs_url, @auth_method,
      @available_api_operations, @webhook_postback_availability, @reporting_export_capabilities,
      @credential_requirements, @known_integration_costs, @connection_status, date('now'),
      @supporting_evidence, @outstanding_enquiries, @trading_api_distinction_note
    )
  `);

  for (const item of SEED_BROKER_API_DISCOVERY) {
    const brokerRow = selectBrokerId.get(item.brokerSlug) as { id: number } | undefined;
    if (!brokerRow) continue;
    insertDiscovery.run({
      broker_id: brokerRow.id,
      affiliate_tech_provider: item.affiliateTechProvider,
      api_availability: item.apiAvailability,
      api_docs_url: item.apiDocsUrl,
      auth_method: item.authMethod,
      available_api_operations: item.availableApiOperations,
      webhook_postback_availability: item.webhookPostbackAvailability,
      reporting_export_capabilities: item.reportingExportCapabilities,
      credential_requirements: item.credentialRequirements,
      known_integration_costs: item.knownIntegrationCosts,
      connection_status: item.connectionStatus,
      supporting_evidence: item.supportingEvidence,
      outstanding_enquiries: item.outstandingEnquiries,
      trading_api_distinction_note: item.tradingApiDistinctionNote,
    });
  }
}
