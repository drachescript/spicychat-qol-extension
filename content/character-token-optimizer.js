// Optional creator-only token review. Loaded on demand, does no analysis until clicked.
// No editor text leaves the page. Public guide downloads require a user action.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const BUTTON_ID = "ds-character-token-optimizer-open";
  const MODAL_ID = "ds-character-token-optimizer-dialog";
  const STYLE_ID = "ds-character-token-optimizer-style";
  const NATIVE_EDITOR_SHELL = ".markdownFormField,[data-testid$='-MarkdownField'],.markdownFormField-box,.chatV2MarkdownTextarea";
  const MAX_CHARS = 120000;
  const LABELS = Object.freeze({
    description: "Description / public title",
    greeting: "Greeting",
    personality: "Personality / definition",
    scenario: "Scenario",
    examples: "Example dialogue",
    alternate: "Alternate greeting",
    highlights: "Persona Highlights",
    loreContent: "Lorebook entry content"
  });
  const EDITOR_ROUTE = /^\/(?:[a-z]{2}\/)?chatbot\/(?:create(?:\/[^/?#]+)?|edit\/[^/?#]+|[^/?#]+\/edit)(?:\/|$)/i;
  let mountedTarget = null;

  function isPersonaEditor() { return /^\/personas?\/(?:create|edit)(?:\/|$)/i.test(DS.normalizedRoutePath?.() || location.pathname); }
  function isLoreEditor() { return !!DS.getPageState?.().isLorebookEditor; }
  function isEditor() { return EDITOR_ROUTE.test(location.pathname) || !!DS.getPageState?.().isBotEditor || isPersonaEditor() || isLoreEditor(); }
  function isEditable(node) {
    if (!node || node.disabled || node.readOnly || !(node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement)) return false;
    if (node.closest(`#${MODAL_ID},[data-ds-owned='1'],#ds-qol-panel,.ds-bot-editor-snippets,[role='search'],[aria-hidden='true'],[hidden]`) || node.getAttribute("data-testid") === "MarkdownTextarea-AutosizeMeasure") return false;
    if (node instanceof HTMLInputElement && !["text", ""].includes(String(node.type || "").toLowerCase())) return false;
    return true;
  }
  function fieldLabel(node) {
    if (isPersonaEditor()) return node.matches("textarea[data-testid='PersonaForm-HighlightsInput'],textarea[name='highlights'],textarea[name='highlight'],textarea[name='description']") ? "highlights" : "";
    if (isLoreEditor()) return node.matches("textarea[name='content'],textarea[data-testid*='EntryContent' i], [data-field-name='content'] textarea") ? "loreContent" : "";
    const name = [node.name, node.id, node.getAttribute("data-field-name"), node.getAttribute("aria-label"),
      node.getAttribute("data-testid"), node.closest("[data-field-name]")?.getAttribute("data-field-name")]
      .filter(Boolean).join(" ");
    const label = node.id ? document.querySelector(`label[for="${CSS.escape(node.id)}"]`)?.textContent : "";
    const combined = `${name} ${String(label || "").slice(0, 120)}`.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
    if (/\b(search|tag search|image|avatar|website|keyword|feedback|report)\b/.test(combined)) return "";
    if (/(?:alternate|alternative|additional)[\s_-]*(?:greeting|first[\s_-]*message)|greetings?\s*\[\d+\]/.test(combined)) return "alternate";
    if (node.name === "dialogue" || /\b(example[\s_-]*dialogue|example[\s_-]*conversation|mes[\s_-]*example|exampledialogues?|examples?)\b/.test(combined)) return "examples";
    if (/\b(greeting|first[\s_-]*mes(?:sage)?|initial[\s_-]*message|firstmessage)\b/.test(combined)) return "greeting";
    if (/\b(personality|definition|persona|character[\s_-]*details|system[\s_-]*prompt)\b/.test(combined)) return "personality";
    if (/\bscenario\b/.test(combined)) return "scenario";
    if (node.name === "title" || /\b(description|tagline|public[\s_-]*title)\b/.test(combined)) return "description";
    return "";
  }
  function nativeCount(control, value) {
    const limit = Number(control.maxLength);
    // Keep the search local to this input; never pick up another field's counter.
    for (let host = control.parentElement, depth = 0; host && depth < 4; host = host.parentElement, depth++) {
      if (host.querySelectorAll("textarea:not([aria-hidden='true']),input[type='text']").length > 1) break;
      const match = String(host.textContent || "").match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)\s*characters?\s*\|\s*(\d[\d,]*)\s*tokens?\b/i);
      if (!match) continue;
      const [count, max, tokens] = match.slice(1).map(x => Number(x.replace(/,/g,"")));
      if (count === value.length && (limit <= 0 || max === limit) && Number.isSafeInteger(tokens)) return tokens;
    }
    return null;
  }
  function collectFields(root = document) {
    const fields = [];
    const seen = new Set();
    for (const control of root.querySelectorAll("textarea,input[type='text'],input:not([type])")) {
      if (!isEditable(control)) continue;
      const type = fieldLabel(control);
      if (!type) continue;
      // One main instance per field, but preserve multiple alternate greetings.
      if (type !== "alternate" && type !== "loreContent" && seen.has(type)) continue;
      seen.add(type);
      const value = String(control.value ?? "");
      fields.push({ key: type, label: type === "alternate" ? `${LABELS.alternate} ${fields.filter(f => f.key === "alternate").length + 1}` : LABELS[type], control, value, nativeTokens: nativeCount(control,value) });
    }
    return fields;
  }
  // Approximation only; models, native editor counters and tokenizer versions differ.
  function estimate(text) {
    const source = String(text || "");
    if (!source.trim()) return 0;
    const parts = source.match(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
    const pieceEstimate = parts.reduce((sum, part) => sum + (/^[\p{L}\p{N}_]+$/u.test(part) ? Math.max(1, part.length / 4.2) : .55), 0);
    return Math.max(1, Math.round((source.length / 4 + pieceEstimate) / 2));
  }
  function placeholders(text) { return (String(text).match(/\{\{[^{}\n]{1,120}\}\}/g) || []).sort().join("\u0000"); }
  function protectedEqual(before, after) { return placeholders(before) === placeholders(after); }
  function plistLike(text) { return /^\s*\[\s*[\p{L}][\p{L}\p{N}_ /-]{0,40}\s*[:(]/u.test(text) && /\]\s*$/u.test(text); }
  function reviewSignature(text) {
    // Preserve literal placeholders, all numbers and explicit negative markers for hand edits.
    const s = String(text);
    return JSON.stringify([placeholders(s),(s.match(/\{(?:user|char)\}/gi)||[]).sort(),(s.match(/\d+(?:[.,]\d+)*/g)||[]).sort(),(s.toLowerCase().match(/\b(?:not|never|no|cannot|without|mustn't|don't|doesn't|can't|won't)\b/g)||[]).sort()]);
  }
  function formatType(text) { return plistLike(text) ? "PList" : /^\s*\{[\s\S]*\}\s*$/.test(text) ? "Structured / JSON-like" : /<START>|\{\{(?:user|char)\}\}\s*:/i.test(text) ? "Dialogue" : "Prose / mixed"; }
  function suggestion(field, title, detail, after, kind) {
    if (after === field.value || reviewSignature(field.value) !== reviewSignature(after)) return null;
    return {
      field, title, detail, kind,
      before: field.value, after,
      beforeTokens: estimate(field.value), afterTokens: estimate(after),
      saving: Math.max(0, estimate(field.value) - estimate(after))
    };
  }
  function findSuggestions(fields) {
    const suggestions = [], warnings = [];
    for (const field of fields) {
      if (field.value.length > MAX_CHARS) {
        warnings.push(`${field.label}: very large field; skipped optimization analysis to protect responsiveness.`);
        continue;
      }
      // Whitespace-only changes keep meaningful line breaks, indentation and dialogue intact.
      const whitespace = field.value.replace(/[ \t]+(?=\r?\n|$)/gm, "").replace(/(?:\r?\n){4,}/g, "\n\n\n");
      const fixSpacing = suggestion(field, `Remove excess blank lines / trailing spaces`,
        `Whitespace-only cleanup in ${field.label}. Review line layout before applying.`, whitespace, "whitespace");
      if (fixSpacing) suggestions.push(fixSpacing);

      // Only recommend exact repeated lines in factual/editor-definition fields.
      // Greeting and example dialogue intentionally repeat lines for RP pacing.
      if (!["personality", "scenario", "description", "highlights", "loreContent"].includes(field.key)) continue;
      if (plistLike(field.value)) {
        const names = [...field.value.matchAll(/(?:^|[\n;])\s*\[?([\p{L}][\p{L}\p{N}_ /-]{1,40})\s*[:(]/gu)].map(m=>m[1].trim().toLowerCase());
        if (new Set(names).size !== names.length) warnings.push(`${field.label}: repeated PList attribute headings; review for intentional sections and conflicts.`);
        // Never rewrite a PList's values or delimiters just to save tokens.
        warnings.push(`${field.label}: PList detected. Review overlapping attributes and move only nonessential, trigger-dependent world details into Lorebooks.`);
      }
      const lines = field.value.split(/\r?\n/);
      if (lines.length > 3500) continue;
      if (/```|~~~/.test(field.value)) continue;
      const seen = new Set(), isPList = plistLike(field.value);
      let removed = 0;
      const cleaned = lines.filter(line => {
        const normalized = line.trim();
        if (normalized.length < 44 || /[{}]|\d|\b(?:not|never|no|without|cannot)\b/i.test(normalized) || /^```/.test(normalized) || isPList) return true;
        if (seen.has(normalized)) { removed++; return false; }
        seen.add(normalized); return true;
      }).join(field.value.includes("\r\n") ? "\r\n" : "\n");
      if (removed) {
        const duplicate = suggestion(field, `Remove ${removed} identical repeated line${removed === 1 ? "" : "s"}`,
          `Exact duplicates only, within ${field.label}. Character facts are not reworded. Check whether repetition was intentional.`, cleaned, "duplicate-lines");
        if (duplicate) suggestions.push(duplicate);
      }
    }
    // Exact large cross-field overlaps are warnings, not automatic transformations.
    const longFields = fields.filter(f => f.value.trim().length > 230 && f.value.length <= MAX_CHARS).slice(0,24);
    for (let i = 0; i < longFields.length; i++) for (let j = i + 1; j < longFields.length; j++) {
      const a = longFields[i], b = longFields[j], x = a.value.trim(), y = b.value.trim();
      if (x.length > 230 && y.length > 230 && (x.includes(y) || y.includes(x))) {
        warnings.push(`${a.label} and ${b.label} contain a repeated block. Review the overlap manually; QoL won't remove facts across fields.`);
      }
    }
    const factual = fields.filter(f=>["personality","scenario","highlights","loreContent"].includes(f.key) && f.value.length <= MAX_CHARS).slice(0,24);
    const sentenceSet = value => new Set(value.split(/\r?\n|(?<=[.!?])\s+/).map(s=>s.trim().replace(/\s+/g," ").toLowerCase()).filter(s=>s.length>=45).slice(0,2000));
    const sets = factual.map(f=>sentenceSet(f.value));
    for (let i=0;i<factual.length;i++) for(let j=i+1;j<factual.length;j++) {
      const overlap = [...sets[i]].filter(s=>sets[j].has(s));
      if(overlap.length) warnings.push(`${factual[i].label} and ${factual[j].label}: ${overlap.length} repeated sentence/line(s); compare both before moving or deleting anything.`);
    }
    if (isPersonaEditor() && document.querySelector('[data-testid="PersonaForm-LorebookSection-BudgetCaption"]')) warnings.push("The native Persona Lorebook budget caption is present. Lorebook entries may be selected dynamically; a shared versus separate budget is not confirmed.");
    if (fields.some(f => f.key === "personality" && (f.nativeTokens ?? estimate(f.value)) > 2000))
      warnings.push("The Personality / definition is long. Consider shortening repeated instructions manually, but preserve character facts and relationships.");
    return { suggestions: suggestions.slice(0, 50), warnings: warnings.slice(0, 15) };
  }
  function applyToEditor(s) {
    const target = s?.field?.control;
    if (!target?.isConnected || !isEditable(target)) return "The original editor field is no longer available. Refresh the analysis.";
    if (target.value !== s.before) return "This field has changed since analysis. Refresh before applying anything.";
    if (reviewSignature(s.before) !== reviewSignature(s.after)) return "Protected placeholders, numbers or negations changed. The edit was refused.";
    if (target.maxLength > 0 && s.after.length > target.maxLength) return "The edited text exceeds the native character limit.";
    if (!isEditor()) return "The editor route changed. No edit applied.";
    const descriptor = Object.getOwnPropertyDescriptor(target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value");
    if (!descriptor?.set) return "Could not safely edit this SpicyChat field.";
    descriptor.set.call(target, s.after);
    target.dispatchEvent(typeof InputEvent === "function"
      ? new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: null })
      : new Event("input", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    if (target.value !== s.after) return "SpicyChat rejected the update. No save was attempted.";
    return "Applied to the editor only. Review it, then use SpicyChat's normal Save. Nothing was published automatically.";
  }
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style"); style.id = STYLE_ID;
    style.textContent = `
      #${BUTTON_ID}{align-self:flex-start;margin:8px 0;padding:6px 12px;font:600 13px system-ui;color:inherit;background:transparent;border:1px solid #64748b;border-radius:7px;cursor:pointer}
      #${MODAL_ID}{position:fixed;inset:0;z-index:1000000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:12px}
      #${MODAL_ID} .ds-cto-box{box-sizing:border-box;max-width:980px;width:100%;max-height:94vh;overflow:auto;border:1px solid #475569;border-radius:12px;background:#171b22;color:#f8fafc;padding:16px;font:14px/1.45 system-ui,Arial,sans-serif}
      #${MODAL_ID} h2,#${MODAL_ID} h3{margin:0 0 8px}#${MODAL_ID} h2{font-size:20px}#${MODAL_ID} h3{font-size:15px}
      #${MODAL_ID} .ds-cto-row{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin:8px 0}
      #${MODAL_ID} button{background:#273143;color:inherit;border:1px solid #64748b;border-radius:7px;padding:6px 10px;cursor:pointer;font:inherit}
      #${MODAL_ID} button:disabled{opacity:.5;cursor:not-allowed}#${MODAL_ID} .ds-cto-primary{background:#1d4ed8}
      #${MODAL_ID} .ds-cto-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}#${MODAL_ID} textarea{box-sizing:border-box;width:100%;min-height:165px;max-height:300px;resize:vertical;background:#0c121c;color:inherit;border:1px solid #475569;border-radius:7px;padding:9px;font:12px/1.45 ui-monospace,monospace}
      #${MODAL_ID} .ds-cto-muted{opacity:.76;font-size:12px}#${MODAL_ID} .ds-cto-choice{display:flex;gap:5px;flex-wrap:wrap;max-height:160px;overflow:auto}
      #${MODAL_ID} .ds-cto-choice button[aria-pressed='true']{border-color:#93c5fd;background:#1d4ed8}
      @media(max-width:680px){#${MODAL_ID} .ds-cto-grid{grid-template-columns:1fr}#${MODAL_ID} .ds-cto-box{padding:10px}}
    `;
    document.head.appendChild(style);
  }
  function el(tag, text, className = "") {
    const node = document.createElement(tag);
    if (text != null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }
  function btn(text, callback, className = "") {
    const node = el("button", text, className); node.type = "button"; node.addEventListener("click", callback); return node;
  }
  const GUIDE_KEY = "dsCharacterOptimizationGuideV1";
  const GUIDE_CONTRACT = "spicychat-character-optimization-guide-v1";
  const GUIDE_MAX = 1024 * 1024;
  const GUIDE_TYPES = new Set(["chatbot", "lorebook", "rulebook", "persona"]);
  const GUIDE_SIGNALS = new Set(["trailingWhitespace", "duplicateLines", "overlapRecords", "plist-candidate", "denseAttributes", "largeEntryCandidate"]);
  const GUIDE_METHODS = new Set(["native-reported", "cl100k_base", "o200k_base", "qol-blend", "char4"]);
  function validateGuide(raw) {
    const fail = () => { throw Error("Unsupported or invalid Archive guide v1"); };
    if (typeof raw !== "string" || raw.length > GUIDE_MAX) fail();
    const g = JSON.parse(raw), obj = x => !!x && typeof x === "object" && !Array.isArray(x);
    const str = (x,n=1200) => typeof x === "string" && x.length <= n;
    const strings = (x,n=80,max=1200) => Array.isArray(x) && x.length <= n && x.every(v=>str(v,max));
    const arr = (x,n=250) => Array.isArray(x) && x.length <= n;
    if (!obj(g) || g.schemaVersion !== 1 || g.contract !== GUIDE_CONTRACT || !Number.isSafeInteger(g.guideVersion) || g.guideVersion < 1 ||
        !str(g.generatedAt,80) || !Number.isFinite(Date.parse(g.generatedAt)) || !["awaiting-data","partial","complete-pass"].includes(g.researchStatus) ||
        !obj(g.datasetCoverage) || !strings(g.supportedCreationTypes,20,60) || !strings(g.guidanceOnlyTypes,20,60) || !strings(g.supportedLanguages,250,120) ||
        !obj(g.fieldStatistics) || !arr(g.tokenEstimationMethods,50) || !arr(g.writingFormatDetection,80) || !arr(g.recommendations,250) || !g.recommendations.length ||
        !arr(g.researchFindings,250) || !strings(g.limitations,100,2000) || !str(g.reportUrl,500) || !arr(g.detectionRules,250)) fail();
    const c = g.datasetCoverage;
    for (const key of ["analyzedRecords","shardsAnalyzed","shardsTotal"]) if (!Number.isSafeInteger(c[key]) || c[key] < 0) fail();
    if (c.shardsAnalyzed > c.shardsTotal || typeof c.complete !== "boolean") fail();
    const referenceStats = (value, keys) => {
      if (!obj(value)) return [];
      return ["cl100k_base","o200k_base"].flatMap(id=>{
        const v=value[id];
        if(!obj(v)||!Number.isSafeInteger(v.samples)||v.samples<1||!str(v.scope,1000)||!keys.every(k=>typeof v[k]==="number"&&Number.isFinite(v[k])))return [];
        return [{id,samples:v.samples,scope:v.scope,...Object.fromEntries(keys.map(k=>[k,v[k]]))}];
      });
    };
    const ids = new Set();
    const recommendations = g.recommendations.map(r=>{
      if (!obj(r) || !str(r.id,120) || !r.id || ids.has(r.id) || !str(r.title,250) || !str(r.method,120) || !str(r.description,2000) ||
          !["high","medium","low"].includes(r.confidence) || !["high","medium","low"].includes(r.risk) || r.applyMode !== "review-only" ||
          !strings(r.creationTypes,20,60) || !strings(r.exceptions,40,1000) || !(r.signal === null || str(r.signal,120)) ||
          !Object.prototype.hasOwnProperty.call(r,"estimatedSavings") || !obj(r.example) || r.example.synthetic !== true ||
          !str(r.example.before,4000) || !str(r.example.after,4000)) fail();
      ids.add(r.id);
      return {id:r.id,title:r.title,method:r.method,description:r.description,confidence:r.confidence,risk:r.risk,
        creationTypes:r.creationTypes.filter(t=>GUIDE_TYPES.has(t)),exceptions:r.exceptions,signal:r.signal,
        example:{before:r.example.before,after:r.example.after},applyMode:"review-only",savings:referenceStats(r.estimatedSavings,["meanNonnegativeTokenReduction"])};
    });
    const methods = g.tokenEstimationMethods.filter(m=>obj(m)&&GUIDE_METHODS.has(m.id)&&str(m.scope,1000)).map(m=>({id:m.id,scope:m.scope,benchmarks:["qol-blend","char4"].includes(m.id)?referenceStats(m.accuracy,["meanAbsoluteError","meanSignedError"]):[]}));
    // No downloaded regular expressions, actions, URLs or transformations are executed.
    return {version:g.guideVersion,generatedAt:g.generatedAt,status:g.researchStatus,coverage:{records:c.analyzedRecords,shards:c.shardsAnalyzed,total:c.shardsTotal,complete:c.complete},recommendations,methods,limitations:g.limitations};
  }
  function localGuideSignals(fields) {
    const matched = new Set(), seen = new Map();
    for (const [i,f] of fields.slice(0,24).entries()) {
      const v=String(f.value||""); if(v.length>MAX_CHARS)continue;
      if (/[ \t]+(?=\r?\n|$)/m.test(v)) matched.add("trailingWhitespace");
      if (plistLike(v)) matched.add("plist-candidate");
      if(f.key==="loreContent"&&v.length>=2001)matched.add("largeEntryCandidate");
      if ((v.match(/(?:^|\n)\s*[\p{L}][\p{L}\p{N} _/-]{0,40}\s*:/gu)||[]).length>=3) matched.add("denseAttributes");
      const lines = v.split(/\r?\n/).slice(0,3500).map(t=>t.trim().replace(/\s+/g," ")).filter(t=>t.length>=44);
      if (!["greeting","examples","alternate"].includes(f.key) && new Set(lines).size<lines.length) matched.add("duplicateLines");
      for(const line of v.split(/\r?\n|(?<=[.!?])\s+/).slice(0,2000).map(t=>t.trim().replace(/\s+/g," ")).filter(t=>t.length>=40)){
        if(seen.has(line)&&seen.get(line)!==i)matched.add("overlapRecords");
        if(!seen.has(line))seen.set(line,i);
      }
    }
    return matched;
  }
  function requestPublicGuide() {
    return new Promise((resolve,reject)=>{
      let done=false; const finish=(v,e)=>{if(done)return;done=true;clearTimeout(timer);if(e)reject(e);else if(v?.ok&&typeof v.raw==="string")resolve(v.raw);else reject(Error(v?.error||"Guide download unavailable"));};
      const timer=setTimeout(()=>finish(null,Error("Guide download timed out")),18000);
      try {const result=chrome.runtime.sendMessage({type:"DS_CHARACTER_OPTIMIZATION_GUIDE_FETCH"},v=>finish(v,chrome.runtime.lastError?Error(chrome.runtime.lastError.message):null));
        if(result&&typeof result.then==="function")result.then(v=>finish(v),e=>finish(null,e));
      }catch(e){finish(null,e);}
    });
  }
  function openOptimizer() {
    const fields = collectFields();
    if (!fields.length) { DS.setQuickStatus?.("Open the creation editor's text fields first, then retry Optimize Tokens."); return; }
    ensureStyle();
    document.getElementById(MODAL_ID)?.remove();
    const overlay = el("div"); overlay.id = MODAL_ID;
    const dialog = el("div", null, "ds-cto-box"); dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true"); dialog.setAttribute("aria-label", "Character Token Optimizer");
    const heading = el("div", null, "ds-cto-row"); heading.append(el("h2", "Character Token Optimizer"), btn("Close", () => close()));
    const note = el("p", "Native field counters are shown when available. SpicyChat support reports model-dependent tokenizers, title excluded from creation token counting, and placeholders counted before substitution in the editor but after substitution in chat. Runtime Persona, Lorebook and Rulebook context can differ. Local estimates are not exact native or model counts. Nothing is edited until you apply a reviewed suggestion; native Save is still required.", "ds-cto-muted");
    const breakdown = el("div"); const list = el("div", null, "ds-cto-choice"); const warning = el("div", null, "ds-cto-muted");
    const description = el("p", "", "ds-cto-muted"); const grid = el("div", null, "ds-cto-grid");
    const left = el("label", "Original"); const right = el("label", "Suggested");
    const original = el("textarea"), changed = el("textarea"); original.readOnly = true; changed.readOnly = false;
    left.append(original); right.append(changed); grid.append(left, right);
    const bottom = el("div", null, "ds-cto-row"), status = el("p", "", "ds-cto-muted");
    let suggestions = [], selected = null;
    const apply = btn("Apply selected change to editor", () => {
      if (!selected) return;
      const draft = changed.value;
      const msg = applyToEditor({...selected, after:draft, kind: draft === selected.after ? selected.kind : "manual"});
      status.textContent = msg;
      if (msg.startsWith("Applied")) { apply.disabled = true; selected = null; }
    }, "ds-cto-primary");
    const copy = btn("Copy suggestion", () => {
      if (!selected) return;
      const value = changed.value;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(value).then(() => { status.textContent = "Suggestion copied."; }).catch(() => { status.textContent = "Clipboard access unavailable. Select the Suggested text and copy manually."; });
      } else { status.textContent = "Select the Suggested text and copy manually."; }
    });
    const guideStatus = el("p", "Archive guide: not loaded. Download or import the public guide.", "ds-cto-muted");
    const guideNotice = el("p", "", "ds-cto-muted"), guideRows=el("div");
    const guideFile = el("input"); guideFile.type="file"; guideFile.accept="application/json,.json"; guideFile.hidden=true;
    let guide=null,guideBusy=false;
    function renderGuide(){
      if(!guide)return;
      const type=isPersonaEditor()?"persona":isLoreEditor()?"lorebook":"chatbot";
      const signals=localGuideSignals(collectFields());
      const rows=guide.recommendations.filter(r=>r.creationTypes.includes(type));
      const matched=r=>GUIDE_SIGNALS.has(r.signal)&&signals.has(r.signal);
      rows.sort((a,b)=>Number(matched(b))-Number(matched(a)));
      guideStatus.textContent=`Archive guide v${guide.version} · ${guide.status} · ${guide.coverage.records.toLocaleString()} analyzed records · ${guide.coverage.shards}/${guide.coverage.total} shards. ${guide.status==="awaiting-data"?"Initial authored advice; no measured corpus results yet.":"Aggregate research, not proof of roleplay quality."}`;
      guideRows.replaceChildren();
      for(const r of rows){
        const detail=el("details"); detail.append(el("summary",`${r.title} · ${matched(r)?"Local signal found":"General advice"} · ${r.confidence} confidence / ${r.risk} risk`),el("p",r.description));
        for(const b of r.savings) if(b.meanNonnegativeTokenReduction>=0) detail.append(el("p",`Archive mean candidate reduction: ${b.meanNonnegativeTokenReduction} tokens using ${b.id} (${b.samples.toLocaleString()} samples; ${b.scope}). Not your edit or native savings.`,"ds-cto-muted"));
        if(r.exceptions.length)detail.append(el("p",`Review exceptions: ${r.exceptions.join("; ")}`,"ds-cto-muted"));
        const sample=el("div",null,"ds-cto-muted");sample.append(el("p","Synthetic example (not a proposed edit):"),el("pre",r.example.before),el("pre",r.example.after));
        for(const pre of sample.querySelectorAll("pre")){pre.style.whiteSpace="pre-wrap";pre.style.overflowWrap="anywhere";}
        detail.append(sample);guideRows.append(detail);
      }
      const limits=el("details");limits.append(el("summary","Token methods and research limitations"));
      for(const m of guide.methods){limits.append(el("p",`${m.id}: ${m.scope}`,"ds-cto-muted"));for(const b of m.benchmarks)if(b.meanAbsoluteError>=0)limits.append(el("p",`Compared with ${b.id}: mean absolute error ${b.meanAbsoluteError}, mean signed error ${b.meanSignedError} tokens (${b.samples.toLocaleString()} samples; ${b.scope}). Not a comparison with SpicyChat native counts.`,"ds-cto-muted"));}
      for(const l of guide.limitations)limits.append(el("p",l,"ds-cto-muted"));guideRows.append(limits);
    }
    async function acceptGuide(raw){
      const next=validateGuide(raw);
      let stored=null;try{stored=(await DS.storageGet([GUIDE_KEY]))?.[GUIDE_KEY];}catch{}
      let cached=null;try{if(stored?.raw)cached=validateGuide(stored.raw);}catch{}
      const best=[guide,cached].filter(Boolean).sort((a,b)=>b.version-a.version)[0];
      if(best&&next.version<best.version){guide=best;renderGuide();throw Error("Older guide rejected; kept newer validated guide");}
      guide=next;renderGuide();
      try{if(!(await DS.storageSet({[GUIDE_KEY]:{raw}}, {immediate:true})))throw Error("Storage unavailable");guideNotice.textContent="Guide validated and cached on this device.";}catch{guideNotice.textContent="Guide loaded for this session; persistent cache unavailable.";}
    }
    async function runGuide(load){
      if(guideBusy)return;guideBusy=true;downloadGuide.disabled=true;importGuide.disabled=true;guideNotice.textContent="Checking public guide…";
      try{await acceptGuide(await load());}catch(e){guideNotice.textContent=`Guide not updated: ${String(e.message||e).slice(0,180)}. ${guide?"Previous validated guide retained.":"Local optimization still works."}`;}
      finally{guideBusy=false;downloadGuide.disabled=false;importGuide.disabled=false;}
    }
    const downloadGuide=btn("Download / refresh Archive guide",()=>runGuide(requestPublicGuide));
    const importGuide=btn("Import Archive guide",()=>guideFile.click());
    guideFile.addEventListener("change",async()=>{const file=guideFile.files?.[0];guideFile.value="";if(!file)return;await runGuide(async()=>{if(file.size>GUIDE_MAX)throw Error("Guide exceeds 1 MiB");return file.text();});});
    const refresh = btn("Reanalyze current fields", () => refreshAnalysis());
    bottom.append(refresh, downloadGuide, importGuide, guideFile, copy, apply);
    const guideSection=el("section");guideSection.append(el("h3","Archive optimization guide"),guideStatus,guideNotice,guideRows);
    dialog.append(heading, note, breakdown, el("h3", "Suggestions (review individually)"), list, description, grid, bottom, status, warning, guideSection);
    overlay.append(dialog); document.documentElement.append(overlay);
    function close() { overlay.remove(); }
    overlay.addEventListener("click", event => { if (event.target === overlay) close(); });
    overlay.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); close(); } });
    function updateDraftEstimate() {
      if (!selected) return;
      const before = estimate(selected.before), after = estimate(changed.value);
      description.textContent = `${selected.field.label} · ${selected.detail} · estimated ${before} → ${after} tokens (${before-after} saved) · ${changed.value.length}${selected.field.control.maxLength>0 ? "/"+selected.field.control.maxLength : ""} characters`;
      apply.disabled = changed.value === selected.before || (selected.field.control.maxLength>0 && changed.value.length>selected.field.control.maxLength) || reviewSignature(selected.before)!==reviewSignature(changed.value);
    }
    changed.addEventListener("input",updateDraftEstimate);
    function select(i) {
      selected = suggestions[i] || null;
      original.value = selected?.before || ""; changed.value = selected?.after || "";
      description.textContent = selected ? `${selected.field.label} · ${selected.detail} · ~${selected.beforeTokens} → ~${selected.afterTokens} tokens (approx. ${selected.saving} saved)` : "No automatic editing suggestions. You can still review the token breakdown and warnings.";
      [...list.querySelectorAll("button")].forEach((node, index) => node.setAttribute("aria-pressed", String(index === i)));
      grid.hidden = !selected; grid.style.display = selected ? "" : "none";
      apply.disabled = !selected; copy.disabled = !selected;
      if(selected) updateDraftEstimate();
    }
    function refreshAnalysis() {
      const current = collectFields();
      const result = findSuggestions(current);
      suggestions = [...result.suggestions];
      const included = current.filter(f=>f.key!=="description"), nativeFields = included.filter(f=>f.nativeTokens!==null), sum = nativeFields.reduce((n,f)=>n+f.nativeTokens,0), estimated = included.filter(f=>f.nativeTokens===null).reduce((n,f)=>n+estimate(f.value),0);
      const byField = new Map();
      for (const suggestion of suggestions.filter(s=>s.field.key!=="description")) byField.set(suggestion.field.control, Math.max(byField.get(suggestion.field.control) || 0, suggestion.saving));
      const savings = [...byField.values()].reduce((n, saving) => n + saving, 0);
      breakdown.replaceChildren(el("div", `Observed native counters (title excluded): ${sum.toLocaleString()} tokens (${nativeFields.length} recognized fields) · other recognized field estimate: ~${estimated} tokens · ${suggestions.length} cleanup suggestions · estimated potential savings up to ~${savings} tokens`));
      const table = el("div", null, "ds-cto-muted");
      table.textContent = current.map(f => `${f.label}: ${f.key==="description"?"public title / description, excluded from subtotal":f.nativeTokens!==null ? f.nativeTokens+" native tokens" : "~"+estimate(f.value)+" estimated tokens"} · ${f.value.length}${f.control.maxLength>0?"/"+f.control.maxLength:""} chars · ${formatType(f.value)}`).join("  ·  "); breakdown.append(table);
      list.replaceChildren();
      for(const field of current.filter(f=>f.value.length<=MAX_CHARS)) suggestions.push({field,title:"Review/edit field",detail:"Manual edit; verify meaning, relationships, rules and placeholders",kind:"manual",before:field.value,after:field.value,beforeTokens:estimate(field.value),afterTokens:estimate(field.value),saving:0});
      suggestions.forEach((s, i) => list.append(btn(`${s.title} · ${s.field.label} (${s.saving ? `~${s.saving} tokens` : "formatting"})`, () => select(i))));
      warning.textContent = result.warnings.length ? `Manual review: ${result.warnings.join("  |  ")}` : "No obvious high-risk repeated blocks detected. Automated token savings are estimates and may be small.";
      status.textContent = "Analysis refreshed. No editor fields were changed.";
      select(result.suggestions.length ? 0 : -1);
      renderGuide();
    }
    refreshAnalysis();
    Promise.resolve().then(()=>DS.storageGet([GUIDE_KEY])).then(data=>{if(!overlay.isConnected||guideBusy||guide||!data?.[GUIDE_KEY]?.raw)return;guide=validateGuide(data[GUIDE_KEY].raw);renderGuide();guideNotice.textContent="Using cached guide. Refresh to check Archive for newer research.";}).catch(()=>{});
    refresh.focus();
  }
  // Keep extension controls out of the native mirror / token-chip / textarea
  // stack. Adding an in-flow sibling of the textarea offsets its layout while
  // the absolutely positioned native mirror keeps its original origin.
  function optimizerAnchor(target) {
    let anchor = target;
    for (let shell = anchor.closest(NATIVE_EDITOR_SHELL); shell; shell = anchor.parentElement?.closest(NATIVE_EDITOR_SHELL)) {
      anchor = shell;
    }
    return anchor;
  }
  function cleanup() {
    document.getElementById(BUTTON_ID)?.remove();
    document.getElementById(MODAL_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    mountedTarget = null;
  }
  DS.applyCharacterTokenOptimizer = function applyCharacterTokenOptimizer() {
    if (!DS.state?.settings?.enabled || !DS.state.settings.enableCharacterTokenOptimizer || !isEditor()) return cleanup();
    const existing = document.getElementById(BUTTON_ID);
    // The normal slow pass is cheap; only rescan fields after a replacement.
    if (existing?.isConnected && mountedTarget?.isConnected && isEditable(mountedTarget)) {
      const anchor = optimizerAnchor(mountedTarget);
      if (existing.parentElement === anchor.parentElement && !existing.closest(NATIVE_EDITOR_SHELL)) return;
    }
    const available = collectFields();
    const target = (available.find(f => f.key === "personality") || available[0])?.control;
    if (!target) { existing?.remove(); mountedTarget = null; return; }
    const anchor = optimizerAnchor(target);
    if (!anchor.parentElement) return;
    ensureStyle();
    const button = existing || btn("Optimize Tokens", event => { event.preventDefault(); event.stopPropagation(); openOptimizer(); });
    button.id = BUTTON_ID; button.title = "Review local token estimates and individual safe suggestions without saving automatically";
    button.setAttribute("data-ds-owned", "1");
    // Keep legacy plain fields in their original placement. For layered
    // Markdown editors, insert after the entire outer field (including footer).
    anchor.insertAdjacentElement(anchor === target ? "beforebegin" : "afterend", button);
    mountedTarget = target;
  };
  DS.removeCharacterTokenOptimizer = cleanup;
  DS.characterTokenOptimizer = Object.freeze({ estimate, findSuggestions, collectFields, applyToEditor, validateGuide, localGuideSignals });
})();
