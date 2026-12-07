# Shared CMS API

The shared CMS uses the production Supabase project `lqpfyanfbyafnfmexmuu` and the `cms` Edge Function.

## Browser files
- `supabase/cms-client.js` — browser-safe client using the Supabase publishable key.
- `supabase/cms-admin.js` — Website Control editor, publish lifecycle and history controls.
- `supabase/cms-public.js` — public homepage hydration from published records and public company settings.
- The Website Control panel now includes a phone-first visual content editor; advanced JSON remains optional.
- The public Showcase section is populated by published `section` records whose content key starts with `showcase.`. Use `image_url`, `image_alt`, `video_url`, `description`, `button_text` and `button_url` fields.
- Media Manager supports private assets and explicitly public website assets in separate Storage buckets. Public media can be attached to a showcase draft with **Use in content**.
- `royal_fintech_website.html` loads the CMS client, public hydrator and admin editor after `app-requests-client.js`.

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
- Public homepage hydration now reads published records and public settings on page load. Supported mappings are `homepage.hero` (type `section`), individual `service` records, individual `product` records, `announcement` records, `site.seo` / `homepage.seo` records, and the public `company.profile` setting.
- Marketing Center now creates and manages campaign drafts using `announcement` records with `placement: ticker`, `message`, `start_at` and `end_at`. Public ticker rendering checks the active date window and only displays published campaigns.
- Empty CMS results deliberately leave the existing branded website content and existing product catalogue untouched. CMS content is applied with DOM text APIs rather than injecting administrator JSON as HTML.
- The Website Control list now exposes Publish, Unpublish, Archive and publication History actions according to record state. Marketing Center has its own campaign library and lifecycle controls.
- CMS scripts are included in the JavaScript validation workflow and the frontend smoke test checks the public hydration wiring and admin lifecycle controls.
- Media library supports JPEG, PNG, WebP, GIF, SVG, private PDF, and MP4/WebM/Ogg presentation videos up to 100 MB. Files larger than 6 MB use resumable TUS uploads. Private items remain in `royal-media`; public website items are copied to `royal-public-media` only when an administrator chooses public visibility.
- Still required: authenticated browser E2E for create/edit/publish/unpublish/archive/settings; actual public browser verification with a real published record; real media upload verification; Render browser smoke tests; and leaked-password protection configuration before production release.
- Do not insert placeholder/demo company or content records during testing.
