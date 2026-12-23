// Shared native Persona reader. No organizer UI, auto-assignment or storage writes.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS || DS.personaReader) return;
  const cleanText = value => String(value || "").replace(/\s+/g, " ").trim();
  function runtimeMessage(message) {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(response || null);
        });
      } catch { resolve(null); }
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Could not read image"));
      reader.readAsDataURL(blob);
    });
  }

  async function dataUrlToBlob(dataUrl) {
    const response = await fetch(String(dataUrl || ""));
    return await response.blob();
  }

  async function optimizePersonaAvatarBlob(blob) {
    if (!blob?.size) return null;
    const maxBytes = 850 * 1024;
    if (blob.size <= maxBytes) return blob;
    try {
      const bitmap = await createImageBitmap(blob);
      const maxSide = 1024;
      const scale = Math.min(1, maxSide / Math.max(bitmap.width || 1, bitmap.height || 1));
      const width = Math.max(1, Math.round((bitmap.width || 1) * scale));
      const height = Math.max(1, Math.round((bitmap.height || 1) * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();
      for (const quality of [0.9, 0.82, 0.74, 0.66]) {
        const compressed = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (compressed?.size && compressed.size <= maxBytes) return compressed;
      }
    } catch {}
    return null;
  }

  async function captureAvatarDataUrl(src) {
    const url = String(src || "").trim();
    if (!url) return "";
    if (url.startsWith("data:image/")) {
      try {
        const blob = await dataUrlToBlob(url);
        const optimized = await optimizePersonaAvatarBlob(blob);
        return optimized ? await blobToDataUrl(optimized) : (blob.size <= 850 * 1024 ? url : "");
      } catch { return ""; }
    }

    try {
      const response = await fetch(url, { credentials: "omit", cache: "no-store", mode: "cors" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const optimized = blob.size <= 850 * 1024 ? blob : await optimizePersonaAvatarBlob(blob);
      if (optimized?.size) return await blobToDataUrl(optimized);
    } catch {}

    // Some CDN/browser combinations reject the page fetch even while the image
    // is visible. The service worker can fetch the approved SpicyChat CDN URL.
    try {
      if(DS.sharedRuntimeCapability?.("personaAvatarFetch")!==true)return "";
      const response = await runtimeMessage({ type: "DS_FETCH_PERSONA_IMAGE_DATA_URL", url });
      const dataUrl = response?.ok ? String(response.dataUrl || "") : "";
      if (!dataUrl) return "";
      const blob = await dataUrlToBlob(dataUrl);
      const optimized = blob.size <= 850 * 1024 ? blob : await optimizePersonaAvatarBlob(blob);
      return optimized?.size ? await blobToDataUrl(optimized) : "";
    } catch {
      return "";
    }
  }

  DS.capturePersonaAvatarDataUrl = captureAvatarDataUrl;

  function personaAttachment(form, kind) {
    const lower = kind.toLowerCase();
    const source = "native-persona-editor";
    const observedAt = new Date().toISOString();
    const observation = (status, extra = {}) => ({ status, source, observedAt, ...extra });
    const section = form?.querySelector(`[data-testid="PersonaForm-${kind}Section"]`);
    if (!section) return observation("unavailable");
    const closed = section.querySelector(`[data-testid="PersonaForm-${kind}Section-Section"]`) || section;
    const pending = closed.getAttribute?.("aria-busy") === "true" || !!closed.querySelector('[aria-busy="true"], [role="progressbar"], [data-testid="PageSpinner"], [data-testid*="Section-Loading"], [data-testid*="Section-Skeleton"]');
    if (pending) return observation("unknown", { reason: "editor-attachment-loading" });
    const inPicker = el => !!el.closest(`[data-testid*="PersonaForm-${kind}Section-Picker"], [role="dialog"]`);
    const card = [...closed.querySelectorAll(`[data-testid="PersonaForm-${kind}Section-Card"], [data-testid="${lower}-card"], [data-${lower}-id]`)].find(el => !inPicker(el));
    const buttons = [...closed.querySelectorAll("button")].filter(el => !inPicker(el));
    const attached = buttons.some(b => b.getAttribute("data-testid") === `PersonaForm-${kind}Section-Detach` || !!b.querySelector(`[data-translate-key="${kind === "Rulebook" ? "rulebookEditor:attach.button.replace" : "chatbot:form.section.lorebook.button.replace"}"]`) || new RegExp(`^(remove|replace|detach) ${kind}$`, "i").test(cleanText(b.getAttribute("aria-label") || b.textContent)));
    const empty = buttons.some(b => new RegExp(`^attach ${kind}$`, "i").test(cleanText(b.textContent)) || !!b.querySelector(`[data-translate-key="${kind === "Rulebook" ? "rulebookEditor:attach.button.attach" : "chatbot:form.section.lorebook.button.attach"}"]`));
    if (!card && !attached) return observation(empty ? "none" : "unknown");
    if (empty && (card || attached)) return observation("unknown", { reason: "conflicting-editor-controls" });
    const name = String(card?.querySelector("p.font-bold, p")?.textContent || card?.querySelector("img[alt]")?.getAttribute("alt") || card?.querySelector("[aria-label]:not(svg)")?.getAttribute("aria-label") || "").trim();
    const candidate = card?.getAttribute(`data-${lower}-id`) || card?.querySelector(`[data-${lower}-id]`)?.getAttribute(`data-${lower}-id`) || card?.querySelector(`a[href*='/${lower}/'],a[href*='/${lower}s/']`)?.getAttribute("href")?.match(/\/([0-9a-f-]{36})(?:[/?#]|$)/i)?.[1] || "";
    const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(candidate) ? candidate : null;
    return observation("attached", { name, id });
  }
  function readPersonaForm(doc, id, captureMethod) {
    const form = doc.querySelector('[data-testid="PersonaForm-Form"]');
    const nameField = form?.querySelector("input[name='name']");
    const highlightsField = form?.querySelector("textarea[data-testid='PersonaForm-HighlightsInput'], textarea[name='highlights'], textarea[name='highlight'], textarea[name='description']");
    if (!form || !nameField || !highlightsField || !String(nameField.value || "").trim()) return null;
    if (captureMethod === "rendered-editor" && (form.closest('[aria-busy="true"]') || form.querySelector('[aria-busy="true"], [data-testid="PersonaForm-Loading"]'))) return null;
    const preview = form.querySelector("img[alt='persona avatar image'][src], [data-testid='personaImageUploadFormField'] img[src]");
    return {
      id, name: String(nameField.value), highlights: String(highlightsField.value ?? ""),
      lorebookAttachment: personaAttachment(form, "Lorebook"), rulebookAttachment: personaAttachment(form, "Rulebook"),
      avatar: String(preview?.currentSrc || preview?.getAttribute("src") || "").trim(),
      observedAt: new Date().toISOString(), captureMethod,
      nativeLimits: { name: nameField.maxLength > 0 ? nameField.maxLength : null, highlights: highlightsField.maxLength > 0 ? highlightsField.maxLength : null }
    };
  }
  function renderedPersonaSnapshot() {
    const match = String(location.pathname || "").match(/^\/personas\/edit\/([0-9a-f-]{36})\/?$/i);
    return match ? readPersonaForm(document, match[1], "rendered-editor") : null;
  }

  if (new URLSearchParams(location.search || "").get("dsPersonaRefresh") === "1" && /^\/personas\/edit\/[0-9a-f-]{36}\/?$/i.test(location.pathname)) chrome.runtime?.onMessage?.addListener((message, sender, sendResponse) => {
    if (message?.type !== "DS_PERSONA_RENDERED_SNAPSHOT_READ") return false;
    let isWorker = false;
    try { isWorker = new URLSearchParams(location.search || "").get("dsPersonaRefresh") === "1"; } catch {}
    if (!isWorker) { sendResponse({ ok: false, status: "not-worker" }); return false; }
    const snapshot = renderedPersonaSnapshot();
    if (!snapshot || (message.personaId && snapshot.id !== String(message.personaId))) {
      sendResponse({ ok: false, status: "not-ready" });
      return false;
    }
    sendResponse({ ok: true, status: "ready", persona: snapshot });
    return false;
  });

  async function enrichPersonaFromEditPage(persona, forBackup = false) {
    const source = { ...(persona || {}) };
    const id = String(source.id || "").trim();
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return { ...source, source: "current-persona-editor-unavailable" };

    const callerRoute = location.href;
    let snapshot = null;
    try {
      const response = await fetch(`/personas/edit/${encodeURIComponent(id)}`, {
        credentials: "include",
        cache: "no-store"
      });
      if (response.ok) {
        const doc = new DOMParser().parseFromString(await response.text(), "text/html");
        // Only a current, matching editor response may establish association state.
        const finalUrl = new URL(response.url || `/personas/edit/${encodeURIComponent(id)}`, location.origin);
        if (finalUrl.origin === location.origin && finalUrl.pathname.replace(/\/$/, "") === `/personas/edit/${id}`) {
          snapshot = readPersonaForm(doc, id, "editor-html");
        }
      }
    } catch {}

    // SpicyChat's Persona editor is client-rendered on some builds, so raw
    // fetches can contain only the app shell. Fall back to one inactive
    // rendered helper tab and read the actual form values from there.
    // A static HTML response cannot demonstrate that client-side attachment
    // hydration is finished. Prefer the bounded rendered reader for backups.
    const listEvidence = {};
    for (const kind of ["lorebook", "rulebook"]) {
      const list = source[`${kind}ListObservation`];
      if (list?.status === "attached") listEvidence[kind] = { status: "attached", name: String(list.name || "").slice(0, 500) };
    }
    if (location.href !== callerRoute) return { ...source, source: "current-persona-editor-unavailable" };
    if (forBackup || !snapshot?.name || snapshot.highlights == null) {
      const response = DS.sharedRuntimeCapability?.("renderedPersonaEditor")===true
        ? await runtimeMessage({ type: "DS_PERSONA_RENDERED_SNAPSHOT", personaId: id, listEvidence }) : null;
      if (response?.ok && response.persona?.id === id) snapshot = response.persona;
      else if (forBackup && snapshot) {
        for (const kind of ["lorebook", "rulebook"]) {
          const key = `${kind}Attachment`;
          snapshot[key] = { ...(snapshot[key] || {status: "unavailable"}), readiness: "static-unverified" };
        }
      }
    }

    if (location.href !== callerRoute || !snapshot?.name || snapshot.highlights == null) return { ...source, source: "current-persona-editor-unavailable" };
    let avatar = String(snapshot.avatar || "").trim();
    if (avatar && !avatar.startsWith("data:")) {
      try { avatar = new URL(avatar, location.origin).href; } catch {}
    }
    const previousAvatar = String(source.avatar || "").trim();
    const avatarChanged = avatar !== previousAvatar;
    // Never pair a newly detected live avatar URL with stale local bytes from
    // the previous picture. Re-capture when the Persona image changed.
    let avatarDataUrl = avatarChanged ? "" : String(source.avatarDataUrl || "");
    if (source.libraryCapture && avatar && !avatar.startsWith('data:')) {
      try {
        const url=new URL(avatar);
        if (url.protocol!=='https:' || url.username || url.password || url.port || !['cdn.nd-api.com','spicychat.ai','www.spicychat.ai'].includes(url.hostname)) source.skipAvatar=true;
      } catch { source.skipAvatar=true; }
    }
    if (!source.skipAvatar && (!avatarDataUrl || !avatarDataUrl.startsWith("data:image/")) && avatar) avatarDataUrl = await captureAvatarDataUrl(avatar);
    if (location.href !== callerRoute) return { ...source, source: "current-persona-editor-unavailable" };
    const text = String(snapshot.highlights ?? "");

    return {
      ...source,
      name: snapshot.name,
      description: text,
      highlights: text,
      avatar,
      avatarDataUrl: avatarDataUrl || "",
      lorebookAttachment: snapshot.lorebookAttachment || { status: "unavailable" },
      rulebookAttachment: snapshot.rulebookAttachment || { status: "unavailable" },
      observedAt: snapshot.observedAt, captureMethod: snapshot.captureMethod, nativeLimits: snapshot.nativeLimits,
      editorObservation: snapshot.captureMethod === "rendered-editor" && snapshot.editorObservation?.schemaVersion===1 && snapshot.editorObservation?.kind==="rendered-editor" && snapshot.editorObservation?.personaId===id && snapshot.editorObservation?.hydrated===true && Number(snapshot.editorObservation?.stableForMs)>=1800 ? {schemaVersion:1,kind:"rendered-editor",personaId:id,hydrated:true,stableForMs:snapshot.editorObservation.stableForMs} : {schemaVersion:1,kind:snapshot.captureMethod||"unknown",personaId:id,hydrated:false},
      source: "/personas/edit",
      localCopyVersion: Math.max(5, Number(source.localCopyVersion) || 0),
      capturedFields: {
        ...(source.capturedFields || {}),
        name: !!cleanText(snapshot.name || source.name),
        text: !!text,
        avatarLocal: !!avatarDataUrl,
        avatarUrl: !!avatar
      }
    };
  }

  // Used only by a user-initiated full backup; never exported from old cached
  // local copies in place of the current editor.
  DS.readCurrentPersonaForBackup = async function readCurrentPersonaForBackup(persona) {
    const refreshed = await enrichPersonaFromEditPage({ ...(persona || {}), avatarDataUrl: "" }, true);
    if (refreshed?.source !== "/personas/edit" || !refreshed.name || !refreshed.id) {
      throw new Error("Current Persona editor could not be read");
    }
    return refreshed;
  };

  DS.personaReader = Object.freeze({ enrichPersonaFromEditPage, captureAvatarDataUrl });
})();
