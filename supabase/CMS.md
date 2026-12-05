# Shared CMS API

The shared CMS uses the production Supabase project `lqpfyanfbyafnfmexmuu` and the `cms` Edge Function.

## Browser files
- `supabase/cms-client.js` — browser-safe client using the Supabase publishable key.
- `supabase/cms-admin.js` — Website Control editor interactions.
- `royal_fintech_website.html` loads both scripts after `app-requests-client.js`.

No service-role key is shipped to the browser. The Edge Function validates the bearer token with Supabase Auth and authorizes only trusted `app_metadata.role = admin` or `app_metadata.roles` containing `admin`.

## Routes
Public read routes:
- `GET /functions/v1/cms?action=public_content&locale=en` — published content only.
- `GET /functions/v1/cms?action=public_content&key=homepage.hero&locale=en` — one content key.
- `GET /functions/v1/cms?action=public_settings` — settings marked `is_public = true` only.

Administrator routes require a valid Supabase access token:
- `GET ?action=list&type=all&status=all&page=0&page_size=50`
- `GET ?action=settings`
- `GET ?action=history&key=homepage.hero&locale=en`
- `POST ?action=save` — creates or updates a draft; body includes `content_key`, `content_type`, `locale`, `title`, optional `slug`, and object `content`.
- `POST ?action=publish` / `unpublish` / `archive` — body `{ "id": "..." }`; state changes create a `cms_publish_history` snapshot.
- `POST ?action=save_setting` — body includes `setting_key`, object `setting_value`, `is_public`, and `description`.

The API is deliberately server-mediated. CMS tables have RLS enabled, with no direct `anon` or `authenticated` policies/grants; do not add broad table policies to make the browser work.

## Release and verification notes
- CMS Edge Function deployed and active as version 2.
- The Website Control editor can save drafts, publish selected records, list saved records, and save the company profile setting.
- Public API reads published records and public settings only.
- The public website's existing hard-coded sections are not yet dynamically hydrated from CMS records. Wire individual public components to `RFCMS.publicContent()` and `RFCMS.publicSettings()` in a separate rendering pass before claiming public-site content changes are live.
- Complete authenticated browser testing for create, edit, publish, unpublish, archive, and settings persistence before merging.
- Do not insert placeholder/demo company or content records during testing.
