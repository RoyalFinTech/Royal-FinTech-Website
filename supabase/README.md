# Royal FinTech — Supabase production integration

## Live project

- Project: `Royal-FinTech-Website`
- Project ref: `lqpfyanfbyafnfmexmuu`
- Region: EU West (Ireland)
- Primary frontend: `royal_fintech_website.html`
- Browser helper: `supabase/app-requests-client.js`
- Request/contact/statistics API: `app-requests` Edge Function
- Push API: `admin-push` Edge Function
- Push worker: `royal-fintech-push-sw.js` at repository root

Last verified against the connected production project on 5 December 2026:
- `app-requests`: ACTIVE, version 7
- `admin-push`: ACTIVE, version 4
- Render website service: LIVE
- Existing primary admin account `royalfintech1@gmail.com`: confirmed in Supabase Auth with administrator app metadata.
- No request/contact rows were present in `app_requests` at the time of the database check. Empty counts are displayed as zero; the frontend does not seed sample customer records.

## Database and security

The production project has two applied migrations:
- `20261015191943_create_app_request_intake_and_admin_notifications`
- `20261015192043_index_request_audit_relations_and_harden_admin_rpc`

The four public tables are:
- `app_requests` — project requests and website contact messages. Contact messages use `source = contact`; project requests use `source = website`.
- `app_request_events` — audit events for submissions and administrator updates.
- `admin_notifications` — the shared administrator notification inbox and read state.
- `admin_notification_subscriptions` — browser push subscriptions.

All four tables have Row Level Security enabled. No public table policies or direct anon/authenticated table grants were found in the production metadata check. Browser code uses only the Supabase publishable key. Service-role access is confined to Edge Functions. Protected Edge Function actions independently validate the bearer token with Supabase Auth and require trusted `app_metadata.role = admin` or `app_metadata.roles` containing `admin`.

**Migration reproducibility remains a release gate.** The migration history exists in production, but this branch does not contain the original SQL files under `supabase/migrations`. Do not recreate those migrations from assumptions. Export the exact applied SQL from the authoritative source and commit it before using this repository to provision another environment.

Security Advisor currently reports one warning: Supabase Auth leaked-password protection is disabled. Enable it in the Supabase Auth password-security settings.

## Customer and contact submission flows

### Project request form

The final five-step project request handler calls:

`POST /functions/v1/app-requests?action=submit`

The Edge Function validates the contact email and project summary, inserts the request, creates an administrator notification and audit event, then returns a request number. The browser reports central success only after receiving that server-issued request number. A browser-only fallback is not treated as a successful submission.

The stored brief includes contact details, project type/name/summary, platforms, requested features, preferred language/currency, timeline and selected attachment metadata. **File contents are not uploaded**; selected files must still be uploaded through a future Supabase Storage workflow.

### Website contact form

The public contact form calls:

`POST /functions/v1/app-requests?action=contact`

The contact message is stored in `app_requests` with `source = contact`, and an audit event plus administrator notification are created. The administrator Messages panel retrieves only contact-source records from the server. A successful form state is shown only after the server returns a request number.

The contact form currently records contact details and the message text. File attachments are not uploaded. Public project/contact submissions are limited to fewer than three records per email address in a rolling 10-minute window. Both forms also send a hidden honeypot field. IP-level rate limiting and CAPTCHA/Turnstile verification remain additional hardening tasks.

## Administrator dashboard data sources

The authenticated dashboard calls:

- `GET /functions/v1/app-requests?action=stats` — exact database counts, recent submissions and configured/not-configured service flags.
- `GET /functions/v1/app-requests?action=list&source=website` — project requests for Applications and Leads.
- `GET /functions/v1/app-requests?action=list&source=contact` — contact form messages.
- `GET /functions/v1/app-requests?action=notifications` — shared administrator notifications.
- `PATCH /functions/v1/app-requests?action=update` — central request status and administrator notes.
- `POST /functions/v1/app-requests?action=mark_read` — persist notification read state.

Dashboard overview metrics are based on `app_requests`:
- Total Submissions: all project and contact submissions.
- Submissions Today: all records created since UTC midnight.
- Awaiting Review: `new`, `reviewing`, and `needs_information`.
- Active Projects: `approved` and `in_progress`.

The CRM status selector uses the backend status values. CRM status changes and status notes are written through the authenticated Edge Function. Additional CRM notes, tags, stars and custom timelines are still browser-local and are explicitly identified as such.

## Panels intentionally not presented as live data

The following data sources are not connected to production tables/providers, so fabricated figures and fake success actions were removed or disabled:
- Website visitor counts, traffic sources, conversion rates and session duration — no verified analytics provider.
- Revenue, invoices and outstanding balances — no revenue ledger/payment integration.
- Marketing campaigns, banners and ticker content — no shared campaign/CMS tables.
- Email history and delivery metrics — Resend API key and verified sender are not configured.
- Browser push delivery — VAPID public/private keys and a live admin browser subscription are not configured.
- Media uploads — Supabase Storage buckets and access policies are not configured.
- Website CMS and social-link publishing — no shared settings/content backend.
- Separate project milestones and team assignments — no project-management table.
- AI provider — the dashboard assistant is a local rule-based fallback, not a connected model endpoint.

The overview's service health panel reports only what the request API can verify. It does not claim uptime, latency, storage utilization, backups or threat monitoring without corresponding probes.

## Verification and remaining release gates

- GitHub Actions on commit `3de293879916a7f76d164754beaf2086b28f6f84`: JavaScript validation and frontend smoke test passed. Later CRM status/cache changes still require a fresh run.
- Render deployment for commit `3de293879916a7f76d164754beaf2086b28f6f84`: LIVE. Later commits are deploying automatically and must be rechecked before declaring the newest revision live.
- The source-level smoke test is not a real browser end-to-end test. The current Edge Function source files under `supabase/functions/` are synced from production versions 7 and 4.
- A real public project submission followed by admin retrieval, status update, audit verification and contact-form test still needs to be completed in a browser.
- Add exact production migration SQL to the repository after exporting it from the authoritative migration source.
- Configure Resend and VAPID, then verify actual email and push delivery.
- Enable leaked-password protection.
- Add robust public-form rate limiting and CAPTCHA/Turnstile protection.
- Build Supabase-backed CRM notes/tags/timeline, media storage, CMS/campaign settings, visitor analytics, project tracking and revenue ledger before re-enabling those admin editors.

Do not merge the release branch until the customer-to-admin browser workflow is verified and the remaining deferred capabilities are explicitly accepted.
