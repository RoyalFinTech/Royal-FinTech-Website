import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SITE_ORIGIN = Deno.env.get("SITE_ORIGIN") ?? "https://royalfintech.github.io";
const ALLOWED_ORIGINS = new Set([SITE_ORIGIN, "https://royalfintech.github.io", "https://royalfintechwebsite.onrender.com"]);
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Vary": "Origin" };
const db = () => createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
function response(body: unknown, status = 200, origin: string | null = null) {
  const headers = new Headers(JSON_HEADERS);
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
  headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  return new Response(JSON.stringify(body), { status, headers });
}
const text = (v: unknown, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
async function requireAdmin(req: Request, client: ReturnType<typeof db>) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const { data, error } = await client.auth.getUser(auth.slice(7));
  if (error || !data.user) return null;
  const meta = data.user.app_metadata ?? {};
  if (meta.role !== "admin" && !(Array.isArray(meta.roles) && meta.roles.includes("admin"))) return null;
  return data.user;
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return response({ ok: true }, 200, origin);
  if (!["GET", "POST", "PATCH"].includes(req.method)) return response({ error: "Method not allowed" }, 405, origin);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return response({ error: "Origin not allowed" }, 403, origin);
  if (Number(req.headers.get("content-length") ?? "0") > 200_000) return response({ error: "Request too large" }, 413, origin);
  if (!SUPABASE_URL || !SERVICE) return response({ error: "CMS service is not configured" }, 503, origin);
  const client = db();
  const url = new URL(req.url);
  const action = url.searchParams.get("action") ?? "";
  try {
    if (req.method === "GET" && action === "public_content") {
      const key = text(url.searchParams.get("key"), 120);
      const type = text(url.searchParams.get("type"), 30);
      const locale = text(url.searchParams.get("locale"), 12) || "en";
      let query = client.from("cms_content").select("content_key,content_type,locale,title,slug,content,version,published_at,updated_at").eq("status", "published").eq("locale", locale);
      if (key) query = query.eq("content_key", key);
      if (type) query = query.eq("content_type", type);
      const { data, error } = await query.order("updated_at", { ascending: false }).limit(250);
      if (error) throw error;
      return response({ data: data ?? [] }, 200, origin);
    }
    if (req.method === "GET" && action === "public_settings") {
      const { data, error } = await client.from("cms_settings").select("setting_key,setting_value").eq("is_public", true).order("setting_key");
      if (error) throw error;
      return response({ data: data ?? [] }, 200, origin);
    }
    const admin = await requireAdmin(req, client);
    if (!admin) return response({ error: "Admin access required" }, 401, origin);

    if (req.method === "GET" && action === "list") {
      const type = text(url.searchParams.get("type"), 30);
      const status = text(url.searchParams.get("status"), 20);
      const locale = text(url.searchParams.get("locale"), 12);
      const q = text(url.searchParams.get("q"), 120);
      const page = Math.max(0, Math.min(10000, Number(url.searchParams.get("page") ?? 0) || 0));
      const size = Math.max(1, Math.min(100, Number(url.searchParams.get("page_size") ?? 50) || 50));
      let query = client.from("cms_content").select("*", { count: "exact" }).order("updated_at", { ascending: false }).range(page * size, page * size + size - 1);
      if (type && type !== "all") query = query.eq("content_type", type);
      if (status && status !== "all") query = query.eq("status", status);
      if (locale) query = query.eq("locale", locale);
      if (q) query = query.or(`title.ilike.%${q.replace(/[,%()]/g, "")}%,content_key.ilike.%${q.replace(/[,%()]/g, "")}%`);
      const { data, error, count } = await query;
      if (error) throw error;
      return response({ data: data ?? [], count: count ?? 0, page, page_size: size }, 200, origin);
    }
    if (req.method === "GET" && action === "history") {
      const key = text(url.searchParams.get("key"), 120);
      const locale = text(url.searchParams.get("locale"), 12) || "en";
      if (!key) return response({ error: "Content key is required" }, 422, origin);
      const { data, error } = await client.from("cms_publish_history").select("*").eq("content_key", key).eq("locale", locale).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return response({ data: data ?? [] }, 200, origin);
    }
    if (req.method === "GET" && action === "settings") {
      const { data, error } = await client.from("cms_settings").select("*").order("setting_key");
      if (error) throw error;
      return response({ data: data ?? [] }, 200, origin);
    }
    if (req.method === "POST" && action === "save") {
      const body = await req.json();
      const key = text(body.content_key, 120);
      const type = text(body.content_type, 30);
      const locale = text(body.locale, 12) || "en";
      const title = text(body.title, 240);
      const slug = body.slug == null || body.slug === "" ? null : text(body.slug, 180);
      if (!/^[a-z0-9][a-z0-9._-]{1,119}$/.test(key) || !["page","section","service","product","seo","announcement"].includes(type) || !isObject(body.content) || (slug && !/^[a-z0-9]+([-/][a-z0-9]+)*$/.test(slug))) return response({ error: "Please provide a valid content key, type, locale, slug and JSON content object" }, 422, origin);
      const { data: current, error: readError } = await client.from("cms_content").select("id,version,status,published_at").eq("content_key", key).eq("locale", locale).maybeSingle();
      if (readError) throw readError;
      const now = new Date().toISOString();
      const values = { content_type: type, title, slug, content: body.content, status: "draft", version: (current?.version ?? 0) + 1, published_at: null, updated_by: admin.id, updated_at: now };
      let result;
      if (current) {
        const { data, error } = await client.from("cms_content").update(values).eq("id", current.id).select("*").single();
        if (error) throw error;
        result = data;
      } else {
        const { data, error } = await client.from("cms_content").insert({ content_key: key, locale, ...values, created_by: admin.id }).select("*").single();
        if (error) throw error;
        result = data;
      }
      return response({ data: result, message: "Draft saved. It is not public until published." }, 200, origin);
    }
    if (req.method === "POST" && ["publish","unpublish","archive"].includes(action)) {
      const body = await req.json();
      const id = text(body.id, 64);
      if (!/^[0-9a-f-]{36}$/i.test(id)) return response({ error: "A valid content ID is required" }, 422, origin);
      const { data: current, error: readError } = await client.from("cms_content").select("*").eq("id", id).maybeSingle();
      if (readError) throw readError;
      if (!current) return response({ error: "Content not found" }, 404, origin);
      const nextStatus = action === "publish" ? "published" : action === "archive" ? "archived" : "draft";
      const nextVersion = current.version + 1;
      const now = new Date().toISOString();
      const patch = { status: nextStatus, version: nextVersion, published_at: action === "publish" ? now : null, updated_by: admin.id, updated_at: now };
      const { data: updated, error: updateError } = await client.from("cms_content").update(patch).eq("id", id).select("*").single();
      if (updateError) throw updateError;
      const historyAction = action === "publish" ? "published" : action === "archive" ? "archived" : "unpublished";
      const { error: historyError } = await client.from("cms_publish_history").insert({ content_id: id, content_key: current.content_key, locale: current.locale, version: nextVersion, action: historyAction, snapshot: { ...updated }, changed_by: admin.id });
      if (historyError) {
        console.error("CMS history insert failed", historyError.message);
        return response({ error: "Content state changed but publication history could not be recorded. Contact an administrator before retrying." }, 500, origin);
      }
      return response({ data: updated, message: action === "publish" ? "Content published" : action === "archive" ? "Content archived" : "Content unpublished" }, 200, origin);
    }
    if (req.method === "POST" && action === "save_setting") {
      const body = await req.json();
      const key = text(body.setting_key, 101);
      if (!/^[a-z][a-z0-9_.-]{1,100}$/.test(key) || !isObject(body.setting_value)) return response({ error: "A valid setting key and JSON object value are required" }, 422, origin);
      const { data, error } = await client.from("cms_settings").upsert({ setting_key: key, setting_value: body.setting_value, is_public: body.is_public === true, description: text(body.description, 500), updated_by: admin.id, updated_at: new Date().toISOString() }, { onConflict: "setting_key" }).select("*").single();
      if (error) throw error;
      return response({ data, message: "Website setting saved" }, 200, origin);
    }
    return response({ error: "Unknown CMS action" }, 404, origin);
  } catch (error) {
    console.error("CMS API error", error instanceof Error ? error.message : "unknown");
    return response({ error: "The CMS request could not be completed" }, 500, origin);
  }
});