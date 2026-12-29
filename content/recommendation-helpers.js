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
  const broadTags=new Set(['nsfw','sfw','male','female','malepov','femalepov','any pov','anypov','original character','scenario','multiple characters','mature']);
  const genericWords=new Set('the and for not but was has had can may our out all any who why how its into than too now new old one two you your yours mine myself yourself herself himself themselves something nothing anything everything being been does did doing said says say tell tells going went get gets got let lets really just very also still over under such each while through around between upon again ever both either another these those them then there here where would could should must shall this that your with from have they their about will what just character chatbot when were there into only some then which been you are she her him his them someone something very more most make makes even would could should want wants time life world story roleplay looking look like likes first last other after before never always every know little really much back here good take come love loves'.split(' '));
  const neutralTags=new Set(['image generation','image gen','imagegen','image generator','image generation enabled','image generating','image generation bot','ai image generation','imagegen bot','image gen bot','image generating bot','image generation support','imagegeneration','image generation beta']);
  const meaningfulWord=w=>w.length>=3&&!genericWords.has(w)&&!/^\d+$/u.test(w)&&!['nbsp','quot','amp','https','http','www','com','user','char','bot','role','name','edit','description','greeting','scenario','image','generation','imagegen','imagegeneration'].includes(w);
  const meaningfulFacet=k=>k.startsWith('tag:')?!neutralTags.has(k.slice(4)):!k.startsWith('text:')||k.slice(5).split(' ').every(meaningfulWord);
  const tagTerms=value=>Array.isArray(value)?[...new Set(value.map(norm).filter(Boolean))].slice(0,100):terms(value);
  const selectedPersonas=p=>[...new Set((Array.isArray(p.personaIds)&&p.personaIds.length?p.personaIds:[p.personaId]).filter(validBot).map(v=>v.toLowerCase()))].slice(0,100);
  const personalityTraits=Object.freeze({
    submissive:['submissive','submissiveness','submission','sub'],
    dominant:['dominant','dominance','dom'],
    'gentle dom':['gentle dom','gentle dominant','soft dom','soft dominant','gentle dominance','soft dominance'],
    switch:['switch','switching','versatile'],
    obsessive:['obsessive','obsessed','obsession','obsessively','yandere'],
    possessive:['possessive','possessiveness','possessively'],
    protective:['protective','overprotective','protectiveness'],
    affectionate:['affectionate','affection','loving','cuddly'],
    shy:['shy','timid','bashful'],
    confident:['confident','assertive','self assured'],
    playful:['playful','teasing','mischievous'],
    bratty:['bratty','brat'],
    caring:['caring','compassionate','nurturing','empathetic'],
    gentle:['gentle','tender','soft spoken'],
    reserved:['reserved','quiet','stoic'],
    jealous:['jealous','jealousy'],
    manipulative:['manipulative','manipulation'],
    controlling:['controlling','controlling behavior'],
    aggressive:['aggressive','aggression','hostile'],
    sadistic:['sadistic','sadist'],
    masochistic:['masochistic','masochist'],
    loyal:['loyal','loyalty','faithful'],
    independent:['independent','self reliant'],
    patient:['patient','patiently','patience'],
    humorous:['humorous','witty','sarcastic','dry humor']
  });
  const traitLevels=new Set(['prefer','okay','avoid','exclude']);
  function explicitTraits(p){const out={};for(const [k,v] of Object.entries(p.personalityPreferences||{}))if(Object.hasOwn(personalityTraits,k)&&traitLevels.has(v))out[k]=v;return out;}
  const personalityAliases=new Map();
  for(const [key,aliases] of Object.entries(personalityTraits))for(const alias of aliases)if(alias.length>=4){if(!personalityAliases.has(alias))personalityAliases.set(alias,[]);personalityAliases.get(alias).push(key);}
  const personalityPattern=new RegExp('(?:^| )('+[...personalityAliases.keys()].sort((a,b)=>b.length-a.length).join('|')+')(?= |$)','g');
  const personalityCache=new WeakMap();
  function personalityEvidence(row){
    if(personalityCache.has(row))return personalityCache.get(row);
    const result=new Map(),put=(key,weight)=>result.set(key,Math.max(result.get(key)||0,weight));
    const tags=new Set((Array.isArray(row.tags)?row.tags:[]).map(norm));
    for(const [key,aliases] of Object.entries(personalityTraits))if(aliases.some(a=>tags.has(a)))put(key,1);
    // Scan each bounded public field once, not once per trait. Public prose
    // is weaker than an explicit tag, and negations are not positive hints.
    for(const [value,weight,isDefinition] of [[row.personality,.9,true],[row.title,.7,false],[row.description,.55,false],[row.scenario,.5,false],[row.greeting,.35,false]]){
      for(const sentence of String(value||'').slice(0,3000).split(/[.!?;\n]+/u)){
        const words=norm(sentence);personalityPattern.lastIndex=0;let match;
        while((match=personalityPattern.exec(words))){
          const before=words.slice(Math.max(0,match.index-55),match.index).trim().split(' ').slice(-4);
          if(before.some(w=>['not','never','non','no','without','isnt','isn','doesnt','doesn','unlike'].includes(w)))continue;
          for(const key of personalityAliases.get(match[1])||[]){if(key==='patient'&&!isDefinition)continue;put(key,weight);}
        }
      }
    }
    personalityCache.set(row,result);return result;
  }
  const strongFacet=key=>key.startsWith('creator:')||key.startsWith('trait:')||key.startsWith('tag:')&&!broadTags.has(key.slice(4));
  const signalKeys=['review','favorite','collection','later','usage','feedback','manualBlock'];
  const signalAllowed=(p,id,key)=>!Array.isArray(p.signalExclusions?.[id])||!p.signalExclusions[id].includes(key);
  function parseSignalExclusions(value){
    const out={};for(const line of String(value||'').split(/\n/).slice(0,6000)){
      const [raw,...rest]=line.split('|'),id=raw.trim().toLowerCase();if(!validBot(id))continue;
      const keys=rest.join('|').split(/[ ,;]+/).map(k=>k.trim()).filter(k=>signalKeys.includes(k));if(keys.length)out[id]=[...new Set([...(out[id]||[]),...keys])];
    }return out;
  }
  const facets = row => {
    const out = new Map();
    for(const t of (Array.isArray(row.tags)?row.tags:[]).slice(0,40)){const key=norm(t);if(key&&!neutralTags.has(key))out.set('tag:'+key,broadTags.has(key)?.22:1);}
    for(const [trait,weight] of personalityEvidence(row))out.set('trait:'+trait,weight);
    if(norm(row.creator))out.set('creator:'+norm(row.creator),.65);
    // Separate fields, no cross-field phrases; bounded per-field evidence.
    for(const [value,w,cap] of [[row.name,.70,18],[row.title,1.05,30],[row.description,.45,32],[row.greeting,.42,36],[row.scenario,.65,36],[row.personality,.8,40]]){
      const words=norm(String(value||'').slice(0,2200)).split(' ').slice(0,140);
      const put=(word,weight)=>out.set('text:'+word,Math.max(out.get('text:'+word)||0,weight));
      for(const word of [...new Set(words)].filter(meaningfulWord).slice(0,cap))put(word,w);
      if(w>=.65)for(let i=0,n=0;i+1<words.length&&n<18;i++)if(meaningfulWord(words[i])&&meaningfulWord(words[i+1])){put(words[i]+' '+words[i+1],w*.8);n++;}
    }
    return out;
  };
  const weightPresets = Object.freeze({balanced:{review:4,favorite:2,usage:2,collection:1,later:.6},reviews:{review:6,favorite:1,usage:1,collection:.5,later:.3},usage:{review:3,favorite:1,usage:5,collection:.5,later:.3},favorites:{review:3,favorite:5,usage:1,collection:2,later:.6},collections:{review:3,favorite:1,usage:1,collection:5,later:.5},discovery:{review:2,favorite:1,usage:1,collection:.5,later:.2}});
  const defaultProfile = () => ({personaId:'',personaIds:[],personalityPreferences:{},preferredTags:[],excludedTags:[],avoidedTags:[],exploration:0,creatorCap:2,name:'Global',interests:'',dislikes:'',strictInterests:false,softAvoidTags:'',catalogTopics:false,archiveTopics:false,preset:'balanced',learn:true,legacy:false,excludeSeen:true,feedback:{},facetFeedback:{},excluded:{},createdAt:Date.now()});
  function profileWeights(p) {
    const base=weightPresets[p.preset]||weightPresets.balanced;
    return Object.fromEntries(Object.entries({...base,feedback:4,manualBlock:3}).map(([k,v])=>[k,Number.isFinite(p.weights?.[k])?Math.max(0,Math.min(10,p.weights[k])):v]));
  }
  function preferenceCorrections(p) {
    const corrections=new Map();
    for(const [key,value] of Object.entries(p.facetFeedback||{}).slice(0,100)){
      if(!meaningfulFacet(key)||! /^(tag|creator|text|trait):.+$/u.test(key)||key.length>128||!value||!['auto','agree','disagree'].includes(value.verdict)||![.5,1,2].includes(value.priority))continue;
      corrections.set(key,{verdict:value.verdict,priority:value.priority});
    }
    return corrections;
  }
  function deriveTaste(rows, p) {
    const weights=profileWeights(p), taste=new Map(), why=new Map(), evidence=new Map(), positiveEvidence=new Map(), examples=new Map(), pairs=new Map(), signalCounts={};let positiveRows=0;
    function add(key,value,reason){if(!value)return;taste.set(key,(taste.get(key)||0)+value);if(!why.has(key))why.set(key,new Set());for(const source of reason.split(', '))why.get(key).add(source);}
    if(p.learn!==false) for(const r of rows){
      if(!validBot(r.id)||p.excluded?.[r.id]||/\b(?:counter bot|test driver|automated test)\b/i.test(r.name||''))continue;
      let signal=0, reasons=[];
      const review=weights.review>0&&signalAllowed(p,r.id,'review')&&r.review?.learn!==false?r.review:null;
      if(review&&Number.isInteger(review.rating)&&review.rating>=1&&review.rating<=5){
        signal=(review.rating-3)/2*weights.review;reasons.push('personal review');
      }
      if(review?.feedback==='negative')signal=Math.min(signal,-weights.review);
      if(review?.feedback==='positive')signal=Math.max(signal,weights.review*.75);
      if(p.feedback?.[r.id]==='not-interested')continue;const feedback=signalAllowed(p,r.id,'feedback')?p.feedback?.[r.id]:null;
      if(feedback==='more'&&weights.feedback>0){signal=Math.max(signal,weights.feedback);reasons.push('more like this');}
      if(feedback==='less'&&weights.feedback>0){signal=Math.min(signal,-weights.feedback);reasons.push('less like this');}
      if(r.manualBlocked&&weights.manualBlock>0&&signalAllowed(p,r.id,'manualBlock')){signal=Math.min(signal,-weights.manualBlock);reasons.push('manual block');}
      else if(r.blocked)continue; // unknown + automatic blocks exclude, never teach
      const use=key=>signalAllowed(p,r.id,key)&&weights[key]>0;
      const inferred=Math.min(7,(r.favorite&&use('favorite')?weights.favorite:0)+(r.collection&&use('collection')?weights.collection:0)+(r.later&&use('later')?weights.later:0)+(r.userMessageCount>0&&use('usage')?Math.min(4,Math.log1p(r.userMessageCount)/Math.log(51))*weights.usage:0));
      if(signal>=0&&!(review&&review.rating<=3)&&!(feedback==='less'&&weights.feedback>0)&&!r.manualBlocked){
        signal+=inferred;
        if(r.favorite&&use('favorite'))reasons.push('favorites');if(r.collection&&use('collection'))reasons.push('collection');if(r.later&&use('later'))reasons.push('Later');if(r.userMessageCount>0&&use('usage'))reasons.push('confirmed use');
      }
      if(!signal)continue;
      const fs=facets(r), scale=Math.max(1,Math.sqrt(fs.size));
      if(signal>0&&fs.size){
        positiveRows++;for(const reason of new Set(reasons))signalCounts[reason]=(signalCounts[reason]||0)+1;
        const tags=[...fs.keys()].filter(k=>k.startsWith('tag:')&&!broadTags.has(k.slice(4))).sort().slice(0,16);
        for(let i=0;i<tags.length;i++)for(let j=i+1;j<tags.length;j++){const key=tags[i]+'|'+tags[j];pairs.set(key,(pairs.get(key)||0)+1);}
        for(const key of fs.keys()){positiveEvidence.set(key,(positiveEvidence.get(key)||0)+1);if(r.name){if(!examples.has(key))examples.set(key,[]);const list=examples.get(key);if(list.length<3&&!list.includes(r.name))list.push(r.name);}}
      }
      for(const [key,w] of fs){add(key,Math.max(-6,Math.min(6,signal))*w/scale,reasons.join(', ')||'explicit feedback');evidence.set(key,(evidence.get(key)||0)+1);}
    }
    // Saturating accumulated evidence by facet bounds repeated similar bots.
    for(const [k,v] of taste){const share=(positiveEvidence.get(k)||0)/Math.max(1,positiveRows);const penalty=k.startsWith('text:')&&positiveRows>=20&&share>.45?Math.max(.1,1-share):1;taste.set(k,Math.sign(v)*Math.log1p(Math.abs(v))*penalty);}
    const inferredTaste=new Map(taste);
    for(const [key,correction] of preferenceCorrections(p)){
      const original=taste.get(key)||0;
      const adjusted=correction.verdict==='disagree'?0:correction.verdict==='agree'?Math.max(1,original)*1.5*correction.priority:original*correction.priority;
      taste.set(key,adjusted);
      if(correction.verdict==='agree'){if(!why.has(key))why.set(key,new Set());why.get(key).add('confirmed by you');}
    }
    for(const t of terms(p.interests))add('explicit:'+t,4,'explicit interest');
    for(const t of terms(p.dislikes))add('explicit:'+t,-4,'explicit dislike');
    for(const t of tagTerms(p.preferredTags))add('tag:'+t,5,'explicit preferred tag');
    for(const [trait,level] of Object.entries(explicitTraits(p))){taste.set('trait:'+trait,level==='prefer'?5:level==='okay'?1:-5);why.set('trait:'+trait,new Set(['explicit personality preference']));}
    return {taste,why,inferredTaste,evidence,positiveEvidence,positiveRows,examples,pairs,signalCounts};
  }
  function discoverInterestProfiles(model,store,limit=5){
    const existing=new Set(Object.values(store.profiles).flatMap(p=>terms(p.interests))),global=store.profiles.global||{},used=new Set(Array.isArray(global.generatedInterests)?global.generatedInterests:[]);
    const corrections=preferenceCorrections(global),denom=Math.max(1,model.positiveRows),topics=[];
    const excludedTopics=new Set([...tagTerms(global.excludedTags),...terms(global.dislikes),...Object.entries(explicitTraits(global)).filter(([,level])=>level==="exclude").flatMap(([trait])=>personalityTraits[trait]||[])].map(norm));
    const excludedTopic=term=>[...excludedTopics].some(t=>t&&(term===t||(" "+term+" ").includes(" "+t+" ")));
    for(const [key,score] of model.taste){if(!/^(tag|text):/.test(key)||score<=0||corrections.get(key)?.verdict==='disagree')continue;
      const term=key.slice(key.indexOf(':')+1),n=model.positiveEvidence.get(key)||0;
      if(excludedTopic(norm(term))||broadTags.has(term)||genericWords.has(term)||existing.has(term)||used.has(term)||term.length<3||term.length>80||n<Math.max(4,Math.min(20,Math.ceil(denom*.015)))||n/denom>.85)continue;
      const weight=(key.startsWith('tag:')?1.3:1)*score*Math.log1p(n)*Math.max(.25,1-n/denom);
      topics.push({term,key,n,weight});
    }
    topics.sort((a,b)=>b.weight-a.weight||b.n-a.n||a.term.localeCompare(b.term));const selected=[];
    for(const row of topics){if(selected.some(r=>r.term===row.term||r.term.includes(row.term+' ')||row.term.includes(r.term+' ')))continue;selected.push(row);if(selected.length>=limit)break;}return selected;
  }
  const rpAliases=Object.freeze({fantasy:['fantasy','magic'],dragons:['dragon','dragons'],mystery:['mystery','detective'],adventure:['adventure','quest'],scienceFiction:['science fiction','sci fi','cyberpunk'],medieval:['medieval','knight','castle'],horror:['horror','haunted'],supernatural:['supernatural','vampire','werewolf','ghost'],sliceOfLife:['slice of life','coffee shop','roommate'],romance:['romance','romantic','love story'],space:['space station','starship','space travel'],crimeDrama:['mafia','crime syndicate','organized crime','crime family'],politicalIntrigue:['political intrigue','court intrigue','diplomacy','political alliance'],friendship:['friendship','platonic','found family'],slowBurn:['slow burn','slow romance','gradual romance']});
  function localRpDecisions(rp,p,now=Date.now()){
    const result={rpConfirmed:[],rpAvoided:[],rpWeight:0,rpPersonaScoped:false};
    if(rp?.enabled!==true||rp.forYou!==true||p.learn===false)return result;
    const ids=selectedPersonas(p);if(ids.length&&rp.personas!==true)return result;
    result.rpPersonaScoped=ids.length>0;result.rpWeight=Math.min(2,Math.max(0,Number(rp.weight)||0));
    const scopes=ids.length?ids:['all'],prefer=new Set(),avoid=new Set();
    for(const scope of scopes){
      const decisions=rp.themeDecisions?.[scope];
      if(scope==='all'&&!decisions){for(const t of Array.isArray(rp.confirmedThemes)?rp.confirmedThemes:[])if(Object.hasOwn(rpAliases,t))prefer.add(t);continue;}
      for(const t of Object.keys(rpAliases)){const v=decisions?.[t];if(!v||v.expiresAt!==undefined&&(!Number.isFinite(v.expiresAt)||v.expiresAt<=now))continue;if(v.kind==='avoid')avoid.add(t);else if(v.kind==='prefer')prefer.add(t);}
    }
    result.rpAvoided=[...avoid];result.rpConfirmed=[...prefer].filter(t=>!avoid.has(t));return result;
  }
  function personalProfileReady(model, profile) {
    return (model.positiveRows||0)>=3||[...model.taste].some(([k,v])=>k.startsWith("explicit:")&&v>0)||tagTerms(profile.preferredTags).length>0||Object.values(explicitTraits(profile)).some(v=>v==='prefer'||v==='okay');
  }
  function rankPersonalCandidates(candidates, model, profile, excluded, limit=24, rejection=null, quality=false) {
    const seen=new Set(), ranked=[], explicit=[...model.taste].filter(([key])=>key.startsWith("explicit:"));
    const reject=key=>{if(rejection)rejection[key]=(rejection[key]||0)+1;};
    const facetCache=new Map(),frequency=new Map();if(quality){for(const row of candidates){if(!validBot(row.id)||facetCache.has(row.id))continue;const fs=facets(row);facetCache.set(row.id,fs);for(const key of fs.keys())frequency.set(key,(frequency.get(key)||0)+1);}}
    const distinct=k=>quality?Math.min(2,Math.max(.30,Math.log((facetCache.size+2)/((frequency.get(k)||0)+1)))):1;
    const traits=explicitTraits(profile),strictTerms=terms(profile.interests),preferredTags=new Set(tagTerms(profile.preferredTags)),excludedTags=new Set(tagTerms(profile.excludedTags)),softTags=new Set([...terms(profile.softAvoidTags),...tagTerms(profile.avoidedTags)]),corrections=preferenceCorrections(profile);
    const ready=personalProfileReady(model,profile),traitEntries=Object.entries(traits),explicitTraitAliases=new Set(traitEntries.flatMap(([t])=>personalityTraits[t]||[])),dislikeTerms=terms(profile.dislikes);
    for(const row of candidates){
      const id=String(row.id||'').toLowerCase();
      if(!validBot(id)){reject('invalidId');continue;}if(seen.has(id)){reject('duplicate');continue;}if(excluded.has(id)){reject('excluded');continue;}if(['never','seen','not-interested'].includes(profile.feedback?.[id])){reject('feedback');continue;}
      seen.add(id);const fs=facetCache.get(row.id)||facets(row);let score=0,meaningful=0,explicitMatch=false;const reasons=[];
      for(const [k,w] of fs){
        if(k.startsWith('trait:')&&Object.hasOwn(traits,k.slice(6)))continue;
        if((k.startsWith('tag:')||k.startsWith('text:'))&&explicitTraitAliases.has(k.slice(k.indexOf(':')+1)))continue;
        const v=model.taste.get(k)||0,n=model.positiveEvidence?.get(k)||0;
        const repeatText=k.startsWith('text:')&&n>=2;
        const contribution=v*w*distinct(k)*(quality&&k.startsWith('text:')&&!repeatText&&corrections.get(k)?.verdict!=='agree'?.35:1);
        score+=contribution;
        if(v>0){if((strongFacet(k)&&(!quality||distinct(k)>.45))||repeatText||corrections.get(k)?.verdict==='agree')meaningful++;
          reasons.push({value:contribution,text:k.slice(k.indexOf(':')+1),sources:[...(model.why.get(k)||[])],evidence:n});}
      }
      if(quality){
        const tags=[...fs.keys()].filter(k=>k.startsWith('tag:')&&!broadTags.has(k.slice(4))&&model.taste.get(k)>0).sort();
        let bonus=0;
        for(let i=0;i<tags.length;i++)for(let j=i+1;j<tags.length;j++){const n=model.pairs?.get(tags[i]+'|'+tags[j])||0;if(n>=2)bonus=Math.max(bonus,Math.min(2,Math.log1p(n)*.5));}
        score+=bonus;
      }
      const rowTraits=personalityEvidence(row),matchedTraits=[];
      let excludedTrait=false;
      for(const [trait,level] of traitEntries){
        if(trait==='dominant'&&traits['gentle dom']&&rowTraits.has('gentle dom'))continue;
        const strength=rowTraits.get(trait)||0;if(!strength)continue;
        if(level==='exclude'){excludedTrait=true;break;}
        if(level==='prefer'||level==='okay'){const delta=(level==='prefer'?10:2.5)*strength;score+=delta;explicitMatch=true;matchedTraits.push(trait);reasons.push({value:delta,text:trait,sources:[level==='prefer'?'preferred personality':'acceptable personality',strength===1?'native tag':'public text hint']});}
        if(level==='avoid'){score-=Math.max(8,Math.abs(score)*.8)*strength;}
      }
      if(excludedTrait){reject('profileExcludedTrait');continue;}
      const rowTags=new Set((row.tags||[]).map(norm));if([...excludedTags].some(t=>rowTags.has(t))){reject('profileExcludedTag');continue;}
      const preferredMatch=[...preferredTags].some(t=>rowTags.has(t));if(preferredMatch){explicitMatch=true;score+=5;reasons.push({value:5,text:[...preferredTags].filter(t=>rowTags.has(t)).join(', '),sources:['explicit preferred tag']});}
      const whole=' '+norm([row.name,row.title,row.description,row.greeting,row.scenario,row.personality,row.creator,...(Array.isArray(row.tags)?row.tags:[])].join(' '))+' ';
      if(profile.strictInterests===true&&(strictTerms.length||preferredTags.size||Object.values(traits).includes('prefer'))&&!preferredMatch&&!matchedTraits.some(t=>traits[t]==='prefer')&&!strictTerms.some(t=>whole.includes(' '+t+' '))){reject('strictInterest');continue;}
      for(const [key,v] of explicit){
        const term=key.slice(9);
        if(whole.includes(' '+term+' ')){score+=v;if(v>0){explicitMatch=true;reasons.push({value:v,text:term,sources:['explicit interest']});}}
        else if(v>0&&row.archiveAssisted===true){
          const match=(Array.isArray(row.archiveThemes)?row.archiveThemes:[]).find(t=>norm(t.id)===term&&['explicit-tag','text-candidate'].includes(t.confidence));
          if(match){const hint=v*(match.confidence==='explicit-tag'?.55:.25);score+=hint;explicitMatch=true;reasons.push({value:hint,text:term,sources:['historical Archive theme hint']});}
        }
      }
      // Reviewed local RP decisions are bounded. A negative decision wins
      // over a conflicting positive decision across selected Personas.
      if(model.rpWeight>0){
        const aliases=rpAliases,negative=(model.rpAvoided||[]).find(name=>Object.hasOwn(aliases,name)&&aliases[name].some(t=>whole.includes(' '+t+' ')));
        // Explicit preferred interests/tags win; avoid is only a soft nudge.
        if(negative&&!explicitMatch){score-=model.rpWeight;reasons.push({value:-model.rpWeight,text:negative,sources:['RP theme set to soft avoid by you']});}
        if(!negative&&score>=0&&!(row.tags||[]).some(t=>softTags.has(norm(t)))&&!dislikeTerms.some(t=>whole.includes(' '+t+' '))){
          for(const name of model.rpConfirmed||[]){
            if(!Object.hasOwn(aliases,name))continue;const allowed=aliases[name].filter(t=>corrections.get('tag:'+t)?.verdict!=='disagree'&&corrections.get('text:'+t)?.verdict!=='disagree'&&!excludedTags.has(t)&&!softTags.has(t));
            if(allowed.some(t=>whole.includes(' '+t+' '))){score+=model.rpWeight;meaningful++;reasons.push({value:model.rpWeight,text:name==='scienceFiction'?'science fiction':name,sources:[model.rpPersonaScoped?'RP theme confirmed for selected Persona':'RP theme confirmed by you']});break;}
          }
        }
      }
      score-=Math.max(3,score*.55)*(row.tags||[]).filter(tag=>softTags.has(norm(tag))).length;
      const explore=profile.strictInterests!==true&&Number(profile.exploration)>0;
      if(quality&&ready&&!explicitMatch&&(meaningful===0||score<=0)){
        if(!explore||score<0){reject('weakRelevance');continue;}
        ranked.push({...row,id,score:0,reasons:[],exploration:true});continue;
      }
      ranked.push({...row,id,score:score/Math.max(1,Math.sqrt(fs.size)),reasons:reasons.sort((a,b)=>b.value-a.value).slice(0,3)});
    }
    ranked.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
    const cap=Number.isInteger(profile.creatorCap)?Math.min(12,Math.max(1,profile.creatorCap)):2;
    const creators=new Map(), out=[], deferred=[];
    for(const row of ranked){const key=norm(row.creator)||row.id,count=creators.get(key)||0;if(count>=cap){deferred.push(row);continue;}creators.set(key,count+1);out.push(row);if(out.length===limit)break;}
    if(rejection)rejection.eligible=ranked.length;
    const result=out.concat(deferred).slice(0,limit),explore=Math.min(0.5,Math.max(0,Number(profile.exploration)||0));
    const selectedIds=new Set(result.map(x=>x.id)),slots=Math.min(Math.floor(limit*(profile.strictInterests===true?0:explore)),result.length),remaining=ranked.filter(r=>!selectedIds.has(r.id)&&r.score>=0&&!r.reasons.length);
    // Explicitly allocate only neutral, unfamiliar candidates; never override hard exclusions.
    for(let i=0;i<slots&&remaining.length;i++){const position=result.length-1-i;const used=new Set(result.filter((_,j)=>j!==position).map(r=>norm(r.creator)||r.id));const ix=remaining.findIndex(r=>!used.has(norm(r.creator)||r.id));if(ix<0)break;const row=remaining.splice(ix,1)[0];result[position]={...row,exploration:true};}
    if(quality){let used=0;const allowed=Math.floor(limit*(profile.strictInterests===true?0:explore));return result.filter(r=>!r.exploration||used++<allowed);}
    return result;
  }
  DS.personalForYouEngine = Object.freeze({deriveTaste,rankPersonalCandidates,defaultProfile,profileWeights,parseSignalExclusions,discoverInterestProfiles,personalityEvidence,localRpDecisions,personalProfileReady});
  const personalEnabled = () => DS.state?.settings?.enabled === true && ['both','home','recommendations'].includes(DS.state?.settings?.personalForYouPlacement) && !DS.isQolPausedForTab?.() && DS.canStartForegroundWork?.()!==false;
  let activePersonal = null, personalSession = null,personalOrdinal=0;
  let publicSample = [], publicSampleAt = 0, publicSampleFlight = null;
  function closePersonal(){if(activePersonal?.open)activePersonal.close();activePersonal?.remove();activePersonal=null;}
  function removePersonalListing(){
    const old=personalSession;personalSession=null;old?.dispose?.();closePersonal();old?.section.remove();
    document.getElementById('ds-personal-for-you-listing')?.remove();
    document.getElementById('ds-personal-for-you-toolbar')?.remove();
  }
  const nativeListingRefinements=()=>typeof URLSearchParams==='function'&&location.search?[...new URLSearchParams(location.search)].filter(([k])=>/\[refinementList\]\[(?:tags|definition_size_category)\]/i.test(k)):[];
  const nativeListingSource=()=>{const filters=nativeListingRefinements();return filters.length?location.origin+location.pathname+'?'+new URLSearchParams(filters).toString():undefined;};
  async function autoPublicSample(force=false){
    if(nativeListingRefinements().length)return publicCandidates([],1,force);
    if(!force&&publicSampleAt&&Date.now()-publicSampleAt<600000)return publicSample;
    if(!publicSampleFlight){
      publicSampleFlight=publicCandidates([],1,force).then(rows=>{
        if(rows.length){publicSample=mergePersonalCandidates(publicSample.filter(r=>Date.now()-r.nativeVerifiedAt<600000),rows);publicSampleAt=Date.now();}
        return publicSample;
      }).finally(()=>{publicSampleFlight=null;});
    }
    return publicSampleFlight;
  }
  let scannerReceiptScope=null;
  async function personalAccount(preferCached=false) {
    if(typeof DS.readPrivateReviewAccount!=='function')throw Error('Verified account reader unavailable.');
    const id=(await DS.readPersonaHistoryAccount?.({cachedOnly:true}))||await DS.readPrivateReviewAccount();if(typeof id!=='string'||!id||id.length>160||/[\s\x00-\x1f]/.test(id))throw Error('Could not verify account.');
    const canonical=validBot(id)?id.toLowerCase():id;
    const hash=async(prefix,id)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+id))),b=>b.toString(16).padStart(2,'0')).join('');
    const key=await hash('dsq-your-stats-native-account-v1:',canonical);
    // Allow a receiving device to enroll using a live verified For You account,
    // without starting a native inventory scan or opening Your Stats.
    if(!preferCached&&scannerReceiptScope!==key)try{const d=await DS.storageGet(['dsqScannerVerifiedSessionV1'],{strict:true});if(d.dsqScannerVerifiedSessionV1?.key!==key){if(await DS.storageSet({dsqScannerVerifiedSessionV1:{key,tab:null,label:'Verified SpicyChat account',checkedAt:Date.now()}},{immediate:true})!==true)throw Error('Receipt not saved');}scannerReceiptScope=key;}catch{}
    return {key,favoritesKey:await hash('dsq-favorites-native-v1:',id)};
  }
  function recommendationFavoriteRequest(id,accountKey,favorite,ids){
    return new Promise(resolve=>{
      const requestId='dsfav-'+crypto.randomUUID()+'-json';
      const finish=value=>{clearTimeout(timer);window.removeEventListener('ds-qol-favorites-account-response-v1',listener);resolve(value);};
      const listener=e=>{try{const d=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;if(d?.requestId===requestId)finish(d);}catch{}};
      const timer=setTimeout(()=>finish({ok:false,status:'Native Favorite request timed out; check Favorites before retrying'}),24000);
      window.addEventListener('ds-qol-favorites-account-response-v1',listener);
      try{window.DSCardTokenBridgeLoader?.ensure?.();window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1',{detail:JSON.stringify({requestId,action:'recommendation-favorite',plan:{id,accountKey,favorite,ids}})}));}catch{finish({ok:false,status:'Native Favorites bridge unavailable'});}
    });
  }
  function preferenceStore(raw){
    if(raw===undefined)return {version:1,selected:'global',profiles:{global:defaultProfile()}};
    if(!raw||raw.version!==1||!raw.profiles||typeof raw.profiles!=='object'||Array.isArray(raw.profiles)||!Object.hasOwn(raw.profiles,raw.selected)||Object.keys(raw.profiles).length>30)throw Error('Invalid preference store; saved data retained.');
    return raw;
  }
  function reviewRows(raw){if(raw===undefined)return [];if(raw?.version!==1||!raw.records||typeof raw.records!=='object'||Array.isArray(raw.records))throw Error('Invalid review store; data retained.');return Object.values(raw.records).filter(r=>r?.kind==='chatbot'&&validBot(r.id));}
  function mergePersonaUse(a,b){const out={};for(const source of [a,b])for(const [id,n] of Object.entries(source||{}))if(validBot(id)&&Number.isSafeInteger(n)&&n>0&&(Object.hasOwn(out,id.toLowerCase())||Object.keys(out).length<100)){const key=id.toLowerCase();out[key]=Math.max(out[key]||0,n);}return out;}
  function personaUsageCount(row,profile){const ids=selectedPersonas(profile),use=mergePersonaUse(row.personaUse);return ids.length?Math.max(0,...ids.map(id=>use[id]||0)):row.userMessageCount;}
  function historicalRows(reviews,coverage,verifiedFavorites,p,usage,sharedCollections,sharedMetadata) {
    const rows=new Map();
    const add=(id,meta={},signal={})=>{if(!validBot(id))return;id=id.toLowerCase();if(!rows.has(id)&&rows.size>=6000&&!signal.review)return;const prior=rows.get(id)||{id};const next={...prior,...Object.fromEntries(Object.entries(meta||{}).filter(([,v])=>v!==undefined&&v!==null&&v!=='')),...signal,id};if(!meta.tags?.length&&prior.tags?.length)next.tags=prior.tags;rows.set(id,next);};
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
      for(const [id,row] of Object.entries(state.openedChatMeta||{}))if(!selectedPersonas(p).length&&(row.hasConfirmedUserMessage===true||Number(row.userMessageCount)>0))add(id,row,{userMessageCount:Math.max(1,Number(row.userMessageCount)||1)});
    }
    for(const [id,meta] of Object.entries(p.feedbackMeta||{}))if(['more','less'].includes(p.feedback?.[id]))add(id,meta);
    // Current hard exclusions always take priority. Explicit manual provenance
    // is only learned when opting in to browser-wide historical data.
    for(const id of state.blockedBots?.ids||[])if(rows.has(id)||p.legacy===true&&state.blockedBots?.meta?.[id]?.manualBlocked===true){const m=state.blockedBots?.meta?.[id]||{};add(id,m,{blocked:true,manualBlocked:p.legacy===true&&m.manualBlocked===true&&m.learnFromBlock!==false});}
    for(const [id,row] of rows){const m=sharedMetadata?.rows?.[id];if(m&&m.nativeVerifiedAt){if(!row.name)row.name=m.name;if(!row.title)row.title=m.title;if(!row.description)row.description=m.description;if(!row.greeting&&typeof m.greeting==='string')row.greeting=m.greeting;if(!row.scenario&&typeof m.scenario==='string')row.scenario=m.scenario;if(!row.personality&&typeof m.personality==='string')row.personality=m.personality;if(!row.creator)row.creator=m.creator;if(!row.tags?.length)row.tags=m.tags;}}
    return [...rows.values()];
  }
  function privateSyncMessage(scope,action,extra={},automatic=true){
    return new Promise((resolve,reject)=>{
      let done=false;
      const finish=(r,error)=>{if(done)return;done=true;clearTimeout(timer);if(error||!r?.ok)reject(Error(r?.message||error?.message||error||'Private sync unavailable'));else resolve(r);};
      const timer=setTimeout(()=>finish(null,'Private sync timed out; no automatic replay.'),120000);
      const message={type:automatic?'DS_QOL_SYNC_PRIVATE_FOR_YOU_AUTO':'DS_QOL_SYNC_PRIVATE_FOR_YOU',scope,action,...extra};
      try{
        let pending;
        try{pending=chrome.runtime.sendMessage(message,r=>finish(r,chrome.runtime.lastError?.message));}catch{pending=chrome.runtime.sendMessage(message);}
        if(pending?.then)pending.then(r=>finish(r),e=>finish(null,e));
      }catch(e){finish(null,e);}
    });
  }
  const autoPrivateTransport=(scope,action,extra={})=>privateSyncMessage(scope,action,extra,true);
  // Same reconciliation path on Home and any verified active SpicyChat tab.
  async function reconcilePrivateForYou(scope,current,force=false){
    if(!navigator.locks?.request||!current())return null;
    const key='dsqRecommendationPrefsV1:'+scope,reviewKey='dsqPrivateReviewsV1:'+scope,consentKey='dsqPrivateForYouSyncConsentV1:'+scope;
    return navigator.locks.request('dsq-recommendation:'+scope,{ifAvailable:true},lock=>lock&&navigator.locks.request('dsq-private-reviews:'+scope,{ifAvailable:true},async reviewLock=>{
      if(!reviewLock||!current())return null;
      const local=await DS.storageGet([key,reviewKey,consentKey],{strict:true});
      if(local[consentKey]!==true||!current()||(await personalAccount(true)).key!==scope||!current())return null;
      reviewRows(local[reviewKey]);
      const records=Object.fromEntries(Object.entries(local[reviewKey]?.records||{}).filter(([id,r])=>r.kind==='chatbot'&&validBot(r.id)&&id==='chatbot:'+r.id));
      const profiles=local[key]===undefined?{version:1,selected:'global',profiles:{global:{...defaultProfile(),createdAt:0}}}:preferenceStore(local[key]);
      const snapshot=local[key]===undefined&&!Object.keys(records).length?null:{version:1,account:scope,profiles,reviews:{version:1,records}};
      const r=await autoPrivateTransport(scope,'reconcile',{snapshot,force});
      if(!r.download)return r;
      if(!current()||(await personalAccount(true)).key!==scope||!current())return null;
      preferenceStore(r.download.profiles);reviewRows(r.download.reviews);
      if(r.download.account!==scope||Object.entries(r.download.reviews.records).some(([id,row])=>row.kind!=='chatbot'||!validBot(row.id)||id!=='chatbot:'+row.id))throw Error('Invalid received account snapshot.');
      const check=await DS.storageGet([key,reviewKey,consentKey],{strict:true});
      if(!current()||check[consentKey]!==true||JSON.stringify(check[key]??null)!==JSON.stringify(local[key]??null)||JSON.stringify(check[reviewKey]??null)!==JSON.stringify(local[reviewKey]??null))throw Error('Local data changed; received snapshot not applied.');
      const other=Object.fromEntries(Object.entries(check[reviewKey]?.records||{}).filter(([,row])=>row.kind!=='chatbot')),merged={version:1,records:{...other,...r.download.reviews.records}};
      if(Object.keys(merged.records).length>5000)throw Error('Review limit exceeded; local data retained.');
      if(await DS.storageSet({[key]:r.download.profiles,[reviewKey]:merged},{immediate:true})!==true)throw Error('Local snapshot save could not be confirmed.');
      const verified=await DS.storageGet([key,reviewKey,consentKey],{strict:true});
      const stable=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
      if(!current()||verified[consentKey]!==true||(await personalAccount(true)).key!==scope||!current()||stable(verified[key])!==stable(r.download.profiles)||stable(verified[reviewKey])!==stable(merged))throw Error('Private snapshot readback did not match; receipt not acknowledged.');
      await autoPrivateTransport(scope,'ack',{digest:r.digest});return {...r,applied:{profiles:r.download.profiles,reviews:merged}};
    }));
  }
  let privateSyncNext=0,privateSyncRunning=false;
  DS.maybeSyncPrivateForYou=async()=>{
    if(privateSyncRunning||Date.now()<privateSyncNext||personalSession?.initialized||document.hidden||!document.hasFocus?.()||DS.state?.settings?.enabled!==true||DS.canStartForegroundWork?.()===false||DS.isQolWorkerTab?.()||DS.state?.chatExportLock?.active||DS.nativeGenerationActivityObserved?.())return;
    privateSyncNext=Date.now()+60000;privateSyncRunning=true;
    const owner=DS.foregroundWorkToken?.(),route=location.pathname;
    const current=()=>!document.hidden&&document.hasFocus?.()&&DS.state?.settings?.enabled===true&&location.pathname===route&&DS.foregroundWorkCurrent?.(owner)!==false&&!DS.state?.chatExportLock?.active&&!DS.nativeGenerationActivityObserved?.();
    try{
      const receipt=(await DS.storageGet(['dsqScannerVerifiedSessionV1'],{strict:true})).dsqScannerVerifiedSessionV1;
      if(!current()||!/^[a-f0-9]{64}$/.test(receipt?.key||''))return;
      const scope=receipt.key,consent='dsqPrivateForYouSyncConsentV1:'+scope,config='dsqPrivateForYouAutoV1:'+scope;
      const local=await DS.storageGet([consent,config],{strict:true});
      if(local[consent]!==true||!local[config]||Date.now()-(local[config].lastCheckAt||0)<(local[config].interval||30)*60000||!current())return;
      const a=await personalAccount(true);if(a.key!==scope||!current())return;
      const status=await autoPrivateTransport(scope,'status');if(status.enabled&&current())await reconcilePrivateForYou(scope,current);
    }catch{}finally{privateSyncRunning=false;}
  };
  let visibleIdsCache=null;
  function visibleNativeIds(){
    const rev=DS.state?.domRevision,route=location.href,now=Date.now();
    if(visibleIdsCache&&visibleIdsCache.rev===rev&&visibleIdsCache.route===route&&now-visibleIdsCache.at<2000)return visibleIdsCache.ids;
    const ids=new Set();
    for(const {card,anchor} of DS.collectCards?.()||[]){
      if(card?.closest('#ds-personal-for-you-listing')||!anchor?.isConnected)continue;
      const id=DS.botIdFromHref?.(anchor.href)||DS.chatIdFromHref?.(anchor.href);
      if(validBot(id))ids.add(id.toLowerCase());
    }
    visibleIdsCache={rev,route,at:now,ids};return ids;
  }
  function publicCandidates(topics=[],batch=1,force=false){return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Native public lookup timed out')),22000);
    try{chrome.runtime.sendMessage({type:'DS_FOR_YOU_NATIVE_REFRESH',...(topics.length?{topics,batch}: {force,sourceUrl:nativeListingSource()})},r=>{clearTimeout(timer);if(chrome.runtime.lastError||!r?.ok)reject(Error(r?.error||chrome.runtime.lastError?.message||'Public lookup unavailable'));else resolve((r.candidates||[]).map(row=>({...row,source:'public native index'})));});}catch(e){clearTimeout(timer);reject(e);}
  });}
  function enrichPublicCandidates(ids){return new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(null),12000);
    try{chrome.runtime.sendMessage({type:'DS_FOR_YOU_NATIVE_REFRESH',enrichIds:ids},r=>{clearTimeout(timer);resolve(chrome.runtime.lastError||!r?.ok?null:r.candidates||[]);});}catch{clearTimeout(timer);resolve(null);}
  });}
  // Public topic lookups require profile consent for automatic learned topics;
  // manual lookup sends only the topic deliberately entered by the user.
  // Host alarm uses an already open verified desktop tab. No helper tab or scanner.
  chrome.runtime?.onMessage?.addListener((m,s,reply)=>{
    if(m?.type!=='DSQ_PRIVATE_FY_SCHEDULED'||s.id!==chrome.runtime.id||s.tab||s.url&&!s.url.startsWith(chrome.runtime.getURL('')))return false;
    if(privateSyncRunning||personalSession?.initialized&&!document.hidden||DS.isNativeAndroidStorage?.()||DS.isQolPausedForTab?.()||DS.state?.settings?.enabled!==true||DS.canStartForegroundWork?.()===false||DS.isQolWorkerTab?.()||DS.state?.chatExportLock?.active||DS.nativeGenerationActivityObserved?.()){reply({accepted:false});return false;}
    const scope=m.scope,route=location.pathname,owner=DS.foregroundWorkToken?.();
    const current=()=>DS.state?.settings?.enabled===true&&!DS.isQolPausedForTab?.()&&route===location.pathname&&DS.foregroundWorkCurrent?.(owner)!==false&&!DS.state?.chatExportLock?.active&&!DS.nativeGenerationActivityObserved?.();
    (async()=>{privateSyncRunning=true;
      try{if(!/^[a-f0-9]{64}$/.test(scope||'')||!current()){reply({accepted:false});return;}
        const local=await DS.storageGet(['dsqPrivateForYouSyncConsentV1:'+scope,'dsqPrivateForYouAutoV1:'+scope],{strict:true}),c=local['dsqPrivateForYouAutoV1:'+scope];
        if(local['dsqPrivateForYouSyncConsentV1:'+scope]!==true||!c||Date.now()-(c.lastCheckAt||0)<(c.interval||30)*60000||!current()){reply({accepted:false});return;}
        if((await personalAccount(true)).key!==scope||!current()){reply({accepted:false});return;}
        reply({accepted:true});await reconcilePrivateForYou(scope,current);
      }catch{try{reply({accepted:false});}catch{}}finally{privateSyncRunning=false;}
    })();return true;
  });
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
      const id=row.id.toLowerCase();const previous=rows.get(id);rows.delete(id);rows.set(id,{...previous,...row,id,...(previous?.archiveAssisted&&previous.nativeVerifiedAt>=row.nativeVerifiedAt?{archiveAssisted:true,archiveThemes:previous.archiveThemes,archiveMetrics:previous.archiveMetrics,archiveTimestamps:previous.archiveTimestamps}: {})});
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
    const route=location.href;session.owner=DS.foregroundWorkToken?.();
    const current=()=>personalSession===session&&section.isConnected&&location.href===route&&personalEnabled()&&!document.hidden&&DS.foregroundWorkCurrent?.(session.owner)!==false;
    const header=el('div');header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
    const title=el('h2','QoL For You');title.className='text-gray-12 dark:text-white text-lg font-semibold';title.style.margin='0';
    const headerActions=el('div');headerActions.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:4px';
    const refresh=button('Refresh',()=>{if(current())void session.refresh?.();});
    const applyNew=button('Apply new recommendations',()=>{if(current())void session.applyPending?.();});applyNew.hidden=true;
    const preferences=button('Preferences',()=>void DS.openPersonalForYou());preferences.disabled=true;
    headerActions.append(refresh,applyNew,preferences);header.append(title,headerActions);section.append(header,status);
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    dialog.append(el('h2','QoL For You preferences'),button('Close',close),dialogStatus);
    session.openPreferences=()=>{if(!current()||preferences.disabled||activePersonal)return;activePersonal=dialog;document.body.append(dialog);try{dialog.showModal();session.refreshPreferences?.();}catch{close();}};
    session.refresh=()=>{if(current()){removePersonalListing();ensurePersonalToolbar();}};
    try{
      const a=await personalAccount();if(!current())return;session.accountReady=true;
      const key='dsqRecommendationPrefsV1:'+a.key,reviewKey='dsqPrivateReviewsV1:'+a.key,idleKey='dsqIdleFavoritesV1:'+a.key,usageKey='dsqForYouUsageV1:'+a.key,collectionsKey='dsqScannerCollectionsV2:'+a.key,metadataKey='dsqScannerMetadataV2:'+a.key,importedKey='dsqScannerImportedV1:'+a.key,rpKey='dsqRpConfigV1:'+a.key;
      let data=await DS.storageGet([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey,rpKey],{strict:true});if(!current())return;
      let store=preferenceStore(data[key]);
      let original=JSON.stringify(data[key]??null),nativeRows=publicSample.slice(),busy=false;
      const suppressedPublicIds=new Set();let archiveRows=[],category="all";
      const profile=()=>store.profiles[store.selected];
      const controls=el('div'),results=el('div'),learnedPanel=el('details'),management=el('details'),evidencePanel=el('details');learnedPanel.open=true;management.append(el('summary','Private chatbot reviews'));
      const layout=el('div');layout.style.cssText='display:grid;gap:8px';layout.append(controls,learnedPanel,management);dialog.append(layout);evidencePanel.style.cssText='margin:8px 0;padding:8px;border:1px solid #64748b66;border-radius:8px';section.append(evidencePanel,results);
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
      const privateTransport=(action,extra={})=>privateSyncMessage(a.key,action,extra,false);
      const autoTransport=(action,extra={})=>autoPrivateTransport(a.key,action,extra);
      let autoState=null,autoTimer=null,autoRunning=false,autoLine=null;
      const paintAuto=()=>{if(autoLine)autoLine.textContent=(autoState?.enabled?'Automatic private sync enabled · '+autoState.interval+' min':'Automatic private sync is off')+(autoState?.lastSuccessAt?' · Last success '+new Date(autoState.lastSuccessAt).toLocaleString():'')+(autoState?.message?' · '+autoState.message:'');};
      const refreshAuto=async()=>{try{autoState=await autoTransport('status');paintAuto();}catch{autoState=null;paintAuto();}};
      async function autoReconcile(force=false){
        if(!current()||!autoState?.enabled||autoRunning||(!force&&(busy||activePersonal===dialog)))return;
        if(!force&&autoState.lastCheckAt&&Date.now()-autoState.lastCheckAt<autoState.interval*60000)return;
        autoRunning=true;
        try{
          const r=await reconcilePrivateForYou(a.key,current,force);
          if(r?.applied&&current()){data[key]=r.applied.profiles;data[reviewKey]=r.applied.reviews;store=data[key];original=JSON.stringify(store);pendingUpdate=true;applyNew.hidden=false;if(!session.lastRows?.length)session.flushPending?.();}
          if(current()&&r?.message)status.textContent=r.message;
        }catch(e){if(current())status.textContent=String(e.message||e).slice(0,200);}
        finally{autoRunning=false;await refreshAuto();}
      }
      const b64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
      const un64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
      const derive=async(pass,salt)=>crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      const aad=new TextEncoder().encode('qol-private-for-you-v1:'+a.key);
      const privateChunkAAD=(id,i,n)=>new TextEncoder().encode('qol-private-for-you-chunks-v2:'+a.key+':'+id+':'+i+':'+n);
      async function privateSync(direction,pass,format="keep"){
        if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed.');
        if((await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Enable private sync on this device first.');
        if(pass.length<12)throw Error('Use a shared passphrase of at least 12 characters.');
        if(!navigator.locks?.request)throw Error('Safe storage locking unavailable.');
        const remote=await privateTransport('read');
        let decoded=null;
        if(remote.value){const v=remote.value;if(v.version===3||v.version===4){decoded=(await privateTransport("read-decoded",{passphrase:pass,expected:v})).decoded;}else if(v.version===2){const k=await derive(pass,un64(v.salt)),parts=[];if(remote.chunks?.length!==v.count)throw Error('Incomplete encrypted snapshot.');for(let i=0;i<v.count;i++){const ch=remote.chunks[i];parts.push(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(ch.iv),additionalData:privateChunkAAD(v.id,i,v.count)},k,un64(ch.cipher))));}const packed=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let offset=0;for(const part of parts){packed.set(part,offset);offset+=part.length;}decoded=JSON.parse(new TextDecoder().decode(await transformBytes(packed,'decompress',8*1024*1024)));}else decoded=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v.iv),additionalData:aad},await derive(pass,un64(v.salt)),un64(v.cipher))));if(JSON.stringify(decoded).length>2000000)throw Error('Private snapshot exceeds the local safety limit.');if(decoded.version!==1||decoded.account!==a.key)throw Error('Private snapshot account mismatch.');preferenceStore(decoded.profiles);reviewRows(decoded.reviews);if(Object.entries(decoded.reviews.records).some(([id,r])=>r.kind!=='chatbot'||!validBot(r.id)||id!=='chatbot:'+r.id))throw Error('Invalid chatbot review snapshot.');}
        await navigator.locks.request('dsq-recommendation:'+a.key,()=>navigator.locks.request('dsq-private-reviews:'+a.key,async()=>{
          if(!current()||(await personalAccount()).key!==a.key||!current()||(await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Account or consent changed.');
          const local=await DS.storageGet([key,reviewKey],{strict:true});
          const profiles=preferenceStore(local[key]);reviewRows(local[reviewKey]);
          const records=Object.fromEntries(Object.entries(local[reviewKey]?.records||{}).filter(([id,r])=>r.kind==='chatbot'&&validBot(r.id)&&id==='chatbot:'+r.id));
          if(direction==='upload'){
            if(decoded&&!confirm('Replace the encrypted cloud profiles and chatbot reviews with this device’s saved data? Other devices can download this snapshot.'))return;
            const snapshot={version:1,account:a.key,profiles,reviews:{version:1,records}};
            if(remote.value?.version===4&&format!=="keep"&&format!=="causal")throw Error("Use Convert existing For You cloud format to explicitly remove causal history first.");
            if(format==="causal"||remote.value?.version===4||format==="incremental"||format==="keep"&&remote.value?.version===3){
              if(format==="causal"&&remote.value?.version!==4&&!confirm("Enable causal encrypted records? Update all linked devices first. Existing historical deletions cannot be reconstructed."))return;
              if(format!=="causal"&&remote.value?.version!==4&&remote.value?.version!==3&&!confirm("Migrate to encrypted record shards? Update all linked desktop and Android devices first. Older clients cannot read or write this snapshot. You can explicitly restore the legacy format later."))return;
              if(!current()||(await personalAccount()).key!==a.key)throw Error("Account changed.");
              await privateTransport("write-shards",{expected:remote.value,snapshot,passphrase:pass,format});status.textContent="Encrypted private record snapshot uploaded.";return;
            }
            if(remote.value?.version===3&&!confirm("Restore the legacy whole-snapshot format for older devices? Future changes will require full encrypted uploads."))return;
            const raw=JSON.stringify(snapshot);if(raw.length>2000000)throw Error('Private snapshot exceeds the local safety limit.');
            const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
            const cipher=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await derive(pass,salt),new TextEncoder().encode(raw))));
            let payload={value:{version:1,salt:b64(salt),iv:b64(iv),cipher}};if(cipher.length>48000){const packed=await transformBytes(new TextEncoder().encode(raw),'compress',19*34000),id=crypto.randomUUID(),count=Math.ceil(packed.length/34000),k=await derive(pass,salt),chunks=[];for(let i=0;i<count;i++){const v=crypto.getRandomValues(new Uint8Array(12));chunks.push({iv:b64(v),cipher:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:v,additionalData:privateChunkAAD(id,i,count)},k,packed.slice(i*34000,(i+1)*34000))))});}payload={value:{version:2,id,count,salt:b64(salt)},chunks};}
            if(!current()||(await personalAccount()).key!==a.key||!current())throw Error('Account changed.');
            await privateTransport('write',{expected:remote.value,allowLegacyRecovery:format==="legacy",...payload});status.textContent='Encrypted private snapshot uploaded.';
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
        if([2,3].includes(m.version))return validateProjection((await scannerTransport("read-decoded",{passphrase:pass,expected:m})).decoded);
        const k=await derive(pass,un64(m.salt)),parts=[];
        if(!Array.isArray(remote.chunks)||remote.chunks.length!==m.count)throw Error('Incomplete scanner snapshot');
        for(let i=0;i<m.count;i++){const c=remote.chunks[i];parts.push(new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(c.iv),additionalData:scannerAAD(m.id,i,m.count)},k,un64(c.cipher))));}
        const packed=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){packed.set(p,offset);offset+=p.length;}
        return validateProjection(JSON.parse(new TextDecoder().decode(await transformBytes(packed,'decompress',32*1024*1024))));
      }
      async function scannerSync(direction,pass,format="keep"){
        const verify=async()=>{if(!current()||(await personalAccount()).key!==a.key||!current()||(await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error('Account or private sync consent changed.');};
        if(pass.length<12)throw Error('Use your shared passphrase (at least 12 characters).');
        await verify();status.textContent='Preparing encrypted scanner snapshot…';
        const remote=await scannerTransport('read'),prior=await decodeScanner(remote,pass);
        if(direction==='upload'){
          if(remote.manifest?.version===3||format==='causal')throw Error('Causal scanner snapshots reconcile through Account & Sync. Enable the experimental format there; manual replacement is disabled.');
          const projection=scannerProjection(await DS.storageGet(scannerKeys,{strict:true}));
          if(!projection.usage&&!projection.favorites&&!projection.collections&&!projection.metadata&&!projection.inventory)throw Error('No local scanner results yet.');
          if(prior&&!confirm('Replace the encrypted scanner snapshot with the results from this device? Local results on other devices are not deleted.'))return;
          if(format==="incremental"||format==="keep"&&remote.manifest?.version===2){
            if(remote.manifest?.version!==2&&!confirm("Migrate to encrypted record shards? Update all linked desktop and Android devices first. Older clients cannot read or write this snapshot. You can explicitly restore the legacy format later."))return;
            await verify();await scannerTransport("write-shards",{expected:remote.manifest,snapshot:projection,passphrase:pass});status.textContent="Encrypted scanner record snapshot uploaded.";return;
          }
          if(remote.manifest?.version===2&&!confirm("Restore the legacy whole-snapshot format for older devices? Future changes will require full encrypted uploads."))return;
          const packed=await transformBytes(new TextEncoder().encode(JSON.stringify(projection)),'compress',19*34000);
          const salt=crypto.getRandomValues(new Uint8Array(16)),id=crypto.randomUUID(),k=await derive(pass,salt),n=Math.ceil(packed.length/34000),chunks=[];
          for(let i=0;i<n;i++){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:scannerAAD(id,i,n)},k,packed.slice(i*34000,(i+1)*34000))));chunks.push({iv:b64(iv),cipher});}
          await verify();await scannerTransport('write',{expected:remote.manifest,allowLegacyRecovery:format==="legacy",manifest:{version:1,id,count:n,salt:b64(salt)},chunks});status.textContent='Encrypted scanner results uploaded. Download on your other device.';
        }else{
          if(!prior)throw Error('No encrypted scanner results uploaded yet.');await verify();
          const existing=(await DS.storageGet([importedKey],{strict:true}))[importedKey];if(existing?.exportedAt>prior.exportedAt)throw Error('Cloud snapshot is older than this device’s imported scanner results.');
          if(await DS.storageSet({[importedKey]:prior},{immediate:true})!==true||JSON.stringify((await DS.storageGet([importedKey],{strict:true}))[importedKey])!==JSON.stringify(prior))throw Error('Could not confirm local scanner snapshot storage.');
          data[importedKey]=prior;render();status.textContent='Scanner results downloaded. Local scan checkpoints and histories retained.';
        }
      }
      let mergedScannerCache=null;
      function mergedScannerEvidence(){
        const inputs=[data[importedKey],data[usageKey],data[idleKey],data[collectionsKey],data[metadataKey]];
        if(mergedScannerCache&&inputs.every((v,i)=>v===mergedScannerCache.inputs[i]))return {...mergedScannerCache.evidence};
        const imported=inputs[0];
        if(imported?.account!==a.key){mergedScannerCache=null;return {usage:data[usageKey],favorites:data[idleKey],collections:data[collectionsKey],metadata:data[metadataKey]};}
        const newer=(local,remote)=>!local||remote&&remote.checkedAt>local.checkedAt?remote:local;
        const rows=new Map((imported.usage?.bots||[]).map(r=>[r.id,r]));
        for(const r of data[usageKey]?.bots||[]){const prior=rows.get(r.id)||{};rows.set(r.id,{...prior,...r,userMessageCount:Math.max(prior.userMessageCount||0,r.userMessageCount||0),personaUse:mergePersonaUse(prior.personaUse,r.personaUse)});}
        const localMeta=data[metadataKey],remoteMeta=imported.metadata,meta={...(remoteMeta?.rows||{})};
        for(const [id,row] of Object.entries(localMeta?.rows||{}))if(!meta[id]||row.nativeVerifiedAt>=meta[id].nativeVerifiedAt)meta[id]=row;
        const localColl=data[collectionsKey],remoteColl=imported.collections;
        const collections=localColl?.complete&&!remoteColl?.complete?localColl:remoteColl?.complete&&!localColl?.complete?remoteColl:newer(localColl,remoteColl);
        const evidence={usage:{version:1,bots:[...rows.values()]},favorites:newer(data[idleKey],imported.favorites),collections,metadata:{version:2,rows:meta}};
        mergedScannerCache={inputs,evidence};return {...evidence};
      }
      function controlsRender(){
        controls.replaceChildren();
        const selector=el('select');for(const [id,p] of Object.entries(store.profiles))selector.append(new Option(p.name,id));selector.value=store.selected;
        selector.onchange=handle(async()=>{store.selected=selector.value;await save();controlsRender();render();});
        controls.append(el('label','Recommendation profile '),selector,button('New profile',handle(async()=>{const name=prompt('Profile name')?.trim();if(!name||Object.keys(store.profiles).length>=30)return;const id=crypto.randomUUID();store.selected=id;store.profiles[id]={...defaultProfile(),name:name.slice(0,80)};await save();controlsRender();render();})),button('Duplicate',handle(async()=>{if(Object.keys(store.profiles).length>=30)return;const id=crypto.randomUUID();store.profiles[id]={...JSON.parse(JSON.stringify(profile())),name:(profile().name+' copy').slice(0,80)};store.selected=id;await save();controlsRender();render();})));
        const p=profile();
        function field(label,value,type='text'){const wrap=el('label',label+' '),input=el('input');input.type=type;if(type==='checkbox')input.checked=value;else input.value=value;input.style.maxWidth='100%';wrap.style.cssText='display:block;margin:6px 0';wrap.append(input);controls.append(wrap);return input;}
        const name=field('Name',p.name), interests=field('Interests (comma separated)',p.interests), dislikes=field('Dislikes (comma separated)',p.dislikes);
        function choicePicker(label,options,initial,{single=false,custom=false}={}){
          const box=el('details');box.style.cssText='border:1px solid #7776;border-radius:8px;padding:8px;margin:8px 0';const values=new Set(initial),summary=el('summary'),query=el('input'),chips=el('div'),list=el('div');
          query.type='search';query.placeholder='Search '+label.toLowerCase();query.setAttribute('aria-label',query.placeholder);query.style.width='100%';list.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:5px;max-height:220px;overflow:auto;margin-top:8px';chips.style.cssText='display:flex;gap:5px;flex-wrap:wrap;margin:6px 0';
          const paint=()=>{summary.textContent=label+' ('+values.size+')';chips.replaceChildren();for(const v of values){const opt=options.get(v);const chip=button((opt||v)+' ×',()=>{values.delete(v);paint();});chips.append(chip);}list.replaceChildren();const q=String(query.value||'').toLowerCase();for(const [v,name] of [...options].filter(([v,n])=>(n+' '+v).toLowerCase().includes(q)).slice(0,150)){const wrap=el('label'),input=el('input');input.type='checkbox';input.checked=values.has(v);input.onchange=()=>{if(input.checked){if(single)values.clear();values.add(v);}else values.delete(v);paint();};wrap.append(input,el('span',' '+name));list.append(wrap);}};
          query.oninput=paint;box.append(summary,chips,query,list);if(custom){box.append(button('Add entered tag',()=>{const name=String(query.value||'').trim().slice(0,100),key=norm(name);if(!key||values.size>=100)return;options.set(key,name);values.add(key);query.value='';paint();}));}controls.append(box);paint();return values;
        }
        const known=new Map((DS.state?.savedPersonas||[]).filter(r=>validBot(r.id)).map(r=>[r.id.toLowerCase(),r]));
        for(const row of mergedScannerEvidence().usage?.bots||[])for(const id of Object.keys(row.personaUse||{}))if(validBot(id)&&!known.has(id))known.set(id,{id,name:''});
        for(const id of selectedPersonas(p))if(!known.has(id))known.set(id,{id,name:'Unavailable Persona'});
        const personaOptions=new Map([...known].map(([id,r])=>[id,(r.name||'Observed Persona')+' · '+(globalThis.DSQPersonaRules?.miniId(id,[...known.values()])||id)]));
        const persona=choicePicker('Personas — none means all',personaOptions,selectedPersonas(p));
        const tagOptions=new Map(['WLW','GL','BL','Yuri','Lesbian','FemalePOV','MalePOV','AnyPOV','Fantasy','Romantic','Drama','Yandere','Horror','NSFW','SFW'].map(t=>[norm(t),t]));
        for(const m of [...Object.values(mergedScannerEvidence().metadata?.rows||{}),...Object.values(DS.state?.favoriteBots?.meta||{}),...(session.lastRows||[])])for(const t of (Array.isArray(m?.tags)?m.tags:[]))if(typeof t==='string'&&norm(t))tagOptions.set(norm(t),t);
        for(const t of [...tagTerms(p.preferredTags),...tagTerms(p.excludedTags),...tagTerms(p.avoidedTags),...terms(p.softAvoidTags)])if(!tagOptions.has(t))tagOptions.set(t,t);
        const sortedTags=new Map([...tagOptions].sort((a,b)=>a[1].localeCompare(b[1])));
        const likedTags=choicePicker('Preferred tags',sortedTags,tagTerms(p.preferredTags),{custom:true}),excludedTagsChoice=choicePicker('Never show tags',sortedTags,tagTerms(p.excludedTags),{custom:true}),avoidedTags=choicePicker('Prefer not to see tags',sortedTags,tagTerms(p.avoidedTags),{custom:true});
        const personality=el('details');personality.open=true;personality.style.cssText='border:1px solid #7776;border-radius:8px;padding:8px;margin:8px 0';
        personality.append(el('summary','Personality & relationship style'),el('small','Choose how much each trait should influence recommendations. Acceptable is a small positive signal; prefer not to is not a block. Public descriptions are hints, not guarantees.'));
        const traitGrid=el('div');traitGrid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:6px;margin-top:8px';
        const traitInputs={},initialTraits=explicitTraits(p);
        for(const trait of Object.keys(personalityTraits)){const label=el('label',trait[0].toUpperCase()+trait.slice(1)),select=el('select');select.setAttribute('aria-label','Preference for '+trait);select.style.cssText='width:100%;margin:3px 0';
          for(const [value,text] of [['','No preference'],['prefer','Prefer'],['okay','Okay with'],['avoid','Prefer not to'],['exclude','Never recommend']])select.append(new Option(text,value));
          select.value=initialTraits[trait]||'';traitInputs[trait]=select;label.append(select);traitGrid.append(label);}
        personality.append(traitGrid);controls.append(personality);

        controls.append(el('small','Persona association scopes verified usage signals; Favorites and reviews remain account-wide. Native conversation associations do not prove message authorship.'));
        const autoProfiles=store.selected==='global'?field('Automatically create separate interest profiles from strong local evidence (optional)',p.autoInterestProfiles===true,'checkbox'):null;
        const strictInterests=field('Only recommend bots matching at least one explicit interest',p.strictInterests===true,'checkbox');
        const softAvoid=field('Prefer not to see these tags (comma separated)',p.softAvoidTags||'');
        const catalogTopics=field('Search native public catalog using learned topics (optional)',p.catalogTopics===true,'checkbox');
        const archiveTopics=field('Also query Archive with public topic words (optional)',p.archiveTopics===true,'checkbox');
        controls.append(el('small','Only bounded public topic words are sent, never chats, reviews, IDs or counts. Uncheck either option to stop those lookups.'));
        const exploration=field('Exploration (0–50% neutral discoveries)',Math.round((p.exploration||0)*100),'number');exploration.min='0';exploration.max='50';exploration.step='5';
        const creatorCap=field('Preferred maximum cards per creator (1–12)',p.creatorCap||2,'number');creatorCap.min='1';creatorCap.max='12';creatorCap.step='1';
        const preset=el('select');for(const k of Object.keys(weightPresets))preset.append(new Option(k,k));preset.value=p.preset;controls.append(el('label','Signal preset '),preset);
        const learn=field('Learn from saved interactions and private reviews',p.learn!==false,'checkbox'),legacy=field('Include browser-wide legacy Favorites, Later, Opened usage and manual blocks (may contain other accounts)',p.legacy===true,'checkbox'),unseen=field('Prioritize unseen (exclude known Favorites, Opened, Later, reviews and recently seen)',p.excludeSeen!==false,'checkbox');
        const weights=el('details');weights.append(el('summary','Advanced signal weights'));const weightInputs={};
        for(const [k,v] of Object.entries(profileWeights(p))){const label=el('label',k+' '),input=el('input');input.type='number';input.min='0';input.max='10';input.step='.25';input.value=v;input.style.width='72px';label.append(input);weights.append(label);weightInputs[k]=input;}
        preset.onchange=()=>{for(const [k,v] of Object.entries({...weightPresets[preset.value]||weightPresets.balanced,feedback:4,manualBlock:3}))weightInputs[k].value=v;};
        controls.append(weights);
        const signalExclusions=el('textarea');signalExclusions.rows=3;signalExclusions.style.width='100%';signalExclusions.placeholder='chatbot UUID | favorite, usage';signalExclusions.value=Object.entries(p.signalExclusions||{}).filter(([,v])=>Array.isArray(v)).map(([id,v])=>id+' | '+v.join(', ')).join('\n');controls.append(el('label','Exclude individual learning signals (one UUID | signal list per line)'),signalExclusions,el('small','Signals: '+signalKeys.join(', ')+'. This affects learning, not hard blocking.'));
        const exclusions=field('Exclude chatbot IDs from learning (comma separated)',Object.keys(p.excluded||{}).filter(k=>p.excluded[k]).join(', '));
        controls.append(button('Save learning exclusions',handle(async()=>{p.signalExclusions=parseSignalExclusions(signalExclusions.value);p.excluded=Object.fromEntries(exclusions.value.split(/[\s,;]+/).filter(validBot).map(id=>[id.toLowerCase(),true]));await save();render();}))); 
        if(store.selected!=='global')controls.append(button('Delete profile',handle(async()=>{if(!confirm('Delete this profile only?'))return;delete store.profiles[store.selected];store.selected='global';await save();controlsRender();render();})));
        controls.append(button('Save profile',handle(async()=>{if(autoProfiles)p.autoInterestProfiles=autoProfiles.checked;Object.assign(p,{personalityPreferences:Object.fromEntries(Object.entries(traitInputs).filter(([,v])=>traitLevels.has(v.value)).map(([k,v])=>[k,v.value])),personaId:[...persona][0]||'',personaIds:[...persona].slice(0,100),preferredTags:[...likedTags].slice(0,100),excludedTags:[...excludedTagsChoice].slice(0,100),avoidedTags:[...avoidedTags].slice(0,100),exploration:Math.max(0,Math.min(.5,Number(exploration.value)/100||0)),creatorCap:Math.max(1,Math.min(12,Math.round(Number(creatorCap.value)||2))),name:name.value.trim().slice(0,80)||'Profile',interests:interests.value.slice(0,2000),dislikes:dislikes.value.slice(0,2000),strictInterests:strictInterests.checked,softAvoidTags:softAvoid.value.slice(0,2000),catalogTopics:catalogTopics.checked,archiveTopics:archiveTopics.checked,preset:preset.value,weights:Object.fromEntries(Object.entries(weightInputs).map(([k,v])=>[k,Math.min(10,Math.max(0,Number(v.value)||0))])),learn:learn.checked,legacy:legacy.checked,excludeSeen:unseen.checked,signalExclusions:parseSignalExclusions(signalExclusions.value)});await save();if(autoProfiles?.checked)await createDiscoveredProfiles();controlsRender();render();void session.refresh?.();})),button('Reset profile',handle(async()=>{if(!confirm('Reset this recommendation profile? Reviews, Favorites and blocks remain.'))return;store.profiles[store.selected]={...defaultProfile(),name:p.name};await save();controlsRender();render();})),button('Export private preference backup',handle(async()=>{const backup={format:'dsq-personal-preferences-v1',account:a.key,exportedAt:new Date().toISOString(),profiles:store,reviews:data[reviewKey]||{version:1,records:{}}};const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const link=el('a');link.href=url;link.download='qol-private-preferences.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);})),button('Refresh native candidates',()=>void session.refresh?.()));
        const sync=el('details');sync.append(el('summary','New: Private For You sync (optional)'));
        sync.append(el('p','Encrypted snapshots through QoL Cloud Sync, never Archive. Manual transfer is available; automatic reconciliation is separately enabled below. Includes saved profiles, interests and chatbot reviews/feedback. Off by default on each device. Disabling does not erase a previously uploaded snapshot. Keep your shared passphrase; it cannot be recovered.'));
        const consent=el('input');consent.type='checkbox';consent.disabled=true;const consentLabel=el('label','Enable private sync on this device ');consentLabel.append(consent);sync.append(consentLabel);
        const pass=el('input');pass.type='password';pass.placeholder='Shared sync passphrase';pass.autocomplete='off';sync.append(pass);
        DS.storageGet([syncConsentKey],{strict:true}).then(r=>{consent.checked=r[syncConsentKey]===true;consent.disabled=false;}).catch(()=>{});
        consent.onchange=handle(async()=>{if(await DS.storageSet({[syncConsentKey]:consent.checked},{immediate:true})!==true)throw Error('Consent could not be saved.');if(!consent.checked)await autoTransport('disable');await refreshAuto();});
        const format=el('select');format.setAttribute('aria-label','Encrypted upload format');for(const [v,l] of [['keep','Keep current format (default)'],['incremental','Migrate to incremental encrypted records'],['causal','Migrate For You to causal encrypted records'],['legacy','Restore legacy format for older devices']])format.append(new Option(l,v));sync.append(el('label','Manual upload format '),format,el('small','Migration is separate for each snapshot. Causal format is for For You only and retains deletion history. Update every linked device before migrating. Existing private sync is unchanged until you explicitly migrate.'));
        async function convertCloudFormat(transport,scanner){
          const selected=format.value;if(selected==="keep")throw Error("Choose a conversion format first.");if(scanner&&selected==="causal")throw Error("Causal format is only supported for For You profiles and reviews.");
          const secret=pass.value;pass.value="";if(secret.length<12)throw Error("Enter your shared passphrase.");
          const warning=selected==="causal"?"Enable authenticated deletion history for For You? Update all linked devices first. Past deletions cannot be reconstructed.":selected==="incremental"?"Update all linked desktop and Android devices before migrating. Older clients cannot access the incremental snapshot.":"Restore the legacy format for older devices? Subsequent uploads will use whole snapshots.";
          if(!confirm(warning+" This converts the existing cloud snapshot without replacing it with local data."))return;
          if(!current()||(await personalAccount()).key!==a.key||!current()||(await DS.storageGet([syncConsentKey],{strict:true}))[syncConsentKey]!==true)throw Error("Account or consent changed.");
          const r=await transport("read"),expected=scanner?r.manifest:r.value;if(!expected)throw Error("No cloud snapshot to convert.");
          if(!current()||(await personalAccount()).key!==a.key||!current())throw Error("Account changed.");
          const downgrade=!scanner&&expected.version===4&&selected!=="causal";
          if(downgrade&&!confirm("This permanently removes cloud causal deletion history. Export a private backup first. Disable and re-enable automatic private For You sync on linked devices after conversion. Continue?"))return;
          const result=await transport("convert-format",{expected,format:selected,passphrase:secret,confirmCausalDowngrade:downgrade});
          status.textContent=result.unchanged?"Cloud snapshot already uses this format.":"Cloud snapshot converted without replacing its records.";
        }
        sync.append(button("Convert existing For You cloud format",handle(()=>convertCloudFormat(privateTransport,false))));
        for(const [label,direction] of [['Upload encrypted snapshot','upload'],['Download encrypted snapshot','download']])sync.append(button(label,handle(async()=>{const secret=pass.value;pass.value='';await privateSync(direction,secret,format.value);})));
        const auto=el('details');auto.append(el('summary','Automatic private For You sync (experimental)'),el('p','Separate opt-in. Runs in an active verified SpicyChat tab at the selected interval, including outside For You. Closed or inactive tabs do not reconcile. Concurrent edits stop automatic reconciliation rather than guessing. Use manual transfer to resolve a conflict. The passphrase is not stored as text.'));
        const autoMode=el('select');for(const [v,l] of [['both','Upload and receive'],['upload','Upload only'],['receive','Receive only']])autoMode.append(new Option(l,v));autoMode.value=autoState?.mode||'both';
        const interval=el('select');for(const n of [5,15,30,60,180,720])interval.append(new Option(n+' minutes',String(n)));interval.value=String(autoState?.interval||30);
        autoLine=el('p');autoLine.setAttribute('role','status');auto.append(el('label','Direction '),autoMode,el('label','Interval '),interval,autoLine);paintAuto();
        auto.append(button('Enable / update automatic private sync',handle(async()=>{if(!consent.checked)throw Error('Enable private sync on this device first.');const secret=pass.value;pass.value='';autoState=await autoTransport('configure',{mode:autoMode.value,interval:Number(interval.value),passphrase:secret});await refreshAuto();paintAuto();})),button('Disable automatic private sync',handle(async()=>{await autoTransport('disable');await refreshAuto();paintAuto();})),button('Sync private data now',handle(async()=>{await autoReconcile(true);if(current()){controlsRender();render();}})));
        sync.append(auto);
        sync.append(el('p','For automatic sharing, open QoL Settings → Account & Sync → Private scanner sync. Choose PC: scan + share or Phone: receive only. Manual encrypted transfer is still available below. Includes compact chatbot usage evidence, Favorites, verified Collections and public metadata; no message contents, raw conversation IDs, browser-wide blocks or scan checkpoints. Keep scanning disabled/manual on devices that should only consume results.'));
        sync.append(button("Convert existing scanner cloud format",handle(()=>convertCloudFormat(scannerTransport,true))));
        for(const [label,direction] of [['Upload scanner results','upload'],['Download scanner results','download']])sync.append(button(label,handle(async()=>{const secret=pass.value;pass.value='';if(direction==='upload'&&format.value==='causal')throw Error('Choose Keep, Incremental or Legacy for scanner uploads.');await scannerSync(direction,secret,format.value);})));
        controls.append(sync);
        if(DS.state.settings.personalForYouArchiveEnabled===true){
          const archive=el('details');archive.append(el('summary','Archive-assisted public discovery'));
          archive.append(el('small','Only this explicitly entered public topic and pool are sent to Archive. A topic is visible to the service/network; no private profile or chat information is sent. Native public index verification is required.'));
          const kind=el('select'),pool=el('select'),topic=el('input');kind.setAttribute('aria-label','Public topic type');pool.setAttribute('aria-label','Public discovery pool');topic.setAttribute('aria-label','Explicit public topic');
          for(const [label,value] of [['Any public topic','all'],['Official tag','tag'],['Known keyword','keyword'],['Theme ID','theme'],['Public creator username','creator']])kind.append(new Option(label,value));
          for(const [label,value] of [['Relevant sample','relevant'],['Recently published','recent'],['Lesser-known','lesser-known'],['Recently created','recently-created'],['Recently published (native)','recently-published'],['Recently changed (Archive)','recently-changed'],['Recently changed including Lorebooks','recently-effective-changed']])pool.append(new Option(label,value));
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
            if(!current()||DS.state.settings.personalForYouArchiveEnabled!==true)return;if((await personalAccount()).key!==a.key){if(personalSession===session)removePersonalListing();return;}if(!current())return;
            if(extra?.ok){
              for(const id of extra.suppressedIds||[])if(validBot(id)&&suppressedPublicIds.size<1000)suppressedPublicIds.add(id);
              archiveRows=(extra.candidates||[]).filter(r=>r.archiveAssisted===true&&Number.isFinite(r.nativeVerifiedAt)&&Date.now()-r.nativeVerifiedAt<120000).slice(0,20);
              status.textContent=`${archiveRows.length} Archive candidates verified in the native public index. ${extra.coveragePartial?'Archive coverage is incremental. ':''}${extra.unavailable?'Some metadata was temporarily unavailable. ':''}${extra.more?'Refresh for the next bounded batch after the rate-limit interval. ':''}${extra.suppressed?'Suppressed rows excluded. ':''}`;
              if(archiveRows.length){render();return;}
            }
            if(extra?.status==='cooldown'||extra?.status===429||extra?.ok&&extra?.retryAt>Date.now()){
              status.textContent='Archive refresh temporarily limited'+(extra.retryAt>Date.now()?' (try again in '+Math.ceil((extra.retryAt-Date.now())/1000)+'s)':'')+'. Native discovery remains available.';render();return;
            }
            archiveRows=[];try{const fallback=await publicCandidates();if(!current())return;if((await personalAccount()).key!==a.key){if(personalSession===session)removePersonalListing();return;}if(!current())return;nativeRows=mergePersonalCandidates(nativeRows,fallback);status.textContent='Archive sample unavailable or empty; using native discovery.';}
            catch{status.textContent='Archive and native public lookup unavailable; using current listing.';}
            render();
          })));
          controls.append(archive);
        }
      }
      async function createDiscoveredProfiles({manual=false}={}){
        const global=store.profiles.global;if(!global||global.learn===false||!manual&&global.autoInterestProfiles!==true||!current())return;
        const used=Array.isArray(global.generatedInterests)?global.generatedInterests:[],capacity=Math.min(5,30-Object.keys(store.profiles).length,(manual?100:5)-used.length);
        if(capacity<=0)return;
        const e=mergedScannerEvidence(),cov=data.dsFavoritesCoverageV1?.accountKey===a.favoritesKey&&!data.dsFavoritesCoverageV1.partial?data.dsFavoritesCoverageV1:null;
        const model=deriveTaste(historicalRows(reviewRows(data[reviewKey]),cov,e.favorites,global,e.usage,e.collections,e.metadata),global);
        const topics=discoverInterestProfiles(model,store,capacity);if(!topics.length)return;
        const before=JSON.stringify(store);for(const t of topics){
          const id=crypto.randomUUID();store.profiles[id]={...defaultProfile(),name:t.term.slice(0,80),interests:t.term,strictInterests:true,dislikes:global.dislikes||'',softAvoidTags:global.softAvoidTags||'',excludedTags:tagTerms(global.excludedTags),avoidedTags:tagTerms(global.avoidedTags),personalityPreferences:Object.fromEntries(Object.entries(explicitTraits(global)).filter(([,level])=>level==='avoid'||level==='exclude')),facetFeedback:JSON.parse(JSON.stringify(global.facetFeedback||{})),excludeSeen:global.excludeSeen!==false,feedback:{...(global.feedback||{})},excluded:{...(global.excluded||{})},signalExclusions:{...(global.signalExclusions||{})},generatedFrom:t.key};
        }global.generatedInterests=[...new Set([...used,...topics.map(t=>t.term)])].slice(0,100);
        try{await save();}catch(e){store=JSON.parse(before);throw e;}if(current()){if(activePersonal===dialog)controlsRender();setStatus('Created '+topics.length+' suggested interest profiles; your selected profile is unchanged.');}
      }
      function maybeCreateProfiles(){if(busy||activePersonal===dialog||store.profiles.global?.autoInterestProfiles!==true)return;void handle(()=>createDiscoveredProfiles())();}
      function renderLearned(model,p){
        learnedPanel.replaceChildren(el('summary','What QoL thinks you like'),el('p','These are guesses from your saved activity. Correct them or adjust their priority. Wrong removes that inferred preference; it does not mark bots as disliked.'));
        const corrections=preferenceCorrections(p);
        const positive=[...model.inferredTaste].filter(([key,v])=>v>0&&key.length<=128).sort((a,b)=>b[1]-a[1]);
        const topics=positive.filter(([key])=>!key.startsWith('text:'));
        if(p.learn!==false&&store.selected==='global'){
          const existing=new Set(Object.values(store.profiles).flatMap(x=>terms(x.interests)));
          const suggestions=discoverInterestProfiles(model,store,3).map(t=>[t.key]);
          if(suggestions.length){
            const block=el('details');block.append(el('summary','Suggested separate interest profiles'));
            for(const [k] of suggestions){const term=k.slice(k.indexOf(':')+1),n=model.positiveEvidence.get(k)||0;
              block.append(button(`Create ${term} profile (${n} contributing bots)`,handle(async()=>{
                if(Object.keys(store.profiles).length>=30)return;
                const id=crypto.randomUUID();store.profiles[id]={...defaultProfile(),name:term.slice(0,80),interests:term,strictInterests:true,dislikes:p.dislikes||'',softAvoidTags:p.softAvoidTags||'',personalityPreferences:explicitTraits(p),excludedTags:tagTerms(p.excludedTags),avoidedTags:tagTerms(p.avoidedTags),facetFeedback:JSON.parse(JSON.stringify(p.facetFeedback||{})),excludeSeen:p.excludeSeen!==false,feedback:{...(p.feedback||{})},excluded:{...(p.excluded||{})},signalExclusions:{...(p.signalExclusions||{})}};store.selected=id;
                await save();controlsRender();render();
              })));
            }
            block.append(button('Create up to five suggested profiles',handle(()=>createDiscoveredProfiles({manual:true}))));learnedPanel.append(block);
          }
        }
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
          const reasons=[...(model.why.get(key)||[])].slice(0,3);if(reasons.length)row.append(el('small',reasons.join('; ')));const samples=model.evidence?.get(key)||0;if(samples)row.append(el('small',samples+' contributing chatbot'+(samples===1?'':'s')+' · '+(samples>=5?'broader evidence':samples>=2?'some evidence':'limited evidence')+' (not a calibrated probability)'));if(model.examples?.get(key)?.length)row.append(el('small','Examples: '+model.examples.get(key).join(' · ')));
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
      function renderEvidence(model,p){
        const best=[...model.taste].filter(([k,v])=>v>0&&meaningfulFacet(k)&&!broadTags.has(k.slice(4))&&(!k.startsWith('text:')||(model.positiveEvidence.get(k)||0)<Math.max(10,model.positiveRows*.65))).sort((a,b)=>b[1]-a[1]).slice(0,8);
        const signature=JSON.stringify([p.name,model.positiveRows,model.signalCounts,best.map(([k])=>[k,model.positiveEvidence.get(k),model.examples.get(k)])]);
        if(session.evidenceSignature===signature)return;session.evidenceSignature=signature;
        evidencePanel.replaceChildren(el('summary','Why QoL thinks you will like these bots'),el('p',model.positiveRows?model.positiveRows+' chatbots with positive learning evidence · '+p.name:'Not enough positive activity evidence yet.'));
        const counts=Object.entries(model.signalCounts).map(([name,count])=>name+': '+count);
        if(counts.length)evidencePanel.append(el('small',counts.join(' · ')));
        const list=el('ul');for(const [key] of best){const li=el('li',key.slice(key.indexOf(':')+1)+' · '+(model.positiveEvidence.get(key)||0)+' supporting bots');const names=model.examples.get(key)||[];if(names.length)li.append(el('small',' — '+names.join(', ')));list.append(li);}evidencePanel.append(list);
        evidencePanel.append(button('Review and correct preferences',()=>session.openPreferences?.()));
        if(!p.catalogTopics&&!p.archiveTopics)evidencePanel.append(el('small','Catalog topic searches are off. Enable them in Preferences for broader interest-based discovery.'));
      }
      function render(preserveOrder=false){
        const p=profile(),reviews=reviewRows(data[reviewKey]);let cov=data.dsFavoritesCoverageV1?.accountKey===a.favoritesKey&&!data.dsFavoritesCoverageV1.partial?data.dsFavoritesCoverageV1:null;
        const evidence=mergedScannerEvidence();const favoriteOverrides=session.favoriteOverrides||new Map();if(favoriteOverrides.size){evidence.favorites={...evidence.favorites,ids:[...new Set([...(evidence.favorites?.ids||[]),...[...favoriteOverrides].filter(([,v])=>v).map(([id])=>id)])].filter(id=>favoriteOverrides.get(id)!==false)};if(cov)cov={...cov,apiIds:(cov.apiIds||[]).filter(id=>favoriteOverrides.get(id)!==false)};}const rows=historicalRows(reviews,cov,evidence.favorites,p,evidence.usage,evidence.collections,evidence.metadata),model=deriveTaste(rows,p);
        // Only explicit, locally confirmed fictional themes affect ranking.
        // Do not add these to the preference store, discovery queries or sync.
        Object.assign(model,localRpDecisions(data[rpKey],p));
        renderEvidence(model,p);
        if(activePersonal===dialog||!session.learnedReady){renderLearned(model,p);session.learnedReady=true;}
        const st=DS.state||{},blocked=new Set([...(st.blockedBots?.ids||[]),...(st.notInterestedBots?.ids||[])].map(id=>String(id).toLowerCase()));
        const seenIds=new Set();if(p.excludeSeen!==false){for(const row of rows)seenIds.add(row.id.toLowerCase());for(const ids of [st.openedChats,st.favoriteBots?.ids,st.laterBots?.ids])for(const id of ids||[])seenIds.add(String(id).toLowerCase());for(const row of st.recentlySeenBots?.entries||[])if(row.id)seenIds.add(String(row.id).toLowerCase());}
        if(category.startsWith('recent-')&&st.settings.personalForYouArchiveEnabled!==true)category='all';
        const independent=mergePersonalCandidates(nativeRows,st.settings.personalForYouArchiveEnabled===true?archiveRows:[]);
        const topicFacet=category.startsWith('topic:')?category.slice(6):null;
        const dateFields={'recent-created':'nativeCreatedAt','recent-published':'nativePublishedAt','recent-changed':'archiveLastContentChangeAt','recent-effective-changed':'effectiveContentChangeAt'},dateField=dateFields[category];
        const dateValue=row=>{const d=row.archiveTimestamps?.fields?.[dateField];return d&&!d.lowerBound&&Number.isFinite(Date.parse(d.value))?Date.parse(d.value):0;};
        const rejections={},reject=key=>{rejections[key]=(rejections[key]||0)+1;return false;};
        const rankAt=performance.now(),visibleIds=visibleNativeIds();
        let categoryModel=null;
        if(['reviews','favorites','usage','collections'].includes(category)){
          const seeds=rows.filter(r=>category==='reviews'?r.review?.rating>=4:category==='favorites'?r.favorite:category==='usage'?r.userMessageCount>0:r.collection);
          categoryModel=deriveTaste(seeds,p);
        }
        const eligible=independent.filter(row=>{
          if(blocked.has(row.id)||suppressedPublicIds.has(row.id))return reject('blockedId');
          if(visibleIds.has(row.id))return reject('nativeDuplicate');
          if(seenIds.has(row.id)&&!session.favoriteOverrides?.has(row.id))return reject('alreadySeen');
          if(row.archiveAssisted===true&&Date.now()-row.nativeVerifiedAt>600000)return reject('expiredArchive');
          const reason=typeof DS.personalCandidateRejection==='function'?DS.personalCandidateRejection(row):(DS.personalCandidateBlocked?.(row)?'blockedRule':null);
          if(reason)return reject(reason);
          if(dateField&&(!dateValue(row)||Date.now()-dateValue(row)>90*86400000||dateValue(row)>Date.now()+86400000))return reject('category');
          if(topicFacet&&!facets(row).has(topicFacet))return reject('category');
          if(category==='exploration'&&[...facets(row)].some(([k])=>model.taste.get(k)||0))return reject('category');
          if(categoryModel&&![...facets(row)].some(([k])=>(categoryModel.taste.get(k)||0)>0))return reject('category');
          return true;
        });
        const target=18;
        const ranked=rankPersonalCandidates(eligible,categoryModel||model,category==='exploration'?{...p,exploration:.5}:p,new Set(),target,rejections,category!=='exploration');if(dateField)ranked.sort((a,b)=>dateValue(b)-dateValue(a));
        // Safety/automatic refill may remove items but must not reshuffle surviving cards.
        if(preserveOrder===true&&session.lastRows?.length){
          const previous=new Set(session.lastRows.map(r=>r.id));
          const retained=rankPersonalCandidates(eligible.filter(r=>previous.has(r.id)),categoryModel||model,p,new Set(),target,null,category!=='exploration');
          const byId=new Map(retained.map(r=>[r.id,r]));
          const stable=session.lastRows.map(r=>byId.get(r.id)).filter(Boolean);
          const keep=new Set(stable.map(r=>r.id));
          ranked.splice(0,ranked.length,...stable,...ranked.filter(r=>!keep.has(r.id)).slice(0,target-stable.length));
        }
        const rankSignature=JSON.stringify([category,store.selected,ranked.map(r=>[r.id,r.name,r.title,r.description,r.tags,r.reasons,r.avatarUrl,r.archiveTimestamps]),ranked.length?null:[independent.length,rejections]]);
        session.lastRows=ranked;session.lastRejections=rejections;
        const rankModel=categoryModel||model,profileReady=personalProfileReady(rankModel,p),coldSample=!profileReady&&independent.length>0;
        const positiveFacets=[...rankModel.taste.values()].filter(v=>v>0).length;
        const allowedReasons=new Set('invalidId duplicate excluded feedback profileExcludedTrait profileExcludedTag strictInterest weakRelevance blockedId nativeDuplicate alreadySeen expiredArchive category missingNsfw missingText missingTags missingCreator rulesNotReady blockedNsfw blockedName blockedWord blockedTag blockedCreator blockedRule nativeTagFilter nativeTokenSize missingTokenSize'.split(' '));
        const rejectionReasons={};for(const [reason,count] of Object.entries(rejections)){if(reason==='eligible'||!Number.isSafeInteger(count)||count<0)continue;const key=allowedReasons.has(reason)?reason:'other';rejectionReasons[key]=(rejectionReasons[key]||0)+count;}
        const firstPersonal=!session.firstRecommendationAt&&ranked.some(r=>r.score>0&&r.reasons.some(x=>x.value>0));
        if(firstPersonal){session.firstRecommendationAt=Date.now();session.firstRecommendations=true;}
        const rankingMetrics={scannerSchema:1,runOrdinal:session.ordinal,rankMs:Math.round(performance.now()-rankAt),recommendations:ranked.length,candidates:independent.length,profileReady,coldSample,coldStartSample:coldSample,evidenceRows:rows.length,positiveFacets,positivePreferenceFacets:positiveFacets,eligible:rejections.eligible||0,eligibleCandidates:rejections.eligible||0,prefilterEligible:eligible.length,rejections:rejectionReasons,rejectionReasons};
        const timingMetrics=()=>({firstRecommendationMs:session.firstRecommendationAt?session.firstRecommendationAt-session.startedAt:null,firstCardsMs:session.firstCardsAt?session.firstCardsAt-session.startedAt:null,firstRenderedCardMs:session.firstRenderedCardAt?session.firstRenderedCardAt-session.startedAt:null});
        const saveSupport=()=>{session.lastSupportAt=Date.now();void Promise.resolve(DS.storageSet?.({dsqForYouSupportV1:{at:Date.now(),...rankingMetrics,...timingMetrics()}})).catch(()=>{});};
        if(firstPersonal||!session.lastSupportAt||Date.now()-session.lastSupportAt>30000)saveSupport();
        DS.trace?.('shared-scanner').event('scanner-ranking-end',{...rankingMetrics,...timingMetrics(),renderUnchanged:session.rankSignature===rankSignature});
        if(firstPersonal)DS.trace?.('shared-scanner').event('scanner-first-recommendations',{scannerSchema:1,runOrdinal:session.ordinal,...timingMetrics(),recommendations:ranked.length});
        if(activePersonal===dialog||!session.reviewsReady){refreshReviewManagement(reviews);session.reviewsReady=true;}
        if(session.rankSignature===rankSignature&&results.querySelector(".ds-personal-card-grid")&&!results.querySelector("[inert]"))return;
        session.rankSignature=rankSignature;
        results.replaceChildren();
        const categorySelect=el('select');categorySelect.setAttribute('aria-label','Recommendation category');for(const [v,l] of [['all','For You'],['reviews','Because You Liked'],['favorites','Based on Favorites'],['usage','Based on Usage'],['collections','Based on Collections'],['exploration','Explore unfamiliar bots']])categorySelect.append(new Option(l,v));for(const [key] of [...model.taste].filter(([k,v])=>v>0&&/^(tag|text):/.test(k)&&!broadTags.has(k.slice(k.indexOf(':')+1))&&(model.positiveEvidence.get(k)||0)>=2).sort((a,b)=>b[1]-a[1]).slice(0,12))categorySelect.append(new Option('More '+key.slice(key.indexOf(':')+1),'topic:'+key));if(st.settings.personalForYouArchiveEnabled===true)for(const [v,l] of [['recent-created','Recently created (verified dates)'],['recent-published','Recently published'],['recent-changed','Recently detected content changes'],['recent-effective-changed','Recently detected effective changes']])categorySelect.append(new Option(l,v));if(topicFacet&&!Array.from(categorySelect.options).some(o=>o.value===category))categorySelect.append(new Option('More '+topicFacet.slice(topicFacet.indexOf(':')+1),category));categorySelect.value=category;categorySelect.onchange=()=>{category=categorySelect.value;emptyRetries=0;clearTimeout(emptyRetryTimer);emptyRetryTimer=0;render();void session.refresh?.();};results.append(categorySelect);
        if(!ranked.length){
          const empty=el('p',independent.length?'No matching candidates in the current sample. Searching additional public pages without changing your exclusions.':'Loading independent public candidates…');empty.dataset.dsqEmpty='1';results.append(empty);
          const details=el('details');details.append(el('summary','Candidate eligibility details'));
          const labels={blockedId:'Blocked / not interested',nativeDuplicate:'Already on the native page',alreadySeen:'Previously encountered',expiredArchive:'Expired Archive verification',weakRelevance:'No meaningful positive match',strictInterest:'Outside strict interests',category:'Outside selected category',feedback:'Profile feedback',missingNsfw:'Missing NSFW metadata',missingText:'Missing text metadata',missingTags:'Missing tag metadata',missingCreator:'Missing creator metadata',rulesNotReady:'Blocking rules not ready',blockedNsfw:'NSFW excluded',blockedName:'Blocked name',blockedWord:'Blocked word',blockedTag:'Blocked tag',blockedCreator:'Blocked creator',blockedRule:'Blocked by a rule',nativeTagFilter:'Outside current native tags',nativeTokenSize:'Outside current native token size',missingTokenSize:'Unknown native token size',profileExcludedTag:'Excluded by profile tag',profileExcludedTrait:'Excluded by personality preference'};
          for(const [key,n] of Object.entries(rejections))if(key!=='eligible'&&n)details.append(el('div',(labels[key]||key)+': '+n));
          results.append(details);
          if(session.initialized)retryEmpty();
        }
        const grid=el('div');grid.className='ds-personal-card-grid';grid.dataset.dsOwned='1';grid.style.cssText='display:grid;gap:12px;margin-top:6px;align-items:stretch';grid.style.gridTemplateColumns=listingGrid.style.gridTemplateColumns||'repeat(auto-fill,minmax(min(100%,160px),1fr))';grid.style.gap=listingGrid.style.gap||'12px';results.append(grid);
        const heartReceipts=[];
        for(const row of ranked){
          const card=el('article');card.dataset.dsqPersonalId=row.id;card.dataset.dsOwned='1';card.className='ds-personal-bot-card';card.style.cssText='position:relative;display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid var(--gray-6,#64748b66);border-radius:12px;overflow-wrap:anywhere;background:var(--gray-3,rgba(127,127,127,.10))';
          const check=e=>{if(!current()||DS.personalCandidateBlocked?.(row)||DS.state?.blockedBotIdSet?.has(row.id)||DS.state?.notInterestedBots?.ids?.includes(row.id)||suppressedPublicIds.has(row.id)||row.archiveAssisted===true&&(DS.state.settings.personalForYouArchiveEnabled!==true||Date.now()-row.nativeVerifiedAt>600000)){e.preventDefault();render();}};
          const chatLink=el('a');chatLink.href=location.origin+'/chat/'+row.id;chatLink.rel='noopener noreferrer';chatLink.onclick=check;chatLink.setAttribute('aria-label','Open chat with '+(row.name||row.id));chatLink.style.cssText='display:grid;place-items:center;width:100%;aspect-ratio:1;position:relative;isolation:isolate;flex-shrink:0;background:rgba(127,127,127,.12);overflow:hidden';
          const image=el('img');image.alt=row.name||'Chatbot avatar';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.style.cssText='width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;object-fit:cover!important;object-position:center!important;transform:none!important;display:block;position:absolute;inset:0';
          const placeholder=el('span',(row.name||'Chatbot').slice(0,1).toUpperCase());placeholder.style.cssText='font-size:3rem;opacity:.5';placeholder.setAttribute('aria-hidden','true');chatLink.append(placeholder);
          const src=personalAvatar(row.avatarUrl||row.image);if(src){image.onload=()=>{placeholder.style.display='none';};image.onerror=()=>{image.remove();placeholder.style.display='';};image.src=src;chatLink.append(image);if(image.complete&&image.naturalWidth)placeholder.style.display='none';}
          const badge=el('span','QoL For You');badge.style.cssText='position:absolute;bottom:0;left:50%;transform:translateX(-50%);padding:3px 8px;border-radius:4px 4px 0 0;background:#6841a5;color:white;font-size:11px;white-space:nowrap';chatLink.append(badge);
          const body=el('div');body.style.cssText='display:flex;flex-direction:column;gap:7px;padding:10px;flex:1;min-width:0;min-height:205px';
          const link=el('a',row.name||row.id);link.dataset.testid='CharacterCardHeader-TitleLink';link.href=chatLink.href;link.rel='noopener noreferrer';link.onclick=check;link.style.cssText='font-weight:700;color:inherit;text-decoration:none;display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.3';link.title=row.name||row.id;
          body.append(link);if(row.creator){const creator=el('small','@'+row.creator.replace(/^@/,''));creator.style.opacity='.8';body.append(creator);}
          const description=el('div',[row.title,row.description].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · '));description.style.cssText='font-size:0.86rem;line-height:1.4;white-space:normal;overflow-wrap:anywhere';description.tabIndex=0;description.setAttribute("aria-label","Chatbot description");body.append(description);
          const tags=el('div');tags.style.cssText='display:flex;gap:4px;flex-wrap:wrap;align-content:flex-start';for(const tag of (row.tags||[]).slice(0,8)){const chip=el('span',tag);chip.style.cssText='font-size:11px;padding:2px 5px;border-radius:4px;background:rgba(127,127,127,.18)';tags.append(chip);}body.append(tags);
          const detail=el('details');detail.style.cssText='font-size:12px;margin-top:auto';detail.append(el('summary','Why recommended'),el('div',row.reasons.length?'Matches: '+row.reasons.map(r=>r.text).join(', '):'Explore a different chatbot'),el('small',row.reasons.length?'Based on '+[...new Set(row.reasons.flatMap(r=>r.sources))].slice(0,4).join(', '):'No strong matching evidence'));
          if(row.archiveAssisted===true){
            detail.append(el('small','Archive discovery • current native public index match; classifications are historical and provisional.'));
            const count=row.archiveMetrics?.messageCount;
            if(count)detail.append(el('div',`Historical public message count: ${count.value.toLocaleString()} (observed ${new Date(count.observedAt).toLocaleDateString()})`));
            for(const [field,label] of [['nativeCreatedAt','Created'],['nativePublishedAt','Published'],['nativeUpdatedAt','Native update (may be activity)'],['archiveLastContentChangeAt','Detected content change'],['latestAttachedLorebookContentChangeAt','Detected Lorebook change'],['effectiveContentChangeAt','Effective detected change'],['effectiveContentChangeAtLowerBound','Effective change lower bound']]){const v=row.archiveTimestamps?.fields?.[field];if(v&&Number.isFinite(Date.parse(v.value))){const line=el('div',label+': '+(v.lowerBound?'At least ':'')+new Date(v.value).toLocaleDateString());line.title='Source: '+v.source+' · Observed '+new Date(v.observedAt).toLocaleString();detail.append(line);}}
            if(row.archiveThemes?.length)detail.append(el('div','Archive theme hints: '+row.archiveThemes.slice(0,6).map(t=>t.id+(t.confidence==='text-candidate'?' (text match)':' (tag evidence)')).join(' · ')));
          }
          body.append(detail);
          const actions=el('details');actions.append(el('summary','Feedback & actions'));actions.style.fontSize='12px';const actionGrid=el('div');actionGrid.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:4px';actions.append(actionGrid);
          const info=el('a','View profile');info.href=location.origin+'/chatbot/'+row.id;info.rel='noopener noreferrer';info.onclick=check;actionGrid.append(info);
          for(const [label,value] of [['More like this','more'],['Less like this','less'],['Already seen','seen'],['Not interested','not-interested'],['Never recommend','never']])actionGrid.append(button(label,handle(async()=>{const oldFeedback={...p.feedback},oldMeta={...p.feedbackMeta};p.feedback||={};p.feedback[row.id]=value;if(['more','less'].includes(value)){p.feedbackMeta||={};p.feedbackMeta[row.id]={name:String(row.name||'').slice(0,180),creator:String(row.creator||'').slice(0,180),tags:(row.tags||[]).slice(0,24),title:String(row.title||'').slice(0,600),description:String(row.description||'').slice(0,600)};}try{await save();}catch(e){p.feedback=oldFeedback;p.feedbackMeta=oldMeta;throw e;}render(true);retryEmpty();})));
          
          if(DS.state.settings.enablePrivateReviews===true)actionGrid.append(button('Private review',()=>{close();DS.openPrivateReview?.({...row,kind:'chatbot'});}));
          body.append(actions);card.append(chatLink,body);
          const profileLink=el('a','ⓘ');profileLink.href=info.href;profileLink.onclick=check;profileLink.setAttribute('aria-label','View profile of '+(row.name||row.id));profileLink.title='View profile';profileLink.style.cssText='position:absolute;right:43px;top:8px;display:grid;place-items:center;width:29px;height:29px;border-radius:50%;background:rgba(0,0,0,.55);color:white;font-size:18px;text-decoration:none';card.append(profileLink);
          const corner=(label,symbol,side,action)=>{const b=button(symbol,action);b.setAttribute('aria-label',label);b.title=label;b.style.cssText='position:absolute;'+side+':8px;top:8px;display:grid;place-items:center;width:29px;height:29px;padding:0;border:1px solid #ffffff44;border-radius:50%;background:rgba(0,0,0,.65);color:white;font-size:19px;cursor:pointer;z-index:2';card.append(b);return b;};
          if(typeof DS.blockBotFromCard==='function')corner('Block '+(row.name||'chatbot'),'×','right',handle(async()=>{if(!confirm('Block '+(row.name||'this chatbot')+'?'))return;const result=await DS.blockBotFromCard(card,chatLink,{source:'manual'});if(!result?.ok)throw Error('Block could not be saved.');render(true);retryEmpty();}));
          let liked=session.favoriteOverrides?.get(row.id)??session.favoriteVerified?.get(row.id)?.favorite??Boolean(evidence.favorites?.ids?.includes(row.id)||cov?.apiIds?.includes(row.id));
          const paintHeart=()=>{heart.textContent=liked?'♥':'♡';heart.title=liked?'Remove from Favorites':'Add to Favorites';heart.setAttribute('aria-label',heart.title);heart.setAttribute('aria-pressed',String(liked));heart.style.color=liked?'#ff8bad':'white';};
          const heart=corner(liked?'Remove from Favorites':'Add to Favorites',liked?'♥':'♡','left',handle(async()=>{
            heart.disabled=true;try{await session.favoriteReadPromise;const desired=!liked;const result=await recommendationFavoriteRequest(row.id,a.favoritesKey,desired);
              if(!result?.ok||result.id!==row.id||result.accountKey!==a.favoritesKey||result.favorite!==desired){if(result?.status==='cancelled')return;throw Error(result?.status||'Favorite change not confirmed');}
              if(!current())return;(session.favoriteOverrides||=new Map()).set(row.id,result.favorite);liked=result.favorite;paintHeart();
            }finally{heart.disabled=false;}
          }));paintHeart();
          heartReceipts.push({id:row.id,apply:value=>{if(!heart.isConnected||session.favoriteOverrides?.has(row.id))return;liked=value;paintHeart();}});
          grid.append(card);
        }
        const missingHearts=heartReceipts.filter(r=>!session.favoriteOverrides?.has(r.id)&&Date.now()-(session.favoriteVerified?.get(r.id)?.at||0)>60000);
        if(missingHearts.length&&!session.favoriteReadBusy&&typeof window.dispatchEvent==='function'){
          session.favoriteReadBusy=true;
          session.favoriteReadPromise=recommendationFavoriteRequest(undefined,a.favoritesKey,undefined,missingHearts.map(r=>r.id)).then(result=>{
            if(!current()||!result?.ok||result.accountKey!==a.favoritesKey||!Array.isArray(result.likedIds))return;
            const liked=new Set(result.likedIds),verified=session.favoriteVerified||=new Map();
            for(const r of missingHearts){if(session.favoriteOverrides?.has(r.id))continue;const favorite=liked.has(r.id);verified.set(r.id,{favorite,at:Date.now()});r.apply(favorite);}
          }).catch(()=>{}).finally(()=>{session.favoriteReadBusy=false;session.favoriteReadPromise=null;});
        }
        if(!session.firstCardsAt&&grid.isConnected&&grid.children.length){
          session.firstCardsAt=Date.now();saveSupport();
          DS.trace?.('shared-scanner').event('scanner-first-cards-mounted',{scannerSchema:1,runOrdinal:session.ordinal,...timingMetrics(),recommendations:grid.children.length});
        }
        if(!session.firstRenderedCardAt&&grid.isConnected&&grid.children.length&&typeof requestAnimationFrame==='function'){
          // A frame after mounting while visible, not a network completion or
          // proof that image downloads finished. Ignore obsolete renders.
          requestAnimationFrame(()=>{if(document.hidden||!grid.isConnected||!grid.children.length||session.firstRenderedCardAt)return;
            session.firstRenderedCardAt=Date.now();saveSupport();
            DS.trace?.('shared-scanner').event('scanner-first-rendered-card',{scannerSchema:1,runOrdinal:session.ordinal,...timingMetrics(),recommendations:grid.children.length});
          });
        }
      }
      function refreshReviewManagement(reviews){
        while(management.children.length>1)management.lastElementChild.remove();
        // Learned preferences panel already lives independently in the dialog.
        if(!reviews.length)management.append(el('p','No chatbot reviews for this verified account.'));
        for(const r of reviews.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).slice(0,100))management.append(button(`${r.rating||'—'}/5 · ${r.name||r.id}`,()=>{close();DS.openPrivateReview?.({...r,kind:'chatbot'});}));
      }
      let emptyRetryTimer=0, emptyRetries=0;const topicPages=new Map();
      const textChecked=new Set(),textEvidence=new Map();
      const enrichedRows=rows=>rows.map(row=>{const next=textEvidence.get(row.id);return next&&Date.now()-next.nativeVerifiedAt<600000&&next.nativeVerifiedAt>=(row.nativeVerifiedAt||0)?{...row,...next}:row;});
      const retryEmpty=()=>{
        if(emptyRetryTimer||document.hidden||!current()||(session.lastRows?.length||0)>=18||pendingUpdate&&!session.canRefresh())return;
        if(emptyRetries>=6){const empty=results.querySelector('[data-dsq-empty]');if(empty)empty.textContent=session.candidateFailed?'Public discovery temporarily unavailable. Refresh to retry; your exclusions are unchanged.':'No eligible matches in the public pages checked. Refresh to search more; your exclusions are unchanged.';return;}
        emptyRetryTimer=setTimeout(()=>{emptyRetryTimer=0;if(!current()||document.hidden||(session.lastRows?.length||0)>=18)return;if(busy){retryEmpty();return;}emptyRetries++;void refreshRows(true,true);},Math.min(30000,5000+emptyRetries*4000));
      };
      const refreshRows=async(force=false,refill=false)=>{
        if(busy||!current())return;busy=true;setStatus('Refreshing public candidate sample…');
        try{
          const candidateAt=performance.now();let extra=[],successful=false;try{extra=await autoPublicSample(force);successful=true;}catch{}
          const p=profile(),e=mergedScannerEvidence(),cov=data.dsFavoritesCoverageV1?.accountKey===a.favoritesKey&&!data.dsFavoritesCoverageV1.partial?data.dsFavoritesCoverageV1:null;
          const model=deriveTaste(historicalRows(reviewRows(data[reviewKey]),cov,e.favorites,p,e.usage,e.collections,e.metadata),p);
          const selectedTopic=category.startsWith('topic:')?category.slice(6).split(':').slice(1).join(':'):null;
          const nativeTopics=nativeListingRefinements().filter(([k,v])=>/\[refinementList\]\[tags\](?:\[\d+\])?$/i.test(k)&&!v.startsWith('-')).map(([,v])=>norm(v));
          const topics=[...new Set([selectedTopic,...nativeTopics,...terms(p.interests),...tagTerms(p.preferredTags),...Object.entries(explicitTraits(p)).filter(([,v])=>v==='prefer').map(([k])=>k),...[...model.taste].filter(([k,v])=>v>0&&/^(tag|text):/.test(k)&&!broadTags.has(k.slice(4))&&(k.startsWith('tag:')||(model.positiveEvidence.get(k)||0)>=2)).sort((a,b)=>b[1]-a[1]).map(([k])=>k.split(':').slice(1).join(':'))])].filter(t=>typeof t==='string'&&t.length<=80&&/^\p{L}[\p{L}\p{N} ]*$/u.test(t)).slice(0,4);
          if(p.catalogTopics===true&&topics.length){try{const signature=JSON.stringify(topics),page=topicPages.get(signature)||1,found=await publicCandidates(topics,page);extra=mergePersonalCandidates(extra,found);topicPages.set(signature,found.length?page%8+1:1);if(topicPages.size>20)topicPages.delete(topicPages.keys().next().value);successful=true;}catch{}}
          if(p.archiveTopics===true&&DS.state.settings.personalForYouArchiveEnabled===true&&topics.length&&emptyRetries%3!==2){try{const r=await archivePublicCandidates('keyword',topics[emptyRetries%topics.length],'relevant');if(r?.ok){successful=true;archiveRows=mergePersonalCandidates(archiveRows,r.candidates||[]);for(const id of r.suppressedIds||[])if(validBot(id))suppressedPublicIds.add(id);}}catch{}}
          // Generic public discovery sends no profile terms; use it only
          // after Archive itself has been enabled. Topic queries remain opt-in.
          const datePool=({'recent-created':'recently-created','recent-published':'recently-published','recent-changed':'recently-changed','recent-effective-changed':'recently-effective-changed'})[category];
          if(DS.state.settings.personalForYouArchiveEnabled===true&&(datePool||!p.archiveTopics||!topics.length||emptyRetries%3===2)){
            try{const r=await archivePublicCandidates('all','all',datePool||(emptyRetries%3===2?'lesser-known':'relevant'));if(r?.ok){successful=true;archiveRows=mergePersonalCandidates(archiveRows,r.candidates||[]);for(const id of r.suppressedIds||[])if(validBot(id))suppressedPublicIds.add(id);}}catch{}
          }
          // Recheck only candidates rejected for missing current public evidence,
          // independently of the private scanner. Historical Archive text is not
          // proof that current blocking rules are satisfied.
          extra=enrichedRows(extra);nativeRows=enrichedRows(nativeRows);archiveRows=enrichedRows(archiveRows);
          const missing=mergePersonalCandidates(mergePersonalCandidates(nativeRows,extra),archiveRows).filter(row=>!textChecked.has(row.id)&&['missingText','missingTags','missingCreator','missingNsfw'].includes(DS.personalCandidateRejection?.(row))).slice(0,20);
          if(missing.length&&current()){
            const at=performance.now(),enriched=await enrichPublicCandidates(missing.map(r=>r.id));
            if(enriched!==null){
              for(const row of missing)textChecked.add(row.id);
              for(const r of enriched)if(validBot(r.id)&&Number.isFinite(r.nativeVerifiedAt))textEvidence.set(r.id,r);
              extra=enrichedRows(extra);nativeRows=enrichedRows(nativeRows);archiveRows=enrichedRows(archiveRows);
            }
            DS.trace?.('shared-scanner').event('scanner-candidate-end',{scannerSchema:1,runOrdinal:session.ordinal,task:'candidate-discovery',durationMs:Math.round(performance.now()-at),candidates:missing.length,uniqueBots:enriched?.length||0,outcome:enriched===null?'failed':'ok'});
          }
          session.candidateFailed=!successful;
          DS.trace?.('shared-scanner').event('scanner-candidate-end',{scannerSchema:1,runOrdinal:session.ordinal,task:'candidate-discovery',durationMs:Math.round(performance.now()-candidateAt),candidates:extra.length+archiveRows.length,uniqueBots:new Set([...extra,...archiveRows].map(r=>r.id)).size,outcome:successful?'ok':'failed'});
          if(!current())return;
          const verified=await personalAccount(true);
          if(!current())return;if(verified.key!==a.key){if(personalSession===session)removePersonalListing();return;}
          // Reload verified account data on explicit refresh, including newly scanned history.
          const next=await DS.storageGet([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey,rpKey],{strict:true});
          if(!current())return;
          data=next;store=preferenceStore(data[key]);original=JSON.stringify(data[key]??null);
          nativeRows=mergePersonalCandidates(nativeRows,extra);
          setStatus(successful?'Personalized locally · '+store.profiles[store.selected].name:'Public discovery unavailable; existing data retained.');
        }catch(e){session.candidateFailed=true;if(!current())return;setStatus(nativeRows.length?'Public sample unavailable; using the previous public sample.':'Public sample unavailable; waiting for a new public catalog sample.');}
        finally{busy=false;}
        if(current()){if(force&&!refill||!session.lastRows?.length||refill&&session.canRefresh()){pendingUpdate=false;applyNew.hidden=true;try{if(activePersonal===dialog)controlsRender();render(refill);retryEmpty();}catch(e){setStatus('Recommendation display could not refresh. Existing data retained.');}}else{pendingUpdate=true;applyNew.hidden=false;setStatus('New candidates ready. Apply when you finish browsing.');}}
      };
      session.refresh=()=>{textChecked.clear();textEvidence.clear();clearTimeout(emptyRetryTimer);emptyRetryTimer=0;emptyRetries=0;return refreshRows(true);};
      session.canRefresh=()=>{const r=section.getBoundingClientRect();return !session.lastRows?.length||r.top>=-80&&r.top<innerHeight;};
      session.rerender=()=>{
        if(!current()||busy)return;
        session.flushPending?.();if((session.lastRows?.length||0)<18)retryEmpty();
        const now=Date.now();if(now-session.lastFilterCheck<2000)return;session.lastFilterCheck=now;
        const visible=visibleNativeIds();const invalid=(session.lastRows||[]).filter(row=>visible.has(row.id)||DS.personalCandidateBlocked?.(row)||DS.state?.blockedBotIdSet?.has(row.id)||DS.state?.notInterestedBots?.ids?.includes(row.id)||row.archiveAssisted===true&&Date.now()-row.nativeVerifiedAt>600000);
        if(invalid.length){
          const ids=new Set(invalid.map(r=>r.id));
          for(const card of section.querySelectorAll('[data-dsq-personal-id]'))if(ids.has(card.dataset.dsqPersonalId))card.remove();
          session.lastRows=session.lastRows.filter(r=>!ids.has(r.id));
          if(session.canRefresh())render(true);else{pendingUpdate=true;applyNew.hidden=false;}
          retryEmpty();
        }
      };
      let updateTimer,pendingUpdate=false;
      const updateKeys=new Set([key,reviewKey,'dsFavoritesCoverageV1',idleKey,usageKey,collectionsKey,metadataKey,importedKey,rpKey]);
      const onStorage=(changes,area)=>{
        if(area!=='local'||personalSession!==session||!Object.keys(changes).some(k=>updateKeys.has(k)))return;
        pendingUpdate=true;applyNew.hidden=false;if(!session.lastRows?.length)session.flushPending?.();
      };
      session.applyPending=()=>session.flushPending(true);
      session.flushPending=(explicit=false)=>{
        if(!explicit&&session.lastRows?.length){if(pendingUpdate)applyNew.hidden=false;return;}
        if(!pendingUpdate||!current()||busy||activePersonal===dialog||(!explicit&&!session.canRefresh()))return;
        if(updateTimer)return;updateTimer=setTimeout(async()=>{
          updateTimer=null;if(!current()||busy||activePersonal===dialog||(!explicit&&!session.canRefresh()))return;pendingUpdate=false;applyNew.hidden=true;
          try{const verified=await personalAccount(true);if(!current())return;if(verified.key!==a.key){if(personalSession===session)removePersonalListing();return;}
            const next=await DS.storageGet([...updateKeys],{strict:true});if(!current()||busy){pendingUpdate=true;if(current())applyNew.hidden=false;return;}
            data=next;store=preferenceStore(data[key]);original=JSON.stringify(data[key]??null);if(activePersonal===dialog)controlsRender();render();maybeCreateProfiles();
          }catch{if(current()){pendingUpdate=true;applyNew.hidden=false;setStatus('Keeping current recommendations; new data will be applied when available.');}}
        },1000);
      };
      const onNsfwChange=e=>{if(e.target?.matches?.('[data-testid="NsfwToggle-Input"]')){session.lastFilterCheck=0;render(true);retryEmpty();}};
      document.addEventListener('change',onNsfwChange,true);
      const onScroll=()=>session.flushPending?.();window.addEventListener('scroll',onScroll,{passive:true,capture:true});
      const mirror=typeof MutationObserver==='function'?new MutationObserver(()=>{dialogStatus.textContent=status.textContent;}):null;
      mirror?.observe(status,{childList:true,characterData:true,subtree:true});
      globalThis.chrome?.storage?.onChanged?.addListener(onStorage);
      void refreshAuto().then(()=>autoReconcile());autoTimer=setInterval(()=>{if(current())void autoReconcile();},60000);
      session.dispose=()=>{document.removeEventListener?.('change',onNsfwChange,true);window.removeEventListener('scroll',onScroll,true);clearTimeout(updateTimer);clearTimeout(emptyRetryTimer);clearInterval(autoTimer);mirror?.disconnect();globalThis.chrome?.storage?.onChanged?.removeListener(onStorage);};
      session.refreshPreferences=()=>{controlsRender();render();};controlsRender();render();session.initialized=true;preferences.disabled=false;setStatus('Personalized locally · '+store.profiles[store.selected].name);
      maybeCreateProfiles();void refreshRows(false);
    }catch(e){session.initialized=false;session.dispose?.();if(current())setStatus((session.accountReady?'Recommendation initialization failed. ':'Waiting for a verified SpicyChat session. ')+String(e.message||e).slice(0,180));}finally{if(!session.initialized)session.retryAt=Date.now()+15000;}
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
    if(document.hidden)return;
    const wanted=personalEnabled()&&((mode==='both'&&(home||recommended))||(mode==='home'&&home)||(mode==='recommendations'&&recommended));
    if(!wanted){removePersonalListing();return;}
    const grid=personalSession?.grid?.isConnected&&personalSession.route===location.href&&personalSession.grid.querySelector('[data-testid="CharacterCard"]')?personalSession.grid:personalListingGrid();
    if(!grid?.parentElement)return;
    if(personalSession&&personalSession.route===location.href&&personalSession.archive===settings.personalForYouArchiveEnabled&&personalSession.section){
      if(!personalSession.section.isConnected||personalSession.grid!==grid){grid.parentElement.insertBefore(personalSession.section,grid);personalSession.grid=grid;}
      if(personalSession.retryAt&&Date.now()>=personalSession.retryAt&&document.documentElement?.getAttribute('data-ds-card-token-main-auth')==='1'){removePersonalListing();}
      else{personalSession.rerender?.();return;}
    }
    removePersonalListing();
    const section=document.createElement('section');section.id='ds-personal-for-you-listing';section.dataset.dsOwned='1';section.dataset.dsRecommendationHelper='1';section.setAttribute('aria-label','QoL For You recommendations');section.style.cssText='width:100%;min-width:0;margin:0 0 18px;box-sizing:border-box';
    grid.parentElement.insertBefore(section,grid);
    const session={section,grid,route:location.href,archive:settings.personalForYouArchiveEnabled,lastFilterCheck:0,ordinal:++personalOrdinal,startedAt:Date.now()};personalSession=session;
    DS.trace?.('shared-scanner').event('scanner-run-start',{scannerSchema:1,runOrdinal:session.ordinal,mode:'quick'});void startPersonalSession(session);
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&personalEnabled()){if(personalSession)personalSession.owner=DS.foregroundWorkToken?.();ensurePersonalToolbar();}});
  window.addEventListener('focus',()=>void DS.maybeSyncPrivateForYou?.());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void DS.maybeSyncPrivateForYou?.();});
  window.addEventListener('ds-qol-card-token-auth-captured-v1',()=>{if(personalSession?.retryAt&&Date.now()>=personalSession.retryAt)ensurePersonalToolbar();});
  window.addEventListener('ds-qol-private-session-changed-v1',()=>{if(personalSession){removePersonalListing();if(!document.hidden)setTimeout(()=>ensurePersonalToolbar(),0);}});

  let lastHelperPass=null;
  DS.applyRecommendationHelpers = async function applyRecommendationHelpers() {
    ensurePersonalToolbar();
    const settings = DS.state?.settings || {};
    await captureOwnHandles();
    if (!settings.enabled || !settings.enableRecommendationHelpers) {
      if (DS.state.recommendationHelpersWasActive){removeUi();DS.applyCardHiding?.();}lastHelperPass=null;
      DS.state.recommendationHelpersWasActive = false;
      return;
    }
    DS.state.recommendationHelpersWasActive = true;
    await loadOwnHandles();
    // The native inventory is synchronous; share it across the three UI steps.
    if (!DS.state?.settings?.enabled || !DS.state.settings.enableRecommendationHelpers) return;
    const entries = DS.collectCards?.() || [];
    const revision=DS.state.domRevision,signature=JSON.stringify([location.href,DS.state.cardFilterStateRevision,settings.recommendationSessionHideButtons,settings.recommendationRandomButton,settings.recommendationPreferredTags,settings.recommendationPreferFavoriteCreators,settings.recommendationShowReasonBadges]);
    if(lastHelperPass?.entries===entries&&lastHelperPass.revision===revision&&lastHelperPass.signature===signature&&Date.now()-lastHelperPass.at<12000)return;
    lastHelperPass={entries,revision,signature,at:Date.now()};
    const lookup = DS.createRecommendationFilterLookup();
    addSessionButtons(entries);
    ensureRandomToolbar(entries);
    applyPreferenceDecorations(entries, lookup);
  };

  DS.removeRecommendationHelpers = function removeRecommendationHelpers() {
    lastHelperPass=null;removePersonalListing();
    removeUi();
    DS.state.recommendationHelpersWasActive = false;
  };
})();

}
