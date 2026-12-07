import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const RESEND_FROM_EMAIL = Deno.env.get("RESEND_FROM_EMAIL") ?? "";
const ADMIN_NOTIFICATION_EMAIL = Deno.env.get("ADMIN_NOTIFICATION_EMAIL") ?? "royalfintechcompany@gmail.com";
const SITE_ORIGIN = Deno.env.get("SITE_ORIGIN") ?? "https://royalfintech.github.io";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, GET, PATCH, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json; charset=utf-8",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
function cleanText(value: unknown, max = 1000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function cleanStringArray(value: unknown, maxItems = 60, maxLen = 180): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxItems).map(v => cleanText(v, maxLen)).filter(Boolean);
}
function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
async function publicEmailRateLimit(db: ReturnType<typeof createClient>, email: string) {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count, error } = await db.from("app_requests")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("created_at", since);
  if (error) {
    console.error("Public submission rate-limit query failed", error.message);
    return { allowed: false, unavailable: true };
  }
  return { allowed: (count ?? 0) < 3, unavailable: false };
}
function client() {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) throw new Error("Server configuration is incomplete.");
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function requireAdmin(req: Request, sb: ReturnType<typeof createClient>) {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return null;
  const app = data.user.app_metadata ?? {};
  const roles = Array.isArray(app.roles) ? app.roles : [];
  if (app.role !== "admin" && !roles.includes("admin")) return null;
  return data.user;
}
async function sendEmail(subject: string, html: string) {
  if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) return { sent: false, reason: "email_provider_not_configured" };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [ADMIN_NOTIFICATION_EMAIL],
      subject,
      html,
    }),
  });
  if (!response.ok) {
    console.error("Admin email notification failed", response.status, (await response.text()).slice(0, 300));
    return { sent: false, reason: "email_provider_error" };
  }
  return { sent: true };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!["POST", "GET", "PATCH"].includes(req.method)) return reply({ error: "Method not allowed" }, 405);
  const origin = req.headers.get("Origin");
  const allowedOrigins = new Set([SITE_ORIGIN, "https://royalfintech.github.io", "https://royalfintechwebsite.onrender.com"]);
  if (origin && !allowedOrigins.has(origin)) return reply({ error: "Origin not allowed" }, 403);
  if (Number(req.headers.get("content-length") ?? "0") > 100_000) return reply({ error: "Request is too large" }, 413);

  let sb;
  try { sb = client(); } catch { return reply({ error: "Request service is not configured yet." }, 503); }

  const url = new URL(req.url);
  const action = url.searchParams.get("action") ?? "submit";

  try {
    if (req.method === "POST" && action === "track_pageview") {
      const payload = await req.json();
      const sessionId = cleanText(payload.session_id, 40);
      const pagePath = cleanText(payload.page_path, 500);
      if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !pagePath.startsWith("/") || pagePath.startsWith("//")) {
        return reply({ error: "A valid anonymous session and page path are required." }, 422);
      }
      const device = ["mobile","tablet","desktop"].includes(payload.device_type) ? payload.device_type : "unknown";
      const host = cleanText(payload.referrer_host, 255).toLowerCase().replace(/[^a-z0-9.:-]/g, "");
      const source = cleanText(payload.traffic_source, 100).toLowerCase().replace(/[^a-z0-9 _.-]/g, "").slice(0,100) || (host ? host : "direct");
      const medium = cleanText(payload.traffic_medium, 100).toLowerCase().replace(/[^a-z0-9 _.-]/g, "").slice(0,100) || null;
      const campaign = cleanText(payload.traffic_campaign, 160).replace(/[<>]/g, "").slice(0,160) || null;
      const since = new Date(Date.now() - 15 * 1000).toISOString();
      const { count: duplicateCount, error: duplicateError } = await sb.from("site_pageviews")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId).eq("page_path", pagePath).gte("created_at", since);
      if (duplicateError) return reply({ error: "Analytics collection is temporarily unavailable." }, 503);
      if ((duplicateCount ?? 0) > 0) return reply({ ok: true, duplicate: true }, 200);
      const windowStart = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count: recentCount, error: rateError } = await sb.from("site_pageviews")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId).gte("created_at", windowStart);
      if (rateError) return reply({ error: "Analytics collection is temporarily unavailable." }, 503);
      if ((recentCount ?? 0) >= 100) return reply({ error: "Pageview rate limit reached." }, 429);
      const { error } = await sb.from("site_pageviews").insert({
        session_id: sessionId, page_path: pagePath, referrer_host: host || null,
        traffic_source: source, traffic_medium: medium, traffic_campaign: campaign, device_type: device
      });
      if (error) { console.error("Pageview insert failed", error.message); return reply({ error: "Could not record this pageview." }, 503); }
      return reply({ ok: true }, 201);
    }
    if (req.method === "POST" && action === "contact") {
      const payload = await req.json();
      if (cleanText(payload.website, 200)) return reply({ ok: true, message: "Message received." }, 201);
      const full_name = cleanText(payload.full_name ?? payload.name, 160);
      const email = cleanText(payload.email, 254).toLowerCase();
      const message = cleanText(payload.message, 12000);
      if (full_name.length < 2 || !validEmail(email) || message.length < 10) return reply({ error: "Please provide your name, a valid email address and a message of at least 10 characters." }, 422);
      const contactLimit = await publicEmailRateLimit(sb, email);
      if (contactLimit.unavailable) return reply({ error: "The message service is temporarily unavailable. Please try again shortly." }, 503);
      if (!contactLimit.allowed) return reply({ error: "Too many submissions from this email address. Please wait 10 minutes before trying again.", retry_after_seconds: 600 }, 429);
      const row = { full_name, email, phone_country_code: cleanText(payload.phone_country_code, 12) || null, phone_number: cleanText(payload.phone_number ?? payload.phone, 40) || null, country: cleanText(payload.country, 100) || null, company_name: cleanText(payload.company_name, 180) || null, project_type: "website_contact", project_name: "Website contact message", project_summary: message, source: "contact", contact_method: "website_contact_form" };
      const { data, error } = await sb.from("app_requests").insert(row).select("id,request_number,created_at,status").single();
      if (error) { console.error("Contact submission insert failed", error.message); return reply({ error: "We could not save your message. Please try again or contact Royal FinTech directly." }, 500); }
      const title = "New website message #" + data.request_number;
      const body = full_name + " sent a message through the website contact form.";
      await sb.from("admin_notifications").insert({ request_id: data.id, kind: "new_contact_message", title, body, metadata: { request_number: data.request_number, source: "contact" } });
      await sb.from("app_request_events").insert({ request_id: data.id, event_type: "contact_message_submitted", new_value: { request_number: data.request_number, source: "contact" }, message: "Website contact form submission received." });
      try { await fetch(SUPABASE_URL + "/functions/v1/admin-push?action=dispatch", { method: "POST", headers: { "Authorization": "Bearer " + SERVICE_ROLE_KEY, "apikey": SERVICE_ROLE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ title, body }) }); } catch (pushError) { console.warn("Contact push dispatch not completed", pushError instanceof Error ? pushError.message : "unknown"); }
      let emailResult: { sent: boolean; reason?: string } = { sent: false, reason: "email_provider_not_configured" };
      try { emailResult = await sendEmail(title, "<h2>New website contact message</h2><p><b>Request:</b> #" + data.request_number + "</p><p><b>Name:</b> " + escapeHtml(full_name) + "</p><p><b>Email:</b> " + escapeHtml(email) + "</p><p><b>Phone:</b> " + escapeHtml([row.phone_country_code,row.phone_number].filter(Boolean).join(" ")) + "</p><p><b>Message:</b><br>" + escapeHtml(message).replaceAll("\\n","<br>") + "</p><p>Open the authenticated Royal FinTech admin portal to review.</p>"); } catch (emailError) { console.error("Contact email notification failed", emailError instanceof Error ? emailError.message : "unknown"); emailResult = { sent: false, reason: "email_provider_error" }; }
      return reply({ ok: true, request: data, notification_email: emailResult.sent ? "sent" : (emailResult.reason ?? "not_configured"), message: "Your message has been saved for the Royal FinTech team." }, 201);
    }
    if (req.method === "POST" && action === "submit") {
      const payload = await req.json();
      // Honeypot field: bots should receive a generic success without creating a row.
      if (cleanText(payload.website, 200)) return reply({ ok: true, message: "Request received." }, 201);
      const full_name = cleanText(payload.full_name ?? payload.fullName, 160);
      const email = cleanText(payload.email, 254).toLowerCase();
      const project_summary = cleanText(payload.project_summary ?? payload.projectSummary ?? payload.description, 12000);
      if (full_name.length < 2 || !validEmail(email) || project_summary.length < 10) {
        return reply({ error: "Please provide your name, a valid email address, and a project description of at least 10 characters." }, 422);
      }
      const requestLimit = await publicEmailRateLimit(sb, email);
      if (requestLimit.unavailable) return reply({ error: "The request service is temporarily unavailable. Please try again shortly." }, 503);
      if (!requestLimit.allowed) return reply({ error: "Too many submissions from this email address. Please wait 10 minutes before trying again.", retry_after_seconds: 600 }, 429);
      const budgetMin = payload.budget_min ?? payload.budgetMin;
      const budgetMax = payload.budget_max ?? payload.budgetMax;
      const numOrNull = (v: unknown) => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.min(Number(v), 1000000000));
      const row = {
        full_name, email,
        phone_country_code: cleanText(payload.phone_country_code ?? payload.phoneCountryCode, 12) || null,
        phone_number: cleanText(payload.phone_number ?? payload.phone, 40) || null,
        country: cleanText(payload.country, 100) || null,
        company_name: cleanText(payload.company_name ?? payload.companyName, 180) || null,
        preferred_language: cleanText(payload.preferred_language ?? payload.language, 60) || null,
        preferred_currency: cleanText(payload.preferred_currency ?? payload.currency, 12) || null,
        project_type: cleanText(payload.project_type ?? payload.projectType, 100) || null,
        project_name: cleanText(payload.project_name ?? payload.projectName, 180) || null,
        project_summary,
        target_platforms: cleanStringArray(payload.target_platforms ?? payload.platforms),
        requested_features: cleanStringArray(payload.requested_features ?? payload.features),
        design_preferences: cleanText(payload.design_preferences ?? payload.designPreferences, 4000) || null,
        audience: cleanText(payload.audience, 2000) || null,
        timeline: cleanText(payload.timeline, 160) || null,
        budget_min: numOrNull(budgetMin),
        budget_max: numOrNull(budgetMax),
        budget_currency: cleanText(payload.budget_currency ?? payload.budgetCurrency, 12) || null,
        budget_flexible: payload.budget_flexible !== false && payload.budgetFlexible !== false,
        integrations: cleanStringArray(payload.integrations),
        reference_urls: cleanStringArray(payload.reference_urls ?? payload.referenceUrls, 20, 500).filter(v => /^https:\/\//i.test(v)),
        additional_details: payload.additional_details && typeof payload.additional_details === "object" && !Array.isArray(payload.additional_details) ? payload.additional_details : (payload.details && typeof payload.details === "object" ? payload.details : {}),
        source: "website",
        contact_method: cleanText(payload.contact_method ?? payload.contactMethod, 60) || null,
      };
      if (row.budget_min !== null && row.budget_max !== null && row.budget_max < row.budget_min) return reply({ error: "Maximum budget must be at least the minimum budget." }, 422);
      const { data, error } = await sb.from("app_requests").insert(row).select("id,request_number,created_at,status").single();
      if (error) {
        console.error("Request insert failed", error.message);
        return reply({ error: "We could not save your request right now. Please try again or contact Royal FinTech directly." }, 500);
      }
      const notificationTitle = `New project request #${data.request_number}`;
      const notificationBody = `${full_name} submitted a ${row.project_type || "project"} request.`;
      let notificationSaved = false;
      try {
        const { error: notificationError } = await sb.from("admin_notifications").insert({
          request_id: data.id, kind: "new_app_request",
          title: notificationTitle, body: notificationBody,
          metadata: { request_number: data.request_number, project_type: row.project_type },
        });
        notificationSaved = !notificationError;
        if (notificationError) console.error("Admin notification record failed", notificationError.message);
      } catch (notificationError) {
        console.error("Admin notification record failed", notificationError instanceof Error ? notificationError.message : "unknown");
      }
      try {
        const { error: eventError } = await sb.from("app_request_events").insert({
          request_id: data.id, event_type: "request_submitted",
          new_value: { status: data.status, request_number: data.request_number },
          message: "Project request submitted through the public website.",
        });
        if (eventError) console.error("Request audit event failed", eventError.message);
      } catch (eventError) {
        console.error("Request audit event failed", eventError instanceof Error ? eventError.message : "unknown");
      }
      let pushResult: { sent?: number; configured?: boolean; message?: string } = {};
      try {
        const pushResponse = await fetch(`${SUPABASE_URL}/functions/v1/admin-push?action=dispatch`, {
          method: "POST",
          headers: { "Authorization": `Bearer ${SERVICE_ROLE_KEY}`, "apikey": SERVICE_ROLE_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ title: notificationTitle, body: notificationBody }),
        });
        pushResult = await pushResponse.json().catch(() => ({}));
        if (!pushResponse.ok) console.warn("Push dispatch not completed", pushResponse.status, pushResult.message ?? "Push is not configured.");
      } catch (pushError) {
        console.warn("Push dispatch not completed", pushError instanceof Error ? pushError.message : "unknown");
      }
      let emailResult: { sent: boolean; reason?: string } = { sent: false, reason: "email_provider_not_configured" };
      try {
        emailResult = await sendEmail(
          `New Royal FinTech project request #${data.request_number}`,
          `<h2>New project request</h2><p><b>Request:</b> #${data.request_number}</p><p><b>Name:</b> ${escapeHtml(full_name)}</p><p><b>Email:</b> ${escapeHtml(email)}</p><p><b>Type:</b> ${escapeHtml(row.project_type || "Not specified")}</p><p><b>Summary:</b><br>${escapeHtml(project_summary).replaceAll("\n","<br>")}</p><p>Open the authenticated Royal FinTech admin portal to review the full brief.</p>`
        );
      } catch (emailError) {
        console.error("Admin email notification failed", emailError instanceof Error ? emailError.message : "unknown");
        emailResult = { sent: false, reason: "email_provider_error" };
      }
      return reply({ ok: true, request: data, notification_record: notificationSaved ? "saved" : "failed", notification_email: emailResult.sent ? "sent" : (emailResult.reason ?? "not_configured"), push: { sent: pushResult.sent ?? 0, configured: pushResult.configured ?? false }, message: "Your request has been saved. Keep your request number for follow-up." }, 201);
    }

    const admin = await requireAdmin(req, sb);
    if (!admin) return reply({ error: "Admin access required. Please sign in with an authorized administrator account." }, 401);


    if (req.method === "GET" && action === "media_list") {
      const { data, error } = await sb.from("media_assets").select("*").order("created_at", { ascending: false }).limit(300);
      if (error) return reply({ error: "Could not load the media library." }, 500);
      const rows = await Promise.all((data ?? []).map(async (asset) => {
        if (asset.visibility === "public" && asset.bucket_id === "royal-public-media") {
          const { data: publicData } = sb.storage.from("royal-public-media").getPublicUrl(asset.object_path);
          return { ...asset, public_url: publicData.publicUrl, signed_url: null };
        }
        const signed = await sb.storage.from(asset.bucket_id || "royal-media").createSignedUrl(asset.object_path, 900);
        return { ...asset, public_url: null, signed_url: signed.error ? null : signed.data?.signedUrl ?? null };
      }));
      return reply({ data: rows, bucket: "royal-media", public_bucket: "royal-public-media" });
    }
    if (req.method === "POST" && action === "media_upload_url") {
      const body = await req.json();
      const fileName = cleanText(body.file_name, 255).replace(/[\\/\\\\]/g, "_");
      const mime = cleanText(body.mime_type, 100).toLowerCase();
      const size = Number(body.file_size);
      const visibility = body.visibility === "public" ? "public" : "private";
      const bucket = visibility === "public" ? "royal-public-media" : "royal-media";
      const allowed = ["image/jpeg","image/png","image/webp","image/gif","image/svg+xml","application/pdf","video/mp4","video/webm","video/ogg"];
      if (!fileName || !allowed.includes(mime) || !Number.isFinite(size) || size < 1 || size > 104857600 || (mime === "application/pdf" && visibility === "public")) return reply({ error: "Choose an image, short video or private PDF up to 100 MB. PDFs must remain private." }, 422);
      const safeName = fileName.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-150) || "upload";
      const path = admin.id + "/" + crypto.randomUUID() + "-" + safeName;
      const { data, error } = await sb.storage.from(bucket).createSignedUploadUrl(path);
      if (error || !data?.token) { console.error("Media upload URL failed", error?.message); return reply({ error: "Could not authorize this upload." }, 503); }
      return reply({ path, token: data.token, bucket, visibility }, 201);
    }
    if (req.method === "POST" && action === "media_register") {
      const body = await req.json();
      const path = cleanText(body.object_path, 500);
      const fileName = cleanText(body.file_name, 255);
      const mime = cleanText(body.mime_type, 100).toLowerCase();
      const size = Number(body.file_size);
      const category = cleanText(body.category, 30) || "general";
      const alt = cleanText(body.alt_text, 500);
      const visibility = body.visibility === "public" ? "public" : "private";
      const bucket = visibility === "public" ? "royal-public-media" : "royal-media";
      const allowed = ["image/jpeg","image/png","image/webp","image/gif","image/svg+xml","application/pdf","video/mp4","video/webm","video/ogg"];
      if (!path.startsWith(admin.id + "/") || path.includes("..") || !fileName || !allowed.includes(mime) || !Number.isFinite(size) || size < 1 || size > 104857600 || (mime === "application/pdf" && visibility === "public") || !["general","brand","website","product","marketing","document"].includes(category)) return reply({ error: "Media metadata is invalid." }, 422);
      const signed = await sb.storage.from(bucket).createSignedUrl(path, 60);
      if (signed.error) return reply({ error: "Uploaded object was not found; metadata was not saved." }, 422);
      const { data, error } = await sb.from("media_assets").insert({ bucket_id: bucket, object_path: path, file_name: fileName, mime_type: mime, file_size: size, category, alt_text: alt, visibility, uploaded_by: admin.id }).select("*").single();
      if (error) { await sb.storage.from(bucket).remove([path]); console.error("Media metadata insert failed", error.message); return reply({ error: "Upload completed but its library record could not be saved." }, 500); }
      return reply({ data }, 201);
    }
    if (req.method === "PATCH" && action === "media_update") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid media asset is required." }, 422);
      const { data: asset, error: lookupError } = await sb.from("media_assets").select("id,bucket_id,object_path,visibility,mime_type").eq("id", id).single();
      if (lookupError || !asset) return reply({ error: "Media asset was not found." }, 404);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.alt_text === "string") patch.alt_text = cleanText(body.alt_text, 500);
      if (typeof body.category === "string") {
        const category = cleanText(body.category, 30);
        if (!["general","brand","website","product","marketing","document"].includes(category)) return reply({ error: "Invalid media category." }, 422);
        patch.category = category;
      }
      if (body.visibility === "public" || body.visibility === "private") {
        const destination = body.visibility === "public" ? "royal-public-media" : "royal-media";
        const source = asset.bucket_id || "royal-media";
        if (destination !== source) {
          if (destination === "royal-public-media" && asset.mime_type === "application/pdf") return reply({ error: "PDF documents cannot be published to the public website." }, 422);
          const { error: copyError } = await sb.storage.from(source).copy(asset.object_path, asset.object_path, { destinationBucket: destination });
          if (copyError) { console.error("Media visibility copy failed", copyError.message); return reply({ error: "The file could not be moved to the selected visibility. Your original upload is unchanged." }, 500); }
          const { error: removeError } = await sb.storage.from(source).remove([asset.object_path]);
          if (removeError) console.warn("Old media copy could not be cleaned up", removeError.message);
          patch.bucket_id = destination;
          patch.visibility = body.visibility;
        }
      }
      if (Object.keys(patch).length === 1) return reply({ error: "Choose a media detail to update." }, 422);
      const { data, error } = await sb.from("media_assets").update(patch).eq("id", id).select("*").single();
      if (error) return reply({ error: "Could not update media metadata." }, 500);
      return reply({ data });
    }
    if (req.method === "POST" && action === "media_delete") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid media asset ID is required." }, 422);
      const { data: asset, error: lookupError } = await sb.from("media_assets").select("id,object_path,bucket_id").eq("id", id).single();
      if (lookupError || !asset) return reply({ error: "Media asset was not found." }, 404);
      const { error: removeError } = await sb.storage.from(asset.bucket_id || "royal-media").remove([asset.object_path]);
      if (removeError) return reply({ error: "Storage could not delete this file." }, 500);
      const { error } = await sb.from("media_assets").delete().eq("id", id);
      if (error) return reply({ error: "File deleted from storage but its metadata could not be removed." }, 500);
      return reply({ ok: true });
    }

    if (req.method === "GET" && action === "analytics") {
      const now = new Date();
      const todayStart = new Date(now); todayStart.setUTCHours(0,0,0,0);
      const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [allViews, todayViews, recent] = await Promise.all([
        sb.from("site_pageviews").select("id", { count: "exact", head: true }),
        sb.from("site_pageviews").select("id", { count: "exact", head: true }).gte("created_at", todayStart.toISOString()),
        sb.from("site_pageviews").select("session_id,page_path,traffic_source,traffic_medium,traffic_campaign,device_type,created_at").gte("created_at", since30).order("created_at", { ascending: false }).limit(10000)
      ]);
      const failed = [allViews,todayViews,recent].find(x => x.error);
      if (failed?.error) { console.error("Traffic analytics query failed", failed.error.message); return reply({ error: "Could not load website analytics." }, 500); }
      const rows = recent.data ?? [];
      const visitors = new Set(rows.map(x => x.session_id)).size;
      const byPage = new Map(), bySource = new Map(), byDay = new Map();
      for (const row of rows) {
        byPage.set(row.page_path, (byPage.get(row.page_path) ?? 0) + 1);
        bySource.set(row.traffic_source || "direct", (bySource.get(row.traffic_source || "direct") ?? 0) + 1);
        const day = new Date(row.created_at).toISOString().slice(0,10);
        byDay.set(day, (byDay.get(day) ?? 0) + 1);
      }
      const top = map => [...map.entries()].map(([label,count]) => ({label,count})).sort((a,b) => b.count-a.count).slice(0,10);
      return reply({
        totals: { pageviews: allViews.count ?? 0, pageviews_today: todayViews.count ?? 0, unique_sessions_30d: visitors, tracked_events_30d: rows.length },
        top_pages: top(byPage), traffic_sources: top(bySource),
        daily_pageviews: [...byDay.entries()].sort((a,b) => a[0].localeCompare(b[0])).map(([date,count]) => ({date,count})),
        period_days: 30, checked_at: now.toISOString()
      });
    }
    if (req.method === "GET" && action === "crm") {
      const search = cleanText(url.searchParams.get("q"), 160);
      const stage = cleanText(url.searchParams.get("stage"), 30);
      const page = Math.max(0, Math.min(10000, Number(url.searchParams.get("page") ?? 0) || 0));
      const pageSize = Math.max(1, Math.min(100, Number(url.searchParams.get("page_size") ?? 50) || 50));
      let query = sb.from("crm_contacts").select("*", { count: "exact" }).order("last_request_at", { ascending: false, nullsFirst: false }).range(page * pageSize, page * pageSize + pageSize - 1);
      if (stage && stage !== "all") query = query.eq("lifecycle_stage", stage);
      if (search) query = query.or(`full_name.ilike.%${search.replace(/[,%()]/g,"")}%,email.ilike.%${search.replace(/[,%()]/g,"")}%,company_name.ilike.%${search.replace(/[,%()]/g,"")}%`);
      const { data, error, count } = await query;
      if (error) { console.error("CRM query failed", error.message); return reply({ error: "Could not load CRM contacts." }, 500); }
      return reply({ data: data ?? [], count: count ?? 0, page, page_size: pageSize });
    }
    if (req.method === "PATCH" && action === "crm_update") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid CRM contact ID is required." }, 422);
      const patch: Record<string, unknown> = {};
      if (typeof body.notes === "string") patch.notes = body.notes.slice(0,12000);
      if (typeof body.is_starred === "boolean") patch.is_starred = body.is_starred;
      if (typeof body.lifecycle_stage === "string") {
        if (!["lead","prospect","customer","inactive"].includes(body.lifecycle_stage)) return reply({ error: "Invalid CRM lifecycle stage." }, 422);
        patch.lifecycle_stage = body.lifecycle_stage;
      }
      if (Array.isArray(body.tags)) patch.tags = cleanStringArray(body.tags,20,32);
      if (!Object.keys(patch).length) return reply({ error: "No supported CRM changes were provided." }, 422);
      const { data, error } = await sb.from("crm_contacts").update(patch).eq("id",id).select("*").single();
      if (error) { console.error("CRM update failed",error.message); return reply({ error: "Could not update CRM contact." }, 500); }
      return reply({ data });
    }


    if (req.method === "GET" && action === "projects") {
      const search = cleanText(url.searchParams.get("q"), 160);
      const status = cleanText(url.searchParams.get("status"), 30);
      const page = Math.max(0, Math.min(10000, Number(url.searchParams.get("page") ?? 0) || 0));
      const pageSize = Math.max(1, Math.min(100, Number(url.searchParams.get("page_size") ?? 50) || 50));
      let query = sb.from("projects").select("*", { count: "exact" }).order("updated_at", { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1);
      if (status && status !== "all") query = query.eq("status", status);
      if (search) query = query.or(`title.ilike.%${search.replace(/[,%()]/g, "")}%,client_name.ilike.%${search.replace(/[,%()]/g, "")}%,client_email.ilike.%${search.replace(/[,%()]/g, "")}%`);
      const { data, error, count } = await query;
      if (error) { console.error("Project list failed", error.message); return reply({ error: "Could not load projects." }, 500); }
      const ids = (data ?? []).map((p: { id: string }) => p.id);
      let milestones: Record<string, unknown>[] = [];
      if (ids.length) {
        const result = await sb.from("project_milestones").select("*").in("project_id", ids).order("sort_order").order("created_at");
        if (result.error) { console.error("Project milestones load failed", result.error.message); return reply({ error: "Could not load project milestones." }, 500); }
        milestones = result.data ?? [];
      }
      const byProject = new Map<string, Record<string, unknown>[]>();
      for (const milestone of milestones) {
        const key = String(milestone.project_id);
        byProject.set(key, [...(byProject.get(key) ?? []), milestone]);
      }
      return reply({ data: (data ?? []).map((p: { id: string }) => ({ ...p, milestones: byProject.get(p.id) ?? [] })), count: count ?? 0, page, page_size: pageSize });
    }

    if (req.method === "POST" && action === "project_create") {
      const body = await req.json();
      const requestId = cleanText(body.request_id, 80);
      if (requestId && !/^[0-9a-f-]{36}$/i.test(requestId)) return reply({ error: "A valid request ID is required." }, 422);
      let request: Record<string, unknown> | null = null;
      if (requestId) {
        const result = await sb.from("app_requests").select("*").eq("id", requestId).maybeSingle();
        if (result.error) return reply({ error: "Could not verify the linked customer request." }, 500);
        if (!result.data) return reply({ error: "The selected customer request was not found." }, 404);
        request = result.data as Record<string, unknown>;
      }
      const title = cleanText(body.title, 180) || cleanText(request?.project_name, 180) || (request?.request_number ? "Project request #" + request.request_number : "");
      if (title.length < 2) return reply({ error: "A project title of at least 2 characters is required." }, 422);
      const status = cleanText(body.status, 30) || "planning";
      const priority = cleanText(body.priority, 20) || cleanText(request?.priority, 20) || "normal";
      if (!["planning","in_progress","on_hold","review","completed","cancelled"].includes(status)) return reply({ error: "Invalid project status." }, 422);
      if (!["low","normal","high","urgent"].includes(priority)) return reply({ error: "Invalid project priority." }, 422);
      const amount = body.budget_amount === "" || body.budget_amount == null ? null : Number(body.budget_amount);
      if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 1000000000000)) return reply({ error: "Enter a valid non-negative project budget." }, 422);
      const currency = cleanText(body.budget_currency, 3).toUpperCase() || cleanText(request?.budget_currency, 3).toUpperCase() || "USD";
      if (!/^[A-Z]{3}$/.test(currency)) return reply({ error: "Enter a valid three-letter budget currency." }, 422);
      const startDate = cleanText(body.start_date, 10) || null;
      const dueDate = cleanText(body.due_date, 10) || null;
      if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return reply({ error: "Project dates must use YYYY-MM-DD." }, 422);
      if (startDate && dueDate && dueDate < startDate) return reply({ error: "Due date cannot be earlier than the start date." }, 422);
      const assignedTo = cleanText(body.assigned_to, 80) || null;
      if (assignedTo && !/^[0-9a-f-]{36}$/i.test(assignedTo)) return reply({ error: "Invalid assignee ID." }, 422);
      const row = {
        request_id: requestId || null, title,
        description: cleanText(body.description, 12000) || cleanText(request?.project_summary, 12000),
        client_name: cleanText(body.client_name, 160) || cleanText(request?.full_name, 160),
        client_email: cleanText(body.client_email, 254).toLowerCase() || cleanText(request?.email, 254).toLowerCase() || null,
        status, priority, budget_amount: amount, budget_currency: currency,
        start_date: startDate, due_date: dueDate, assigned_to: assignedTo,
        created_by: admin.id, progress: status === "completed" ? 100 : 0,
        completed_at: status === "completed" ? new Date().toISOString() : null
      };
      const { data, error } = await sb.from("projects").insert(row).select("*").single();
      if (error) {
        console.error("Project creation failed", error.message);
        if (error.code === "23505") return reply({ error: "A project is already linked to this customer request." }, 409);
        return reply({ error: "Could not create the project." }, 500);
      }
      return reply({ data }, 201);
    }

    if (req.method === "PATCH" && action === "project_update") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid project ID is required." }, 422);
      const patch: Record<string, unknown> = {};
      if (typeof body.title === "string") {
        const title = cleanText(body.title, 180);
        if (title.length < 2) return reply({ error: "Project title is too short." }, 422);
        patch.title = title;
      }
      if (typeof body.description === "string") patch.description = body.description.slice(0,12000);
      if (typeof body.client_name === "string") patch.client_name = cleanText(body.client_name,160);
      if (typeof body.client_email === "string") patch.client_email = cleanText(body.client_email,254).toLowerCase() || null;
      if (typeof body.status === "string") {
        if (!["planning","in_progress","on_hold","review","completed","cancelled"].includes(body.status)) return reply({ error: "Invalid project status." }, 422);
        patch.status = body.status;
        patch.completed_at = body.status === "completed" ? new Date().toISOString() : null;
        if (body.status === "completed") patch.progress = 100;
      }
      if (typeof body.priority === "string") {
        if (!["low","normal","high","urgent"].includes(body.priority)) return reply({ error: "Invalid project priority." }, 422);
        patch.priority = body.priority;
      }
      if (body.progress !== undefined) {
        const progress = Number(body.progress);
        if (!Number.isInteger(progress) || progress < 0 || progress > 100) return reply({ error: "Project progress must be between 0 and 100." }, 422);
        patch.progress = progress;
      }
      if (body.budget_amount !== undefined) {
        const amount = body.budget_amount === null || body.budget_amount === "" ? null : Number(body.budget_amount);
        if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 1000000000000)) return reply({ error: "Invalid project budget." }, 422);
        patch.budget_amount = amount;
      }
      if (typeof body.budget_currency === "string") {
        const currency = cleanText(body.budget_currency,3).toUpperCase();
        if (!/^[A-Z]{3}$/.test(currency)) return reply({ error: "Invalid budget currency." }, 422);
        patch.budget_currency = currency;
      }
      for (const field of ["start_date","due_date"] as const) {
        if (body[field] !== undefined) {
          const value = cleanText(body[field],10) || null;
          if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return reply({ error: "Project dates must use YYYY-MM-DD." }, 422);
          patch[field] = value;
        }
      }
      if (body.assigned_to !== undefined) {
        const value = cleanText(body.assigned_to,80) || null;
        if (value && !/^[0-9a-f-]{36}$/i.test(value)) return reply({ error: "Invalid assignee ID." }, 422);
        patch.assigned_to = value;
      }
      if (!Object.keys(patch).length) return reply({ error: "No supported project changes were provided." }, 422);
      patch.updated_at = new Date().toISOString();
      const { data, error } = await sb.from("projects").update(patch).eq("id",id).select("*").maybeSingle();
      if (error) { console.error("Project update failed",error.message); return reply({ error: "Could not update project." },500); }
      if (!data) return reply({ error: "Project not found." },404);
      return reply({ data });
    }

    if (req.method === "POST" && action === "milestone_create") {
      const body = await req.json();
      const projectId = cleanText(body.project_id,80);
      const title = cleanText(body.title,180);
      if (!/^[0-9a-f-]{36}$/i.test(projectId) || title.length < 2) return reply({ error: "A valid project and milestone title are required." },422);
      const { data: projectRow, error: projectError } = await sb.from("projects").select("id").eq("id",projectId).maybeSingle();
      if (projectError) return reply({ error: "Could not verify the project." },500);
      if (!projectRow) return reply({ error: "Project not found." },404);
      const dueDate = cleanText(body.due_date,10) || null;
      if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return reply({ error: "Milestone due date must use YYYY-MM-DD." },422);
      const { data, error } = await sb.from("project_milestones").insert({
        project_id: projectId, title, description: cleanText(body.description,4000),
        due_date: dueDate, sort_order: Number.isInteger(Number(body.sort_order)) ? Math.max(0,Math.min(10000,Number(body.sort_order))) : 0
      }).select("*").single();
      if (error) { console.error("Milestone creation failed",error.message); return reply({ error: "Could not create milestone." },500); }
      return reply({ data },201);
    }

    if (req.method === "PATCH" && action === "milestone_update") {
      const body = await req.json();
      const id = cleanText(body.id,80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid milestone ID is required." },422);
      const patch: Record<string, unknown> = {};
      if (typeof body.title === "string") {
        const title = cleanText(body.title,180);
        if (title.length < 2) return reply({ error: "Milestone title is too short." },422);
        patch.title = title;
      }
      if (typeof body.description === "string") patch.description = body.description.slice(0,4000);
      if (typeof body.status === "string") {
        if (!["pending","in_progress","completed","blocked"].includes(body.status)) return reply({ error: "Invalid milestone status." },422);
        patch.status = body.status;
        patch.completed_at = body.status === "completed" ? new Date().toISOString() : null;
      }
      if (body.due_date !== undefined) {
        const dueDate = cleanText(body.due_date,10) || null;
        if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return reply({ error: "Milestone due date must use YYYY-MM-DD." },422);
        patch.due_date = dueDate;
      }
      if (!Object.keys(patch).length) return reply({ error: "No supported milestone changes were provided." },422);
      patch.updated_at = new Date().toISOString();
      const { data, error } = await sb.from("project_milestones").update(patch).eq("id",id).select("*").maybeSingle();
      if (error) { console.error("Milestone update failed",error.message); return reply({ error: "Could not update milestone." },500); }
      if (!data) return reply({ error: "Milestone not found." },404);
      return reply({ data });
    }


    if (req.method === "GET" && action === "revenue") {
      const [invoiceResult, itemResult, paymentResult] = await Promise.all([
        sb.from("invoices").select("*").order("created_at",{ascending:false}).limit(500),
        sb.from("invoice_items").select("*").order("sort_order").limit(5000),
        sb.from("payment_transactions").select("*").order("occurred_at",{ascending:false}).limit(10000)
      ]);
      const failed = [invoiceResult,itemResult,paymentResult].find(x=>x.error);
      if (failed?.error) { console.error("Revenue ledger query failed",failed.error.message); return reply({error:"Could not load the revenue ledger."},500); }
      const itemsByInvoice = new Map<string, Record<string,unknown>[]>();
      for (const item of itemResult.data ?? []) {
        const key=String(item.invoice_id);itemsByInvoice.set(key,[...(itemsByInvoice.get(key)??[]),item]);
      }
      const paymentsByInvoice = new Map<string, Record<string,unknown>[]>();
      const paidByInvoice = new Map<string,number>();
      for (const tx of paymentResult.data ?? []) {
        const key=String(tx.invoice_id);paymentsByInvoice.set(key,[...(paymentsByInvoice.get(key)??[]),tx]);
        if (tx.status==="confirmed") {
          const signed=tx.transaction_type==="refund"?-Number(tx.amount):tx.transaction_type==="payment"?Number(tx.amount):0;
          paidByInvoice.set(key,(paidByInvoice.get(key)??0)+signed);
        }
      }
      const today=new Date().toISOString().slice(0,10);
      const invoices=(invoiceResult.data??[]).map((invoice:Record<string,unknown>)=>{
        const id=String(invoice.id),paid=Math.max(0,Math.round((paidByInvoice.get(id)??0)*100)/100);
        const total=Number(invoice.total_amount??0),balance=Math.max(0,Math.round((total-paid)*100)/100);
        const status=invoice.status!=="void"&&invoice.status!=="paid"&&balance>0&&invoice.due_date&&String(invoice.due_date)<today?"overdue":invoice.status;
        return {...invoice,status,paid_amount:paid,balance_due:balance,items:itemsByInvoice.get(id)??[],payments:paymentsByInvoice.get(id)??[]};
      });
      const active=invoices.filter((x:Record<string,unknown>)=>x.status!=="void");
      return reply({data:invoices,stats:{
        invoice_count:invoices.length,
        billed_total:active.reduce((s:number,x:Record<string,unknown>)=>s+Number(x.total_amount??0),0),
        collected_total:active.reduce((s:number,x:Record<string,unknown>)=>s+Number(x.paid_amount??0),0),
        outstanding_total:active.reduce((s:number,x:Record<string,unknown>)=>s+Number(x.balance_due??0),0),
        overdue_count:active.filter((x:Record<string,unknown>)=>x.status==="overdue").length
      },checked_at:new Date().toISOString()});
    }

    if (req.method === "POST" && action === "invoice_create") {
      const body=await req.json();
      const clientName=cleanText(body.client_name,160);
      const clientEmail=cleanText(body.client_email,254).toLowerCase()||null;
      const currency=cleanText(body.currency,3).toUpperCase()||"USD";
      if(clientName.length<2||! /^[A-Z]{3}$/.test(currency))return reply({error:"A valid client name and three-letter currency are required."},422);
      if(!Array.isArray(body.items)||body.items.length<1||body.items.length>50)return reply({error:"Add between 1 and 50 invoice line items."},422);
      const items=body.items.map((item:Record<string,unknown>,i:number)=>{
        const description=cleanText(item.description,500),quantity=Number(item.quantity??1),unitPrice=Number(item.unit_price);
        if(description.length<2||!Number.isFinite(quantity)||quantity<=0||quantity>1000000||!Number.isFinite(unitPrice)||unitPrice<0||unitPrice>1000000000)throw new Error("Each invoice item needs a description, positive quantity and valid unit price.");
        const lineTotal=Math.round(quantity*unitPrice*100)/100;
        return {description,quantity,unit_price:Math.round(unitPrice*100)/100,line_total:lineTotal,sort_order:i};
      });
      let projectId=cleanText(body.project_id,80)||null;
      if(projectId&&!/^[0-9a-f-]{36}$/i.test(projectId))return reply({error:"Invalid linked project ID."},422);
      if(projectId){const p=await sb.from("projects").select("id").eq("id",projectId).maybeSingle();if(p.error)return reply({error:"Could not verify the linked project."},500);if(!p.data)return reply({error:"Linked project was not found."},404);}
      const subtotal=Math.round(items.reduce((s:number,x:{line_total:number})=>s+x.line_total,0)*100)/100;
      const tax=body.tax_amount==null||body.tax_amount===""?0:Number(body.tax_amount);
      if(!Number.isFinite(tax)||tax<0||tax>1000000000000)return reply({error:"Enter a valid non-negative tax amount."},422);
      const issueDate=cleanText(body.issue_date,10)||new Date().toISOString().slice(0,10);
      const dueDate=cleanText(body.due_date,10)||null;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)||(dueDate&&!/^\d{4}-\d{2}-\d{2}$/.test(dueDate))||(dueDate&&dueDate<issueDate))return reply({error:"Invoice dates must be valid and the due date cannot precede the issue date."},422);
      const notes=cleanText(body.notes,8000);
      const total=Math.round((subtotal+tax)*100)/100;
      const {data:invoice,error}=await sb.from("invoices").insert({
        project_id:projectId,client_name:clientName,client_email:clientEmail,currency,
        status:body.status==="sent"?"sent":"draft",subtotal,tax_amount:Math.round(tax*100)/100,total_amount:total,
        issue_date:issueDate,due_date:dueDate,notes,created_by:admin.id
      }).select("*").single();
      if(error){console.error("Invoice creation failed",error.message);return reply({error:"Could not create invoice."},500);}
      const {data:createdItems,error:itemError}=await sb.from("invoice_items").insert(items.map(x=>({...x,invoice_id:invoice.id}))).select("*");
      if(itemError){
        console.error("Invoice item creation failed",itemError.message);
        await sb.from("invoices").delete().eq("id",invoice.id);
        return reply({error:"Invoice items could not be saved; the incomplete invoice was rolled back."},500);
      }
      return reply({data:{...invoice,items:createdItems??[],payments:[],paid_amount:0,balance_due:total}},201);
    }

    if (req.method === "POST" && action === "payment_record") {
      const body=await req.json();
      const invoiceId=cleanText(body.invoice_id,80);
      const type=cleanText(body.transaction_type,20)||"payment";
      const method=cleanText(body.payment_method,30);
      const status=cleanText(body.status,20)||"confirmed";
      const amount=Number(body.amount);
      const currency=cleanText(body.currency,3).toUpperCase();
      if(!/^[0-9a-f-]{36}$/i.test(invoiceId)||!["payment","refund"].includes(type)||!["cash","bank_transfer","wave","afrimoney","aps","card","other"].includes(method)||!["pending","confirmed","failed"].includes(status)||!Number.isFinite(amount)||amount<=0||! /^[A-Z]{3}$/.test(currency))return reply({error:"Please provide a valid invoice, transaction type, payment method, status, amount and currency."},422);
      const {data,error}=await sb.rpc("record_invoice_payment",{
        p_invoice_id:invoiceId,p_transaction_type:type,p_payment_method:method,p_status:status,
        p_amount:Math.round(amount*100)/100,p_currency:currency,
        p_external_reference:cleanText(body.external_reference,180)||null,
        p_notes:cleanText(body.notes,4000),p_recorded_by:admin.id
      });
      if(error){
        console.error("Payment ledger write failed",error.message);
        const conflict=/exceeds|already exists|duplicate key/i.test(error.message);
        return reply({error:error.message.includes("Invoice not found")?"Invoice not found.":error.message},conflict?409:422);
      }
      return reply({data},201);
    }

    if (req.method === "GET" && action === "stats") {
      const todayStart = new Date(); todayStart.setUTCHours(0, 0, 0, 0);
      const [total, today, awaiting, approved, active, recent] = await Promise.all([
        sb.from("app_requests").select("id", { count: "exact", head: true }),
        sb.from("app_requests").select("id", { count: "exact", head: true }).gte("created_at", todayStart.toISOString()),
        sb.from("app_requests").select("id", { count: "exact", head: true }).in("status", ["new", "reviewing", "needs_information"]),
        sb.from("app_requests").select("id", { count: "exact", head: true }).eq("status", "approved"),
        sb.from("app_requests").select("id", { count: "exact", head: true }).in("status", ["approved", "in_progress"]),
        sb.from("app_requests").select("id,request_number,full_name,email,project_name,project_type,status,source,created_at").order("created_at", { ascending: false }).limit(6),
      ]);
      const failed = [total, today, awaiting, approved, active, recent].find((result) => result.error);
      if (failed?.error) { console.error("Dashboard statistics query failed", failed.error.message); return reply({ error: "Could not load dashboard statistics." }, 500); }
      return reply({ counts: { total_requests: total.count ?? 0, submissions_today: today.count ?? 0, awaiting_review: awaiting.count ?? 0, approved: approved.count ?? 0, active_projects: active.count ?? 0 }, recent: recent.data ?? [], services: { database: "connected", request_api: "connected", email: RESEND_API_KEY && RESEND_FROM_EMAIL ? "configured" : "not_configured", push: Deno.env.get("VAPID_PUBLIC_KEY") && Deno.env.get("VAPID_PRIVATE_KEY") ? "configured" : "not_configured" }, checked_at: new Date().toISOString() });
    }
    if (req.method === "GET" && action === "list") {
      const status = url.searchParams.get("status");
      const search = cleanText(url.searchParams.get("q"), 160);
      const page = Math.max(0, Math.min(10000, Number(url.searchParams.get("page") ?? 0) || 0));
      const pageSize = Math.max(1, Math.min(100, Number(url.searchParams.get("page_size") ?? 25) || 25));
      let query = sb.from("app_requests").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1);
      if (status && status !== "all") query = query.eq("status", status);
      const sourceFilter = cleanText(url.searchParams.get("source"), 40);
      if (sourceFilter && sourceFilter !== "all") query = query.eq("source", sourceFilter);
      if (search) query = query.or(`full_name.ilike.%${search.replace(/[,%()]/g, "")}%,email.ilike.%${search.replace(/[,%()]/g, "")}%,project_name.ilike.%${search.replace(/[,%()]/g, "")}%`);
      const { data, error, count } = await query;
      if (error) return reply({ error: "Could not load project requests." }, 500);
      return reply({ data, count, page, page_size: pageSize });
    }

    if (req.method === "GET" && action === "notifications") {
      const { data, error } = await sb.from("admin_notifications").select("*").or(`user_id.is.null,user_id.eq.${admin.id}`).order("created_at", { ascending: false }).limit(100);
      if (error) return reply({ error: "Could not load notifications." }, 500);
      return reply({ data });
    }

    if (req.method === "PATCH" && action === "update") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid request ID is required." }, 422);
      const allowed = ["new","reviewing","needs_information","quoted","approved","in_progress","completed","declined","archived"];
      const patch: Record<string, unknown> = {};
      if (typeof body.status === "string") {
        if (!allowed.includes(body.status)) return reply({ error: "Invalid request status." }, 422);
        patch.status = body.status;
        if (["completed","declined","archived"].includes(body.status)) patch.closed_at = new Date().toISOString();
        else patch.closed_at = null;
      }
      if (typeof body.priority === "string") {
        if (!["low","normal","high","urgent"].includes(body.priority)) return reply({ error: "Invalid priority." }, 422);
        patch.priority = body.priority;
      }
      if (typeof body.admin_notes === "string") patch.admin_notes = body.admin_notes.slice(0, 12000);
      if (Object.keys(patch).length === 0) return reply({ error: "No supported changes provided." }, 422);
      const { data: before } = await sb.from("app_requests").select("status,priority,admin_notes").eq("id", id).maybeSingle();
      const { data, error } = await sb.from("app_requests").update(patch).eq("id", id).select("*").single();
      if (error) return reply({ error: "Could not update this request." }, 500);
      await sb.from("app_request_events").insert({ request_id: id, actor_user_id: admin.id, event_type: "admin_update", old_value: before ?? {}, new_value: patch, message: "Request updated by an administrator." });
      return reply({ data });
    }

    if (req.method === "POST" && action === "mark_read") {
      const body = await req.json();
      const id = cleanText(body.id, 80);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "A valid notification ID is required." }, 422);
      const { error } = await sb.from("admin_notifications").update({ read_at: new Date().toISOString() }).eq("id", id).or(`user_id.is.null,user_id.eq.${admin.id}`);
      if (error) return reply({ error: "Could not mark notification as read." }, 500);
      return reply({ ok: true });
    }
    return reply({ error: "Unknown action." }, 404);
  } catch (error) {
    console.error("app-requests function error", error instanceof Error ? error.message : "unknown");
    return reply({ error: "Unexpected request-service error." }, 500);
  }
});
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));
}
