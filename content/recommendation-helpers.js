if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const OWN_HANDLES_KEY = "dsOwnCreatorHandles";
  const SESSION_BUTTON_CLASS = "ds-recommendation-session-hide";
  const REASON_CLASS = "ds-recommendation-reason";
  const sessionHidden = new Set();
  let ownHandles = new Set();
  let ownHandlesLoaded = false;

  function handleFromHref(href) {
    try {
      const match = new URL(href, location.origin).pathname.match(/^\/creator\/([^/?#]+)/i);
      return match ? decodeURIComponent(match[1]).toLowerCase() : "";
    } catch { return ""; }
  }

  function cardHandle(card) {
    return handleFromHref(card?.querySelector?.("a[href*='/creator/']")?.href || "");
  }

  async function loadOwnHandles() {
    if (ownHandlesLoaded) return;
    ownHandlesLoaded = true;
    try {
      const result = await DS.storageGet?.([OWN_HANDLES_KEY]);
      ownHandles = new Set((Array.isArray(result?.[OWN_HANDLES_KEY]) ? result[OWN_HANDLES_KEY] : []).map(value => String(value).toLowerCase()).filter(Boolean));
    } catch {}
  }

  async function captureOwnHandles() {
    if (!DS.isMyCreationsChatbotsPage?.()) return;
    await loadOwnHandles();
    let changed = false;
    for (const anchor of document.querySelectorAll("a[href*='/creator/']")) {
      const handle = handleFromHref(anchor.href || "");
      if (handle && !ownHandles.has(handle)) {
        ownHandles.add(handle);
        changed = true;
      }
    }
    if (changed) {
      try { await DS.storageSet?.({ [OWN_HANDLES_KEY]: [...ownHandles] }); } catch {}
    }
  }

  function isRecommendationContext(card, context = {}) {
    if (context.recommendations) return true;
    if (/^\/recommended-bots\/?$/i.test(location.pathname)) return true;
    return !!((DS.isHomePage?.() || context.home) && DS.cardHasForYouBadge?.(card));
  }

  function cardTags(card) {
    const values = [...card.querySelectorAll("[data-testid^='TagSuggestionItem-'], a[aria-label^='tag-'], button[class*='cursor-default'][aria-label] > span")].map(el => String(el.dataset?.dsTagAliasOriginal || el.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    return [...new Set(values.map(tag => DS.resolveTagAlias?.(tag) || tag))];
  }

  function configuredTags(value) {
    return String(value || "").split(/[\n,;]+/).map(tag => tag.trim()).filter(Boolean).map(tag => (DS.resolveTagAlias?.(tag) || tag).toLowerCase());
  }

  function hasConfiguredTag(card, value, prepared) {
    const wanted = prepared || new Set(configuredTags(value));
    if (!wanted.size) return false;
    return cardTags(card).some(tag => wanted.has(String(tag).toLowerCase()));
  }

  // These are private hide-only rules. They do not write to blocked-bot IDs,
  // ratings, the native Not Interested list, or any server-side API.
  function normalizeWordText(value) {
    let text = String(value || "").slice(0, 3000);
    try { text = text.normalize("NFKC"); } catch {}
    return text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  }
  let cachedAvoidWordsSource = null;
  let cachedAvoidWords = [];
  function avoidedWord(card, value) {
    const source = String(value || "");
    if (source !== cachedAvoidWordsSource) {
      cachedAvoidWordsSource = source;
      cachedAvoidWords = [...new Set(source.split(/[\r\n]+/).slice(0, 200)
        .map(raw => normalizeWordText(raw.slice(0, 120))).filter(Boolean))];
    }
    if (!cachedAvoidWords.length) return "";
    const fields = [DS.getCardTitle?.(card) || "", DS.getCardDescriptionText?.(card) || ""]
      .map(normalizeWordText).filter(Boolean);
    for (const word of cachedAvoidWords) {
      if (fields.some(text => (` ${text} `).includes(` ${word} `))) return word;
    }
    return "";
  }

  function isNotInterested(id) {
    const src = DS.state?.notInterestedBots || {};
    return !!(id && (src.ids?.includes?.(id) || src.meta?.[id]));
  }

  function isFavoriteCreator(card, lookup) {
    const handle = cardHandle(card);
    if (!handle) return false;
    const src = DS.state?.favoriteCreators || {};
    const handles = lookup?.favoriteHandles || new Set(Array.isArray(src.handles) ? src.handles.map(v => String(v).replace(/^@/, "").toLowerCase()) : []);
    return handles.has(handle) || !!src.meta?.[handle] || !!src.meta?.[`@${handle}`];
  }

  DS.createRecommendationFilterLookup = function () {
    const settings = DS.state?.settings || {};
    if (!settings.enableRecommendationHelpers) return null;
    return { avoidedTags: new Set(configuredTags(settings.recommendationAvoidTags)),
      preferredTags: new Set(configuredTags(settings.recommendationPreferredTags)),
      favoriteHandles: new Set((Array.isArray(DS.state?.favoriteCreators?.handles) ? DS.state.favoriteCreators.handles : []).map(v => String(v).replace(/^@/, "").toLowerCase())) };
  };

  DS.shouldHideRecommendationCard = function shouldHideRecommendationCard(card, anchor, context = {}) {
    const settings = DS.state?.settings || {};
    if (!settings.enableRecommendationHelpers || !isRecommendationContext(card, context)) return null;
    const id = DS.chatIdFromHref?.(anchor?.href || "") || "";

    if (id && sessionHidden.has(id)) return "recommendation: hidden this session";
    if (!context.ignoreFavorite && settings.recommendationHideFavoriteBots && id && DS.state.favoriteBotIdSet?.has(id)) return "recommendation: already favorite";
    if (!context.ignoreLater && settings.recommendationHideLaterBots && id && DS.state.laterBotIdSet?.has(id)) return "recommendation: already in Later";
    if (settings.recommendationHideNotInterested && isNotInterested(id)) return "recommendation: Not Interested";
    if (settings.recommendationAvoidTags && hasConfiguredTag(card, settings.recommendationAvoidTags, context.recommendationLookup?.avoidedTags)) return "recommendation: avoided tag";
    if (settings.recommendationAvoidWords && avoidedWord(card, settings.recommendationAvoidWords)) return "recommendation: avoided word";
    if (!context.ignoreOpened && settings.recommendationOnlyUnopened && id && (DS.state.openedChats?.has(id) || DS.isTemporarilyOpened?.(id))) return "recommendation: already opened";
    if (settings.recommendationOnlyLorebook && !DS.cardHasLorebook?.(card)) return "recommendation: no Lorebook";
    if (settings.recommendationHideOwnBots) {
      const handle = cardHandle(card);
      if (handle && ownHandles.has(handle)) return "recommendation: your own bot";
    }
    return null;
  };

  function removeUi() {
    document.querySelectorAll(`.${SESSION_BUTTON_CLASS}`).forEach(button => button.remove());
    document.querySelectorAll(`.${REASON_CLASS}`).forEach(node => node.remove());
    document.querySelectorAll("[data-ds-recommendation-order]").forEach(card => { card.style.order = ""; delete card.dataset.dsRecommendationOrder; });
    document.querySelectorAll("[data-ds-recommendation-position]").forEach(card => { card.style.position = card.dataset.dsRecommendationPosition || ""; delete card.dataset.dsRecommendationPosition; });
    document.getElementById("ds-recommendation-toolbar")?.remove();
  }

  function addSessionButtons(entries) {
    const settings = DS.state?.settings || {};
    if (!settings.recommendationSessionHideButtons) {
      document.querySelectorAll(`.${SESSION_BUTTON_CLASS}`).forEach(button => button.remove());
      return;
    }
    for (const { card, anchor } of entries) {
      if (!isRecommendationContext(card)) continue;
      const id = DS.chatIdFromHref?.(anchor.href || "");
      if (!id || card.querySelector(`.${SESSION_BUTTON_CLASS}`)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = SESSION_BUTTON_CLASS;
      button.textContent = "×";
      button.title = "Hide this recommendation until this tab is closed";
      button.setAttribute("aria-label", "Hide recommendation for this session");
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        // Resolve the current card identity, not a closure over a recycled bot.
        const live = (DS.collectCards?.() || []).find(entry => entry.card === card);
        const liveId = live?.anchor?.isConnected && DS.chatIdFromHref?.(live.anchor.href || "");
        if (!liveId || !card.isConnected || !card.contains(live.anchor) || !isRecommendationContext(card)) return;
        sessionHidden.add(liveId);
        DS.applyCardHiding?.();
      });
      card.appendChild(button);
    }
  }

  function visibleRecommendationEntries() {
    const recommendationLookup = DS.createRecommendationFilterLookup();
    return (DS.collectCards?.() || []).filter(({ card, anchor }) => {
      if (!isRecommendationContext(card)) return false;
      const target = DS.getBestHideTarget?.(card) || card;
      if (target.dataset?.dsHidden === "1" || target.classList.contains("ds-hidden") || target.classList.contains("ds-smart-filter-hidden") || target.classList.contains("ds-lorebook-filter-hidden")) return false;
      return !DS.shouldHideRecommendationCard(card, anchor, { recommendationLookup });
    });
  }

  function ensureRandomToolbar(entries) {
    const settings = DS.state?.settings || {};
    const isRecommendationsPage = /^\/recommended-bots\/?$/i.test(location.pathname);
    if (!settings.recommendationRandomButton || !isRecommendationsPage) {
      document.getElementById("ds-recommendation-toolbar")?.remove();
      return;
    }
    let toolbar = document.getElementById("ds-recommendation-toolbar");
    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.id = "ds-recommendation-toolbar";
      toolbar.className = "ds-recommendation-toolbar";
      DS.setSafeMarkup(toolbar, `<button type="button">🎲 Random visible bot</button>`);
      toolbar.querySelector("button")?.addEventListener("click", () => {
        const entries = visibleRecommendationEntries();
        if (!entries.length) return DS.setQuickStatus?.("No visible recommendations to pick from.");
        const picked = entries[Math.floor(Math.random() * entries.length)];
        picked.anchor?.click?.();
      });
      const first = entries[0];
      const grid = first ? (DS.getBestHideTarget?.(first.card) || first.card)?.parentElement : null;
      if (grid?.parentElement) grid.parentElement.insertBefore(toolbar, grid);
    }
  }

  function applyPreferenceDecorations(entries, lookup) {
    const settings = DS.state?.settings || {};
    for (const { card } of entries) {
      if (!isRecommendationContext(card)) continue;
      const target = DS.getBestHideTarget?.(card) || card;
      const preferredTag = !!settings.recommendationPreferredTags && hasConfiguredTag(card, settings.recommendationPreferredTags, lookup?.preferredTags);
      const favoriteCreator = !!settings.recommendationPreferFavoriteCreators && isFavoriteCreator(card, lookup);
      const preferred = preferredTag || favoriteCreator;
      // Reconciliation runs during ordinary browsing. Avoid rewriting the
      // same order and removing/readding an identical badge on every pass:
      // that creates extra DOM mutations and wakes listing observers again.
      if (preferred) {
        if (target.dataset.dsRecommendationOrder !== "1" || target.style.order !== "-10") {
          target.style.order = "-10";
          target.dataset.dsRecommendationOrder = "1";
        }
      } else if (target.dataset.dsRecommendationOrder) {
        target.style.order = ""; delete target.dataset.dsRecommendationOrder;
      }
      const note = target.querySelector(`.${REASON_CLASS}`);
      if (!settings.recommendationShowReasonBadges || !preferred) {
        note?.remove();
        continue;
      }
      const text = favoriteCreator ? "★ favorite creator" : "★ preferred tag";
      if (note) {
        if (note.textContent !== text) note.textContent = text;
        continue;
      }
      const nextNote = document.createElement("span");
      nextNote.className = REASON_CLASS;
      nextNote.textContent = text;
      nextNote.style.cssText = "position:absolute;right:7px;bottom:7px;z-index:30;background:rgba(17,24,39,.9);color:#fff;border:1px solid rgba(167,139,250,.65);border-radius:999px;padding:3px 7px;font:600 10px system-ui;pointer-events:none";
      if (getComputedStyle(target).position === "static") { target.dataset.dsRecommendationPosition = target.style.position || ""; target.style.position = "relative"; }
      target.appendChild(nextNote);
    }
  }

  // Account-scoped, on-demand recommendation workspace. Existing review,
  // Favorites, Opened and Later records are read, never copied into a new
  // event log. Public candidate retrieval receives no personal signals.
  const validBot = id => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '');
  const norm = value => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const terms = value => [...new Set(String(value || '').split(/[,\n;]/).map(norm).filter(Boolean))].slice(0,50);
  const facets = row => {
    const out = new Map();
    for (const t of (Array.isArray(row.tags) ? row.tags : []).slice(0,40)) if(norm(t)) out.set('tag:'+norm(t),1);
    if(norm(row.creator)) out.set('creator:'+norm(row.creator),0.65);
    const words = norm([row.name,row.title,row.description].filter(Boolean).join(' ').slice(0,1800)).split(' ');
    for(const word of [...new Set(words)].filter(w=>w.length>=4&&!/^(?:this|that|your|with|from|have|they|their|about|will|what|just|character|chatbot|when|were|there|into|only|some|then|which|been)$/.test(w)).slice(0,30)) out.set('text:'+word,.22);
    return out;
  };
  const weightPresets = Object.freeze({balanced:{review:4,favorite:2,usage:2,collection:1,later:.6},reviews:{review:6,favorite:1,usage:1,collection:.5,later:.3},usage:{review:3,favorite:1,usage:5,collection:.5,later:.3},favorites:{review:3,favorite:5,usage:1,collection:2,later:.6},collections:{review:3,favorite:1,usage:1,collection:5,later:.5},discovery:{review:2,favorite:1,usage:1,collection:.5,later:.2}});
  const defaultProfile = () => ({personaId:'',exploration:0,creatorCap:2,name:'Global',interests:'',dislikes:'',preset:'balanced',learn:true,legacy:false,excludeSeen:true,feedback:{},facetFeedback:{},excluded:{},createdAt:Date.now()});
  function profileWeights(p) {
    const base=weightPresets[p.preset]||weightPresets.balanced;
    return Object.fromEntries(Object.entries({...base,feedback:4,manualBlock:3}).map(([k,v])=>[k,Number.isFinite(p.weights?.[k])?Math.max(0,Math.min(10,p.weights[k])):v]));
  }
  function preferenceCorrections(p) {
    const corrections=new Map();
    for(const [key,value] of Object.entries(p.facetFeedback||{}).slice(0,100)){
      if(!/^(tag|creator|text):.+$/u.test(key)||key.length>128||!value||!['auto','agree','disagree'].includes(value.verdict)||![.5,1,2].includes(value.priority))continue;
      corrections.set(key,{verdict:value.verdict,priority:value.priority});
    }
    return corrections;
  }
  function deriveTaste(rows, p) {
    const weights=profileWeights(p), taste=new Map(), why=new Map(), evidence=new Map();
    function add(key,value,reason){if(!value)return;taste.set(key,(taste.get(key)||0)+value);if(!why.has(key))why.set(key,new Set());why.get(key).add(reason);}
    if(p.learn!==false) for(const r of rows){
      if(!validBot(r.id)||p.excluded?.[r.id]||/\b(?:counter bot|test driver|automated test)\b/i.test(r.name||''))continue;
      let signal=0, reasons=[];
      const review=weights.review>0&&r.review?.learn!==false?r.review:null;
      if(review&&Number.isInteger(review.rating)&&review.rating>=1&&review.rating<=5){
        signal=(review.rating-3)/2*weights.review;reasons.push('personal review');
      }
      if(review?.feedback==='negative')signal=Math.min(signal,-weights.review);
      if(review?.feedback==='positive')signal=Math.max(signal,weights.review*.75);
      const feedback=p.feedback?.[r.id];
      if(feedback==='more'&&weights.feedback>0){signal=Math.max(signal,weights.feedback);reasons.push('more like this');}
      if(feedback==='less'&&weights.feedback>0){signal=Math.min(signal,-weights.feedback);reasons.push('less like this');}
      if(r.manualBlocked&&weights.manualBlock>0){signal=Math.min(signal,-weights.manualBlock);reasons.push('manual block');}
      else if(r.blocked)continue; // unknown + automatic blocks exclude, never teach
      const inferred=Math.min(5,(r.favorite?weights.favorite:0)+(r.collection?weights.collection:0)+(r.later?weights.later:0)+(r.userMessageCount>0?Math.min(1,Math.log1p(r.userMessageCount)/Math.log(101))*weights.usage:0));
      if(signal>=0&&!(review&&review.rating<=3)&&!(feedback==='less'&&weights.feedback>0)&&!r.manualBlocked){
        signal+=inferred;
        if(r.favorite)reasons.push('favorites');if(r.collection)reasons.push('collection');if(r.later)reasons.push('Later');if(r.userMessageCount>0)reasons.push('confirmed use');
      }
      if(!signal)continue;
      const fs=facets(r), scale=Math.max(1,Math.sqrt(fs.size));
      for(const [key,w] of fs){add(key,Math.max(-6,Math.min(6,signal))*w/scale,reasons.join(', ')||'explicit feedback');evidence.set(key,(evidence.get(key)||0)+1);}
    }
    // Saturating accumulated evidence by facet bounds repeated similar bots.
    for(const [k,v] of taste)taste.set(k,Math.sign(v)*Math.log1p(Math.abs(v)));
    const inferredTaste=new Map(taste);
    for(const [key,correction] of preferenceCorrections(p)){
      const original=taste.get(key)||0;
      const adjusted=correction.verdict==='disagree'?0:correction.verdict==='agree'?Math.max(1,original)*1.5*correction.priority:original*correction.priority;
      taste.set(key,adjusted);
      if(correction.verdict==='agree'){if(!why.has(key))why.set(key,new Set());why.get(key).add('confirmed by you');}
    }
    for(const t of terms(p.interests))add('explicit:'+t,4,'explicit interest');
    for(const t of terms(p.dislikes))add('explicit:'+t,-4,'explicit dislike');
    return {taste,why,inferredTaste,evidence};
  }
  function rankPersonalCandidates(candidates, model, profile, excluded, limit=24) {
    const seen=new Set(), ranked=[], explicit=[...model.taste].filter(([key])=>key.startsWith("explicit:"));
    for(const row of candidates){
      const id=String(row.id||'').toLowerCase();
      if(!validBot(id)||seen.has(id)||excluded.has(id)||['never','seen'].includes(profile.feedback?.[id]))continue;
      seen.add(id);const fs=facets(row);let score=0;const reasons=[];
      for(const [k,w] of fs){const v=model.taste.get(k)||0;score+=v*w;if(v>0)reasons.push({value:v*w,text:k.slice(k.indexOf(':')+1),sources:[...(model.why.get(k)||[])]});}
      const whole=' '+norm([row.name,row.title,row.description,row.creator,...(Array.isArray(row.tags)?row.tags:[])].join(' '))+' ';
      for(const [key,v] of explicit){
        const term=key.slice(9);
        if(whole.includes(' '+term+' ')){score+=v;if(v>0)reasons.push({value:v,text:term,sources:['explicit interest']});}
        else if(v>0&&row.archiveAssisted===true){
          const match=(Array.isArray(row.archiveThemes)?row.archiveThemes:[]).find(t=>norm(t.id)===term&&['explicit-tag','text-candidate'].includes(t.confidence));
          if(match){const hint=v*(match.confidence==='explicit-tag'?.55:.25);score+=hint;reasons.push({value:hint,text:term,sources:['historical Archive theme hint']});}
        }
      }
      ranked.push({...row,id,score:score/Math.max(1,Math.sqrt(fs.size)),reasons:reasons.sort((a,b)=>b.value-a.value).slice(0,3)});
    }
    ranked.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
    const cap=Number.isInteger(profile.creatorCap)?Math.min(12,Math.max(1,profile.creatorCap)):2;
    const creators=new Map(), out=[], deferred=[];
    for(const row of ranked){const key=norm(row.creator)||row.id,count=creators.get(key)||0;if(count>=cap){deferred.push(row);continue;}creators.set(key,count+1);out.push(row);if(out.length===limit)break;}
    const result=out.concat(deferred).slice(0,limit),explore=Math.min(0.5,Math.max(0,Number(profile.exploration)||0));
    const slots=Math.min(Math.floor(limit*explore),result.length),remaining=ranked.filter(r=>!result.some(x=>x.id===r.id)&&r.score>=0&&!r.reasons.length);
    // Explicitly allocate only neutral, unfamiliar candidates; never override hard exclusions.
    for(let i=0;i<slots&&remaining.length;i++){const position=result.length-1-i;const used=new Set(result.filter((_,j)=>j!==position).map(r=>norm(r.creator)||r.id));const ix=remaining.findIndex(r=>!used.has(norm(r.creator)||r.id));if(ix<0)break;const row=remaining.splice(ix,1)[0];result[position]={...row,exploration:true};}
    return result;
  }
  DS.personalForYouEngine = Object.freeze({deriveTaste,rankPersonalCandidates,defaultProfile,profileWeights});
  const personalEnabled = () => DS.state?.settings?.enabled === true && ['both','home','recommendations'].includes(DS.state?.settings?.personalForYouPlacement) && !DS.isQolPausedForTab?.() && DS.canStartForegroundWork?.()!==false;
  let activePersonal = null, personalSession = null;
  let publicSample = [], publicSampleAt = 0, publicSampleFlight = null;
  function closePersonal(){if(activePersonal?.open)activePersonal.close();activePersonal?.remove();activePersonal=null;}
  function removePersonalListing(){
    const old=personalSession;personalSession=null;old?.dispose?.();closePersonal();old?.section.remove();
    document.getElementById('ds-personal-for-you-listing')?.remove();
    document.getElementById('ds-personal-for-you-toolbar')?.remove();
  }
  async function autoPublicSample(force=false){
    if(!force&&publicSampleAt&&Date.now()-publicSampleAt<600000)return publicSample;
    if(!publicSampleFlight){
      publicSampleAt=Date.now();
      publicSampleFlight=publicCandidates().then(rows=>{publicSample=rows;return rows;}).finally(()=>{publicSampleFlight=null;});
    }
    return publicSampleFlight;
  }
  let scannerReceiptScope=null;
  async function personalAccount(preferCached=false) {
    if(typeof DS.readPrivateReviewAccount!=='function')throw Error('Verified account reader unavailable.');
    const id=(preferCached?await DS.readPersonaHistoryAccount?.({cachedOnly:true}):null)||await DS.readPrivateReviewAccount();if(typeof id!=='string'||!id||id.length>160||/[\s\x00-\x1f]/.test(id))throw Error('Could not verify account.');
    const canonical=validBot(id)?id.toLowerCase():id;
    const hash=async(prefix,id)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+id))),b=>b.toString(16).padStart(2,'0')).join('');
    const key=await hash('dsq-your-stats-native-account-v1:',canonical);
    // Allow a receiving device to enroll using a live verified For You account,
    // without starting a native inventory scan or opening Your Stats.
    if(!preferCached&&scannerReceiptScope!==key)try{const d=await DS.storageGet(['dsqScannerVerifiedSessionV1'],{strict:true});if(d.dsqScannerVerifiedSessionV1?.key!==key){if(await DS.storageSet({dsqScannerVerifiedSessionV1:{key,tab:null,label:'Verified SpicyChat account',checkedAt:Date.now()}},{immediate:true})!==true)throw Error('Receipt not saved');}scannerReceiptScope=key;}catch{}
    return {key,favoritesKey:await hash('dsq-favorites-native-v1:',id)};
  }
  function preferenceStore(raw){
    if(raw===undefined)return {version:1,selected:'global',profiles:{global:defaultProfile()}};
    if(!raw||raw.version!==1||!raw.profiles||typeof raw.profiles!=='object'||Array.isArray(raw.profiles)||!Object.hasOwn(raw.profiles,raw.selected)||Object.keys(raw.profiles).length>30)throw Error('Invalid preference store; saved data retained.');
    return raw;
  }
  function reviewRows(raw){if(raw===undefined)return [];if(raw?.version!==1||!raw.records||typeof raw.records!=='object'||Array.isArray(raw.records))throw Error('Invalid review store; data retained.');return Object.values(raw.records).filter(r=>r?.kind==='chatbot'&&validBot(r.id));}
  function mergePersonaUse(a,b){const out={};for(const source of [a,b])for(const [id,n] of Object.entries(source||{}))if(validBot(id)&&Number.isSafeInteger(n)&&n>0&&(Object.hasOwn(out,id.toLowerCase())||Object.keys(out).length<100)){const key=id.toLowerCase();out[key]=Math.max(out[key]||0,n);}return out;}
  function personaUsageCount(row,profile){return validBot(profile.personaId)?mergePersonaUse(row.personaUse)[profile.personaId.toLowerCase()]||0:row.userMessageCount;}
  function historicalRows(reviews,coverage,verifiedFavorites,p,usage,sharedCollections,sharedMetadata) {
    const rows=new Map();
    const add=(id,meta={},signal={})=>{if(!validBot(id))return;id=id.toLowerCase();if(!rows.has(id)&&rows.size>=6000&&!signal.review)return;const prior=rows.get(id)||{id};const next={...prior,...meta,...signal,id};if(!meta.tags?.length&&prior.tags?.length)next.tags=prior.tags;rows.set(id,next);};
    const state=DS.state||{};
    for(const row of reviews){const {id,name,tags,creator,rating,dimensions,feedback,learn}=row;add(id,{name,tags,creator},{review:{rating,dimensions,feedback,learn}});}
    for(const row of usage?.version===1&&Array.isArray(usage.bots)?usage.bots:[]){const n=personaUsageCount(row,p);if(Number.isSafeInteger(n)&&n>0)add(row.id,{name:row.name,title:row.title,tags:row.tags,creator:row.creator},{userMessageCount:n});}
    const favorites=new Set([...(coverage?.apiIds||[]),...(verifiedFavorites?.ids||[])]);
    for(const id of favorites){if(rows.size>=6000&&!rows.has(id))continue;add(id,state.favoriteBots?.meta?.[id],{favorite:true});}
    for(const collection of coverage?.nativeCollections||[])if(Array.isArray(collection.ids)&&collection.ids.length===collection.itemCount)for(const id of collection.ids)add(id,state.favoriteBots?.meta?.[id],{favorite:true,collection:true});
    for(const collection of sharedCollections?.version===2&&Array.isArray(sharedCollections.rows)?sharedCollections.rows:[])if(collection.verified===true&&Array.isArray(collection.ids)&&collection.ids.length===collection.itemCount)for(const id of collection.ids)add(id,sharedMetadata?.rows?.[id]||state.favoriteBots?.meta?.[id],{favorite:true,collection:true});
    if(p.legacy===true){
      for(const id of state.favoriteBots?.ids||[])add(id,state.favoriteBots.meta?.[id],{favorite:true});
      for(const id of state.laterBots?.ids||[])add(id,state.laterBots.meta?.[id],{later:true});
      for(const [id,row] of Object.entries(state.openedChatMeta||{}))if(!validBot(p.personaId)&&(row.hasConfirmedUserMessage===true||Number(row.userMessageCount)>0))add(id,row,{userMessageCount:Math.max(1,Number(row.userMessageCount)||1)});
    }
    for(const [id,meta] of Object.entries(p.feedbackMeta||{}))if(['more','less'].includes(p.feedback?.[id]))add(id,meta);
    // Current hard exclusions always take priority. Explicit manual provenance
    // is only learned when opting in to browser-wide historical data.
    for(const id of state.blockedBots?.ids||[])if(rows.has(id)||p.legacy===true&&state.blockedBots?.meta?.[id]?.manualBlocked===true){const m=state.blockedBots?.meta?.[id]||{};add(id,m,{blocked:true,manualBlocked:p.legacy===true&&m.manualBlocked===true&&m.learnFromBlock!==false});}
    for(const [id,row] of rows){const m=sharedMetadata?.rows?.[id];if(m&&m.nativeVerifiedAt){if(!row.name)row.name=m.name;if(!row.title)row.title=m.title;if(!row.creator)row.creator=m.creator;if(!row.tags?.length)row.tags=m.tags;}}
    return [...rows.values()];
  }
  function localCandidates(){
    const rows=[];
    for(const {card,anchor} of (DS.collectCards?.()||[]).slice(0,500)){
      if(card?.closest?.('#ds-personal-for-you-listing'))continue;
      const id=DS.botIdFromHref?.(anchor?.href)||DS.chatIdFromHref?.(anchor?.href);
      if(!validBot(id)||DS.shouldHideCard?.(card,anchor,{home:true,discovery:true,ignoreOpened:true}))continue;
      const image=card.querySelector('[data-testid="CharacterCardMedia"] img');
      rows.push({id,name:DS.getCardTitle?.(card)||id,description:DS.getCardDescriptionText?.(card)||'',tags:cardTags(card),creator:cardHandle(card),avatarUrl:image?.currentSrc||image?.src||'',source:'visible listing',nativeCard:true});
    }
    return rows;
  }
  function publicCandidates(){return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Native public lookup timed out')),22000);
    try{chrome.runtime.sendMessage({type:'DS_FOR_YOU_NATIVE_REFRESH'},r=>{clearTimeout(timer);if(chrome.runtime.lastError||!r?.ok)reject(Error(r?.error||chrome.runtime.lastError?.message||'Public lookup unavailable'));else resolve((r.candidates||[]).map(row=>({...row,source:'public native index'})));});}catch(e){clearTimeout(timer);reject(e);}
  });}
  // Only a separately entered, deliberately submitted public topic is sent.
  // Do not use the learned model, user interests, reviews or favorites here.
  function archivePublicCandidates(kind,key,pool){return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Archive public lookup timed out')),46000);
    try{chrome.runtime.sendMessage({type:'DS_ARCHIVE_FOR_YOU_REFRESH',kind,key,pool},r=>{
      clearTimeout(timer);if(chrome.runtime.lastError||!r)reject(Error('Archive public lookup unavailable'));else resolve(r);
    });}catch(e){clearTimeout(timer);reject(e);}
  });}
  function mergePersonalCandidates(oldRows,newRows){
    const rows=new Map();
    for(const row of [...oldRows,...newRows]){
      if(!validBot(row?.id))continue;
      const id=row.id.toLowerCase();rows.delete(id);rows.set(id,{...row,id});
    }
    return [...rows.values()].slice(-500);
  }
  DS.personalForYouListingActive=()=>personalSession!==null;
  DS.openPersonalForYou=async function(){personalSession?.openPreferences?.();};
  async function startPersonalSession(session){
    const {section,grid:listingGrid}=session;
    const dialog=document.createElement('dialog');dialog.id='ds-personal-for-you';dialog.dataset.dsOwned='1';dialog.style.cssText='width:min(800px,94vw);max-height:85dvh;overflow:auto;box-sizing:border-box;background:Canvas;color:CanvasText;padding:16px;border:1px solid #64748b;border-radius:12px';
    const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    const button=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=fn;b.style.cssText='padding:7px 10px;margin:3px;max-width:100%;white-space:normal';return b;};
    const status=el('p','Verifying account…');status.setAttribute('role','status');status.style.cssText='font-size:12px;opacity:.8;margin:4px 0';
    const dialogStatus=el('p');dialogStatus.setAttribute('role','status');
    const setStatus=message=>{status.textContent=message;dialogStatus.textContent=message;};
    const close=()=>{if(activePersonal===dialog){closePersonal();session.flushPending?.();}};
    const route=location.href,owner=DS.foregroundWorkToken?.();
    const current=()=>personalSession===session&&section.isConnected&&location.href===route&&personalEnabled()&&!document.hidden&&DS.foregroundWorkCurrent?.(owner)!==false;
    const header=el('div');header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
    const title=el('h2','QoL For You');title.className='text-gray-12 dark:text-white text-lg font-semibold';title.style.margin='0';
    const headerActions=el('div');headerActions.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:4px';
    const refresh=button('Refresh',()=>{if(current())void session.refresh?.();});
    const preferences=button('Preferences',()=>void DS.openPersonalForYou());preferences.disabled=true;
    headerActions.append(refresh,preferences);header.append(title,headerActions);section.append(header,status);
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.append(el('h2','QoL For You preferences'),button('Close',close),dialogStatus);
    session.openPreferences=()=>{if(!current()||preferences.disabled||activePersonal)return;activePersonal=dialog;document.body.append(dialog);try{dialog.showModal();}catch{close();}};
    session.refresh=()=>{if(current()){removePersonalListing();ensurePersonalToolbar();}};
    try{
      const a=await personalAccount();if(!current())return;
      const key='dsqRecommendationPrefsV1:'+a.key,reviewKey='dsqPrivateReviewsV1:'+a.key,idleKey='dsqIdleFavoritesV1:'+a.key,usageKey='dsqForYouUsageV1:'+a.key,collectionsKey='dsqScannerCollectionsV2:'+a.key,metadataKey='dsqScannerMetadataV2:'+a.key,importedKey='dsqScannerImportedV1:'+a.key;
      let data=await DS.storageGet([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey],{strict:true});if(!current())return;
      let store=preferenceStore(data[key]);
      let original=JSON.stringify(data[key]??null),candidates=localCandidates(),nativeRows=[],busy=false;
      const suppressedPublicIds=new Set();let archiveRows=[],category="all";
      const profile=()=>store.profiles[store.selected];
      const controls=el('div'),results=el('div'),learnedPanel=el('details'),management=el('details');learnedPanel.open=true;management.append(el('summary','Private chatbot reviews'));
      const layout=el('div');layout.style.cssText='display:grid;gap:8px';layout.append(controls,learnedPanel,management);dialog.append(layout);section.append(results);
      const save=async()=>{
        if(!current())throw Error('Page changed; changes not saved.');
        if(!navigator.locks?.request)throw Error('Safe profile storage locking unavailable.');
        await navigator.locks.request('dsq-recommendation:'+a.key,async()=>{
          if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed; nothing saved.');
          const latest=(await DS.storageGet([key],{strict:true}))[key];if(JSON.stringify(latest??null)!==original)throw Error('Preferences changed in another tab; close and reopen.');
          if(await DS.storageSet({[key]:store},{immediate:true})!==true)throw Error('Could not save preferences.');
          original=JSON.stringify(store);
        });
      };
      const handle=fn=>async()=>{if(busy||!current())return;busy=true;try{await fn();}catch(e){status.textContent=String(e.message||e).slice(0,250);}finally{busy=false;}};
      // Manual encrypted snapshots; opt-in is local to this browser/account.
      const syncConsentKey='dsqPrivateForYouSyncConsentV1:'+a.key;
      const privateTransport=(action,extra={})=>new Promise((resolve,reject)=>{
        chrome.runtime.sendMessage({type:'DS_QOL_SYNC_PRIVATE_FOR_YOU',scope:a.key,action,...extra},r=>{
          if(chrome.runtime.lastError||!r?.ok)reject(Error(r?.message||'Private QoL Sync unavailable'));else resolve(r);
        });
      });
      const autoTransport=(action,extra={})=>new Promise((resolve,reject)=>{
        chrome.runtime.sendMessage({type:'DS_QOL_SYNC_PRIVATE_FOR_YOU_AUTO',scope:a.key,action,...extra},r=>{
          if(chrome.runtime.lastError||!r?.ok)reject(Error(r?.message||chrome.runtime.lastError?.message||'Automatic private sync unavailable'));else resolve(r);
        });
      });
      let autoState=null,autoTimer=null,autoRunning=false,autoLine=null;
      const paintAuto=()=>{if(autoLine)autoLine.textContent=(autoState?.enabled?'Automatic private sync enabled · '+autoState.interval+' min':'Automatic private sync is off')+(autoState?.lastSuccessAt?' · Last success '+new Date(autoState.lastSuccessAt).toLocaleString():'')+(autoState?.message?' · '+autoState.message:'');};
      const refreshAuto=async()=>{try{autoState=await autoTransport('status');paintAuto();}catch{autoState=null;paintAuto();}};
      async function autoReconcile(force=false){
        if(!current()||!autoState?.enabled||autoRunning||(!force&&(busy||activePersonal===dialog)))return;
        if(!force&&autoState.lastCheckAt&&Date.now()-autoState.lastCheckAt<autoState.interval*60000)return;
        if(!navigator.locks?.request)return;
        autoRunning=true;
        try{
          await navigator.locks.request('dsq-recommendation:'+a.key,{ifAvailable:true},lock=>lock&&navigator.locks.request('dsq-private-reviews:'+a.key,{ifAvailable:true},async reviewLock=>{
            if(!reviewLock||!current()||(await personalAccount()).key!==a.key||!current())return;
            const local=await DS.storageGet([key,reviewKey,syncConsentKey],{strict:true});if(local[syncConsentKey]!==true)return;
            reviewRows(local[reviewKey]);
            const records=Object.fromEntries(Object.entries(local[reviewKey]?.records||{}).filter(([id,r])=>r.kind==='chatbot'&&validBot(r.id)&&id==='chatbot:'+r.id));
            const profiles=local[key]===undefined?{version:1,selected:'global',profiles:{global:{...defaultProfile(),createdAt:0}}}:preferenceStore(local[key]);
            const snapshot=local[key]===undefined&&!Object.keys(records).length?null:{version:1,account:a.key,profiles,reviews:{version:1,records}};
            const r=await autoTransport('reconcile',{snapshot,force});
            if(r.download){
              if(!current()||(await personalAccount()).key!==a.key||!current())return;
              preferenceStore(r.download.profiles);reviewRows(r.download.reviews);
              if(r.download.account!==a.key||Object.entries(r.download.reviews.records).some(([id,row])=>row.kind!=='chatbot'||!validBot(row.id)||id!=='chatbot:'+row.id))throw Error('Invalid received account snapshot.');
              const check=await DS.storageGet([key,reviewKey,syncConsentKey],{strict:true});
              if(check[syncConsentKey]!==true||JSON.stringify(check[key]??null)!==JSON.stringify(local[key]??null)||JSON.stringify(check[reviewKey]??null)!==JSON.stringify(local[reviewKey]??null))throw Error('Local data changed; received snapshot not applied.');
              const other=Object.fromEntries(Object.entries(check[reviewKey]?.records||{}).filter(([,row])=>row.kind!=='chatbot')),merged={version:1,records:{...other,...r.download.reviews.records}};
              if(Object.keys(merged.records).length>5000)throw Error('Review limit exceeded; local data retained.');
              if(await DS.storageSet({[key]:r.download.profiles,[reviewKey]:merged},{immediate:true})!==true)throw Error('Local snapshot save could not be confirmed.');
              await autoTransport('ack',{digest:r.digest});data[key]=r.download.profiles;data[reviewKey]=merged;store=data[key];original=JSON.stringify(store);if(current()&&activePersonal!==dialog){controlsRender();render();}
            }
            if(current()&&r.message)status.textContent=r.message;
          }));
        }catch(e){if(current())status.textContent=String(e.message||e).slice(0,200);}
        finally{autoRunning=false;await refreshAuto();}
      }
      const b64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
      const un64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
      const derive=async(pass,salt)=>crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      const aad=new TextEncoder().encode('qol-private-for-you-v1:'+a.key);
      async function privateSync(direction,pass){
        if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed.');
        if((await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Enable private sync on this device first.');
        if(pass.length<12)throw Error('Use a shared passphrase of at least 12 characters.');
        if(!navigator.locks?.request)throw Error('Safe storage locking unavailable.');
        const remote=await privateTransport('read');
        let decoded=null;
        if(remote.value){const v=remote.value;decoded=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv),additionalData:aad},await derive(pass,un64(v.salt)),un64(v.cipher))));if(decoded.version!==1||decoded.account!==a.key)throw Error('Private snapshot account mismatch.');preferenceStore(decoded.profiles);reviewRows(decoded.reviews);if(Object.entries(decoded.reviews.records).some(([id,r])=>r.kind!=='chatbot'||!validBot(r.id)||id!=='chatbot:'+r.id))throw Error('Invalid chatbot review snapshot.');}
        await navigator.locks.request('dsq-recommendation:'+a.key,()=>navigator.locks.request('dsq-private-reviews:'+a.key,async()=>{
          if(!current()||(await personalAccount()).key!==a.key||!current()||(await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Account or consent changed.');
          const local=await DS.storageGet([key,reviewKey],{strict:true});
          const profiles=preferenceStore(local[key]);reviewRows(local[reviewKey]);
          const records=Object.fromEntries(Object.entries(local[reviewKey]?.records||{}).filter(([id,r])=>r.kind==='chatbot'&&validBot(r.id)&&id==='chatbot:'+r.id));
          if(direction==='upload'){
            if(decoded&&!confirm('Replace the encrypted cloud profiles and chatbot reviews with this device’s saved data? Other devices can download this snapshot.'))return;
            const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
            const cipher=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await derive(pass,salt),new TextEncoder().encode(JSON.stringify({version:1,account:a.key,profiles,reviews:{version:1,records}})))));
            if(cipher.length>48000)throw Error('Snapshot exceeds the current transport limit. No data uploaded.');
            if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed.');
            await privateTransport('write',{expected:remote.value,value:{version:1,salt:b64(salt),iv:b64(iv),cipher}});status.textContent='Encrypted private snapshot uploaded.';
          }else{
            if(!decoded)throw Error('No encrypted cloud snapshot exists.');
            if(!confirm('Replace local recommendation profiles and chatbot reviews with the cloud snapshot? Export a private backup first if needed. Other resource reviews are retained.'))return;
            const other=Object.fromEntries(Object.entries(local[reviewKey]?.records||{}).filter(([,r])=>r.kind!=='chatbot'));
            const merged={version:1,records:{...other,...decoded.reviews.records}};
            if(Object.keys(merged.records).length>5000)throw Error('Review limit exceeded; local data retained.');
            if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed.');
            if(await DS.storageSet({[key]:decoded.profiles,[reviewKey]:merged},{immediate:true})!==true)throw Error('Could not confirm local snapshot storage.');
            store=decoded.profiles;original=JSON.stringify(store);data[reviewKey]=merged;controlsRender();render();status.textContent='Private snapshot downloaded.';
          }
        }));
      }
      // Independent scanner snapshot, so downloading cannot replace local jobs or scan checkpoints.
      const inventoryKey='dsqScannerInventoryV2:'+a.key;
      const scannerKeys=[usageKey,idleKey,collectionsKey,metadataKey,inventoryKey];
      const scannerTransport=(action,extra={})=>new Promise((resolve,reject)=>chrome.runtime.sendMessage({type:'DS_QOL_SYNC_PRIVATE_SCANNER',scope:a.key,action,...extra},r=>{
        if(chrome.runtime.lastError||!r?.ok)reject(Error(r?.message||chrome.runtime.lastError?.message||'Encrypted scanner sync unavailable on this device'));else resolve(r);
      }));
      const count=v=>Number.isSafeInteger(v)&&v>=0?v:0;
      const str=(v,n)=>typeof v==='string'?v.slice(0,n):'';
      const cleanBot=r=>({id:r.id,name:str(r.name,200),title:str(r.title,200),creator:str(r.creator,120),tags:Array.isArray(r.tags)?r.tags.filter(t=>typeof t==='string').slice(0,40).map(t=>t.slice(0,100)):[]});
      const cleanIds=ids=>{if(!Array.isArray(ids)||ids.length>150000||ids.some(id=>!validBot(id))||new Set(ids).size!==ids.length)throw Error('Invalid scanner membership snapshot');return ids;};
      function scannerProjection(d){
        const u=d[usageKey],f=d[idleKey],c=d[collectionsKey],m=d[metadataKey],inv=d[inventoryKey];
        const bots=Array.isArray(u?.bots)?u.bots:[],meta=Object.values(m?.rows||{}),collections=Array.isArray(c?.rows)?c.rows.filter(r=>r.verified===true):[];
        if(bots.length>50000||meta.length>150000||collections.length>10000||[...bots,...meta].some(r=>!validBot(r?.id)))throw Error('Scanner projection exceeded its identity bounds');
        return {version:1,account:a.key,exportedAt:Date.now(),
          usage:u?{version:1,checkedAt:count(u.checkedAt),complete:u.complete===true,rows:count(u.rows),bots:bots.map(r=>({...cleanBot(r),userMessageCount:count(r.userMessageCount),conversationCount:count(r.conversationCount),confirmedUse:count(r.confirmedUse),personaUse:mergePersonaUse(r.personaUse)}))}:null,
          favorites:f?{version:1,checkedAt:count(f.checkedAt),ids:cleanIds(f.ids)}:null,
          collections:c?{version:2,checkedAt:count(c.checkedAt),complete:c.complete===true,rows:collections.map(r=>{if(!validBot(r.id)||r.itemCount!==r.ids?.length)throw Error('Invalid collection membership');return {id:r.id,name:str(r.name,200),itemCount:r.itemCount,ids:cleanIds(r.ids),verified:true};})}:null,
          metadata:m?{version:2,checkedAt:count(m.checkedAt),rows:Object.fromEntries(meta.filter(r=>count(r.nativeVerifiedAt)).map(r=>[r.id,{...cleanBot(r),nativeVerifiedAt:count(r.nativeVerifiedAt)}]))}:null,
          inventory:inv?{checkedAt:count(inv.checkedAt),visited:count(inv.visited),bots:Object.keys(inv.bots||{}).length,finished:inv.finished===true}:null};
      }
      function validateProjection(v){
        if(v?.version!==1||v.account!==a.key||!count(v.exportedAt))throw Error('Scanner snapshot account mismatch');
        if(v.usage&&(!Array.isArray(v.usage.bots)||v.usage.version!==1)||v.metadata&&(!v.metadata.rows||v.metadata.version!==2)||v.collections&&(!Array.isArray(v.collections.rows)||v.collections.version!==2)||v.favorites&&v.favorites.version!==1)throw Error('Invalid scanner snapshot');
        const clean=scannerProjection({[usageKey]:v.usage,[idleKey]:v.favorites,[collectionsKey]:v.collections,[metadataKey]:v.metadata});
        clean.exportedAt=v.exportedAt;
        if(v.inventory)clean.inventory={checkedAt:count(v.inventory.checkedAt),visited:Math.min(50000,count(v.inventory.visited)),bots:Math.min(50000,count(v.inventory.bots)),finished:v.inventory.finished===true};
        return clean;
      }
      async function transformBytes(bytes,kind,max){
        const stream=new Blob([bytes]).stream().pipeThrough(kind==='compress'?new CompressionStream('gzip'):new DecompressionStream('gzip'));
        const reader=stream.getReader(),parts=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Scanner snapshot exceeds safe transport size');}parts.push(value);}}finally{reader.releaseLock();}
        const result=new Uint8Array(size);let offset=0;for(const part of parts){result.set(part,offset);offset+=part.length;}return result;
      }
      const scannerAAD=(id,i,n)=>new TextEncoder().encode('qol-private-scanner-v1:'+a.key+':'+id+':'+i+':'+n);
      async function decodeScanner(remote,pass){
        const m=remote.manifest;if(!m)return null;
        const k=await derive(pass,un64(m.salt)),parts=[];
        if(!Array.isArray(remote.chunks)||remote.chunks.length!==m.count)throw Error('Incomplete scanner snapshot');
        for(let i=0;i<m.count;i++){const c=remote.chunks[i];parts.push(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(c.iv),additionalData:scannerAAD(m.id,i,m.count)},k,un64(c.cipher))));}
        const packed=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){packed.set(p,offset);offset+=p.length;}
        return validateProjection(JSON.parse(new TextDecoder().decode(await transformBytes(packed,'decompress',32*1024*1024))));
      }
      async function scannerSync(direction,pass){
        const verify=async()=>{if(!current()||(await personalAccount()).key!==a.key||!current()||(await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Account or private sync consent changed.');};
        if(pass.length<12)throw Error('Use your shared passphrase (at least 12 characters).');
        await verify();status.textContent='Preparing encrypted scanner snapshot…';
        const remote=await scannerTransport('read'),prior=await decodeScanner(remote,pass);
        if(direction==='upload'){
          const projection=scannerProjection(await DS.storageGet(scannerKeys,{strict:true}));
          if(!projection.usage&&!projection.favorites&&!projection.collections&&!projection.metadata&&!projection.inventory)throw Error('No local scanner results yet.');
          if(prior&&!confirm('Replace the encrypted scanner snapshot with the results from this device? Local results on other devices are not deleted.'))return;
          const packed=await transformBytes(new TextEncoder().encode(JSON.stringify(projection)),'compress',19*34000);
          const salt=crypto.getRandomValues(new Uint8Array(16)),id=crypto.randomUUID(),k=await derive(pass,salt),n=Math.ceil(packed.length/34000),chunks=[];
          for(let i=0;i<n;i++){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:scannerAAD(id,i,n)},k,packed.slice(i*34000,(i+1)*34000))));chunks.push({iv:b64(iv),cipher});}
          await verify();await scannerTransport('write',{expected:remote.manifest,manifest:{version:1,id,count:n,salt:b64(salt)},chunks});status.textContent='Encrypted scanner results uploaded. Download on your other device.';
        }else{
          if(!prior)throw Error('No encrypted scanner results uploaded yet.');await verify();
          const existing=(await DS.storageGet([importedKey],{strict:true}))[importedKey];if(existing?.exportedAt>prior.exportedAt)throw Error('Cloud snapshot is older than this device’s imported scanner results.');
          if(await DS.storageSet({[importedKey]:prior},{immediate:true})!==true)throw Error('Could not confirm local scanner snapshot storage.');
          data[importedKey]=prior;render();status.textContent='Scanner results downloaded. Local scan checkpoints and histories retained.';
        }
      }
      function mergedScannerEvidence(){
        const imported=data[importedKey];
        if(imported?.account!==a.key)return {usage:data[usageKey],favorites:data[idleKey],collections:data[collectionsKey],metadata:data[metadataKey]};
        const newer=(local,remote)=>!local||remote&&remote.checkedAt>local.checkedAt?remote:local;
        const rows=new Map((imported.usage?.bots||[]).map(r=>[r.id,r]));
        for(const r of data[usageKey]?.bots||[]){const prior=rows.get(r.id)||{};rows.set(r.id,{...prior,...r,userMessageCount:Math.max(prior.userMessageCount||0,r.userMessageCount||0),personaUse:mergePersonaUse(prior.personaUse,r.personaUse)});}
        const localMeta=data[metadataKey],remoteMeta=imported.metadata,meta={...(remoteMeta?.rows||{})};
        for(const [id,row] of Object.entries(localMeta?.rows||{}))if(!meta[id]||row.nativeVerifiedAt>=meta[id].nativeVerifiedAt)meta[id]=row;
        const localColl=data[collectionsKey],remoteColl=imported.collections;
        const collections=localColl?.complete&&!remoteColl?.complete?localColl:remoteColl?.complete&&!localColl?.complete?remoteColl:newer(localColl,remoteColl);
        return {usage:{version:1,bots:[...rows.values()]},favorites:newer(data[idleKey],imported.favorites),collections,metadata:{version:2,rows:meta}};
      }
      function controlsRender(){
        controls.replaceChildren();
        const selector=el('select');for(const [id,p] of Object.entries(store.profiles))selector.append(new Option(p.name,id));selector.value=store.selected;
        selector.onchange=handle(async()=>{store.selected=selector.value;await save();controlsRender();render();});
        controls.append(el('label','Recommendation profile '),selector,button('New profile',handle(async()=>{const name=prompt('Profile name')?.trim();if(!name||Object.keys(store.profiles).length>=30)return;const id=crypto.randomUUID();store.selected=id;store.profiles[id]={...defaultProfile(),name:name.slice(0,80)};await save();controlsRender();render();})),button('Duplicate',handle(async()=>{if(Object.keys(store.profiles).length>=30)return;const id=crypto.randomUUID();store.profiles[id]={...JSON.parse(JSON.stringify(profile())),name:(profile().name+' copy').slice(0,80)};store.selected=id;await save();controlsRender();render();})));
        const p=profile();
        function field(label,value,type='text'){const wrap=el('label',label+' '),input=el('input');input.type=type;if(type==='checkbox')input.checked=value;else input.value=value;input.style.maxWidth='100%';wrap.style.cssText='display:block;margin:6px 0';wrap.append(input);controls.append(wrap);return input;}
        const name=field('Name',p.name), interests=field('Interests (comma separated)',p.interests), dislikes=field('Dislikes (comma separated)',p.dislikes);
        const persona=field('Associate with native Persona UUID (optional)',p.personaId||'');
        const list=el('datalist');list.id='ds-personal-profile-personas';persona.setAttribute('list',list.id);
        const known=new Map((DS.state?.savedPersonas||[]).filter(r=>validBot(r.id)).map(r=>[r.id.toLowerCase(),r]));
        for(const row of mergedScannerEvidence().usage?.bots||[])for(const id of Object.keys(row.personaUse||{}))if(validBot(id)&&!known.has(id))known.set(id,{id,name:''});
        for(const [id,r] of known){const option=el('option');option.value=id;option.label=(r.name||'Observed Persona')+' · '+(globalThis.DSQPersonaRules?.miniId(id,[...known.values()])||id);list.append(option);}controls.append(list);
        controls.append(el('small','Persona association scopes verified usage signals; Favorites and reviews remain account-wide. Native conversation associations do not prove message authorship.'));
        const exploration=field('Exploration (0–50% neutral discoveries)',Math.round((p.exploration||0)*100),'number');exploration.min='0';exploration.max='50';exploration.step='5';
        const creatorCap=field('Preferred maximum cards per creator (1–12)',p.creatorCap||2,'number');creatorCap.min='1';creatorCap.max='12';creatorCap.step='1';
        const preset=el('select');for(const k of Object.keys(weightPresets))preset.append(new Option(k,k));preset.value=p.preset;controls.append(el('label','Signal preset '),preset);
        const learn=field('Learn from saved interactions and private reviews',p.learn!==false,'checkbox'),legacy=field('Include browser-wide legacy Favorites, Later, Opened usage and manual blocks (may contain other accounts)',p.legacy===true,'checkbox'),unseen=field('Prioritize unseen (exclude known Favorites, Opened, Later, reviews and recently seen)',p.excludeSeen!==false,'checkbox');
        const weights=el('details');weights.append(el('summary','Advanced signal weights'));const weightInputs={};
        for(const [k,v] of Object.entries(profileWeights(p))){const label=el('label',k+' '),input=el('input');input.type='number';input.min='0';input.max='10';input.step='.25';input.value=v;input.style.width='72px';label.append(input);weights.append(label);weightInputs[k]=input;}
        preset.onchange=()=>{for(const [k,v] of Object.entries({...weightPresets[preset.value]||weightPresets.balanced,feedback:4,manualBlock:3}))weightInputs[k].value=v;};
        controls.append(weights);
        const exclusions=field('Exclude chatbot IDs from learning (comma separated)',Object.keys(p.excluded||{}).filter(k=>p.excluded[k]).join(', '));
        controls.append(button('Save learning exclusions',handle(async()=>{p.excluded=Object.fromEntries(exclusions.value.split(/[\s,;]+/).filter(validBot).map(id=>[id.toLowerCase(),true]));await save();render();}))); 
        if(store.selected!=='global')controls.append(button('Delete profile',handle(async()=>{if(!confirm('Delete this profile only?'))return;delete store.profiles[store.selected];store.selected='global';await save();controlsRender();render();})));
        controls.append(button('Save profile',handle(async()=>{if(persona.value.trim()&&!validBot(persona.value.trim()))throw Error('Enter a native Persona UUID or leave it empty.');Object.assign(p,{personaId:persona.value.trim().toLowerCase(),exploration:Math.max(0,Math.min(.5,Number(exploration.value)/100||0)),creatorCap:Math.max(1,Math.min(12,Math.round(Number(creatorCap.value)||2))),name:name.value.trim().slice(0,80)||'Profile',interests:interests.value.slice(0,2000),dislikes:dislikes.value.slice(0,2000),preset:preset.value,weights:Object.fromEntries(Object.entries(weightInputs).map(([k,v])=>[k,Math.min(10,Math.max(0,Number(v.value)||0))])),learn:learn.checked,legacy:legacy.checked,excludeSeen:unseen.checked});await save();controlsRender();render();})),button('Reset profile',handle(async()=>{if(!confirm('Reset this recommendation profile? Reviews, Favorites and blocks remain.'))return;store.profiles[store.selected]={...defaultProfile(),name:p.name};await save();controlsRender();render();})),button('Export private preference backup',handle(async()=>{const backup={format:'dsq-personal-preferences-v1',account:a.key,exportedAt:new Date().toISOString(),profiles:store,reviews:data[reviewKey]||{version:1,records:{}}};const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const link=el('a');link.href=url;link.download='qol-private-preferences.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);})),button('Refresh native candidates',()=>void session.refresh?.()));
        const sync=el('details');sync.append(el('summary','New: Private For You sync (optional)'));
        sync.append(el('p','Encrypted snapshots through QoL Cloud Sync, never Archive. Manual transfer is available; automatic reconciliation is separately enabled below. Includes saved profiles, interests and chatbot reviews/feedback. Off by default on each device. Disabling does not erase a previously uploaded snapshot. Keep your shared passphrase; it cannot be recovered.'));
        const consent=el('input');consent.type='checkbox';consent.disabled=true;const consentLabel=el('label','Enable private sync on this device ');consentLabel.append(consent);sync.append(consentLabel);
        const pass=el('input');pass.type='password';pass.placeholder='Shared sync passphrase';pass.autocomplete='off';sync.append(pass);
        DS.storageGet([syncConsentKey],{strict:true}).then(r=>{consent.checked=r[syncConsentKey]===true;consent.disabled=false;}).catch(()=>{});
        consent.onchange=handle(async()=>{if(await DS.storageSet({[syncConsentKey]:consent.checked},{immediate:true})!==true)throw Error('Consent could not be saved.');if(!consent.checked)await autoTransport('disable');await refreshAuto();});
        for(const [label,direction] of [['Upload encrypted snapshot','upload'],['Download encrypted snapshot','download']])sync.append(button(label,handle(async()=>{const secret=pass.value;pass.value='';await privateSync(direction,secret);})));
        const auto=el('details');auto.append(el('summary','Automatic private For You sync (experimental)'),el('p','Separate opt-in. Runs on a signed-in QoL For You page at the selected interval; not when the page is closed. Concurrent edits stop automatic reconciliation rather than guessing. Use manual transfer to resolve a conflict. The passphrase is not stored as text.'));
        const autoMode=el('select');for(const [v,l] of [['both','Upload and receive'],['upload','Upload only'],['receive','Receive only']])autoMode.append(new Option(l,v));autoMode.value=autoState?.mode||'both';
        const interval=el('select');for(const n of [5,15,30,60,180,720])interval.append(new Option(n+' minutes',String(n)));interval.value=String(autoState?.interval||30);
        autoLine=el('p');autoLine.setAttribute('role','status');auto.append(el('label','Direction '),autoMode,el('label','Interval '),interval,autoLine);paintAuto();
        auto.append(button('Enable / update automatic private sync',handle(async()=>{if(!consent.checked)throw Error('Enable private sync on this device first.');const secret=pass.value;pass.value='';autoState=await autoTransport('configure',{mode:autoMode.value,interval:Number(interval.value),passphrase:secret});await refreshAuto();paintAuto();})),button('Disable automatic private sync',handle(async()=>{await autoTransport('disable');await refreshAuto();paintAuto();})),button('Sync private data now',handle(async()=>{await autoReconcile(true);if(current()){controlsRender();render();}})));
        sync.append(auto);
        sync.append(el('p','For automatic sharing, open QoL Settings → Account & Sync → Private scanner sync. Choose PC: scan + share or Phone: receive only. Manual encrypted transfer is still available below. Includes compact chatbot usage evidence, Favorites, verified Collections and public metadata; no message contents, raw conversation IDs, browser-wide blocks or scan checkpoints. Keep scanning disabled/manual on devices that should only consume results.'));
        for(const [label,direction] of [['Upload scanner results','upload'],['Download scanner results','download']])sync.append(button(label,handle(async()=>{const secret=pass.value;pass.value='';await scannerSync(direction,secret);})));
        controls.append(sync);
        if(DS.state.settings.personalForYouArchiveEnabled===true){
          const archive=el('details');archive.append(el('summary','Archive-assisted public discovery'));
          archive.append(el('small','Only this explicitly entered public topic and pool are sent to Archive. A topic is visible to the service/network; no private profile or chat information is sent. Native public index verification is required.'));
          const kind=el('select'),pool=el('select'),topic=el('input');kind.setAttribute('aria-label','Public topic type');pool.setAttribute('aria-label','Public discovery pool');topic.setAttribute('aria-label','Explicit public topic');
          for(const [label,value] of [['Any public topic','all'],['Official tag','tag'],['Known keyword','keyword'],['Theme ID','theme'],['Public creator username','creator']])kind.append(new Option(label,value));
          for(const [label,value] of [['Relevant sample','relevant'],['Recently published','recent'],['Lesser-known','lesser-known']])pool.append(new Option(label,value));
          topic.placeholder='Public topic (not your private interests)';topic.maxLength=120;topic.disabled=true;topic.style.maxWidth='100%';
          kind.onchange=()=>{topic.disabled=kind.value==='all';if(topic.disabled)topic.value='';};
          const row=el('div');row.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin-top:6px';row.append(kind,topic,pool);
          archive.append(row,button('Refresh Archive sample',handle(async()=>{
            if(DS.state.settings.personalForYouArchiveEnabled!==true)return close();
            const explicitKey=kind.value==='all'?'all':topic.value.trim();
            if(!explicitKey){status.textContent='Enter a public topic.';return;}
            status.textContent='Retrieving and checking a bounded Archive public sample…';
            let extra;
            try{extra=await archivePublicCandidates(kind.value,explicitKey,pool.value);}catch{}
            if(!current()||DS.state.settings.personalForYouArchiveEnabled!==true||(await personalAccount()).key!==a.key||!current()){if(personalSession===session)removePersonalListing();return;}
            if(extra?.ok){
              for(const id of extra.suppressedIds||[])if(validBot(id)&&suppressedPublicIds.size<1000)suppressedPublicIds.add(id);
              archiveRows=(extra.candidates||[]).filter(r=>r.archiveAssisted===true&&Number.isFinite(r.nativeVerifiedAt)&&Date.now()-r.nativeVerifiedAt<120000).slice(0,20);
              status.textContent=`${archiveRows.length} Archive candidates verified in the native public index. ${extra.coveragePartial?'Archive coverage is incremental. ':''}${extra.unavailable?'Some metadata was temporarily unavailable. ':''}${extra.more?'Refresh for the next bounded batch after the rate-limit interval. ':''}${extra.suppressed?'Suppressed rows excluded. ':''}`;
              if(archiveRows.length){render();return;}
            }
            if(extra?.status==='cooldown'||extra?.status===429||extra?.ok&&extra?.retryAt>Date.now()){
              status.textContent='Archive refresh temporarily limited'+(extra.retryAt>Date.now()?' (try again in '+Math.ceil((extra.retryAt-Date.now())/1000)+'s)':'')+'. Native discovery remains available.';render();return;
            }
            archiveRows=[];try{const fallback=await publicCandidates();if(!current()||(await personalAccount()).key!==a.key||!current()){if(personalSession===session)removePersonalListing();return;}nativeRows=mergePersonalCandidates(nativeRows,fallback);status.textContent='Archive sample unavailable or empty; using native discovery.';}
            catch{status.textContent='Archive and native public lookup unavailable; using current listing.';}
            render();
          })));
          controls.append(archive);
        }
      }
      function renderLearned(model,p){
        learnedPanel.replaceChildren(el('summary','What QoL thinks you like'),el('p','These are guesses from your saved activity. Correct them or adjust their priority. Wrong removes that inferred preference; it does not mark bots as disliked.'));
        const corrections=preferenceCorrections(p);
        const positive=[...model.inferredTaste].filter(([key,v])=>v>0&&key.length<=128).sort((a,b)=>b[1]-a[1]);
        const topics=positive.filter(([key])=>!key.startsWith('text:'));
        const selected=[...new Set([...corrections.keys(),...topics.slice(0,8).map(([key])=>key),...positive.slice(0,8).map(([key])=>key)])];
        if(!selected.length)learnedPanel.append(el('p','No inferred preferences yet. Enable learning and collect usage, Favorites or reviews.'));
        const list=el('div');list.style.cssText='display:grid;gap:8px';
        const visible=selected.slice(0,8);
        if(selected.length>8){const more=el('details');more.append(el('summary','More inferred or corrected preferences ('+(selected.length-8)+')'));learnedPanel.append(list,more);for(const key of selected.slice(8))addRow(key,more);}else learnedPanel.append(list);
        for(const key of visible)addRow(key,list);
        function addRow(key,host){
          const correction=corrections.get(key)||{verdict:'auto',priority:1};
          const [kind,...parts]=key.split(':'),value=parts.join(':');
          const row=el('div');row.style.cssText='padding:8px;border:1px solid #64748b66;border-radius:8px;display:grid;gap:4px';
          row.append(el('strong',kind==='creator'?'You seem to like bots by '+value:kind==='tag'?'You seem to enjoy the '+value+' tag':'You seem to enjoy bots related to '+value));
          row.append(el('small',(correction.verdict==='agree'?'Confirmed':correction.verdict==='disagree'?'Marked wrong':'Inferred')+' · '+(correction.priority===2?'High':correction.priority===.5?'Low':'Normal')+' priority'));
          const reasons=[...(model.why.get(key)||[])].slice(0,3);if(reasons.length)row.append(el('small',reasons.join('; ')));const samples=model.evidence?.get(key)||0;if(samples)row.append(el('small',samples+' contributing chatbot'+(samples===1?'':'s')+' · '+(samples>=5?'broader evidence':samples>=2?'some evidence':'limited evidence')+' (not a calibrated probability)'));
          const actions=el('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:4px';
          const action=(label,change,pressed=false,disabled=false)=>{
            const b=button(label,handle(async()=>{
              if(profile()!==p)return;
              const before=p.facetFeedback,next=Object.fromEntries(preferenceCorrections(p));
              const value=change(correction);
              if(value===null)delete next[key];else{if(!Object.hasOwn(next,key)&&Object.keys(next).length>=100)throw Error('Reset an existing correction before adding another.');next[key]=value;}
              p.facetFeedback=next;
              try{await save();}catch(e){p.facetFeedback=before;dialogStatus.textContent=String(e.message||e);throw e;}
              dialogStatus.textContent='Preference saved.';render();
            }));b.disabled=disabled;b.setAttribute('aria-pressed',String(pressed));if(pressed)b.style.outline='2px solid #8b9ccc';actions.append(b);
          };
          action('Right',c=>({...c,verdict:'agree'}),correction.verdict==='agree');
          action('Wrong',c=>({...c,verdict:'disagree'}),correction.verdict==='disagree');
          action('Lower priority',c=>({...c,priority:c.priority===2?1:.5}),correction.priority===.5,correction.priority===.5||correction.verdict==='disagree');
          action('Higher priority',c=>({...c,priority:c.priority===.5?1:2}),correction.priority===2,correction.priority===2||correction.verdict==='disagree');
          action('Reset',()=>null,false,!corrections.has(key));row.append(actions);host.append(row);
        }
      }
      function render(){
        const p=profile(),reviews=reviewRows(data[reviewKey]),cov=data.dsFavoritesCoverageV1?.accountKey===a.favoritesKey&&!data.dsFavoritesCoverageV1.partial?data.dsFavoritesCoverageV1:null;
        const evidence=mergedScannerEvidence(),rows=historicalRows(reviews,cov,evidence.favorites,p,evidence.usage,evidence.collections,evidence.metadata),model=deriveTaste(rows,p);
        renderLearned(model,p);
        const st=DS.state||{},exclude=new Set(st.blockedBots?.ids||[]);for(const id of st.notInterestedBots?.ids||[])exclude.add(id);
        if(p.excludeSeen!==false){for(const row of rows)exclude.add(row.id);for(const id of st.openedChats||[])exclude.add(id);for(const id of st.favoriteBots?.ids||[])exclude.add(id);for(const id of st.laterBots?.ids||[])exclude.add(id);for(const row of st.recentlySeenBots?.entries||[])exclude.add(row.id);}
        const independent=mergePersonalCandidates(nativeRows,DS.state.settings.personalForYouArchiveEnabled===true?archiveRows:[]);
        const eligibleCandidates=mergePersonalCandidates(candidates,independent);
        for(const id of suppressedPublicIds)exclude.add(id);
        for(const row of eligibleCandidates)if(DS.personalCandidateBlocked?.(row)||row.archiveAssisted===true&&Date.now()-row.nativeVerifiedAt>600000)exclude.add(row.id);
        let categoryRows=eligibleCandidates;if(category==='exploration')categoryRows=eligibleCandidates.filter(r=>[...facets(r)].every(([k])=>!(model.taste.get(k)||0)));
        if(category==='reviews'||category==='favorites'||category==='usage'||category==='collections'){
          const seeds=rows.filter(r=>category==='reviews'?r.review?.rating>=4:category==='favorites'?r.favorite:category==='usage'?r.userMessageCount>0:r.collection);
          const categoryModel=deriveTaste(seeds,{...p,interests:'',dislikes:''});
          categoryRows=eligibleCandidates.filter(r=>[...facets(r)].some(([k])=>(categoryModel.taste.get(k)||0)>0));
        }
        // Prefer independent candidates which are not already in the native listing.
        const visibleIds=new Set(localCandidates().map(r=>r.id.toLowerCase()));
        const independentIds=new Set(independent.map(r=>r.id));
        let ranked=rankPersonalCandidates(categoryRows.filter(r=>independentIds.has(r.id)&&!visibleIds.has(r.id)),model,p,exclude,12);
        if(!ranked.length)ranked=rankPersonalCandidates(categoryRows,model,p,exclude,12);
        session.lastRows=ranked;
        results.replaceChildren();
        const categorySelect=el('select');categorySelect.setAttribute('aria-label','Recommendation category');for(const [v,l] of [['all','For You'],['reviews','Because You Liked'],['favorites','Based on Favorites'],['usage','Based on Usage'],['collections','Based on Collections'],['exploration','Explore unfamiliar bots']])categorySelect.append(new Option(l,v));categorySelect.value=category;categorySelect.onchange=()=>{category=categorySelect.value;render();};results.append(categorySelect);
        if(!ranked.length)results.append(el('p','No eligible candidates in this sample. Refresh the public sample or adjust the exclusions.'));
        const grid=el('div');grid.className='ds-personal-card-grid';grid.dataset.dsOwned='1';grid.style.cssText='display:grid;gap:12px;margin-top:6px;align-items:stretch';grid.style.gridTemplateColumns=listingGrid.style.gridTemplateColumns||'repeat(auto-fill,minmax(min(100%,160px),1fr))';grid.style.gap=listingGrid.style.gap||'12px';results.append(grid);
        for(const row of ranked){
          const card=el('article');card.className='ds-personal-bot-card relative group rounded-xl bg-gray-3 hover:bg-gray-4 border-1 border-solid border-gray-6';card.style.cssText='display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid var(--gray-6,#64748b66);border-radius:12px;overflow-wrap:anywhere';
          const check=e=>{if(!current()||DS.personalCandidateBlocked?.(row)||DS.state?.blockedBotIdSet?.has(row.id)||DS.state?.notInterestedBots?.ids?.includes(row.id)||suppressedPublicIds.has(row.id)||row.archiveAssisted===true&&(DS.state.settings.personalForYouArchiveEnabled!==true||Date.now()-row.nativeVerifiedAt>600000)){e.preventDefault();render();}};
          const chatLink=el('a');chatLink.href=location.origin+'/chat/'+row.id;chatLink.rel='noopener noreferrer';chatLink.onclick=check;chatLink.setAttribute('aria-label','Open chat with '+(row.name||row.id));chatLink.style.cssText='display:flex;aspect-ratio:1;position:relative;align-items:center;justify-content:center;background:rgba(127,127,127,.12);overflow:hidden';
          const image=el('img');image.alt=row.name||'Chatbot avatar';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.style.cssText='width:100%;height:100%;object-fit:cover;position:absolute;inset:0';
          const placeholder=el('span',(row.name||'Chatbot').slice(0,1).toUpperCase());placeholder.style.cssText='font-size:3rem;opacity:.5';placeholder.setAttribute('aria-hidden','true');chatLink.append(placeholder);
          const src=personalAvatar(row.avatarUrl||row.image);if(src){image.onerror=()=>image.remove();image.src=src;chatLink.append(image);}
          const badge=el('span','QoL For You');badge.style.cssText='position:absolute;bottom:0;left:50%;transform:translateX(-50%);padding:3px 8px;border-radius:4px 4px 0 0;background:#6841a5;color:white;font-size:11px;white-space:nowrap';chatLink.append(badge);
          const body=el('div');body.style.cssText='display:flex;flex-direction:column;gap:7px;padding:10px;flex:1;min-width:0;min-height:180px';
          const link=el('a',row.name||row.id);link.href=chatLink.href;link.rel='noopener noreferrer';link.onclick=check;link.style.cssText='font-weight:700;color:inherit;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';link.title=row.name||row.id;
          body.append(link);if(row.creator){const creator=el('small','@'+row.creator.replace(/^@/,''));creator.style.opacity='.8';body.append(creator);}
          const description=el('div',row.description||row.title||'');description.style.cssText='font-size:0.86rem;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;min-height:3.4em';body.append(description);
          const tags=el('div');tags.style.cssText='display:flex;gap:4px;flex-wrap:wrap;max-height:52px;overflow:hidden';for(const tag of (row.tags||[]).slice(0,8)){const chip=el('span',tag);chip.style.cssText='font-size:11px;padding:2px 5px;border-radius:4px;background:rgba(127,127,127,.18)';tags.append(chip);}body.append(tags);
          const detail=el('details');detail.style.cssText='font-size:12px;margin-top:auto';detail.append(el('summary','Why recommended'),el('div',row.reasons.length?row.reasons.map(r=>r.text+' ('+r.sources.join('; ')+')').join(' · '):'Explore a different chatbot · no strong matching evidence'));
          if(row.archiveAssisted===true){
            detail.append(el('small','Archive discovery • current native public index match; classifications are historical and provisional.'));
            const count=row.archiveMetrics?.messageCount;
            if(count)detail.append(el('div',`Historical public message count: ${count.value.toLocaleString()} (observed ${new Date(count.observedAt).toLocaleDateString()})`));
            if(row.archiveThemes?.length)detail.append(el('div','Archive theme hints: '+row.archiveThemes.slice(0,6).map(t=>t.id+(t.confidence==='text-candidate'?' (text match)':' (tag evidence)')).join(' · ')));
          }
          body.append(detail);
          const actions=el('details');actions.append(el('summary','Feedback & actions'));actions.style.fontSize='12px';
          const info=el('a','View profile');info.href=location.origin+'/chatbot/'+row.id;info.rel='noopener noreferrer';info.onclick=check;actions.append(info);
          for(const [label,value] of [['More like this','more'],['Less like this','less'],['Already seen','seen'],['Never recommend','never']])actions.append(button(label,handle(async()=>{p.feedback||={};p.feedback[row.id]=value;if(['more','less'].includes(value)){p.feedbackMeta||={};p.feedbackMeta[row.id]={name:String(row.name||'').slice(0,180),creator:String(row.creator||'').slice(0,180),tags:(row.tags||[]).slice(0,24),description:String(row.description||'').slice(0,600)};}await save();render();})));
          if(DS.state.settings.enablePrivateReviews===true)actions.append(button('Private review',()=>{close();DS.openPrivateReview?.({...row,kind:'chatbot'});}));
          body.append(actions);card.append(chatLink,body);
          const profileLink=el('a','ⓘ');profileLink.href=info.href;profileLink.onclick=check;profileLink.setAttribute('aria-label','View profile of '+(row.name||row.id));profileLink.title='View profile';profileLink.style.cssText='position:absolute;right:8px;top:8px;display:grid;place-items:center;width:29px;height:29px;border-radius:50%;background:rgba(0,0,0,.55);color:white;font-size:18px;text-decoration:none';card.append(profileLink);grid.append(card);
        }
        while(management.children.length>1)management.lastElementChild.remove();
        management.append(learned);
        if(!reviews.length)management.append(el('p','No chatbot reviews for this verified account.'));
        for(const r of reviews.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).slice(0,100))management.append(button(`${r.rating||'—'}/5 · ${r.name||r.id}`,()=>{close();DS.openPrivateReview?.({...r,kind:'chatbot'});}));
      }
      const refreshRows=async(force=false)=>{
        if(busy||!current())return;busy=true;setStatus('Refreshing public candidate sample…');
        try{
          const extra=await autoPublicSample(force);
          if(!current())return;
          const verified=await personalAccount(true);
          if(!current()||verified.key!==a.key){if(personalSession===session)removePersonalListing();return;}
          // Reload verified account data on explicit refresh, including newly scanned history.
          const next=await DS.storageGet([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey],{strict:true});
          if(!current())return;
          data=next;store=preferenceStore(data[key]);original=JSON.stringify(data[key]??null);
          nativeRows=extra;candidates=localCandidates();
          setStatus('Personalized locally · '+store.profiles[store.selected].name);
        }catch(e){if(!current())return;setStatus(nativeRows.length?'Public sample unavailable; using the previous public sample.':'Public sample unavailable; ranking the current listing locally.');}
        finally{busy=false;}
        if(current()){controlsRender();render();}
      };
      session.refresh=()=>refreshRows(true);
      session.rerender=()=>{
        if(!current()||busy)return;
        session.flushPending?.();
        const now=Date.now();if(now-session.lastFilterCheck<2000)return;session.lastFilterCheck=now;
        if(session.lastRows?.some(row=>DS.personalCandidateBlocked?.(row)||DS.state?.blockedBotIdSet?.has(row.id)||DS.state?.notInterestedBots?.ids?.includes(row.id)||row.archiveAssisted===true&&Date.now()-row.nativeVerifiedAt>600000))render();
      };
      let updateTimer,pendingUpdate=false;
      const updateKeys=new Set([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey]);
      const onStorage=(changes,area)=>{
        if(area!=='local'||!current()||!Object.keys(changes).some(k=>updateKeys.has(k)))return;
        pendingUpdate=true;session.flushPending?.();
      };
      session.flushPending=()=>{
        if(!pendingUpdate||!current()||busy||activePersonal===dialog)return;
        if(updateTimer)return;updateTimer=setTimeout(async()=>{
          updateTimer=null;if(!current()||busy||activePersonal===dialog)return;pendingUpdate=false;
          try{const verified=await personalAccount(true);if(!current()||verified.key!==a.key){if(personalSession===session)removePersonalListing();return;}
            const next=await DS.storageGet([...updateKeys],{strict:true});if(!current()||busy)return;
            data=next;store=preferenceStore(data[key]);original=JSON.stringify(data[key]??null);controlsRender();render();
          }catch{if(current())setStatus('New preference data will be loaded on refresh.');}
        },1000);
      };
      const mirror=typeof MutationObserver==='function'?new MutationObserver(()=>{dialogStatus.textContent=status.textContent;}):null;
      mirror?.observe(status,{childList:true,characterData:true,subtree:true});
      globalThis.chrome?.storage?.onChanged?.addListener(onStorage);
      void refreshAuto().then(()=>autoReconcile());autoTimer=setInterval(()=>{if(current())void autoReconcile();},60000);
      session.dispose=()=>{clearTimeout(updateTimer);clearInterval(autoTimer);mirror?.disconnect();globalThis.chrome?.storage?.onChanged?.removeListener(onStorage);};
      controlsRender();render();preferences.disabled=false;setStatus('Personalized locally · '+store.profiles[store.selected].name);
      void refreshRows(false);
    }catch(e){if(current()){setStatus('Waiting for a verified SpicyChat session. '+String(e.message||e).slice(0,180));session.retryAt=Date.now()+15000;}}
  }
  function personalAvatar(value){
    if(typeof value!=='string'||!value||value.length>2000)return '';
    try{
      const url=new URL(value.startsWith('avatars/')?'https://cdn.nd-api.com/'+value:value,location.origin);
      return url.protocol==='https:'&&!url.username&&!url.password&&(/(^|\.)nd-api\.com$/i.test(url.hostname)||/(^|\.)spicychat\.ai$/i.test(url.hostname))?url.href:'';
    }catch{return '';}
  }
  function personalListingGrid(){
    // The saved Home HTML has Hits > flex > grid > Hits-HitCard (display: contents).
    // Search actual native card ancestors rather than assuming the immediate parent is the grid.
    const native=document.querySelector('[data-testid="CharacterCard"]');
    for(let p=native?.parentElement;p&&p!==document.body;p=p.parentElement){
      if(p.classList.contains('grid')||getComputedStyle(p).display==='grid')return p;
      if(p.matches('[data-testid="CharacterListingResults"],main'))break;
    }
    return null;
  }
  function ensurePersonalToolbar(){
    const settings=DS.state?.settings||{},path=DS.normalizedRoutePath?.()||location.pathname;
    const recommended=/^\/(?:recommended-bots|recommendations)\/?$/i.test(path),home=DS.isHomePage?.()||/^\/(?:discover)?\/?$/i.test(path);
    const mode=settings.personalForYouPlacement;
    const wanted=personalEnabled()&&!document.hidden&&((mode==='both'&&(home||recommended))||(mode==='home'&&home)||(mode==='recommendations'&&recommended));
    if(!wanted){removePersonalListing();return;}
    const grid=personalListingGrid();
    if(!grid?.parentElement){removePersonalListing();return;}
    if(personalSession&&personalSession.route===location.href&&personalSession.archive===settings.personalForYouArchiveEnabled&&personalSession.grid===grid&&personalSession.section.isConnected){
      if(personalSession.retryAt&&Date.now()>=personalSession.retryAt&&document.documentElement?.getAttribute('data-ds-card-token-main-auth')==='1'){removePersonalListing();}
      else{personalSession.rerender?.();return;}
    }
    removePersonalListing();
    const section=document.createElement('section');section.id='ds-personal-for-you-listing';section.dataset.dsOwned='1';section.dataset.dsRecommendationHelper='1';section.setAttribute('aria-label','QoL For You recommendations');section.style.cssText='width:100%;min-width:0;margin:0 0 18px;box-sizing:border-box';
    grid.parentElement.insertBefore(section,grid);
    const session={section,grid,route:location.href,archive:settings.personalForYouArchiveEnabled,lastFilterCheck:0};personalSession=session;
    void startPersonalSession(session);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)removePersonalListing();else if(personalEnabled())ensurePersonalToolbar();});
  window.addEventListener('ds-qol-card-token-auth-captured-v1',()=>{if(personalSession?.retryAt&&Date.now()>=personalSession.retryAt)ensurePersonalToolbar();});
  window.addEventListener('ds-qol-private-session-changed-v1',()=>{if(personalSession){removePersonalListing();if(!document.hidden)setTimeout(()=>ensurePersonalToolbar(),0);}});

  DS.applyRecommendationHelpers = async function applyRecommendationHelpers() {
    ensurePersonalToolbar();
    const settings = DS.state?.settings || {};
    await captureOwnHandles();
    if (!settings.enabled || !settings.enableRecommendationHelpers) {
      removeUi();
      if (DS.state.recommendationHelpersWasActive) DS.applyCardHiding?.();
      DS.state.recommendationHelpersWasActive = false;
      return;
    }
    DS.state.recommendationHelpersWasActive = true;
    await loadOwnHandles();
    // The native inventory is synchronous; share it across the three UI steps.
    if (!DS.state?.settings?.enabled || !DS.state.settings.enableRecommendationHelpers) return;
    const entries = DS.collectCards?.() || [];
    const lookup = DS.createRecommendationFilterLookup();
    addSessionButtons(entries);
    ensureRandomToolbar(entries);
    applyPreferenceDecorations(entries, lookup);
  };

  DS.removeRecommendationHelpers = function removeRecommendationHelpers() {
    removePersonalListing();
    removeUi();
    DS.state.recommendationHelpersWasActive = false;
  };
})();

}
