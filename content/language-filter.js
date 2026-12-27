if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  const LEGACY_NAMES = {
    en: "English",
    de: "German",
    ru: "Russian / Cyrillic",
    ja: "Japanese",
    ko: "Korean",
    zh: "Chinese",
    ar: "Arabic",
    he: "Hebrew",
    th: "Thai",
    hi: "Hindi / Devanagari",
    el: "Greek",
    es: "Spanish",
    fr: "French",
    it: "Italian",
    pt: "Portuguese",
    nl: "Dutch",
    pl: "Polish",
    tr: "Turkish",
    ms: "Malay / Indonesian",
    vi: "Vietnamese"
  };

  const engine = globalThis.DSQLanguageEvidence;
  if(!DS||!engine)return; // fail open if a custom build omits the shared helper
  const LANGUAGE_NAMES = {...engine.names, ...engine.groups};
  const LANGUAGE_CACHE_KEY = "detectedBotLanguagesV1";
  const LANGUAGE_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const languageCache = new Map();
  const languageFetchQueue = [];
  const languageFetchPending = new Set();
  const languageAttempted = new Set();
  let languageCacheLoaded = false;
  let languageCacheLoadPromise = null;
  let languageCacheSaveTimer = null;
  let languageFetchRunning = false;

  const LATIN_WORDS = {
    en: ["the","and","you","your","with","for","from","this","that","are","was","have","has","they","their","about","into","would","could","should","when","where"],
    de: ["der","die","das","und","ist","nicht","mit","für","ich","du","sie","wir","ein","eine","auf","aus","dem","den","aber","auch","oder","wenn"],
    es: ["el","la","los","las","que","de","del","con","para","por","una","uno","eres","está","esta","como","pero","cuando","donde","tiene","sus","muy","más","mas","sin","sobre","entre","ella","él","hombre","mujer","chica","chico","cuerpo","suave","pesado","pesada","obsceno","obscena","pervertido","pervertida","extremadamente","caótico","caótica","caotico","caotica","quiere","quiero","quieres","puede","puedo","puedes","tengo","tienes","dormir","contigo","conmigo","temo","miedo","oscuridad","porque","porqué","siempre","nunca","solo","sola","corrupción","corrupcion","femenina","femenino","novio","novia","ciudad","chico","chica","hacia","desde","vida","amor","este","esta","libro","tradición","tradicion","explicación","explicacion","fusiona","embriagador","embriagadora","acaba","salvar","están","estan","tejado","techo","culona","dicho","dicha","encuentra","sucede","historia","personaje"],
    fr: ["le","la","les","des","une","un","avec","pour","dans","est","vous","tu","elle","il","mais","comme","quand","où","sur","pas","son"],
    it: ["il","lo","la","gli","le","una","uno","con","per","che","sei","è","sono","ma","come","quando","dove","non","suo","sua","nel"],
    pt: ["o","a","os","as","uma","um","com","para","que","você","voce","vc","está","esta","não","nao","mas","como","quando","onde","seu","sua","versão","versao","português","portugues","feito","feita","fazem","fazer","bebida","competição","competicao","agora","quer","mãe","mae","voces","vocês","minha","meu","pra","tá","ta","coisas","estranhas","estranhos","acontece","acontecem","aconteceu","história","historia","personagem","também","tambem","vocês","enquanto","mesmo","mesma"],
    nl: ["de","het","een","en","met","voor","van","dat","dit","niet","jij","je","zij","hij","maar","als","waar","heeft","zijn","haar"],
    pl: ["jest","nie","dla","oraz","ale","jak","kiedy","gdzie","jego","jej","się","sie","ten","ta","to","który","ktory","przez","zawsze","może","moze"],
    ms: ["yang","dan","dengan","untuk","dalam","adalah","ini","itu","tidak","bukan","akan","boleh","bisa","sudah","telah","saya","anda","kamu","mereka","dia","seorang","sebuah","kisah","gadis","lelaki","perempuan","dunia","cerita","tentang","daripada","kepada","sebagai","sangat","hingga","kerana","karena","bagaimana","hidup","tersebut","setiap","hingga"],
    vi: ["của","và","trong","người","những","được","không","một","này","bạn","với","có","cho","là","như","khi","đến","các","nếu","tại","thế","giới","nhân","vật"],
    tr: ["bir","ve","ile","için","icin","bu","şu","su","değil","degil","sen","siz","o","ama","gibi","zaman","nerede","onun","var","olan"]
  };

  function cleanText(value) {
    return String(value || "")
      .replace(/\u200b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function norm(value) {
    return cleanText(value).toLowerCase();
  }

  function isUsableDescriptionElement(el) {
    if (!el || el.hidden || el.getAttribute("aria-hidden") === "true") return false;
    if (el.dataset?.dsHidden === "1") return false;

    try {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
    } catch {}

    // Do not require a non-zero rectangle here. A card hidden by the language
    // filter has zero-sized descendants, but its text still needs to be read so
    // the next cleanup pass does not immediately unhide it again.
    return true;
  }

  function languageFilterEnabled() {
    const settings = DS.state?.settings || {};
    return !!settings.enableLanguageFilter;
  }

  function getAllowedLanguages() {
    const settings = DS.state?.settings || {};
    const raw = Array.isArray(settings.allowedLanguages)
      ? settings.allowedLanguages
      : [];

    return [...new Set(
      raw
        .map(item => String(item || "").trim().toLowerCase())
        .filter(c=>Object.hasOwn(engine.selectionNames,c))
    )];
  }

  function getLanguageSelectionMode() {
    const mode = String(DS.state?.settings?.languageSelectionMode || "include").toLowerCase();
    return mode === "exclude" ? "exclude" : "include";
  }

  function getScriptCounts(text) {
    const value = cleanText(text);
    const matchCount = regex => (value.match(regex) || []).length;

    return {
      latin: matchCount(/\p{Script=Latin}/gu),
      cyrillic: matchCount(/[\u0400-\u04FF]/g),
      greek: matchCount(/[\u0370-\u03FF]/g),
      hiraganaKatakana: matchCount(/[\u3040-\u30FF]/g),
      cjk: matchCount(/[\u3400-\u9FFF]/g),
      hangul: matchCount(/[\uAC00-\uD7AF]/g),
      arabic: matchCount(/[\u0600-\u06FF]/g),
      hebrew: matchCount(/[\u0590-\u05FF]/g),
      thai: matchCount(/[\u0E00-\u0E7F]/g),
      devanagari: matchCount(/[\u0900-\u097F]/g)
    };
  }

  function wordScore(text, words) {
    const tokens = norm(text).match(/[\p{L}]{2,}/gu) || [];
    if (!tokens.length) return 0;
    const set = new Set(words);
    let score = 0;
    for (const token of tokens) if (set.has(token)) score += 1;
    return score;
  }

  function scriptToLanguage(counts) {
    if (counts.hiraganaKatakana >= 2 && counts.hiraganaKatakana + counts.cjk > counts.latin) return "ja";
    const entries = [
      ["ru", counts.cyrillic], ["ja", counts.hiraganaKatakana], ["zh", counts.cjk],
      ["ko", counts.hangul], ["ar", counts.arabic], ["he", counts.hebrew],
      ["th", counts.thai], ["hi", counts.devanagari], ["el", counts.greek]
    ].sort((a, b) => b[1] - a[1]);
    return entries[0]?.[1] > 0 ? entries[0][0] : "";
  }

  function legacyDetectLikelyLanguage(text) {
    const value = cleanText(text);
    if (!value || value.length < 4) return { code: "", confidence: 0 };
    const counts = getScriptCounts(value);
    const nonLatinTotal = counts.cyrillic + counts.greek + counts.hiraganaKatakana + counts.cjk + counts.hangul + counts.arabic + counts.hebrew + counts.thai + counts.devanagari;
    const script = scriptToLanguage(counts);
    if (script && nonLatinTotal >= 4 && (nonLatinTotal > counts.latin || (nonLatinTotal >= 8 && counts.latin < 12))) {
      return { code: script, confidence: Math.min(1, nonLatinTotal / 24), source: "script" };
    }

    const scored = Object.entries(LATIN_WORDS).map(([code, words]) => [code, wordScore(value, words)]).sort((a, b) => b[1] - a[1]);
    const [bestCode, bestScore] = scored[0] || ["", 0];
    const secondScore = scored[1]?.[1] || 0;
    const letterCount = (value.match(/[\p{L}]/gu) || []).length;
    if (bestScore >= 3 && bestScore >= secondScore + 1) return { code: bestCode, confidence: Math.min(0.98, 0.55 + bestScore * 0.07), source: "words" };
    // Short listing descriptions are often only one sentence. Requiring ~80
    // letters let obvious non-English blurbs slip through (for example short
    // Spanish descriptions with several distinctive words). Two unambiguous
    // lexical hits are enough once there is a real sentence-sized sample.
    if (bestScore >= 2 && letterCount >= 28 && bestScore >= secondScore + 2) return { code: bestCode, confidence: Math.min(0.9, 0.62 + bestScore * 0.06), source: "words-short" };
    return { code: "", confidence: 0 };
  }

  // Explicit creator-supplied language prefixes are stronger evidence than
  // short-text heuristics. Only accept supported, standalone bracketed codes
  // at the start of a title/description; e.g. [FR], not "FR" in ordinary prose.
  function declaredLanguagePrefix(text) {
    const match = cleanText(text).match(/^\[([a-z]{2})\](?=\s|$|[:–—-])/i);
    const code = match?.[1]?.toLowerCase() || "";
    return Object.hasOwn(LEGACY_NAMES, code) ? code : "";
  }

  function legacyDetectSentenceLikeTitleLanguage(title) {
    const value = cleanText(title);
    if (!value) return { code: "", confidence: 0 };
    const words = value.match(/[\p{L}]{2,}/gu) || [];
    const letters = (value.match(/[\p{L}]/gu) || []).length;
    const scriptCounts = getScriptCounts(value);
    const nonLatin = Object.entries(scriptCounts).filter(([key]) => key !== "latin").reduce((n,[,count]) => n+count,0);
    if (nonLatin >= 3 && nonLatin > scriptCounts.latin * 2) return { code: scriptToLanguage(scriptCounts), confidence: 0.8, source: "title-script" };
    const sentenceLike = words.length >= 4 && letters >= 18 && (/[¿¡!?…,:;.]/u.test(value) || value.length >= 30);
    if (!sentenceLike) return { code: "", confidence: 0 };
    const detected = legacyDetectLikelyLanguage(value);
    return detected.code ? { ...detected, source: `title-${detected.source || "text"}` } : detected;
  }

  const languageReasonCache = new WeakMap();

  DS.detectLikelyBotLanguage = function(text) {
    const result = engine.detectText(text);
    return result && engine.isCode(result.code) ? {code:result.code,source:result.method,confidence:null} : {code:"",confidence:0,ambiguous:result?.code||""};
  };
  DS.getPublicListingLanguageHideReason = function(meta, kind) {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !languageFilterEnabled()) return "";
    if (kind === "lorebook" ? settings.languageFilterLorebooks !== true : kind === "rulebook" ? settings.languageFilterRulebooks !== true : true) return "";
    const result = engine.languageEvidence(meta);
    const hidden = engine.hiddenCode(result,getAllowedLanguages(),getLanguageSelectionMode());
    return hidden ? `likely ${engine.names[hidden]} (${getLanguageSelectionMode()==="exclude"?"excluded":"outside selected languages"})` : "";
  };

  function ignoredDescriptionArea(el) {
    return !!el.closest([
      "#ds-qol-panel",
      ".ds-detected-language-badge",
      "#ds-chat-export-modal",
      "nav",
      "aside",
      "header",
      "footer",
      "button",
      "select",
      "textarea",
      "input",
      "a[aria-label='creator']",
      "a[href*='/creator/']",
      "a[href*='/chat/']",
      "a[href*='/chatbot/']",
      "[role='button']",
      "[data-testid='LocaleSelector']",
      "[data-testid='FloatingUpgradeCta']",
      "[data-testid='GetPremiumButton']"
    ].join(", "));
  }

  function looksLikeTagOrUi(text) {
    const value = norm(text);
    if (!value) return true;

    const tagsAndUi = new Set([
      "male", "female", "malepov", "femalepov", "adventure", "anthro",
      "fictional media", "furry", "non-english", "original character",
      "villain", "anime", "fantasy", "romantic", "dominant", "submissive",
      "scenario", "drama", "friend", "action", "comedy", "horror",
      "wholesome", "english", "german", "nsfw", "home", "chats",
      "favorites", "recommendations", "leaderboard", "subscribe", "help",
      "true supporter", "en"
    ]);

    if (tagsAndUi.has(value)) return true;
    if (/^\d+$/.test(value)) return true;
    if (value.length <= 2) return true;

    return false;
  }

  function findCardRootFromAnyElement(el) {
    const native = el?.closest?.('[data-testid="CharacterCard"]');
    if (native) return native;
    const nested = el?.querySelectorAll?.('[data-testid="CharacterCard"]');
    if (nested?.length === 1) return nested[0];
    let node = el;

    for (let i = 0; node && i < 9; i++, node = node.parentElement) {
      if (node === document.body || node.id === "root") break;

      const hasChatLink = !!node.querySelector("a[href*='/chat/'], a[href*='/chatbot/']");
      const hasImage = !!node.querySelector("img");
      const hasDescription = !!node.querySelector("p");
      const hasTags = node.querySelectorAll("button[aria-label]").length >= 2;

      if (hasChatLink && (hasImage || hasDescription || hasTags)) return node;
    }

    return el;
  }

  function getCardTitle(card) {
    if (card?.matches?.('[data-testid^="DiscoverChatbotCardView-"][role="button"],a[data-testid^="DiscoverChatCardView-"]')) return cleanText(DS.getCardTitle?.(card) || '');
    const link =
      card.querySelector("a[aria-label^='chat-with-']") ||
      card.querySelector("a[href*='/chat/']") ||
      card.querySelector("a[href*='/chatbot/']");

    return cleanText(link?.getAttribute("title") || link?.textContent || "");
  }

  function getCardCreator(card) {
    if (card?.matches?.('[data-testid^="DiscoverChatbotCardView-"][role="button"]')) {
      return cleanText(card.querySelector('[data-testid$="-Art"] p[data-testid^="Chatbot-"]')?.nextElementSibling?.textContent || '');
    }
    return cleanText(
      card.querySelector("a[aria-label='creator']")?.textContent ||
      card.querySelector("a[href*='/creator/']")?.textContent ||
      ""
    );
  }

  function getCardTags(card) {
    if (card?.matches?.('[data-testid^="DiscoverChatbotCardView-"][role="button"]')) {
      return Array.from(card.querySelectorAll('[data-testid$="-Tags"] > span')).map(el=>cleanText(el.textContent)).filter(Boolean);
    }
    return DS.qsa("button[aria-label]", card)
      .map(button => cleanText(button.getAttribute("aria-label") || button.textContent))
      .filter(Boolean);
  }

  function legacyExplicitLanguageCode(tags) {
    const tagText = tags.map(norm);
    for (const [code, name] of Object.entries(LEGACY_NAMES)) {
      const n = norm(name).replace(/\s*\/.*$/, "");
      if (tagText.some(tag => tag === code || tag === n || tag.includes(`language: ${n}`))) return code;
    }
    return "";
  }

  function cardBotId(card) {
    const anchor = DS.getDiscoveryCardEntry?.(card)?.anchor || (card?.matches?.('a[href]') ? card : card?.querySelector?.("a[href*='/chat/'], a[href*='/chatbot/']"));
    const id=String(DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref?.(anchor?.href || "") || "").trim().toLowerCase();
    return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)?id:"";
  }

  async function ensureLanguageCacheLoaded() {
    if (languageCacheLoaded) return;
    if (languageCacheLoadPromise) return languageCacheLoadPromise;
    languageCacheLoadPromise = (async()=>{try {
      const result = await DS.storageGet?.(LANGUAGE_CACHE_KEY);
      const raw = result?.[LANGUAGE_CACHE_KEY];
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
      const now = Date.now();
      let changed = false;
      for (const [id, entry] of Object.entries(raw)) {
        if (!entry || !Number.isFinite(Number(entry.updatedAt)) || now - Number(entry.updatedAt) > LANGUAGE_CACHE_TTL) continue;
        if (entry.revision !== 2 && !Object.hasOwn(LEGACY_NAMES, entry.code)) continue;
        if (entry.revision === 2 && (!Array.isArray(entry.codes) || !Array.isArray(entry.ambiguous) || !entry.codes.every(engine.isCode) || !entry.ambiguous.every(c=>Object.hasOwn(engine.groups,c)))) continue;
        const key = String(id).toLowerCase();
        if (!languageCache.has(key)) {
          languageCache.set(key, entry.revision===2 ? {revision:2,codes:entry.codes,ambiguous:entry.ambiguous,updatedAt:Number(entry.updatedAt),source:entry.source||"profile"} : {code:entry.code,updatedAt:Number(entry.updatedAt),source:entry.source||"legacy"});
          changed = true;
        }
      }
      if (changed) DS.bumpCardFilterStateRevision?.("language-cache-load");
    } catch {} finally {languageCacheLoaded=true;}})();
    return languageCacheLoadPromise;
  }

  function scheduleLanguageCacheSave() {
    clearTimeout(languageCacheSaveTimer);
    languageCacheSaveTimer = setTimeout(async () => {
      await ensureLanguageCacheLoaded();
      const out = {};
      const now = Date.now();
      for (const [id, entry] of languageCache.entries()) {
        if (now - Number(entry.updatedAt || 0) > LANGUAGE_CACHE_TTL) continue;
        out[id] = entry;
      }
      try { await DS.storageSet?.({ [LANGUAGE_CACHE_KEY]: out }); } catch {}
    }, 700);
  }

  const sameLanguageEvidence = (a, b) => a?.revision === 2 && b?.revision === 2 &&
    JSON.stringify([a.codes,a.ambiguous]) === JSON.stringify([b.codes,b.ambiguous]);
  let cardLanguageBatch = null;
  DS.beginCardLanguageBatch = function () {
    if (cardLanguageBatch) return null;
    return (cardLanguageBatch = {entries: new Map(), conflicts: new Set()});
  };
  DS.endCardLanguageBatch = function (batch, completed) {
    if (!batch || batch !== cardLanguageBatch) return;
    cardLanguageBatch = null;
    if (!completed) return;
    let changed = false, saved = false;
    for (const [id, {prior, next}] of batch.entries) {
      // Do not overwrite evidence received asynchronously during this pass, or
      // choose between contradictory local observations of the same bot.
      if (batch.conflicts.has(id) || languageCache.get(id) !== prior) continue;
      if (sameLanguageEvidence(prior, next) && Date.now()-prior.updatedAt<6*60*60*1000) continue;
      languageCache.set(id, next); saved = true;
      if (!sameLanguageEvidence(prior, next)) changed = true;
    }
    if (saved) scheduleLanguageCacheSave();
    if (changed) {
      DS.bumpCardFilterStateRevision?.("language-card-batch");
      DS.state.listingDirtyNeedsFullPass = true;
      DS.scheduleRun?.({priority:"normal",source:"language-card-evidence"});
    }
  };
  function cacheLanguage(id, result, source = "local") {
    if (!id || (!result.codes.length && !result.ambiguous.length)) return;
    const current = languageCache.get(id);
    const next = {revision:2,codes:result.codes,ambiguous:result.ambiguous,source,updatedAt:Date.now()};
    const same = sameLanguageEvidence(current, next);
    if (source === "card" && cardLanguageBatch) {
      const previous = cardLanguageBatch.entries.get(id);
      if (previous && !sameLanguageEvidence(previous.next, next)) cardLanguageBatch.conflicts.add(id);
      // Record even unchanged evidence, so duplicate cards cannot silently
      // replace it with a conflicting inference later in this same pass.
      if (!previous && cardLanguageBatch.entries.size < 10000) cardLanguageBatch.entries.set(id,{prior:current,next});
      return;
    }
    if (same && Date.now()-current.updatedAt<6*60*60*1000) return;
    languageCache.set(id,next);
    if (!same) DS.bumpCardFilterStateRevision?.(source === "public-profile" ? "language-profile" : "language-card");
    scheduleLanguageCacheSave();
  }

  async function drainLanguageFetchQueue() {
    if (languageFetchRunning) return;
    languageFetchRunning = true;
    try {
      await ensureLanguageCacheLoaded();
      while (languageFetchQueue.length) {
        const job = languageFetchQueue.shift(),id=job?.id;
        if (!id) continue;
        const card=job.card?.deref();
        if(job.route!==location.href||(job.card&&(!card?.isConnected||cardBotId(card)!==id))){languageFetchPending.delete(id);continue;}
        if (languageCache.has(id) || !DS.state?.settings?.enabled || !languageFilterEnabled() || !DS.state?.settings?.languageAutoDetectUntagged || document.hidden) { languageFetchPending.delete(id); continue; }
        languageAttempted.add(id);
        try {
          const fields = await DS.fetchPublicCharacterFields?.(id);
          const detected = engine.languageEvidence(fields || {});
          cacheLanguage(id, detected, "public-profile");
        } catch {}
        languageFetchPending.delete(id);
        DS.scheduleRun?.();
        await new Promise(resolve => setTimeout(resolve, 650));
      }
    } finally { languageFetchRunning = false; }
  }

  function queueLanguageProfileCheck(card) {
    const settings = DS.state?.settings || {};
    if (!settings.languageAutoDetectUntagged || document.hidden || DS.canStartForegroundWork?.()===false) return;
    const id = cardBotId(card);
    const legacyAnchor=card?.querySelector?.("a[href*='/chat/'], a[href*='/chatbot/']");
    const legacyId=String(DS.botIdFromHref?.(legacyAnchor?.href||'')||DS.chatIdFromHref?.(legacyAnchor?.href||'')||'').trim().toLowerCase();
    if(id!==legacyId)return;
    if (!id || languageCache.has(id) || languageFetchPending.has(id) || languageAttempted.has(id) || languageAttempted.size >= 2000) return;
    languageFetchPending.add(id);
    languageFetchQueue.push({id,route:location.href,card:typeof WeakRef==="function"?new WeakRef(card):null});
    drainLanguageFetchQueue().catch(() => {});
  }

  function applyDetectedLanguageBadge(card, code, source) {
    const settings = DS.state?.settings || {};
    const existing = card?.querySelector?.(":scope .ds-detected-language-badge");
    if (!settings.languageShowDetectedBadge || !code) { existing?.remove(); return; }
    let badge = existing;
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "ds-detected-language-badge";
      const host = card.querySelector("a[href*='/creator/']")?.parentElement || card;
      host.appendChild(badge);
    }
    const text = `QoL: ${LANGUAGE_NAMES[code] || code}`;
    const tip = source === "cache" ? "Previously detected local/profile evidence; not current verification." : source === "explicit-tag" || source === "explicit-prefix" ? "Explicit creator language label; not independent verification." : "Locally inferred language or unresolved script; not an official tag.";
    if(badge.textContent!==text)badge.textContent=text;
    if(badge.title!==tip)badge.title=tip;
  }

  function getDescriptionCandidates(card) {
    const title = norm(getCardTitle(card));
    const creator = norm(getCardCreator(card));
    const tags = new Set(getCardTags(card).map(norm));

    return DS.qsa("p, span, div", card)
      .filter(isUsableDescriptionElement)
      .filter(el => !ignoredDescriptionArea(el))
      .map((el, index) => ({
        el,
        index,
        text: cleanText(el.textContent || el.innerText)
      }))
      .filter(item => item.text)
      .filter(item => item.text.length >= 4)
      .filter(item => item.text.length <= 1200)
      .filter(item => norm(item.text) !== title)
      .filter(item => norm(item.text) !== creator)
      .filter(item => !tags.has(norm(item.text)))
      .filter(item => !looksLikeTagOrUi(item.text))
      .filter(item => {
        const buttons = item.el.querySelectorAll?.("button");
        const links = item.el.querySelectorAll?.("a");
        return !(buttons?.length || links?.length || item.el.querySelector?.(".ds-detected-language-badge"));
      })
      .map(item=>{const counts=getScriptCounts(item.text);item.nonLatin=Object.entries(counts).reduce((total,[key,value])=>key==='latin'?total:total+value,0);return item;})
      .sort((a,b)=>b.nonLatin-a.nonLatin||b.text.length-a.text.length||a.index-b.index);
  }

  DS.getCardDescriptionText = function getCardDescriptionText(card) {
    if (card?.matches?.('[data-testid^="DiscoverChatbotCardView-"][role="button"]')) {
      return cleanText(card.querySelector('[data-testid$="-Meta"] > p')?.textContent || '');
    }
    if (card?.matches?.('a[data-testid^="DiscoverChatCardView-"]')) return '';
    const root = findCardRootFromAnyElement(card);
    // Read the native blurb even when QoL expanded its clamp or the card
    // sits inside a clickable wrapper. Never infer a language from UI badges.
    for (const selector of [
      '[data-testid="CharacterCard-Description"]',
      '[data-ds-description-expanded="1"]',
      'div.line-clamp-3 > p, div.line-clamp-2 > p',
      'div[class*="line-clamp-"][class*="group-hover:line-clamp-none"]'
    ]) {
      const native = root?.querySelector?.(selector);
      if (!native || !isUsableDescriptionElement(native) || native.querySelector?.('a, button, input, select, textarea')) continue;
      const value = cleanText(native.textContent);
      if (value && !looksLikeTagOrUi(value)) return value;
    }
    const candidates = getDescriptionCandidates(root);
    return candidates[0]?.text || "";
  };

  DS.getLanguageHideReason = function getLanguageHideReason(card) {
    if (!languageFilterEnabled()) { applyDetectedLanguageBadge(card, ""); return ""; }

    const allowed = getAllowedLanguages();
    if (!allowed.length) { applyDetectedLanguageBadge(card, ""); return ""; }

    // Description discovery is one of the more expensive listing operations.
    // Reuse the result while a recycled card's visible text and language
    // settings are unchanged instead of walking every descendant again.
    const rawText = String(card?.textContent || "");
    const cfg = DS.state?.settings || {};
    const settingsKey = `${getLanguageSelectionMode()}|${allowed.join(",")}|auto:${cfg.languageAutoDetectUntagged ? 1 : 0}|badge:${cfg.languageShowDetectedBadge ? 1 : 0}`;
    const id = cardBotId(card), title=getCardTitle(card), tags=getCardTags(card);
    const cacheSignature = () => JSON.stringify([id,title,tags,languageCache.get(id)||null]);
    const cached = card ? languageReasonCache.get(card) : null;
    if (cached && cached.rawText === rawText && cached.settingsKey === settingsKey && cached.cacheSignature === cacheSignature()) return cached.reason;
    const description = DS.getCardDescriptionText(card);
    const current = engine.languageEvidence({title,description,tags});
    const remembered = languageCache.get(id);
    // Any current evidence, including ambiguity, supersedes older local inference.
    // Legacy collapsed script codes are never upgraded into precise evidence.
    const fallback = current.state==='unknown' && remembered?.revision===2 ? remembered : null;
    const result = fallback || current;
    const hidden = engine.hiddenCode(result,allowed,getLanguageSelectionMode());
    const item=current.evidence.find(e=>e.code===hidden)||current.evidence[0];
    const code=hidden||result.codes[0]||result.ambiguous[0]||'';
    const source=fallback?'cache':item?.method||'local';
    const modeLabel=getLanguageSelectionMode()==='exclude'?'excluded':'outside selected languages';
    const reason=hidden?`language: likely ${LANGUAGE_NAMES[hidden]} (${source}) · ${modeLabel}`:'';
    if(id && current.codes.length && !current.evidence.some(e=>e.method==='explicit-tag'))cacheLanguage(id,current,'card');
    if(current.state==='unknown' && !remembered) {
      if(!languageCacheLoaded&&!languageCacheLoadPromise)ensureLanguageCacheLoaded().then(()=>DS.scheduleRun?.()).catch(()=>{});
      // Do not expand the set of native profile reads relative to the old filter.
      if (!legacyExplicitLanguageCode(tags) && !declaredLanguagePrefix(description) && !declaredLanguagePrefix(title) && !legacyDetectLikelyLanguage(description).code && !legacyDetectSentenceLikeTitleLanguage(title).code) queueLanguageProfileCheck(card);
    }
    applyDetectedLanguageBadge(card,code,source);
    if (card?.dataset) {
      const data={dsLanguageDescriptionPresent:description?'1':'0',dsLanguageDescriptionSignature:description?`${description.length}:${description.slice(0,90)}`:'',dsLanguageTitleSignature:title?`${title.length}:${title.slice(0,90)}`:'',dsDetectedLanguage:code,dsLanguageEvidenceState:result.codes.length?'identified':result.ambiguous.length?'ambiguous':'unknown'};
      for(const [key,value] of Object.entries(data))if(card.dataset[key]!==value)card.dataset[key]=value;
    }
    if (card) languageReasonCache.set(card,{rawText:String(card.textContent||''),settingsKey,cacheSignature:cacheSignature(),reason});
    return reason;
  };

  DS.shouldHideByLanguage = function shouldHideByLanguage(card) {
    return DS.getLanguageHideReason(card);
  };

  DS.applyRulebookProfileBotLanguages = function(){
    if(!/^\/rulebook\/[0-9a-f-]+\/?$/i.test(location.pathname))return;
    const root=document.querySelector('[data-testid="RulebookProfile-Bots-Cards"]');if(!root)return;
    for(const card of root.querySelectorAll('[data-testid="CharacterCard"]')){
      // The horizontal card wrapper is the layout unit; do not hide the whole carousel.
      const target=card.parentElement?.parentElement===root?card.parentElement:card;
      const old=String(target.dataset.dsReason||'');
      const reason=DS.state?.settings?.enabled&&languageFilterEnabled()?DS.getLanguageHideReason(card):'';
      if(reason&&(!old||old.startsWith('rulebook-linked-language:')))DS.hideElement?.(target,'rulebook-linked-language:'+reason);
      else if(old.startsWith('rulebook-linked-language:'))DS.unhideElement?.(target);
    }
  };
  DS.applyLanguageFilterToCards = function applyLanguageFilterToCards() {
    if (DS.isMyCreationsPage?.() || DS.favoriteManagementProtectsCards?.()) {
      document.querySelectorAll(".ds-detected-language-badge").forEach(node => node.remove());
      document.querySelectorAll("[data-ds-reason^='language:']").forEach(node => DS.unhideElement?.(node));
      return;
    }
    if (!languageFilterEnabled()) {
      document.querySelectorAll(".ds-detected-language-badge").forEach(node => node.remove());
      document.querySelectorAll("[data-ds-reason^='language:']").forEach(node => DS.unhideElement?.(node));
      return;
    }
    if (!getAllowedLanguages().length) {
      document.querySelectorAll("[data-ds-reason^='language:']").forEach(node => DS.unhideElement?.(node));
      return;
    }

    const links = DS.qsa("a[href*='/chat/'], a[href*='/chatbot/']")
      .filter(link => !link.closest("#ds-qol-panel"));

    const roots = [...new Set(links.map(findCardRootFromAnyElement).filter(Boolean))];

    for (const root of roots) {
      if (root.closest("nav, aside, header, footer")) continue;
      if (root.dataset.dsHidden === "1") continue;

      const reason = DS.getLanguageHideReason(root);
      if (!reason) continue;

      if (typeof DS.hideElement === "function") {
        DS.hideElement(root, reason);
      } else {
        if (!root.classList.contains("ds-hidden")) root.classList.add("ds-hidden");
        if (root.dataset.dsHidden !== "1") root.dataset.dsHidden = "1";
        if (root.dataset.dsReason !== reason) root.dataset.dsReason = reason;
      }
    }
  };
})();

}
