// Native conversation image generation. No background, portrait or gallery dependency.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  'use strict';
  const DS=window.DragonScriptQoL;
  if (!DS) return;
  const ID='ds-qol-auto-image-control', PREFIX='dsQolAutoImageV1:';
  const BOX='[data-testid="ChatV2MessageBox"]', LIST='[data-testid="ChatMessageList"]';
  const IMAGE='button[data-testid="ChatV2MessageBox-ImageGenerationButton"][aria-label="generate-image"]';
  const CONTINUE='button[data-testid="ReplyActionRow-ContinueButton"][aria-label="Continue"]';
  const INPUT='[data-testid="ChatV2MessageBox-Textarea-Input"]';
  const INTERVALS=[1,3,5,10,20], SETTLE=850;
  const s={route:'',token:0,ready:false,override:null,enabled:false,every:1,global:false,last:null,seen:new Set(),count:0,pending:null,timer:0,clicking:false,status:'',forced:false,suspended:false,armed:false,saving:false};
  let panel=null, job=null, jobTimer=0, settleTimer=0, halted=false;
  const IMAGE_RESULT='[data-testid="ChatBubble-Content"] img[data-testid="ChatBubbleImage-Image"]';
  // Require an unambiguous native single-bot header for automatic spending.
  // Group chats can open their native participant picker via IMG now only.
  function singleBot(){const links=[...document.querySelectorAll('a[aria-label="chatbot-profile"]')];const ids=new Set(links.map(a=>{try{const u=new URL(a.href,location.href);return u.origin===location.origin?u.pathname.replace(/^\/[a-z]{2}(?=\/chatbot\/)/i,'').replace(/\/$/,''):'';}catch{return '';}}));return ids.size===1&&ids.has('/chatbot/'+DS.getPageState?.()?.chatId);}
  function imageEvidence(item,loadedOnly=false){const urls=new Set();for(const img of item?.querySelectorAll(IMAGE_RESULT)||[]){if(loadedOnly&&(!img.complete||!img.naturalWidth))continue;try{const u=new URL(img.currentSrc||img.getAttribute('src')||'',location.href);if(/^https?:$/.test(u.protocol)&&img.getAttribute('src'))urls.add(u.href);}catch{}}return urls;}
  function clearJob(){if(jobTimer)clearTimeout(jobTimer);if(settleTimer)clearTimeout(settleTimer);jobTimer=settleTimer=0;job=null;document.removeEventListener('load',onImageLoad,true);}
  function stopJob(reason,pause=true){const had=!!job, automatic=job?.kind==='auto';clearJob();if(pause&&had&&!automatic){halted=true;s.armed=false;clearCandidate();}if(had){s.armed=false;clearCandidate();if(reason)setStatus(reason);}}
  function onImageLoad(e){if(job&&e.target?.matches?.(IMAGE_RESULT))advanceJob();}
  function advanceJob(){
    const j=job;if(!j)return;
    const reason=blocked();
    if(reason||!singleBot()||s.token!==j.token||!j.item.isConnected||latest()!==j.item||j.item.id!==j.id){stopJob('Stopped · '+(reason||'Chat or reply changed'));return;}
    if(j.phase==='requesting'){
      const evidence=[...imageEvidence(j.item,true)].find(url=>!j.before.has(url));
      if(!evidence)return;
      j.phase='settling';j.result=evidence;
      if(settleTimer)clearTimeout(settleTimer);
      settleTimer=setTimeout(()=>{settleTimer=0;if(job!==j)return;const reason=blocked();if(reason||!singleBot()||!j.item.isConnected||latest()!==j.item||j.item.id!==j.id||!imageEvidence(j.item,true).has(j.result)){stopJob('Stopped · '+(reason||'Image no longer confirmed'));return;}
        const remaining=j.remaining-1, total=j.total, kind=j.kind;clearJob();
        if(!remaining){setStatus(kind==='queue'?`${total}/${total} images observed`:'Image observed · waiting for next reply');return;}
        if(!requestImage(j.item,remaining,total,kind)){halted=true;setStatus(`Stopped · ${total-remaining}/${total} images observed`);}
      },SETTLE);
    }
  }
  function requestImage(item,remaining,total,kind){
    if(job||!singleBot()||!item||!reply(item)||blocked()||DS.nativeGenerationActivityObserved?.())return false;
    if(kind==='queue'&&[...item.querySelectorAll(IMAGE_RESULT)].some(img=>!img.complete||!img.naturalWidth||!img.getAttribute('src')))return false;
    const j={item,id:item.id,token:s.token,before:imageEvidence(item),remaining,total,kind,phase:'requesting'};
    job=j;document.addEventListener('load',onImageLoad,true);
    // Deadline is a single cancellation timer, not a retry or poll.
    jobTimer=setTimeout(()=>{if(job===j)stopJob(j.kind==='auto'?'Image completion unconfirmed · waiting for next reply':'Stopped · image completion unconfirmed');},120000);
    if(!clickImage(item,true)){clearJob();return false;}
    setStatus(kind==='queue'?`${total-remaining}/${total} images · waiting for native image`:'Waiting for native image');
    return true;
  }
  function startQueue(count){if(!s.ready||s.saving||job||!foreground()||!Number.isInteger(count)||count<1||count>10)return;clearCandidate();s.armed=false;halted=false;if(!requestImage(latest(),count,count,'queue'))setStatus('Queue unavailable · use native IMG now for group or unverified chats');}

  function path(){return String(location.pathname||'').replace(/\/+$/,'');}
  function route(){const p=DS.getPageState?.();return p?.isSingleChatPage&&p.chatId&&p.conversationId?path():'';}
  function key(r=s.route){return PREFIX+encodeURIComponent(r);}
  function configured(){return DS.state?.settings?.enabled===true&&DS.featureBuildProfile?.isInstalled?.('auto-images')!==false&&!!route()&&!DS.isQolWorkerTab?.()&&!DS.state?.qolBackgroundWorker&&!DS.isQolPausedForTab?.();}
  function foreground(){return configured()&&!document.hidden&&DS.canStartForegroundWork?.()!==false&&document.hasFocus();}
  function nativeBox(){const boxes=document.querySelectorAll(BOX);return boxes.length===1?boxes[0]:null;}
  function nativeButton(){const b=nativeBox()?.querySelectorAll(IMAGE);return b?.length===1?b[0]:null;}
  function visible(el){if(!el?.isConnected||!el.getClientRects().length||el.closest('[hidden],[aria-hidden="true"],[inert]'))return false;const css=getComputedStyle(el);return css.visibility!=='hidden'&&css.display!=='none'&&css.pointerEvents!=='none'&&css.opacity!=='0';}
  function usable(el){return visible(el)&&!el.disabled&&!el.matches(':disabled,[aria-disabled="true"]')&&!el.closest('[aria-busy="true"]');}
  // QoL's Hide native image button setting is presentation only. The native
  // control remains mounted; permit the explicit Auto IMG feature to use it.
  // Do not treat site-hidden, disabled, inert or independently hidden controls
  // as available. Only inspect the exact native button and its own ancestors.
  const IMAGE_HIDE_REASONS=new Set(['chat-ui:image','chat-ui:image-tooltip']);
  function imageAvailable(button){
    if(!usable(button)||button.closest('[aria-disabled="true"],[data-disabled="true"],[data-disabled="1"]'))return false;
    for(let node=button;node;node=node.parentElement){
      const css=getComputedStyle(node);
      if(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||Number(css.opacity)===0||css.contentVisibility==='hidden')return false;
    }
    return true;
  }
  function nativeImageAction(button,action){
    const box=nativeBox(),tools=button?.closest('[data-testid="ChatV2MessageBox-Tools"]');
    if(!box||!button||!tools||!box.contains(tools)||button!==nativeButton()||!button.isConnected)return false;
    if(button.disabled||button.matches(':disabled')||button.closest('[hidden],[aria-hidden="true"],[inert],[aria-disabled="true"],[aria-busy="true"],[data-disabled="true"],[data-disabled="1"]'))return false;
    if(imageAvailable(button)){action();return true;}
    if(DS.state.settings.hideChatImageButton!==true&&DS.state.settings.hideChatImageMenuAction!==true)return false;
    const hidden=[];
    for(let node=button;node&&node!==tools;node=node.parentElement){
      if(!node.classList.contains('ds-hidden')&&node.dataset.dsHidden!=='1')continue;
      if(!node.classList.contains('ds-hidden')||node.dataset.dsHidden!=='1'||!IMAGE_HIDE_REASONS.has(node.dataset.dsReason))return false;
      if(node!==button&&(node.querySelectorAll('button').length!==1||node.querySelector('textarea,input,[contenteditable="true"],[role="textbox"]')))return false;
      hidden.push({node,reason:node.dataset.dsReason});
    }
    if(!hidden.length)return false;
    // Temporarily remove only the QoL-owned presentation class, never native
    // attributes or site CSS. Verify remaining native visibility, then invoke
    // the original click handler. Restore in the same synchronous task, with
    // no timer, repaint request, setting change or replacement DOM button.
    try{
      for(const {node} of hidden)node.classList.remove('ds-hidden');
      if(button!==nativeButton()||!imageAvailable(button))return false;
      action();return true;
    }finally{
      for(const {node,reason} of hidden)if(node.dataset.dsHidden==='1'&&node.dataset.dsReason===reason)node.classList.add('ds-hidden');
    }
  }
  function latest(){const lists=document.querySelectorAll(LIST);const item=lists.length===1?lists[0].lastElementChild:null;if(!item?.matches('[data-testid="ChatMessageItem"]')||!/^message-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.id))return null;return item;}
  function reply(item){const body=item?.querySelector('[data-testid="ChatMessageContentV2"][data-chat-side="bot"], [data-chat-bubble-side="bot"] [data-testid="ChatMessageContentV2"]');if(!body||!body.textContent.trim()||!usable(item.querySelector(CONTINUE))||item.querySelector('textarea,[contenteditable="true"],[aria-busy="true"],[data-testid="ChatBubbleRequestErrorAlert"]'))return null;return body.textContent;}
  function remember(id){if(!id)return;s.seen.add(id);if(s.seen.size>512)s.seen.delete(s.seen.values().next().value);}
  function clearCandidate(){if(s.timer)clearTimeout(s.timer);s.timer=0;s.pending=null;}
  function seed(){clearCandidate();s.armed=false;s.last=latest();remember(s.last?.id);s.count=0;}
  function setStatus(text){s.status=text;paint();}
  function prefs(){s.global=DS.state.settings.autoImageEveryReply===true;s.enabled=s.override?s.override.enabled:s.global;s.every=s.override?s.override.every:1;}
  async function restore(r,t){try{const result=await DS.storageGet([key(r)],{strict:true});if(s.route!==r||s.token!==t||route()!==r)return;const value=result?.[key(r)];if(!result||typeof result!=='object'||(value!=null&&(typeof value!=='object'||Array.isArray(value)||('enabled' in value&&typeof value.enabled!=='boolean'))))throw Error('Invalid image preference');s.override=typeof value?.enabled==='boolean'?{enabled:value.enabled,every:INTERVALS.includes(Number(value.every))?Number(value.every):1}:null;prefs();s.ready=true;seed();setStatus(s.enabled?'Waiting for next reply':'Off');mount();}catch{if(s.route!==r||s.token!==t)return;s.enabled=false;s.ready=false;setStatus('Settings unavailable');}}
  function reset(){clearJob();halted=false;clearCandidate();s.token++;s.route=route();s.ready=false;s.override=null;s.enabled=false;s.every=1;s.last=null;s.seen.clear();s.count=0;s.status='Loading…';s.forced=false;s.suspended=false;s.saving=false;s.armed=false;const r=s.route;if(r)void restore(r,s.token);}
  async function save(override){if(!s.ready||s.saving||!foreground())return;const r=s.route,t=s.token;stopJob("Stopped · settings changed",false);halted=false;s.saving=true;s.override=override;prefs();seed();setStatus('Saving…');try{const ok=await DS.storageSet({[key(r)]:override||{}},{immediate:true});if(ok!==true)throw Error('Save not confirmed');if(s.route===r&&s.token===t)setStatus(s.enabled?'Waiting for next reply':'Off');}catch{if(s.route===r&&s.token===t){s.enabled=false;clearCandidate();setStatus('Save unconfirmed · stopped');DS.setQuickStatus?.('Automatic image preference could not be saved.');}}finally{if(s.route===r&&s.token===t){s.saving=false;paint();}}}
  function blocked(){if(!foreground()||s.route!==route()||!s.ready||s.saving)return 'Chat inactive';if(DS.state.bulkChatHistoryLoadActive)return 'History loading';if(DS.isContinueQueueRunning?.())return 'Continue queue active';if(document.querySelector(INPUT)?.value?.trim())return 'Draft present';if(Array.from(document.querySelectorAll('[role="dialog"],[aria-modal="true"]')).some(visible))return 'Dialog open';if(Array.from(document.querySelectorAll('[data-testid="ChatBubbleRequestErrorAlert"],[data-testid="ChatSendErrorBanner"],[role="alert"],[data-sonner-toast]')).some(el=>visible(el)&&(/limit|quota|failed|error|try again|too many requests/i.test(el.textContent||'')||el.matches('[data-testid="ChatBubbleRequestErrorAlert"],[data-testid="ChatSendErrorBanner"]'))))return 'Native error or limit';return '';}
  function clickImage(item,manual=false){const reason=blocked()||(DS.nativeGenerationActivityObserved?.()?"Native generation active":"");if(reason){setStatus('Skipped · '+reason);return false;}if(!manual&&(!s.enabled||latest()!==item||!reply(item)))return false;const button=nativeButton();if(s.clicking)return false;s.clicking=true;try{if(!nativeImageAction(button,()=>button.click())){setStatus('Skipped · Native image button unavailable');return false;}setStatus('Native image button clicked');return true;}catch{setStatus('Native image click failed');return false;}finally{s.clicking=false;}}
  function schedule(item){if(!s.pending||s.pending.item!==item||s.timer)return;const text=reply(item);if(!text)return;const owner=DS.foregroundWorkToken?.(), token=s.token;const id=item.id;s.timer=setTimeout(()=>{s.timer=0;if(s.token!==token||s.route!==route()||!s.enabled||halted||job||(!s.override&&DS.state.settings.autoImageEveryReply!==true)||!foreground()||DS.foregroundWorkCurrent?.(owner)===false||!s.pending||s.pending.item!==item||latest()!==item||item.id!==id){clearCandidate();return;}const now=reply(item);if(!now){return;}if(now!==text){schedule(item);return;}const pending=s.pending;if(!pending.counted){pending.counted=true;s.count=Math.min(s.every,s.count+1);}
      if(s.count<s.every){clearCandidate();s.armed=false;setStatus(`${s.count}/${s.every} completed replies`);return;}
      const reason=blocked();
      if(!reason&&DS.nativeGenerationActivityObserved?.()&&(pending.waits||0)<10){pending.waits=(pending.waits||0)+1;setStatus('Waiting for native generation to settle');schedule(item);return;}
      clearCandidate();s.armed=false;
      if(reason){setStatus('Skipped · '+reason);return;}
      if(!singleBot()){setStatus('Skipped · Group or unverified chat');return;}
      if(DS.nativeGenerationActivityObserved?.()){setStatus('Skipped · Native generation still active');return;}
      if(requestImage(item,1,1,'auto'))s.count=0;
      else if(!s.status.startsWith('Skipped')&&!s.status.includes('failed'))setStatus('Skipped · Native image unavailable');},DS.saiToolkitReplySettleMs?.(SETTLE) ?? SETTLE);}
  function paint(){if(!panel)return;const unverified=!singleBot();const select=panel.querySelector('select'),toggle=panel.querySelector('[data-toggle]'),label=panel.querySelector('[role="status"]'),inherit=panel.querySelector('[data-inherit]');if(select.value!==String(s.every))select.value=String(s.every);const selectDisabled=unverified||!s.ready||s.enabled||s.saving||!!job,toggleDisabled=unverified||!s.ready||s.saving||!!job,inheritDisabled=!s.ready||!s.override||s.saving||!!job;if(select.disabled!==selectDisabled)select.disabled=selectDisabled;if(toggle.disabled!==toggleDisabled)toggle.disabled=toggleDisabled;if(inherit.disabled!==inheritDisabled)inherit.disabled=inheritDisabled;const title=s.enabled?(halted?'Resume IMG':'Stop IMG'):'Start IMG';if(toggle.textContent!==title)toggle.textContent=title;if(toggle.getAttribute('aria-pressed')!==String(s.enabled))toggle.setAttribute('aria-pressed',String(s.enabled));const q=panel.querySelector('[data-queue]'),cancel=panel.querySelector('[data-cancel]'),count=panel.querySelector('[data-image-count]'),now=panel.querySelector('[data-image-now]');const busy=!!job;for(const [el,disabled] of [[q,unverified||!s.ready||busy||s.saving],[count,unverified||!s.ready||busy],[cancel,!busy],[now,!s.ready||busy||s.saving]])if(el&&el.disabled!==disabled)el.disabled=disabled;const text=unverified&&!busy&&s.ready?((s.status&& !['Off','Waiting for next reply'].includes(s.status)?s.status+' · ':'')+'Group/unverified chat · IMG now uses native controls'):s.status||'Off';if(label.textContent!==text)label.textContent=text;if(label.title!==text)label.title=text;}
  function makePanel(){const p=document.createElement('div');p.id=ID;p.className='ds-continue-queue';p.dataset.dsOwned='1';const select=document.createElement('select');select.setAttribute('aria-label','Generate an image after this many new AI replies');Object.assign(select.style,{font:'inherit',color:'inherit',background:'transparent',border:'1px solid currentColor',borderRadius:'5px',minHeight:'24px',maxWidth:'100%'});for(const n of INTERVALS){const o=document.createElement('option');o.value=String(n);o.textContent=n===1?'Every reply':`Every ${n} replies`;select.append(o);}const button=(text,aria)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',aria);return b;};const toggle=button('Start IMG','Start or stop automatic native chat images');toggle.dataset.toggle='1';toggle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted){if(halted&&s.enabled){halted=false;seed();setStatus('Waiting for next reply');}else void save({enabled:!s.enabled,every:Number(select.value)||1});}});const now=button('IMG now','Request one native chat image');now.dataset.imageNow='1';now.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted&&!job){clearCandidate();s.armed=false;if(singleBot()&&reply(latest())){if(!requestImage(latest(),1,1,'manual'))setStatus('Image unavailable');}else clickImage(latest(),true);}});const inherit=button('Default','Use global automatic image setting');inherit.dataset.inherit='1';inherit.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted)void save(null);});select.addEventListener('change',()=>{if(!s.enabled)void save({enabled:false,every:Number(select.value)||1});});const label=document.createElement('span');label.setAttribute('role','status');label.setAttribute('aria-live','polite');const count=document.createElement('select');count.dataset.imageCount='1';count.setAttribute('aria-label','Number of images to request in this queue');count.style.cssText=select.style.cssText;for(let n=1;n<=10;n++){const o=document.createElement('option');o.value=String(n);o.textContent=`${n} IMG`;count.append(o);}count.value='3';const queue=button('Queue IMG','Start finite native image queue');queue.dataset.queue='1';queue.title='Experimental: repeat only after a new native image is observed';queue.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted)startQueue(Number(count.value));});const cancel=button('Cancel IMG','Cancel image queue or wait');cancel.dataset.cancel='1';cancel.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted)stopJob('Stopped · no further images will be requested');});p.append(select,toggle,now,inherit,count,queue,cancel,label);return p;}
  function mount(){if(!configured()||!(s.forced||s.enabled||DS.state.settings.showAutoImageInlineButton||DS.state.settings.autoImageEveryReply||job)){panel?.remove();return;}const box=nativeBox(),row=box?.querySelector('[data-testid="ChatV2MessageBox-Controls"]')?.parentElement;if(!row?.querySelector(INPUT)||!row.parentElement){panel?.remove();return;}if(!panel)panel=makePanel();const queue=document.getElementById('ds-qol-continue-queue');const anchor=queue?.parentElement===row.parentElement?queue:row;if(panel.parentElement!==anchor.parentElement||panel.nextElementSibling!==anchor)anchor.before(panel);paint();}
  DS.removeAutoImage=()=>{clearJob();halted=false;clearCandidate();panel?.remove();panel=null;s.token++;s.route='';s.ready=false;s.enabled=false;s.last=null;s.seen.clear();s.suspended=false;s.saving=false;s.armed=false;};
  DS.openAutoImageSettings=()=>{if(!configured())return false;if(s.route!==route()||(!s.ready&&s.status==='Settings unavailable'))reset();s.forced=true;mount();return !!panel?.isConnected;};
  // Preserve the existing quick-panel/picture-kit entry as a shortcut only.
  DS.customPictureKit?.registerTab('generation','Image generation','auto-images','showAutoImageInlineButton',section=>{const b=document.createElement('button');b.type='button';b.textContent='Show native Auto IMG controls';b.addEventListener('click',()=>DS.openAutoImageSettings());section.append(b);});
  function suspend(){stopJob("Stopped · chat inactive");clearCandidate();s.armed=false;s.suspended=true;}
  document.addEventListener('visibilitychange',()=>{suspend();if(!document.hidden)DS.applyAutoImage();});
  window.addEventListener('focus',()=>DS.applyAutoImage());
  window.addEventListener('blur',suspend);
  window.addEventListener('pagehide',()=>DS.removeAutoImage());
  DS.androidLifecycle?.subscribe?.(()=>{if(DS.canStartForegroundWork?.()===false)suspend();});
  // Only an actual foreground user chat action arms a new reply. This prevents
  // initial/historical hydration, route transitions and unrelated DOM appends
  // from spending image allowance. No network instrumentation is needed.
  function arm(){if(!singleBot()||!s.ready||s.saving||!s.enabled||halted||job||!foreground()||DS.isContinueQueueRunning?.())return;clearCandidate();s.suspended=false;s.last=latest();remember(s.last?.id);s.armed=!!s.last;}
  document.addEventListener('click',e=>{const target=e.target;if(target?.closest?.(IMAGE)&&!s.clicking){stopJob('Stopped · manual image action');if(s.pending){clearCandidate();s.armed=false;setStatus('Manual image requested');}return;}const action=target?.closest?.('button[aria-label="send-message"],'+CONTINUE+',button[data-testid="ReplyActionRow-RegenerateButton"],button[aria-label="RefreshCcw-button"],.sai-recover-btn');if(!e.isTrusted){if(action){stopJob('Stopped · external native action');clearCandidate();s.armed=false;}return;}if(action&&usable(action)&&(nativeBox()?.contains(action)||latest()?.contains(action))){if(job)stopJob('Stopped · new chat action');arm();}else if(job&&target?.closest?.('button,[role="button"],a[href],[role="menuitem"]')&&!panel?.contains(target))stopJob('Stopped · manual action');},true);
  document.addEventListener('keydown',e=>{if(job&&e.isTrusted&&e.key==='Escape'){stopJob('Stopped · cancelled');return;}if(e.isTrusted&&e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.isComposing&&e.target?.matches?.(INPUT)&&e.target.value?.trim()){if(job)stopJob('Stopped · new chat action');arm();}},true);
  document.addEventListener('input',e=>{if(job&&e.isTrusted&&!panel?.contains(e.target))stopJob('Stopped · manual input');},true);
  window.addEventListener('popstate',()=>{if(job)stopJob('Stopped · chat changed');});
  DS.isAutoImageJobRunning=()=>!!job;
  DS.autoImageNeedsPass=()=>{
    const current=route(),settings=DS.state?.settings||{};
    if(!configured())return !!(s.route||panel?.isConnected||job);
    // Read the per-conversation override once on route entry even when the
    // global option is off. Once settled, inactive controls need no reply pass.
    if(current!==s.route||!s.ready||job||s.enabled||s.forced||panel?.isConnected||s.global!==(settings.autoImageEveryReply===true))return true;
    return settings.showAutoImageInlineButton===true;
  };

  DS.applyAutoImage=()=>{if(!configured()){if(s.route||panel)DS.removeAutoImage();return;}if(s.route!==route())reset();if(!s.ready){mount();return;}if(job&&!s.forced&&!s.enabled&&!DS.state.settings.showAutoImageInlineButton&&!DS.state.settings.autoImageEveryReply){stopJob('Stopped · controls disabled');}if(s.global!==(DS.state.settings.autoImageEveryReply===true)){stopJob('Stopped · settings changed',false);halted=false;prefs();seed();setStatus(s.enabled?'Waiting for next reply':'Off');}mount();if(job){advanceJob();return;}if(!singleBot()){clearCandidate();s.armed=false;return;}if(!s.enabled||s.saving||halted)return;if(!foreground()||DS.state.bulkChatHistoryLoadActive||DS.isContinueQueueRunning?.()){if(!s.suspended)setStatus(DS.isContinueQueueRunning?.()?'Paused · Continue queue':'Paused · chat inactive');suspend();return;}if(s.suspended){s.suspended=false;const count=s.count;seed();s.count=count;setStatus(count?`${count}/${s.every} completed replies`:'Waiting for next reply');return;}const item=latest();if(!item)return;if(!s.last){s.last=item;remember(item.id);return;}if(item===s.last&&s.seen.has(item.id)){if(s.pending)schedule(item);return;}const old=s.last,wasSeen=s.seen.has(item.id);const appended=old.isConnected&&!!(old.compareDocumentPosition(item)&Node.DOCUMENT_POSITION_FOLLOWING);clearCandidate();s.last=item;remember(item.id);if(wasSeen||!appended){s.armed=false;return;}if(!s.armed)return;if(item.querySelector('[data-chat-side="user"],[data-chat-bubble-side="user"]'))return;s.pending={item};setStatus('Waiting for reply completion');schedule(item);};
})();
}
