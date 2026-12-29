if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const PANEL_ID = "ds-bot-backup-tools";
  const STYLE_ID = "ds-bot-backup-style";
  const IMPORT_DIALOG_ID = "ds-bot-import-preview";
  const MAX_BOT_IMPORT_SIZE = 16 * 1024 * 1024;
  const MAX_IMPORT_ENTRY_SIZE = 512 * 1024;
  const MAX_IMPORT_ARCHIVE_FILES = 350;
  const CHATBOT_LOREBOOK_LINKS_KEY = "chatbotLorebookLinks";
  let activeForm = null;
  let saveTimer = null;
  let lastSavedSignature = "";
  let listenersInstalled = false;
  let lastPanelAutoState = null;

  function clean(value, max = 18000) {
    return String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{4,}/g, "\n\n\n")
      .trim()
      .slice(0, max);
  }

  function normalizedPath() {
    return String(location.pathname || "")
      .replace(/^\/[a-z]{2}(?=\/)/i, "")
      .replace(/\/+$/, "") || "/";
  }

  function editorIdFromPage(path) {
    let match = path.match(/^\/chatbot\/edit\/([^/]+)/i);
    if (match) return clean(decodeURIComponent(match[1]), 200);

    match = path.match(/^\/chatbot\/([^/]+)\/edit(?:\/|$)/i);
    if (match) return clean(decodeURIComponent(match[1]), 200);

    const params = new URLSearchParams(location.search || "");
    const queryId = clean(params.get("id") || params.get("chatbotId") || params.get("characterId"), 200);
    if (queryId) return queryId;

    const canonical = document.querySelector('link[rel="canonical"]')?.href || "";
    try {
      const canonicalPath = new URL(canonical, location.href).pathname.replace(/^\/[a-z]{2}(?=\/)/i, "");
      match = canonicalPath.match(/^\/chatbot\/edit\/([^/]+)/i) || canonicalPath.match(/^\/chatbot\/([^/]+)\/edit(?:\/|$)/i);
      if (match) return clean(decodeURIComponent(match[1]), 200);
    } catch {}

    return "";
  }

  function editorInfo() {
    const path = normalizedPath();
    if (path === "/chatbot/create" || path.startsWith("/chatbot/create/") || path === "/create/chatbot" || path === "/create") {
      return { mode: "create", id: "", path };
    }

    const isEditPage = path === "/chatbot/edit" ||
      path.startsWith("/chatbot/edit/") ||
      /^\/chatbot\/[^/]+\/edit(?:\/|$)/i.test(path);
    if (!isEditPage) return null;

    return { mode: "edit", id: editorIdFromPage(path), path };
  }

  function settings() {
    return DS.state?.settings || {};
  }

  function editorForm({allowAmbiguous=false,withResolution=false}={}) {
    if (!editorInfo()) return null;
    const candidates = [];
    for(const form of document.querySelectorAll("form")){
      if (form.closest(`#${PANEL_ID},#${IMPORT_DIALOG_ID},#ds-qol-panel,[data-ds-owned='1']`)) continue;
      const resolved = resolveTextFields(form);
      const observed=key=>resolved.fields.has(key)||(allowAmbiguous&&resolved.ambiguous.has(key));
      if(observed("name") && (observed("greeting") || observed("personality")))candidates.push({form,resolved});
      if(candidates.length>1)return null; // ambiguity still fails closed
    }
    return candidates.length===1?(withResolution?candidates[0]:candidates[0].form):null;
  }

  const TEXT_FIELD_KEYS = ["name", "title", "description", "greeting", "personality", "scenario", "exampleDialogues"];
  const FIELD_ALIASES = {
    name: ["name", "chatbotname", "charactername", "namefield"],
    title: ["title", "tagline", "bottitle", "charactertitle"],
    description: ["description", "characterdescription", "shortdescription"],
    greeting: ["greeting", "firstmessage", "firstmes", "initialmessage"],
    personality: ["personality", "persona", "definition", "characterdetails"],
    scenario: ["scenario", "context"],
    exampleDialogues: ["dialogue", "exampledialogue", "exampledialogues", "exampleconversation", "examples", "mesexample"]
  };
  const keyForIdentifier = value => {
    const normalized = String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
    return TEXT_FIELD_KEYS.find(key => FIELD_ALIASES[key].includes(normalized)) || "";
  };
  function fieldIdentity(control) {
    if (!control || control.closest?.(`#${PANEL_ID},#${IMPORT_DIALOG_ID},#ds-qol-panel,[data-ds-owned='1'],[data-ds-tool]`)) return { key: "", conflicts: [] };
    const tag = control.tagName?.toLowerCase();
    if (!(tag === "textarea" || (tag === "input" && control.type === "text"))) return { key: "", conflicts: [] };
    // Never classify a control using its value, wrapper text, help text, or
    // partial word matches. A title's help can mention the scenario, and vice versa.
    const nativeTestId = /^(?:CharacterForm(?:Advanced)?)-(.+)Input$/i.exec(control.getAttribute("data-testid") || "");
    const wrapperName = control.closest("[data-field-name]")?.getAttribute("data-field-name");
    const explicit = [control.name, wrapperName, nativeTestId?.[1]].filter(Boolean);
    const strong = [...new Set(explicit.map(keyForIdentifier).filter(Boolean))];
    // A generic enclosing field group may have its own name. Only an exact
    // native control test ID can disambiguate that unknown wrapper; actual
    // control-name conflicts and conflicting recognized aliases still fail.
    const nativeKey = keyForIdentifier(nativeTestId?.[1]);
    const direct = [control.name, nativeTestId?.[1]].filter(Boolean);
    if (direct.some(value => !keyForIdentifier(value)) || (wrapperName && !keyForIdentifier(wrapperName) && !nativeKey)) return { key: "", conflicts: strong };
    if (strong.length > 1) return { key: "", conflicts: strong };
    let key = strong[0];
    if (!key) {
      // Only exact accessibility labels on the control are accepted as a
      // fallback. Do not use placeholders (often example content).
      const labels = [control.id, control.getAttribute("aria-label"), ...Array.from(control.labels || [], label => label.textContent)];
      const weak = [...new Set(labels.map(keyForIdentifier).filter(Boolean))];
      if (weak.length !== 1) return { key: "", conflicts: weak.length > 1 ? weak : [] };
      key = weak[0];
    }
    if ((["greeting", "personality", "scenario", "exampleDialogues"].includes(key) && tag !== "textarea") || (key === "name" && tag !== "input")) return { key: "", conflicts: [key] };
    return { key, conflicts: [] };
  }

  function resolveTextFields(root) {
    const fields = new Map();
    const ambiguous = new Set();
    for (const control of root?.querySelectorAll?.("textarea,input") || []) {
      const { key, conflicts } = fieldIdentity(control);
      conflicts.forEach(value => ambiguous.add(value));
      if (!key) continue;
      if (fields.has(key)) ambiguous.add(key);
      else fields.set(key, control);
    }
    for (const key of ambiguous) fields.delete(key);
    return { fields, ambiguous };
  }

  function directField(key, root = editorForm()) {
    return resolveTextFields(root).fields.get(key) || null;
  }

  function captureTextFields(resolved = resolveTextFields(editorForm())) {
    const result = {};
    for (const [key, control] of resolved.fields) {
      result[key] = clean(control.value, key === "personality" || key === "exampleDialogues" ? 18000 : 12000);
    }
    return result;
  }

  function selectedVisibility() {
    const candidates = [...document.querySelectorAll("button[aria-labelledby],button[aria-pressed],button[data-selected]")];
    for (const button of candidates) {
      if (button.closest(`#${PANEL_ID},#ds-qol-panel`)) continue;
      const label = clean(button.getAttribute("aria-labelledby") || button.textContent, 100).toLowerCase();
      const mode = label.includes("unlisted") || label === "hidden" ? "Unlisted" : label.includes("private") ? "Private" : label.includes("public") ? "Public" : "";
      if (!mode) continue;
      const selected = button.getAttribute("aria-pressed") === "true" || button.dataset.selected === "true" || button.dataset.state === "active" || /(?:^|\s)(?:bg-black|bg-blue-10|dark:bg-white)(?:\s|$)/.test(String(button.className || ""));
      if (selected) return mode;
    }
    return "";
  }

  function readSelectedTags(form = editorForm()) {
    // Scope the lookup to SpicyChat's *actual* Tags field. Broad page scans can
    // pick up QoL bulk tools, picker suggestions, or unrelated selected buttons.
    const field = form?.querySelector?.('[data-field-name="tags"]');
    if (!field) return { tags: "", expected: null, reliable: false };

    // Native's selected-count label is useful for detecting a broken DOM
    // selector: if it says 5/12, exporting zero tags would corrupt a backup.
    const countText = clean(field.textContent, 6000);
    const countMatch = countText.match(/(?:^|\D)(\d{1,2})\s*\/\s*12(?!\d)/);
    const expected = countMatch ? Number(countMatch[1]) : null;
    const input = [...field.querySelectorAll('input')].find(node =>
      /tag/i.test(String(node.placeholder || "")) && !node.closest?.('[data-ds-tool]'));
    const host = input?.closest?.('[data-testid="Input-Container"]') ||
      field.querySelector('[data-testid="Input-Container"]');
    if (!host) return { tags: "", expected, reliable: expected === 0 };

    const tags = [];
    const used = new Set();
    const skipText = /^(?:add tags?|insert copied|clear(?: all)?|remove|all tags|search|suggest(?:ed)? tags?|x|×)$/i;
    const record = raw => {
      const value = clean(raw, 120).replace(/\s+/g, " ").trim();
      if (!value || value.length > 60 || skipText.test(value) || /^\d+\s*\/\s*12$/.test(value)) return;
      const normalized = value.toLocaleLowerCase();
      if (used.has(normalized)) return;
      used.add(normalized);
      tags.push(value);
    };
    const extractText = node => {
      const explicit = node.getAttribute?.('data-tag-value') ||
        node.querySelector?.('[data-tag-value]')?.getAttribute?.('data-tag-value');
      if (explicit) return explicit;
      const labeled = node.querySelector?.('[data-testid="tag-name"], [data-testid="tag-label"], [data-testid="tag-value"]');
      if (labeled) return labeled.textContent;
      const clone = node.cloneNode(true);
      clone.querySelectorAll?.('button,[role="button"],svg,input,textarea,[aria-hidden="true"],.sr-only').forEach(child => child.remove());
      return clone.textContent;
    };
    const hasRemove = node => !!node.querySelector?.(
      'button[aria-label*="remove" i],button[aria-label*="delete" i],'
      + '[data-testid*="remove-tag" i],[data-testid*="tag-remove" i],'
      + 'svg.lucide-x,svg[class*="lucide-x"],svg[data-lucide="x"]');
    const hasSelected = node => node.getAttribute?.('aria-pressed') === 'true' ||
      node.getAttribute?.('data-selected') === 'true' ||
      node.querySelector?.('[aria-pressed="true"],[data-selected="true"]');

    // The selected pills are siblings of the Add Tags input, sometimes inside
    // an extra wrapping element. Only inspect that path, never picker popovers.
    const candidates = [];
    let level = input?.parentElement || host;
    while (level && host.contains(level)) {
      for (const child of level.children || []) {
        if (child === input || child.contains(input) || child.closest?.('[data-ds-tool]')) continue;
        if (!candidates.includes(child)) candidates.push(child);
      }
      if (level === host) break;
      level = level.parentElement;
    }
    // A chip group can wrap multiple pills. Visit only its marked or removable
    // descendants, rather than interpreting the whole group as one long tag.
    for (const candidate of candidates) {
      const nested = [...candidate.querySelectorAll?.(
        '[data-tag-value],[data-testid*="tag-chip" i],[data-testid*="selected-tag" i]') || []];
      if (nested.length) {
        for (const node of nested) record(extractText(node));
        continue;
      }
      const childChips = [...candidate.children || []].filter(child =>
        hasRemove(child) || hasSelected(child) || child.hasAttribute?.('data-tag-value'));
      if (childChips.length > 1) {
        for (const child of childChips) record(extractText(child));
        continue;
      }
      if (hasRemove(candidate) || hasSelected(candidate) || candidate.hasAttribute?.('data-tag-value') || expected > 0) {
        record(extractText(candidate));
      }
    }

    // Count mismatches must not silently turn selected tags into an empty or
    // partial JSON array. The export UI will explicitly report the problem.
    return {
      tags: tags.slice(0, 30).join(', '),
      expected,
      reliable: expected === null ? tags.length > 0 : tags.length === expected
    };
  }

  function selectedTags() {
    return readSelectedTags().tags;
  }

  function currentAvatarUrl(form = null) {
    const upload = document.querySelector("input[type='file'][accept*='image'],input[data-testid='AvatarCreateUploadInput']");
    let root = upload?.parentElement || form || editorForm();
    for (let depth = 0; root && depth < 5; depth += 1, root = root.parentElement) {
      const image = [...root.querySelectorAll?.("img") || []].find(img => {
        const src = String(img.getAttribute("src") || "");
        return src && !/logo|icon|emoji/i.test(String(img.alt || ""));
      });
      if (image) return String(image.getAttribute("src") || "").trim();
    }
    return "";
  }

  const BACKUP_FIELD_KEYS = [
    "name", "title", "description", "greeting", "personality",
    "scenario", "exampleDialogues", "tags", "visibility", "image"
  ];

  function transientModerationState() {
    return !!(
      document.querySelector('[data-translate-key="chatbot:moderation.underReview"]') ||
      [...document.querySelectorAll("span,p,strong")].some(node => clean(node.textContent, 80).toLowerCase() === "under review")
    );
  }

  function sanitizeBackupFields(rawFields = {}) {
    const source = rawFields && typeof rawFields === "object" ? rawFields : {};
    const fields = {};
    for (const key of BACKUP_FIELD_KEYS) {
      const limit = key === "personality" || key === "exampleDialogues" ? 18000 : 12000;
      fields[key] = clean(source[key], limit);
    }
    return fields;
  }

  function editorReadOnlyState(resolved = resolveTextFields(editorForm())) {
    const controls = [...resolved.fields.values()];
    if (!controls.length) return false;
    const locked = controls.filter(control => control.disabled || control.readOnly || control.getAttribute?.("aria-disabled") === "true").length;
    return locked >= Math.max(1, Math.ceil(controls.length * 0.6));
  }

  function captureProfile(selection = editorForm({withResolution:true}), worker = false) {
    const info = editorInfo();
    if (!info || !selection) return null;
    const {form,resolved}=selection;
    if (resolved.ambiguous.size || !["name", "title", "greeting", "personality"].every(key => resolved.fields.has(key))) return null;
    const captured = captureTextFields(resolved);
    if (!captured.name) return null;
    const present = [...resolved.fields.keys()];
    const tagSelection = readSelectedTags(form);
    captured.tags = tagSelection.tags;
    captured.visibility = selectedVisibility();
    captured.image = currentAvatarUrl(form);
    // Only actual creator fields enter the backup payload/signature. SpicyChat's
    // moderation banner (for example Under Review) is transient site state and
    // must never create a revision, appear in an export, or survive review.
    const fields = sanitizeBackupFields(captured);
    const coverage = BACKUP_FIELD_KEYS.filter(key => clean(fields[key]));
    if (!coverage.length) return null;
    return {
      info, fields, coverage, present,
      tagCaptureIncomplete: !tagSelection.reliable,
      expectedTagCount: tagSelection.expected,
      capturedTagCount: fields.tags ? fields.tags.split(',').filter(Boolean).length : 0,
      // The read-only export response never uses moderation/UI flags. Skip
      // the broad text walk in that worker, not any actual backup fields.
      readOnlyReview: worker?false:transientModerationState(), readOnlyEditor: editorReadOnlyState(resolved)
    };
  }

  function signature(profile) {
    if (!profile) return "";
    return JSON.stringify(sanitizeBackupFields(profile.fields));
  }

  function normalizedVersionTags(value) {
    const values = String(value || "")
      .split(/\s*,\s*/g)
      .map(tag => clean(tag, 120))
      .filter(Boolean);
    const deduped = [...new Map(values.map(tag => [tag.toLocaleLowerCase(), tag])).values()];
    deduped.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    return deduped.join(", ");
  }

  async function versionSnapshot(profile, reason = "Own bot editor") {
    if (!profile?.info?.id) return null;
    const fields = sanitizeBackupFields(profile.fields);
    const result = await DS.storageGet?.([CHATBOT_LOREBOOK_LINKS_KEY]) || {};
    const relations = result[CHATBOT_LOREBOOK_LINKS_KEY] && typeof result[CHATBOT_LOREBOOK_LINKS_KEY] === "object"
      ? result[CHATBOT_LOREBOOK_LINKS_KEY]
      : {};
    const relation = relations[profile.info.id] && typeof relations[profile.info.id] === "object"
      ? relations[profile.info.id]
      : {};

    return {
      capturedAt: Date.now(),
      source: reason,
      content: {
        name: fields.name || "",
        title: fields.title || "",
        greeting: fields.greeting || "",
        personality: fields.personality || "",
        scenario: fields.scenario || "",
        exampleDialogues: fields.exampleDialogues || "",
        tags: normalizedVersionTags(fields.tags),
        image: fields.image || "",
        lorebook: {
          id: clean(relation.lorebookId || "", 240),
          name: clean(relation.lorebookName || "", 500)
        }
      },
      state: {
        visibility: fields.visibility || "",
        moderation: profile.readOnlyReview ? "under-review" : "",
        capturedAt: Date.now()
      }
    };
  }

  function versionSnapshotSignature(snapshot) {
    if (!snapshot?.content) return "";
    return JSON.stringify(snapshot.content);
  }

  function portableJson(profile) {
    const fields = sanitizeBackupFields(profile?.fields || {});
    const info = profile?.info || { id: "", mode: "create" };
    const tags = [...new Set(String(fields.tags || "").split(/\s*,\s*/g).map(tag => clean(tag)).filter(Boolean))];
    const personality = fields.personality || "";
    return {
      spec: "chara_card_v2",
      spec_version: "2.0",
      data: {
        name: fields.name || "Untitled chatbot",
        title: fields.title || "",
        // Public title, optional Description, and Personality are distinct.
        // Do not populate a missing Description with another creator field.
        description: profile?.present?.includes("description") ? fields.description : "",
        personality,
        scenario: fields.scenario || "",
        first_mes: fields.greeting || "",
        mes_example: fields.exampleDialogues || "",
        creator_notes: "",
        system_prompt: "",
        post_history_instructions: "",
        alternate_greetings: [],
        tags,
        creator: "",
        character_version: "",
        extensions: {
          spicychat_qol: {
            export_format: "spicychat-qol-own-bot-backup",
            export_version: 2,
            field_mapping_revision: 2,
            exported_at: new Date().toISOString(),
            spicychat_id: info.id || "",
            avatar_url: fields.image || "",
            visibility: fields.visibility || "",
            source: info.mode === "edit" ? "SpicyChat bot editor" : "SpicyChat bot creator",
            field_availability: Object.fromEntries(TEXT_FIELD_KEYS.map(key => [key, profile?.present?.includes(key) ? "available" : "unverified"])),
            spicychat_fields: {
              title: fields.title || "",
              description: fields.description || "",
              greeting: fields.greeting || "",
              personality: fields.personality || "",
              scenario: fields.scenario || "",
              example_dialogues: fields.exampleDialogues || "",
              tags,
              visibility: fields.visibility || ""
            }
          }
        }
      }
    };
  }

  function safeFilename(name) {
    return (clean(name, 100) || "spicychat-bot")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 90) || "spicychat-bot";
  }

  function downloadJson(payload, filename) {
    const text = JSON.stringify(payload, null, 2);
    if (typeof DS.downloadTextFile === "function") {
      return DS.downloadTextFile(text, filename, "application/json;charset=utf-8", { requestPermission: true });
    }
  }

  async function saveOwnBackup(reason = "Own bot editor", options = {}) {
    const profile = captureProfile();
    if (!profile?.info?.id || profile.info.mode !== "edit") {
      if (options.manual) setStatus("Backup stopped: required chatbot fields are not ready or cannot be identified safely.");
      return false;
    }
    if (profile.tagCaptureIncomplete) {
      if (options.manual) setStatus(`Backup stopped: could not verify ${profile.expectedTagCount ?? "the"} selected tag(s). Reopen the Tags field and try again.`);
      return false;
    }
    const op = DS.diagOperationStart?.("creator-backup", "save-own-bot", {
      botId: profile.info.id,
      reason,
      manual: !!options.manual,
      readOnly: !!profile.readOnlyEditor
    });
    if (options.manual) DS.diagUserAction?.("creator-backup", "manual-save", { botId: profile.info.id });

    const version = await versionSnapshot(profile, reason);
    const nextSignature = `${signature(profile)}|${versionSnapshotSignature(version)}`;

    if (!options.manual && profile.readOnlyEditor) {
      if (nextSignature) lastSavedSignature = nextSignature;
      DS.diagOperationEnd?.(op, { outcome: "skipped-read-only" });
      return false;
    }
    if (!options.manual && nextSignature && nextSignature === lastSavedSignature) {
      DS.diagOperationEnd?.(op, { outcome: "unchanged" });
      return false;
    }

    const fields = sanitizeBackupFields(profile.fields);
    const snapshot = {
      id: profile.info.id,
      name: fields.name || profile.info.id,
      creator: "",
      image: fields.image || "",
      profileUrl: `https://spicychat.ai/chatbot/${profile.info.id}`,
      firstSavedAt: Date.now(),
      lastSavedAt: Date.now(),
      lastAvailableAt: Date.now(),
      source: reason,
      ownBot: true,
      fields,
      coverage: profile.coverage
    };

    const ok = await DS.saveBotArchiveSnapshot?.(snapshot, {
      trackRevision: true,
      manual: !!options.manual,
      label: clean(options.label || (options.manual ? "Manual backup" : ""), 160),
      versionSnapshot: version
    });

    if (ok) {
      lastSavedSignature = nextSignature;
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.ownBotBackupSaves = Number(counters.ownBotBackupSaves || 0) + 1;
    }
    DS.diagOperationEnd?.(op, { outcome: ok ? "ok" : "failed", coverageFields: Object.keys(profile.coverage || {}).length });
    return !!ok;
  }

  DS.saveCurrentOwnBotBackup = (reason = "Manual own-bot backup", options = {}) =>
    saveOwnBackup(reason, { ...options, manual: options.manual !== false });

  function scheduleOwnBackup() {
    const cfg = settings();
    const info = editorInfo();
    if (!cfg.enabled || !cfg.botArchiveOwnEditorBackups || info?.mode !== "edit" || !info.id || editorReadOnlyState()) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (DS.nativePngImportQuiet?.()) { scheduleOwnBackup(); return; }
      saveOwnBackup("Own bot editor idle backup").catch(() => {});
    }, 5000);
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${PANEL_ID}{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0;padding:5px 7px;border:1px solid rgba(148,163,184,.24);border-radius:8px;background:rgba(31,41,55,.09);font:12px/1.25 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      #${PANEL_ID} .ds-bot-backup-copy{display:flex;align-items:center;gap:6px;min-width:0;flex:1 1 280px}
      #${PANEL_ID} .ds-bot-backup-copy strong{display:inline;white-space:nowrap;font-size:12px}
      #${PANEL_ID} .ds-bot-backup-copy small{opacity:.72;min-width:0}
      #${PANEL_ID} .ds-bot-backup-actions{display:flex;gap:4px;flex-wrap:wrap;margin-left:auto}
      #${PANEL_ID} button{appearance:none;border:1px solid rgba(148,163,184,.32);border-radius:6px;background:rgba(55,65,81,.58);color:inherit;padding:4px 7px;cursor:pointer;font:600 11px/1.15 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      #${PANEL_ID} button:hover{background:rgba(75,85,99,.82)}
      #${IMPORT_DIALOG_ID}{position:fixed;inset:0;z-index:2147483646;display:flex;justify-content:center;align-items:center;padding:12px;background:rgba(0,0,0,.73);box-sizing:border-box}
      #${IMPORT_DIALOG_ID} section{background:#171b26;color:#f5f5f6;box-sizing:border-box;max-width:680px;width:100%;max-height:90vh;overflow:auto;border:1px solid #586072;border-radius:12px;padding:18px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 15px 50px #0009}
      #${IMPORT_DIALOG_ID} h2{font-size:18px;font-weight:700;margin:0 0 8px}
      #${IMPORT_DIALOG_ID} p{margin:6px 0 10px}
      #${IMPORT_DIALOG_ID} select{width:100%;margin:8px 0;padding:6px;background:#252b38;color:inherit;border:1px solid #677187;border-radius:6px}
      #${IMPORT_DIALOG_ID} .ds-bot-import-warning{color:#ffd17b}
      #${IMPORT_DIALOG_ID} .ds-bot-import-fields{display:grid;gap:7px;margin:12px 0}
      #${IMPORT_DIALOG_ID} .ds-bot-import-field{background:#262c3a;border:1px solid #40495b;border-radius:8px;padding:8px 10px;overflow-wrap:anywhere}
      #${IMPORT_DIALOG_ID} .ds-bot-import-field label{display:block;cursor:pointer;font-weight:600}
      #${IMPORT_DIALOG_ID} .ds-bot-import-field input{margin-right:5px}
      #${IMPORT_DIALOG_ID} details{margin-top:4px;font-size:12px}
      #${IMPORT_DIALOG_ID} summary{cursor:pointer;opacity:.85}
      #${IMPORT_DIALOG_ID} pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#111520;border-radius:6px;max-height:190px;overflow:auto;padding:8px;font:12px/1.4 ui-monospace,monospace}
      #${IMPORT_DIALOG_ID} .ds-bot-import-footer{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
      #${IMPORT_DIALOG_ID} button{appearance:none;border:1px solid #616c80;border-radius:6px;background:#293043;color:white;padding:8px 13px;cursor:pointer}
      #${IMPORT_DIALOG_ID} .ds-bot-import-apply{background:#354b86}
      #${IMPORT_DIALOG_ID} button:disabled{opacity:.55;cursor:not-allowed}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function setStatus(text) {
    const node = document.querySelector(`#${PANEL_ID} [data-role='status']`);
    const next = String(text || "");
    if (node && node.textContent !== next) node.textContent = next;
  }

  function relativeAge(timestamp) {
    const time = Number(timestamp) || 0;
    if (!time) return "not saved yet";
    const delta = Math.max(0, Date.now() - time);
    if (delta < 60_000) return "just now";
    const minutes = Math.floor(delta / 60_000);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }

  async function refreshPanelStatus(message = "") {
    const info = editorInfo();
    if (!info) return;
    const automatic = !!settings().botArchiveOwnEditorBackups;
    lastPanelAutoState = automatic;
    if (message) {
      setStatus(message);
      return;
    }
    if (info.mode !== "edit" || !info.id) {
      setStatus(`Automatic backup: ${automatic ? "On" : "Off"} · Draft export is available.`);
      return;
    }
    const archiveKey = DS.BOT_ARCHIVE_KEY || "botArchive";
    const entry = typeof DS.largeStorageGetRecord === "function"
      ? await DS.largeStorageGetRecord(archiveKey, info.id)
      : ((await DS.storageGet?.([archiveKey]) || {})[archiveKey]?.meta?.[info.id] || null);
    const revisions = Array.isArray(entry?.revisions) ? entry.revisions.length : 0;
    const manuals = Array.isArray(entry?.manualBackups) ? entry.manualBackups.length : 0;
    const versions = Array.isArray(entry?.versions) ? entry.versions.length : 0;
    const readOnly = editorReadOnlyState();
    const parts = [
      `Automatic backup: ${automatic ? "On" : "Off"}`,
      `Last backup: ${relativeAge(entry?.lastSavedAt)}`,
      `${versions} bot version${versions === 1 ? "" : "s"}`,
      `${revisions} safety revision${revisions === 1 ? "" : "s"}`,
      `${manuals} manual backup${manuals === 1 ? "" : "s"}`
    ];
    if (readOnly) parts.push("editor is read-only; automatic revisions are paused; manual backup still works");
    if (transientModerationState()) parts.push("review status is not saved");
    setStatus(parts.join(" · "));
  }

  function openBackupHistory(info) {
    if (!info?.id) return;
    DS.openOptionsTarget?.("bot-tools", { backup: info.id });
  }

  function setNativeFormValue(control, value) {
    if (!control) return false;
    const text = String(value ?? "");
    const proto = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    try {
      if (setter) setter.call(control, text);
      else control.value = text;
    } catch { control.value = text; }
    control.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    control.dispatchEvent(new Event("blur", { bubbles: true }));
    return true;
  }

  function importedBotFields(payload) {
    const root = payload && typeof payload === "object" ? payload : {};
    const data = root.data && typeof root.data === "object" ? root.data : root;
    const native = data.character || data.chatbot || root.character || root.chatbot || data;
    const qol = data.extensions?.spicychat_qol || root.extensions?.spicychat_qol || {};
    const sc = qol.spicychat_fields || {};
    const sources = [sc, native, data, root];
    const pick = (...keys) => {
      for (const source of sources) for (const key of keys) {
        const val = source?.[key];
        if (typeof val === "string" && val.trim()) return val;
      }
      return "";
    };
    const greeting = pick("greeting", "first_mes", "first_message", "firstMessage", "initial_message", "initialMessage") ||
      sources.map(source => source?.greetings).filter(Array.isArray).flatMap(list => list.map(x => typeof x === "string" ? x : (x?.content ?? x?.text ?? x?.message ?? ""))).find(x => typeof x === "string" && x.trim()) || "";
    const nativeField = (...keys) => {
      for (const key of keys) if (typeof sc[key] === "string") return sc[key];
      return undefined;
    };
    const ownBackup = ["spicychat-qol-own-bot-backup", "spicychat-qol-current-own-bot"].includes(qol.export_format);
    const availability = qol.field_availability && typeof qol.field_availability === "object" ? qol.field_availability : {};
    const unavailableFields = TEXT_FIELD_KEYS.filter(key => Object.hasOwn(availability, key) && availability[key] !== "available");
    const importNotes = [];
    const nativeTitle = nativeField("title", "tagline");
    const title = nativeTitle ?? pick("title", "tagline");
    const nativePersonality = nativeField("personality", "persona", "definition");
    const explicitPersonality = nativePersonality ?? [native, data, root].flatMap(source => [source?.personality, source?.persona, source?.definition]).find(value => typeof value === "string");
    const nativeDescription = nativeField("description");
    // Third-party character cards may use Description as the definition. Only
    // use it as Personality if no explicit Personality was supplied, never for
    // a QoL backup whose native field mapping is known or unverified.
    const genericDescription = pick("description");
    const personality = explicitPersonality ?? (ownBackup ? "" : genericDescription);
    let description = nativeDescription ?? (ownBackup || explicitPersonality === undefined || genericDescription === explicitPersonality ? "" : genericDescription);
    if (ownBackup && !Object.hasOwn(availability, "description")) {
      // Older bulk exports copied API description (public title) into this
      // slot. Equality alone cannot establish a distinct editor Description.
      if (nativeDescription === undefined || qol.export_format === "spicychat-qol-current-own-bot") {
        unavailableFields.push("description");
        if (nativeDescription) importNotes.push("Older bulk backup: Description may contain the public Title or outdated text. A separate Description was not verified, so it was left out. Create a fresh backup if needed.");
      }
    }
    // A claimed available field still needs a real string in its native slot.
    const nativeValues = {name: [native.name, data.name, root.name].find(value => typeof value === "string"), title: nativeTitle, description: nativeDescription,
      personality: nativePersonality, greeting: nativeField("greeting", "first_mes", "first_message"), scenario: nativeField("scenario"), exampleDialogues: nativeField("example_dialogues", "example_dialogue", "exampleDialogues", "mes_example", "dialogue")};
    if (ownBackup) for (const key of TEXT_FIELD_KEYS) {
      if (availability[key] === "available" && typeof nativeValues[key] !== "string") unavailableFields.push(key);
    }
    if (unavailableFields.includes("description")) description = "";
    const tags = sources.map(source=>source?.tags).find(value=>Array.isArray(value)&&value.length) || [];
    return {
      name: clean(pick("name"), 200), title: clean(title, 500),
      description: clean(description,12000),
      greeting: clean(nativeField("greeting", "first_mes", "first_message") ?? greeting,12000), personality: clean(personality,18000),
      scenario: clean(nativeField("scenario") ?? pick("scenario"),12000),
      exampleDialogues: clean(nativeField("example_dialogues","example_dialogue","exampleDialogues","mes_example","dialogue") ?? pick("example_dialogues","example_dialogue","exampleDialogues","mes_example","dialogue"),18000),
      unavailableFields: [...new Set(unavailableFields)],
      explicitEmptyFields: TEXT_FIELD_KEYS.filter(key => availability[key] === "available" && nativeValues[key] === ""),
      importNotes,
      image: clean(pick("image", "imageUrl", "image_url", "avatar_url", "avatarUrl"), 2048),
      visibility: clean(pick("visibility") || qol.visibility,80),
      tags: [...new Set(tags.map(tag=>typeof tag === "string" ? clean(tag,100) : clean(tag?.name || "",100)).filter(Boolean))].slice(0,12)
    };
  }

  // JSON backups and field-oriented text replacements both enter the same
  // review workflow. No imported file is uploaded or sent to SpicyChat.
  function parseBotReplacementText(raw) {
    const fields = {};
    const map = {
      "NAME": "name", "TITLE": "title", "BOT TITLE": "title",
      "DESCRIPTION": "description", "GREETING": "greeting", "FIRST MESSAGE": "greeting",
      "PERSONALITY": "personality", "PERSONALITY — PLIST": "personality",
      "PERSONALITY - PLIST": "personality", "PERSONALITY – PLIST": "personality",
      "SCENARIO": "scenario", "EXAMPLE DIALOGUE": "exampleDialogues",
      "EXAMPLE DIALOGUES": "exampleDialogues", "EXAMPLE CONVERSATION": "exampleDialogues",
      "BOT TAGS": "tags", "TAGS": "tags"
    };
    let current = "";
    const chunks = {};
    for (const line of String(raw || "").replace(/\r\n?/g, "\n").split("\n")) {
      const heading = line.trim().replace(/\s+/g, " ").toUpperCase();
      if (Object.prototype.hasOwnProperty.call(map, heading)) {
        current = map[heading];
        chunks[current] = [];
      } else if (current) {
        chunks[current].push(line);
      }
    }
    for (const [key, lines] of Object.entries(chunks)) {
      const value = clean(lines.join("\n"), MAX_IMPORT_ENTRY_SIZE);
      if (key === "tags") {
        fields.tags = [...new Set(value.split(/[,;\n]/).map(tag => clean(tag, 100)).filter(Boolean))].slice(0, 12);
      } else if (value) {
        fields[key] = clean(value, key === "name" ? 200 : key === "title" ? 500 : 18000);
      }
    }
    if (!fields.greeting && !fields.personality && !fields.scenario && !fields.exampleDialogues) {
      throw new Error("This text file has no recognized bot replacement fields.");
    }
    return fields;
  }

  function readBotJson(raw) {
    let payload;
    try { payload = JSON.parse(raw); }
    catch { throw new Error("That file is not valid bot JSON."); }
    const fields = importedBotFields(payload);
    if (!fields.greeting && !fields.personality && !fields.scenario && !fields.exampleDialogues) {
      throw new Error("The JSON does not contain supported bot content.");
    }
    return fields;
  }

  function botCandidate(filename, content) {
    const name = String(filename || "");
    if (/\.json$/i.test(name)) return { source: name, fields: readBotJson(content) };
    if (/\.txt$/i.test(name)) return { source: name, fields: parseBotReplacementText(content) };
    throw new Error("Choose a bot JSON or a labeled bot replacement TXT file.");
  }

  // Read ZIP central-directory entries only. We never write archive paths,
  // execute archive content, or fetch external resources. Bound all lengths.
  async function zipBotCandidates(file) {
    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    if (view.byteLength < 22) throw new Error("The ZIP file is incomplete.");
    let end = -1;
    for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) <= view.byteLength) {
        end = i; break;
      }
    }
    if (end < 0) throw new Error("Could not read the ZIP directory.");
    const count = view.getUint16(end + 10, true);
    let cursor = view.getUint32(end + 16, true);
    if (count > MAX_IMPORT_ARCHIVE_FILES || cursor === 0xffffffff) throw new Error("ZIP contains too many files or requires unsupported ZIP64.");
    const decoder = new TextDecoder("utf-8", { fatal: false });
    const matches = [];
    for (let index = 0; index < count; index++) {
      // Prevent long import previews from monopolizing the browser UI.
      if (index > 0 && index % 25 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) throw new Error("The ZIP directory is damaged.");
      const flags = view.getUint16(cursor + 8, true);
      const method = view.getUint16(cursor + 10, true);
      const size = view.getUint32(cursor + 20, true);
      const plainSize = view.getUint32(cursor + 24, true);
      const filenameLength = view.getUint16(cursor + 28, true);
      const extraLength = view.getUint16(cursor + 30, true);
      const commentLength = view.getUint16(cursor + 32, true);
      const offset = view.getUint32(cursor + 42, true);
      if (cursor + 46 + filenameLength + extraLength + commentLength > bytes.length) throw new Error("The ZIP directory is incomplete.");
      const filename = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + filenameLength));
      cursor += 46 + filenameLength + extraLength + commentLength;
      if (!/\.(json|txt)$/i.test(filename) || /(?:^|\/)(?:readme|__macosx)/i.test(filename) || /^lorebooks\//i.test(filename)) continue;
      if (/\.txt$/i.test(filename) && !/(?:bot|chatbot|character|replacement)/i.test(filename)) continue;
      if (flags & 1) continue; // encrypted entries cannot be read here
      if (![0, 8].includes(method) || size > MAX_IMPORT_ENTRY_SIZE || plainSize > MAX_IMPORT_ENTRY_SIZE) continue;
      if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) throw new Error("The ZIP has a damaged file entry.");
      const dataStart = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
      if (dataStart + size > bytes.length) throw new Error("The ZIP file content is incomplete.");
      const compressed = bytes.subarray(dataStart, dataStart + size);
      let decoded;
      if (method === 0) decoded = compressed;
      else {
        if (typeof DecompressionStream !== "function") throw new Error("ZIP decompression isn't supported in this browser. Extract the ZIP and select the bot TXT or JSON file.");
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        const pieces = [];
        let total = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > MAX_IMPORT_ENTRY_SIZE) throw new Error("A ZIP entry is too large to import.");
            pieces.push(part.value);
          }
        } finally { reader.releaseLock(); }
        decoded = new Uint8Array(total);
        let at = 0;
        for (const piece of pieces) { decoded.set(piece, at); at += piece.length; }
      }
      if (decoded.length !== plainSize) throw new Error("ZIP entry size does not match its directory.");
      try { matches.push(botCandidate(filename, decoder.decode(decoded))); }
      catch { /* Ignore unrelated JSON/text files in a mixed archive. */ }
    }
    if (!matches.length) throw new Error("No supported bot JSON or bot replacement TXT files were found in this ZIP.");
    return matches;
  }

  async function readBotImportFile(file) {
    if (!file) throw new Error("Choose an import file.");
    if (file.size > MAX_BOT_IMPORT_SIZE) throw new Error("The import file is larger than 16 MB.");
    if (/\.zip$/i.test(file.name)) return zipBotCandidates(file);
    if (!/\.(json|txt)$/i.test(file.name)) throw new Error("Supported formats are JSON, TXT and ZIP.");
    if (file.size > MAX_IMPORT_ENTRY_SIZE) throw new Error("The bot text/JSON file is too large.");
    return [botCandidate(file.name, await file.text())];
  }

  function importFieldValue(fields, key) {
    if (key === "tags") return Array.isArray(fields.tags) ? fields.tags.join(", ") : "";
    return String(fields[key] || "");
  }

  async function ensureImportAdvancedFields(selected) {
    if (!selected.some(key => ["scenario", "exampleDialogues"].includes(key))) return;
    const needed = selected.filter(key => ["scenario", "exampleDialogues"].includes(key));
    const before = resolveTextFields(editorForm());
    if (needed.every(key => before.fields.has(key))) return;
    if (needed.some(key => before.ambiguous.has(key))) return;
    const advanced = [...document.querySelectorAll("button")].find(node =>
      !node.closest(`#${PANEL_ID},#${IMPORT_DIALOG_ID}`) && clean(node.textContent, 100).toLowerCase() === "advanced");
    if (advanced && advanced.getAttribute("aria-expanded") !== "true") {
      advanced.click();
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  async function prepareBotCover(url, placeholder = false) {
    const initial = editorInfo();
    const form = editorForm();
    if (!initial || !form || editorReadOnlyState()) throw Error('Open an editable chatbot first.');
    const picker = DS.creationCoverPicker(form);
    if (!picker) throw Error('The native picture picker is not ready.');
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Picture download timed out.')), 20500);
      try { chrome.runtime.sendMessage({type:'DS_BOT_COVER_FETCH',url,placeholder}, result => {
        clearTimeout(timer);
        const error = chrome.runtime.lastError?.message;
        if (error || !result?.ok) reject(Error(error || result?.error || 'Picture unavailable.'));
        else resolve(result);
      }); } catch (error) { clearTimeout(timer); reject(error); }
    });
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(reply.dataUrl || '');
    if (!match) throw Error('Unsupported picture.');
    const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
    if (!bytes.length || bytes.length > 2*1024*1024) throw Error('Picture exceeds the 2 MB limit.');
    if (JSON.stringify(editorInfo()) !== JSON.stringify(initial) || editorForm() !== form || !picker.isConnected || editorReadOnlyState()) throw Error('The editor changed. Picture was not applied.');
    const file = new File([bytes], placeholder ? 'Change-Me.png' : 'imported-cover.' + (match[1] === 'image/jpeg' ? 'jpg' : match[1].split('/')[1]), {type: match[1]});
    try {
      return await DS.applyCreationCover(file, {
        scope: () => form.isConnected ? form : editorForm(),
        current: () => JSON.stringify(editorInfo()) === JSON.stringify(initial) && settings().enabled && !window.__DSQ_TAB_GATE__?.paused,
        feature: 'chatbot-cover'
      });
    } catch(error) {
      // Keep only the explicitly selected local temporary file for a manual
      // download, not arbitrary remote images or private backup data.
      if (placeholder) error.placeholderFile = file;
      throw error;
    }
  }

  async function applySelectedBotFields(fields, selected) {
    if (selected.some(key => fields.unavailableFields?.includes(key))) throw Error("Some selected fields were not verified in the backup. No fields filled.");
    const form = editorForm();
    if (!form) throw new Error("SpicyChat's bot form is not ready. Try again after it loads.");
    if (editorReadOnlyState()) throw new Error("This bot editor is read-only. Import was not applied.");
    const initialEditor = editorInfo();
    await ensureImportAdvancedFields(selected);
    if (JSON.stringify(editorInfo()) !== JSON.stringify(initialEditor)) throw Error("The chatbot editor changed during import. No fields filled.");
    const result = { filled: [], missing: [], tags: "", visibility: false, unchanged: [] };
    const keys = TEXT_FIELD_KEYS;
    const preflight = resolveTextFields(editorForm());
    const conflicts = keys.filter(key => selected.includes(key) && preflight.ambiguous.has(key));
    if (conflicts.length) throw Error(`Cannot safely identify ${conflicts.join(", ")}. No fields filled.`);
    const assertEditor = () => {
      if (JSON.stringify(editorInfo()) !== JSON.stringify(initialEditor) || !editorForm() || editorReadOnlyState()) throw Error("The chatbot editor changed during import. Review any fields already filled.");
    };
    for (const key of keys) {
      if (!selected.includes(key)) continue;
      assertEditor();
      const liveForm = editorForm();
      const resolved = resolveTextFields(liveForm);
      if (resolved.ambiguous.has(key)) throw Error(`Cannot safely identify ${key}. Review any fields already filled.`);
      const control = resolved.fields.get(key);
      if (!control || control.disabled || control.readOnly || control.getAttribute("aria-disabled") === "true") { result.missing.push(key); continue; }
      const value = importFieldValue(fields, key);
      if (String(control.value || "") === value) { result.unchanged.push(key); continue; }
      if (setNativeFormValue(control, value)) {
        const live = editorForm();
        if (live && directField(key,live)?.value === value) result.filled.push(key);
        else result.missing.push(key);
      }
      else result.missing.push(key);
    }
    assertEditor();
    if (selected.includes("visibility")) result.visibility = await applyImportedVisibility(fields.visibility);
    if (selected.includes("tags") && fields.tags?.length) {
      await DS.optionalModuleLoader?.ensure?.("creation-bulk-input");
      for (let i = 0; i < 12 && typeof DS.insertChatbotTagsFromList !== "function"; i++)
        await new Promise(resolve => setTimeout(resolve, 100));
      assertEditor();
      const existingTags = new Set(selectedTags().split(",").map(tag => tag.trim().toLowerCase()).filter(Boolean));
      const missingTags = fields.tags.filter(tag => !existingTags.has(tag.toLowerCase()));
      result.tags = !missingTags.length ? "All imported tags were already selected"
        : typeof DS.insertChatbotTagsFromList === "function"
          ? await DS.insertChatbotTagsFromList(missingTags)
          : "Tag picker isn't ready; tags were not imported.";
    }
    if (selected.includes('image')) {
      try { if (JSON.stringify(editorInfo()) !== JSON.stringify(initialEditor)) throw Error('The editor changed.'); await prepareBotCover(fields.image); result.picture = 'Native picture preview or crop editor detected; finish upload and review before saving'; }
      catch (error) { result.picture = 'Picture not prepared: ' + error.message; }
    }
    assertEditor();
    const finalFields = resolveTextFields(editorForm()).fields;
    for (const key of [...result.filled, ...result.unchanged]) {
      if (finalFields.get(key)?.value !== importFieldValue(fields, key)) {
        result.filled = result.filled.filter(k => k !== key);
        result.unchanged = result.unchanged.filter(k => k !== key);
        if (!result.missing.includes(key)) result.missing.push(key);
      }
    }
    return result;
  }

  function openBotImportPreview(candidates, contextGuard = null, localOperationId = null) {
    document.getElementById(IMPORT_DIALOG_ID)?.remove();
    const previewEditor = JSON.stringify(editorInfo());
    const overlay = document.createElement("div");
    overlay.id = IMPORT_DIALOG_ID;
    overlay.setAttribute("role", "presentation");
    const dialog = document.createElement("section");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Review imported bot fields");
    const heading = document.createElement("h2");
    heading.textContent = "Review bot import";
    const explanation = document.createElement("p");
    explanation.textContent = "Select fields to fill in the current bot editor. Nothing is saved or published automatically. Images and Lorebooks are never replaced.";
    const chooser = document.createElement("select");
    chooser.setAttribute("aria-label", "Bot file in archive");
    candidates.forEach((candidate, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = candidate.source;
      chooser.appendChild(option);
    });
    if (candidates.length < 2) chooser.hidden = true;
    const warning = document.createElement("p");
    warning.className = "ds-bot-import-warning";
    const fieldsHost = document.createElement("div");
    fieldsHost.className = "ds-bot-import-fields";
    const resultText = document.createElement("p");
    resultText.setAttribute("role", "status");
    const footer = document.createElement("div");
    footer.className = "ds-bot-import-footer";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.textContent = "Fill selected fields";
    apply.className = "ds-bot-import-apply";
    footer.append(cancel, apply);
    dialog.append(heading, explanation, chooser, warning, fieldsHost, resultText, footer);
    overlay.append(dialog);
    document.body.append(overlay);
    let preparationStarted = false;
    const close = () => {
      if (!preparationStarted && contextGuard && localOperationId) try {
        DS.emitSctInspectorEvent?.({phase:'interruption',action:'import',creationType:'chatbot',outcome:'pending',reason:'cancelled',correlation:{operationId:localOperationId}});
      } catch {}
      overlay.remove();
    };
    cancel.addEventListener("click", close);
    overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
    overlay.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    function renderCandidate() {
      fieldsHost.replaceChildren();
      resultText.textContent = "";
      const candidate = candidates[Number(chooser.value) || 0];
      const current = captureTextFields();
      const editorName = clean(current.name, 200);
      const fileName = clean(candidate.fields.name, 200);
      const notices = [...(candidate.fields.importNotes || [])];
      if (editorInfo()?.mode === "edit" && editorName && fileName && editorName.toLowerCase() !== fileName.toLowerCase()) notices.unshift(`This file names “${fileName}”, but you're editing “${editorName}”. Verify the bot before applying.`);
      if (candidate.fields.unavailableFields?.length) notices.push(`Not verified in backup (not imported): ${candidate.fields.unavailableFields.join(", ")}.`);
      warning.textContent = notices.join(" ");
      const labels = {
        name: "Name", title: "Title", description: "Description", greeting: "Greeting",
        personality: "Personality", scenario: "Scenario", exampleDialogues: "Example dialogue",
        tags: "Add tags (keeps existing tags)", visibility: "Visibility (optional)", image: "Picture URL (optional; native uploader)"
      };
      for (const key of Object.keys(labels)) {
        const value = importFieldValue(candidate.fields, key);
        if (candidate.fields.unavailableFields?.includes(key)) continue;
        const explicitEmpty = !value && candidate.fields.explicitEmptyFields?.includes(key);
        if (!value && !explicitEmpty) continue;
        // A generic Description is never routed to the public title or Persona.
        // Don't offer a separate Description if the current editor has none.
        if (key === "description" && !directField("description")) {
          warning.textContent += " This editor has no verified separate Description field; it will not be imported.";
          continue;
        }
        const item = document.createElement("div");
        item.className = "ds-bot-import-field";
        const label = document.createElement("label");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = key;
        check.checked = !explicitEmpty && !contextGuard && key !== "visibility" && key !== "image" && !(key === "name" && editorInfo()?.mode === "edit" && current.name && current.name.toLowerCase() !== value.toLowerCase());
        const before = key === "tags" ? selectedTags() : String(current[key] || "");
        const compareText = key === "tags" ? "add without removing current tags" : value === before ? "unchanged" : explicitEmpty ? "will clear existing text if selected" : before ? "will replace existing text" : "will fill empty field";
        label.append(check, document.createTextNode(` ${labels[key]} · ${value.length.toLocaleString()} chars · ${compareText}`));
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Preview imported text";
        if (key !== "tags" && before && before !== value) {
          const currentText = document.createElement("pre");
          currentText.textContent = `Current: ${before.length > 500 ? `${before.slice(0, 500)}…` : before}`;
          details.append(summary, currentText);
        }
        const preview = document.createElement("pre");
        preview.textContent = value.length > 1500 ? `${value.slice(0, 1500)}\n… (${value.length} characters total)` : value;
        if (!summary.parentElement) details.append(summary);
        details.append(preview);
        item.append(label, details);
        fieldsHost.append(item);
      }
      apply.disabled = !fieldsHost.querySelector('input[type="checkbox"]');
    }
    chooser.addEventListener("change", renderCandidate);
    apply.addEventListener("click", async () => {
      const selected = [...fieldsHost.querySelectorAll('input[type="checkbox"]:checked')].map(node => node.value);
      if (!selected.length) { resultText.textContent = "Select at least one field."; return; }
      if (editorReadOnlyState()) { resultText.textContent = "This editor is read-only; nothing was changed."; return; }
      apply.disabled = true;
      cancel.disabled = true;
      preparationStarted = true;
      try {
        if(contextGuard)await contextGuard();
        if (JSON.stringify(editorInfo()) !== previewEditor || !overlay.isConnected) throw Error("The editor changed. Reopen the import preview.");
        const info = editorInfo();
        if (info?.mode === "edit" && info.id) {
          const backedUp = await saveOwnBackup("Before bot import", { manual: true, label: "Before bot import" });
          if (!backedUp) throw new Error("Could not create a safety backup of this bot. Import cancelled.");
        }
        if(contextGuard)await contextGuard();
        if (JSON.stringify(editorInfo()) !== previewEditor || !overlay.isConnected) throw Error("The editor changed. Reopen the import preview.");
        const diagnosticOperation = contextGuard && DS.emitSctInspectorEvent && globalThis.crypto?.randomUUID ? (localOperationId || crypto.randomUUID()) : null;
        if(diagnosticOperation)try{DS.emitSctInspectorEvent({phase:'attempt',action:'import',creationType:'chatbot',outcome:'pending',correlation:{operationId:diagnosticOperation,...(info?.id?{nativeCreationId:info.id}:{})}});}catch{}
        const result = await applySelectedBotFields(candidates[Number(chooser.value) || 0].fields, selected);
        if(diagnosticOperation)try{DS.emitSctInspectorEvent({phase:'observation',action:'import',creationType:'chatbot',outcome:'native-ui-observed',counts:{processed:selected.length,observed:result.filled.length+result.unchanged.length},correlation:{operationId:diagnosticOperation,...(info?.id?{nativeCreationId:info.id}:{})}});}catch{}
        const parts = [];
        if (result.filled.length) parts.push(`${result.filled.length} field(s) filled`);
        if (result.unchanged.length) parts.push(`${result.unchanged.length} unchanged`);
        if (result.missing.length) parts.push(`Could not verify ${result.missing.join(", ")}; check these fields manually`);
        if (result.tags) parts.push(result.tags);
        if (result.picture) parts.push(result.picture);
        if (selected.includes("visibility")) parts.push(result.visibility ? "Visibility selected" : "Visibility not changed");
        const message = `${parts.join(" · ") || "No fields changed"}. Review everything and use SpicyChat's own Save button.`;
        setStatus(message);
        resultText.textContent = message;
        await refreshPanelStatus(message);
        apply.textContent = result.missing.length || result.picture?.startsWith("Picture not prepared:") ? "Review import results" : "Applied to editor";
      } catch (error) {
        if(contextGuard&&localOperationId)try{DS.emitSctInspectorEvent?.({phase:'failure',action:'import',creationType:'chatbot',outcome:'reported-failure',correlation:{operationId:localOperationId}});}catch{}
        resultText.textContent = `Import stopped: ${error?.message || String(error)}`;
        apply.disabled = false;
      } finally { cancel.disabled = false; }
    });
    renderCandidate();
    cancel.focus({ preventScroll: true });
  }

  async function applyImportedVisibility(value) {
    const wanted = clean(value, 80).toLowerCase();
    if (!wanted) return false;
    const normalized = wanted === "hidden" ? "unlisted" : wanted;
    if (!["public", "private", "unlisted"].includes(normalized)) return false;
    const candidates = [...document.querySelectorAll("button[aria-labelledby]")];
    const button = candidates.find(node => clean(node.getAttribute("aria-labelledby"), 80).toLowerCase() === normalized);
    if (!button) return false;
    if (typeof DS.realClick === "function") DS.realClick(button); else button.click();
    await DS.sleep?.(80);
    return true;
  }


  function buildPanel(form) {
    ensureStyle();
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.dataset.dsBotBackup = "1";

    const copy = document.createElement("div");
    copy.className = "ds-bot-backup-copy";
    const title = document.createElement("strong");
    title.textContent = "QoL Bot Backup";
    const status = document.createElement("small");
    status.dataset.role = "status";
    const info = editorInfo();
    status.textContent = "Checking local backup…";
    copy.append(title, status);

    const actions = document.createElement("div");
    actions.className = "ds-bot-backup-actions";

    // Import is available on Create and Edit; existing bots are only modified
    // in the native editor after a field-by-field review and safety checkpoint.
    const importInput = document.createElement("input");
    importInput.type = "file";
    importInput.accept = ".json,.txt,.zip,application/json,text/plain,application/zip";
    importInput.hidden = true;
    importInput.dataset.dsBotJsonImport = "1";
    const importButton = document.createElement("button");
    importButton.type = "button";
    importButton.textContent = "Import bot";
    importButton.title = "Review and fill bot fields from Character Card/QoL JSON, labeled replacement TXT, or a ZIP containing those files. No automatic Save.";
    importButton.addEventListener("click", () => importInput.click());
    importInput.addEventListener("change", async () => {
      const file = importInput.files?.[0] || null;
      const fileEditor = JSON.stringify(editorInfo());
      importInput.value = "";
      if (!file) return;
      importButton.disabled = true;
      setStatus("Reading bot import file…");
      try {
        const candidates = await readBotImportFile(file);
        if (JSON.stringify(editorInfo()) !== fileEditor || !panel.isConnected) throw Error("The editor changed while reading the file. Choose it again.");
        openBotImportPreview(candidates);
        setStatus(`Ready to preview ${candidates.length} bot file${candidates.length === 1 ? "" : "s"}.`);
      } catch (error) {
        setStatus(`Import failed: ${error?.message || String(error)}`);
      } finally { importButton.disabled = false; }
    });
    actions.append(importButton, importInput);
    const coverButton = document.createElement('button');
    coverButton.type = 'button'; coverButton.textContent = 'Picture from URL';
    const placeholderButton = document.createElement('button');
    placeholderButton.type = 'button'; placeholderButton.textContent = 'Use Change Me picture';
    const downloadButton = document.createElement('button');
    downloadButton.type = 'button'; downloadButton.textContent = 'Download Change Me PNG';
    downloadButton.hidden = true;
    downloadButton.style.display = 'none';
    let pendingPlaceholder = null;
    downloadButton.addEventListener('click', () => {
      if (!pendingPlaceholder) return;
      const url = URL.createObjectURL(pendingPlaceholder);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'Change-Me.png'; anchor.rel = 'noopener';
      document.body.append(anchor);
      try { anchor.click(); setStatus('Download requested. Choose Change-Me.png in SpicyChat’s native Upload picker.'); }
      finally { anchor.remove(); setTimeout(()=>URL.revokeObjectURL(url),60000); }
    });
    const applyPicture = async choice => {
      if (DS.creationCoverBusy?.()) return;
      coverButton.disabled = placeholderButton.disabled = true;
      downloadButton.hidden = true; downloadButton.style.display = 'none'; pendingPlaceholder = null;
      setStatus('Waiting for SpicyChat’s image editor…');
      try {
        const stage = await prepareBotCover(choice.url, choice.placeholder);
        setStatus(stage === 'new-preview' ? 'New native picture preview detected. Review before saving.' : 'Native crop editor detected. Finish the upload before saving.');
      } catch(error) {
        setStatus(error.message);
        if (error.placeholderFile) {
          pendingPlaceholder = error.placeholderFile;
          downloadButton.hidden = false; downloadButton.style.display = '';
        }
      } finally { coverButton.disabled = placeholderButton.disabled = false; }
    };
    coverButton.addEventListener('click', () => {
      const choice = DS.promptCreationPicture();
      if (choice !== null) void applyPicture(choice);
    });
    placeholderButton.addEventListener('click', () => { void applyPicture({url:'',placeholder:true}); });
    actions.append(coverButton, placeholderButton, downloadButton);

    if (editorInfo()?.mode === "edit") {
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "Save backup now";
      save.addEventListener("click", async () => {
        save.disabled = true;
        setStatus("Saving local bot backup…");
        const ok = await saveOwnBackup("Manual own-bot backup", { manual: true, label: "Manual backup" });
        await refreshPanelStatus(ok ? "Manual backup saved locally. Refreshing backup status…" : "Could not save a manual backup yet.");
        if (ok) await refreshPanelStatus();
        save.disabled = false;
      });
      actions.appendChild(save);
    }

    const exportButton = document.createElement("button");
    exportButton.type = "button";
    exportButton.textContent = "Export bot JSON";
    exportButton.addEventListener("click", () => {
      const profile = captureProfile();
      if (!profile) return setStatus("Export stopped: required chatbot fields are not ready or cannot be identified safely.");
      if (profile.tagCaptureIncomplete) {
        return setStatus(`Export stopped: SpicyChat shows ${profile.expectedTagCount ?? "an unknown number of"} selected tag(s), but QoL could read ${profile.capturedTagCount}. Reopen Tags and try again; no incomplete JSON was downloaded.`);
      }
      const payload = portableJson(profile);
      downloadJson(payload, `${safeFilename(profile.fields.name)}-spicychat-backup.json`);
      const unavailable = ["scenario", "exampleDialogues"].filter(key => !profile.present.includes(key));
      setStatus(unavailable.length ? `JSON downloaded. ${unavailable.join(", ")} not verified; open Advanced and export again if needed.` : "Importable Character Card v2 JSON downloaded.");
    });
    actions.appendChild(exportButton);

    if (info?.mode === "edit" && info.id) {
      const history = document.createElement("button");
      history.type = "button";
      history.textContent = "Version history";
      history.addEventListener("click", () => openBackupHistory(info));
      actions.appendChild(history);
    }

    panel.append(copy, actions);
    // Keep the controls inside the actual chatbot editor card. Never fall back
    // to body/root placement, which can turn this tiny helper into a full-width
    // page banner while React is still mounting.
    if (!form?.parentElement) return null;
    form.parentElement.insertBefore(panel, form);
    refreshPanelStatus().catch(() => {});
    return panel;
  }

  function onEditorInput(event) {
    if (!activeForm || !activeForm.contains(event.target) || DS.isNativeEditorAttachmentTarget?.(event.target)) return;
    scheduleOwnBackup();
  }

  function installListeners() {
    if (listenersInstalled) return;
    listenersInstalled = true;
    document.addEventListener("input", onEditorInput, true);
    document.addEventListener("change", onEditorInput, true);
  }

  function removeListeners() {
    if (!listenersInstalled) return;
    listenersInstalled = false;
    document.removeEventListener("input", onEditorInput, true);
    document.removeEventListener("change", onEditorInput, true);
  }

  function cleanup() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    removeListeners();
    document.getElementById(PANEL_ID)?.remove();
    document.getElementById(IMPORT_DIALOG_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    activeForm = null;
    lastSavedSignature = "";
    lastPanelAutoState = null;
    DS.state.botBackupWasActive = false;
  }

  DS.applyBotBackupTools = function applyBotBackupTools() {
    const cfg = settings();
    const info = editorInfo();
    const isExportWorker = new URLSearchParams(location.search).get("dsQolBotBackupWorker") === "1";
    const shouldShow = !!(cfg.enabled && cfg.botBackupToolsEnabled && info && !isExportWorker);
    if (!shouldShow) {
      if (DS.state.botBackupWasActive || document.getElementById(PANEL_ID)) cleanup();
      return;
    }

    const form = editorForm();
    if (!form) return;
    DS.state.botBackupWasActive = true;
    activeForm = form;

    const readOnly = editorReadOnlyState();
    if (cfg.botArchiveOwnEditorBackups && !readOnly) installListeners();
    else {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      removeListeners();
    }

    if (!document.getElementById(PANEL_ID)) buildPanel(form);
    if (lastPanelAutoState !== !!cfg.botArchiveOwnEditorBackups) refreshPanelStatus().catch(() => {});

    // Automatic backups are opt-in. Manual Save/Export/Version history stay
    // available on every supported edit page. Meaningful bot versions are
    // stored separately from rotating safety revisions/manual checkpoints. A
    // read-only editor only establishes a baseline so native rerenders cannot
    // create fake automatic revisions.
    if (cfg.botArchiveOwnEditorBackups && info.mode === "edit" && info.id && !lastSavedSignature) {
      if (readOnly) {
        lastSavedSignature = signature(captureProfile());
      } else {
        setTimeout(async () => {
          const saved = await saveOwnBackup("Own bot editor opened").catch(() => false);
          if (saved) refreshPanelStatus().catch(() => {});
        }, 900);
      }
    }
  };

  // Live, read-only capture for My Creations bulk export. A fetched HTML shell
  // is never accepted as evidence that the React editor has current values.
  // This helper only reads hydrated controls. It never saves or publishes.
  async function captureCurrentEditorForExport(message) {
    const wanted = clean(message?.id, 200).toLowerCase();
    const actual = editorInfo();
    const params = new URLSearchParams(location.search);
    if (params.get("dsQolBotBackupWorker") !== "1" || !wanted || actual?.mode !== "edit" ||
        actual.id.toLowerCase() !== wanted) {
      return { ok: false, retryable: true, error: "Bot export helper is still navigating to the requested editor." };
    }
    const startedAt = Date.now();
    let conflicting = [];
    while (Date.now() - startedAt < 26000) {
      const now = editorInfo();
      if (now?.id?.toLowerCase() !== wanted) {
        return { ok: false, retryable: true, error: "Editor navigated during capture." };
      }
      const selection = editorForm({allowAmbiguous:true,withResolution:true});
      if (selection) {
        const {form,resolved}=selection;
        if (resolved.ambiguous.size) {
          // React may temporarily retain duplicate controls while mounting.
          // Wait for the existing hydration deadline; never choose a value
          // from genuinely conflicting controls, even if their text agrees.
          conflicting = [...resolved.ambiguous].sort();
          await new Promise(resolve => setTimeout(resolve, 200));
          continue;
        }
        conflicting = [];
        const nameControl = resolved.fields.get("name");
        const greetingControl = resolved.fields.get("greeting");
        const personaControl = resolved.fields.get("personality");
        // Only capture after actual creator-controlled fields hydrate, not the
        // blank app shell or pre-hydration placeholder inputs.
        if (nameControl && resolved.fields.has("title") && greetingControl && personaControl && clean(nameControl.value, 300)) {
          // All fields and tag coverage are checked against the same freshly
          // resolved form in a single synchronous snapshot (no stale cache).
          const profile = captureProfile(selection,true);
          const stable = editorInfo();
          if (!profile || stable?.id?.toLowerCase() !== wanted) {
            return { ok: false, retryable: true, error: "Editor changed while reading values." };
          }
          if (profile.tagCaptureIncomplete) {
            return { ok: false, error: `Selected tags could not be verified (${profile.capturedTagCount}/${profile.expectedTagCount ?? "?"}).` };
          }
          const present = Object.fromEntries(TEXT_FIELD_KEYS.map(key => [key, profile.present.includes(key)]));
          if (!present.name || !present.greeting || !present.personality) {
            return { ok: false, retryable: true, error: "Creator definition controls are still loading." };
          }
          return {
            ok: true, id: wanted, source: "current-rendered-owner-editor",
            fields: profile.fields, present,
            tagCount: profile.expectedTagCount,
            workerHeapBytes: Number.isFinite(performance.memory?.usedJSHeapSize) ? performance.memory.usedJSHeapSize : null,
            capturedAt: Date.now()
          };
        }
      }
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    return { ok: false, error: conflicting.length ? `Creator fields have conflicting identifiers (${conflicting.join(", ")}); this bot was skipped.` : "Bot editor did not hydrate its name, title, greeting and personality fields." };
  }

  try {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== "DS_BOT_EXPORT_RUN") return false;
      captureCurrentEditorForExport(message)
        .then(sendResponse)
        .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
      return true;
    });
  } catch {}

  DS.resolveOwnBotTextFields = resolveTextFields;
  DS.captureCreatorToolsBot = () => {
    const form=editorForm(),info=editorInfo();if(!form||!info)throw Error('Wait for the native chatbot editor to load.');
    activeForm=form;const profile=captureProfile();if(!profile||profile.tagCaptureIncomplete)throw Error('Bot fields or tags are not fully available.');
    const fields={};for(const [key,el] of resolveTextFields(form).fields)fields[key]=el.value;
    if(!String(fields.name||'').trim())throw Error('Wait for the native chatbot editor to load.');
    fields.tags=profile.fields.tags.split(',').map(x=>x.trim()).filter(Boolean);if(profile.fields.image)fields.image=profile.fields.image;if(profile.fields.visibility)fields.visibility=profile.fields.visibility;
    const groups=form.querySelector('input[data-testid="CharacterFormAdvanced-AllowInGroupsSwitch-Input"]');
    if(groups && groups.type==='checkbox')fields.allowInGroups=groups.checked;
    return {nativeId:info.id||null,content:fields,coverage:Object.fromEntries([...BACKUP_FIELD_KEYS,'allowInGroups','personalityVisibility','lorebookAttachments','rulebookAttachments','voiceAssociation'].map(k=>[k,Object.hasOwn(fields,k)?'available':'unverified']))};
  };
  DS.previewCreatorToolsBot = (payload, guard, localOperationId) => openBotImportPreview([{source:'Creator Tools reviewed package',fields:importedBotFields(payload)}],guard,localOperationId);
  DS.removeBotBackupTools = cleanup;
})();

}
