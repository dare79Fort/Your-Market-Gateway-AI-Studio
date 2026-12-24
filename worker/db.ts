// Minimal Cloudflare D1 & Static Assets TypeScript interfaces (zero extra build dependencies)

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta?: Record<string, unknown> }>;
  run(): Promise<{ success: boolean; meta: { changes?: number; last_row_id?: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
}

export interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface WorkerEnv {
  DB?: D1Database;
  ASSETS?: AssetsFetcher;
  APP_URL?: string;
  YMG_ADMIN_BOOTSTRAP_SECRET?: string;
  YMG_ADMIN_PASSCODE?: string;
  YMG_SESSION_SECRET?: string;
  IMPACT_ACCOUNT_SID?: string;
  IMPACT_AUTH_TOKEN?: string;
  CELLXPERT_API_KEY?: string;
  CELLXPERT_API_BASE_URL?: string;
  HFM_AFFILIATE_API_KEY?: string;
  HFM_AFFILIATE_API_BASE_URL?: string;
  DIRECT_BROKER_API_KEY?: string;
  NETWORK_API_KEY?: string;
  SCHEDULED_FEED_API_KEY?: string;
  YMG_WEBHOOK_SECRET?: string;
  YMG_WEBHOOK_SECRET_CELLXPERT?: string;
  YMG_WEBHOOK_SECRET_IMPACT?: string;
  YMG_WEBHOOK_SECRET_XM?: string;
  YMG_WEBHOOK_SECRET_BLACKBULL?: string;
  /** Phase 4B.5 — Persistent pseudonymous ID hashing secret (separate from auth tokens). */
  YMG_POSTBACK_ID_HASH_SECRET?: string;
  /** Phase 4B.5 — Broker-specific Cellxpert postback authentication tokens (+ optional _PREVIOUS rotation tokens). */
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_BLACKBULL_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_TICKMILL_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_VANTAGE_FX?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_VANTAGE_FX_PREVIOUS?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_EIGHTCAP?: string;
  YMG_CELLXPERT_POSTBACK_TOKEN_EIGHTCAP_PREVIOUS?: string;
  /** Strictly for automated/local testing only. Must NEVER be set in production. */
  YMG_ALLOW_MOCK_IMPACT?: string;
  YMG_ALLOW_MOCK_INTEGRATIONS?: string;
  /** Allows adding future broker-specific YMG_CELLXPERT_POSTBACK_TOKEN_<BROKER> Worker Secrets without code changes. */
  [key: string]: unknown;
}

export interface YmgRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface YmgAsyncDb {
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<YmgRunResult>;
  batch(statements: Array<{ sql: string; params?: unknown[] }>): Promise<void>;
}

function normalizeParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export function createD1Adapter(d1: D1Database): YmgAsyncDb {
  return {
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const bound = params.length > 0 ? d1.prepare(sql).bind(...params.map(normalizeParam)) : d1.prepare(sql);
      const row = await bound.first<T>();
      return row ?? undefined;
    },
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const bound = params.length > 0 ? d1.prepare(sql).bind(...params.map(normalizeParam)) : d1.prepare(sql);
      const result = await bound.all<T>();
      return Array.isArray(result?.results) ? result.results : [];
    },
    async run(sql: string, ...params: unknown[]): Promise<YmgRunResult> {
      const bound = params.length > 0 ? d1.prepare(sql).bind(...params.map(normalizeParam)) : d1.prepare(sql);
      const result = await bound.run();
      return {
        changes: Number(result?.meta?.changes ?? 0),
        lastInsertRowid: Number(result?.meta?.last_row_id ?? 0),
      };
    },
    async batch(statements: Array<{ sql: string; params?: unknown[] }>): Promise<void> {
      if (statements.length === 0) return;
      const prepared = statements.map((s) =>
        s.params && s.params.length > 0
          ? d1.prepare(s.sql).bind(...s.params.map(normalizeParam))
          : d1.prepare(s.sql)
      );
      await d1.batch(prepared);
    },
  };
}
