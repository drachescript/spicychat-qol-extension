// The same owned file is loaded in the page world only on explicit voice use.
// It can observe detached Audio objects, which never bubble events to document.
if (document.currentScript?.id === "ds-qol-voice-media-bridge-v1") {
(() => {
  "use strict";
  if (window.__dsQolVoiceMediaBridgeV1) return;
  window.__dsQolVoiceMediaBridgeV1 = true;
  const COMMAND = 'ds-qol-voice-media-command-v1', REPORT = 'ds-qol-voice-media-report-v1';
  const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const prototype = HTMLMediaElement.prototype;
  let config = null, element = null, original = null, previousPlay = null, wrapper = null, lastUpdate = 0;
  const events = ['playing','pause','ended','error','timeupdate','durationchange','seeked','volumechange'];
  const path = () => location.pathname.replace(/\/+$/, '');
  function nativeId(el) {
    try {
      if (!(el instanceof HTMLAudioElement)) return '';
      const u = new URL(el.src || el.currentSrc);
      if (u.protocol !== 'https:' || u.hostname !== 'd1g1gqf748r8r6.cloudfront.net' || u.port || u.username || u.password) return '';
      const m = u.pathname.match(/^\/voices\/messages\/([a-f0-9-]+)\.wav$/i);
      return m && UUID.test(m[1]) ? m[1].toLowerCase() : '';
    } catch { return ''; }
  }
  function eligible(el) {
    if (!config?.id || config.route !== path() || nativeId(el) !== config.id) return false;
    const row = document.getElementById('message-' + config.id);
    return !!row?.closest('[data-testid="ChatMessageList"]') && !!row.querySelector('button[data-testid="ReplyActionRow-VoiceButton"],button[aria-label="Volume2-button"],button[data-testid="ChatBar-ListenButton"]') && !row.querySelector('[data-chat-bubble-side="user"],[data-chat-side="user"]');
  }
  function report(type) {
    if (!element || !config?.id || !eligible(element)) return;
    const finite = n => Number.isFinite(n) ? Math.max(0,n) : null;
    try { window.dispatchEvent(new CustomEvent(REPORT,{detail:JSON.stringify({type,id:config.id,paused:element.paused,ended:element.ended,duration:finite(element.duration),time:finite(element.currentTime),seekable:element.seekable.length>0})})); } catch {}
  }
  function apply() {
    if (!element || !eligible(element)) return;
    try {
      if(element.volume !== config.volume) element.volume = config.volume;
      if(element.muted !== config.muted) element.muted = config.muted;
      if(element.playbackRate !== config.speed) element.playbackRate = config.speed;
    } catch {}
  }
  function release() {
    const old = element, saved = original; element = null; original = null;
    if (!old) return;
    for (const e of events) old.removeEventListener(e, onMedia);
    // Never restore old voice preferences onto an element repurposed for other media.
    if(saved && nativeId(old) === saved.id) try { old.volume=saved.volume;old.muted=saved.muted;old.playbackRate=saved.speed; } catch {}
  }
  function onMedia(e) {
    if(e.target!==element || !eligible(element)) { if(e.target===element)release();return; }
    if(e.type==='volumechange') { apply();return; }
    if(e.type==='timeupdate') { const now=Date.now();if(now-lastUpdate<250)return;lastUpdate=now; }
    report(e.type);
  }
  function bind(el) {
    if(element!==el) { release();element=el;original={id:nativeId(el),volume:el.volume,muted:el.muted,speed:el.playbackRate};for(const e of events)el.addEventListener(e,onMedia); }
    apply();report('bound');
  }
  function install() {
    if(wrapper) return;
    previousPlay=prototype.play;
    wrapper=function(...args) {
      const match=eligible(this);
      if(match) { try { bind(this); } catch {} }
      const result=Reflect.apply(previousPlay,this,args);
      if(match) { const target=this;report('start');if(result?.then)result.then(()=>{},()=>{if(element===target)report('error');}); }
      return result;
    };
    try { prototype.play=wrapper; } catch { wrapper=null;previousPlay=null; }
  }
  function disable() {
    // A route may have changed before the isolated controller can send Stop.
    // Stop only the previously bound, still-matching voice object, not other audio.
    if(element && original && nativeId(element)===original.id)try{element.pause();}catch{}
    release();config=null;
    if(wrapper && prototype.play===wrapper) { try { prototype.play=previousPlay;wrapper=null;previousPlay=null; } catch {} }
    // If a later wrapper owns the prototype, our existing wrapper remains dormant.
  }
  window.addEventListener(COMMAND,e=>{
    if(typeof e.detail!=='string'||e.detail.length>1200)return;
    let c;try{c=JSON.parse(e.detail);}catch{return;}
    if(c?.action==='configure') {
      if(c.enabled!==true || c.route!==path() || !/(?:^|\/)chat\//.test(c.route)) { disable();return; }
      if((c.id!=='' && !UUID.test(c.id)) || !Number.isFinite(c.volume) || !Number.isFinite(c.speed))return;
      if(config?.id!==c.id||config?.route!==c.route)release();
      config={route:c.route,id:c.id,volume:Math.max(0,Math.min(1,c.volume)),muted:c.muted===true,speed:Math.max(.5,Math.min(2,c.speed))};install();apply();return;
    }
    if(!element||!eligible(element)||c?.id!==config.id)return;
    try {
      if(c.action==='pause'){element.pause();report('pause');}
      else if(c.action==='play'){const result=element.play();result?.catch?.(()=>report('error'));}
      else if(c.action==='seek'&&Number.isFinite(c.fraction)&&Number.isFinite(element.duration)&&element.seekable.length){element.currentTime=Math.max(0,Math.min(1,c.fraction))*element.duration;report('seeked');}
    } catch { report('error'); }
  });
  window.addEventListener('pagehide',disable);
  window.dispatchEvent(new CustomEvent(REPORT,{detail:JSON.stringify({type:'ready'})}));
})();
} else // Native voice controller. No audio URL synthesis or entitlement bypass.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const ENABLE = "ds-qol-auto-voice-enabled", CONTROLS = "ds-qol-voice-controls", PREF = "ds-qol-voice-volume-v1";
  const VOICE = 'button[data-testid="ReplyActionRow-VoiceButton"],button[aria-label="Volume2-button"],button[data-testid="ChatBar-ListenButton"]';
  const ROW = '[data-testid="ChatMessageItem"][id^="message-"],div[id^="message-"]';
  const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const MAX_QUEUE = 100, MAX_SEEN = 2048, QUIET = 450, START_TIMEOUT = 12000, HEAD_TIMEOUT = 30000;
  const HOST = 'd1g1gqf748r8r6.cloudfront.net'; // observed native audio resource, not a generated URL
  const read = k => { try { return sessionStorage.getItem(k) === '1'; } catch { return false; } };
  const write = (k,v) => { try { if (v) sessionStorage.setItem(k,'1'); else sessionStorage.removeItem(k); } catch {} };
  const usable = () => DS.canStartForegroundWork() && !!DS.state?.settings?.enabled && !!DS.isSingleChatPage?.();
  const wanted = () => usable() && (read(ENABLE) || read(CONTROLS));
  const path = () => location.pathname.replace(/\/+$/, '');
  let route = '', list = null, tail = '', seedUntil = 0, observer = null, timer = null, deadline = null, headTimer = null;
  let pending = [], seen = new Set(), current = null, last = null, media = null, original = null;
  let listener = false, panel = null, ui = null, note = '', automatedClick = false, held = false;
  let remote = null, bridgeRequested = false, bridgeReady = false;
  const COMMAND='ds-qol-voice-media-command-v1', REPORT='ds-qol-voice-media-report-v1';
  const metrics={queued:0,started:0,finished:0,unobservable:0,skippedUnavailable:0};
  let prefs = {volume: 1, muted: false, speed: 1};
  function loadPrefs() { try { const p = JSON.parse(localStorage.getItem(PREF) || '{}'); prefs = {volume:Number.isFinite(p.volume)?Math.max(0,Math.min(1,p.volume)):1,muted:p.muted===true,speed:Number.isFinite(p.speed)?Math.max(.5,Math.min(2,p.speed)):1}; } catch {} }
  function storePrefs() { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch {} }
  function rowId(row) { const id = String(row?.id || '').replace(/^message-/,''); return UUID.test(id)?id.toLowerCase():''; }
  function findRow(id) { const row = document.getElementById('message-'+id); return row && list?.contains(row) && row.matches(ROW) ? row : null; }
  function voice(row) { return row?.querySelector(VOICE) || null; }
  function rows() { return list ? Array.from(list.children).filter(r => r.matches(ROW) && rowId(r)) : []; }
  function currentList() { return document.querySelector('[data-testid="ChatMessageList"]'); }
  function lastRow() { for(let r=list?.lastElementChild;r;r=r.previousElementSibling){if(r.matches(ROW)&&rowId(r))return r;}return null; }
  function state(button) {
    if (!button || button.disabled || button.getAttribute('aria-disabled')==='true') return 'unknown';
    const label = String(button.getAttribute('aria-label') || '').trim().toLowerCase();
    // Inspector observed this exact SVG replacement while the stable native
    // voice button remained mounted. A stop control is evidence of native
    // activity, not proof that audible sound has already started.
    if (button.matches('[data-testid="ReplyActionRow-VoiceButton"]') && button.querySelector('svg.lucide-circle-stop')) return 'active';
    if (label === 'listen' || label === 'volume2-button') return 'idle';
    // Only explicit action labels, never an arbitrary icon/class or absence of a button.
    if (/^(stop|stop listening|stop playback|stop audio|pause|pause playback|pause listening)$/.test(label)) return 'active';
    if (/^(resume|resume playback|resume listening)$/.test(label)) return 'paused';
    return 'unknown';
  }
  function mark(id) { if (!id || seen.has(id)) return; seen.add(id); if (seen.size>MAX_SEEN) seen.delete(seen.values().next().value); }
  function fingerprint(row) { const body=row?.querySelector('[data-testid="ChatBubble-Content"]'); if(!body)return ''; const t=body.textContent||''; let h=2166136261; for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);return `${t.length}:${h>>>0}`; }
  function validVoiceRow(row) { return !!row && !row.querySelector('[data-chat-bubble-side="user"],[data-chat-side="user"]') && !!voice(row); }
  function candidateRow(row) {
    if (!row || row.querySelector('[data-chat-bubble-side="user"],[data-chat-side="user"]')) return false;
    if (row.querySelector('img[data-testid="ChatBubbleImage-Image"]') && !row.querySelector('[data-testid="ChatMessageContentV2"]')) return false;
    return !!voice(row) || !!row.querySelector('[data-chat-bubble-side="bot"],[data-chat-side="bot"]');
  }
  function observeList(next) {
    if (list===next && observer) return;
    observer?.disconnect(); observer=null; list=next;
    if (!list) return;
    observer=new MutationObserver(changes=>{
      // The existing QoL scheduler may sleep in hidden tabs. Only watch the native
      // message list while this feature is active, and coalesce relevant changes.
      if (!wanted() || path()!==route) { teardown(); return; }
      if(changes.some(m=>m.type==='attributes' ? (m.target.matches?.(VOICE) || (m.target.matches?.('svg') && m.target.closest?.(VOICE))) :
        (m.target===list || m.target.closest?.(ROW)) && !m.target.closest?.('[data-ds-owned="1"],.ds-message-quick-actions'))) schedule();
    });
    observer.observe(list,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-label','aria-disabled','disabled','class']});
  }
  function clearDeadline(){clearTimeout(deadline);deadline=null;}
  function mediaId(el) { try { if (!(el instanceof HTMLMediaElement))return ''; const u=new URL(el.src||el.currentSrc); if(u.protocol!=='https:'||u.hostname!==HOST||u.username||u.password)return ''; const m=u.pathname.match(/^\/voices\/messages\/([a-f0-9-]+)\.wav$/i); return m&&UUID.test(m[1])?m[1].toLowerCase():''; } catch{return '';} }
  const mediaEvents=['playing','pause','ended','error','timeupdate','durationchange','seeked'];
  function bridgeSend(action,extra={}) { try { window.dispatchEvent(new CustomEvent(COMMAND,{detail:JSON.stringify({action,id:current?.id||'',...extra})})); } catch {} }
  function syncBridge(enabled=wanted()) { if(bridgeReady)bridgeSend('configure',{enabled,route,...prefs}); }
  function ensureBridge(){
    if(bridgeReady){syncBridge();return;}
    if(bridgeRequested)return;
    let url=globalThis.DSQBrowserApiCompat?.extensionUrl?.('content/auto-voice.js');
    if(!url)try{url=globalThis.chrome?.runtime?.getURL?.('content/auto-voice.js');}catch{}
    if(!url)try{url=globalThis.browser?.runtime?.getURL?.('content/auto-voice.js');}catch{}
    if(!url)return;
    bridgeRequested=true;const script=document.createElement('script');script.id='ds-qol-voice-media-bridge-v1';script.src=url;script.async=false;
    script.onload=()=>{script.remove();bridgeReady=true;syncBridge();};script.onerror=()=>{bridgeRequested=false;script.remove();};
    try{(document.documentElement||document.head).appendChild(script);}catch{bridgeRequested=false;}
  }
  function detachMedia(restore=true) { if(media){ for(const e of mediaEvents)media.removeEventListener(e,onMedia); if(restore&&original&&mediaId(media)===original.id){try{media.volume=original.volume;media.muted=original.muted;media.playbackRate=original.speed;}catch{}} } media=null;original=null;remote=null; }
  function applyPrefs(){ syncBridge();if(!media||mediaId(media)!==current?.id)return; try{media.volume=prefs.volume;media.muted=prefs.muted;media.playbackRate=prefs.speed;}catch{} }
  function bindMedia(el){ if(remote||!current || mediaId(el)!==current.id)return false; if(media!==el){detachMedia();media=el;original={id:current.id,volume:el.volume,muted:el.muted,speed:el.playbackRate};for(const e of mediaEvents)el.addEventListener(e,onMedia);}applyPrefs();return true; }
  function activeMedia(){return remote||media;}
  function finish(reason){ if(current){metrics.finished++;const r=findRow(current.id);if(r&&fingerprint(r)===current.stamp)last={id:current.id,stamp:current.stamp};} clearDeadline();detachMedia();current=null;syncBridge();held=false;note=reason;schedule();render(); }
  function playbackEvent(type){const m=activeMedia();if(!current||!m)return;
    if(type==='playing'||(type==='start'&&!m.paused)){current.proven=true;held=false;clearDeadline();note='Playing';}
    else if(type==='ended'){if(current.stopping){schedule();}else{finish('Reply finished');return;}}
    else if(type==='error'){held=true;note='Native audio error · queue held';clearDeadline();}
    else if(type==='pause'&&!m.ended){held=true;note=current.stopping?'Waiting for native stop':current.userPaused?'Paused · resume to continue':'Paused or interrupted by SpicyChat';}
    if(type==='pause'||type==='ended'||type==='error')schedule();render();
  }
  function onBridge(e){
    if(typeof e.detail!=='string'||e.detail.length>1200)return;let r;try{r=JSON.parse(e.detail);}catch{return;}
    if(r?.type==='ready'){bridgeReady=true;syncBridge();return;}
    if(!wanted()||path()!==route||!current||r?.id!==current.id||typeof r.paused!=='boolean'||typeof r.ended!=='boolean'||typeof r.seekable!=='boolean'||!['bound','start','playing','pause','ended','error','timeupdate','durationchange','seeked'].includes(r.type))return;
    if(media)detachMedia(false);remote={paused:r.paused,ended:r.ended,duration:Number.isFinite(r.duration)?r.duration:NaN,currentTime:Number.isFinite(r.time)?r.time:0,seekable:{length:r.seekable?1:0}};
    playbackEvent(r.type);
  }
  function onMedia(e){ if(!current||e.target!==media||path()!==route||!wanted())return;playbackEvent(e.type); }
  function onPlay(e){ if(!wanted()||path()!==route)return;const id=mediaId(e.target); if(!id||!validVoiceRow(findRow(id)))return; if(!current||current.id!==id){clearDeadline();detachMedia();pending=pending.filter(x=>x.id!==id);mark(id);current={id,stamp:fingerprint(findRow(id)),proven:false,manual:true};syncBridge();} if(bindMedia(e.target)){current.proven=true;held=false;clearDeadline();note='Playing';render();} }
  function armDeadline(){clearDeadline();deadline=setTimeout(()=>{deadline=null;if(current&&!current.proven){held=true;metrics.unobservable++;note='Playback not observable · queue held';render();}},START_TIMEOUT);}
  function onClick(e){const b=e.target?.closest?.(VOICE);if(!b||automatedClick||!wanted()||path()!==route)return;const r=b.closest(ROW),id=rowId(r);if(!id||!list?.contains(r))return;if(!validVoiceRow(r))return;const s=state(b);if(s==='idle'){clearDeadline();detachMedia();pending=pending.filter(x=>x.id!==id);mark(id);current={id,stamp:fingerprint(r),manual:true,proven:false};held=false;note='Waiting for native playback';syncBridge();armDeadline();}else if(current?.id===id&&s==='active'){pending=[];current.manualStop=true;held=true;note='Manual native stop or pause';}schedule();render();}
  function installListeners(){if(listener)return;listener=true;window.addEventListener(REPORT,onBridge);document.addEventListener('click',onClick,true);document.addEventListener('play',onPlay,true);document.addEventListener('playing',onPlay,true);window.addEventListener('pagehide',onLeave);window.addEventListener('popstate',onNavigate);document.addEventListener('visibilitychange',onNavigate);}
  function removeListeners(){if(!listener)return;listener=false;window.removeEventListener(REPORT,onBridge);document.removeEventListener('click',onClick,true);document.removeEventListener('play',onPlay,true);document.removeEventListener('playing',onPlay,true);window.removeEventListener('pagehide',onLeave);window.removeEventListener('popstate',onNavigate);document.removeEventListener('visibilitychange',onNavigate);}
  function onLeave(){teardown();}
  function onNavigate(){if(path()!==route||!wanted())teardown();if(wanted())DS.applyAutoVoice?.();}
  function stopNative(){
    if(!current)return true;clearDeadline();const b=voice(findRow(current.id)),m=activeMedia();
    if(m&&!m.paused){try{if(remote)bridgeSend('pause');else media.pause();}catch{}}
    if(state(b)==='active' && (b.querySelector('svg.lucide-circle-stop') || /^(stop|stop listening|stop playback|stop audio)$/i.test(b.getAttribute('aria-label')||''))){current.proven=true;try{automatedClick=true;b.click();}catch{return false;}finally{automatedClick=false;}}
    const now=activeMedia();return state(b)==='idle' && (now ? now.paused||now.ended : current.proven);
  }
  function nextLoaded(id){for(let r=findRow(id)?.nextElementSibling;r;r=r.nextElementSibling){if(validVoiceRow(r)&&state(voice(r))==='idle'){const next=rowId(r),stamp=fingerprint(r);if(next&&stamp)return {id:next,stamp,queuedAt:Date.now(),manual:true};}}return null;}
  function requestStop(skip){
    if(skip){const from=current?.id||last?.id;if(!pending.length&&from){const next=nextLoaded(from);if(next){pending.push(next);mark(next.id);}}if(pending.length)pending[0].manual=true;}
    else pending=[];
    if(!current){held=false;note=skip?(pending.length?'Advancing to next reply':'No next loaded reply'):'Stopped';schedule();render();return;}
    current.stopping=true;current.manualStop=true;held=true;
    if(stopNative())finish(skip?'Skipped':'Stopped');else{note='Waiting for native stop confirmation';schedule();render();}
  }
  function teardown(){clearTimeout(timer);timer=null;clearTimeout(headTimer);headTimer=null;clearDeadline();stopNative();detachMedia();current=null;syncBridge(false);last=null;pending=[];seen.clear();tail='';route='';seedUntil=0;held=false;observer?.disconnect();observer=null;list=null;removeListeners();panel?.remove();panel=null;ui=null;}
  function schedule(){if(timer||!wanted())return;timer=setTimeout(()=>{timer=null;tick();},QUIET);}
  function seed(all){for(const r of all)mark(rowId(r));tail=rowId(all.at(-1));}
  function tick(){if(!wanted()||path()!==route){teardown();return;}const next=currentList();if(next!==list){observeList(next);tail='';seedUntil=Date.now()+900;}const newest=lastRow();if(!newest){pending=[];tail='';render();return;}
    const now=Date.now();if(!tail||now<seedUntil){seed(rows());if(!current){render();return;}}
    const anchor=findRow(tail);
    if(!anchor){ // Virtualization, regeneration or a wholesale replacement: fail closed.
      pending=pending.filter(x=>!!findRow(x.id));seed(rows());
    }else if(tail!==rowId(newest)){
      for(let r=anchor.nextElementSibling;r;r=r.nextElementSibling){if(!r.matches(ROW))continue;const id=rowId(r);if(!id)continue;if(!seen.has(id)&&read(ENABLE)&&pending.length<MAX_QUEUE&&candidateRow(r)){pending.push({id,stamp:null,queuedAt:now});metrics.queued++;}mark(id);}
      tail=rowId(newest);
    }
    pending=pending.filter(x=>{const r=findRow(x.id);if(!r)return false;if(x.stamp&&fingerprint(r)!==x.stamp)return false;return true;});
    if(current){const r=findRow(current.id),s=state(voice(r)),m=activeMedia();if(current.stopping){if(s==='idle'&&(m?m.paused||m.ended:current.proven)){finish('Native playback stopped');return;}held=true;note='Waiting for native stop confirmation';render();return;}if(!r||fingerprint(r)!==current.stamp){if(stopNative())finish('Reply changed or removed');else{held=true;note='Reply changed · native playback unconfirmed';}}
      else if(s==='active'){current.proven=true;clearDeadline();if(!held)note='Native playback active';}
      else if(s==='idle'&&current.proven&&(!m||m.paused||m.ended)&&(current.manualStop||!held||(m&&!current.userPaused))){finish('Native playback ended or stopped');return;}
      else if(current.userPaused&&m&&!m.ended&&m.paused){held=true;note='Paused · resume to continue';render();return;}
      else if(s==='paused'){held=true;note='Native playback paused';}
    }
    // Avoid starting an automatic reply if another observable native voice is active.
    clearTimeout(headTimer);headTimer=null;
    if(!current&&!held&&pending.length&&(read(ENABLE)||pending[0].manual)){const p=pending[0],r=findRow(p.id),b=voice(r);
      if(!validVoiceRow(r)||state(b)!=='idle'){
        const remaining=HEAD_TIMEOUT-(now-p.queuedAt);
        if(remaining<=0){pending.shift();metrics.skippedUnavailable++;note='Skipped unavailable native voice';schedule();}
        else{headTimer=setTimeout(()=>{headTimer=null;schedule();},remaining);note='Waiting for native Listen control';}
        render();return;
      }
      if(validVoiceRow(r)&&state(b)==='idle'&&!document.querySelector('[data-testid="ChatPage"] button[aria-label*="stop generating" i],[data-testid="ChatPage"] button[aria-label*="cancel generation" i]')){
        const other=list.querySelector('button[data-testid="ReplyActionRow-VoiceButton"][aria-label="Stop"],button[data-testid="ReplyActionRow-VoiceButton"][aria-label="Pause"],button[data-testid="ReplyActionRow-VoiceButton"][aria-label="Stop listening"]');
        if(other || Array.from(list.querySelectorAll(VOICE)).some(b=>state(b)==='active'||state(b)==='paused')){note='Waiting for native voice';render();return;}
        const stamp=fingerprint(r);if(!stamp){render();return;}if(p.stamp===null){p.stamp=stamp;schedule();render();return;}
        pending.shift();metrics.started++;current={id:p.id,stamp,proven:false,manual:false};note='Waiting for native playback';syncBridge();armDeadline();try{automatedClick=true;b.click();}catch{held=true;note='Native Listen failed · queue held';}finally{automatedClick=false;}
      }}render();
  }
  function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;}
  function mount(){if(panel?.isConnected)return;panel=document.createElement('details');panel.id='ds-qol-voice-player';panel.dataset.dsOwned='1';panel.style.cssText='position:fixed;bottom:85px;right:12px;z-index:1001;background:#20242b;color:#fff;border:1px solid #64748b;border-radius:10px;padding:8px;max-width:min(320px,calc(100vw - 24px));font:13px system-ui;box-shadow:0 3px 12px #0006';const summary=document.createElement('summary');summary.textContent='Voice controls';summary.style.cursor='pointer';panel.append(summary);const status=document.createElement('div');status.setAttribute('role','status');status.style.margin='8px 0';panel.append(status);const vol=document.createElement('input');vol.type='range';vol.min='0';vol.max='100';vol.setAttribute('aria-label','TTS volume');vol.value=String(Math.round(prefs.volume*100));vol.addEventListener('input',()=>{prefs.volume=Number(vol.value)/100;applyPrefs();});vol.addEventListener('change',storePrefs);const vl=document.createElement('label');vl.textContent='Volume ';vl.append(vol);panel.append(vl);const mute=button('Mute',()=>{prefs.muted=!prefs.muted;applyPrefs();storePrefs();render();});panel.append(mute);const controls=document.createElement('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:4px;margin-top:6px';const toggle=button('Auto voice',()=>DS.setAutoVoiceEnabled(!read(ENABLE)));const pause=button('Pause / resume',()=>{const m=activeMedia();if(!m||!current)return;if(m.paused){current.userPaused=false;if(remote)bridgeSend('play');else media.play().catch(()=>{note='Browser blocked playback';render();});}else{current.userPaused=true;if(remote)bridgeSend('pause');else media.pause();}});const stop=button('Stop',()=>requestStop(false));const skip=button('Skip',()=>requestStop(true));const clear=button('Clear queue',()=>{pending=[];render();});const replay=button('Replay last',()=>{if(current||!last)return;const r=findRow(last.id);if(fingerprint(r)!==last.stamp||state(voice(r))!=='idle')return;held=false;current={...last,proven:false,manual:true};syncBridge();armDeadline();try{automatedClick=true;voice(r).click();}finally{automatedClick=false;}render();});const close=button('Close controls',()=>{write(CONTROLS,false);DS.setAutoVoiceEnabled(false);teardown();});controls.append(toggle,pause,stop,skip,clear,replay,close);panel.append(controls);const seek=document.createElement('input');seek.type='range';seek.min='0';seek.max='1000';seek.value='0';seek.setAttribute('aria-label','Voice playback position');seek.addEventListener('change',()=>{const m=activeMedia();if(m&&Number.isFinite(m.duration)&&m.seekable.length){if(remote)bridgeSend('seek',{fraction:Number(seek.value)/1000});else media.currentTime=Number(seek.value)/1000*m.duration;}});const speed=document.createElement('select');speed.setAttribute('aria-label','Voice playback speed');for(const n of [.5,.75,1,1.25,1.5,2]){const o=document.createElement('option');o.value=String(n);o.textContent=n+'×';speed.append(o);}speed.value=String(prefs.speed);speed.addEventListener('change',()=>{prefs.speed=Number(speed.value);applyPrefs();storePrefs();});panel.append(seek,speed);const hint=document.createElement('small');hint.style.display='block';hint.textContent='Experimental: voice controls work with matching native audio when detected, including detached audio. Skip advances the queue or the next loaded reply. Native interruptions may still stop playback.';panel.append(hint);document.body.append(panel);ui={summary,status,vol,mute,toggle,pause,stop,skip,clear,replay,seek,speed};}
  function setText(el,value){if(el.textContent!==value)el.textContent=value;}
  function render(){if(!ui)return;const m=activeMedia();setText(ui.summary,`Voice · ${pending.length} queued${read(ENABLE)?' · Auto':''}`);setText(ui.status,(note||'Ready for new replies')+(current&&!m?' · volume not connected':''));setText(ui.toggle,read(ENABLE)?'Auto: On':'Auto: Off');setText(ui.mute,prefs.muted?'Unmute':'Mute');ui.pause.disabled=!m||m.ended;setText(ui.pause,m?.paused&&!m.ended?'Resume':'Pause');ui.skip.disabled=!(pending.length||current||last);ui.stop.disabled=!current&&!pending.length;ui.replay.disabled=!!current||!last;ui.clear.disabled=!pending.length;ui.seek.disabled=!(m&&Number.isFinite(m.duration)&&m.duration>0&&m.seekable.length);if(m&&Number.isFinite(m.duration)&&m.duration>0)ui.seek.value=String(Math.round(m.currentTime/m.duration*1000));ui.speed.disabled=!m;ui.vol.title=m?'Adjust voice volume':'Saved preference · waiting for observable native audio';}
  DS.getAutoVoiceDiagnostics=()=>({...metrics,queuedNow:pending.length,active:!!current,held,mediaMode:remote?'page-world':media?'dom':'unobserved',bridgeReady});
  DS.isAutoVoiceEnabled=()=>read(ENABLE);
  DS.isVoiceControlsActive=()=>read(CONTROLS);
  DS.isNativeVoiceAvailable=()=>!!document.querySelector('[data-testid="ChatMessageList"] '+VOICE.split(',').map(x=>x.trim()).join(', [data-testid="ChatMessageList"] '));
  DS.openVoiceControls=()=>{if(!usable())return;write(CONTROLS,true);DS.applyAutoVoice();if(panel)panel.open=true;};
  DS.setAutoVoiceEnabled=enabled=>{if(enabled&&!usable())return false;write(ENABLE,!!enabled);if(enabled){write(CONTROLS,true);DS.applyAutoVoice();seed(rows());seedUntil=Date.now()+900;}else{pending=[];if(!read(CONTROLS))teardown();}DS.setQuickStatus?.(enabled?'Auto voice enabled for new replies.':'Auto voice disabled.');render();DS.updateQuickPanel?.();return !!enabled;};
  DS.toggleAutoVoice=()=>DS.setAutoVoiceEnabled(!read(ENABLE));
  DS.handleAutoVoiceRouteChange=()=>{if(route&&path()!==route)teardown();if(wanted())DS.applyAutoVoice();};
  DS.applyAutoVoice=()=>{if(!wanted()){if(route||listener)teardown();return;}if(path()!==route){teardown();route=path();loadPrefs();seedUntil=Date.now()+900;note='Ready for new replies';observeList(currentList());seed(rows());installListeners();ensureBridge();mount();}else if(currentList()!==list){observeList(currentList());seedUntil=Date.now()+900;seed(rows());}if(!panel?.isConnected)mount();schedule();render();};
})();
}
