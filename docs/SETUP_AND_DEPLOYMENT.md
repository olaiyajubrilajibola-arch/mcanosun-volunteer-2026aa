# MCAN Osun Volunteer Portal — Setup & Deployment Guide

## Architecture
This portal runs as a unified full-stack web application:
- **Frontend**: React 19, Vite, Tailwind CSS v4 (mobile-first, green/white/gold theme, low-bandwidth friendly with local autosave queues).
- **Backend**: Express + TypeScript (`server.ts`) with strict Zod validation, rate limiting, honeypot spam protection, and server-side timer enforcement.
- **Database**: PostgreSQL (provisioned via Cloud SQL in this environment) managed with Drizzle ORM (`src/db/schema.ts`).
- **Admin Auth**: Firebase Authentication (Google Sign-In) with cryptographic server-side ID token verification and role-based access control (`super_admin`, `department_reviewer`, `zone_coordinator`).

## Database Schema Overview
Tables in `public` (see `src/db/schema.ts`):
- `app_settings`: Singleton row controlling closing date, registration open/close flag, welcome copy, and assessment duration (default 20 min).
- `posts`: All 11 active volunteer roles across ICT, Da'wah, Camp Coordination, and Welfare, including gender restrictions, open/close toggle, optional application limits, and per-role acceptance templates.
- `admin_users`: Authorized admin Google emails, role, department scope, and zone scope.
- `question_bank`: Categorized banks (`deen`, `ethics`, `role`, `written`, `experience`) with `is_approved` gating so no unapproved question goes live.
- `applicants`: Unique `whatsapp` (`+234...`), unique `nysc_code` (`OS/26[ABC]/XXXX`), and sequence-backed permanent `volunteer_number` (`MCAN-OS-26-{DEPT}-{0001}`).
- `assessments`: Shuffled question IDs, persisted option ordering, candidate answers, server `started_at`/`expires_at`, tab-switch logs, automatic objective scores (`/70`), rubric written scores (`/30`), and reset audit trail.
- `audit_logs`: Immutable log of every admin action (status changes, grades, resets, question approvals, exports, settings changes).
- **Sequence**: `volunteer_number_seq` guarantees permanent, non-reused volunteer numbers under concurrent registrations.

## First-Time Setup
1. Provision PostgreSQL and Firebase Auth (already configured in this workspace).
2. Push schema changes:
   - Use the Cloud SQL schema sync workflow (`drizzle-kit push --config=src/db/drizzle.config.ts --force`).
3. Initial seeding runs lazily on the first API call (`ensureSequenceAndSeeds()` in `src/db/seed.ts`):
   - Creates `volunteer_number_seq` if missing.
   - Seeds all 20 posts, default portal settings, initial Super Admin account, and **all draft question banks** (`is_approved = false`).
4. Optional environment variables (see `.env.example`):
   - `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
   - `INITIAL_SUPER_ADMIN_EMAIL`: optional override for initial Super Admin bootstrap email.

## Production Build & Run
- Build: `npm run build`
- Start: `npm start` (`tsx server.ts`)

## Key Security & Reliability Protections
- Correct answers (`correct_index`) are **never** sent to the browser during the assessment.
- Assessment timer is controlled solely by the server (`expires_at`); late submissions auto-finalize cleanly with a 15-second network grace buffer.
- Simultaneous double-submissions are prevented atomically via `FOR UPDATE` row locking and conditional `WHERE submitted_at IS NULL`.
- Duplicate WhatsApp numbers and NYSC state codes are rejected at both application and PostgreSQL unique index levels.
- Applicant lookup uses HMAC-SHA256 signed bearer tokens issued only after matching both Volunteer Number and normalized `+234` WhatsApp number.
- Tab switching is recorded transparently for reviewer inspection without disqualifying candidates.
- Full database backups can be downloaded anytime as JSON from **Admin → Settings & Team**.
