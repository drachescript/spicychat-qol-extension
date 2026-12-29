if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const BUTTON_ID = "ds-full-persona-backup";
  let active = false;

  function listPage() { return /^\/(?:[a-z]{2}(?:-[a-z0-9]{2,8})?\/)?personas\/?$/i.test(location.pathname); }
  function clean(value) { return String(value || "").replace(/\s+/g, " ").trim(); }
  function entries() {
    const seen = new Set();
    const result = [];
    for (const link of document.querySelectorAll("a[aria-label='edit-persona'][href*='/personas/edit/']")) {
      const id = String(link.href || "").match(/\/personas\/edit\/([^/?#]+)/i)?.[1] || "";
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || seen.has(id)) continue;
      seen.add(id);
      const card = link.closest("[data-testid='MyPersonasCard'],div[tabindex='-1'][class*='rounded-large'],div[tabindex='-1'],div[class*='rounded-large']");
      const saved = (DS.state?.savedPersonas || []).find(item => String(item?.id || "") === id) || {};
      const name = clean(card?.querySelector("[data-testid='PersonaName'] > span:first-child:not(.ds-persona-alias)")?.textContent || card?.querySelector("span.font-bold:not(.ds-persona-alias)")?.textContent || card?.querySelector("img[alt]")?.alt || saved.name || id);
      const text = String(card?.querySelector("span.line-clamp-3,span[class*='line-clamp-3']")?.textContent || saved.highlights || saved.description || "").trim();
      const image = String(card?.querySelector("img[src]")?.src || saved.avatar || "");
      const defaultBadge = [...(card?.querySelectorAll("span,button") || [])].some(el => /^default$/i.test(clean(el.textContent)));
      const listObservation = selector => {
        const badge = card?.querySelector(selector);
        return { status: badge ? "attached" : "unknown", name: badge ? String(badge.getAttribute("title") || "").trim() : "", id: null, source: "native-persona-list", observedAt: new Date().toISOString() };
      };
      const lorebookListObservation = listObservation('[data-testid="PersonaLorebookBadge"][aria-label="Lorebook attached"], [data-testid="LorebookBadge"]');
      const rulebookListObservation = listObservation('[data-testid="RulebookBadge"], [data-testid="PersonaRulebookBadge"]');
      result.push({ id, name, description: text, highlights: text, avatar: image, avatarDataUrl: saved.avatarDataUrl || "", isDefault: defaultBadge, lorebookListObservation, rulebookListObservation });
    }
    return result;
  }

  // ZIP (stored, no compression) so the backup is self-contained and readable
  // without relying on Creator tools or third-party JS bundles.
  let crcTable;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        return c >>> 0;
      });
    }
    let crc = 0xffffffff;
    for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function zipBlob(files) {
    const local = [], central = [];
    let offset = 0;
    const encoder = new TextEncoder();
    const d = new Date();
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    for (const file of files) {
      const name = encoder.encode(file.name);
      const bytes = encoder.encode(file.content);
      const crc = crc32(bytes);
      const header = new Uint8Array(30 + name.length);
      const h = new DataView(header.buffer);
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true);
      h.setUint32(14, crc, true); h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true);
      h.setUint16(26, name.length, true); header.set(name, 30);
      local.push(header, bytes);
      const cd = new Uint8Array(46 + name.length);
      const c = new DataView(cd.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
      c.setUint32(16, crc, true); c.setUint32(20, bytes.length, true); c.setUint32(24, bytes.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, offset, true); cd.set(name, 46);
      central.push(cd); offset += header.length + bytes.length;
    }
    const end = new Uint8Array(22);
    const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, central.reduce((sum, b) => sum + b.length, 0), true);
    e.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: "application/zip" });
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = name; anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function associationComplete(editor, list) {
    if (editor?.readiness !== "settled-observation") return false;
    if (editor?.status === "none") return list?.status !== "attached";
    if (editor?.status !== "attached" || !editor.id) return false;
    return !(list?.status === "attached" && list.name && editor.name && list.name !== editor.name);
  }
  async function recordHash(content) {
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    } catch { return null; }
  }
  async function readQolOrganization(source) {
    const stored = await DS.storageGet(["personaOrganization"], {strict:true});
    if (!stored || typeof stored !== "object") throw Error("QoL Persona organization unavailable");
    const org = stored.personaOrganization || {};
    const ids = new Set(source.map(p => p.id));
    const meta = {};
    const rules = String(DS.state.settings.autoPersonaRules || "").split(/\r?\n/);
    for (const id of ids) {
      const m = org.meta?.[id] || {};
      meta[id] = { alias: String(m.alias || ""), title: String(m.title || ""), note: String(m.note || ""),
        folder: String(m.folder || ""), favorite: m.favorite === true,
        order: Array.isArray(org.order) ? org.order.indexOf(id) : -1,
        rules: rules.filter(line => line.split("|")[0].trim().toLowerCase() === id.toLowerCase()).join("\n") };
    }
    const used = new Set(Object.values(meta).map(m => m.folder).filter(Boolean));
    const order = Array.isArray(org.order) ? org.order.filter(id => ids.has(id)) : [];
    const folders = [...new Set([...(Array.isArray(org.folders) ? org.folders : []), ...used])].filter(f => used.has(f));
    const folderOrder = Array.isArray(org.folderOrder) ? org.folderOrder.filter(f => used.has(f)) : [];
    return {version:1, availability:"available", meta, order, folders, folderOrder, customOrder:org.customOrder===true};
  }

  async function start(button, personaId = null) {
    if (active || !listPage() || !DS.state?.settings?.enabled || !DS.state?.settings?.personaFullBackupEnabled) return;
    const sourceRoute=location.href;
    const source = entries().filter(item => !personaId || item.id === personaId);
    if (!source.length) { DS.setQuickStatus?.("No Personas found on this page yet."); return; }
    if (typeof DS.readCurrentPersonaForBackup !== "function") {
      DS.setQuickStatus?.("Persona backup reader is unavailable."); return;
    }
    active = true;
    const originalLabel = button?.textContent;
    if (button) button.disabled = true;
    const files = [];
    const manifest = {
      format: "spicychat-qol-full-personas", version: 1,
      exportedAt: new Date().toISOString(), expected: source.length, scope: personaId ? "selected-persona" : "rendered-list-at-start",
      complete: 0, partial: 0, failed: 0, personas: [], integrityAlgorithm: "SHA-256", associationObservationVersion: 1
    };
    try {
      try { manifest.qolOrganization = await readQolOrganization(source); }
      catch { manifest.qolOrganization = {version:1,availability:"unavailable"}; }
      for (let index = 0; index < source.length; index++) {
        const item = source[index];
        if (button) button.textContent = `Backup ${index + 1}/${source.length}...`;
        try {
          if(location.href!==sourceRoute || !DS.state?.settings?.enabled || !DS.state?.settings?.personaFullBackupEnabled) throw Error("Backup stopped because the source page or feature changed");
          const live = await DS.readCurrentPersonaForBackup(item);
          const avatarDataUrl = String(live.avatarDataUrl || "");
          const avatarUrl = String(live.avatar || "");
          const imageComplete = !avatarUrl || avatarDataUrl.startsWith("data:image/");
          const record = {
            id: item.id, name: live.name, highlights: String(live.highlights ?? live.description ?? ""),
            description: String(live.highlights ?? live.description ?? ""),
            isDefaultOnList: item.isDefault,
            qolOrganization: manifest.qolOrganization.meta?.[item.id] || null,
            avatar: avatarUrl, avatarDataUrl,
            lorebookAttachment: live.lorebookAttachment || { status: "unavailable" },
            rulebookAttachment: live.rulebookAttachment || { status: "unavailable" },
            lorebookListObservation: item.lorebookListObservation, rulebookListObservation: item.rulebookListObservation,
            observedAt: live.observedAt || null, captureMethod: live.captureMethod || "unknown", nativeLimits: live.nativeLimits || null,
            source: "current-persona-editor", exportedAt: manifest.exportedAt,
            editorObservation: live.editorObservation || null,
            completeness: { editor: live.editorObservation?.hydrated === true, avatar: imageComplete, lorebookAssociation: associationComplete(live.lorebookAttachment, item.lorebookListObservation), rulebookAssociation: associationComplete(live.rulebookAttachment, item.rulebookListObservation) }
          };
          const path = `personas/${item.id}.json`;
          const content = JSON.stringify(record, null, 2) + "\n";
          const sha256 = await recordHash(content);
          files.push({ name: path, content });
          const status = !sha256 ? "partial-integrity" : !record.completeness.editor ? "partial-editor" : !imageComplete ? "partial-avatar" : !record.completeness.lorebookAssociation ? "partial-lorebook-association" : !record.completeness.rulebookAssociation ? "partial-rulebook-association" : "complete";
          manifest.personas.push({ id: item.id, name: live.name, status, path, sha256, completeness: record.completeness });
          if (status === "complete") manifest.complete++; else manifest.partial++;
        } catch (error) {
          manifest.failed++;
          manifest.personas.push({ id: item.id, name: item.name, status: "failed", reason: "Current editor unavailable", lorebookAttachment: {status: "unavailable"}, rulebookAttachment: {status: "unavailable"}, lorebookListObservation: item.lorebookListObservation, rulebookListObservation: item.rulebookListObservation });
        }
      }
      // A manifest-only archive records failures without masquerading as a full backup.
      files.unshift({ name: "manifest.json", content: JSON.stringify(manifest, null, 2) + "\n" });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      download(zipBlob(files), personaId ? `spicychat-persona-${personaId}-${stamp}.zip` : `spicychat-personas-${stamp}.zip`);
      const msg = `Persona backup: ${manifest.complete} complete, ${manifest.partial} partial (avatar, book association or integrity), ${manifest.failed} failed. See manifest.json.` + (manifest.qolOrganization.availability === "unavailable" ? " QoL organization could not be read." : " Includes QoL display names, titles, notes and folders.");
      DS.setQuickStatus?.(msg);
      if (button) button.title = msg;
    } finally {
      active = false;
      if (button) { button.disabled = false; button.textContent = originalLabel; }
    }
  }

  DS.backupSinglePersona = function backupSinglePersona(id) {
    if(active){DS.setQuickStatus?.("A Persona backup is already running.");return;}
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || ""))return;
    return start(null,id);
  };

  DS.applyPersonaFullBackup = function applyPersonaFullBackup() {
    const allowed = DS.state?.settings?.enabled && DS.state?.settings?.personaFullBackupEnabled && listPage();
    const existing = document.getElementById(BUTTON_ID);
    let picker = document.getElementById("ds-single-persona-backup");
    if (!allowed) { existing?.remove(); picker?.remove(); return; }
    const refreshPicker = () => {
      if(!picker)return;
      const select=picker.querySelector("select"),button=picker.querySelector("button");
      const items=entries(),signature=JSON.stringify(items.map(({id,name})=>[id,name]));
      if(picker.dataset.options!==signature){
        const selected=select.value;
        const placeholder=new Option("Choose Persona…","");
        select.replaceChildren(placeholder,...items.map(({id,name})=>new Option(name,id)));
        select.value=items.some(item=>item.id===selected)?selected:"";
        picker.dataset.options=signature;
      }
      button.disabled=active||!select.value;
    };
    if (existing && picker) {refreshPicker();return;}
    const create = document.querySelector("a[href$='/personas/create']");
    const host = create?.parentElement || document.querySelector("input[placeholder='Search...']")?.closest("div.flex");
    if (!host) return;
    const button = existing || document.createElement("button");
    if(!existing){
    button.id = BUTTON_ID; button.type = "button"; button.dataset.dsOwned = "1";
    button.textContent = "Backup all Personas";
    button.className = "ds-persona-backup-button";
    button.style.cssText = "padding:8px 12px;border:1px solid #64748b;border-radius:10px;font-weight:600;font-size:12px;cursor:pointer;";
    button.addEventListener("click", () => start(button));
    host.insertBefore(button, create || null);
    }
    if(!picker){
      picker=document.createElement("div");picker.id="ds-single-persona-backup";picker.dataset.dsOwned="1";
      picker.style.cssText="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;";
      const select=document.createElement("select");select.setAttribute("aria-label","Persona to back up");select.style.cssText="max-width:190px;min-width:0;color:inherit;background:transparent;border:1px solid #64748b;border-radius:8px;padding:6px;";
      const one=document.createElement("button");one.type="button";one.textContent="Backup selected Persona";one.className="ds-persona-backup-button";
      select.addEventListener("change",()=>one.disabled=active||!select.value);
      one.addEventListener("click",()=>{if(select.value)void start(one,select.value);});
      picker.append(select,one);host.insertBefore(picker,create||null);
    }
    refreshPicker();
  };
})();

}
