import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const htmlPath = resolve(process.cwd(), 'royal_fintech_website.html');
const html = readFileSync(htmlPath, 'utf8');
const apiClient = readFileSync(resolve(process.cwd(), 'supabase/app-requests-client.js'), 'utf8');
const pushWorker = readFileSync(resolve(process.cwd(), 'royal-fintech-push-sw.js'), 'utf8');
const cmsPublic = readFileSync(resolve(process.cwd(), 'supabase/cms-public.js'), 'utf8');
const cmsAdmin = readFileSync(resolve(process.cwd(), 'supabase/cms-admin.js'), 'utf8');
const requestBackend = readFileSync(resolve(process.cwd(), 'supabase/functions/app-requests/index.ts'), 'utf8');
const pushBackend = readFileSync(resolve(process.cwd(), 'supabase/functions/admin-push/index.ts'), 'utf8');
const mediaMigration = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261207093500_expand_public_media_and_video_support.sql'), 'utf8');
const passed = [];
function check(name, fn) {
  fn();
  passed.push(name);
}
function count(re, source = html) {
  return [...source.matchAll(re)].length;
}

check('primary HTML is present and non-empty', () => {
  assert.ok(html.length > 100_000, 'Primary HTML unexpectedly small');
  assert.match(html, /<!DOCTYPE html>/i);
  assert.match(html, /<\/html>\s*$/i);
});

check('admin dashboard uses live Supabase data and a compact mobile header', () => {
  assert.match(html, /id="rftAdminTopbar"/);
  assert.match(html, /id="rftAdminMenuToggle"/);
  assert.match(html, /class="adm-sidebar-footer"/);
  assert.match(html, /@media\(max-width:768px\)[\s\S]{0,800}#rftAdminTopbar \.rft-admin-desktop-action[^}]*display:none/);
  assert.match(html, /id="rftLiveStatsGrid"/);
  assert.match(html, /function updateOverviewWidgets\(stats\)/);
  assert.match(html, /window\.RFT_DASHBOARD_STATS/);
  assert.match(html, /RFAppRequests\.stats\(token\)/);
  assert.match(html, /RFAppRequests\.submitContact/);
  assert.match(html, /RFAppRequests\.submit\(/);
  const adminStart = html.indexOf('id="adminDash"');
  assert.ok(adminStart >= 0, 'Admin dashboard root missing');
  const admin = html.slice(adminStart);
  assert.doesNotMatch(admin, /data-count="12450"|data-count="89"|\$48K|\$8\.2K|12,450|99\.9% uptime|Lamin J\.|Fatou D\./,
    'Known fabricated dashboard figures or sample customer rows remain');
});

check('all inline JavaScript compiles', () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match, index) => ({ source: match[1], index: index + 1 }))
    .filter((item) => item.source.trim());
  assert.ok(scripts.length >= 8, `Expected inline scripts, found ${scripts.length}`);
  for (const script of scripts) {
    assert.doesNotThrow(
      () => new Function(script.source),
      `Inline script #${script.index} failed syntax compilation`
    );
  }
});

check('Supabase browser helper registers the root-hosted push worker at the GitHub Pages project scope', () => {
  assert.match(apiClient, /serviceWorkerPath:\s*\(window\.location\.hostname === "royalfintech\.github\.io" \? "\/Royal-FinTech-Website\/" : "\/"\) \+ "royal-fintech-push-sw\.js"/);
  assert.match(apiClient, /serviceWorkerScope:\s*window\.location\.hostname === "royalfintech\.github\.io" \? "\/Royal-FinTech-Website\/" : "\/"/);
  assert.match(apiClient, /serviceWorkerPath:[\s\S]*?royal-fintech-push-sw\.js/);
  assert.match(apiClient, /serviceWorkerScope:[\s\S]*?\//);
  assert.match(apiClient, /navigator\.serviceWorker\.register\(CONFIG\.serviceWorkerPath,\s*\{\s*scope:\s*CONFIG\.serviceWorkerScope\s*\}\)/);
  assert.match(pushWorker, /self\.addEventListener\("push"/);
  assert.match(pushWorker, /self\.addEventListener\("notificationclick"/);
  assert.doesNotMatch(apiClient, /SERVICE_ROLE_KEY|service_role/i, 'Service-role credentials must never appear in browser code');
});

check('browser request actions match the live server-side request handlers', () => {
  const actions = [...apiClient.matchAll(/endpoint\(CONFIG\.requestFunction, ["']action=([a-z_]+)["']/g)].map((match) => match[1]);
  assert.ok(actions.length >= 20, `Expected the full request API surface, found ${actions.length}`);
  for (const action of actions) {
    assert.ok(requestBackend.includes(`action === "${action}"`), `Browser action has no server handler: ${action}`);
  }
  assert.match(requestBackend, /app_metadata/);
  assert.match(requestBackend, /roles\.includes\("admin"\)/);
  assert.match(requestBackend, /from\("admin_notifications"\)\.insert/);
  assert.match(requestBackend, /from\("app_request_events"\)\.insert/);
  assert.match(pushBackend, /VAPID_PUBLIC_KEY/);
  assert.match(pushBackend, /VAPID_PRIVATE_KEY/);
  assert.doesNotMatch(apiClient, /SERVICE_ROLE_KEY|service_role/i);
});

check('media library can prepare a protected public Showcase draft with a clear page destination', () => {
  assert.match(html, /Public page destination/);
  assert.match(html, /Homepage Showcase \+ Showcase menu/);
  assert.match(html, /Make public & add to page/);
  assert.match(html, /This file is private\. Make it publicly accessible/);
  assert.match(html, /return assets;/);
  assert.match(cmsAdmin, /window\.rftCmsAttachMedia=async function/);
  assert.match(cmsAdmin, /RFCMS\.save\(\{content_key:key,content_type:"section"/);
  assert.match(cmsAdmin, /var key="showcase\."\+base/);
  assert.match(cmsPublic, /\^showcase\\\./);
  assert.match(cmsPublic, /navShowcaseLink/);
});

check('public CMS hydration is wired without replacing the existing website when CMS is empty', () => {
  assert.match(html, /<script src="supabase\/cms-public\.js"><\/script>/);
  assert.match(html, /window\._RFT_CMS_PRODUCTS \|\| window\._RFT_DEFAULT_PRODUCTS/);
  assert.match(cmsPublic, /RFCMS\.publicContent/);
  assert.match(cmsPublic, /RFCMS\.publicSettings/);
  assert.match(cmsPublic, /content_type==="service"/);
  assert.match(cmsPublic, /content_type==="product"/);
  assert.match(cmsPublic, /company\.profile/);
  assert.match(cmsPublic, /Hello Royal FinTech Team[\s\S]*request an app or website/, "Company profile hydration must preserve the prefilled WhatsApp request message");
  assert.match(cmsPublic, /if\(!items\.length\)\{bar\.classList\.remove\("active"\);inner\.replaceChildren\(\);return;\}/, "Unpublished announcements must disappear on the next public refresh");
  assert.match(cmsPublic, /site\.seo|homepage\.seo/);
  assert.match(cmsPublic, /keeping existing website content/);
  assert.match(cmsPublic, /setInterval\(hydrate,60000\)/, "Public announcements should refresh while visitors stay on the page");
  assert.match(html, /__rftAdminNotificationPoll[\s\S]{0,700}30000/, "Admin inbox should refresh while the dashboard is open");
  assert.match(cmsAdmin, /Unpublish/);
  assert.match(cmsAdmin, /Archive/);
  assert.match(cmsAdmin, /Publication history/);
});

check('Marketing Center uses shared CMS campaign drafts and scheduled public announcements', () => {
  assert.match(html, /id="rftCampaignKey"/);
  assert.match(html, /id="rftCampaignStart"/);
  assert.match(html, /id="rftCampaignEnd"/);
  assert.match(html, /rftMarketingCampaignSave\(\)/);
  assert.match(cmsAdmin, /content_type:"announcement"/);
  assert.match(cmsAdmin, /RFCMS\.publish/);
  assert.match(cmsAdmin, /RFCMS\.unpublish/);
  assert.match(cmsPublic, /c\.start_at/);
  assert.match(cmsPublic, /c\.end_at/);
  assert.match(cmsPublic, /bar\.classList\.add\("active"\)/);
});

check('official logo source and primary branding references exist', () => {
  assert.match(html, /ROYAL_LOGO_SRC\s*=\s*["']data:image\/png;base64,iVBORw0KGgo/);
  assert.ok(count(/data-brand-logo="true"/g) >= 10, 'Expected official-logo placeholders across the site');
  assert.match(html, /foot-wordmark-main[\s\S]{0,100}FINTECH/i);
  assert.match(html, /foot-wordmark-sub[^>]*>COMPANY<\/span>/i);
});

check('top navigation and accessible responsive menu exist', () => {
  const nav = html.match(/<nav id="mainNav">([\s\S]*?)<\/nav>/i);
  assert.ok(nav, 'Main navigation element missing');
  assert.ok(count(/<a\b[^>]*onclick="event\.preventDefault\(\);gotoSection/g, nav[1]) >= 7,
    'Top navigation has too few working destination links');
  assert.match(html, /id="menuBtn"[^>]*aria-controls="drawer"/);
  assert.match(html, /id="drawer"/);
  assert.match(html, /@media\s*\(max-width:\s*1279px\)[\s\S]{0,260}#mainNav \.hamburger\{display:flex!important\}/);
  assert.match(html, /@media\s*\(min-width:\s*1280px\)[\s\S]{0,900}#mainNav \.nav-links\{display:flex!important/);
});

check('all route-view targets exist in the primary HTML', () => {
  const routeBlock = html.match(/var RFT_ROUTE_VIEWS\s*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(routeBlock, 'Route mapping missing');
  const entries = [...routeBlock[1].matchAll(/^\s*([a-zA-Z_$][\w$]*):\s*\[([^\]]*)\],?\s*$/gm)];
  assert.ok(entries.length >= 8, 'Route mapping appears incomplete');
  for (const entry of entries) {
    const targets = [...entry[2].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const target of targets) {
      if (target === 'rf-live-strip') {
        assert.match(html, /class="rf-live-strip"/, `Missing route target: ${target}`);
      } else if (target === 'stats-banner') {
        assert.match(html, /class="stats-banner"/, `Missing route target: ${target}`);
      } else {
        assert.ok(html.includes('id="' + target + '"') || html.includes("id='" + target + "'"),
          `Missing route target: ${target}`);
      }
    }
  }
  assert.match(html, /window\.addEventListener\('popstate'/);
  assert.match(html, /window\.history\.pushState/);
});

check('currency and language dropdowns have theme-aware option contrast', () => {
  assert.match(html, /id="langSelect"/);
  assert.match(html, /id="langSelectMob"/);
  assert.match(html, /id="currSelect"/);
  assert.match(html, /id="currSelectMob"/);
  assert.match(html, /body:not\(\.light\) #mainSite select option[^}]*background:#0b1730!important;color:#f8fafc!important/);
  assert.match(html, /body\.light #mainSite select option[^}]*background:#fff!important;color:#0f172a!important/);
});

check('footer has one visible TikTok icon and no duplicate Contact-page TikTok card', () => {
  const footerStart = html.indexOf('<footer>');
  const footerEnd = html.indexOf('</footer>', footerStart);
  assert.ok(footerStart >= 0 && footerEnd > footerStart, 'Footer missing');
  const footer = html.slice(footerStart, footerEnd);
  const contactStart = html.indexOf('<section id="contact">');
  const contactEnd = html.indexOf('</section>', contactStart);
  assert.ok(contactStart >= 0 && contactEnd > contactStart, 'Contact section missing');
  const contact = html.slice(contactStart, contactEnd);
  assert.equal(count(/data-rft-tiktok="true"/g, footer), 1, 'Footer must contain exactly one TikTok button');
  assert.match(footer, /href="https:\/\/www\.tiktok\.com\/@royal_fintech"[^>]*data-rft-tiktok="true"/);
  assert.match(html, /footer \.socials \.foot-tiktok-link\{display:inline-flex!important\}/);
  assert.equal(count(/data-social="tiktok"/g, contact), 0, 'Duplicate TikTok card remains in Contact section');
  assert.match(html, /footer a\[data-rft-tiktok="true"\]/);
});

check('footer wordmark, contact links and readable contrast are explicitly styled', () => {
  assert.match(html, /footer \.foot-wordmark-main strong\{color:#fbbf24!important;-webkit-text-fill-color:#fbbf24!important/);
  assert.match(html, /footer \.foot-wordmark-main\{[^}]*color:#f8fafc!important;-webkit-text-fill-color:#f8fafc!important/);
  assert.match(html, /href="tel:\+220874071510"/);
  assert.match(html, /href="https:\/\/wa\.me\/220874071510(?:\?text=[^"]*)?"/);
  assert.match(html, /href="mailto:royalfintechcompany@gmail\.com"/);
});

check('admin login remains branded and split-screen responsive', () => {
  assert.match(html, /id="adminLogin"/);
  assert.match(html, /class="rft-admin-login-shell"/);
  assert.match(html, /class="rft-admin-login-photo" src="data:image\/webp;base64,UklGR/);
  assert.match(html, /class="rft-admin-brand-lockup"/);
  assert.match(html, /#adminLogin \.rft-admin-login-shell\{display:grid!important;grid-template-columns:minmax\(0,1\.05fr\) minmax\(0,\.95fr\)!important/);
  assert.match(html, /@media\(max-width:760px\)[\s\S]{0,500}#adminLogin \.rft-admin-login-shell\{grid-template-columns:minmax\(0,1fr\)!important/);
});

check('admin timeout returns to public Home without navigating to Admin Login', () => {
  const guardStart = html.indexOf('window.rftLockAdminSession = function()');
  const watcherStart = html.indexOf('// Admin timeout is scoped to an authenticated admin dashboard only.');
  const watcherEnd = html.indexOf('// ---- ADMIN CLOCK ----', watcherStart);
  assert.ok(guardStart >= 0 && watcherStart > guardStart && watcherEnd > watcherStart, 'Admin timeout guard not found');
  const guard = html.slice(guardStart, watcherStart);
  const watcher = html.slice(watcherStart, watcherEnd);
  assert.match(guard, /showPage\('mainSite'\)/);
  assert.doesNotMatch(guard, /showPage\('adminLogin'\)/);
  assert.doesNotMatch(watcher, /showPage\('adminLogin'\)/);
  assert.doesNotMatch(guard + watcher, /session ended\. You are back|session ended\. The public website/i,
    'Old visible timeout banner text remains');
});

check('photo placements and mobile layout safeguards exist', () => {
  assert.ok(count(/https:\/\/images\.unsplash\.com\//g) >= 12, 'Expected workplace/product photography across site');
  assert.match(html, /id="rfHomeGallery"/);
  assert.match(html, /class="rf-services-photo-band"/);
  assert.match(html, /class="rf-contact-banner"/);
  assert.match(html, /overflow-x:clip/);
  assert.match(html, /@media\(max-width:640px\)/);
});

check('Website Content Studio offers simple fields and keeps advanced JSON optional', () => {
  assert.match(html, /rftCmsVisualHeading/);
  assert.match(html, /rftCmsVisualDescription/);
  assert.match(html, /rftCmsVisualImageUrl/);
  assert.match(html, /rftCmsVisualVideoUrl/);
  assert.match(html, /Advanced content settings/);
  assert.match(cmsAdmin, /window\.rftCmsAttachMedia/);
  assert.match(cmsAdmin, /window\.rftCmsPreview/);
});

check('public showcase only appears when approved published showcase content exists', () => {
  assert.match(html, /id="rftPublicShowcaseGrid"/);
  assert.match(html, /id="navShowcaseLink" style="display:none"/);
  assert.match(cmsPublic, /function applyShowcase\(items\)/);
  assert.match(cmsPublic, /item\.content_type==="section"&&\/\^showcase\\\.\//);
  assert.match(cmsPublic, /video\.controls=true/);
  assert.match(cmsPublic, /image\.loading="lazy"/);
});

check('media library supports private/public images and short presentation videos', () => {
  assert.match(html, /id="rftMediaUploadVisibility"/);
  assert.match(html, /video\/mp4,video\/webm,video\/ogg/);
  assert.match(html, /Add to selected page/);
  assert.match(requestBackend, /royal-public-media/);
  assert.match(requestBackend, /video\/mp4/);
  assert.match(requestBackend, /104857600/);
  assert.match(requestBackend, /destinationBucket: destination/);
  assert.match(requestBackend, /asset\.bucket_id/);
  assert.match(apiClient, /tus-js-client@4\.3\.1/);
  assert.match(apiClient, /chunkSize: 6 \* 1024 \* 1024/);
  assert.match(mediaMigration, /royal-public-media/);
  assert.match(mediaMigration, /video\/webm/);
  assert.match(mediaMigration, /file_size <= 104857600/);
});

console.log(`Royal FinTech front-end smoke test passed: ${passed.length} checks.\n- ${passed.join('\n- ')}`);
