/* Royal FinTech — Supabase request intake client.
 * Browser-safe: publishable key only. Never put service-role keys in this file.
 * Browser methods cover public project/contact submissions and authenticated admin reads/updates.
 */
(function (window) {
  "use strict";
  const CONFIG = Object.freeze({
    url: "https://lqpfyanfbyafnfmexmuu.supabase.co",
    publishableKey: "sb_publishable_H06Z3HcJ1A2NYmHDMn7qZQ_5JH_-9mT",
    requestFunction: "app-requests",
    pushFunction: "admin-push",
    serviceWorkerPath: (window.location.hostname === "royalfintech.github.io" ? "/Royal-FinTech-Website/" : "/") + "royal-fintech-push-sw.js",
    serviceWorkerScope: window.location.hostname === "royalfintech.github.io" ? "/Royal-FinTech-Website/" : "/"
  });
  const endpoint = (name, query) => CONFIG.url + "/functions/v1/" + name + (query ? "?" + query : "");
  function headers(accessToken) {
    const result = { "Content-Type": "application/json", "apikey": CONFIG.publishableKey };
    if (accessToken) result.Authorization = "Bearer " + accessToken;
    return result;
  }
  async function parseResponse(response) {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(body.error || body.message || "The service could not complete this action.");
      error.status = response.status;
      error.details = body;
      throw error;
    }
    return body;
  }
  async function submit(payload) {
    if (!payload || typeof payload !== "object") throw new Error("Please review your project details and try again.");
    const response = await fetch(endpoint(CONFIG.requestFunction, "action=submit"), {
      method: "POST", headers: headers(), body: JSON.stringify(payload)
    });
    return parseResponse(response);
  }
  async function submitContact(payload) {
    if (!payload || typeof payload !== "object") throw new Error("Please review your message and try again.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=contact"), {
      method: "POST", headers: headers(), body: JSON.stringify(payload)
    }));
  }
  async function stats(accessToken) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=stats"), { headers: headers(accessToken) }));
  }
  async function analytics(accessToken) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=analytics"), { headers: headers(accessToken) }));
  }
  async function crm({ accessToken, q = "", stage = "all", page = 0, pageSize = 50 } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    const query = new URLSearchParams({ action: "crm", q, stage, page: String(page), page_size: String(pageSize) });
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, query.toString()), { headers: headers(accessToken) }));
  }
  async function updateCrm({ accessToken, id, notes, tags, is_starred, lifecycle_stage } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=crm_update"), {
      method: "PATCH", headers: headers(accessToken),
      body: JSON.stringify({ id, notes, tags, is_starred, lifecycle_stage })
    }));
  }
  async function trackPageview(payload) {
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=track_pageview"), {
      method: "POST", headers: headers(), body: JSON.stringify(payload)
    }));
  }
  async function list({ accessToken, status = "all", source = "all", q = "", page = 0, pageSize = 25 } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    const query = new URLSearchParams({ action: "list", status, source, q, page: String(page), page_size: String(pageSize) });
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, query.toString()), { headers: headers(accessToken) }));
  }
  async function projects({ accessToken, q = "", status = "all", page = 0, pageSize = 50 } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    const query = new URLSearchParams({ action: "projects", q, status, page: String(page), page_size: String(pageSize) });
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, query.toString()), { headers: headers(accessToken) }));
  }
  async function createProject({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=project_create"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function updateProject({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=project_update"), {
      method: "PATCH", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function createMilestone({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=milestone_create"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function updateMilestone({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=milestone_update"), {
      method: "PATCH", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function revenue(accessToken) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=revenue"), { headers: headers(accessToken) }));
  }
  async function createInvoice({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=invoice_create"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function recordInvoicePayment({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=payment_record"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }

  async function mediaList(accessToken) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=media_list"), { headers: headers(accessToken) }));
  }
  async function mediaUploadUrl({ accessToken, file_name, mime_type, file_size, visibility } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=media_upload_url"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify({ file_name, mime_type, file_size, visibility })
    }));
  }
  let tusLoader;
  function loadTusClient() {
    if (window.tus && window.tus.Upload) return Promise.resolve(window.tus);
    if (tusLoader) return tusLoader;
    tusLoader = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/dist/tus.min.js";
      script.async = true;
      script.onload = () => window.tus && window.tus.Upload ? resolve(window.tus) : reject(new Error("The large-file uploader did not initialise."));
      script.onerror = () => reject(new Error("Could not load the resumable video uploader. Check your internet connection and retry."));
      document.head.appendChild(script);
    });
    return tusLoader;
  }
  async function uploadMediaObject({ accessToken, path, token, file, bucket, onProgress } = {}) {
    if (!accessToken || !path || !token || !file) throw new Error("A signed upload and file are required.");
    const storageBucket = bucket === "royal-public-media" ? "royal-public-media" : "royal-media";
    if (file.size > 6 * 1024 * 1024) {
      const tus = await loadTusClient();
      const projectId = new URL(CONFIG.url).hostname.split(".")[0];
      return new Promise((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint: "https://" + projectId + ".storage.supabase.co/storage/v1/upload/resumable",
          retryDelays: [0, 3000, 5000, 10000, 20000],
          headers: { authorization: "Bearer " + accessToken, apikey: CONFIG.publishableKey, "x-signature": token, "x-upsert": "false" },
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          metadata: { bucketName: storageBucket, objectName: path, contentType: file.type || "application/octet-stream", cacheControl: "3600" },
          chunkSize: 6 * 1024 * 1024,
          onError: reject,
          onProgress: (uploaded, total) => { if (typeof onProgress === "function") onProgress(uploaded, total); },
          onSuccess: () => resolve({ ok: true, resumable: true })
        });
        upload.findPreviousUploads().then(previous => {
          if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
          upload.start();
        }).catch(reject);
      });
    }
    const url = CONFIG.url + "/storage/v1/object/upload/sign/" + storageBucket + "/" +
      path.split("/").map(encodeURIComponent).join("/") + "?token=" + encodeURIComponent(token);
    const response = await fetch(url, {
      method: "PUT",
      headers: { apikey: CONFIG.publishableKey, Authorization: "Bearer " + accessToken, "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" },
      body: file
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || body.error || "The file could not be uploaded to secure storage.");
    }
    return response.json().catch(() => ({}));
  }
  async function mediaRegister({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=media_register"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function mediaUpdate({ accessToken, ...payload } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=media_update"), {
      method: "PATCH", headers: headers(accessToken), body: JSON.stringify(payload)
    }));
  }
  async function mediaDelete({ accessToken, id } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=media_delete"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify({ id })
    }));
  }

  async function notifications(accessToken) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=notifications"), { headers: headers(accessToken) }));
  }
  async function update({ accessToken, id, status, priority, admin_notes } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=update"), {
      method: "PATCH", headers: headers(accessToken), body: JSON.stringify({ id, status, priority, admin_notes })
    }));
  }
  async function markNotificationRead({ accessToken, id } = {}) {
    if (!accessToken) throw new Error("Please sign in with an authorized administrator account.");
    return parseResponse(await fetch(endpoint(CONFIG.requestFunction, "action=mark_read"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify({ id })
    }));
  }
  function urlBase64ToUint8Array(base64) {
    const padding = "=".repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  async function enablePush(accessToken) {
    if (!accessToken) throw new Error("Admin sign-in is required to enable notifications.");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("This browser does not support web push notifications.");
    const keyResult = await parseResponse(await fetch(endpoint(CONFIG.pushFunction, "action=public-key"), { headers: headers(accessToken) }));
    if (!keyResult.enabled || !keyResult.publicKey) throw new Error(keyResult.message || "Browser push has not been configured by the administrator yet.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Notification permission was not granted.");
    const registration = await navigator.serviceWorker.register(CONFIG.serviceWorkerPath, { scope: CONFIG.serviceWorkerScope });
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyResult.publicKey)
    });
    return parseResponse(await fetch(endpoint(CONFIG.pushFunction, "action=subscribe"), {
      method: "POST", headers: headers(accessToken), body: JSON.stringify({ subscription: subscription.toJSON() })
    }));
  }
  window.RFAppRequests = Object.freeze({
    submit, submitContact, stats, analytics, crm, updateCrm, trackPageview, list, projects, createProject, updateProject, createMilestone, updateMilestone, revenue, createInvoice, recordInvoicePayment, mediaList, mediaUploadUrl, uploadMediaObject, mediaRegister, mediaUpdate, mediaDelete, notifications, update, markNotificationRead, enablePush,
    config: Object.freeze({ projectUrl: CONFIG.url, requestFunction: CONFIG.requestFunction })
  });
})(window);
