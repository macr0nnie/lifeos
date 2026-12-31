# Hosted One-click Connections Implementation Plan
**Goal:** Replace member developer setup with hosted administrator-managed shared provider readiness and existing per-user sign-in.
**Architecture:** Configuration-gated managed policy, existing encrypted connections tables, member-only session OAuth boundaries, shared catalog readiness projection.
**Tech Stack:** NestJS, Next.js, TypeScript, PostgreSQL/Drizzle, Vitest, Playwright.
**Spec:** docs/superpowers/specs/2026-12-31-managed-connections-design.md

## Global constraints
No migration, no live deployments, no new paid API or real authorization. Default disabled, preserving self-hosted behavior. Never expose key or token data.

## Review focus
- Nonowner writes and provider fallback must be tested at API level; do not infer UI authorization from hidden fields.
- Legacy previous health/LAN connections must not make network calls while managed-disabled; tests insert isolated synthetic rows.
- Member OAuth callback/state across users must remain denied and each token stored separately.
- Owner catalog success/failure/absence must be truthful without copying credentials into member rows.
- Verify the actual Connections UI for hosted member and normal self-hosted owner.

## Tasks
- [x] Write API tests for managed mode feature flags and owner-only setup, disabled sync, truthful catalog readiness and user-scoped Google sign-in; run to verify failing.
- [x] Add configuration flags (default off) and compose passthrough. Add shared provider policy functions and service gating; list metadata only, not raw owner connection data. Run API tests green including existing connections tests.
- [x] Update settings cards to show administrator-managed Google readiness and catalog availability, disabled providers, and separate administrator credential setup from personal sign-in. Health widget displays disabled status; leave manual/local Android data unaffected.
- [ ] Add browser regression using existing entry point and mocked provider navigation, verify at phone/desktop viewports without any real authorization. Run lint/typecheck/test/e2e in isolated ports/database; report unrelated failures.
- [ ] Commit exact branch changes, push separately and open PR against milestone-0-foundations. No release changes.
