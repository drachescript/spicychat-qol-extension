if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  DS.normalize = text =>
    (typeof DS.normalizeTextForMatching === "function"
      ? DS.normalizeTextForMatching(text)
      : String(text || ""))
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

  DS.qsa = (selector, root = document) => {
    try {
      if (!selector || !root?.querySelectorAll) return [];
      return [...root.querySelectorAll(selector)];
    } catch (error) {
      if (DS.state?.settings?.debug) {
        console.warn(`[${DS.EXT_NAME}] selector skipped`, selector, error);
      }
      return [];
    }
  };

  DS.qs = (selector, root = document) => {
    try {
      if (!selector || !root?.querySelector) return null;
      return root.querySelector(selector);
    } catch (error) {
      if (DS.state?.settings?.debug) {
        console.warn(`[${DS.EXT_NAME}] selector skipped`, selector, error);
      }
      return null;
    }
  };

  DS.sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

  // Keep route parsing in one place. A surprising number of QoL features used to
  // re-read location.pathname and run their own regexes on every scheduler pass.
  // This cache is intentionally route-only; DOM refs have their own connected-node
  // cache below so React remounts cannot leave stale elements behind.
  let pageStateCacheHref = "";
  let pageStateCache = null;
  const stablePageElements = new Map();

  function normalizedRoutePath(path = location.pathname) {
    const raw = String(path || "/").replace(/\/+$/, "") || "/";
    // Locale-only Home and regional/script-qualified locale prefixes.
    return raw.replace(/^\/[a-z]{2}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?(?=\/|$)/i, "") || "/";
  }
  DS.normalizedRoutePath = normalizedRoutePath;
  DS.isTaskForce141Rule = rule => /^(?:tf141|taskforce141)$/.test(String(rule || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, ""));
  DS.matchesTaskForce141Alias = (value, rule) => {
    if (!DS.isTaskForce141Rule(rule)) return false;
    return /(?:^|[^\p{L}\p{N}])(?:t[\s_\p{Pd}]*f|task[\s_\p{Pd}]*force)[\s_\p{Pd}]*141(?![\p{L}\p{N}])/iu.test(String(value || "").normalize("NFKC"));
  };

  // Creator image selection is explicitly initiated; never hook native file
  // changes or save requests globally. Keep page-world access on this one
  // native input and record only stages, not file names, URLs or contents.
  const COVER_PICKER = 'input[type="file"][data-testid="AvatarCreate-UploadInput"]';
  const COVER_MARKER = 'data-dsq-cover-request', COVER_RESULT = 'data-dsq-cover-result';
  function coverRuntimeUrl(path) {
    try { return globalThis.DSQBrowserApiCompat?.extensionUrl?.(path) || globalThis.chrome?.runtime?.getURL?.(path) || globalThis.browser?.runtime?.getURL?.(path) || ''; }
    catch { return ''; }
  }
  DS.creationPlaceholderUrl = () => coverRuntimeUrl('icons/creation-placeholder.png') || 'Change Me (bundled picture)';
  DS.promptCreationPicture = (initial = '') => {
    const fallback = DS.creationPlaceholderUrl();
    const picked = prompt('Public HTTPS SpicyChat avatar or project image URL. Leave empty for Change Me.', initial || fallback);
    if (picked === null) return null;
    const url = picked.trim();
    return {url: url && url !== fallback ? url : '', placeholder: !url || url === fallback};
  };
  DS.creationCoverPicker = scope => {
    const list = [...(scope?.querySelectorAll(COVER_PICKER) || [])].filter(p => p.closest('[data-testid="AvatarCreate"]'));
    return list.length === 1 && !list[0].disabled && list[0].isConnected ? list[0] : null;
  };
  function coverCropNodes() {
    return new Set([...document.querySelectorAll('[data-testid*="crop" i], [class*="ReactCrop"], [class*="reactEasyCrop"], [role="dialog"], [aria-modal="true"]')]
      .filter(n => n.isConnected && n.getClientRects?.().length &&
        (n.matches('[data-testid*="crop" i], [class*="ReactCrop"], [class*="reactEasyCrop"]') ||
          /crop|adjust image|edit image|position image|select area|zoom|rotate/i.test(String(n.textContent || '').slice(0,1200)))));
  }
  function coverSnapshot(scope) {
    const widget = DS.creationCoverPicker(scope)?.closest('[data-testid="AvatarCreate"]');
    return {
      images: new Set([...(widget?.querySelectorAll('[data-testid="Image-Wrapper"] img[src]') || [])].map(n=>n.getAttribute('src')).filter(Boolean)),
      crop: coverCropNodes()
    };
  }
  let coverBusy = false;
  DS.creationCoverBusy = () => coverBusy;
  DS.applyCreationCover = async (file, {scope, current, feature = 'creator-cover'} = {}) => {
    if (coverBusy) throw Error('Another picture operation is running.');
    if (!file?.size || file.size > 2*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type))
      throw Error('Choose a PNG, JPEG or WebP picture smaller than 2 MB.');
    const route = location.href;
    const valid = () => location.href === route && current?.() !== false;
    const picker = DS.creationCoverPicker(scope?.());
    if (!valid() || !picker) throw Error('The native picture uploader is not ready or is ambiguous.');
    const before = coverSnapshot(scope());
    const startedAt = Date.now();
    let method = 'not-dispatched', outcome = 'unconfirmed';
    const mark = (stage, extra={}) => DS.diagUserAction?.(feature,'cover-'+stage,{method, ...extra});
    coverBusy = true;
    try {
      const files = new DataTransfer();
      files.items.add(file);
      picker.files = files.files;
      const chosen = picker.files?.[0];
      if (!chosen || chosen.size !== file.size || chosen.type !== file.type || chosen.name !== file.name)
        throw Error('The native file input did not accept the picture.');
      // Keep the existing quiet period for native character PNG handling
      // while the native uploader initializes.
      observeNativePngFile({target:picker});
      const nonce = globalThis.crypto?.randomUUID?.() || Math.random().toString(16).slice(2)+Date.now().toString(16);
      const scriptUrl = coverRuntimeUrl('content/creation-cover-main.js');
      if (scriptUrl) {
        const script = document.createElement('script');
        script.src = scriptUrl;
        script.setAttribute(COVER_MARKER,nonce);
        script.setAttribute('data-dsq-cover-file', [chosen.size,chosen.type,chosen.lastModified].join(':'));
        picker.setAttribute(COVER_MARKER,nonce);
        const result = await new Promise(resolve => {
          const cancelOnNativeSelection = e => {
            if (e.isTrusted && e.target === picker) {
              picker.removeAttribute(COVER_MARKER);
              picker.setAttribute(COVER_RESULT,nonce+':native-selection');
            }
          };
          let done = false;
          const finish = () => {
            if (done) return;
            done = true; clearTimeout(timer);
            picker.removeEventListener('change', cancelOnNativeSelection, true);
            const state = picker.getAttribute(COVER_RESULT) || '';
            const claimed = picker.getAttribute(COVER_MARKER) !== nonce;
            picker.removeAttribute(COVER_MARKER);
            script.remove();
            resolve(state.startsWith(nonce+':') ? state.slice(nonce.length+1) : claimed ? 'unknown-dispatched' : '');
          };
          const timer = setTimeout(finish,3000);
          picker.addEventListener('change',cancelOnNativeSelection,true);
          script.onload = script.onerror = finish;
          try { (document.head || document.documentElement).appendChild(script); } catch { finish(); }
        });
        method = result || 'not-dispatched';
        if (method === 'native-selection') { outcome = 'selection-changed'; throw Error('Another picture was selected in the native uploader. Review that picture.'); }
        if (method && method !== 'not-dispatched' && !['native-dispatched','native-initialized','unknown-dispatched'].includes(method)) {
          outcome = method;
          throw Error('SpicyChat’s image uploader could not initialize ('+method+'). Use its native Upload button.');
        }
      }
      if (method === 'not-dispatched') {
        if (!valid() || DS.creationCoverPicker(scope()) !== picker || picker.files?.[0] !== chosen)
          throw Error('The editor or current file selection changed. Picture was not applied.');
        // If the new page resource cannot load (e.g. older Android bundles),
        // only an already initialized native DOM handler can safely receive
        // the file. An uninitialized input event does nothing on this site.
        if (typeof picker.onchange !== 'function') {
          outcome = 'initializer-unavailable';
          throw Error('The native uploader could not be initialized. Reload QoL or use SpicyChat’s Upload button.');
        }
        method = 'existing-native-handler';
        picker.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
      }
      mark('handoff');
      const deadline = Date.now()+15000;
      while (Date.now() < deadline) {
        if (!valid()) throw Error('The editor changed. Check the picture before saving.');
        if (String(picker.getAttribute(COVER_RESULT)||'').endsWith(':handler-error'))
          throw Error('SpicyChat’s native picture handler rejected the selection. Use its Upload button.');
        const widget = DS.creationCoverPicker(scope())?.closest('[data-testid="AvatarCreate"]');
        const image = [...(widget?.querySelectorAll('[data-testid="Image-Wrapper"] img[src]') || [])].find(n => {
          const src = n.getAttribute('src');
          return src && !before.images.has(src) && (n.getAttribute('data-loaded')==='true' || (n.complete && n.naturalWidth > 0));
        });
        if (image) { outcome = 'new-preview'; return outcome; }
        if ([...coverCropNodes()].some(n => !before.crop.has(n))) { outcome = 'crop-editor'; return outcome; }
        await new Promise(resolve => setTimeout(resolve,250));
      }
      throw Error('SpicyChat did not confirm a new image preview or crop editor. Use its native Upload button.');
    } catch (error) {
      if (outcome === 'unconfirmed') outcome = method === 'handler-error' || String(picker.getAttribute(COVER_RESULT)||'').endsWith(':handler-error') ? 'handler-error' : method === 'not-dispatched' ? 'preflight-failed' : 'not-confirmed';
      throw error;
    } finally {
      picker.removeAttribute(COVER_MARKER);
      picker.removeAttribute(COVER_RESULT);
      if (['not-dispatched','uploader-not-ready','initializer-unavailable','initializer-error','initializer-unconfirmed','selection-rejected'].includes(method) && picker.files?.length === 1) {
        const remaining = picker.files[0];
        if (remaining.name === file.name && remaining.size === file.size &&
            remaining.type === file.type && remaining.lastModified === file.lastModified) {
          try { picker.value = ''; } catch {}
        }
      }
      coverBusy = false;
      mark('result',{outcome,durationMs:Date.now()-startedAt});
    }
  };

  // Native selection surfaces are not discovery cards or advertisements.
  // Only use this at existing decoration/hide boundaries; no new observer.
  const NATIVE_PICKER = "[data-testid^='GroupChatCharacterSelector-'], form, dialog, [role='dialog'], [role='listbox'], [role='option'], [role='combobox'], [aria-modal='true'], [data-testid*='LorebookPicker' i], [data-testid*='LorebookSelect' i], [data-testid*='LorebookAttach' i], [data-testid*='AttachLorebook' i], [data-testid='PersonaForm-LorebookSection-Picker'], [data-testid^='PersonaForm-LorebookSection-Picker-'], [data-testid='ChoosePersona'], [data-testid='ChoosePersona_index'], [data-testid='ChoosePersona-PersonaOptions']";
  // The chatbot editor's attachment chooser can be an ordinary portal div,
  // not a role=dialog or form. Recognize the actual chooser, not its launch
  // button or the editor's entire form. This is deliberately editor-only:
  // public Explore and the chat Rulebook Discover filter keep their own scope.
  const ATTACH_TESTID = "[data-testid*='Lorebook' i], [data-testid*='Rulebook' i]";
  const ATTACH_SEARCH = "input[type='search'],input[placeholder],input[aria-label],[role='searchbox']";
  const ATTACH_HEADING = /^(?:attach|select|choose)\s+(?:a\s+)?(?:lorebook|rulebook)$/i;
  const ATTACH_OWNED = "#ds-qol-panel,[data-ds-owned='1'],[data-ds-owner='qol'],[id^='ds-']";
  let editorAttachmentRoot = null;
  let lastProtectedAttachment = null;
  let lastAttachmentResultCount = null;
  let attachmentCountSamples = 0;
  function attachmentEditorRoute() {
    const path = normalizedRoutePath();
    return /^\/chatbot\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path) || /^\/(?:create|create\/chatbot)$/i.test(path) || /^\/group\/(?:create|edit)(?:\/|$)/i.test(path) || /^\/personas?\/(?:create|edit)(?:\/|$)/i.test(path);
  }
  function visibleAttachmentRoot(node) {
    if (!node?.isConnected || node.closest?.("[hidden],[aria-hidden='true'],.hidden") || node.closest?.(ATTACH_OWNED)) return false;
    // Check the candidate (and portal ancestors) without forcing layout.
    for (let el = node; el && el !== document.body; el = el.parentElement) {
      if (el.style?.display === "none" || el.style?.visibility === "hidden") return false;
    }
    return true;
  }
  function hasAttachmentHeading(node) {
    const label = String(node.getAttribute?.("aria-label") || "").trim();
    if (ATTACH_HEADING.test(label)) return true;
    const labelledBy = node.getAttribute?.("aria-labelledby");
    if (labelledBy && labelledBy.split(/\s+/).some(id => ATTACH_HEADING.test(String(document.getElementById(id)?.textContent || "").trim()))) return true;
    return Array.from(node.querySelectorAll?.("h1,h2,h3,h4,[role='heading'],[data-translate-key],p,span,div") || []).some(el => {
      // Plain portal headings are not necessarily semantic HTML. The editor's
      // launch button and selectable result rows are not modal headings.
      if (el.closest?.("button,a,[role='button'],[role='option']")) return false;
      const key = String(el.getAttribute?.("data-translate-key") || "");
      if (/(?:lorebook|rulebook)/i.test(key) && /(?:attach|picker|select)/i.test(key) && /(?:title|heading)/i.test(key)) return true;
      return el.childElementCount === 0 && ATTACH_HEADING.test(String(el.textContent || "").trim());
    });
  }
  function attachmentSearch(input) {
    const label = [input.getAttribute?.("placeholder"),input.getAttribute?.("aria-label"),input.getAttribute?.("data-testid"),input.getAttribute?.("data-translate-key")].join(" ");
    return /(?:lorebook|rulebook)/i.test(label) && /search/i.test(label);
  }
  function validAttachmentCandidate(node) {
    return node && !node.matches?.("body,html,main,form,button,a,input,select,[role='button']") && node.id !== "root" && visibleAttachmentRoot(node);
  }
  function explicitAttachmentModal(node) {
    const key = String(node?.getAttribute?.("data-testid") || "");
    return key === "PersonaForm-LorebookSection-Picker" || /(?:lorebook|rulebook)/i.test(key) && /(?:picker|attach|select)/i.test(key) && /(?:modal|dialog)$/i.test(key);
  }
  function hasChooserControls(node) {
    return node.matches?.("dialog,[role='dialog'],[aria-modal='true']") || Array.from(node.querySelectorAll?.("button,[role='button']") || []).some(button => {
      const key = String(button.getAttribute?.("data-testid") || "") + " " + String(button.querySelector?.("[data-translate-key]")?.getAttribute("data-translate-key") || "");
      return /cancel/i.test(key) || /^(?:cancel|close|attach lorebook|attach rulebook)$/i.test(String(button.textContent || "").trim());
    });
  }
  DS.getNativeEditorAttachmentPicker = function getNativeEditorAttachmentPicker() {
    if (!attachmentEditorRoute()) { editorAttachmentRoot = null; return null; }
    if (editorAttachmentRoot && visibleAttachmentRoot(editorAttachmentRoot) && (explicitAttachmentModal(editorAttachmentRoot) || editorAttachmentRoot.querySelector?.(ATTACH_SEARCH))) return editorAttachmentRoot;
    editorAttachmentRoot = null;
    for (const node of document.querySelectorAll(ATTACH_TESTID)) {
      const key = String(node.getAttribute("data-testid") || "");
      if (!/(?:picker|attach|select|selection)/i.test(key) || !/(?:modal|dialog|picker|selection)/i.test(key) || !validAttachmentCandidate(node)) continue;
      // A named modal also protects the initial loading state before the
      // search field is mounted. Other IDs must describe a real chooser.
      if (explicitAttachmentModal(node) || (node.querySelector?.(ATTACH_SEARCH) && hasChooserControls(node))) return (editorAttachmentRoot = node);
    }
    // Older/plain portals: anchor at the search input and walk only as far as
    // the enclosing chooser (heading + controls). Never climb into the form.
    for (const input of document.querySelectorAll(ATTACH_SEARCH)) {
      if (!visibleAttachmentRoot(input)) continue;
      const explicit = attachmentSearch(input);
      const semantic = input.matches?.("input[type='search'],[role='searchbox']");
      for (let node = input.parentElement, depth = 0; node && depth < 12; node = node.parentElement, depth++) {
        if (node.matches?.("html,body,main,form,[role='main']") || node.id === "root") break;
        if (!validAttachmentCandidate(node)) continue;
        if (!explicit && !semantic && !node.matches?.("dialog,[role='dialog'],[aria-modal='true']")) continue;
        if (hasChooserControls(node) && hasAttachmentHeading(node)) return (editorAttachmentRoot = node);
      }
    }
    return null;
  };
  DS.isNativeEditorAttachmentPickerOpen = () => !!DS.getNativeEditorAttachmentPicker();
  DS.isNativeEditorAttachmentTarget = el => {
    if (!el || !attachmentEditorRoute()) return false;
    const picker = DS.getNativeEditorAttachmentPicker();
    return !!picker && (picker === el || picker.contains(el) || el.contains?.(picker));
  };
  DS.isNativePickerSurface = el => !!el?.closest?.(NATIVE_PICKER) || (!!el && attachmentEditorRoute() && !!DS.getNativeEditorAttachmentPicker()?.contains(el));
  DS.containsNativePickerSurface = el => !!el?.querySelector?.(NATIVE_PICKER) || (!!el && attachmentEditorRoute() && !!el.contains?.(DS.getNativeEditorAttachmentPicker()));

  // Share the existing runtime observer and lanes. Repair only our own hide
  // markers on the chooser/ancestors; never change native visibility or click
  // any native control. No saved attachment IDs or picker contents are read.
  function recordAttachmentResultCount(picker) {
    if (attachmentCountSamples >= 20 || !DS.isDiagnosticTraceActive?.("normal")) return;
    // Numeric native count only; no title, search text, row IDs or response body.
    for (const node of picker.querySelectorAll("p,span,[data-testid*='resultcount' i]")) {
      if (node.childElementCount) continue;
      const m = String(node.textContent || "").trim().match(/^(\d[\d,]*)\s+results?\s+found$/i);
      if (!m) continue;
      const count = Number(m[1].replace(/,/g, ""));
      if (Number.isSafeInteger(count) && count !== lastAttachmentResultCount) {
        lastAttachmentResultCount = count;
        attachmentCountSamples++;
        DS.diagPerformance?.("native-editor-attachment-result-count", { count });
      }
      break;
    }
  }
  // Native character-card PNG import populates controlled fields asynchronously.
  // Never intercept the file or change its values. Let the native form settle
  // before QoL resumes decoration or local auto-capture. No persistent state.
  let nativePngImport=null, nativePngTimer=null, nativePngImportedFormRoute="";
  function pngEditorRoute() { return /^\/(?:chatbot\/(?:create|edit)(?:\/|$)|chatbot\/[^/]+\/edit(?:\/|$)|create(?:\/chatbot)?$)/i.test(normalizedRoutePath()); }
  function finishPngImport() {
    const previous=nativePngImport; nativePngImport=null;
    clearTimeout(nativePngTimer); nativePngTimer=null;
    if(previous && previous.route===location.href && DS.state?.settings?.enabled) {
      DS.diagPerformance?.('native-png-import-quiet-end',{protected:true});
      DS.invalidatePageStateCache?.();
      DS.scheduleRun?.({priority:'both',dirty:'all',source:'native-png-import-settled'});
    }
  }
  DS.nativePngImportQuiet = () => {
    if(!nativePngImport)return false;
    if(!DS.state?.settings?.enabled || nativePngImport.route!==location.href || Date.now()>=nativePngImport.until){finishPngImport();return false;}
    return true;
  };
  function schedulePngResume() {
    clearTimeout(nativePngTimer);
    nativePngTimer=setTimeout(()=>{if(!DS.nativePngImportQuiet())return;schedulePngResume();},Math.max(1,nativePngImport.until-Date.now()));
  }
  function observeNativePngFile(event) {
    const field=event.target;
    if(!DS.state?.settings?.enabled || !pngEditorRoute() || !field?.matches?.('input[type="file"]') || field.closest?.('[data-ds-owned], [id^="ds-"], [class^="ds-"]'))return;
    if(!Array.from(field.files||[]).some(f=>f.type==='image/png'||/\.png$/i.test(f.name||'')))return;
    const now=Date.now();nativePngImportedFormRoute=location.href;nativePngImport={route:location.href,until:now+3000,cap:now+15000};
    DS.diagPerformance?.('native-png-import-quiet-start',{protected:true});schedulePngResume();
  }
  document.addEventListener('change',observeNativePngFile,true);
  document.addEventListener('input',observeNativePngFile,true);
  // Default visibility applies to newly initialized editors, not imported cards.
  DS.nativePngImportedEditor=()=>{if(nativePngImportedFormRoute!==location.href)nativePngImportedFormRoute='';return !!nativePngImportedFormRoute;};
  document.addEventListener('input',event=>{
    if(!DS.nativePngImportQuiet() || !event.target?.matches?.('textarea,input[type="text"],input:not([type]),[contenteditable="true"]') || event.target.closest?.('[data-ds-owned], [id^="ds-"]'))return;
    nativePngImport.until=Math.min(nativePngImport.cap,Math.max(nativePngImport.until,Date.now()+1200));schedulePngResume();
  },true);
  DS.syncNativeEditorAttachmentPicker = function syncNativeEditorAttachmentPicker(observeNativeCount = false) {
    if(DS.nativePngImportQuiet())return true;
    if (!DS.state?.settings?.enabled) { lastProtectedAttachment = null; return false; }
    const picker = DS.getNativeEditorAttachmentPicker();
    const previous = lastProtectedAttachment;
    if (picker === previous) {
      if (picker && observeNativeCount) recordAttachmentResultCount(picker);
      return !!picker;
    }
    lastProtectedAttachment = picker;
    lastAttachmentResultCount = null;
    attachmentCountSamples = 0;
    if (picker) {
      const targets = [picker, ...picker.querySelectorAll("[data-ds-hidden='1'],.ds-hidden,.ds-dimmed")];
      for (let el = picker.parentElement; el && el !== document.documentElement; el = el.parentElement) targets.push(el);
      for (const el of targets) {
        if (el.hasAttribute("data-ds-hidden") || el.classList.contains("ds-hidden") || el.classList.contains("ds-dimmed")) DS.unhideElement?.(el);
      }
      DS.runtimeLog?.("info", "native-attachment-picker", "Native editor attachment chooser protected");
      DS.diagPerformance?.("native-editor-attachment-picker-open", { protected: true });
      if (observeNativeCount) recordAttachmentResultCount(picker);
    } else if (previous) {
      DS.runtimeLog?.("info", "native-attachment-picker", "Native editor attachment chooser closed; QoL tools resumed");
      DS.diagPerformance?.("native-editor-attachment-picker-closed", { protected: false });
      DS.scheduleRun?.({ priority: "both", dirty: "all", source: "native-attachment-picker-closed" });
    }
    return !!picker;
  };

  DS.invalidatePageStateCache = function invalidatePageStateCache() {
    DS.nativePngImportedEditor?.();
    pageStateCacheHref = "";
    pageStateCache = null;
    stablePageElements.clear();
  };

  DS.getPageState = function getPageState(options = {}) {
    const href = String(location.href || "");
    if (!options.refresh && pageStateCache && pageStateCacheHref === href) return pageStateCache;

    const path = normalizedRoutePath();
    const singleChatMatch = path.match(/^\/chat\/([^/?#]+)(?:\/([^/?#]+))?/i);
    const storyModeMatch = path.match(/^\/story\/([^/?#]+)(?:\/([^/?#]+))?/i);
    const lorebookExplore = path === "/lorebooks/explore" || path.startsWith("/lorebooks/explore/");
    const rulebookExplore = path === "/rulebooks/explore" || path.startsWith("/rulebooks/explore/");
    const rulebookEditor = path === "/rulebooks/editor" || path.startsWith("/rulebooks/editor/") || path === "/rulebooks/create";
    const groupEditor = /^\/group\/(?:create|edit)(?:\/|$)/i.test(path);
    const myCreationsGroups = path === "/my-creations/groups" || path.startsWith("/my-creations/groups/");
    const rulebookMatch = path.match(/^\/rulebook\/([^/?#]+)/i);
    const botEditor = /^\/chatbot\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path);
    const botProfileMatch = !botEditor ? path.match(/^\/chatbot\/([^/?#]+)/i) : null;
    const lorebookEditor = /^\/lorebook\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path);
    const lorebookMatch = path.match(/^\/lorebook\/([^/?#]+)/i);
    const chatsPage = path === "/chats" || path.startsWith("/chats/");
    const chatRoot = path === "/chat";
    const favoriteBots = path === "/favorite-bots" || path.startsWith("/favorite-bots/");
    const publicCreator = /^\/creator\/[^/]+(?:\/|$)/i.test(path);
    const myCreationsChatbots = path === "/my-creations/chatbots" || path.startsWith("/my-creations/chatbots/");
    const myCreationsLorebooks = path === "/my-creations/lorebooks" || path.startsWith("/my-creations/lorebooks/");
    const myCreationsRulebooks = path === "/my-creations/rulebooks" || path.startsWith("/my-creations/rulebooks/");
    const personaPage = /^\/(?:persona|personas)(?:\/|$)/i.test(path);
    const home = path === "/";
    const singleChat = !!singleChatMatch;
    const chatList = chatsPage || chatRoot;
    const botProfile = !!botProfileMatch;
    const lorebookPage = path === "/lorebook" || path.startsWith("/lorebook/") || lorebookExplore || myCreationsLorebooks;
    const rulebookPage = path === "/rulebook" || path.startsWith("/rulebook/") || path === "/rulebooks" || path.startsWith("/rulebooks/") || myCreationsRulebooks;

    let routeType = "other";
    if (singleChat) routeType = "chat";
    else if (storyModeMatch) routeType = "story";
    else if (chatList) routeType = "chat-list";
    else if (botEditor) routeType = "bot-editor";
    else if (lorebookEditor) routeType = "lorebook-editor";
    else if (rulebookEditor) routeType = "rulebook-editor";
    else if (groupEditor) routeType = "group-editor";
    else if (myCreationsGroups) routeType = "group-listing";
    else if (lorebookExplore) routeType = "lorebook-explore";
    else if (rulebookExplore) routeType = "rulebook-explore";
    else if (lorebookMatch) routeType = "lorebook-public";
    else if (rulebookMatch) routeType = "rulebook-public";
    else if (botProfile) routeType = "bot-profile";
    else if (myCreationsChatbots) routeType = "creator-listing";
    else if (myCreationsLorebooks || path === "/lorebook") routeType = "lorebook-listing";
    else if (myCreationsRulebooks || path === "/rulebook" || path === "/rulebooks") routeType = "rulebook-listing";
    else if (personaPage) routeType = "persona";
    else if (home || favoriteBots || publicCreator || /^\/(?:search(?:-chatbot)?|discover|recommended(?:-bots)?|trending)(?:\/|$)/i.test(path)) routeType = "listing";

    pageStateCacheHref = href;
    pageStateCache = {
      href,
      path,
      routeType,
      isHome: home,
      isChatsPage: chatsPage,
      isChatRootPage: chatRoot,
      isChatListPage: chatList,
      isSingleChatPage: singleChat,
      chatId: singleChatMatch?.[1] || "",
      conversationId: singleChatMatch?.[2] || "",
      isStoryModePage: !!storyModeMatch,
      storyBotId: storyModeMatch?.[1] || "",
      storyId: storyModeMatch?.[2] || "",
      isBotEditor: botEditor,
      isBotProfilePage: botProfile,
      botId: botProfileMatch?.[1] || "",
      isLorebookEditor: lorebookEditor,
      isLorebookPage: lorebookPage,
      isLorebookExplorePage: lorebookExplore,
      lorebookId: lorebookMatch?.[1] && !["create", "edit"].includes(String(lorebookMatch[1]).toLowerCase()) ? lorebookMatch[1] : "",
      isRulebookEditor: rulebookEditor,
      isGroupEditor: groupEditor,
      isMyCreationsGroupsPage: myCreationsGroups,
      isRulebookPage: rulebookPage,
      isRulebookExplorePage: rulebookExplore,
      rulebookId: rulebookMatch?.[1] || "",
      isFavoriteBotsPage: favoriteBots,
      isPublicCreatorPage: publicCreator,
      isSubscribePage: path === "/subscribe" || path.startsWith("/subscribe/"),
      isMyCreationsChatbotsPage: myCreationsChatbots,
      isMyCreationsLorebooksPage: myCreationsLorebooks,
      isMyCreationsRulebooksPage: myCreationsRulebooks,
      isPersonaPage: personaPage,
      // Rulebooks are still early beta. Keep them out of the generic creator
      // runtime until dedicated Rulebook tooling exists, while still exposing
      // route flags so unrelated scanners can explicitly stay quiet there.
      isCreatorPage: botEditor || lorebookEditor || myCreationsChatbots || myCreationsLorebooks
    };
    return pageStateCache;
  };

  DS.getStablePageElement = function getStablePageElement(key, selector, root = document) {
    const cacheKey = String(key || selector || "");
    if (!cacheKey || !selector || !root?.querySelector) return null;
    const route = DS.getPageState?.().href || String(location.href || "");
    const cached = stablePageElements.get(cacheKey);
    if (cached?.route === route && cached.element?.isConnected) return cached.element;
    let element = null;
    try { element = root.querySelector(selector); } catch {}
    stablePageElements.set(cacheKey, { route, element });
    return element;
  };

  DS.isHomePage = () => !!DS.getPageState().isHome;
  DS.isChatsPage = () => !!DS.getPageState().isChatsPage;
  DS.isChatRootPage = () => !!DS.getPageState().isChatRootPage;
  DS.isChatListPage = () => !!DS.getPageState().isChatListPage;
  DS.isSingleChatPage = () => !!DS.getPageState().isSingleChatPage;
  DS.isStoryModePage = () => !!DS.getPageState().isStoryModePage;
  DS.isBotProfilePage = () => !!DS.getPageState().isBotProfilePage;
  DS.isFavoriteBotsPage = () => !!DS.getPageState().isFavoriteBotsPage;
  DS.isSubscribePage = () => !!DS.getPageState().isSubscribePage;
  DS.isMyCreationsChatbotsPage = () => !!DS.getPageState().isMyCreationsChatbotsPage;
  DS.isMyCreationsLorebooksPage = () => !!DS.getPageState().isMyCreationsLorebooksPage;
  DS.isMyCreationsRulebooksPage = () => !!DS.getPageState().isMyCreationsRulebooksPage;
  DS.isMyCreationsPage = () => {
    const page = DS.getPageState();
    return !!(page.isMyCreationsChatbotsPage || page.isMyCreationsLorebooksPage || page.isMyCreationsRulebooksPage);
  };
  DS.isLorebookPage = () => !!DS.getPageState().isLorebookPage;
  DS.isLorebookExplorePage = () => !!DS.getPageState().isLorebookExplorePage;
  DS.isRulebookPage = () => !!DS.getPageState().isRulebookPage;
  DS.isRulebookExplorePage = () => !!DS.getPageState().isRulebookExplorePage;
  DS.isGroupEditor = () => !!DS.getPageState().isGroupEditor;
  DS.isRulebookEditor = () => !!DS.getPageState().isRulebookEditor;

  DS.chatIdFromHref = function chatIdFromHref(href) {
    try {
      const url = new URL(href, location.origin);
      const match = url.pathname.match(/^\/chat\/([^/?#]+)/i);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  };

  // /chat/<character>/<conversation> is the real persisted chat scope.
  // The first segment is the character id, so using it alone makes local
  // per-chat tools leak state into every conversation with the same bot.
  // Fresh unsaved chats do not have the second segment yet; give those a
  // temporary page-session scope and expose it for a one-time handoff once
  // SpicyChat creates the conversation id.
  let draftChatScopeHref = "";
  let draftChatScopeBotId = "";
  let draftChatScopeKey = "";
  const recentDraftScopeByBot = new Map();

  DS.getCurrentChatScope = function getCurrentChatScope() {
    const page = DS.getPageState?.() || {};
    if (!page.isSingleChatPage || !page.chatId) return null;

    const botId = String(page.chatId || "").trim();
    const conversationId = String(page.conversationId || "").trim();
    if (!botId) return null;

    if (conversationId) {
      const draftKey = recentDraftScopeByBot.get(botId) || "";
      // Force a new temporary key if the user later starts another fresh chat
      // with this same bot at /chat/<character>.
      draftChatScopeHref = `persisted:${String(location.href || "")}`;
      return {
        key: `conversation:${conversationId}`,
        botId,
        conversationId,
        persisted: true,
        legacyKey: botId,
        draftKey
      };
    }

    const href = String(location.href || "");
    if (!draftChatScopeKey || draftChatScopeBotId !== botId || draftChatScopeHref !== href) {
      draftChatScopeKey = `draft:${botId}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
      draftChatScopeBotId = botId;
      draftChatScopeHref = href;
      recentDraftScopeByBot.set(botId, draftChatScopeKey);
    }

    return {
      key: draftChatScopeKey,
      botId,
      conversationId: "",
      persisted: false,
      legacyKey: botId,
      draftKey: draftChatScopeKey
    };
  };

  DS.botIdFromHref = function botIdFromHref(href) {
    if (!href) return null;

    const chatId = DS.chatIdFromHref?.(href);
    if (chatId) return chatId;

    try {
      const url = new URL(href, location.origin);
      const match = url.pathname.match(/^\/chatbot\/([^/?#]+)/i);
      if (match) {
        const value = String(match[1] || "").trim();
        if (["create", "edit"].includes(value.toLowerCase())) return null;
        return value || null;
      }

      // Some compact/WebView listing builds keep the character id in a query
      // parameter even when the visible card link itself is not /chatbot/<id>.
      // Accept only UUID-like values so generic ?id= pagination/search values
      // cannot be mistaken for chatbot ids.
      for (const key of ["chatbotId", "characterId", "botId", "chatbot_id", "character_id"]) {
        const value = String(url.searchParams.get(key) || "").trim();
        if (/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(value)) return value;
      }
      return null;
    } catch {
      return null;
    }
  };

  function botIdentityFromRawValue(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    const fromHref = DS.botIdFromHref?.(text) || DS.chatIdFromHref?.(text);
    if (fromHref) return String(fromHref).trim();
    const direct = text.match(/(?:^|[^0-9a-f])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[^0-9a-f]|$)/i);
    return direct?.[1] || "";
  }

  DS.cardBotIdentityCandidates = function cardBotIdentityCandidates(card, anchor = null) {
    const ids = [];
    const seen = new Set();
    const add = value => {
      const id = botIdentityFromRawValue(value);
      const key = String(id || "").trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      ids.push(String(id).trim());
    };

    add(anchor?.href || anchor?.getAttribute?.("href"));
    add(anchor?.getAttribute?.("data-href"));

    const root = card || anchor;
    if (!root?.querySelectorAll) return ids;

    for (const link of root.querySelectorAll("a[href], [data-href]")) {
      add(link.getAttribute?.("href") || link.href);
      add(link.getAttribute?.("data-href"));
    }

    // Android/WebView builds have occasionally moved the id off the anchor and
    // onto the card/wrapper. Keep this intentionally narrow to identity-looking
    // attributes instead of scanning every text node on the card.
    const identityNodes = [root, ...root.querySelectorAll("[data-bot-id], [data-chatbot-id], [data-character-id], [data-chat-id], [data-id]")];
    for (const node of identityNodes) {
      for (const name of ["data-bot-id", "data-chatbot-id", "data-character-id", "data-chat-id", "data-id", "id"]) {
        add(node.getAttribute?.(name));
      }
      const dataset = node.dataset || {};
      for (const [key, value] of Object.entries(dataset)) {
        if (!/(?:bot|chatbot|character|chat).*id|^id$/i.test(key)) continue;
        add(value);
      }
    }

    return ids;
  };

  DS.realClick = function realClick(el, options = {}) {
    if (!el) return false;
    // Only QoL's synthetic helper is guarded; user clicks remain native.
    if (DS.isNativeEditorAttachmentPickerOpen?.()) return false;

    if (options?.scroll === true) {
      try {
        el.scrollIntoView({
          block: "center",
          inline: "center"
        });
      } catch {}
    }

    try {
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new MouseEvent("mouseup", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true
        })
      );
    } catch {}

    el.click();
    return true;
  };

  const nativeNavigationShellSelector = "nav[data-testid='Navigation'],[data-testid='NavigationRoot'],[data-testid='NavigationScrollArea'],[data-testid='NavigationHeader'],[data-testid='NavigationPinnedFooter']";
  DS.isProtectedNavigationShell = el => !!(el?.matches?.(nativeNavigationShellSelector) || el?.querySelector?.(nativeNavigationShellSelector));
  DS.isProtectedPageShell = el => !!(el?.matches?.("#root,body,html,main,[role='main'],[data-testid='AppLayout'],[data-testid='PersistentTopBar'],[data-testid='SearchClientCharacterListingBody'],[data-testid='CharacterListingResults'],[data-testid='Hits']") || DS.isProtectedNavigationShell(el));
  DS.restoreProtectedNavigationShells = () => {
    let restored = 0;
    for (const el of DS.qsa("[data-ds-hidden='1'][data-ds-reason]")) {
      if (!DS.isProtectedNavigationShell(el)) continue;
      DS.unhideElement(el); restored++;
    }
    if (restored) DS.runtimeLog?.("warn", "sidebar", "Restored QoL-hidden native navigation shells", { restored });
    return restored;
  };
  DS.hideElement = function hideElement(el, reason = "") {
    if (!el) return;
    if (DS.isProtectedPageShell(el)) {
      if (el.dataset?.dsHidden === "1" && el.dataset?.dsReason) DS.unhideElement(el);
      const perf = DS.state?.runtimePerformance;
      if (perf) perf.preventedNativeShellHides = Number(perf.preventedNativeShellHides || 0) + 1;
      return;
    }
    if (DS.isNativeEditorAttachmentTarget?.(el)) return;
    if (el instanceof Element && DS.isSingleChatPage?.()) {
      const selector = "[data-testid^='GroupChatCharacterSelector-']";
      if (el.matches?.(selector) || el.querySelector?.(selector) || el.closest?.(selector)) return;
      if (String(reason).startsWith("ad-banner") && (el.closest?.("[data-testid='ChatMessageList'],[data-testid='ChatHeroPersonaPill'],[data-testid='ChatComposer']") || el.querySelector?.("[data-testid='ChatMessageList'],[data-testid='ChatHeroPersonaPill'],[data-testid='ChatComposer']"))) return;
    }

    // Optional interface cleanup must never hide native chat history or one
    // of its ancestors. A broad promotional/sidebar selector can otherwise
    // hide the whole conversation with the shared .ds-hidden class.
    // Check only at the point where an optional feature requests a hide;
    // don't add observers, scans or automatic history repairs.
    if ((DS.isSingleChatPage?.() || /^\/(?:[a-z]{2}\/)?chat\/[^/]+/i.test(String(location.pathname || ""))) &&
        el instanceof Element &&
        // #root and the native chat's main region must remain accessible even
        // before React mounts the first message. Otherwise a broad selector
        // could hide a still-loading chat and the later messages would inherit
        // that hidden ancestor. Respect intentional small-control hides.
        (el.matches?.("#root,main,[role='main'],[data-testid='ChatMessages']") ||
         el.matches?.("div[id^='message-']") ||
         el.querySelector?.("div[id^='message-'],textarea[placeholder*='Message'],[data-testid='ChatV2MessageBox-Textarea-Input']"))) {
      const perf = DS.state?.runtimePerformance;
      if (perf) perf.preventedChatContainerHides = Number(perf.preventedChatContainerHides || 0) + 1;
      return;
    }

    const wantedReason = String(reason || "");
    if (el.dataset.dsHidden !== "1") el.dataset.dsHidden = "1";
    if (el.dataset.dsReason !== wantedReason) el.dataset.dsReason = wantedReason;
    if (!el.classList.contains("ds-hidden")) el.classList.add("ds-hidden");
  };

  DS.unhideElement = function unhideElement(el) {
    if (!el) return;

    const hasHiddenClass = el.classList.contains("ds-hidden");
    const hasDimmedClass = el.classList.contains("ds-dimmed");
    const hasHiddenState = el.hasAttribute("data-ds-hidden");
    const hasReason = el.hasAttribute("data-ds-reason");
    if (!hasHiddenClass && !hasDimmedClass && !hasHiddenState && !hasReason) return;

    if (hasHiddenClass) el.classList.remove("ds-hidden");
    if (hasDimmedClass) el.classList.remove("ds-dimmed");
    if (hasHiddenState) delete el.dataset.dsHidden;
    if (hasReason) delete el.dataset.dsReason;
  };

  DS.setAttributeIfChanged = function setAttributeIfChanged(el, name, value) {
    if (!el || !name) return false;
    const wanted = String(value ?? "");
    if (el.getAttribute(name) === wanted) return false;
    el.setAttribute(name, wanted);
    return true;
  };

  DS.setDatasetIfChanged = function setDatasetIfChanged(el, key, value) {
    if (!el?.dataset || !key) return false;
    const wanted = String(value ?? "");
    if (el.dataset[key] === wanted) return false;
    el.dataset[key] = wanted;
    return true;
  };

  DS.setTextIfChanged = function setTextIfChanged(el, value) {
    if (!el) return false;
    const wanted = String(value ?? "");
    if (el.textContent === wanted) return false;
    el.textContent = wanted;
    return true;
  };

  DS.setClassState = function setClassState(el, className, enabled) {
    if (!el || !className) return false;
    const has = el.classList.contains(className);
    if (!!enabled === has) return false;
    el.classList.toggle(className, !!enabled);
    return true;
  };

  // Shared MutationObserver guard. Several QoL features watch broad SpicyChat
  // subtrees, and without a common ownership check one feature can wake another
  // simply by adding/updating its own controls. Keep this intentionally
  // conservative: it only classifies nodes that are explicitly QoL-owned.
  DS.isQolOwnedNode = function isQolOwnedNode(node) {
    const el = node instanceof Element ? node : node?.parentElement;
    if (!el) return false;
    // CSS decoration on a *native* React message/card never gives QoL
    // ownership of that node or its children. Otherwise streaming tokens and
    // toolbar remounts can be wrongly discarded as "QoL-only" mutations.
    const ownedRootSelector = [
      "[data-ds-owned='1']", "[data-ds-owner='qol']",
      "[id^='ds-']", "#ds-qol-panel", "#ds-chat-export-modal",
      ".ds-qol-swipe-jump", ".ds-message-quick-actions",
      ".ds-message-quick-action", ".ds-message-bookmark-button",
      ".ds-generation-metadata", ".ds-translation-output",
      ".ds-rp-repair-toggle", ".ds-rp-repair-output"
    ].join(",");
    return !!el.closest?.(ownedRootSelector);
  };

  DS.mutationIsQolOnly = function mutationIsQolOnly(mutation) {
    if (!mutation) return false;
    const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
    const nodes = [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])];

    // QoL decorates *native* listing grids/cards with ds-* classes. A React
    // insertion into one of those elements remains a native mutation, even
    // when its parent has ds-grid-dense or ds-listing-card-lite. Otherwise a
    // refreshed blocked card can bypass the observer's re-hide pass entirely.
    if (mutation.type === "childList" && nodes.some(node =>
      node instanceof Element && (
        node.matches?.('[data-testid="CharacterCard"], a[aria-label^="chat-with-"][href*="/chat/"]') ||
        node.querySelector?.('[data-testid="CharacterCard"], a[aria-label^="chat-with-"][href*="/chat/"]')
      )
    )) return false;

    if (target && DS.isQolOwnedNode(target)) return true;
    if (!nodes.length) return false;
    return nodes.every(node => DS.isQolOwnedNode(node));
  };

  DS.mutationsHaveNativeChanges = function mutationsHaveNativeChanges(mutations) {
    return Array.from(mutations || []).some(mutation => !DS.mutationIsQolOnly?.(mutation));
  };

  DS.searchableTextForMatching = function searchableTextForMatching(value) {
    let text = "";

    try {
      text = typeof DS.normalizeTextForMatching === "function"
        ? DS.normalizeTextForMatching(value, { stripDecorativeSymbols: true })
        : String(value || "");
    } catch {
      text = String(value || "");
    }

    return text
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  };

  DS.matchesSearchTerm = function matchesSearchTerm(text, term) {
    const haystack = DS.searchableTextForMatching(text);
    const needle = DS.searchableTextForMatching(term);

    if (!haystack || !needle) return false;

    return ` ${haystack} `.includes(` ${needle} `);
  };

  DS.unhideAllDragonScriptElements = function unhideAllDragonScriptElements(reasonPrefix = "") {
    DS.qsa('[data-ds-hidden="1"]').forEach(el => {
      const reason = String(el.dataset.dsReason || "");

      if (reasonPrefix && !reason.startsWith(reasonPrefix)) {
        return;
      }

      DS.unhideElement(el);
    });

    DS.qsa('.ds-dimmed').forEach(el => {
      if (!el.dataset.dsHidden) {
        el.classList.remove("ds-dimmed");
      }
    });

    // Compact-listing mode adds this helper class only to card grids. Always
    // remove any stale markers when QoL is disabled so a past bad match can
    // never keep SpicyChat's outer app grid in a squeezed/reordered state.
    DS.qsa('.ds-grid-dense').forEach(el => el.classList.remove('ds-grid-dense'));
  };

  // Website-only SCT navigation. No project lookup, account token, fetch or
  // managed credential is needed. Fail closed when native identity is unclear.
  const sctLinks = new Set();
  const sctUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const sctCardSelector = '[data-testid="CharacterCard"],[data-testid="ChatbotCard"],[data-testid="GroupCard"],[data-testid="GroupchatCard"],[data-testid="GroupChatCard"]';
  const sctOwnedRoutes = {'/my-creations/chatbots':'chatbot','/my-creations/lorebooks':'lorebook','/my-creations/rulebooks':'rulebook','/my-creations/groups':'group'};
  const sctPath = () => DS.normalizedRoutePath?.() || location.pathname.replace(/\/+$/, '') || '/';
  function sctLinkPath(anchor) {
    if (!anchor || anchor.closest('[data-ds-owned="1"],.sc-ext-overlay,.sc-ext-modal-backdrop')) return '';
    try { const url = new URL(anchor.getAttribute('href') || '', location.origin); return url.origin === location.origin ? url.pathname.replace(/\/+$/, '') : ''; } catch { return ''; }
  }
  function sctResolve(card, path=sctPath()) {
    if (!card?.isConnected || DS.isNativePickerSurface?.(card) || DS.containsNativePickerSurface?.(card)) return null;
    const owned = sctOwnedRoutes[path];
    if (owned === 'rulebook') {
      if (!card.matches('[data-testid="RulebookDraftsList"] article[data-rulebook-id]') || !card.querySelector('[data-testid$="-OpenButton"]')) return null;
      const id = card.getAttribute('data-rulebook-id');
      return sctUuid.test(id || '') ? {kind:owned,id:id.toLowerCase(),mode:'native'} : null;
    }
    if (owned) {
      if (!card.matches(sctCardSelector)) return null;
      const ids = new Set(), visibleIds = new Set();
      for (const a of card.querySelectorAll('a[href]')) {
        const p=sctLinkPath(a), match=p.match(new RegExp('^/'+owned+'/(?:edit/([0-9a-f-]+)|([0-9a-f-]+)/edit)$','i'));
        const id=match?.[1] || match?.[2]; if (sctUuid.test(id || '')) ids.add(id.toLowerCase());
        if(a.matches('[data-testid="CharacterCardMedia-ImageLink"],[data-testid="CharacterCardHeader-TitleLink"],[data-testid="GroupCard-TitleLink"],[data-testid="GroupchatCard-TitleLink"],[data-testid="GroupChatCard-TitleLink"]')){const m=p.match(/^\/(chat|chatbot|lorebook|group)\/([0-9a-f-]+)$/i);if(m&&sctUuid.test(m[2]))visibleIds.add(m[2].toLowerCase());}
      }
      // The existing My Creations shortcuts use native menu-bearing cards and
      // their native resource links (not conversation-list links). Reuse that
      // evidence even if the separate QoL pencil button is disabled.
      if(ids.size===1 && [...visibleIds].every(id=>ids.has(id)))return {kind:owned,id:[...ids][0],mode:'native'};
      if(ids.size===0&&visibleIds.size===1&&['chatbot','lorebook'].includes(owned)&&card.querySelector('button[data-testid="CharacterCardHeader-MenuTrigger"]:has(svg.lucide-ellipsis-vertical)')){
        const id=[...visibleIds][0],expected=owned==='chatbot'?new Set(['/chat/'+id,'/chatbot/'+id]):new Set(['/lorebook/'+id]);
        if([...card.querySelectorAll('a[data-testid="CharacterCardMedia-ImageLink"],a[data-testid="CharacterCardHeader-TitleLink"]')].some(a=>expected.has(sctLinkPath(a).toLowerCase())))return {kind:owned,id,mode:'native'};
      }return null;
    }
    if (path==='/rulebooks/explore') {
      if (!card.matches('[data-testid="RulebookListCard"][data-rulebook-id]') || !card.querySelector('[data-testid="RulebookListCard-OpenButton"]')) return null;
      const id=card.getAttribute('data-rulebook-id'); return sctUuid.test(id || '') ? {kind:'rulebook',id:id.toLowerCase(),mode:'reference'} : null;
    }
    const lorebook=path==='/lorebooks/explore';
    if (!lorebook && !(path==='/' || path==='/discover' || /^\/creator\/[^/]+$/i.test(path))) return null;
    if (!card.matches(sctCardSelector) || card.querySelector('button[aria-label="Private" i],button[aria-label="Hidden" i],button[aria-label="Unlisted" i]')) return null;
    const ids=new Map();
    for (const a of card.querySelectorAll('a[href]')) {
      const p=sctLinkPath(a);
      if (/^\/(?:chatbot|lorebook|group)\/edit\//i.test(p) || /^\/(?:chatbot|lorebook|group)\/[^/]+\/edit$/i.test(p)) return null;
      // Only native media/title links from an explicitly public listing.
      if (!a.matches('[data-testid="CharacterCardMedia-ImageLink"],[data-testid="CharacterCardHeader-TitleLink"],[data-testid="GroupCard-TitleLink"],[data-testid="GroupchatCard-TitleLink"],[data-testid="GroupChatCard-TitleLink"]')) continue;
      const m=p.match(/^\/(chat|chatbot|lorebook|group)\/([0-9a-f-]+)$/i);
      if (!m || !sctUuid.test(m[2])) continue;
      const kind=m[1].toLowerCase()==='chat'?'chatbot':m[1].toLowerCase();
      if(kind==='chatbot'&&(card.matches('[data-testid="GroupCard"],[data-testid="GroupchatCard"],[data-testid="GroupChatCard"]')||DS.isGroupChatCard?.(card)))continue;
      if (lorebook ? kind!=='lorebook' : !['chatbot','group'].includes(kind)) continue;
      ids.set(kind+':'+m[2].toLowerCase(),{kind,id:m[2].toLowerCase(),mode:'reference'});
    }
    return ids.size===1 ? [...ids.values()][0] : null;
  }
  function sctEnabled(mode) {
    const s=DS.state?.settings || {};
    return s.enabled===true && !DS.isQolPausedForTab?.() && !DS.isQolWorkerTab?.() && DS.canStartForegroundWork?.()!==false &&
      s[mode==='native'?'showSctOwnedActions':'showSctReferenceActions']===true;
  }
  const sctLookupEnabled = () => DS.state?.settings?.enabled===true && DS.state?.settings?.showSctAssociationLookup===true && !DS.isQolPausedForTab?.() && !DS.isQolWorkerTab?.() && DS.canStartForegroundWork?.()!==false;
  DS.getPrivateReviewPublicTags = card => [...new Set([...(card?.querySelectorAll('[data-testid="CharacterCardTagRow"] button[aria-label], [data-testid="CharacterCardTagRow"] [data-tag-name]')||[])].map(n=>(n.getAttribute('data-tag-name')||n.getAttribute('aria-label')||'').trim()).filter(Boolean))].slice(0,12);
  DS.isPrivateReviewBotCard = (card,anchor,id) => {if(!card?.matches('[data-testid="CharacterCard"],[data-testid="ChatbotCard"]')||!sctUuid.test(id||'')||DS.isChatListPage?.()||DS.isGroupChatCard?.(card)||DS.isNativePickerSurface?.(card)||DS.containsNativePickerSurface?.(card))return false;const p=sctLinkPath(anchor);return p.toLowerCase()==='/chatbot/'+id.toLowerCase()||p.toLowerCase()==='/chat/'+id.toLowerCase()&&anchor.matches('[data-testid="CharacterCardMedia-ImageLink"],[data-testid="CharacterCardHeader-TitleLink"]');};
  DS.sctQuickAccessUrl = function sctQuickAccessUrl(record) {
    if (!record || !['chatbot','lorebook','rulebook','group'].includes(record.kind) || !['native','reference'].includes(record.mode) || !sctUuid.test(record.id||'')) return '';
    return 'https://spicychat-creatortools.drache.uk/library#'+record.mode+'='+record.kind+':'+record.id.toLowerCase();
  };
  DS.removeSctQuickAccess = () => { for(const link of sctLinks)link.remove(); sctLinks.clear(); };
  DS.applySctQuickAccess = function applySctQuickAccess() {
    const path=sctPath(), mode=sctOwnedRoutes[path]?'native':'reference';
    if(!sctEnabled(mode)&&!(mode==='native'&&sctLookupEnabled())&&!(reviewEnabled()&&(path==='/lorebooks/explore'||path==='/rulebooks/explore'||['lorebook','rulebook'].includes(sctOwnedRoutes[path])))){DS.removeSctQuickAccess();return;}
    const allowed=mode==='native'||path==='/rulebooks/explore'||path==='/lorebooks/explore'||path==='/'||path==='/discover'||/^\/creator\/[^/]+$/i.test(path);
    if(!allowed||(!sctEnabled(mode)&&!(mode==='native'&&sctLookupEnabled())&&!reviewEnabled())){DS.removeSctQuickAccess();return;}
    const rulebook=path==='/rulebooks/explore'||sctOwnedRoutes[path]==='rulebook';
    const cards=rulebook?document.querySelectorAll(mode==='native'?'[data-testid="RulebookDraftsList"] article[data-rulebook-id]':'[data-testid="RulebookListCard"][data-rulebook-id]'):
      (mode==='reference'&&!path.includes('lorebook')) && typeof DS.collectCards==='function'
        ? [...new Set([...(DS.collectCards()||[]).map(x=>x.card).filter(Boolean),...document.querySelectorAll('[data-testid="GroupCard"],[data-testid="GroupchatCard"],[data-testid="GroupChatCard"]')])]
        : document.querySelectorAll(sctCardSelector);
    const live=new Set();
    for(const card of cards){
      const record=sctResolve(card,path),href=DS.sctQuickAccessUrl(record);
      if(!href || card.closest('[data-ds-owned="1"],.sc-ext-overlay'))continue;
      if(reviewEnabled()&&['lorebook','rulebook'].includes(record.kind)){
        let review=card.querySelector(':scope > .ds-sct-resource-review');
        if(!review){review=document.createElement('button');review.type='button';review.className='ds-sct-resource-review';review.dataset.dsOwned='1';review.textContent='Private review';review.style.cssText='position:relative;z-index:3;align-self:flex-start;margin:4px;padding:5px 8px;border:1px solid #64748b;border-radius:6px;color:inherit;font-size:12px';
          review.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const now=sctResolve(card);if(!reviewEnabled()||!now||DS.sctQuickAccessUrl(now)!==review.dataset.identity||review.dataset.route!==location.href)return;const identity=review.dataset.identity, route=review.dataset.route;const meta=now.kind==='rulebook'?DS.getPublicRulebookCardMeta?.(card):null;DS.openPrivateReview?.({kind:now.kind,id:now.id,name:meta?.name||card.querySelector('[data-testid="CharacterCardHeader-TitleLink"]')?.textContent||now.id,creator:meta?.creators?.[0]||''},()=>card.isConnected&&DS.sctQuickAccessUrl(sctResolve(card))===identity&&location.href===route);});card.append(review);}
        if(review.dataset.identity!==href)review.dataset.identity=href;if(review.dataset.route!==location.href)review.dataset.route=location.href;live.add(review);sctLinks.add(review);
      }
      if(record.mode==='native'&&sctLookupEnabled()){
        let lookup=card.querySelector(':scope > .ds-sct-association-lookup');
        if(!lookup){
          lookup=document.createElement('button');lookup.type='button';lookup.className='ds-sct-association-lookup';lookup.dataset.dsOwned='1';lookup.textContent='Check SCT association';
          lookup.style.cssText='position:relative;z-index:3;align-self:flex-start;max-width:100%;margin:4px;padding:5px 8px;border:1px solid #64748b;border-radius:6px;color:inherit;font-size:12px';
          lookup.addEventListener('click',async event=>{
            event.preventDefault();event.stopPropagation();
            const now=sctResolve(card);
            if(!event.isTrusted||!sctLookupEnabled()||now?.mode!=='native'||DS.sctQuickAccessUrl(now)!==lookup.dataset.identity||lookup.dataset.route!==location.href||lookup.disabled)return;
            lookup.disabled=true;
            try {const result=await chrome.runtime.sendMessage({type:'DS_OPEN_SCT_ASSOCIATION_LOOKUP',kind:now.kind,nativeId:now.id});if(!result?.ok)throw Error();}
            catch {if(lookup.isConnected)lookup.textContent='Check unavailable — use SCT';}
            finally {lookup.disabled=false;}
          });card.append(lookup);
        }
        if(lookup.dataset.identity!==href)lookup.dataset.identity=href;if(lookup.dataset.route!==location.href)lookup.dataset.route=location.href;live.add(lookup);sctLinks.add(lookup);
      }
      if(!sctEnabled(record.mode))continue;
      let link=card.querySelector(':scope > .ds-sct-quick-access');
      if(!link){
        link=document.createElement('a');link.className='ds-sct-quick-access';link.dataset.dsOwned='1';link.target='_blank';link.rel='noopener noreferrer';
        link.style.cssText='position:relative;z-index:3;display:block;align-self:flex-start;max-width:100%;box-sizing:border-box;padding:5px 8px;margin:4px;color:inherit;border:1px solid #64748b;border-radius:6px;font-size:12px;text-decoration:none;overflow-wrap:anywhere';
        const guard=event=>{event.stopPropagation();const now=sctResolve(card);if(!sctEnabled(now?.mode)||DS.sctQuickAccessUrl(now)!==link.href||link.dataset.route!==location.href){event.preventDefault();link.remove();sctLinks.delete(link);}};
        link.addEventListener('click',guard);link.addEventListener('auxclick',guard);
        card.append(link);
      }
      const label=record.mode==='native'?'Open / manage in SCT':'Save as Reference';
      if(link.href!==href)link.href=href;if(link.textContent!==label)link.textContent=label;
      if(link.dataset.route!==location.href)link.dataset.route=location.href;live.add(link);sctLinks.add(link);
    }
    for(const link of sctLinks)if(!live.has(link)){link.remove();sctLinks.delete(link);}
  };

  // Private QoL reviews. Explicit account verification uses the existing native
  // Stats reader. Never put reviews into public metadata, telemetry or SCT.
  const reviewUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const reviewDimensions = [['greeting','Greeting quality'],['consistency','Character consistency'],['writing','Writing quality'],['rp','RP potential'],['lorebook','Lorebook quality'],['originality','Originality'],['enjoyment','Overall enjoyment']];
  const privateReviewPrefix='dsqPrivateReviewsV1:';
  const reviewEnabled=()=>DS.state?.settings?.enabled===true&&DS.state?.settings?.enablePrivateReviews===true&&!DS.isQolPausedForTab?.()&&!DS.isQolWorkerTab?.()&&DS.canStartForegroundWork?.()!==false;
  const short=(v,n)=>typeof v==='string'?v.slice(0,n):'';
  const stars=v=>Number.isInteger(v)&&v>=1&&v<=5?v:null;
  let activeReview=null;
  DS.closePrivateReview=()=>{activeReview?.close?.();activeReview=null;};
  async function privateReviewAccount(){
    if(!reviewEnabled()||typeof DS.readPrivateReviewAccount!=='function')throw Error('Verified SpicyChat account unavailable.');
    const id=await DS.readPrivateReviewAccount();
    if(!reviewEnabled()||typeof id!=='string'||!id.length||id.length>160||/[\s\x00-\x1f\x7f]/.test(id))throw Error('Verify the SpicyChat account first.');
    const canonical=reviewUuid.test(id)?id.toLowerCase():id;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+canonical));
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function reviewStore(raw){
    if(raw===undefined)return {version:1,records:{}};
    if(!raw||raw.version!==1||!raw.records||typeof raw.records!=='object'||Array.isArray(raw.records)||Object.keys(raw.records).length>5000)throw Error('Private review storage is invalid; nothing overwritten.');
    return raw;
  }
  function cleanReview(input,prior,record,now=Date.now()){
    const rating=stars(input.rating);if(rating===null&&record.kind==='chatbot')throw Error('Choose an overall rating of 1–5 stars.');
    const dimensions={};for(const [key] of reviewDimensions){const v=stars(input.dimensions?.[key]);if(v!==null)dimensions[key]=v;}
    now=Math.max(now,(prior?.updatedAt||0)+1);
    const oldHistory=Array.isArray(prior?.history)?prior.history.filter(r=>stars(r?.rating)!==null&&Number.isFinite(r.at)).slice(-39):[];
    if(rating!==null&&(!prior||prior.rating!==rating))oldHistory.push({rating,at:now});
    return {kind:record.kind,id:record.id,name:short(record.name||prior?.name,200),creator:short(record.creator||prior?.creator,160),tags:Array.isArray(record.tags)&&record.tags.length?record.tags.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,100)):(prior?.tags||[]),rating,dimensions,...(typeof record.publicScore==='number'&&Number.isFinite(record.publicScore)?{publicScore:record.publicScore}:typeof prior?.publicScore==='number'&&Number.isFinite(prior.publicScore)?{publicScore:prior.publicScore}:{}),review:short(input.review,8000),learn:input.learn!==false,model:short(input.model,160),profile:short(input.profile,160),createdAt:Number.isFinite(prior?.createdAt)?prior.createdAt:now,updatedAt:now,history:oldHistory,
      feedback:['positive','negative','neutral'].includes(input.feedback)?input.feedback:'',savedForLater:record.kind!=='chatbot'&&input.savedForLater===true,folder:short(input.folder,120),personalTags:short(input.personalTags,600).split(',').map(x=>x.trim()).filter(Boolean).slice(0,24),note:short(input.note,2000)};
  }
  DS.openPrivateReview=async function openPrivateReview(record,guard=()=>true){
    DS.closePrivateReview();
    if(!reviewEnabled()||!['chatbot','lorebook','rulebook'].includes(record?.kind)||!reviewUuid.test(record?.id||'')||!guard())return;
    record={...record,id:record.id.toLowerCase()};
    const route=location.href,owner=DS.foregroundWorkToken?.(),dialog=document.createElement('dialog');
    dialog.id='ds-private-review';dialog.dataset.dsOwned='1';dialog.style.cssText='width:min(600px,92vw);max-height:86vh;overflow:auto;padding:16px;border:1px solid #64748b;border-radius:10px;background:Canvas;color:CanvasText;box-sizing:border-box';
    const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
    const status=node('p','Verifying account…');status.setAttribute('role','status');
    const session={close:()=>{dialog.remove();document.removeEventListener('visibilitychange',hidden);if(activeReview===session)activeReview=null;}};
    const current=()=>activeReview===session&&dialog.isConnected&&location.href===route&&reviewEnabled()&&DS.foregroundWorkCurrent?.(owner)!==false&&guard();
    const hidden=()=>{if(document.hidden)session.close();};
    activeReview=session;document.addEventListener('visibilitychange',hidden);
    dialog.addEventListener('cancel',e=>{e.preventDefault();session.close();});
    const close=node('button','Close');close.type='button';close.onclick=session.close;
    dialog.append(node('h2','Private QoL review'),node('p',short(record.name,200)||'Selected resource'),node('p','Only your local QoL data. This is not a native vote or public score.'),status,close);document.body.append(dialog);
    try{dialog.showModal();}catch{session.close();return;}
    try{
      const account=await privateReviewAccount();if(!current()){session.close();return;}
      const key=privateReviewPrefix+account, rid=record.kind+':'+record.id;
      const stored=reviewStore((await DS.storageGet([key]))[key]);if(!current()){session.close();return;}
      const prior=stored.records[rid],version=prior?.updatedAt??null;
      const form=node('form');form.style.cssText='display:grid;gap:8px;margin-top:12px';
      function field(label,el){const wrap=node('label');wrap.style.cssText='display:grid;gap:4px';wrap.append(node('span',label),el);el.style.cssText='max-width:100%;padding:6px;border:1px solid #64748b;border-radius:5px;background:Canvas;color:CanvasText';form.append(wrap);return el;}
      function rate(label,value){const sel=node('select');sel.append(new Option('Not rated',''));for(let i=1;i<=5;i++)sel.append(new Option('★'.repeat(i)+' ('+i+'/5)',String(i)));sel.value=String(stars(value)??'');return field(label,sel);}
      function input(label,value,max,area=false){const el=node(area?'textarea':'input');el.maxLength=max;el.value=value||'';if(area)el.rows=4;return field(label,el);}
      const overall=rate('Overall personal rating',prior?.rating);overall.required=record.kind==='chatbot';
      const dimensions={};if(record.kind==='chatbot')for(const [k,label] of reviewDimensions)dimensions[k]=rate(label,prior?.dimensions?.[k]);
      const review=input('Written review',prior?.review,8000,true),model=record.kind==='chatbot'?input('AI model (if known)',prior?.model,160):null,profile=record.kind==='chatbot'?input('Generation profile (if known)',prior?.profile,160):null;
      const learn=node('input');learn.type='checkbox';learn.checked=prior?.learn!==false;if(record.kind==='chatbot')field('Include in QoL recommendation learning',learn);
      const feedback=node('select');for(const [v,t] of [['','No explicit preference'],['positive','More like this'],['negative','Less like this'],['neutral','Neutral']])feedback.append(new Option(t,v));feedback.value=prior?.feedback||'';field('Preference feedback (does not block or vote)',feedback);
      const later=node('input');later.type='checkbox';later.checked=prior?.savedForLater===true;if(record.kind!=='chatbot')field('Save for Later (private)',later);
      const folder=record.kind!=='chatbot'?input('Personal folder',prior?.folder,120):null,personalTags=record.kind!=='chatbot'?input('Personal tags (comma separated)',prior?.personalTags?.join(', '),600):null,note=record.kind!=='chatbot'?input('Private note',prior?.note,2000,true):null;
      if(prior)form.append(node('small','Created '+new Date(prior.createdAt).toLocaleString()+' · Updated '+new Date(prior.updatedAt).toLocaleString()));
      const save=node('button','Save private review');save.type='submit';const del=node('button','Delete review');del.type='button';del.hidden=!prior;form.append(save,del);dialog.append(form);status.textContent='Verified account · Local only';
      let busy=false;
      async function write(remove){
        if(busy||!current())return;if(remove&&!confirm('Delete this private review? Native ratings stay unchanged.'))return;
        if(!navigator.locks?.request){status.textContent='Safe cross-tab storage locking unavailable.';return;}
        busy=true;save.disabled=del.disabled=true;
        try{await navigator.locks.request('dsq-private-reviews:'+account,async()=>{
          if(!current()||await privateReviewAccount()!==account||!current())throw Error('Account or page changed. Nothing saved.');
          const latest=reviewStore((await DS.storageGet([key]))[key]);if(!current())throw Error('Page changed.');
          const previous=latest.records[rid];if((previous?.updatedAt??null)!==version)throw Error('Review changed in another tab. Reopen to edit the latest version.');
          if(remove)delete latest.records[rid];else{
            if(!previous&&Object.keys(latest.records).length>=5000)throw Error('Private review limit reached.');
            latest.records[rid]=cleanReview({rating:Number(overall.value),dimensions:Object.fromEntries(Object.entries(dimensions).map(([k,v])=>[k,Number(v.value)])),review:review.value,learn:learn.checked,model:model?.value,profile:profile?.value,feedback:feedback.value,savedForLater:later.checked,folder:folder?.value,personalTags:personalTags?.value,note:note?.value},previous,record);
          }
          if(!current()||await DS.storageSet({[key]:latest},{immediate:true})!==true)throw Error('Could not confirm review storage.');
        });if(current()){DS.setQuickStatus?.(remove?'Private review deleted.':'Private review saved.');session.close();}}
        catch(e){if(current())status.textContent=String(e.message||e).slice(0,240);}
        finally{busy=false;save.disabled=del.disabled=false;}
      }
      form.addEventListener('submit',e=>{e.preventDefault();void write(false);});del.onclick=()=>write(true);
    }catch(e){if(current())status.textContent=String(e.message||e).slice(0,240);else session.close();}
  };

})();
}
