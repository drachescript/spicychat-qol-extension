'use strict';
// This page is extension-owned and not web-accessible. Never send grants or
// verifiers through runtime messages, storage, diagnostics or page bridges.
(() => {
  const api=globalThis.browser||globalThis.chrome;
  const origin='https://spicychat-creatortools.drache.uk';
  const schema='sct.native-lookup-grant.v1';
  const permission={origins:[origin+'/*']};
  const $=id=>document.getElementById(id);
  const start=$('start'),approve=$('approve'),panel=$('redeemPanel'),code=$('code'),redeem=$('redeem'),cancel=$('cancel'),result=$('result'),fallback=$('fallback');
  const match=/^#(chatbot|lorebook|rulebook|group):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(location.hash);
  const kind=match?.[1].toLowerCase(),nativeId=match?.[2].toLowerCase();
  const openPath=match?'/library#native='+kind+':'+nativeId:'';
  const statuses={'no-accessible-match':'No accessible project matches. You can review import options in SCT.','one-match':'One accessible project matches.','multiple-matches':'Multiple accessible projects match. Choose the project in SCT.','conflicting-evidence':'Conflicting association evidence. Review it in SCT before making changes.'};
  let verifier='',expiry=0,timer=0,epoch=0,controller=null,enabled=false,phase='idle';
  const say=text=>{$('status').textContent=text;};
  function invoke(owner,method,...args){
    if(globalThis.browser)return Promise.resolve().then(()=>owner[method](...args));
    return new Promise((resolve,reject)=>{try{owner[method](...args,value=>api.runtime.lastError?reject(Error('Unavailable')):resolve(value));}catch{reject(Error('Unavailable'));}});
  }
  // Synchronous permission invocation preserves the actual button gesture.
  function requestPermission(){
    if(!api?.permissions?.request)return Promise.resolve(false);
    if(globalThis.browser){try{return Promise.resolve(api.permissions.request(permission));}catch{return Promise.resolve(false);}}
    return new Promise(resolve=>{try{api.permissions.request(permission,v=>resolve(v===true&&!api.runtime.lastError));}catch{resolve(false);}});
  }
  function clearSecret(){verifier='';code.value='';expiry=0;clearTimeout(timer);timer=0;approve.removeAttribute('href');approve.hidden=true;panel.hidden=true;redeem.disabled=true;}
  function reset(text){epoch++;controller?.abort();controller=null;clearSecret();phase='idle';result.hidden=true;result.removeAttribute('href');cancel.hidden=true;start.disabled=!enabled; if(text)say(text);}
  function expire(){reset('Request expired. Start a new check to obtain a fresh approval.');}
  async function readEnabled(){const stored=await invoke(api.storage.local,'get','settings');return stored?.settings?.enabled===true&&stored?.settings?.showSctAssociationLookup===true;}
  async function json(path,opts,token){
    const c=new AbortController();controller=c;const t=setTimeout(()=>c.abort(),15000);
    try{const response=await fetch(origin+path,{...opts,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:c.signal});if(token!==epoch||!response.ok)throw Error('Unavailable');const data=await response.json();if(token!==epoch)throw Error('Cancelled');return data;}
    finally{clearTimeout(t);if(controller===c)controller=null;}
  }
  function validResponse(data){return data?.schema===schema&&data.kind===kind&&data.nativeId===nativeId&&Object.hasOwn(statuses,data.status)&&typeof data.canEdit==='boolean'&&(!data.canEdit||data.status==='one-match')&&data.nativeOwnershipVerified===false&&data.openPath===openPath;}
  async function begin(){
    if(!enabled||phase!=='idle')return;
    reset();phase='checking';start.disabled=true;cancel.hidden=false;const token=epoch;
    try{
      if(!await requestPermission()){if(token===epoch)reset('SCT permission unavailable or declined. Use the direct link below.');return;}
      if(token!==epoch)return;
      const stillEnabled=await readEnabled();if(token!==epoch)return;
      if(!stillEnabled){enabled=false;reset('Association checks are disabled.');return;}
      const data=await json('/api/capabilities',{method:'GET'},token);
      if(token!==epoch)return;
      if(data?.nativeAccess?.lookupGrantSchema!==schema||data.nativeAccess.lookupGrantMode!=='explicit-single-use'){reset('This SCT deployment does not advertise one-time association checks. Use the direct link below.');return;}
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      verifier=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');bytes.fill(0);
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
      if(token!==epoch)return;
      const challenge=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
      approve.href=origin+'/library#lookup='+kind+':'+nativeId+':'+challenge;
      phase='prepared';approve.hidden=false;expiry=Date.now()+300000;timer=setTimeout(expire,300000);say('Open SCT and approve the request. Return here with the one-time code.');
    }catch{if(token===epoch)reset('Could not check SCT support. Use the direct link below or start a new check.');}
  }
  function approvalClicked(event){
    if(phase!=='prepared'||!enabled||Date.now()>=expiry){event.preventDefault();expire();return;}
    // Default trusted anchor navigation opens SCT without an opener/referrer.
    phase='approved';panel.hidden=false;redeem.disabled=false;
    say('Approve on SCT, then paste the code here. It can be used only once.');
    // Keep the anchor intact until its default navigation has run.
    setTimeout(()=>{if(phase==='approved'){approve.hidden=true;approve.removeAttribute('href');}},0);
  }
  async function submit(){
    if(!enabled||phase!=='approved')return;
    if(Date.now()>=expiry){expire();return;}
    let grant=code.value.trim();code.value='';
    if(!/^sct_lookup_[A-Za-z0-9_-]{43}$/.test(grant)){grant='';say('Paste the complete one-time SCT code.');return;}
    phase='redeeming';redeem.disabled=true;const token=epoch,deadline=expiry;let proof=verifier;clearSecret();
    try{
      if(!await readEnabled()||token!==epoch){if(token===epoch){enabled=false;reset('Association checks are disabled.');}return;}
      if(Date.now()>=deadline){expire();return;}
      const pending=json('/api/integration/reference-lookup',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+grant},body:JSON.stringify({kind,nativeId,verifier:proof})},token);
      grant='';proof='';const data=await pending;
      if(token!==epoch)return;
      if(!validResponse(data))throw Error('Unverified result');
      phase='idle';cancel.hidden=true;start.disabled=false;
      say(statuses[data.status]+(data.status==='one-match'?(data.canEdit?' SCT reports edit access.':' SCT reports no edit access.'):'')+' Native ownership is not verified.');
      result.href=origin+data.openPath;result.hidden=false;
    }catch{if(token===epoch)reset('The result could not be verified. The code may already be used or expired. Start a new check; no automatic retry was made.');}
    finally{grant='';proof='';}
  }
  start.addEventListener('click',begin);approve.addEventListener('click',approvalClicked);approve.addEventListener('auxclick',e=>e.preventDefault());redeem.addEventListener('click',submit);cancel.addEventListener('click',()=>reset('Request cancelled. You can revoke any issued code in SCT.'));
  window.addEventListener('pagehide',()=>reset());
  window.addEventListener('pageshow',()=>{if(phase==='idle'&&enabled)say('Ready to check.');});
  document.addEventListener('visibilitychange',()=>{if(expiry&&Date.now()>=expiry)expire();});
  api?.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes.settings){const s=changes.settings.newValue;enabled=s?.enabled===true&&s?.showSctAssociationLookup===true;if(!enabled)reset('Association checks are disabled.');else if(phase==='idle')start.disabled=false;}});
  if(!match){say('Invalid native resource. Open the check from an owned creation card.');return;}
  $('scope').textContent='Resource: '+kind+' · '+nativeId;fallback.href=origin+openPath;fallback.hidden=false;
  readEnabled().then(v=>{enabled=v;start.disabled=!v;say(v?'Ready to check.':'Association checks are disabled in QoL settings.');},()=>say('QoL settings are unavailable. Use the direct link below.'));
})();
