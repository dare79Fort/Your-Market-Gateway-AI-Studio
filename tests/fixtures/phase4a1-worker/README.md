# Phase 4A.1 Worker Compatibility Test Fixture

This directory contains the Git-tracked Phase 4A.1 Cloudflare Worker implementation used by `tests/partnerships.test.ts` (Test 14) to verify live backward compatibility of the previously deployed Phase 4A.1 Worker against a D1 database upgraded with additive migration `0004_phase4b_assisted_applications.sql`.

- Contains pure TypeScript source code only (no database backups, credentials, or sensitive owner data).
- Never deployed to Cloudflare (`wrangler.jsonc` deploys `worker/index.ts`).
