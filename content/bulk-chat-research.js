// Manual Bulk Chat & Native Memory Research Export pilot. Nothing runs during normal chats.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  'use strict';
  if (location.pathname !== '/chats' || new URLSearchParams(location.search).get('ds-research-export') !== '1') return;
  const workspaceHref=location.href;
  const DS = window.DragonScriptQoL;
  if (!DS || DS.featureBuildProfile?.isInstalled?.('bulk-chat-research') === false) return;
  const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const SPEED_PROGRESS_INTERVAL=15000;
  const DEFAULT_BOTS = 50, MAX_ZIP_BYTES = 250_000_000, PART_TARGET = 245_000_000, PART_ENTRY_LIMIT = 60000;
  // Both modes use the same projected ZIP size and entry-count budget. The
  // remaining 5 MB accommodates manifest and ZIP directory overhead.
  function archivePartReason(bytes, count, extraBytes, extraCount) {
    if (bytes + extraBytes > PART_TARGET) return 'size-limit';
    if (count + extraCount > PART_ENTRY_LIMIT) return 'entry-limit';
    return null;
  }
  function archiveProjectedBytes(file) { return file.data.length + file.nameBytes.length * 2 + 250; }
  const DATABASE = 'dsBulkChatResearchPilotV1', encoder = new TextEncoder();
  let activeDatabase=DATABASE, speedAccountId=null, speedButton, speedDeltaInput, speedVerifyInput;
  let runId = crypto.randomUUID().replaceAll('-', '');
  let cancelled = false, running = false, launching = false;
  // Read-only status for idle scanning, independent of the page's visibility.
  chrome.runtime?.onMessage?.addListener((message,sender,reply)=>{
    if(message?.type!=='DSQ_RESEARCH_BUSY_QUERY'||sender.id!==chrome.runtime.id||sender.tab)return;
    reply({ok:true,busy:running||launching||queueAdding});return false;
  });
  let log, startButton, scanButton, quickScanButton, verifyButton, freshButton, cancelButton, githubButton, limitInput, allBotsInput, characterRetryInput;
  let progressTitle, progressMeter, progressEta, progressDetail, progressState = null;
  let lastProgressRenderAt = -Infinity;
  let phaseTimingsLabel = null;
  const PROGRESS_LABELS = Object.freeze({
    discover: 'Find recent bots', conversations: 'Check additional conversations',
    export: 'Read chats, Memories and character metadata'
  });
  const progressOrder = mode => mode === 'scan' ? ['discover','conversations'] : ['discover','conversations','export'];
  function progressBegin(mode) {
    progressState = {mode, stage:'discover', count:0, total:null, lastAt:performance.now(),
      averageMs:0, samples:0, detail:'Starting…', done:false};
    renderProgress(true);
  }
  function progressStage(stage, total = null, detail = '') {
    if (!progressState) return;
    const state=progressState;
    if (state.stage!==stage) {
      state.stage=stage; state.count=0; state.samples=0; state.averageMs=0;
    }
    state.total=Number.isFinite(total) && total>0 ? total : null;
    state.lastAt=performance.now(); state.detail=detail;
    renderProgress(true);
  }
  function progressTick(completed, total = null, detail = '') {
    const state=progressState;
    if (!state || state.done) return;
    const now=performance.now();
    const amount=Math.max(0, Math.floor(Number(completed)||0));
    if (amount>state.count) {
      const delta=now-state.lastAt, units=amount-state.count;
      const each=delta/units;
      // Ignore impossible clock jumps, but include network latency and API
      // pacing: those are real elapsed time for an ETA, not CPU cost.
      if (delta>=0 && each>=0 && each<300000) {
        state.averageMs=state.samples ? state.averageMs*0.75+each*0.25 : each;
        state.samples+=units;
      }
      state.lastAt=now;
    }
    state.count=amount;
    if (Number.isFinite(total) && total>0) state.total=total;
    if (detail) state.detail=detail;
    renderProgress();
  }
  function formatDuration(milliseconds) {
    let seconds=Math.max(0,Math.round(milliseconds/1000));
    if (!Number.isFinite(seconds)) return 'unknown';
    if (seconds<60) return `${seconds}s`;
    const minutes=Math.floor(seconds/60);seconds%=60;
    if (minutes<60) return `${minutes}m ${seconds}s`;
    const hours=Math.floor(minutes/60),remain=minutes%60;
    return `${hours}h ${remain}m`;
  }
  function renderProgress(force = false) {
    if (!progressTitle || !progressState) return;
    const now=performance.now();
    // One paint per ~750 ms during a long scan, with immediate stage/finish
    // changes. This is event-driven; no permanent timer or observer is added.
    if (!force && (document.hidden || now-lastProgressRenderAt < 1000)) return;
    lastProgressRenderAt=now;
    const setText=(node,text)=>{ if (node.textContent!==text) node.textContent=text; };
    const state=progressState, steps=progressOrder(state.mode), step=Math.max(0,steps.indexOf(state.stage))+1;
    const total=state.total, count=state.count;
    setText(progressTitle,state.done ? 'Complete' : `Step ${step}/${steps.length} · ${state.mode==='speed'&&state.stage==='export'?'Read messages only':PROGRESS_LABELS[state.stage]}`);
    const percent=Math.round((total ? Math.min(1,count/total) : 0)*100);
    if (progressMeter.style.width!==`${percent}%`) progressMeter.style.width=`${percent}%`;
    const track=progressMeter.parentElement;
    if(track?.getAttribute('aria-valuenow')!==String(percent))track?.setAttribute('aria-valuenow',String(percent));
    setText(progressDetail,state.detail || (total ? `${count}/${total}` : `${count} bots`));
    setText(progressEta,state.done ? 'Finished' : !total ? 'ETA: waiting for total count' :
      count>=total ? 'Step complete' : state.samples<3 || !(state.averageMs>0) ?
      'ETA: calculating from completed items…' :
      `ETA for this step: ~${formatDuration((total-count)*state.averageMs)} (estimate)`);
  }
  function progressFinish() {
    if (!progressState) return;
    progressState.done=true; progressState.detail='All requested work finished';
    progressState.count=progressState.total || progressState.count;
    renderProgress(true);
  }
  function progressStop(reason) {
    if (!progressState || progressState.done) return;
    progressState.done=true;
    renderProgress(true);
    if (progressTitle && progressTitle.textContent!==(reason || 'Stopped')) progressTitle.textContent=reason || 'Stopped';
    if (progressEta && progressEta.textContent!=='ETA unavailable · saved checkpoints preserved') progressEta.textContent='ETA unavailable · saved checkpoints preserved';
  }

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  // Local cooperative yields only. Native API pacing and download polling
  // continue using their original positive-delay timers. A frozen document
  // can still suspend all tasks, including MessageChannel.
  function yieldLocal() {
    if (typeof MessageChannel !== 'function') return sleep(0);
    return new Promise(resolve => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => { channel.port1.close(); channel.port2.close(); resolve(); };
      channel.port2.postMessage(0);
    });
  }
  // Keep the existing post-request minimum delay. A dedicated worker timer
  // avoids page-timer clamping where the browser permits; frozen documents
  // still cannot run. No concurrency increase, rate-limit override or busy loop.
  async function paceDelay(ms, speedTiming = null) {
    ensureNotCancelled();
    const started=performance.now();
    addPhase('nativePacingRequested',ms);
    if(speedTiming)addPhase(`${speedTiming}Requested`,ms);
    try {
      if(document.hidden && !archiveWorkerDisabled) {
        try { await callArchiveWorker('pace-delay',{ms}); }
        catch(error) { ensureNotCancelled(); }
      }
      const remaining=ms-(performance.now()-started);
      if(remaining>0)await sleep(remaining);
      ensureNotCancelled();
    } finally {
      const elapsed=performance.now()-started;
      addPhase('nativePacingActual',elapsed);
      if(speedTiming)addPhase(`${speedTiming}Actual`,elapsed);
      if(cancelled)addPhase('nativePacingInterrupted',0);
    }
  }
  let exportPhase = null, exportPhaseAt = 0, lastRetrievalStepAt = null;
  function boundary(phase, counts = {}) {
    const at = Date.now();
    exportPhase = phase; exportPhaseAt = at;
    try { if (DS.isDiagnosticTraceActive?.('normal')) DS.traceEvent?.('research-export','phase-boundary', {
      phase, at, visibility: document.visibilityState, outstandingWorkerJobs: workerRequests.size,
      lastRetrievalStepAt, ...counts
    }); } catch {}
  }
  function exportVisibilityChanged() {
    if (!running || !exportPhase) return;
    if (DS.isDiagnosticTraceActive?.('normal')) DS.traceEvent?.('research-export','visibility-transition', {
      phase: exportPhase, phaseAt: exportPhaseAt, at: Date.now(), visibility: document.visibilityState,
      outstandingWorkerJobs: workerRequests.size, lastRetrievalStepAt
    });
    if (!document.hidden) {
      if (progressTimer) { clearTimeout(progressTimer); progressTimer = null; }
      if (pendingProgress) { applyProgress(pendingProgress); pendingProgress = ''; }
      renderProgress(true); renderPhaseTimings();
    }
  }
  const phaseMs = Object.create(null);
  const phaseCount = Object.create(null);
  const phaseMaxMs = Object.create(null);
  function diagnosticPhaseScope() {
    if (!exportPhase) return null;
    if (/^(archive-|download-)/.test(exportPhase)) return 'archive';
    if (progressState?.stage === 'export') return 'retrieval';
    if (exportPhase.includes('startup')) return 'startup';
    return 'discovery';
  }
  function addPhase(name, milliseconds) {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) return;
    const add = key => {
      phaseMs[key] = (phaseMs[key] || 0) + milliseconds;
      phaseCount[key] = (phaseCount[key] || 0) + 1;
      phaseMaxMs[key] = Math.max(phaseMaxMs[key] || 0, milliseconds);
    };
    add(name);
    // Bounded, in-memory aggregates only, never per-request trace events.
    const scope=diagnosticPhaseScope();
    if(scope && /^(nativePacing|speedBridge|speedNative|speedAccount|speedResponse|worker-|serialization$|compression$|checkpoint)/.test(name)) add(`${scope}.${name}`);
  }
  const operationLabels = Object.freeze({
    downloadPermission: 'check-download-permission',
    selectionCheckpointRead: 'read-selection-checkpoint',
    exportDbOpen: 'open-shared-export-checkpoint-database',
    launchToRun: 'wait-for-export-run-lock',
    startupBeforeHistory: 'startup-before-first-chat-history',
    startupBeforeDiscovery: 'prepare-before-discovery',
    startupAccountRead: 'verify-export-account',
    startupCheckpointReset: 'clear-fresh-checkpoints',
    githubResearchIndexRead: 'read-verified-github-research-index',
    incrementalIndexRead: 'index-local-verified-conversations',
    discovery: 'discover-conversations',
    historyReadTotal: 'retrieve-history',
    memoryReadTotal: 'retrieve-native-memories',
    characterReadTotal: 'retrieve-character-metadata',
    characterProfileRead: 'retrieve-character-profile-only',
    storyStateIndex: 'index-rulebook-story-and-ooc',
    linkedLorebookRead: 'retrieve-linked-lorebook',
    zipBuildAndDownloadTotal: 'assemble-and-verify-zip',
    downloadVerification: 'verify-download',
    zipAssemblyTotal: 'prepare-zip-worker-or-fallback',
    downloadDispatchSync: 'dispatch-blob-download-main-thread'
  });
  function phaseAttribution(name, durationMs, outcome = 'completed') {
    if (!DS.isDiagnosticTraceActive?.('normal')) return;
    // Routine successes are represented by one summary at export completion.
    // Only slow outliers and failures need a separate detailed marker.
    if (durationMs < 1000 && outcome === 'completed') return;
    DS.traceEvent?.('research-export', 'phase-outlier', {
      operation: operationLabels[name] || String(name), trigger: 'manual-research-export',
      reason: 'complete-resumable-export', phase: String(name), outcome,
      durationMs: Math.round(durationMs * 100) / 100,
      activeProcessingMs: null, waitAttribution: name === 'downloadPermission' ?
        'browser-permission-or-api-wait-not-cpu' : 'not-isolated'
    }, { critical: outcome === 'failed' || durationMs >= 2000 });
  }
  function researchPhaseMetrics(){
    // The diagnostic protocol bounds object keys to 60. Keep the comparable
    // export timings first, not the incidental order in which they occurred.
    const priority=[
      'historyReadTotal','speedRetrievalLoopWall','discovery','startupBeforeDiscovery','startupAccountRead','startupCheckpointReset','characterProfileRead','characterReadTotal','linkedLorebookRead','speedHistoryAttempts','speedHistoryAccepted','speedHistoryRetries',
      'speedHistoryNativeFetchBody','speedHistoryNativeSlow1s','speedHistoryNativeSlow5s','speedHistoryBridgeRoundTrip','speedHistoryBridgeNonFetchWall',
      'speedHistoryPagePacingRequested','speedHistoryPagePacingActual','speedHistoryRetryPacingRequested','speedHistoryRetryPacingActual',
      'speedHistoryGapPacingRequested','speedHistoryGapPacingActual','speedHistoryPostReadWork',
      'speedHistoryEndEmpty','speedHistoryEndShort','speedHistoryEndRoot','speedHistoryCountDiscrepancies',
      'nativePacingRequested','nativePacingActual','retrieval.nativePacingRequested','retrieval.nativePacingActual',
      'discovery.nativePacingRequested','discovery.nativePacingActual','retrieval.speedNativeFetchBody','retrieval.speedBridgeRoundTrip',
      'retrieval.speedBridgeNonFetchWall','retrieval.speedBridgeTimingReceived','speedBridgeTimingUnavailable','speedBridgeTimingReceived',
      'speedNativeRequests','speedAccountRequests','retrieval.speedNativeRequests','retrieval.speedAccountRequests',
      'retrieval.checkpointRead','retrieval.checkpointWrite','retrieval.checkpointDispatchSync','checkpointRead','checkpointWrite',
      'zipBuildAndDownloadTotal','zipAssemblyTotal','downloadVerification','downloadDispatchSync',
      'discovery.speedNativeFetchBody','discovery.speedBridgeRoundTrip','speedNativeFetchBody','speedBridgeRoundTrip','speedBridgeNonFetchWall'
    ];
    const keys=[...new Set([...priority,...Object.keys(phaseMs)])].filter(name=>Object.hasOwn(phaseMs,name)).slice(0,60);
    return Object.fromEntries(keys.map(name=>[name,{wallMs:Math.round(phaseMs[name]),count:phaseCount[name]||0,maxWallMs:Math.round(phaseMaxMs[name]||0)}]));
  }
  function phaseTimingsSummary() {
    // Explicit wall time: API phases include network pacing, not just CPU.
    return Object.entries(phaseMs).filter(([key,ms])=>!key.includes('.') && Number.isFinite(ms) && ms>=1)
      .sort((a,b)=>b[1]-a[1]).slice(0,9)
      .map(([key,ms])=>`${key}: ${(ms/1000).toFixed(2)}s`).join(' · ');
  }
  function renderPhaseTimings() {
    if (!phaseTimingsLabel) return;
    const text=phaseTimingsSummary();
    const next=text ? `Measured phase wall time (includes waits): ${text}` : 'Phase timings appear after export work completes';
    if (phaseTimingsLabel.textContent!==next) phaseTimingsLabel.textContent=next;
  }
  function addWorkerMetrics(metrics) {
    if (!metrics) return;
    for (const [key, value] of Object.entries(metrics)) if (Number.isFinite(value)) addPhase(`worker-${key}`, value);
  }
  async function measure(name, task) {
    const start = performance.now();
    let outcome = 'completed';
    try { return await task(); }
    catch (error) { outcome = error?.message === 'cancelled' ? 'cancelled' : 'failed'; throw error; }
    finally {
      const wallMs = performance.now() - start;
      addPhase(name, wallMs);
      phaseAttribution(name, wallMs, outcome);
    }
  }
  // The worker is created only after the user starts an export and is terminated
  // at the end; normal browsing pays zero worker/observer cost.
  let archiveWorker = null, archiveWorkerPromise = null, archiveWorkerDisabled = false;
  let archiveWorkerStartup = null, speedBridgePending = 0, downloadVerificationPending = 0, downloadUrlGracePending = 0, speedCancelAt = null;
  let archiveBackend = 'not-started';
  let nextWorkerId = 0;
  const workerRequests = new Map();
  function stopArchiveWorker(reason = 'Archive worker stopped') {
    archiveWorkerStartup?.abort(); archiveWorkerStartup=null;
    if (archiveWorker) { archiveWorker.terminate(); archiveWorker = null; }
    for (const request of workerRequests.values()) request.reject(Error(reason));
    workerRequests.clear();
    archiveWorkerPromise = null;
  }
  async function startArchiveWorker() {
    ensureNotCancelled();
    if (archiveWorkerDisabled) return null;
    if (archiveWorkerPromise) return archiveWorkerPromise;
    const startup=new AbortController(); archiveWorkerStartup=startup;
    const checkStartup=()=>{if(startup.signal.aborted)throw Error('cancelled');ensureNotCancelled();};
    archiveWorkerPromise = (async () => {
      const url = chrome.runtime.getURL('content/bulk-chat-research-worker.js');
      for (const strategy of ['extension', 'blob']) {
        let blobUrl = null, worker = null;
        try {
          checkStartup();
          if (strategy === 'blob') {
            const response = await fetch(url,{signal:startup.signal});
            if (!response.ok) throw Error('Worker source unavailable');
            const source=await response.text();checkStartup();
            blobUrl = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
          }
          checkStartup(); worker = new Worker(blobUrl || url);
          await new Promise((resolve, reject) => {
            const finish=(error)=>{clearTimeout(timeout);startup.signal.removeEventListener('abort',onAbort);error?reject(error):resolve();};
            const onAbort=()=>{worker.terminate();finish(Error('cancelled'));};
            const timeout=setTimeout(()=>finish(Error('Worker start timed out')),4000);
            startup.signal.addEventListener('abort',onAbort,{once:true});
            worker.onmessage=event=>{if(event.data?.type==='ds-research-worker-ready')finish();};
            worker.onerror=error=>finish(Error(error?.message||'Worker failed to load'));
            if(startup.signal.aborted)onAbort();
          });
          checkStartup();
          archiveWorker = worker;
          archiveBackend = strategy === 'extension' ? 'extension-worker' : 'blob-worker';
          worker.onmessage = event => {
            const {id, ok, result, error} = event.data || {};
            const request = workerRequests.get(id);
            if (!request) return;
            workerRequests.delete(id);
            if (ok) request.resolve(result);
            else request.reject(Error(error || 'Research Archive worker failed'));
          };
          worker.onerror = error => stopArchiveWorker(error?.message || 'Archive worker failed');
          return worker;
        } catch (error) {
          worker?.terminate();
          if(startup.signal.aborted||cancelled)throw Error('cancelled');
        } finally { if (blobUrl) URL.revokeObjectURL(blobUrl); }
      }
      archiveWorkerDisabled = true;
      archiveBackend = 'cooperative-fallback';
      return null;
    })().finally(()=>{if(archiveWorkerStartup===startup)archiveWorkerStartup=null;});
    return archiveWorkerPromise;
  }
  async function callArchiveWorker(type, payload, transferable = []) {
    const worker = await startArchiveWorker();
    if (!worker) return null;
    ensureNotCancelled();
    const id = ++nextWorkerId;
    return new Promise((resolve, reject) => {
      let timeout=null;
      const clear=()=>{if(timeout!==null)clearTimeout(timeout);};
      workerRequests.set(id,{resolve:value=>{clear();resolve(value);},reject:error=>{clear();reject(error);}});
      if(type==='pace-delay')timeout=setTimeout(()=>{workerRequests.delete(id);reject(Error('Research pacing acknowledgement timed out'));},10000);
      try { worker.postMessage({id, type, payload}, transferable); }
      catch (error) {workerRequests.delete(id);clear();reject(error);}
    });
  }
  let displayedProgress = '', pendingProgress = '', progressTimer = null, lastProgressAt = 0;
  const STATUS_PAINT_INTERVAL_MS = 850;
  function applyProgress(value) {
    if (log && value !== displayedProgress) {
      log.textContent = value;
      displayedProgress = value;
      lastProgressAt = performance.now();
    }
  }
  function safeRaw(value, depth = 0) {
    if (depth > 25) return '[depth-limit]';
    if (Array.isArray(value)) return value.map(v => safeRaw(v, depth + 1));
    if (!value || typeof value !== 'object') return value;
    const clean = {};
    for (const [key, v] of Object.entries(value)) {
      if (/(?:authorization|credential|password|cookie|api.?key|secret|bearer|jwt|(?:auth|access|refresh|id|session)?_?token(?:$|_))/i.test(key)) continue;
      clean[key] = safeRaw(v, depth + 1);
    }
    return clean;
  }
  function update(message) {
    if (!log || message === pendingProgress) return;
    if (message === displayedProgress) { pendingProgress = ''; if (progressTimer) { clearTimeout(progressTimer); progressTimer = null; } return; }
    if (document.hidden && exportPhase) { pendingProgress = message; if (progressTimer) { clearTimeout(progressTimer); progressTimer = null; } return; }
    if (performance.now() - lastProgressAt >= STATUS_PAINT_INTERVAL_MS) {
      if (progressTimer) {clearTimeout(progressTimer); progressTimer = null;}
      pendingProgress = '';
      applyProgress(message);
    } else {
      pendingProgress = message;
      if (!progressTimer) progressTimer = setTimeout(() => {
        progressTimer = null;
        const latest = pendingProgress;
        pendingProgress = '';
        if (latest) { if (document.hidden && exportPhase) pendingProgress = latest; else applyProgress(latest); }
      }, STATUS_PAINT_INTERVAL_MS);
    }
  }
  function ensureNotCancelled() { if (cancelled) throw new Error('cancelled'); if((running||launching)&&location.href!==workspaceHref)throw Error('Research Export page changed. Saved checkpoints are retained.'); }
  // Reuse one IndexedDB connection during an explicit, single-flight export.
  // Each checkpoint still uses its own transaction and awaits write commits.
  // Close the connection at completion; no idle connection or observer is added.
  let exportDb = null;
  // Exclusively owned normal export only. Keep a tiny read-through cache of
  // character checkpoints, never whole conversations. Writes invalidate it,
  // and a run/account boundary releases all references.
  let characterCheckpointCacheEnabled=false;
  const characterCheckpointCache=new Map();
  async function readCharacterCheckpoint(key){
    if(!characterCheckpointCacheEnabled)return withStore('get',key);
    if(characterCheckpointCache.has(key)){
      const row=characterCheckpointCache.get(key);
      characterCheckpointCache.delete(key);characterCheckpointCache.set(key,row);
      addPhase('characterCheckpointCacheHit',0);
      return row;
    }
    const row=await withStore('get',key);
    if(row){characterCheckpointCache.set(key,row);if(characterCheckpointCache.size>8)characterCheckpointCache.delete(characterCheckpointCache.keys().next().value);}
    return row;
  }
  function openDb() {
    if (exportDb) return Promise.resolve(exportDb);
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(activeDatabase, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('conversations')) r.result.createObjectStore('conversations', { keyPath: 'conversationId' }); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error || Error('Local checkpoint database unavailable'));
    });
  }
  let restoreDb=null,restoreApi=null,restoreScope=null,restoreReadsAllowed=false;
  async function loadRestoreApi(){
    if(!globalThis.DSQYourStatsResearch)await import(chrome.runtime.getURL('shared/your-stats-research-import.js'));
    if(!globalThis.DSQResearchCacheRestore)await import(chrome.runtime.getURL('shared/research-cache-restore.js'));
    return globalThis.DSQResearchCacheRestore;
  }
  async function beginRestoredBaseline(scope,allowReads=true){
    if(!scope)return;
    try{
      if(typeof indexedDB.databases==='function'&&!(await indexedDB.databases()).some(x=>x.name==='dsq-research-restored-baselines-v1'))return;
      const api=await loadRestoreApi(),db=await api.open();
      if(!await api.get(db,scope,'enabled','')){db.close();return;}
      restoreApi=api;restoreDb=db;restoreScope=scope;restoreReadsAllowed=allowReads;
    }catch{addPhase('restoredCacheUnavailable',0);}
  }
  function endRestoredBaseline(){try{restoreDb?.close();}catch{}restoreDb=null;restoreApi=null;restoreScope=null;restoreReadsAllowed=false;}
  async function restoredRecord(entry){
    if(!restoreDb||!restoreReadsAllowed)return null;
    try{const row=await restoreApi.get(restoreDb,restoreScope,'history',entry.conversationId);
    if(row?.botId!==entry.botId||!row.history?.complete)return null;
    await restoreApi.archiveReceipt(restoreDb,restoreScope,entry.conversationId,entry.botId);
    const memory=await restoreApi.get(restoreDb,restoreScope,'memory',entry.conversationId);
    return {conversationId:entry.conversationId,entry,history:{...row.history,restoredBaseline:true},memory:memory?.memory,state:'restored-baseline',at:row.at};}catch{addPhase('restoredCacheReadFailed',0);return null;}
  }
  async function retainRestoredLiveHistory(entry,history){
    if(!restoreDb||history?.complete!==true||history.sync?.mode==='catch-up-failed'||!Array.isArray(history.messages)||(!history.messages.length&&!(history.expected===0&&history.terminalEvidence==='empty-page')))return;
    // A checked history is still only a cache, not a verified ZIP receipt.
    try{await restoreApi.put(restoreDb,restoreScope,'history',entry.conversationId,{botId:entry.botId,at:history.lastCheckedAt||Date.now(),quality:2,history:{...history,restoredBaseline:true}});}
    catch{addPhase('restoredCacheWriteFailed',0);}
  }
  async function speedArchiveMatch(entry,history){
    if(!restoreDb||history?.complete!==true||history.sync?.mode==='catch-up-failed')return false;
    try{
      const receipt=await restoreApi.archiveReceipt(restoreDb,restoreScope,entry.conversationId,entry.botId);
      return !!receipt&&typeof receipt.fingerprint==='string'&&receipt.count===history.messages.length&&receipt.fingerprint===await restoreApi.fingerprint(history);
    }catch{addPhase('restoredArchiveCompareFailed',0);return false;}
  }
  async function retainSpeedArchiveReceipts(state,ids){
    if(!restoreDb)return;
    // Only invoked after a verified ZIP download (including recovery).
    for(const id of ids)try{
      const row=await withStore('get','__speed_history_'+id);
      if(row?.sessionId===state.sessionId)await restoreApi.recordArchive(restoreDb,restoreScope,id,row.botId,row.history);
    }catch{addPhase('restoredArchiveReceiptFailed',0);}
  }
  function speedExported(state){return state.exported??state.next??0;}
  function speedCoverage(state){return {verifiedConversations:speedExported(state),checkedConversations:state.next,unchangedSkipped:state.skipped||0,verifiedParts:state.parts};}
  function speedResult(state){return state.delta?`${state.next} conversations checked · ${speedExported(state)} ZIP-verified · ${state.skipped||0} unchanged skipped`:`${state.next} conversations ZIP-verified`;}
  async function checkRestoredHistory(entry,previous,fullRead,accountId){
    await confirmSameCachedAccount(accountId);ensureNotCancelled();
    // Read bounded newest-first pages to the saved anchor, including the
    // rest of the overlap page to detect edits/deletions near the boundary.
    const latest=[],seen=new Set();let lastId='',header=null,expected=null;
    for(let page=0;page<16;page++){
      ensureNotCancelled();
      const r=await retry(()=>researchHistoryPage(entry.botId,entry.conversationId,{limit:200,lastId,forceRefresh:page===0,pageIndex:page+1}),'Restored history check');
      const data=r?.data,rows=data?.messages;
      if(!Array.isArray(rows))throw Error('Restored history check returned no message array.');
      if(!page){header=safeRaw(Object.fromEntries(Object.entries(data).filter(([key])=>key!=='messages')));expected=nativeCount(data.num_messages)??nativeCount(entry.expectedMessages);}
      let found=false;
      for(const row of rows){
        const id=String(row?.id||'').toLowerCase();
        if(!UUID.test(id)||row.conversation_id!=null&&String(row.conversation_id).toLowerCase()!==entry.conversationId.toLowerCase())throw Error('Restored history check returned invalid identity.');
        if(seen.has(id))return fullRead();
        seen.add(id);latest.push(safeRaw(row));
        if(id===String(previous.messages.at(-1)?.id||'').toLowerCase())found=true;
      }
      if(found){
        const reconciled=restoreApi.reconcile(previous,latest,expected,header);
        if(reconciled){await confirmSameCachedAccount(accountId);reconciled.sync.fetchedPages=page+1;addPhase('restoredHistoryCatchUp',0);return reconciled;}
        break;
      }
      const oldest=rows.at(-1),next=String(oldest?.id||'');
      if(!next||next===lastId||Object.hasOwn(oldest,'prev_id')&&!oldest.prev_id)break;
      lastId=next;await paceDelay(260);
    }
    addPhase('restoredHistoryFullFallback',0);
    const h=await fullRead();await confirmSameCachedAccount(accountId);return {...h,restoredBaseline:false};
  }
  async function restoreResearchFiles(files,clear=false){
    if(running||launching||queueAdding||(!clear&&!files.length))return;
    if(!navigator.locks?.request){update('Cache restore requires browser Web Locks.');return;}
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    if(!researchPageCurrent(panel,href))return;
    launching=true;cancelled=false;
    const controls=[startButton,freshButton,scanButton,quickScanButton,verifyButton,githubButton,speedButton].filter(Boolean),previous=controls.map(b=>[b,b.disabled]);
    for(const b of controls)b.disabled=true;cancelButton.disabled=false;syncQueueControls();
    try{
      await navigator.locks.request('dsq-research-export-v1',{mode:'exclusive',ifAvailable:true},async lock=>{
        if(!lock)throw Error('Another export or Your Stats read is active.');
        const account=await speedNativeRequest('account'),scope=await resumeScopeForId(account.id);
        if(!await confirmResearch(clear?'Clear only the restored ZIP baseline for the current account? Existing working export checkpoints and downloaded ZIPs remain unchanged.':'Restore selected Research ZIPs as a local catch-up baseline for the currently signed-in account? Existing working exports are not overwritten. Keep the ZIPs; live history checks are still required.',clear?'clear-restored-cache':'restore-cache'))return;
        await confirmSameCachedAccount(account.id);
        const api=await loadRestoreApi(),db=await api.open();
        try{
          if(clear){await api.clear(db,scope);update('Restored ZIP baseline cleared for this account. Working checkpoints and ZIPs are unchanged.');return;}
          const result=await api.restore(files,{scope,db,check:ensureNotCancelled,confirmUnidentified:async(n,total)=>{
            const yes=await confirmResearch(n+' of '+total+' ZIPs lack an account ID. Confirm that every selected ZIP belongs to this signed-in account.','restore-cache-account');
            if(yes)await confirmSameCachedAccount(account.id);return yes;
          },progress:({done,total})=>update('Restoring ZIP cache: '+done+'/'+total+' histories checked…')});
          await confirmSameCachedAccount(account.id);
          update('Cache restore complete: '+result.restored+' history baselines, '+result.memories+' Memory snapshots, '+result.characters+' character records; '+result.skipped+' histories skipped (older, incomplete or unverifiable). Start / Resume or Speed to check live changes.');
        }finally{db.close();}
      });
    }catch(e){update('Cache restore stopped: '+String(e?.message||e)+'. Previously committed records and original ZIPs retained.');}
    finally{launching=false;cancelButton.disabled=true;for(const [b,disabled] of previous)if(b.isConnected)b.disabled=disabled;syncQueueControls();}
  }
  const NORMAL_RUN_KEY='__normal_resume_v1__';
  async function resumeScopeForId(id){
    if(typeof id!=='string'||!id||id.length>160||/[\s\x00-\x1f\x7f]/.test(id))throw Error('Native account identity unavailable.');
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('dsq-research-resume-v1:'+id))),x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function normalResumeScope(){return resumeScopeForId((await speedNativeRequest('account')).id);}
  async function speedDatabaseForAccount(id){
    await resumeScopeForId(id); // same validation as Speed startup
    const digest=await crypto.subtle.digest('SHA-256',encoder.encode('dsq-research-speed-v1:'+id));
    return DATABASE+'-speed-'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  }
  // Called only under the export lock. Never probe another account's records,
  // or silently switch to normal mode if the saved Speed mode cannot be read.
  async function pendingSpeedResume(includeCompleted=false){
    let databases=null;
    if(typeof indexedDB.databases==='function'){
      databases=await indexedDB.databases();
      if(!databases.some(db=>db.name?.startsWith(DATABASE+'-speed-')))return null;
    }
    const account=await speedNativeRequest('account');
    const name=await speedDatabaseForAccount(account.id);
    if(databases&&!databases.some(db=>db.name===name))return null;
    const priorDatabase=activeDatabase;
    try{
      activeDatabase=name;
      const state=await withStore('get','__speed_run_v1__');
      return state&&(!state.complete||includeCompleted)?{accountId:account.id,...speedCoverage(state),verifyAll:state.verifyAll===true,delta:state.delta===true,complete:state.complete===true,total:state.totalConversations||null,staged:Math.max(0,(state.stagedThrough||0)-state.next),status:state.runReceipt?.outcome||'interrupted',lastProgressAt:state.lastProgressAt||null}:null;
    }finally{activeDatabase=priorDatabase;}
  }
  function canResumeNormal(record,scope,limit,mode,selection){
    return record?.version===1&&record.scope===scope&&!!scope&&record.limit===limit&&record.mode===mode&&
      record.selectionAt===selection?.createdAt&&selection?.mode==='per-bot-all-v2'&&Array.isArray(selection.entries)&&
      Number.isFinite(record.startedAt)&&record.startedAt>0;
  }
  function stagedHistoryForResume(checkpoint,entry,record){
    const h=checkpoint?.history;
    return record&&checkpoint?.state==='staged'&&checkpoint.entry?.botId===entry.botId&&checkpoint.entry?.conversationId===entry.conversationId&&
      h?.complete===true&&Array.isArray(h.messages)&&Number(h.lastCheckedAt)>=record.startedAt&&h.sync?.mode!=='catch-up-failed'?h:null;
  }
  // Commit the verified cursor and remove only the staged histories covered by
  // that verified ZIP in one transaction. A failed download leaves both intact.
  function speedRunReceipt(state,outcome,detail=null){
    return {outcome,at:Date.now(),verifyAll:state.verifyAll===true,...speedCoverage(state),totalConversations:state.totalConversations||null,stagedConversations:Math.max(0,(state.stagedThrough||0)-(state.next||0)),pendingDownload:!!state.pendingPart,failureClass:detail||null};
  }
  function speedCommittedState(state){return {...state,stagedThrough:Math.max(state.next,state.stagedThrough||0),lastProgressAt:Date.now(),runReceipt:speedRunReceipt(state,state.complete?'completed':'running')};}
  async function commitSpeedPart(state,ids){
    const db=await openDb();try{await new Promise((resolve,reject)=>{
      const tx=db.transaction('conversations','readwrite'),store=tx.objectStore('conversations');
      store.put(state);for(const id of ids)store.delete('__speed_history_'+id);
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Speed checkpoint commit interrupted'));
    });}finally{if(db!==exportDb)db.close();}
  }
  async function withStore(method, data) {
    if(method==='put')characterCheckpointCache.delete(data?.conversationId);
    const start = performance.now();
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('conversations', method === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('conversations');
        const dispatchAt = performance.now();
        const request = method === 'get' ? store.get(data) : store.put(data);
        const dispatchMs = performance.now() - dispatchAt;
        addPhase('checkpointDispatchSync', dispatchMs);
        if (dispatchMs >= 32) phaseAttribution('checkpointDispatchSync', dispatchMs);
        // A successful IDB put request is not the same as a committed write.
        // Do not let the next export phase start (or claim a checkpoint saved)
        // until the write transaction has finished. Reloads can otherwise
        // interrupt a request that succeeded but has not committed yet.
        let result;
        request.onsuccess = () => {
          result = request.result;
          if (method === 'get') resolve(result);
        };
        request.onerror = () => reject(request.error);
        if (method !== 'get') tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || Error('Checkpoint failed'));
        tx.onabort = () => reject(tx.error || Error('Checkpoint aborted'));
      });
    } finally {
      if (db !== exportDb) db.close();
      const wallMs = performance.now() - start;
      addPhase(method === 'get' ? 'checkpointRead' : 'checkpointWrite', wallMs);
      if (wallMs >= 500) phaseAttribution(method === 'get' ? 'checkpointRead' : 'checkpointWrite', wallMs);
    }
  }
  // Read only small slices of discovery-list records. No history bodies are
  // loaded and a transaction failure is never interpreted as an empty cache.
  async function readBotDiscoverySlice(keys) {
    if(!keys.length)return new Map();
    const start=performance.now(),db=await openDb();
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction('conversations','readonly'), store=tx.objectStore('conversations'), rows=new Map();
      tx.oncomplete=()=>resolve(rows);
      tx.onerror=()=>reject(tx.error||Error('Discovery checkpoint read failed'));
      tx.onabort=()=>reject(tx.error||Error('Discovery checkpoint read interrupted'));
      for(const key of keys){
        const request=store.get(key);
        request.onsuccess=()=>{if(request.result!==undefined)rows.set(key,request.result);};
      }
    });}finally{if(db!==exportDb)db.close();addPhase('checkpointRead',performance.now()-start);}
  }
  // Legacy index migration: one read-only transaction per small slice, with
  // only compact summaries escaping the transaction. Never preload all chats.
  async function readVerifiedIndexSlice(entries) {
    const start=performance.now();
    const db=await openDb();
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('conversations','readonly');
        const store=tx.objectStore('conversations'), rows=[];
        let index=0, failure;
        tx.oncomplete=()=>resolve(rows);
        tx.onerror=()=>reject(failure||tx.error||Error('Index migration read failed'));
        tx.onabort=()=>reject(failure||tx.error||Error('Index migration interrupted'));
        const next=()=>{
          try {
            ensureNotCancelled();
            if(index>=entries.length)return;
            const entry=entries[index++];
            const dispatchAt=performance.now();
            const request=store.get(entry.conversationId);
            addPhase('checkpointDispatchSync',performance.now()-dispatchAt);
            request.onsuccess=()=>{
              try {
                rows.push([entry.conversationId,verifiedIndexRow(request.result)||{botId:entry.botId,backup:'pending'}]);
                next();
              } catch(error){failure=error;try{tx.abort();}catch{reject(error);}}
            };
          } catch(error){failure=error;try{tx.abort();}catch{reject(error);}}
        };
        next();
      });
    } finally {
      if(db!==exportDb)db.close();
      const wallMs=performance.now()-start;
      addPhase('checkpointRead',wallMs);
      if(wallMs>=500)phaseAttribution('checkpointRead',wallMs);
    }
  }
  // Commit only after the corresponding ZIP part has been independently
  // verified. Each small slice is atomic; no verified summary is published
  // to the compact index until its transaction has committed.
  async function commitVerifiedCheckpointSlice(entries, filename) {
    const start=performance.now(), db=await openDb();
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('conversations','readwrite');
        const store=tx.objectStore('conversations'), summaries=[];
        let i=0,failure;
        const fail=error=>{failure=error;try{tx.abort();}catch{reject(error);}};
        tx.oncomplete=()=>resolve(summaries);
        tx.onerror=()=>reject(failure||tx.error||Error('Verified checkpoint commit failed'));
        tx.onabort=()=>reject(failure||tx.error||Error('Verified checkpoint commit aborted'));
        const next=()=>{
          if(i>=entries.length)return;
          const {id,row}=entries[i++];
          try {
            const dispatchAt=performance.now();
            const request=store.get(id);
            addPhase('checkpointDispatchSync',performance.now()-dispatchAt);
            request.onsuccess=()=>{
              try {
                const old=request.result;
                if(!old||!row){next();return;}
                const verified={...old,
                  history:old.history && row.historyComplete ? {...old.history,
                    lastVerifiedMessageId:String(old.history.messages?.at(-1)?.id||''),lastVerifiedAt:Date.now()} : old.history,
                  state:row.memoryStatus==='unavailable'||row.memoryStatus==='not-checked'||!row.historyComplete||!row.memoryComplete?'verified-incomplete':'verified',lastVerifiedPart:filename};
                const summary=verifiedIndexRow(verified);
                const fullAudit=['initial-full','full-reconcile-audit','full-reconcile-missing-anchor'].includes(verified.history?.sync?.mode);
                const putAt=performance.now();
                const put=store.put(verified);
                addPhase('checkpointDispatchSync',performance.now()-putAt);
                put.onsuccess=()=>{if(summary)summaries.push({id,summary,fullAudit});next();};
              } catch(error){fail(error);}
            };
          } catch(error){fail(error);}
        };
        next();
      });
    } finally {
      if(db!==exportDb)db.close();
      const wallMs=performance.now()-start;
      addPhase('checkpointWrite',wallMs);
      if(wallMs>=500)phaseAttribution('checkpointWrite',wallMs);
    }
  }
  const VERIFIED_CHARACTER_PREFIX='__verified_character_v1_';
  // Only snapshots fetched live under the run's verified account may seed the
  // historical store; legacy working checkpoints have no proven account scope.
  const liveVerifiedCharacterScopes=new WeakMap();
  function verifiedCharacterKey(scope,botId){
    return /^[a-f0-9]{64}$/.test(scope||'')&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(botId||'') ? VERIFIED_CHARACTER_PREFIX+scope+'_'+botId : null;
  }
  async function retainVerifiedCharacters(scope,rows) {
    if(!scope||!rows.length)return;
    const db=await openDb();
    try{await new Promise((resolve,reject)=>{
      const tx=db.transaction('conversations','readwrite'),store=tx.objectStore('conversations');
      for(const record of rows){
        const key=verifiedCharacterKey(scope,record?.botId);
        if(key&&liveVerifiedCharacterScopes.get(record)===scope&&record.schema==='ds-research-character-v1'&&record.fetchStatus==='present'&&!record.lastRefreshError)
          store.put({conversationId:key,scope,record,verifiedAt:Date.now()});
      }
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Historical character checkpoint failed'));
    });}finally{if(db!==exportDb)db.close();}
  }
  async function clearResearchCheckpoints(preserveVerifiedCharacters=false) {
    characterCheckpointCache.clear();
    // Only this research pilot's own IndexedDB records are cleared.
    // Existing downloaded ZIP files and all other QoL data are untouched.
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('conversations', 'readwrite');
        const store=tx.objectStore('conversations');
        // Retain verified character snapshots separately; reset every mutable
        // conversation, selection, and character checkpoint as before.
        if(preserveVerifiedCharacters){
          store.delete(IDBKeyRange.upperBound(VERIFIED_CHARACTER_PREFIX,true));
          store.delete(IDBKeyRange.lowerBound(VERIFIED_CHARACTER_PREFIX+'\uffff'));
        }else store.clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || Error('Could not reset research checkpoints'));
        tx.onabort = () => reject(tx.error || Error('Research checkpoint reset was cancelled'));
      });
    } finally { if (db !== exportDb) db.close(); }
  }
  async function measureDiscovery(name,fn) {const started=performance.now();try{return await fn();}finally{addPhase(name,performance.now()-started);}}
  async function retry(operation, label, max = 3) {
    let last;
    for (let attempt = 0; attempt < max; attempt++) {
      ensureNotCancelled();
      try { return await operation(); } catch (error) {
        last = error;
        if(speedAccountId){
          const willRetry=attempt+1<max&&speedFailureRetryable(error);
          speedTrace('speed-discovery-request-failure',{failureClass:speedFailureClass(error),responseStatus:Number(error?.httpStatus)||0,retryCount:attempt,willRetry});
          if(!willRetry)break; // never retry authentication, account change or 429
          addPhase('discoveryRetries',0);await paceDelay(attempt===0?1000:2500);continue;
        }
        const http = Number(error?.httpStatus || 0);
        if (error?.status==='bridge-request-not-acknowledged' || (http && ![408, 425, 429].includes(http) && http < 500) || attempt + 1 === max) break;
        update(`${label}: retry ${attempt + 1}/${max - 1}...`);
        await sleep([800, 1800][attempt] || 2500);
      }
    }
    throw last;
  }
  async function speedNativeRequest(action, fields={}) {
    ensureNotCancelled();
    if(window.__DSQ_TAB_GATE__?.paused||DS.state?.settings?.enabled!==true||DS.state?.settings?.showBulkChatResearchExport!==true||location.pathname!=='/chats'||new URLSearchParams(location.search).get('ds-research-export')!=='1')throw Error('Research Export is disabled or this tab has left the export page.');
    window.DSCardTokenBridgeLoader?.ensure?.();
    for(let i=0;i<30&&document.documentElement?.getAttribute('data-dsq-your-stats-bridge')!=='1';i++) {
      await sleep(100);ensureNotCancelled();
    }
    if(document.documentElement?.getAttribute('data-dsq-your-stats-bridge')!=='1')throw Error('Native account reader not ready. Reload My Chats.');
    const requestStarted=performance.now();speedBridgePending++;
    const result=await new Promise((resolve,reject)=>{
      const requestId=crypto.randomUUID(),event='ds-qol-your-stats-response-v1';
      const finish=(error,value)=>{clearTimeout(timer);window.removeEventListener(event,on);error?reject(error):resolve(value);};
      const on=e=>{try{if(typeof e.detail!=='string')return;const parseAt=performance.now(),d=JSON.parse(e.detail);if(d.requestId===requestId){addPhase('speedResponseParse',performance.now()-parseAt);finish(null,d);}}catch{}};
      const timer=setTimeout(()=>finish(speedPageError('bridge-timeout','Speed export native reader timed out. Reload My Chats and resume.')),action==='history'?52000:28000);
      window.addEventListener(event,on);
      try{window.dispatchEvent(new CustomEvent('ds-qol-your-stats-request-v1',{detail:JSON.stringify({requestId,action,researchSpeed:true,accountId:speedAccountId,...fields})}));}
      catch(e){finish(e);}
    }).catch(error=>{addPhase('speedBridgeTimingUnavailable',0);throw error;}).finally(()=>{speedBridgePending--;const elapsed=performance.now()-requestStarted;addPhase('speedBridgeRoundTrip',elapsed);if(action==='history')addPhase('speedHistoryBridgeRoundTrip',elapsed);});
    const t=result?.timing;
    if(t&&t.version===1){
      const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=120000;
      for(const [field,label] of [['fetchBodyMs','speedNativeFetchBody'],['decodeMs','speedNativeDecode'],['handlerMs','speedBridgeHandler'],['serializeMs','speedResponseSerialize']])if(valid(t[field]))addPhase(label,t[field]);
      if(valid(t.handlerMs)&&valid(t.fetchBodyMs)){
        const nonFetch=Math.max(0,t.handlerMs-t.fetchBodyMs);addPhase('speedBridgeNonFetchWall',nonFetch);
        if(action==='history')addPhase('speedHistoryBridgeNonFetchWall',nonFetch);
      }
      if(action==='history'&&valid(t.fetchBodyMs)){
        addPhase('speedHistoryNativeFetchBody',t.fetchBodyMs);
        if(t.fetchBodyMs>=1000)addPhase('speedHistoryNativeSlow1s',0);
        if(t.fetchBodyMs>=5000)addPhase('speedHistoryNativeSlow5s',0);
      }
      if(Number.isInteger(t.nativeRequests)&&t.nativeRequests>=0&&t.nativeRequests<=2)for(let i=0;i<t.nativeRequests;i++)addPhase('speedNativeRequests',0);
      if(Number.isInteger(t.accountRequests)&&t.accountRequests>=0&&t.accountRequests<=1)for(let i=0;i<t.accountRequests;i++)addPhase('speedAccountRequests',0);
      addPhase('speedBridgeTimingReceived',0);
    }else addPhase('speedBridgeTimingUnavailable',0);
    ensureNotCancelled();
    if(!result?.ok)throw speedPageError(result?.code||'native-read-failure',result?.error||'Native read failed; resume after checking the session.',result);

    return result;
  }
  // Bearer rotation is not account change. The bridge deliberately discards a
  // response captured under a changed token. Only a new successful /v2/users
  // identity check on the *new* bearer permits restarting the identical read.
  // No token material, account IDs, bot IDs or cursors enter the trace.
  async function speedNativeReadWithRotationRecovery(action,fields={},context={}){
    const expected=speedAccountId;
    if(!expected||!['list','history'].includes(action))throw Error('Verified Speed account required.');
    const original={...fields};
    let recovered=0;
    for(;;){
      ensureNotCancelled();
      if(speedAccountId!==expected)throw speedPageError('account-changed','Native account changed; Speed checkpoint retained.');
      try{
        const result=await speedNativeRequest(action,original);
        if(recovered)speedTrace('speed-session-rotation-recovery',{operation:action,pageIndex:Number.isSafeInteger(context.pageIndex)?context.pageIndex:0,accountVerification:'unchanged',outcome:'resumed',retryCount:recovered});
        return result;
      }
      catch(error){
        ensureNotCancelled();
        const status=Number(error?.httpStatus)||0;
        // Authentication, authorization, throttling and genuine HTTP failure
        // are not ordinary rotation and must not be retried by this path.
        if(error?.code!=='session-changed'||status!==0&&(status<200||status>=300)||recovered>=2){error.sessionRecoveryAttempts=recovered;throw error;}
        const evidence={operation:action,pageIndex:Number.isSafeInteger(context.pageIndex)?context.pageIndex:0,responseStatus:status,retryCount:recovered,accountVerification:'pending'};
        speedTrace('speed-session-rotation-observed',evidence);
        let account;
        try{
          await paceDelay(recovered===0?1000:2500,'speedSessionRecoveryPacing');
          ensureNotCancelled();
          // account action always performs a fresh native profile read; do not
          // use cached identity, JWT claims alone, or the old account result.
          account=await speedNativeRequest('account');
          ensureNotCancelled();
        }catch(verificationError){
          ensureNotCancelled();
          speedTrace('speed-session-rotation-recovery',{...evidence,accountVerification:'unavailable',outcome:'stopped'});
          const failure=speedPageError('account-unverified','New native session could not be verified; saved Speed progress retained.',{httpStatus:Number(verificationError?.httpStatus)||0});
          failure.sessionRecoveryAttempts=recovered;throw failure;
        }
        if(!account?.id){speedTrace('speed-session-rotation-recovery',{...evidence,accountVerification:'unavailable',outcome:'stopped'});throw speedPageError('account-unverified','New native session returned no account identity; saved Speed progress retained.');}
        if(account.id!==expected||speedAccountId!==expected){
          speedTrace('speed-session-rotation-recovery',{...evidence,accountVerification:'changed',outcome:'stopped'});
          throw speedPageError('account-changed','Native account changed; saved Speed progress retained.');
        }
        recovered++;
        addPhase('speedSessionRotationRetries',0);
        speedTrace('speed-session-rotation-recovery',{...evidence,accountVerification:'unchanged',outcome:'retry-same-request',retryCount:recovered});
        update('Native session refreshed; verified same account. Retrying the interrupted '+(action==='history'?'history page':'conversation list page')+'…');
      }
    }
  }
  async function researchListPage(options) {
    if(!speedAccountId)return DS.fetchConversationListPage(options);
    addPhase('speedListAttempts',0);
    const r=await speedNativeReadWithRotationRecovery('list',{botId:options.botId||undefined,cursor:options.lastId||undefined});
    if(!Array.isArray(r.rows)||r.rows.some(row=>!UUID.test(String(row?.id||''))||!UUID.test(String(row?.character_id||''))||(options.botId&&String(row.character_id).toLowerCase()!==options.botId)))throw Error('Native chat list returned an invalid conversation identity; Speed snapshot remains resumable.');
    addPhase('speedListAccepted',0);
    return {data:r.rows};
  }
  async function researchHistoryPage(botId,conversationId,options) {
    if(!speedAccountId)return (DS.fetchChatHistoryPageShared||DS.fetchChatHistoryPage)(botId,conversationId,options);
    addPhase('speedHistoryAttempts',0);
    const r=await speedNativeReadWithRotationRecovery('history',{botId,conversationId,cursor:options.lastId||undefined,limit:options.limit},{pageIndex:options.pageIndex});
    return {httpStatus:r.httpStatus,data:{messages:r.rows,num_messages:r.expected,userPersona:r.personaId?{id:r.personaId,name:r.personaName}:null}};
  }
  const SPEED_HISTORY_MAX_ROWS=10000; // match the native bridge, independent of requested limit
  const SPEED_FAILURE_CODES=new Set(['http','authentication','account-changed','account-unverified','session-changed','reader-busy','bridge-timeout','timeout','network-error','response-unavailable','response-too-large','malformed-json','unexpected-structure','page-too-large','empty-first-page','pagination-stalled','invalid-message','conflicting-message','incomplete-history','page-limit','native-read-failure','cancelled','interrupted','unclassified']);
  const SPEED_RESPONSE_SHAPES=new Set(['unknown','invalid-json','top-level-array','nested-messages-array','messages-array','null','non-object','messages-missing','messages-null','messages-not-array']);
  function speedPageError(code,message,detail={}){
    return Object.assign(Error(message),{code:SPEED_FAILURE_CODES.has(code)?code:'unclassified',httpStatus:Number(detail.httpStatus)||0,
      observedStructure:SPEED_RESPONSE_SHAPES.has(detail.observedStructure)?detail.observedStructure:'unknown',
      observedRows:Number.isSafeInteger(detail.observedRows)?detail.observedRows:null});
  }
  function speedFailureClass(error){
    if(cancelled || error?.message==='cancelled')return 'cancelled';
    if(error?.name==='AbortError' || error?.code==='interrupted' || error?.status==='export-route-changed' || error?.message==='Research Export page changed. Saved checkpoints are retained.')return 'interrupted';
    const status=Number(error?.httpStatus)||0;
    if(status===401||status===403)return 'authentication';
    if(status===429)return 'rate-limit';
    if(status===404||status===410)return 'history-unavailable';
    if(status===408||status===425||status>=500)return 'temporary-http';
    return SPEED_FAILURE_CODES.has(error?.code)?error.code:'unclassified';
  }
  function speedFailureRetryable(error){
    return ['temporary-http','network-error','timeout','bridge-timeout','reader-busy','response-unavailable',
      'malformed-json','unexpected-structure','page-too-large','empty-first-page','pagination-stalled','invalid-message','conflicting-message','incomplete-history'].includes(speedFailureClass(error));
  }
  function speedPageEvidence(error,pageIndex,retryCount){
    return {failureClass:speedFailureClass(error),pageIndex,retryCount,sessionRecoveryAttempts:Number(error?.sessionRecoveryAttempts)||0,responseStatus:Number(error?.httpStatus)||0,
      expectedStructure:'object.messages-array-max-'+SPEED_HISTORY_MAX_ROWS,observedStructure:SPEED_RESPONSE_SHAPES.has(error?.observedStructure)?error.observedStructure:'unknown',observedRows:Number.isSafeInteger(error?.observedRows)?error.observedRows:null};
  }
  function speedTrace(event,counts={}){
    try{const terminal=['speed-part-verified','speed-resource-cleanup','speed-terminal-completion'].includes(event);if(terminal||DS.isDiagnosticTraceActive?.('normal'))DS.traceEvent?.('research-export',event,{mode:'speed',...counts},{critical:terminal||event==='speed-history-failure'||event==='speed-interruption'});}catch{}
  }
  // Read-only, sequential, page-local retries. Do not mutate the accepted
  // cursor or accumulated messages until a page has passed validation.
  async function readSpeedHistory(entry,checkpointProgress){
    let lastId='',pageSize=200,pages=0,expected=null,header=null,terminalEvidence=null;
    const byId=new Map(),seenCursors=new Set();let previousOldest=null;
    const listed=Number.isSafeInteger(entry.expectedMessages)&&entry.expectedMessages>=0?entry.expectedMessages:null;
    while(pages<2000){
      ensureNotCancelled();let accepted;
      for(let attempt=0;attempt<3;attempt++){
        ensureNotCancelled();
        try{
          const res=await researchHistoryPage(entry.botId,entry.conversationId,{limit:pageSize,lastId,pageIndex:pages+1});
          const data=res?.data,rows=data?.messages;
          const fail=(code,message)=>{throw speedPageError(code,message,{httpStatus:Number(res?.httpStatus)||200,observedStructure:Array.isArray(rows)?'messages-array':'messages-missing',observedRows:Array.isArray(rows)?rows.length:null});};
          if(!Array.isArray(rows))fail('unexpected-structure','Native history has no message array.');
          if(rows.length>SPEED_HISTORY_MAX_ROWS)fail('page-too-large','Native history exceeded the safe response row limit.');
          const count=nativeCount(data.num_messages);
          const known=pages===0?(count??listed):expected;
          if(!rows.length&&pages===0&&known!==0)fail('empty-first-page','Empty first history page without a confirmed zero message count.');
          const batch=new Map();
          for(const row of rows){
            if(!UUID.test(String(row?.id||''))||(row.conversation_id!=null&&String(row.conversation_id).toLowerCase()!==entry.conversationId.toLowerCase()))fail('invalid-message','History message ID or conversation identity is invalid.');
            const id=String(row.id),clean=safeRaw(row),prior=batch.get(id)||byId.get(id);
            if(prior&&JSON.stringify(prior)!==JSON.stringify(clean))fail('conflicting-message','Conflicting message content under one ID.');
            if(!prior)batch.set(id,clean);
          }
          const oldest=rows.at(-1),next=String(oldest?.id||'');
          if(rows.length&&(!batch.size||next===lastId||seenCursors.has(next)))fail('pagination-stalled','History pagination stopped advancing.');
          if(!rows.length&&previousOldest?.prev_id)fail('incomplete-history','Empty continuation page while an older message is still referenced.');
          const total=byId.size+batch.size;
          // Native count metadata can differ from returned history. A short
          // page with a discrepancy needs an explicit end check rather than
          // silently treating the short page as proof of completeness.
          let end=null;
          if(!rows.length)end='empty-page';
          else if(Object.hasOwn(oldest,'prev_id')&&!oldest.prev_id)end='explicit-root';
          else if(rows.length<Math.min(pageSize,100)&&!oldest.prev_id&&(known===null||known===total))end='short-page';
          if(end&&oldest?.prev_id&&!byId.has(String(oldest.prev_id))&&!batch.has(String(oldest.prev_id)))fail('incomplete-history','History ended with an unresolved older message reference.');
          if(rows.length>pageSize)speedTrace('speed-history-expanded-page',{pageIndex:pages+1,retryCount:attempt,responseStatus:Number(res?.httpStatus)||200,requestedPageLimit:pageSize,observedStructure:'messages-array',observedRows:rows.length,...checkpointProgress()});
          accepted={data,count:known,batch,next,end,oldest};break;
        }catch(error){
          if(cancelled)throw Error('cancelled');
          if(error?.message==='cancelled')throw error;
          const evidence={...speedPageEvidence(error,pages+1,attempt),requestedPageLimit:pageSize};
          const smaller=pageSize>50&&(['response-too-large','page-too-large'].includes(error?.code)||[413].includes(Number(error?.httpStatus))||(pages===0&&[400,422].includes(Number(error?.httpStatus))));
          const retryable=(smaller||speedFailureRetryable(error))&&attempt<2;
          if(smaller&&retryable)pageSize=pageSize>100?100:50;
          speedTrace('speed-history-failure',{...evidence,willRetry:retryable,...checkpointProgress()});
          if(!retryable){error.speedEvidence=evidence;throw error;}
          addPhase('speedHistoryRetries',0);
          update(`Speed history page ${pages+1}: ${evidence.failureClass}; retry ${attempt+1}/2…`);
          await paceDelay(attempt===0?1000:2500,'speedHistoryRetryPacing');
        }
      }
      if(!accepted)throw speedPageError('unclassified','History page was not accepted.');
      if(!pages){expected=accepted.count;header=safeRaw(Object.fromEntries(Object.entries(accepted.data).filter(([k])=>k!=='messages')));}
      for(const [id,row] of accepted.batch)byId.set(id,row);
      pages++;addPhase('speedHistoryAccepted',0);previousOldest=accepted.oldest;
      if(accepted.end){terminalEvidence=accepted.end;break;}
      seenCursors.add(accepted.next);lastId=accepted.next;
      await paceDelay(260,'speedHistoryPagePacing');
    }
    if(!terminalEvidence)throw speedPageError('page-limit','History exceeded safe page limit; checkpoint retained.');
    const messages=[...byId.values()].reverse();
    const countWarning=expected!==null&&expected!==messages.length?`Listed ${expected}; API returned ${messages.length}`:null;
    addPhase(terminalEvidence==='empty-page'?'speedHistoryEndEmpty':terminalEvidence==='short-page'?'speedHistoryEndShort':'speedHistoryEndRoot',0);
    if(countWarning)addPhase('speedHistoryCountDiscrepancies',0);
    // Completion refers to the observed pagination, not proof that the
    // native count or every historical revision agrees with it.
    return {messages,header,pages,expected,complete:true,countWarning,terminalEvidence,
      newestMessageId:String(messages.at(-1)?.id||''),lastCheckedAt:Date.now(),
      sync:{mode:'speed-full',fetchedPages:pages},error:null};
  }
  // Native counters are advisory and zero is an observed value, not missing data.
  function nativeCount(value) {
    return (typeof value==='number'||(typeof value==='string'&&/^\d+$/.test(value)))&&Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):null;
  }
  function countWarningFor(expected,retrieved){return expected!==null&&expected!==retrieved?`Listed ${expected}; API returned ${retrieved}`:null;}
  function reportedHistoryCount(entry,history){return nativeCount(history.expected)??nativeCount(history.header?.num_messages)??nativeCount(entry.expectedMessages)??nativeCount(entry.row?.num_messages)??nativeCount(entry.row?.message_count);}
  function historyEvidence(entry,history){
    const expected=reportedHistoryCount(entry,history),seen=new Set(),predecessors=new Set();
    let user=0,bot=0,other=0,alternatives=0,nonAlternatives=0,unknownAlternative=0,duplicateRows=0,invalidIds=0;
    for(const m of history.messages){if(!UUID.test(m?.id||'')){invalidIds++;continue;}const id=m.id.toLowerCase();if(seen.has(id)){duplicateRows++;continue;}seen.add(id);if(UUID.test(m.prev_id||''))predecessors.add(m.prev_id.toLowerCase());if(m?.role==='user')user++;else if(m?.role==='bot'){bot++;if(m.is_alternative===true)alternatives++;else if(m.is_alternative===false)nonAlternatives++;else unknownAlternative++;}else other++;}
    const retrieved=seen.size,unresolvedPredecessorIds=[...predecessors].filter(id=>!seen.has(id)).length;
    const terminal=history.terminalEvidence||null,mode=history.sync?.mode||null;
    const pagination=history.complete!==true||mode==='catch-up-failed'||duplicateRows||invalidIds?'incomplete-or-reused':mode==='catch-up'||mode==='unchanged'&&!history.sync?.fullAudit?'retained-checkpoint-not-full-reread':terminal==='explicit-root'||terminal==='empty-page'||terminal==='short-page'?'observed-terminal': 'unverified';
    return {schema:'dsq-research-history-evidence-v1',nativeCounts:{listMessageCount:nativeCount(entry.row?.message_count),listNumMessages:nativeCount(entry.row?.num_messages),historyNumMessages:nativeCount(history.header?.num_messages),expected,expectedSource:expected===null?'unknown':nativeCount(history.header?.num_messages)===expected?'history-num_messages':nativeCount(entry.row?.num_messages)===expected?'list-num_messages':nativeCount(entry.row?.message_count)===expected?'list-message_count':'retained-expected-count'},retrievedRows:history.messages.length,retrievedUniqueMessages:retrieved,duplicateRows,invalidIds,observedPredecessors:{distinct:predecessors.size,notInSnapshot:unresolvedPredecessorIds},nativeMinusRetrieved:expected===null?null:expected-retrieved,nativeCountAgreement:expected===null?'unknown':expected===retrieved?'matched':expected<retrieved?'retrieved-exceeds-native':'native-exceeds-retrieved',nativeCountPolicy:'advisory-includes-regeneration-and-deletion-not-active-history-length',observedRoles:{user,bot,other},observedAlternatives:{explicit:alternatives,explicitNonAlternative:nonAlternatives,unknown:unknownAlternative},pagination:{status:pagination,terminalEvidence:terminal,pages:history.pages??null,syncMode:mode},independentCompleteness:'not-established',orphanedCheckpointMessages:history.orphanedMessages?.length||0};
  }
  function getConversation(row, fallback = null) {
    const declaredBot = String(row?.character_id || row?.character?.id || '').toLowerCase();
    if (declaredBot && fallback?.botId && declaredBot !== fallback.botId) return null;
    const botId = declaredBot || fallback?.botId || '';
    const conversationId = String(row?.id || row?.conversation_id || '').toLowerCase();
    if (!UUID.test(botId) || !UUID.test(conversationId)) return null;
    return { botId, conversationId,
      botName: String(row?.character?.name || row?.character_name || row?.title || fallback?.botName || '').slice(0, 150),
      expectedMessages: nativeCount(row?.num_messages) ?? nativeCount(row?.message_count), row: safeRaw(row) };
  }
  function listActivityStamp(entry) {
    const row=entry?.row || {};
    const marker=row.last_message_at ?? row.last_activity_at ?? row.updated_at ??
      row.last_message_id ?? row.last_message?.id ?? row.lastMessageAt ?? row.updatedAt;
    return marker == null ? '' : String(marker).slice(0,120);
  }
  function recentBotChanged(current,previous) {
    if (!previous || current.conversationId !== previous.conversationId ||
        current.expectedMessages !== previous.expectedMessages) return true;
    const next=listActivityStamp(current), old=listActivityStamp(previous);
    return !!(next && old && next!==old);
  }
  async function newestBots(limit, refresh = false, incremental = false) {
    // An All-bots scan follows pagination until the API ends. Checkpoint page
    // progress to avoid starting from page one after cancellation or reload.
    const key = '__recent_bot_scan__';
    const prior = await withStore('get', key);
    // The global /v2/conversations endpoint uses the *character* ID as its
    // last_id cursor, unlike the per-bot conversation endpoint. Invalidate
    // earlier research checkpoints made with conversation IDs. Keep the
    // downloaded per-conversation histories and Memories untouched.
    const cursorScheme = 'global-character-id-v1';
    if (incremental && refresh) {
      // A normal scan is a RECENT HEAD scan, not a full account traversal.
      // Retain complete older discovery records and merge new bot IDs into them.
      // The site may reorder old bots after new messages; never interpret an
      // absent old ID on the recent pages as a deleted conversation.
      const known = prior?.cursorScheme === cursorScheme && Array.isArray(prior.bots)
        ? prior.bots.filter(b => UUID.test(b?.botId)) : [];
      const oldIds = new Set(known.map(b => b.botId));
      const oldBots = new Map(known.map(b => [b.botId,b]));
      const recent = [], found = new Set(), cursors = new Set();
      let cursor = '', page = 0, knownRun = 0, hitEnd = false;
      const recentTarget = Math.min(limit === 'all' ? 120 : limit, 120);
      const pageCap = known.length ? 4 : 2; // only the recent head, never an all-bots traversal
      while (page < pageCap) {
        ensureNotCancelled();
        update(`Finding newest conversations: page ${page + 1} · ${recent.length} recent bots checked`);
        const response = await measureDiscovery('discoveryGlobalRequests',()=>retry(() => researchListPage({limit:100,lastId:cursor}), 'Finding newest bots'));
        const rows = response?.data;
        if (!Array.isArray(rows)) throw Error('Recent conversation list returned an unexpected response');
        page++;
        if (!rows.length) { hitEnd = true; break; }
        for (const row of rows) {
          const item = getConversation(row);
          if (!item || found.has(item.botId)) continue;
          found.add(item.botId); item.recentHead = true;
          item.recentChanged=recentBotChanged(item,oldBots.get(item.botId));
          recent.push(item);
          knownRun = oldIds.has(item.botId) ? knownRun + 1 : 0;
        }
        if (rows.length < 100) { hitEnd = true; break; }
        // After two recent pages, a long run of previously known bots is a
        // bounded catch-up checkpoint. Full scan remains available when an
        // exhaustive older-bot search is needed.
        if (page >= 2 && recent.length >= recentTarget && knownRun >= 80) break;
        if (limit !== 'all' && recent.length >= limit && knownRun >= 50) break;
        const tail = rows.at(-1);
        const next = String(tail?.character_id || tail?.character?.id || '').toLowerCase();
        if (!UUID.test(next) || next === cursor || cursors.has(next))
          throw Error('Recent bot discovery stopped advancing; saved selection was not replaced');
        cursors.add(next); cursor = next;
        await paceDelay(300);
      }
      const merged = [...recent];
      for (const bot of known) if (!found.has(bot.botId)) { merged.push(bot); found.add(bot.botId); }
      const selected = limit === 'all' ? merged : merged.slice(0,limit);
      if (!selected.length) throw Error('No recent conversations found');
      const fullCoverage = hitEnd || (prior?.limit === 'all' && prior?.state === 'complete' && !prior?.recentOnly);
      // Keep prior whole-account cache when a smaller numerical scope is
      // selected later; a narrow scan must not discard an exhaustive index.
      const retained = prior?.limit === 'all' ? merged : selected;
      await withStore('put', {conversationId:key, limit:prior?.limit === 'all'?'all':limit,
        cursorScheme,bots:retained,cursors:[],lastId:'',pages:page,state:fullCoverage?'complete':'recent-head',
        recentOnly:true,recentCoverage:fullCoverage?'complete-index-reused':'recent-window-only',updatedAt:Date.now()});
      progressTick(selected.length,selected.length,
        `${recent.length} recent bots · ${Math.max(0,selected.length-recent.length)} previously known bots reused · ${page} pages`);
      return selected;
    }
    const resume = prior?.limit === limit && prior?.cursorScheme === cursorScheme &&
      Array.isArray(prior?.bots) && (prior.state === 'scanning' || (!refresh && prior.state === 'complete' && !prior.recentOnly));
    const bots = resume ? prior.bots : [];
    const seenBots = new Set(bots.map(b => b.botId));
    const seenCursors = new Set(resume && Array.isArray(prior.cursors) ? prior.cursors : []);
    let lastId = resume ? String(prior.lastId || '') : '';
    let page = resume ? Number(prior.pages || 0) : 0;
    let done = resume && prior.state === 'complete';
    while (!done && (limit === 'all' || bots.length < limit)) {
      ensureNotCancelled();
      update(`Finding ${limit === 'all' ? 'all' : `up to ${limit}`} recent bots: ${bots.length} found (${page} pages checked)...`);
      progressTick(bots.length,limit === 'all' ? null : limit,`${bots.length} distinct bots · ${page} pages checked`);
      const response = await measureDiscovery('discoveryGlobalRequests',()=>retry(() => researchListPage({limit:100,lastId}), 'Finding recent bots'));
      const rows = response?.data;
      if (!Array.isArray(rows)) throw Error('Conversation list returned an unexpected response');
      page++;
      if (!rows.length) { done=true; break; }
      for (const row of rows) {
        const item = getConversation(row);
        if (!item || seenBots.has(item.botId)) continue;
        seenBots.add(item.botId); bots.push(item);
        if (limit !== 'all' && bots.length >= limit) break;
      }
      if ((limit !== 'all' && bots.length >= limit) || rows.length < 100) { done=true; break; }
      const finalRow = rows.at(-1);
      const next = String(finalRow?.character_id || finalRow?.character?.id || '').toLowerCase();
      if (!UUID.test(next)) throw Error('Recent-bot page has no valid next bot ID');
      if (next === lastId || seenCursors.has(next))
        throw Error('Recent-bot pagination repeated a page; the scan is not complete');
      seenCursors.add(next); lastId=next;
      // Save often enough for long scans, without writing a growing list on
      // every page. A few repeated pages after a crash are safe to dedupe.
      if(page%5===0){
        const results=await Promise.allSettled([withStore('put',{conversationId:key,limit,cursorScheme,bots,cursors:[...seenCursors],lastId,pages:page,state:'scanning'}),paceDelay(300)]);
        for(const result of results)if(result.status==='rejected')throw result.reason;
      }else await paceDelay(300);
    }
    await withStore('put', {conversationId:key,limit,cursorScheme,bots,
      cursors:[...seenCursors],lastId,pages:page,state:'complete'});
    progressTick(bots.length,bots.length,`${bots.length} bots found · ${page} pages checked`);
    return bots;
  }
  async function scanBotConversations(seed) {
    const entries = []; const seen = new Set(); const cursors = new Set();
    let lastId = '', page = 0;
    while (true) {
      ensureNotCancelled();
      const response = await measureDiscovery('discoveryPerBotRequests',()=>retry(() => researchListPage({botId:seed.botId,limit:100,lastId}), 'Finding bot conversations'));
      const rows = response?.data;
      if (!Array.isArray(rows)) throw Error('Bot conversations returned an unexpected response');
      page++;
      for (const row of rows) {
        const item = getConversation(row,seed);
        if (!item) throw Error('Bot conversation had an invalid ID or belonged to another bot');
        if (!seen.has(item.conversationId)) {seen.add(item.conversationId);entries.push(item);}
      }
      if (rows.length < 100) break;
      const next=String(rows.at(-1)?.id || rows.at(-1)?.conversation_id || '').toLowerCase();
      if (!UUID.test(next) || next===lastId || cursors.has(next))
        throw Error('Bot conversation pagination stopped advancing');
      cursors.add(next);lastId=next;
      await paceDelay(300);
    }
    if (!entries.length || !seen.has(seed.conversationId))
      throw Error(`Per-bot chat list did not include the known conversation for ${seed.botName || seed.botId}`);
    // The list metadata is current only after this live per-bot scan. Older
    // cached rows must not be mistaken for a fresh no-change confirmation.
    const listVerifiedAt = Date.now();
    for (const entry of entries) entry.listVerifiedAt = listVerifiedAt;
    return entries;
  }
  function chooseAllBotConversations(groups) {
    // The selected number of BOTS never limits how many conversations they have.
    // Export every chat under each selected bot, with its own history and Memories.
    const selected = [], ownerByConversation = new Map();
    for (const group of groups) {
      for (const entry of group.entries) {
        if (!UUID.test(entry.conversationId) || entry.botId !== group.botId)
          throw Error('Conversation scan returned a mismatched bot or chat ID');
        const owner = ownerByConversation.get(entry.conversationId);
        if (owner && owner !== entry.botId)
          throw Error('Conversation ID unexpectedly belongs to multiple bots');
        if (owner) continue; // Same chat may appear twice across paged API results.
        ownerByConversation.set(entry.conversationId,entry.botId);
        selected.push(entry);
      }
    }
    return selected;
  }
  function selectionNote(selection) {
    const d=selection.discovery;
    const multi=d.multipleBots.map(g=>`${g.name||g.botId.slice(0,8)} (${g.conversations})`).slice(0,8);
    return `Scanned ${d.scannedBots} ${d.scannedBots === 1 ? 'bot' : 'bots'}; ${d.discoveredConversations} conversations found. `+
      `${d.multipleBots.length} ${d.multipleBots.length === 1 ? 'bot has' : 'bots have'} multiple chats${multi.length?`: ${multi.join(', ')}`:''}. `+
      `All ${selection.entries.length} conversations selected across ${d.scannedBots} ${d.scannedBots === 1 ? 'bot' : 'bots'}.`;
  }
  async function discoverSelection(limit, refresh = false, quick = false, priorSelection = null, emptyExclusive = false) {
    progressStage('discover',limit === 'all' ? null : limit,'Finding distinct bots…');
    update(`Finding ${limit === 'all' ? 'all available' : `up to ${limit} recent`} distinct bots...`);
    const bots=await newestBots(limit, refresh, quick);
    if(!bots.length)throw Error('No conversations found');
    progressStage('conversations',bots.length,`0/${bots.length} bots checked`);
    // Check every new/changed bot from the global recent-activity feed.
    // Recheck a small head of already-known bots to handle APIs without an
    // activity timestamp; unchanged older bot scans stay in the catalog.
    // Full scan remains exhaustive. Old chats that become active move to the
    // head and are therefore rechecked regardless of their original age.
    const QUICK_SCAN_RECENT_BOTS = 24;
    let rechecked = 0, reused = 0, unverifiedOlder = 0;
    // Reuse the *complete saved selection*, not thousands of separate IDB reads.
    // This also preserves older chats when a partial or transient API response
    // omits them. The normal scan never treats missing older bots as deletions.
    const previous = quick ? priorSelection || await withStore('get','__pilot_selection__') : null;
    const previousByBot = new Map();
    if (quick && Array.isArray(previous?.entries)) {
      for (const entry of previous.entries) {
        if (!UUID.test(entry?.botId) || !UUID.test(entry?.conversationId)) continue;
        if (!previousByBot.has(entry.botId)) previousByBot.set(entry.botId, []);
        previousByBot.get(entry.botId).push(entry);
      }
    }
    const groups=[];let botReadCache=new Map();
    const needsRefresh=(seed,index)=>{
      const prior=previousByBot.get(seed.botId),at=Number(prior?.[0]?.listVerifiedAt||0);
      return refresh&&(!quick||(seed.recentHead&&(index<QUICK_SCAN_RECENT_BOTS||seed.recentChanged||!!(at&&Date.now()-at>7*86400000)||!prior?.length)));
    };
    for(let i=0;i<bots.length;i++) {
      ensureNotCancelled();
      const seed=bots[i],key=`__bot_scan_${seed.botId}`;
      const priorEntries = previousByBot.get(seed.botId);
      const priorScanAt=Number(priorEntries?.[0]?.listVerifiedAt || 0);
      const tooOld=!!(seed.recentHead && priorScanAt && Date.now()-priorScanAt>7*86400000);
      const mustRefresh = refresh && (!quick || (seed.recentHead &&
        (i < QUICK_SCAN_RECENT_BOTS || seed.recentChanged || tooOld || !priorEntries?.length)));
      if (mustRefresh || i % 250 === 0)
        update(`${quick ? 'Updating recent' : 'Checking'} bot ${i+1}/${bots.length} · ${seed.botName||seed.botId}`);
      let cached = null;
      if (!mustRefresh && priorEntries?.length) cached={entries:priorEntries,state:'complete'};
      if (!mustRefresh && !cached && !emptyExclusive) {
        // Read at most 24 bot-list checkpoints at a time; never use the cache
        // for explicit fresh/refresh requests and never advance on read failure.
        if(!botReadCache.has(key)){
          const keys=bots.slice(i,i+24).filter((b,j)=>!needsRefresh(b,i+j)&&!previousByBot.get(b.botId)?.length).map(b=>'__bot_scan_'+b.botId);
          botReadCache=await readBotDiscoverySlice(keys);
          for(const k of keys)if(!botReadCache.has(k))botReadCache.set(k,null);
        }
        cached=botReadCache.get(key);botReadCache.delete(key);
      }
      if (mustRefresh || !cached || cached.state!=='complete' || !Array.isArray(cached.entries)) {
        if (quick && !mustRefresh && i >= QUICK_SCAN_RECENT_BOTS) {
          // Initial recent scan must never silently turn into an exhaustive
          // API crawl just because old per-bot scan records are absent.
          unverifiedOlder++;
          continue;
        }
        const entries=await scanBotConversations(seed);
        cached={conversationId:key,state:'complete',entries,createdAt:Date.now()};
        // Both the durable checkpoint and the full post-request spacing
        // must complete before the next native request. Overlap only local
        // persistence with the existing minimum delay.
        const settled=await Promise.allSettled([withStore('put',cached),paceDelay(300)]);
        for(const result of settled)if(result.status==='rejected')throw result.reason;
        rechecked++;
      } else reused++;
      groups.push({botId:seed.botId,botName:seed.botName,entries:cached.entries});
      if (i % 25 === 0 || i + 1 === bots.length)
        progressTick(i+1,bots.length,`${i+1}/${bots.length} known bots · ${rechecked} checked live · ${reused} reused`);
      if (quick && i % 125 === 0) await yieldLocal();
    }
    const selected=chooseAllBotConversations(groups);
    boundary('discovery-cache-summary',{mode:speedAccountId?'speed':'normal',cacheHits:reused,cacheMisses:rechecked,unverifiedOlderBots:unverifiedOlder,conversations:selected.length});
    const discovery={mode:'per-bot-all-v2',scannedBots:groups.length,
      scanStrategy: quick ? 'incremental-recent-head-plus-cached-history' : refresh ? 'full-refresh' : 'cached-when-available',
      liveBotChecks: rechecked, reusedBotScans: reused, unverifiedOlderBots: unverifiedOlder,
      olderBotConversationListsMayBeStale: !!(quick && reused),
      discoveredConversations:selected.length,
      multipleBots:groups.filter(g=>g.entries.length>1).map(g=>({botId:g.botId,name:g.botName,conversations:g.entries.length}))};
    const selection={conversationId:'__pilot_selection__',mode:'per-bot-all-v2',limit,entries:selected,discovery,createdAt:Date.now()};
    // Publish the catalog and its compact summary atomically.
    const db=await openDb(), commitAt=performance.now();
    try { await new Promise((resolve,reject)=>{
      const tx=db.transaction('conversations','readwrite'), store=tx.objectStore('conversations');
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Selection checkpoint interrupted'));
      store.put(selection);store.put({conversationId:'__pilot_selection_summary__',limit,conversationCount:selected.length,at:Date.now()});
    }); } finally { if(db!==exportDb)db.close();addPhase('checkpointWrite',performance.now()-commitAt); }
    return selection;
  }
  // A compact verified index separates the retained conversation catalog
  // from the handful of chats which need work today. It is in the SAME IDB
  // store as the export checkpoints; Fresh therefore clears it as well.
  // Never use a row without a verified local ZIP or an independently verified
  // GitHub Research summary. Legacy archives are migrated once, lazily.
  const EXPORT_INDEX_KEY='__pilot_verified_export_index_v1__';
  const AUDIT_INTERVAL_MS=7*86400000;
  function verifiedIndexRow(checkpoint) {
    const history=checkpoint?.history, entry=checkpoint?.entry;
    if (checkpoint?.state!=='verified' || !checkpoint.lastVerifiedPart ||
        history?.complete!==true || !Array.isArray(history.messages) ||
        !history.messages.length || memoryNeedsResume(checkpoint.memory) ||
        !UUID.test(entry?.botId) || !UUID.test(entry?.conversationId)) return null;
    const newest=String(history.messages.at(-1)?.id||'');
    if (!newest || String(history.lastVerifiedMessageId||'')!==newest) return null;
    return {botId:entry.botId,backup:'local',archivePart:String(checkpoint.lastVerifiedPart),
      newestMessageId:newest,savedMessages:history.messages.length,
      listedMessages:nativeCount(entry.expectedMessages),
      activityStamp:listActivityStamp(entry),
      checkedAt:Number(history.lastCheckedAt||history.lastVerifiedAt||checkpoint.at||0),
      fullCheckedAt:Number(history.lastVerifiedAt||checkpoint.at||0)};
  }
  async function loadVerifiedIndex(catalog) {
    let record=await withStore('get',EXPORT_INDEX_KEY);
    if (!record || record.version!==1 || !record.rows || typeof record.rows!=='object') {
      record={conversationId:EXPORT_INDEX_KEY,version:1,rows:{},auditCursor:0};
    }
    let migrated=0,missing=0,dirty=0;
    const pending=catalog.filter(entry=>!Object.hasOwn(record.rows,entry.conversationId));
    for(let i=0;i<pending.length;i+=8){
      ensureNotCancelled();
      const rows=await readVerifiedIndexSlice(pending.slice(i,i+8));
      for(const [id,row] of rows){
        record.rows[id]=row;
        migrated++;dirty++;
        if(row.backup==='pending')missing++;
      }
      if(dirty>=250){await withStore('put',record);dirty=0;}
      if(i%48===0)update(`Preparing incremental export index: ${migrated}/${pending.length} legacy conversations checked`);
      await yieldLocal();
    }
    if(dirty)await withStore('put',record);
    update(`Incremental catalog ready: ${catalog.length} conversations retained · ${migrated} legacy records indexed · ${missing} need backup or repair`);
    return record;
  }
  function verifiedCatalogRowMatches(entry,row,remote) {
    if (!row || row.botId!==entry.botId) return false;
    if (row.backup==='local') {
      if (!row.archivePart || !row.newestMessageId || !(row.savedMessages>0)) return false;
    } else if (row.backup==='github') {
      if (!remote || remote.messageCount!==row.savedMessages ||
          remote.newestMessageId!==row.newestMessageId) return false;
    } else return false;
    // Cached older lists cannot prove freshness, but a new activity in an
    // ancient conversation moves it into the freshly scanned recent head.
    // Never suppress an explicitly changed count or activity fingerprint.
    if (nativeCount(entry.expectedMessages)!==null &&
        entry.expectedMessages!==nativeCount(row.listedMessages)) return false;
    const newer=listActivityStamp(entry);
    if (entry.listVerifiedAt && newer && row.activityStamp && newer!==row.activityStamp) return false;
    return true;
  }
  function buildIncrementalQueue(catalog,index,githubRecords,{fresh=false,verifyAll=false,characterMode='reuse'}={}) {
    if (fresh || verifyAll || characterMode!=='reuse')
      return {work:catalog.slice(),auditIds:new Set(),excluded:0,auditing:0,reason:'full-verification-requested'};
    const rows=index.rows, active=[], retained=[];
    for (const entry of catalog) {
      const row=rows[entry.conversationId];
      if (!verifiedCatalogRowMatches(entry,row,githubRecords.get(entry.conversationId))) {
        active.push(entry);
      } else retained.push(entry);
    }
    // Spread infrequent full-history audits over runs rather than forcing a
    // 3,000+ chat scan every time. No records are deleted by a fast scan.
    const auditIds=new Set();
    const budget=Math.min(8,Math.max(2,Math.ceil(catalog.length/800)));
    const now=Date.now();
    if (retained.length) {
      const cursor=Math.max(0,Math.trunc(Number(index.auditCursor)||0)) % retained.length;
      for (let step=0;step<retained.length && auditIds.size<budget;step++) {
        const entry=retained[(cursor+step)%retained.length];
        const lastFull=Number(rows[entry.conversationId]?.fullCheckedAt||0);
        if (!(lastFull>0) || now-lastFull>=AUDIT_INTERVAL_MS) {
          auditIds.add(entry.conversationId);
          active.push(entry);
        }
      }
      index.auditCursor=(cursor+Math.max(1,Math.ceil(retained.length/10)))%retained.length;
    }
    // New/changed chats first, oldest verification samples afterward.
    return {work:active,auditIds,excluded:catalog.length-active.length,
      auditing:auditIds.size,reason:'recent-changes-and-bounded-audits'};
  }
  // The persisted checkpoint is the history high-water mark. Start at the
  // newest API page and stop as soon as its last saved message is observed.
  // No new API endpoint is needed; a fresh first page is required to see new
  // replies even when the shared page cache contains a recent result.
  function verifiedHistoryAnchor(history) {
    if (history?.complete !== true || !Array.isArray(history.messages) ||
        history.messages.length === 0) return '';
    const seen = new Set();
    for (const row of history.messages) {
      const id = typeof row?.id === 'string' ? row.id : String(row?.id || '');
      if (!id || seen.has(id)) return '';
      seen.add(id);
    }
    return String(history.messages.at(-1).id);
  }
  async function readHistory(entry, previous = null, fullAudit = false) {
    let lastId = '', pageSize = 200, first = true, complete = false, pages = 0;
    let expected = nativeCount(entry.expectedMessages), header = null, terminalEvidence=null;
    const originalAnchor = verifiedHistoryAnchor(previous);
    const anchor = fullAudit ? '' : originalAnchor;
    const byId = new Map(), seenCursors = new Set();
    let anchorFound = false, previousOldest=null;
    while (pages < 2000) {
      ensureNotCancelled();
      let res;
      try {
        res = await retry(() => researchHistoryPage(
          entry.botId, entry.conversationId, {limit:pageSize,lastId,forceRefresh:first}), 'Chat history');
      } catch (error) {
        if (pageSize > 50 && (Number(error?.httpStatus)===413 || ['response-too-large','page-too-large'].includes(error?.code) || (first&&[400,422].includes(Number(error?.httpStatus||0))))) {
          pageSize = pageSize>100?100:50; continue;
        }
        throw error;
      }
      const data = res?.data, rows = data?.messages;
      if (!Array.isArray(rows)) throw Error('Chat history returned no message array');
      if (first) {
        header = safeRaw(Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'messages')));
        expected = nativeCount(data?.num_messages) ?? expected;
        // An unexpectedly empty first page must not erase an existing backup.
        if (originalAnchor && rows.length === 0) throw Error('History API returned an empty page for a saved chat; existing checkpoint kept');
      }
      const parseStart = performance.now();let sliceStart=parseStart;
      for (let i = 0; i < rows.length; i++) {
        const message = rows[i];
        const id = String(message?.id || '');
        if (!UUID.test(id) || (message.conversation_id!=null&&String(message.conversation_id).toLowerCase()!==entry.conversationId.toLowerCase())) throw Error('Invalid message identity; cannot safely verify its order');
        const clean = safeRaw(message);
        if (byId.has(id)) {
          if (JSON.stringify(byId.get(id)) !== JSON.stringify(clean))
            throw Error('Conflicting message content under one ID');
        } else byId.set(id, clean);
        if (anchor && id === anchor) { anchorFound = true; break; }
        if(i&&i%25===0){ensureNotCancelled();if(performance.now()-sliceStart>=8){await yieldLocal();sliceStart=performance.now();ensureNotCancelled();}}
      }
      addPhase('historyParsing', performance.now() - parseStart);
      pages++; first = false;
      if (anchorFound) { complete = true; terminalEvidence='checkpoint-anchor'; break; }
      const oldest = rows.at(-1);
      if(!rows.length&&previousOldest?.prev_id)throw Error('History ended while an older message is still referenced; saved checkpoint kept');
      // A short page alone must not stop a chain that explicitly references older history.
      if (!rows.length || (oldest && Object.hasOwn(oldest, 'prev_id') && !oldest.prev_id) || (rows.length < Math.min(pageSize,100)&&!oldest?.prev_id)) {
        complete = true; terminalEvidence=!rows.length?'empty-page':Object.hasOwn(oldest,'prev_id')&&!oldest.prev_id?'explicit-root':'short-page'; break;
      }
      previousOldest=oldest;
      const next = String(oldest?.id || '');
      if (!next || next === lastId || seenCursors.has(next)) throw Error('History pagination stopped advancing');
      seenCursors.add(next); lastId = next;
      await paceDelay(260);
    }
    if (!complete) throw Error('History exceeded safe page limit; saved checkpoint kept');
    const fetched = [...byId.values()].reverse(); // API pages are newest-first.
    const checkedAt = Date.now();
    if (anchorFound && previous) {
      // A matching newest message with the same native count needs no full
      // history copy, ID map or fresh ZIP chunks. Older edits still require Fresh.
      const newest = previous.messages.at(-1);
      if (fetched.length === 1 && String(fetched[0]?.id) === String(newest?.id) &&
          JSON.stringify(fetched[0]) === JSON.stringify(newest) &&
          expected === nativeCount(previous.expected)) {
        return {...previous, header, expected, countWarning:countWarningFor(expected,previous.messages.length),terminalEvidence,lastCheckedAt:checkedAt,
          sync:{mode:'unchanged',checkedAt,fetchedPages:pages,added:0,updated:0,anchorFound:true}};
      }
      const oldIds = new Map(previous.messages.map((row, i) => [String(row.id), i]));
      const current = [...previous.messages];
      const added = [];
      let changedCount = 0;
      for (const message of fetched) {
        const index = oldIds.get(String(message.id));
        if (index === undefined) added.push(message);
        else if (JSON.stringify(current[index]) !== JSON.stringify(message)) {
          current[index] = message; changedCount++;
        }
      }
      current.push(...added);
      return {
        ...previous, messages: current, header, expected, terminalEvidence, complete: true, error: null,
        newestMessageId: String(current.at(-1)?.id || ''), lastCheckedAt: checkedAt,
        countWarning: countWarningFor(expected,current.length),
        sync: { mode: 'catch-up', checkedAt, fetchedPages: pages,
          added: added.length, updated: changedCount, anchorFound: true }
      };
    }
    if (fullAudit && previous?.complete && Array.isArray(previous.messages) &&
        previous.messages.length===fetched.length &&
        expected===nativeCount(previous.expected)) {
      let identical=true;
      for(let i=0;i<fetched.length;i++) {
        if (JSON.stringify(fetched[i])!==JSON.stringify(previous.messages[i])) {
          identical=false;break;
        }
        if (i%100===0) await yieldLocal();
      }
      if (identical) return {...previous,header,expected, countWarning:countWarningFor(expected,fetched.length),terminalEvidence,lastCheckedAt:checkedAt,
        sync:{mode:'unchanged',checkedAt,fetchedPages:pages,added:0,updated:0,anchorFound:false,fullAudit:true}};
    }
    // The previously saved newest ID disappeared (deleted/regenerated) or
    // history was never completed. Finish the normal full read, never stitch
    // mismatched pagination chains together or silently mark an old history
    // as current. Preserve orphaned checkpoint records separately so nothing
    // saved locally is erased by a full reconciliation.
    const fetchedIds = originalAnchor && previous ? new Set(fetched.map(message => String(message.id))) : null;
    const orphaned = fetchedIds ? previous.messages.filter(message => !fetchedIds.has(String(message.id))) : [];
    const savedIds = originalAnchor && previous ? new Set(previous.messages.map(message => String(message.id))) : null;
    const savedOrphans = previous?.orphanedMessages || [];
    const orphanIds = new Set(fetched.map(message => String(message.id)));
    const orphanedMessages = [];
    for (const message of [...savedOrphans, ...orphaned]) {
      const id = String(message?.id || '');
      if (!id || orphanIds.has(id)) continue;
      orphanIds.add(id); orphanedMessages.push(message);
    }
    return {
      messages: fetched, header, pages, expected, terminalEvidence, complete: true,
      newestMessageId: String(fetched.at(-1)?.id || ''), lastCheckedAt: checkedAt,
      orphanedMessages, // not included in the current-history ZIP
      sync: {mode: fullAudit ? 'full-reconcile-audit' : originalAnchor ? 'full-reconcile-missing-anchor' : 'initial-full',
        checkedAt, fetchedPages: pages, added: savedIds ? fetched.filter(m => !savedIds.has(String(m.id))).length : fetched.length,
        updated: 0, anchorFound: !anchor},
      countWarning: countWarningFor(expected,fetched.length),
      error: null
    };
  }
  // Skip packaging only when an older ZIP has been verified and every
  // required local checkpoint is still complete. This is not a freshness
  // guarantee for edits to older messages or native Memories.
  async function mayReuseVerifiedArchive(previous, entry, history, characterMode) {
    if (history?.sync?.mode !== 'unchanged' || previous?.state !== 'verified' ||
        !previous.lastVerifiedPart || !history.complete ||
        history.sync?.updated || history.sync?.added ||
        previous.history?.lastVerifiedMessageId !== history.newestMessageId ||
        memoryNeedsResume(previous.memory) || characterMode !== 'reuse' ||
        previous.entry?.botId !== entry.botId ||
        previous.entry?.conversationId !== entry.conversationId ||
        nativeCount(previous.entry?.expectedMessages) !== nativeCount(entry.expectedMessages) ||
        String(previous.entry?.botName || '') !== String(entry.botName || '')) return false;
    // Character/Lorebook snapshots have their own expiry and retry policy.
    // Don't hide a refresh just because the chat text itself is unchanged.
    const cached = await readCharacterCheckpoint(`__character_${entry.botId}`);
    const character = cached?.record;
    if (!character || character.schema !== 'ds-research-character-v1' ||
        character.fetchStatus !== 'present' || character.lastRefreshError ||
        Date.now() - Number(cached.at || 0) >= CHARACTER_CACHE_MS ||
        character.linkedLorebooks?.some(book => !book.paginationComplete ||
          ['restricted', 'fetch_failed'].includes(book.status))) return false;
    return true;
  }
  function wasLegacyCountOnlyMismatch(checkpoint) {
    // v0.2.83 originally called a fully paginated history incomplete when
    // native counts included deleted or regenerated messages. This marker is
    // narrow: never convert errors, API failures, or unfinished page chains.
    const history = checkpoint?.history;
    if (!history || history.complete !== false || !Array.isArray(history.messages) ||
        !Number.isInteger(history.pages) || history.pages < 1 || history.pages >= 2000) return false;
    const error = /^Expected (\d+), received (\d+)$/.exec(String(history.error || ''));
    if (!error) return false;
    const expected = Number(error[1]), retrieved = Number(error[2]);
    if (!Number.isSafeInteger(expected) || !Number.isSafeInteger(retrieved) ||
        expected <= retrieved || retrieved !== history.messages.length ||
        history.expected !== expected ||
        history.countWarning !== `Listed ${expected}; API returned ${retrieved}`) return false;
    return new Set(history.messages.map(message => String(message?.id || ''))).size === retrieved &&
      history.messages.every(message => message && message.id);
  }
  // Research Export read-only state index. SpicyChat already includes a
  // Rulebook HUD/initial state in some history response headers and per-turn
  // Rulebook state in some history messages. Preserve the raw messages above;
  // make these existing fields discoverable without guessing private endpoints.
  // This only runs inside a manually started Research Export, never on chats.
  function researchObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  function researchStorySources(entry, history) {
    const header = researchObject(history?.header) ? history.header : {};
    const row = researchObject(entry?.row) ? entry.row : {};
    const hud = researchObject(header.rulebook_hud) ? header.rulebook_hud :
      researchObject(row.rulebook_hud) ? row.rulebook_hud : null;
    const definition = researchObject(hud?.rulebook) ? hud.rulebook :
      researchObject(header.rulebook) ? header.rulebook :
      researchObject(row.rulebook) ? row.rulebook : null;
    const initialState = researchObject(hud?.initial_state) ? hud.initial_state :
      researchObject(header.rulebook?.initial_state) ? header.rulebook.initial_state : null;
    return {
      definition, initialState,
      definitionSource: researchObject(hud?.rulebook) ? 'history-api.rulebook_hud.rulebook' :
        researchObject(header.rulebook) ? 'history-api.rulebook' :
        researchObject(row.rulebook) ? 'conversation-list.rulebook' : 'not-exposed',
      initialStateSource: researchObject(hud?.initial_state) ? 'history-api.rulebook_hud.initial_state' :
        researchObject(header.rulebook?.initial_state) ? 'history-api.rulebook.initial_state' : 'not-exposed'
    };
  }
  function researchOocLines(message) {
    if (message?.role !== 'user' || typeof message.content !== 'string') return [];
    const matches = [];
    for (const line of message.content.split(/\r?\n/)) {
      const leading = /^\s*(\/cmd\b(?::|\s|$)|[[(]?\s*ooc\s*:)/i.exec(line);
      if (leading) {
        // Preserve the entire explicit line (up to the index safety cap); the
        // original untruncated message remains in messages-*.json.
        matches.push({format:/^\s*\/cmd\b/i.test(line) ? 'slash-cmd' : 'ooc-prefix',
          text:line.slice(0,16000),textTruncated:line.length>16000});
      } else {
        // Some mobile composers insert [OOC: ...] after normal roleplay text
        // on the same line. Count only explicitly delimited directives, never
        // ordinary prose merely mentioning the word OOC.
        const bracketed = /[[(]\s*ooc\s*:\s*([^\]\)]*)[\])]/gi;
        for (const match of line.matchAll(bracketed)) {
          matches.push({format:'ooc-inline-bracket',text:match[0].slice(0,16000),
            textTruncated:match[0].length>16000});
          if (matches.length>=128) break;
        }
      }
      if (matches.length>=128) break;
    }
    return matches;
  }
  async function collectResearchStoryData(entry, history) {
    const messages = Array.isArray(history?.messages) ? history.messages : [];
    const source = researchStorySources(entry, history);
    const perMessage = [], journalSnapshots = [], oocDirectives = [];
    const completeHistory = history?.complete === true && history?.sync?.mode !== 'catch-up-failed';
    const definition = source.definition ? safeRaw(source.definition) : null;
    const initialState = source.initialState ? safeRaw(source.initialState) : null;
    const meterDefinitions = Array.isArray(definition?.meters) ? definition.meters : [];
    const momentDefinition = meterDefinitions.find(m => m?.id === 'story-moments' ||
      (m?.journal === true && /story[ -]?moments?/i.test(String(m?.label || '')))) || null;
    let lastMessageId = null;
    for (let index = 0; index < messages.length; index++) {
      const message = messages[index];
      const messageId = String(message?.id || '');
      if (researchObject(message?.rulebook)) {
        // A snapshot is not necessarily a full, authoritative server state.
        // Store exactly what the history API exposed for the corresponding turn.
        const state = safeRaw(message.rulebook);
        perMessage.push({ messageId, messageNumber: index + 1,
          createdAt: message.createdAt || null, role: message.role || null, state });
        lastMessageId = messageId;
        const meters = researchObject(state.meters) ? state.meters : {};
        for (const [meterId, meter] of Object.entries(meters)) {
          if (meterId !== 'story-moments' && !(/story[ -]?moments?/i.test(meterId) && meter?.journal === true)) continue;
          journalSnapshots.push({ messageId, messageNumber: index + 1,
            createdAt: message.createdAt || null, meterId, state: safeRaw(meter),
            journalReceipts: Array.isArray(state.creator?.deltas) ?
              safeRaw(state.creator.deltas.flatMap(delta => delta?.meter_id === meterId &&
                Array.isArray(delta.journal_receipts) ? delta.journal_receipts : [])) : [] });
        }
      }
      for (const directive of researchOocLines(message)) {
        oocDirectives.push({messageId, messageNumber:index+1,
          createdAt:message.createdAt || null, source:'user-message-text', ...directive});
      }
      // Bound the main-thread work for long chats, keeping all output in ZIP.
      if (index && index % 200 === 0) { ensureNotCancelled(); await yieldLocal(); }
    }
    const rulebookStatus = definition || initialState || perMessage.length ? 'present' : 'not-exposed';
    const storyStatus = momentDefinition || researchObject(initialState?.meters?.['story-moments']) || journalSnapshots.length
      ? 'present' : 'not-exposed';
    return {
      rulebook: { schema:'ds-research-rulebook-states-v1',conversationId:entry.conversationId,
        status:rulebookStatus,definitionStatus:definition ? 'present':'not-exposed',
        definitionSource:source.definitionSource,definition,
        initialStateStatus:initialState ? 'present':'not-exposed',
        initialStateSource:source.initialStateSource,initialState,
        messageStateStatus:perMessage.length ? 'present':'not-exposed',
        messageStateCount:perMessage.length,latestObservedMessageId:lastMessageId,
        perMessage,
        historyComplete:completeHistory,
        coverage:'Only Rulebook metadata and snapshots exposed in the conversation/history API. No separate private Rulebook endpoint or reconstructed state.' },
      moments: { schema:'ds-research-story-moments-v1',conversationId:entry.conversationId,
        status:storyStatus,definition:momentDefinition ? safeRaw(momentDefinition):null,
        initialState:initialState?.meters?.['story-moments'] || null,
        snapshots:journalSnapshots,observedSnapshots:journalSnapshots.length,
        historyComplete:completeHistory,
        coverage:'Journal snapshots embedded in API messages; missing events are unknown, not proof that no moments occurred.' },
      ooc: { schema:'ds-research-ooc-directives-v1',conversationId:entry.conversationId,
        status:oocDirectives.length ? 'found' : completeHistory ? 'no-explicit-directives-found':'history-unavailable-or-stale',
        source:'explicit-user-message-text',directives:oocDirectives,found:oocDirectives.length,
        historyComplete:completeHistory,
        coverage:'Only user message lines explicitly starting with /cmd or OOC:. Native hidden directives and QoL saved templates are not inferred. Full original messages remain in messages-*.json.' }
    };
  }
  // SpicyChat Memory Manager V2 loads 50 Memories per page. The native
  // "Load More Memories" control passes the last Memory's full ID as last_id.
  // Old checkpoints with exactly 50 items cannot be considered complete.
  const MEMORY_PAGE_SIZE = 50, MAX_MEMORY_PAGES = 1000;
  const memoryUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  function validMemoryCursor(id, conversationId) {
    return typeof id === 'string' && id.startsWith(conversationId + '.') &&
      memoryUuid.test(id.slice(conversationId.length + 1));
  }
  function memoryNeedsResume(memory) {
    if (!memory || memory.status === 'unavailable') return true;
    if (!['retrieved','empty-confirmed'].includes(memory.status) || !Array.isArray(memory.items)) return true;
    if (memory.paginationComplete === false) return true;
    if ((memory.status === 'retrieved') !== (memory.items.length > 0)) return true;
    if (memory.paginationComplete === true) return false;
    // A legacy single-page result of 50 is ambiguous, even if verified.
    return Array.isArray(memory.items) && memory.items.length >= MEMORY_PAGE_SIZE;
  }
  // Chat activity cannot establish Memory freshness. Explicit full checks
  // always start a new Memory snapshot; changed chat history also invalidates
  // a previously complete snapshot. Incomplete reads resume normally.
  function needsFreshMemorySnapshot(previous, history, fullAudit) {
    if (fullAudit) return true;
    return !memoryNeedsResume(previous?.memory) &&
      (history?.sync?.mode !== 'unchanged' || history?.sync?.added > 0 || history?.sync?.updated > 0);
  }
  async function readMemories(entry, previous = null, onPage = null) {
    const items = Array.isArray(previous?.items) ? safeRaw(previous.items) : [];
    const seen = new Set(items.map(item => String(item?.id || '')));
    let pages = Number.isInteger(previous?.pages) ? previous.pages :
      (items.length ? Math.ceil(items.length / MEMORY_PAGE_SIZE) : 0);
    let cursor = String(previous?.nextCursor || (items.length ? items.at(-1)?.id : '') || '').toLowerCase();
    const failure = (reason,httpStatus=null) => ({status:'unavailable',reason,httpStatus,
      items,pages,paginationComplete:false,nextCursor:cursor});
    if (cursor && !validMemoryCursor(cursor,entry.conversationId))
      return failure('invalid-memory-cursor');
    const cursors = new Set();
    while (pages < MAX_MEMORY_PAGES) {
      ensureNotCancelled();
      let response = null;
      for (let n = 0; n < 3; n++) {
        ensureNotCancelled();
        response = await DS.researchReadConversationMemories?.(entry.conversationId,runId,cursor);
        ensureNotCancelled();
        if (response?.ok || n === 2 || !['timeout','network-error','rate-limited',
            'http-failed','request-error','rate-paced','already-reading'].includes(response?.status)) break;
        await sleep(Math.max(1000, Math.min(12000, Number(response?.retryAfterMs) || (n + 1) * 1500)));
      }
      ensureNotCancelled();
      if (response?.status==='export-route-changed')
        throw Error('Research Export tab navigated away from /chats; stopped safely. Reopen the exporter and Resume.');
      if (!response?.ok) return failure(response?.status || 'memory-api-not-confirmed',response?.httpStatus || null);
      if (response.conversationId !== entry.conversationId || !Array.isArray(response.memories))
        return failure('unexpected-memory-response');
      const parseStart = performance.now();
      const page = safeRaw(response.memories);
      addPhase('memoryParsing', performance.now() - parseStart);
      if (page.some(memory => !validMemoryCursor(String(memory?.id || ''),entry.conversationId)))
        return failure('invalid-memory-id');
      let added = 0;
      for (const memory of page) {
        const id = String(memory.id);
        if (!seen.has(id)) {seen.add(id);items.push(memory);added++;}
      }
      if (page.length && !added) return failure('repeated-memory-page');
      pages++;
      if (page.length < MEMORY_PAGE_SIZE) return {
        status:items.length?'retrieved':'empty-confirmed',items,pages,paginationComplete:true,nextCursor:null,checkedAt:Date.now()};
      const next = String(page.at(-1)?.id || '').toLowerCase();
      if (!validMemoryCursor(next,entry.conversationId) || next===cursor || cursors.has(next))
        return failure('repeated-memory-cursor');
      cursors.add(next);cursor=next;
      // Save progress after EACH full page, so cancellation or an API problem
      // never loses previously downloaded older Memories.
      if (onPage) await onPage(failure('memory-pagination-pending'));
      update(`Loading older Memories · ${entry.botName || entry.conversationId} · ${items.length} saved (${pages} pages)...`);
      await paceDelay(350); // Existing MAIN-world guard requires at least 300ms.
    }
    return failure('memory-page-safety-limit');
  }
  // Character snapshots are optional API reads that run ONLY during a manual
  // Research Export. One indexed checkpoint and one JSON file per bot; many
  // conversations can reference it without duplicating character definitions.
  const CHARACTER_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
  // Do not preserve failed API snapshots forever. A transient outage can be
  // retried after 12h; successful snapshots still retain the 7-day window.
  const CHARACTER_FAILED_CACHE_MS = 12 * 60 * 60 * 1000;
  // A 200 with no usable character record is not the same as a transient
  // network failure. Cache it for a normal week; manual Retry overrides it.
  const CHARACTER_EMPTY_RECORD_CACHE_MS = CHARACTER_CACHE_MS;
  let characterReadCircuit = null, lorebookReadCircuit = null;
  // One run may reference the same public Lorebook from many bots. Keep a
  // small, run-scoped read-through cache; never retain it after export ends.
  const linkedLorebookRunCache = new Map();
  const MAX_LINKED_LOREBOOK_CACHE = 16;
  const linkedLorebookInFlight = new Map();
  const CHARACTER_FIELD_ALIASES = Object.freeze({
    botId: ['id','uuid','character_id','characterId'],
    name: ['name','character_name','characterName'],
    publicTitle: ['title','tagline','subtitle','public_title','publicTitle'],
    creator: ['creator_username','creatorUsername','creator','creator_name','creatorName'],
    visibility: ['visibility','privacy','publish_status','publishStatus'],
    createdAt: ['createdAt','created_at','created'],
    updatedAt: ['updatedAt','updated_at','modifiedAt','modified_at'],
    description: ['description','public_description','publicDescription'],
    introduction: ['introduction','intro','backstory','introduction_text'],
    greeting: ['greeting','first_mes','first_message','firstMessage','initial_message'],
    alternateGreetings: ['alternate_greetings','alternateGreetings','greetings','alternate_messages','alternateMessages'],
    personality: ['personality','persona','character_personality'],
    characterDefinition: ['definition','character_definition','characterDefinition','system_prompt','systemPrompt'],
    scenario: ['scenario','world_scenario','worldScenario'],
    exampleDialogue: ['mes_example','example_dialogue','exampleDialogue','example_dialogues','exampleDialogues','examples','dialogue','dialogue_examples','dialogueExamples'],
    officialTags: ['tags','tag_list','tagList','character_tags','characterTags','categories','tag_names','tagNames'],
    officialTagIds: ['tag_ids','tagIds','character_tag_ids','characterTagIds'],
    linkedLorebooks: ['lorebooks','lorebook_ids','lorebookIds','lorebook_id','lorebookId','lorebook'],
    linkedRulebooks: ['rulebooks','rulebook_ids','rulebookIds','rulebook_id','rulebookId','rulebook']
  });
  const CHARACTER_FIELD_NAMES = Object.keys(CHARACTER_FIELD_ALIASES).concat('profileUrl');
  const characterFile = botId => `characters/${botId}.json`;
  function sourceValue(sources, aliases) {
    let explicitEmpty = null;
    for (const [source, name] of sources) {
      if (!source || typeof source !== 'object') continue;
      for (const key of aliases) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        const value = source[key];
        if (value === null || value === undefined) continue; // null is NOT evidence of an empty field
        const candidate={present:true,value:safeRaw(value),source:name,sourceKey:key};
        if (statusOf(value)==='present') return candidate;
        if (!explicitEmpty) explicitEmpty=candidate;
      }
    }
    return explicitEmpty || {present:false};
  }
  function statusOf(value) {
    return value === '' || (Array.isArray(value) && value.length === 0) ||
      (value && typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)
      ? 'empty' : 'present';
  }
  function fieldOf(value, unavailable = 'not_exposed') {
    return value.present ? {status:statusOf(value.value),value:value.value,source:value.source,sourceKey:value.sourceKey} : {status:unavailable};
  }
  function referencedIds(field) {
    if (!field || !['present','empty'].includes(field.status)) return [];
    const ids = new Set();
    const add = item => {
      if (typeof item === 'string' && UUID.test(item)) ids.add(item.toLowerCase());
      else if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const key of ['id','uuid','lorebook_id','lorebookId','rulebook_id','rulebookId']) {
          if (typeof item[key] === 'string' && UUID.test(item[key])) ids.add(item[key].toLowerCase());
        }
      }
    };
    if (Array.isArray(field.value)) field.value.forEach(add);
    else add(field.value);
    return [...ids];
  }
  function seedSources(seed) {
    // Conversation list snapshots are legitimate current-user-visible data;
    // never mistake a conversation title for the character's public title.
    return [[seed?.row?.character, 'conversation-list-character'], [seed?.row, 'conversation-list']];
  }
  function characterFailureKind(status, httpStatus, reason) {
    if(status==='present'&&!reason)return null;
    if(Number(httpStatus)===200&&reason==='character-api-empty-record')return 'empty-record';
    if(status==='restricted'||[401,403].includes(Number(httpStatus)))return 'restricted';
    if(Number(httpStatus)>=400)return 'http-error';
    if(Number(httpStatus)>=200&&Number(httpStatus)<300)return 'unexpected-record';
    return 'transport-or-reader-unavailable';
  }
  function makeCharacterSnapshot(seed, api) {
    const at = new Date().toISOString();
    const record = api?.ok ? safeRaw(api.record) : null;
    const sources = record ? [[record,'character-api'], [record?.character,'character-api-nested'],
      [record?.data?.character,'character-api-data-nested'], ...seedSources(seed)] : seedSources(seed);
    const unavailable = api?.ok ? 'not_exposed' : (api?.status === 'restricted' ? 'restricted' : 'fetch_failed');
    const fields = {};
    for (const [key, aliases] of Object.entries(CHARACTER_FIELD_ALIASES)) {
      // A conversation's embedded character object is legitimate visible
      // metadata too. The outer conversation row's title is NOT a bot title.
      const availableSources = sources.filter(([,_source]) => _source !== 'conversation-list' ||
        ['botId','name','creator','createdAt','updatedAt'].includes(key));
      fields[key] = fieldOf(sourceValue(availableSources, aliases), unavailable);
    }
    // Known bot ID and profile URL are derived from a verified conversation's
    // bot ID, not guesses about any unexposed character data.
    fields.botId = {status:'present',value:seed.botId,source:'verified-conversation-id'};
    fields.profileUrl = {status:'present',value:`https://spicychat.ai/chatbot/${seed.botId}`,source:'verified-conversation-id'};
    if (fields.name.status !== 'present' && seed.botName)
      fields.name = {status:'present',value:seed.botName,source:'conversation-list'};
    const lorebookIds = referencedIds(fields.linkedLorebooks);
    const rulebookIds = referencedIds(fields.linkedRulebooks);
    const tags = fields.officialTags.status === 'present' ? fields.officialTags.value : null;
    const result = {schema:'ds-research-character-v1',botId:seed.botId,profileUrl:fields.profileUrl.value,
      fetchedAt:at,source:api?.ok ? String(api.source || 'character-api') : 'conversation-list-only',
      fetchStatus:api?.ok ? 'present' : unavailable,httpStatus:api?.httpStatus || null,
      fetchError:api?.ok ? null : String(api?.reason || 'Character API unavailable').slice(0,260),
      fetchFailureKind:api?.ok ? null : characterFailureKind(api?.status,api?.httpStatus,api?.reason),
      fields,officialTagsRaw:tags,linkedLorebookIds:lorebookIds,linkedRulebookIds:rulebookIds,
      linkedLorebooks:[],linkedRulebooks:[],
      // The API response is from the currently authenticated user. All
      // exposed character fields remain verbatim except credential-like keys
      // scrubbed recursively by safeRaw; no editor/profile scraping.
      exposedCharacterData:record,
      exposedConversationCharacterData:seed?.row?.character ? safeRaw(seed.row.character) : null,
      completeness:null};
    // Preserve the raw embedded Rulebook if exposed; a mere UUID proves only
    // association, NOT access to its content. No speculative Rulebook endpoint.
    if (fields.linkedRulebooks.status === 'present') {
      const raw = fields.linkedRulebooks.value;
      const candidates = Array.isArray(raw) ? raw : [raw];
      result.linkedRulebooks = candidates.map(value => ({id:referencedIds({status:'present',value})[0]||null,
        status:value && typeof value === 'object' && Object.keys(value).some(k=>!['id','uuid'].includes(k)) ? 'present' : 'not_exposed',
        source:'character-api',metadata:value,contentStatus:
          value && typeof value === 'object' && ['content','entries','rules','instructions','definition'].some(k=>Object.hasOwn(value,k)) ? 'present' : 'not_exposed'}));
    }
    return result;
  }
  function lorebookPayload(value) {
    const data = value?.data && typeof value.data === 'object' ? value.data : value;
    const book = data?.lorebook || value?.lorebook || data;
    if (!book || typeof book !== 'object') return null;
    return {...book,entries:book.entries ?? data?.entries ?? value?.entries ??
      book.lorebook_entries ?? data?.lorebook_entries ?? book.lorebookEntries ?? data?.lorebookEntries};
  }
  async function collectLinkedLorebook(id) {
    const result = {id,status:'not_exposed',source:'spicychat-lorebook-live-api',fetchedAt:new Date().toISOString(),
      pages:0,paginationComplete:false,paginationStopReason:null,expectedEntries:null,entries:[],metadata:null,error:null};
    if (typeof DS.fetchLorebookArchiveData !== 'function') return result;
    let cursor = 0, lastEntryId = "";
    const seenIds = new Set(), cursors = new Set();
    try {
      for (let page=0;page<120;page++) {
        ensureNotCancelled();
        const response = await DS.fetchLorebookArchiveData(id,false,{lastSortPriority:cursor,lastEntryId});
        const book = lorebookPayload(response?.data);
        if (!book) throw Error('No readable Lorebook payload');
        const returned = String(book.id || book.uuid || book.lorebook_id || book.lorebookId || '').toLowerCase();
        if (returned && returned !== id) throw Error('Lorebook ID mismatch');
        const rows = book.entries;
        if (!Array.isArray(rows)) {result.status='not_exposed';result.metadata=safeRaw(Object.fromEntries(Object.entries(book).filter(([k])=>k!=='entries')));break;}
        result.pages++;
        if (!result.metadata) result.metadata=safeRaw(Object.fromEntries(Object.entries(book).filter(([k])=>k!=='entries')));
        const expected = Number(book.num_entries ?? book.numEntries ?? book.entries_count ?? book.entriesCount);
        if (Number.isSafeInteger(expected) && expected >= 0) result.expectedEntries=expected;
        let added=0;
        for (const item of rows) {
          const key = String(item?.id || item?.uuid || JSON.stringify(item));
          if (!key || seenIds.has(key))continue;
          seenIds.add(key);result.entries.push(safeRaw(item));added++;
        }
        if (result.expectedEntries !== null && result.entries.length >= result.expectedEntries) {result.paginationComplete=true;break;}
        if (!rows.length || (!added && page>0)) {
          if (result.expectedEntries !== null && result.entries.length < result.expectedEntries)
            result.paginationStopReason = !rows.length ? 'early-empty-page' : 'repeated-page-no-new-entries';
          // A short page is not always sufficient evidence of completeness
          // when an explicit total says there are older pages.
          result.paginationComplete = result.expectedEntries === null || result.entries.length >= result.expectedEntries;
          break;
        }
        if (result.expectedEntries === null && rows.length < 100) {result.paginationComplete=true;break;}
        const last=rows.at(-1);
        const priority=last?.sortPriority ?? last?.sort_priority ?? last?.priority;
        const next=(priority === null || priority === undefined || priority === '') ? NaN : Number(priority);
        const nextId=String(last?.id || last?.entry_id || last?.entryId || last?.uuid || last?._id || "");
        const pair=JSON.stringify([next,nextId]);
        if (!Number.isFinite(next) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nextId) || cursors.has(pair)) {
          result.paginationStopReason = !Number.isFinite(next) ? 'no-usable-priority-cursor' : 'missing-or-repeated-composite-cursor';
          break;
        }
        cursors.add(pair);cursor=next;lastEntryId=nextId;
        await paceDelay(350);
      }
      result.status=result.entries.length ? 'present' : result.paginationComplete ? 'empty' : result.status;
      if (!result.paginationComplete && result.status !== 'not_exposed') {
        result.paginationStopReason ||= 'page-safety-limit-or-early-stop';
        result.error = `Lorebook pagination incomplete (${result.paginationStopReason})`;
      }
    } catch (error) {
      if (cancelled) throw error;
      const http=Number(error?.httpStatus || String(error?.message||'').match(/HTTP\s+(\d{3})/i)?.[1] || 0);
      result.status=[401,403].includes(http)?'restricted':'fetch_failed';
      result.httpStatus=http||null;result.error=String(error?.message||error).slice(0,240);
    }
    return result;
  }
  async function readLinkedLorebook(id) {
    if (linkedLorebookRunCache.has(id)) {
      const cached=linkedLorebookRunCache.get(id);
      linkedLorebookRunCache.delete(id); linkedLorebookRunCache.set(id,cached);
      addPhase('linkedLorebookCacheHit',0); return cached;
    }
    if (linkedLorebookInFlight.has(id)) { addPhase('linkedLorebookSharedWait',0); return linkedLorebookInFlight.get(id); }
    const task=(async()=>{
      const result=await collectLinkedLorebook(id);
      if (['present','empty'].includes(result.status) && result.paginationComplete===true &&
          Array.isArray(result.entries) && result.entries.length<=100) {
        if (linkedLorebookRunCache.size>=MAX_LINKED_LOREBOOK_CACHE)
          linkedLorebookRunCache.delete(linkedLorebookRunCache.keys().next().value);
        linkedLorebookRunCache.set(id,result);
      }
      return result;
    })();
    linkedLorebookInFlight.set(id,task);
    try { return await task; } finally { if(linkedLorebookInFlight.get(id)===task) linkedLorebookInFlight.delete(id); }
  }
  function repairCachedCharacterFields(record) {
    // Earlier exports retained raw API `dialogue` but accidentally marked
    // exampleDialogue not_exposed. A checkpoint can be repaired without GETs.
    if (!record || record.schema!=='ds-research-character-v1') return false;
    const old=record.fields?.exampleDialogue;
    if (!old || !['not_exposed','fetch_failed'].includes(old.status)) return false;
    const candidate=sourceValue([
      [record.exposedCharacterData,'character-api'],
      [record.exposedCharacterData?.character,'character-api-nested'],
      [record.exposedConversationCharacterData,'conversation-list-character']
    ],CHARACTER_FIELD_ALIASES.exampleDialogue);
    if (!candidate.present) return false;
    record.fields.exampleDialogue=fieldOf(candidate);
    record.normalizedAt=new Date().toISOString();
    finishCharacterCompleteness(record);
    return true;
  }
  function finishCharacterCompleteness(record) {
    const statuses={};
    for (const field of Object.values(record.fields)) statuses[field.status]=(statuses[field.status]||0)+1;
    const errors=[];
    if (record.fetchError) errors.push({scope:'character',status:record.fetchStatus,reason:record.fetchError,httpStatus:record.httpStatus??null,failureKind:characterFailureKind(record.fetchStatus,record.httpStatus,record.fetchError)});
    for (const book of record.linkedLorebooks||[]) if (book.error)
      errors.push({scope:'lorebook',id:book.id,status:book.status,reason:book.error});
    record.completeness={fieldStatuses:statuses,fieldCount:CHARACTER_FIELD_NAMES.length,
      exposedFields:(statuses.present||0)+(statuses.empty||0),
      lorebooksDiscovered:record.linkedLorebookIds?.length||0,
      lorebooksComplete:(record.linkedLorebooks||[]).filter(b=>b.paginationComplete).length,
      rulebookContentAvailable:(record.linkedRulebooks||[]).filter(b=>b.contentStatus==='present').length,
      errors};
    return record;
  }
  const researchCharacterCheckpointVersions=new WeakMap();
  function rememberResearchCharacterVersion(record,at){
    if(record&&typeof record==='object')researchCharacterCheckpointVersions.set(record,Number(at)||0);
    return record;
  }
  async function readCharacter(seed, mode, fresh=false, scope=null) {
    const key=`__character_${seed.botId}`;
    let cached=fresh?undefined:await readCharacterCheckpoint(key);
    if(!cached&&restoreDb&&restoreReadsAllowed&&scope===restoreScope){try{const row=await restoreApi.get(restoreDb,scope,'character',seed.botId);if(row)cached={record:row.record,at:row.at};}catch{addPhase('restoredCharacterReadFailed',0);}}
    // Historical fallback is never used to skip a live refresh. Older
    // unscoped cache entries cannot establish account ownership.
    const historicalKey=verifiedCharacterKey(scope,seed.botId);
    if(fresh)mode='refresh';
    const age=Date.now()-Number(cached?.at||0);
    const valid=cached?.record?.schema==='ds-research-character-v1';
    if (valid && repairCachedCharacterFields(cached.record)) {
      cached.at=Date.now();
      await withStore('put',cached);
    }
    const staleIncomplete = mode==='reuse' && age >= CHARACTER_FAILED_CACHE_MS &&
      cached?.record?.fetchStatus === 'present' &&
      cached?.record?.linkedLorebooks?.some(b => ['restricted','fetch_failed'].includes(b.status) ||
        (b.status === 'present' && b.paginationComplete === false));
    const retry = (mode==='retry-failed' || staleIncomplete) && (cached?.record?.lastRefreshError||cached?.record?.fetchStatus==='fetch_failed'||cached?.record?.fetchStatus==='restricted'||
      cached?.record?.linkedLorebooks?.some(b=>['restricted','fetch_failed'].includes(b.status) ||
        (b.status==='present' && b.paginationComplete===false)));
    const failureCacheMs = cached?.record?.fetchError === 'character-api-empty-record' &&
      cached?.record?.httpStatus === 200 ? CHARACTER_EMPTY_RECORD_CACHE_MS : CHARACTER_FAILED_CACHE_MS;
    if (valid && mode!=='refresh' && !retry &&
        age < (cached.record.fetchStatus === 'present' ? CHARACTER_CACHE_MS : failureCacheMs))
      return rememberResearchCharacterVersion(cached.record,cached.at);
    if (valid && (mode==='retry-failed' || staleIncomplete) && cached.record.fetchStatus==='present' && !cached.record.lastRefreshError) {
      // A Lorebook-only retry should NOT refetch the character profile.
      if(lorebookReadCircuit)return rememberResearchCharacterVersion(cached.record,cached.at);
      const changed=safeRaw(cached.record);
      for (let i=0;i<changed.linkedLorebooks.length;i++) {
        const old=changed.linkedLorebooks[i];
        if (!['restricted','fetch_failed'].includes(old.status) && !(old.status==='present' && old.paginationComplete===false))continue;
        ensureNotCancelled();
        if (lorebookReadCircuit) break;
        const cachedInRun=linkedLorebookRunCache.has(old.id);
        const next=await measure('linkedLorebookRead',()=>readLinkedLorebook(old.id));
        changed.linkedLorebooks[i]=next;
        if (next.httpStatus===429 || next.httpStatus===401)lorebookReadCircuit={reason:next.error||'Lorebook API blocked'};
        if(!cachedInRun)await paceDelay(350);
      }
      finishCharacterCompleteness(changed);
      const version=Date.now();
      await withStore('put',{conversationId:key,record:changed,at:version,state:'complete'});
      return rememberResearchCharacterVersion(changed,version);
    }
    update(`Reading character metadata · ${seed.botName || seed.botId}`);
    const api = characterReadCircuit
      ? {ok:false,status:'fetch_failed',reason:`Character API skipped after ${characterReadCircuit.reason}`,httpStatus:characterReadCircuit.httpStatus}
      : typeof DS.fetchResearchCharacterMetadata==='function'
        ? await measure('characterProfileRead',()=>DS.fetchResearchCharacterMetadata(seed.botId))
        : {ok:false,status:'fetch_failed',reason:'Character API reader not loaded'};
    if (!api.ok && (api.httpStatus===429 || api.httpStatus===401 ||
        /auth(?:entication)?[^.;]{0,35}(?:unavailable|not ready)|rate.limit/i.test(String(api.reason||''))))
      characterReadCircuit={reason:String(api.reason||'auth/rate limited').slice(0,120),httpStatus:api.httpStatus||0};
    ensureNotCancelled();
    const record=makeCharacterSnapshot(seed,api);
    // Preserve a previously successful snapshot if a refresh hits an outage.
    // The new failure is still recorded, never disguised as a fresh result.
    const historical=!api.ok&&historicalKey&&!(valid&&cached.record.fetchStatus==='present')?await withStore('get',historicalKey):null;
    const verifiedHistorical=historical?.scope===scope&&historical.record?.botId===seed.botId&&historical.record?.schema==='ds-research-character-v1'&&historical.record?.fetchStatus==='present'?historical:null;
    const fallback=(valid&&cached.record.fetchStatus==='present')?cached.record:verifiedHistorical?.record;
    if (!api.ok && fallback) {
      const preserved=safeRaw(fallback);
      if(verifiedHistorical&&fallback===verifiedHistorical.record){preserved.historicalFallback={status:'previously-verified-not-current',verifiedAt:new Date(verifiedHistorical.verifiedAt).toISOString()};}
      preserved.lastRefreshError={status:api.status||'fetch_failed',httpStatus:api.httpStatus||null,
        reason:String(api.reason||'API refresh failed').slice(0,240),failureKind:characterFailureKind(api.status,api.httpStatus,api.reason),attemptedAt:new Date().toISOString()};
      const version=Date.now();
      await withStore('put',{conversationId:key,record:preserved,at:version,state:'stale-retained'});
      return rememberResearchCharacterVersion(preserved,version);
    }
    for (const id of record.linkedLorebookIds) {
      ensureNotCancelled();
      // Existing cached Lorebook content is reusable even during an explicit
      // failed-field retry; refresh-all intentionally re-reads it.
      const old = cached?.record?.linkedLorebooks?.find(b=>b.id===id);
      const useOld = old && mode!=='refresh' && old.paginationComplete &&
        !['restricted','fetch_failed'].includes(old.status) && age < CHARACTER_CACHE_MS;
      const willRead=!useOld && !lorebookReadCircuit && !linkedLorebookRunCache.has(id);
      const book = useOld ? old : lorebookReadCircuit
        ? {id,status:'fetch_failed',source:'lorebook-api',fetchedAt:new Date().toISOString(),
          entries:[],paginationComplete:false,error:`Skipped after ${lorebookReadCircuit.reason}`}
        : await measure('linkedLorebookRead',()=>readLinkedLorebook(id));
      record.linkedLorebooks.push(book);
      if (!useOld && (book.httpStatus===429 || book.httpStatus===401 || /auth unavailable|rate.limit/i.test(String(book.error||''))))
        lorebookReadCircuit={reason:String(book.error||'auth/rate limited').slice(0,120)};
      if(willRead)await paceDelay(350);
    }
    finishCharacterCompleteness(record);
    const version=Date.now();
    await withStore('put',{conversationId:key,record,at:version,state:'complete'});
    if(api.ok&&scope)liveVerifiedCharacterScopes.set(record,scope);
    return rememberResearchCharacterVersion(record,version);
  }

  // Cooperative legacy path, used only if the browser blocks worker creation.
  const crcTable = Array.from({length:256}, (_,n) => { let c=n; for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0; });
  async function crc32Yield(bytes) {
    let c=0xffffffff;
    const start = performance.now();
    for (let i=0; i<bytes.length; i+=65536) {
      const stop=Math.min(i+65536,bytes.length);
      for (let j=i;j<stop;j++) c=crcTable[(c^bytes[j])&255]^(c>>>8);
      if (stop<bytes.length) {ensureNotCancelled(); await yieldLocal();}
    }
    addPhase('crc32', performance.now() - start);
    return (c^0xffffffff)>>>0;
  }
  const u16=(v,o,n)=>v.setUint16(o,n&65535,true), u32=(v,o,n)=>v.setUint32(o,n>>>0,true);
  async function packSerializedFallback(name, json) {
    const start=performance.now(), original=encoder.encode(json),nameBytes=encoder.encode(name);
    addPhase('encoding',performance.now()-start);
    if(original.length>32*1024*1024)throw Error('A single JSON chunk exceeds 32 MB; reduce message chunk size');
    let data=original,method=0;
    if(typeof CompressionStream==='function'){
      const compressionStart=performance.now();
      try{
        const stream=new Blob([original]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const compressed=new Uint8Array(await new Response(stream).arrayBuffer());
        if(compressed.length<original.length){data=compressed;method=8;}
      }catch{} // Keep a valid stored ZIP entry if compression is unavailable.
      addPhase('compression',performance.now()-compressionStart);
    }
    return {name,nameBytes,data,size:original.length,crc:await crc32Yield(original),method};
  }
  async function zippedEntry(name,object){
    const packed=await callArchiveWorker('pack-json',{name,object});
    if(packed){addWorkerMetrics(packed.metrics);return packed.entry;}
    const start=performance.now(),serialized=JSON.stringify(object);
    addPhase('serialization',performance.now()-start);
    return packSerializedFallback(name,serialized);
  }
  async function researchGenerationEvidence(){
    try{const key=DS.MESSAGE_GENERATION_METADATA_KEY||'messageGenerationMetadata';return (await DS.storageGet(key))?.[key]||{};}catch{return {};}
  }
  async function zippedMessages(conversationId,messages,firstIndex,generationEvidence={}){
    const stamp=v=>typeof v==='number'?v:typeof v==='string'&&/^\d{13}$/.test(v)?Number(v):typeof v==='string'?Date.parse(v):NaN;
    messages=messages.map(m=>{
      const role=String(m?.role||'').toLowerCase();
      const user=['user','human'].includes(role),bot=['bot','assistant','character','ai'].includes(role);
      const parent=Object.hasOwn(m,'prev_id')?m.prev_id:m.prevId;
      const root=parent===null||parent==='';
      const row=generationEvidence[m.id]||generationEvidence[String(m.id||'').toLowerCase()];
      const observed=bot&&row?.modelResponseObserved===true&&String(row.conversationId||'').toLowerCase()===String(conversationId).toLowerCase()&&Number.isFinite(stamp(m.created_at??m.createdAt))&&stamp(m.created_at??m.createdAt)===stamp(row.createdAt)?row.generationKind:null;
      const type=user?'normal':bot&&root?'greeting':observed==='regeneration'?'regenerated':observed==='continuation'?'continuation':observed==='normal'?'normal':bot&&m.is_alternative===true?'alternative':bot&&m.is_alternative===false?'normal':'unknown';
      return {...m,messageType:type,messageTypeSource:user?'user-role':bot&&root?'native-root':['regeneration','continuation','normal'].includes(observed)?'observed-native-generation':bot&&typeof m.is_alternative==='boolean'?'native-alternative-flag':'unavailable'};
    });
    const packed=await callArchiveWorker('pack-messages',{conversationId,messages,chunkIndex:firstIndex});
    if(packed){addWorkerMetrics(packed.metrics);return packed;}
    const result=[],prefix=`{"conversationId":${JSON.stringify(conversationId)},"order":"oldest-first","messages":[`;
    let chunk=[],bytes=0,index=firstIndex;
    const finish=async()=>{
      if(!chunk.length && messages.length)return;
      const name=`conversations/${conversationId}/messages-${String(index++).padStart(4,'0')}.json`;
      result.push(await packSerializedFallback(name,prefix+chunk.join(',')+']}'));
      chunk=[];bytes=0;
    };
    for(let i=0;i<messages.length;i++){
      const start=performance.now(),json=JSON.stringify(messages[i]);
      addPhase('serialization',performance.now()-start);
      chunk.push(json);bytes+=encoder.encode(json).length;
      if(chunk.length>=150||bytes>=2_000_000)await finish();
      if(i && i%8===0){ensureNotCancelled();await yieldLocal();}
    }
    if(chunk.length||!messages.length)await finish();
    return {entries:result,nextChunkIndex:index};
  }
  async function buildZipFallback(entries){
    if(entries.length>65534)throw Error('Too many files for this ZIP part');
    const start=performance.now(),parts=[],central=[];
    let offset=0,centralSize=0;
    const date=new Date(),y=Math.max(1980,date.getFullYear());
    const dt=((y-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
    const tm=(date.getHours()<<11)|(date.getMinutes()<<5)|Math.floor(date.getSeconds()/2);
    for(let i=0;i<entries.length;i++){
      const e=entries[i],n=e.nameBytes.length,l=new Uint8Array(30+n),v=new DataView(l.buffer);
      u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u16(v,8,e.method);u16(v,10,tm);u16(v,12,dt);
      u32(v,14,e.crc);u32(v,18,e.data.length);u32(v,22,e.size);u16(v,26,n);l.set(e.nameBytes,30);
      parts.push(l,e.data);
      const c=new Uint8Array(46+n),w=new DataView(c.buffer);
      u32(w,0,0x02014b50);u16(w,4,20);u16(w,6,20);u16(w,8,0x800);u16(w,10,e.method);u16(w,12,tm);u16(w,14,dt);
      u32(w,16,e.crc);u32(w,20,e.data.length);u32(w,24,e.size);u16(w,28,n);u32(w,42,offset);c.set(e.nameBytes,46);
      central.push(c);offset+=l.length+e.data.length;centralSize+=c.length;
      if(i && i%16===0){ensureNotCancelled();await yieldLocal();}
    }
    const end=new Uint8Array(22),e=new DataView(end.buffer);
    u32(e,0,0x06054b50);u16(e,8,entries.length);u16(e,10,entries.length);u32(e,12,centralSize);u32(e,16,offset);
    const blob=new Blob([...parts,...central,end],{type:'application/zip'});
    if(blob.size>MAX_ZIP_BYTES)throw Error('ZIP part exceeded 250 MB');
    addPhase('zipAssembly',performance.now()-start);
    return blob;
  }
  async function archiveBlob(entries,partNumber,report,accountScope){
    const identity={runId,analyticsContract:'dsq-research-analytics-v1',...(accountScope?{account:{resumeScope:accountScope}}:{})};
    // First check worker availability. If active, transfer the packed byte arrays
    // rather than blocking the page with a large structured-clone copy.
    if(await startArchiveWorker()){
      ensureNotCancelled();
      const transfers=entries.flatMap(e=>[e.nameBytes.buffer,e.data.buffer]);
      const result=await callArchiveWorker('build-zip',{entries,partNumber,report,identity},transfers);
      if(!result)throw Error('Archive worker stopped while assembling a ZIP; Resume will rebuild from checkpoints');
      addWorkerMetrics(result.metrics);
      return result.blob;
    }
    const manifest={format:'ds-chat-memory-character-research-v2',...identity,generatedAt:new Date().toISOString(),
      part:partNumber,selection:{botLimit:report.botSelection},safetyLimits:{compressedBytesPerPart:MAX_ZIP_BYTES},
      summary:report,files:entries.map(e=>({path:e.name,bytes:e.size,compressedBytes:e.data.length,crc32:e.crc}))};
    return buildZipFallback([await zippedEntry('manifest.json',manifest),...entries]);
  }
  function verifyRequest(filename,expectedBytes,after) {
    return new Promise(resolve => {
      chrome.runtime.sendMessage({type:'DS_RESEARCH_VERIFY_DOWNLOAD',filename,expectedBytes,after}, response =>
        resolve(chrome.runtime.lastError ? {ok:false,status:'extension-error'} : response || {ok:false,status:'no-response'}));
    });
  }
  async function downloadPart(entries, partNumber, report, accountScope, beforeDispatch = null) {
    boundary('archive-assembly-start',{mode:speedAccountId?'speed':'normal',partNumber,entries:entries.length,finalizationReason:report.finalizationReason||'unspecified'});
    const blob=await measure('zipAssemblyTotal',()=>archiveBlob(entries,partNumber,report,accountScope));
    boundary('archive-assembly-complete',{partNumber,bytes:blob.size,finalizationReason:report.finalizationReason||'unspecified'});
    const filename=`spicychat-research-${speedAccountId?'speed-':''}${runId}-part-${String(partNumber).padStart(3,'0')}.zip`;
    const after=Date.now();
    if(beforeDispatch){await beforeDispatch({filename,bytes:blob.size,after});ensureNotCancelled();}
    // Measure only the synchronous main-thread dispatch separately. The ZIP
    // worker and permission/download verification waits are not CPU time.
    const dispatchStart=performance.now();
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.download=filename;a.href=url;a.style.display='none';document.body.append(a);
    boundary('download-initiation',{partNumber,bytes:blob.size});
    try { a.click(); } catch(error){URL.revokeObjectURL(url);throw error;} finally { a.remove(); }
    const dispatchMs=performance.now()-dispatchStart;
    addPhase('downloadDispatchSync',dispatchMs);
    phaseAttribution('downloadDispatchSync',dispatchMs);
    boundary('download-verification-start',{partNumber});
    let result={ok:false,status:'download-not-found'};
    downloadVerificationPending++;
    try { for (let i=0;i<40;i++) {
      if(i){
        const waitAt=performance.now();
        if(document.hidden&&!cancelled&&!archiveWorkerDisabled){try{await callArchiveWorker('pace-delay',{ms:1000});}catch{}}
        const remaining=1000-(performance.now()-waitAt);if(remaining>0)await sleep(remaining);
        addPhase('downloadVerificationWait',performance.now()-waitAt);
      }
      result=await measure('downloadVerification',()=>verifyRequest(filename,blob.size,after));
      if (result.ok || ['size-mismatch','download-verification-unavailable','downloads-permission-unavailable'].includes(result.status)) break;
    }} finally {
      downloadVerificationPending--;
      if(result.ok)URL.revokeObjectURL(url);else {downloadUrlGracePending++;setTimeout(()=>{try{URL.revokeObjectURL(url);}finally{downloadUrlGracePending--;}},60000);}
    }
    if (!result.ok) throw Error(`Part ${partNumber} download not verified (${result.status}). Check Downloads; the checkpoint remains resumable.`);
    boundary('download-verified',{mode:speedAccountId?'speed':'normal',partNumber,bytes:blob.size,finalizationReason:report.finalizationReason||'unspecified',...(Number.isSafeInteger(report.messagesInThisPart)?{messages:report.messagesInThisPart}:{})});
    return {filename,bytes:blob.size};
  }
  // GitHub uploads run only after every Research Export ZIP part was
  // verified. It reads already saved checkpoints, never sends new API calls,
  // and does not affect the existing ZIP worker, cancellation or checkpoints.
  // Build the staging payload in bounded pieces rather than stringifying an
  // entire long chat on the foreground thread in one blocking call. Output is
  // ordinary JSON, with the same record structure and 110k staging contract.
  async function researchStagingChunks(key, record) {
    const chunkSize = 110000, maxChars = 79_000_000;
    const payload = {schema:'dsq-research-record-v1',key,complete:true,...record};
    const chunks = [], ancestors = new Set();
    const stack = [{kind:'value',value:payload}];
    let current = '', length = 0, processed = 0, lastYieldLength = 0;
    function append(part) {
      length += part.length;
      if (length > maxChars) throw Error('Verified research record exceeds safe GitHub staging limit');
      for (let offset=0; offset<part.length;) {
        const count = Math.min(chunkSize-current.length, part.length-offset);
        current += part.slice(offset,offset+count);
        offset += count;
        if (current.length === chunkSize) {chunks.push(current);current='';}
      }
    }
    while (stack.length) {
      ensureNotCancelled();
      const node = stack.pop();
      if (node.kind === 'text') append(node.text);
      else if (node.kind === 'end') {
        append(node.text);
        ancestors.delete(node.value);
      } else {
        const value = node.value;
        if (value && typeof value === 'object' && typeof value.toJSON !== 'function') {
          if (ancestors.has(value)) throw Error('Cannot stage a circular Research Export record');
          ancestors.add(value);
          const isArray = Array.isArray(value);
          const entries = isArray ? value : Object.entries(value).filter(([,item]) =>
            item !== undefined && typeof item !== 'function' && typeof item !== 'symbol');
          append(isArray ? '[' : '{');
          stack.push({kind:'end',text:isArray ? ']' : '}',value});
          for (let i=entries.length-1;i>=0;i--) {
            if (isArray) stack.push({kind:'value',value:entries[i]});
            else {
              stack.push({kind:'value',value:entries[i][1]});
              stack.push({kind:'text',text:':'});
              stack.push({kind:'text',text:JSON.stringify(entries[i][0])});
            }
            if (i) stack.push({kind:'text',text:','});
          }
        } else {
          const json = JSON.stringify(value);
          append(json === undefined ? 'null' : json);
        }
      }
      // Give Cancel and browser paints a turn during a large Research record.
      if (++processed >= 250 || length-lastYieldLength >= 48_000) {
        processed=0;lastYieldLength=length;
        await yieldLocal();
      }
    }
    if (current) chunks.push(current);
    if (chunks.length > 1000) throw Error('Too many Research Export staging chunks');
    return chunks;
  }
  async function githubResearchStageRecord(key,record,runToken) {
    ensureNotCancelled();
    const start = performance.now();
    const chunks = await researchStagingChunks(key,record);
    addPhase('githubResearchSerialization',performance.now()-start);
    const total=chunks.length;
    for(let i=0;i<total;i++){
      ensureNotCancelled();
      const response=await new Promise(resolve=>chrome.runtime.sendMessage({
        type:'DS_GITHUB_BACKUP_RESEARCH_STAGE',recordKey:key,job:runToken,
        part:i,total,data:chunks[i]
      },r=>resolve(chrome.runtime.lastError?{ok:false,error:chrome.runtime.lastError.message}:r)));
      if(!response?.ok)throw Error(String(response?.error||'GitHub research staging unavailable'));
      if(i===total-1 && response.staged!==true && response.unchanged!==true)
        throw Error('GitHub research staging did not confirm all transfer chunks');
      if(i%5===0)await yieldLocal();
    }
  }
  async function stageVerifiedResearchGithub(selection,characters,completedRunId){
    let config;
    try{config=(await chrome.storage.local.get('dsGithubBackupPrefsV1')).dsGithubBackupPrefsV1;}catch{return;}
    if(!config||!['github','both'].includes(config.provider)||!config.categories?.includes('research')||!config.repository||config.paused)
      return {configured:false,staged:0,skipped:0,reused:0};
    let staged=0,skipped=0,reused=0;
    const visitedCharacters=new Set();
    const sourceVersion=(checkpoint)=>({archive:checkpoint.lastVerifiedPart||'',
      newestId:checkpoint.history?.newestMessageId||'',
      messageCount:checkpoint.history?.messages?.length||0,
      verifiedAt:checkpoint.history?.lastVerifiedAt||0,
      memoryCheckedAt:checkpoint.memory?.checkedAt||0,
      memoryCount:checkpoint.memory?.items?.length||0,
      memoryStatus:checkpoint.memory?.status||''});
    const matches=(left,right)=>!!left && Object.keys(right).every(key=>left[key]===right[key]);
    for(const entry of selection){
      ensureNotCancelled();
      // Only verified complete records are eligible. A failed/cancelled
      // export never stages missing or partial data as deletion.
      let checkpoint;
      try{checkpoint=await withStore('get',entry.conversationId);}catch{skipped++;continue;}
      if(checkpoint?.state!=='verified'||!checkpoint.history?.complete||!Array.isArray(checkpoint.history.messages)||
          memoryNeedsResume(checkpoint.memory)){skipped++;continue;}
      const fingerprint=sourceVersion(checkpoint);
      const stageKey=`__github_stage_conversation_${entry.conversationId}`;
      const prior=await withStore('get',stageKey);
      if(matches(prior?.source,fingerprint)) reused++;
      else {
        const history=checkpoint.history;
        const stableHistory={messages:history.messages,complete:true,expected:history.expected,
          header:history.header,orphanedMessages:history.orphanedMessages||[]};
        const nativeMemories={status:checkpoint.memory.status,paginationComplete:true,
          memories:checkpoint.memory.items||[],reason:checkpoint.memory.reason||null};
        try{
          const story=await collectResearchStoryData(entry,history);
          ensureNotCancelled();
          await githubResearchStageRecord(`conversation:${entry.conversationId}`,{
            botId:entry.botId,conversationId:entry.conversationId,history:stableHistory,
            nativeMemories,rulebookStates:story.rulebook,storyMoments:story.moments,
            oocDirectives:story.ooc},completedRunId);
          await withStore('put',{conversationId:stageKey,source:fingerprint,at:Date.now()});
          staged++;
        }catch(error){skipped++;console.warn('[QoL GitHub Research] Verified conversation staging failed:',entry.conversationId,String(error?.message||error));}
      }
      if(!visitedCharacters.has(entry.botId)){
        visitedCharacters.add(entry.botId);
        const inMemory=characters.get(entry.botId);
        const cachedCharacter=inMemory?null:await withStore('get',`__character_${entry.botId}`);
        const character=inMemory||cachedCharacter?.record;
        const incomplete=character?.linkedLorebooks?.some(b=>
          (b.status==='present'||b.status==='empty') && b.paginationComplete===false);
        // Character snapshots use their own checkpoint date, independent of chat messages.
        if(character?.fetchStatus==='present'&&!incomplete){
          const charKey=`__github_stage_character_${entry.botId}`;
          const charVersion=Number(cachedCharacter?.at||researchCharacterCheckpointVersions.get(character)||0);
          const marker=await withStore('get',charKey);
          if (charVersion && marker?.version===charVersion) reused++;
          else {
            const stable={...character};
            delete stable.fetchedAt;delete stable.lastRefreshError;
            try{
              await githubResearchStageRecord(`character:${entry.botId}`,{
                botId:entry.botId,character:stable},completedRunId);
              await withStore('put',{conversationId:charKey,version:charVersion,at:Date.now()});
              staged++;
            }catch(error){skipped++;console.warn('[QoL GitHub Research] Character staging failed:',entry.botId,String(error?.message||error));}
          }
        }
      }
      const checked=staged+skipped+reused;
      if(checked%12===0) {
        update(`GitHub research staging: ${checked}/${selection.length} verified records checked · ${staged} new`);
        await yieldLocal();
      }
    }
    const finish=await new Promise(resolve=>{
      try{chrome.runtime.sendMessage({type:'DS_GITHUB_BACKUP_RESEARCH_FINISH',staged,skipped},r=>
        resolve(chrome.runtime.lastError?{ok:false,error:chrome.runtime.lastError.message}:r||{ok:false,error:'No response'}));}
      catch(error){resolve({ok:false,error:String(error?.message||error)});}
    });
    if(!finish?.ok)throw Error(`Could not schedule the GitHub upload: ${finish?.error||'unknown error'}`);
    console.info('[QoL GitHub Research] Verified checkpoint staging:',{staged,skipped,reused,queued:finish.queued});
    return {configured:true,staged,skipped,reused,queued:finish.queued};
  }
  async function sendSavedResearchGithub() {
    if (running) return;
    running=true;cancelled=false;
    startButton.disabled=true;freshButton.disabled=true;scanButton.disabled=true;quickScanButton.disabled=true;verifyButton.disabled=true;
    if (githubButton) githubButton.disabled=true;
    if(speedButton)speedButton.disabled=true;
    cancelButton.disabled=false;
    try {
      let prefs;
      try { prefs=(await chrome.storage.local.get('dsGithubBackupPrefsV1')).dsGithubBackupPrefsV1; } catch {}
      if (!prefs || !['github','both'].includes(prefs.provider) || !prefs.categories?.includes('research') || !prefs.repository || prefs.paused)
        throw Error('In Account & Sync → GitHub Backup, choose GitHub or Both, enable Verified Research Export data, and save preferences first.');
      update('Reading saved verified Research Export selection. No chats will be downloaded again.');
      const saved=await measure('selectionCheckpointRead',()=>withStore('get','__pilot_selection__'));
      if (!Array.isArray(saved?.entries) || !saved.entries.length) throw Error('No saved conversation selection yet. Use Scan bots first.');
      update(`Sending saved verified checkpoints to GitHub staging: ${saved.entries.length} conversations to check`);
      const result=await stageVerifiedResearchGithub(saved.entries,new Map(),crypto.randomUUID());
      update(`GitHub research staging complete: ${result.staged} changed, ${result.reused} already staged, ${result.skipped} unavailable. ${result.queued?'GitHub upload queued; check Account & Sync → GitHub Backup for the completed snapshot.':'Upload not queued; check GitHub Backup authorization, password and settings.'}`);
    } catch(error) {
      update(error?.message==='cancelled' ? 'GitHub staging stopped; already staged records remain safe.' : `GitHub research staging stopped: ${error?.message||error}`);
    } finally {
      running=false;
      startButton.disabled=false;freshButton.disabled=false;scanButton.disabled=false;quickScanButton.disabled=false;verifyButton.disabled=false;
      if(githubButton) githubButton.disabled=false;
      if(speedButton)speedButton.disabled=false;
      cancelButton.disabled=true;
      cancelled=false;
    }
  }
  async function scanOnly(limit, quick = true) {
    if (running) return "failed";
    let outcome="failed";
    running=true;cancelled=false;archiveWorkerDisabled=false;archiveBackend='not-started';
    for(const key of Object.keys(phaseMs)){delete phaseMs[key];delete phaseCount[key];delete phaseMaxMs[key];}
    progressBegin('scan');boundary('discovery-start');document.addEventListener('visibilitychange',exportVisibilityChanged);
    startButton.disabled=true;freshButton.disabled=true;scanButton.disabled=true;quickScanButton.disabled=true;verifyButton.disabled=true;
    cancelButton.disabled=false;if(githubButton)githubButton.disabled=true;setLimitDisabled(true);
    try {
      if (!DS.state?.settings?.enabled || !DS.state?.settings?.showBulkChatResearchExport)
        throw Error('Enable Research Export in QoL Settings first.');
      if (typeof DS.fetchConversationListPage !== 'function')throw Error('Conversation reader unavailable');
      // Normal Scan bots refreshes recent conversations; Full scan is the
      // explicit exhaustive operation. Start / Resume remains checkpoint-first.
      exportDb=await openDb();
      exportDb.onversionchange=()=>{exportDb?.close();exportDb=null;};
      const selection=await measure('discovery',()=>discoverSelection(limit, true, quick));
      boundary('discovery-complete',{conversations:selection.entries.length});
      update((quick ? 'Recent scan: ' : 'Full scan: ') +
        selectionNote(selection)+` ${selection.discovery.liveBotChecks} live per-bot checks; ${selection.discovery.reusedBotScans} cached lists reused` +
        (selection.discovery.unverifiedOlderBots ? `; ${selection.discovery.unverifiedOlderBots} old bots not yet scanned (use Full scan for exhaustive discovery)` : '') +
        '. Start / Resume to export.');
      progressFinish();outcome="completed";
    } catch (error) {
      outcome=error?.message==='cancelled'?'cancelled':'failed';
      progressStop(error?.message==='cancelled' ? 'Cancelled' : 'Stopped');
      update(error?.message==='cancelled'?'Bot scan cancelled. Completed bot scans are saved for Resume.':
        `Bot scan stopped: ${error?.message||error}. Completed scans remain saved.`);
    } finally {
      boundary('scan-terminal');document.removeEventListener('visibilitychange',exportVisibilityChanged);
      if(progressTimer){clearTimeout(progressTimer);progressTimer=null;}
      if(pendingProgress){applyProgress(pendingProgress);pendingProgress='';}
      renderPhaseTimings();stopArchiveWorker('Scan finished');
      const db=exportDb;exportDb=null;try{db?.close();}catch{}
      exportPhase=null;
      running=false;startButton.disabled=false;freshButton.disabled=false;scanButton.disabled=false;quickScanButton.disabled=false;verifyButton.disabled=false;
      cancelButton.disabled=true;if(githubButton)githubButton.disabled=false;setLimitDisabled(false);
    }
    return outcome;
  }
  // Read the verified encrypted GitHub Research catalog once per manual run.
  // This returns only message counts and newest IDs, never message contents.
  // A locked, disabled, unreachable or older backup falls back to local checks.
  async function githubResearchCoverage(selected, fresh) {
    const empty = {records:new Map(),indexed:0,available:false};
    if (fresh || !selected.length) return empty;
    let config;
    try { config = (await chrome.storage.local.get('dsGithubBackupPrefsV1')).dsGithubBackupPrefsV1; }
    catch { return empty; }
    if (!config || !['github','both'].includes(config.provider) || config.paused ||
        !config.repository || !config.categories?.includes('research')) return empty;
    const records = new Map();
    const ids = selected.map(entry=>entry.conversationId);
    try {
      // The background provider enforces a 10k-ID maximum per request. Avoid
      // transferring the full catalog to the page for every single chat.
      for (let start=0;start<ids.length;start+=10000) {
        ensureNotCancelled();
        const slice=ids.slice(start,start+10000);
        const response=await measure('githubResearchIndexRead',()=>new Promise(resolve=>{
          const timer=setTimeout(()=>resolve({ok:false,reason:'index-read-timeout'}),45000);
          try {chrome.runtime.sendMessage({type:'DS_GITHUB_BACKUP_RESEARCH_INDEX',conversationIds:slice},reply=>{
            clearTimeout(timer);
            resolve(chrome.runtime.lastError ? {ok:false,error:chrome.runtime.lastError.message} : reply);
          });} catch(error) {clearTimeout(timer);resolve({ok:false,error:String(error?.message||error)});}
        }));
        if (!response?.ok) {
          update(`GitHub Research index unavailable (${String(response?.error||response?.reason||'not ready').slice(0,100)}). Using normal saved checkpoints.`);
          return empty;
        }
        for (const [id, row] of Object.entries(response.records||{})) if (UUID.test(id) &&
            Number.isSafeInteger(row?.messageCount) && row.messageCount>0 &&
            typeof row.newestMessageId==='string' && Number.isSafeInteger(row.verifiedAt))
          records.set(id,row);
        await yieldLocal();
      }
    } catch (error) {
      if (cancelled) throw error;
      update(`GitHub Research index could not be read; using normal checkpoints (${String(error?.message||error).slice(0,90)}).`);
      return empty;
    }
    update(`GitHub Research index checked: ${records.size}/${selected.length} conversations have verified message summaries.`);
    return {records,indexed:records.size,available:true};
  }
  function historyMatchesGithub(entry, checkpoint, remote) {
    const history=checkpoint?.history;
    if (!remote || checkpoint?.state!=='verified' || !checkpoint.lastVerifiedPart ||
        history?.complete!==true || !Array.isArray(history.messages) ||
        history.messages.length!==remote.messageCount ||
        String(history.newestMessageId||'')!==remote.newestMessageId ||
        String(history.lastVerifiedMessageId||'')!==remote.newestMessageId ||
        memoryNeedsResume(checkpoint.memory) ||
        !Number.isSafeInteger(entry.expectedMessages) ||
        entry.expectedMessages!==remote.messageCount) return false;
    const checkedAt=Number(history.lastCheckedAt||history.lastVerifiedAt||0);
    if (!(checkedAt>0) || checkedAt>Date.now()+60000) return false;
    // Never accept stale cached list counts as proof of no new messages. Only
    // the just-refreshed per-bot list supports a zero-request history skip.
    // Same-count edits to older messages still need periodic reconciliation.
    const listAge=Date.now()-Number(entry.listVerifiedAt||0);
    if (!(listAge>=0 && listAge<15*60000)) return false;
    if (Date.now()-checkedAt > 72*3600000) return false;
    if (!(remote.verifiedAt>0) || remote.verifiedAt > Date.now()+60000) return false;
    return true;
  }
  async function latestPageMatchesGithub(entry, remote) {
    if (!remote || nativeCount(entry.expectedMessages)===null || entry.expectedMessages!==remote.messageCount) return false;
    // A verified GitHub record can be reused after a browser profile reset,
    // but only after a fresh API page confirms its newest message and count.
    // Never recreate missing local checkpoints or claim a new local ZIP.
    const response=await retry(()=>(DS.fetchChatHistoryPageShared||DS.fetchChatHistoryPage)(
      entry.botId,entry.conversationId,{limit:100,lastId:'',forceRefresh:true}), 'Verify GitHub history');
    const rows=response?.data?.messages;
    const count=nativeCount(response?.data?.num_messages);
    return Array.isArray(rows) && rows.length>0 &&
      String(rows[0]?.id||'')===remote.newestMessageId && count===remote.messageCount;
  }
  async function canSkipGithubVerifiedLocal(entry,checkpoint,remote,characterMode) {
    if (!historyMatchesGithub(entry,checkpoint,remote)) return false;
    const history={...checkpoint.history,
      sync:{mode:'unchanged',checkedAt:Date.now(),fetchedPages:0,added:0,updated:0,anchorFound:true}};
    return mayReuseVerifiedArchive(checkpoint,entry,history,characterMode);
  }
  async function readLocalResearchPage(account,scope,collection,until,cursor){
    return new Promise((resolve,reject)=>{let done=false;const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);error?reject(Error(error)):resolve(value);};const timer=setTimeout(()=>finish('local-evidence-timeout'),30000);
      try{chrome.runtime.sendMessage({type:'DSQ_STATS_ACTION',action:'research-page',mode:'normal',nativeId:account,resumeScope:scope,collection,until,cursor},r=>{const err=chrome.runtime.lastError;if(err||!r?.ok||!Array.isArray(r.rows)||r.rows.length>500)return finish('local-evidence-unavailable');finish(null,r);});}catch{finish('local-evidence-unavailable');}
    });
  }
  async function collectLocalResearchEvidence(account,scope,append){
    const until=Date.now(),coverage={format:'dsq-research-local-observations-v1',capturedThrough:until,scope:account&&scope?'verified-account-wide-local-observations':'unverified-account-no-observations',consistency:'paged-local-read-not-atomic',nativeHistoryModels:'not-inferred',collections:{}};
    for(const collection of ['generations','actions']){
      const c={status:'unavailable',rows:0,pages:0};coverage.collections[collection]=c;
      if(!account||!scope){c.reason='native-account-not-verified';continue;}
      let cursor=null;
      for(;;){
        ensureNotCancelled();let result;
        try{result=await readLocalResearchPage(account,scope,collection,until,cursor);if(result.next&&JSON.stringify(result.next)===JSON.stringify(cursor))throw Error('local-evidence-cursor-stalled');}catch{ensureNotCancelled();c.status=c.pages?'partial':'unavailable';c.reason='local-evidence-read-unavailable';break;}
        ensureNotCancelled();
        if(result.rows.length){const page=c.pages+1;await append(await zippedEntry(`local-observations/${collection}-${String(page).padStart(6,'0')}.json`,{format:'dsq-research-local-observation-page-v1',collection,page,capturedThrough:until,rows:result.rows}));c.pages=page;c.rows+=result.rows.length;}
        cursor=result.next;if(!cursor){c.status='complete';break;}await yieldLocal();
      }
    }
    await append(await zippedEntry('local-observations/coverage.json',coverage));return coverage;
  }

  const researchModelLabel=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(v)?v:null;
  const researchEvidenceOrigins=new Set(['local-native','toolkit-hint','retained-legacy','imported-portable','imported-legacy','imported-research']);
  function researchEvidenceObservations(row){
    const values=Array.isArray(row?.observations)&&row.observations.length?row.observations:[{...row,origin:'retained-legacy'}];
    const result=[];
    for(const v of values.slice(0,64)){
      if(!v||typeof v!=='object')continue;
      const o={origin:researchEvidenceOrigins.has(v.origin)?v.origin:'retained-legacy'};
      if(researchEvidenceOrigins.has(v.sourceOrigin))o.sourceOrigin=v.sourceOrigin;
      for(const k of ['requestedModel','actualModel','responseEngine','serverModel']){const label=researchModelLabel(v[k]);if(label)o[k]=label;}
      const hint=typeof v.toolkitModel==='string'?v.toolkitModel.split(/\s*→\s*/):[];if(hint.length&&hint.length<=2&&hint.every(researchModelLabel))o.toolkitModel=hint.join(' → ');
      if(v.modelResponseObserved===true)o.modelResponseObserved=true;if(v.conflictingModel===true)o.conflictingModel=true;
      const settings={};for(const k of ['maxTokens','temperature','topP','topK','repetitionPenalty','presencePenalty','frequencyPenalty'])if(typeof v.settings?.[k]==='number'&&Number.isFinite(v.settings[k])&&Math.abs(v.settings[k])<=1000000)settings[k]=v.settings[k];
      if(Object.keys(settings).length){o.settings=settings;o.settingsProvenance=['native-request','native-response','retained-legacy','unknown'].includes(v.settingsProvenance)?v.settingsProvenance:'unknown';}
      if(Object.keys(o).some(k=>!['origin','sourceOrigin'].includes(k)))result.push(o);
    }
    return result;
  }
  function researchMessageEvidence(conversationId,messages,cache){
    const rows=[],idRe=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const model=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(v)?v:null;
    const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?Date.parse(v):Number.isSafeInteger(v)?v:NaN;
    for(const m of messages){
      if(m?.role!=='bot'||!idRe.test(m.id||'')||m.conversation_id!==conversationId)continue;
      const at=date(m.createdAt),q=cache?.[conversationId+':'+m.id+':'+at];
      if(!q||q.id!==m.id||q.conversationId!==conversationId||q.role!=='bot'||!Number.isFinite(at)||date(q.createdAt)!==at||(!q.conflictingPreviousId&&q.previousId&&q.previousId!==m.prev_id))continue;
      if(q.conflictingPreviousId){rows.push({id:m.id,conversationId,createdAt:at,conflictingModel:true,provenance:{sources:q.evidenceSources||[],association:'conflicting-previous-id',routingCause:'unknown'}});continue;}
      const row={id:m.id,conversationId,createdAt:at,requestedModel:model(q.requestedModel),actualModel:model(q.actualModel),responseEngine:model(q.responseEngine),serverModel:model(q.serverModel),modelResponseObserved:q.modelResponseObserved===true,conflictingModel:q.conflictingModel===true};
      row.provenance={sources:Array.isArray(q.evidenceSources)?q.evidenceSources:[],association:'exact-conversation-message-timestamp',previousId:q.previousId?'matched':'not-recorded',requestedResponseDisagreement:row.requestedModel&&row.responseEngine?row.requestedModel!==row.responseEngine:null,routingCause:'unknown'};
      if(UUID.test(q.previousId||''))row.previousId=q.previousId;
      if(typeof q.toolkitModel==='string'&&q.toolkitModel.split(/\s*→\s*/).length<=2&&q.toolkitModel.split(/\s*→\s*/).every(model))row.toolkitModel=q.toolkitModel;
      for(const k of ['elapsedMs','estimatedTokens','promptTokens','contextLimit'])if(Number.isFinite(q[k])&&q[k]>0&&q[k]<=100000000)row[k]=q[k];
      const settings={};for(const k of ['maxTokens','temperature','topP','topK','repetitionPenalty','presencePenalty','frequencyPenalty'])if(typeof q.settings?.[k]==='number'&&Number.isFinite(q.settings[k])&&Math.abs(q.settings[k])<=1000000)settings[k]=q.settings[k];
      if(Object.keys(settings).length)row.settings=settings;
      const observations=researchEvidenceObservations(q);if(observations.length)row.observations=observations;
      if(q.observationCoverageIncomplete===true)row.observationCoverageIncomplete=true;
      if(row.toolkitModel||row.requestedModel||row.actualModel||row.responseEngine||row.serverModel||row.modelResponseObserved||row.conflictingModel||Object.keys(settings).length||['elapsedMs','promptTokens','contextLimit','estimatedTokens'].some(k=>Object.hasOwn(row,k)))rows.push(row);
    }
    return rows;
  }
  function normalCritical(event,counts={}){
    try{DS.traceEvent?.('research-export',event,{mode:'normal',...counts},{critical:true});}catch{}
  }
  async function run(limit, fresh = false, launchWaitMs = 0, verifyAll = false, exclusive = false, queuedAccountId = null, queuedCharacterMode = null) {
    const startupAt = performance.now();
    runId = crypto.randomUUID().replaceAll('-', ''); // Fresh filenames on each export, even in the same helper tab.
    characterReadCircuit=null;lorebookReadCircuit=null;linkedLorebookRunCache.clear();
    characterCheckpointCacheEnabled=false;characterCheckpointCache.clear();
    running=true;cancelled=false;progressBegin('export');archiveWorkerDisabled=false;archiveBackend='not-started';
    for (const key of Object.keys(phaseMs)) { delete phaseMs[key]; delete phaseCount[key]; delete phaseMaxMs[key]; }
    // Browser Web Locks may be delayed even before run-resumable-archive
    // starts. Keep that wait separate from work on the main thread.
    addPhase('launchToRun', launchWaitMs);
    if (launchWaitMs >= 1000) phaseAttribution('launchToRun', launchWaitMs);
    const exportOp = DS.isDiagnosticTraceActive?.('normal') ? DS.diagOperationStart?.('research-export','run-resumable-archive', {
      trigger: 'user-start', reason: fresh ? 'explicit-fresh-export' : 'resume-or-rebuild-export',
      phase: 'discover-retrieve-pack-verify', parentOperationId: ''
    }) : null;
    let exportOutcome = 'completed';
    lastRetrievalStepAt=null;
    document.addEventListener('visibilitychange',exportVisibilityChanged);
    boundary('startup');
    startButton.disabled=true;freshButton.disabled=true;scanButton.disabled=true;quickScanButton.disabled=true;verifyButton.disabled=true;cancelButton.disabled=false;if(githubButton)githubButton.disabled=true;setLimitDisabled(true);
    let selected=[],saved=0,resumeRecord=null;const completed=new Map();let completeCount=0;const memoryStatusCounts={};
    const characterByBot=new Map(),characterPartByBot=new Map(),characterStatusCounts={},characterErrors=[];
    try {
      if (!DS.state?.settings?.enabled || !DS.state?.settings?.showBulkChatResearchExport) throw Error('Enable Research Export in QoL Settings first.');
      if (typeof DS.fetchConversationListPage !== 'function' || typeof DS.fetchChatHistoryPage !== 'function' ||
          typeof DS.researchReadConversationMemories !== 'function') throw Error('Required shared chat or Memory reader is unavailable.');
      update('Checking Downloads permission (a browser permission prompt can make this wait; it is not ZIP CPU time)...');
      if (!await measure('downloadPermission',()=>DS.requestDownloadPermission?.())) throw Error('Downloads permission is needed to verify that ZIP parts actually saved.');
      let resumeScope=null,observationAccount=null;
      if(exclusive){try{const account=await measure('startupAccountRead',()=>speedNativeRequest('account'));if(queuedAccountId&&account.id!==queuedAccountId)throw Error('The native account changed. Queued export stopped before changing checkpoints.');resumeScope=await resumeScopeForId(account.id);observationAccount=account.id;}catch(e){ensureNotCancelled();if(queuedAccountId||(!fresh&&(await withStore('get',NORMAL_RUN_KEY))?.version===1))throw Error('Verify the native account before starting or resuming the export. '+String(e.message||e));}}
      characterCheckpointCacheEnabled=exclusive&&!!resumeScope;
      const cloneRows=observationAccount?await DS.readVerifiedConversationClones?.()||{}:{};
      const creationRows=observationAccount?await DS.readVerifiedConversationCreations?.()||{}:{};
      const generationEvidence=await researchGenerationEvidence();
      ensureNotCancelled();
      if (fresh) {
        update('Starting a fresh download of chat history, native Memories and character metadata...');
        await measure('startupCheckpointReset',()=>clearResearchCheckpoints(true));
        if(queueActive?.mode==='fresh'&&queueActive.startedMode==='normal'){queueActive.freshResetDone=true;persistResearchQueue();}
      }
      // The last DB connection opens here and is kept only for this manual
      // run. This avoids a fresh open/close on every chat checkpoint while
      // leaving per-record transaction atomicity and checkpoints intact.
      exportDb = await measure('exportDbOpen', openDb);
      exportDb.onversionchange = () => {
        exportDb?.close();
        exportDb = null;
        characterCheckpointCacheEnabled=false;characterCheckpointCache.clear();
        cancelled=true;
      };
      const priorSelection = fresh ? null : await measure('selectionCheckpointRead',()=>withStore('get','__pilot_selection__'));
      // Interrupted runs reuse their exact saved catalog; after completion a
      // new Start / Resume refreshes the recent head. Full scan stays exhaustive.
      let characterMode=queuedCharacterMode||characterRetryInput?.value||'reuse';
      await beginRestoredBaseline(resumeScope,!fresh&&!verifyAll);
      const priorRun=!fresh&&exclusive?await withStore('get',NORMAL_RUN_KEY):null;
      if(priorRun?.version===1&&priorRun.scope!==resumeScope)throw Error('Interrupted export belongs to another account. Reconnect the original account or explicitly start Fresh.');
      if(priorRun?.version===1&&!verifyAll){
        limit=priorRun.limit;characterMode=priorRun.mode;verifyAll=priorRun.verifyAll===true;
      }
      const resumed=canResumeNormal(priorRun,resumeScope,limit,characterMode,priorSelection)&&(!verifyAll||priorRun.verifyAll===true);
      if(resumed)verifyAll=verifyAll||priorRun.verifyAll===true;
      boundary('normal-run-configuration',{mode:'normal',fresh,resumed,verifyAll,characterMode});
      const beforeDiscoveryMs=performance.now()-startupAt;
      addPhase('startupBeforeDiscovery',beforeDiscoveryMs);
      phaseAttribution('startupBeforeDiscovery',beforeDiscoveryMs);
      const selection = resumed ? priorSelection : !fresh && priorSelection?.mode==='per-bot-all-v2' &&
        priorSelection?.limit===limit && Array.isArray(priorSelection?.entries)
        ? await measure('discovery',()=>discoverSelection(limit,true,true,priorSelection))
        : await measure('discovery',()=>discoverSelection(limit,false,false,null,fresh&&exclusive===true));
      if(resumeScope){resumeRecord=resumed?{...priorRun,verifyAll}:{conversationId:NORMAL_RUN_KEY,version:1,scope:resumeScope,limit,mode:characterMode,selectionAt:selection.createdAt,startedAt:Date.now(),verifyAll};await withStore('put',resumeRecord);}
      if(resumed){update(`Resuming saved discovery: ${selection.entries.length} conversations. No discovery requests repeated.`);boundary('discovery-checkpoint-reused',{conversations:selection.entries.length});}
      const catalog=selection.entries;
      boundary('discovery-complete',{conversations:catalog.length});
      const githubCoverage = await githubResearchCoverage(catalog,fresh);
      // Fresh has just committed a clear of this database. There cannot be a
      // legacy verified index to migrate in the exclusive export run. Pending
      // rows are still written in the existing 64-item durable windows.
      const freshExclusive=fresh&&exclusive===true;
      const exportIndex=freshExclusive?{conversationId:EXPORT_INDEX_KEY,version:1,rows:{},auditCursor:0}:
        await measure('incrementalIndexRead',()=>loadVerifiedIndex(catalog));
      if(freshExclusive)boundary('fresh-index-initialized',{conversations:catalog.length});
      await yieldLocal();
      const planStarted=performance.now();
      const workplan=buildIncrementalQueue(catalog,exportIndex,githubCoverage.records,
        {fresh,verifyAll,characterMode});
      const workplanMs=performance.now()-planStarted;
      addPhase('workplanBuildSync',workplanMs);
      if(workplanMs>=100)phaseAttribution('workplanBuildSync',workplanMs);
      selected=workplan.work;
      const fullAuditIds=workplan.auditIds;
      const entryById=new Map(selected.map(entry=>[entry.conversationId,entry]));
      const saveIndex=()=>withStore('put',exportIndex);
      const markVerified=(entry,checkpoint,options)=>markVerifiedRow(entry,verifiedIndexRow(checkpoint),options);
      const markVerifiedRow=(entry,next,{fullAudit=false}={})=>{
        if (!next) return;
        const old=exportIndex.rows[entry.conversationId];
        // Reuse the authoritative fresh list metadata even when unchanged
        // history checkpoints were not rewritten to IDB.
        if (nativeCount(entry.expectedMessages)!==null) next.listedMessages=nativeCount(entry.expectedMessages);
        next.activityStamp=listActivityStamp(entry)||old?.activityStamp||next.activityStamp;
        if (fullAudit) next.fullCheckedAt=Date.now();
        else if (old?.fullCheckedAt>0) next.fullCheckedAt=old.fullCheckedAt;
        exportIndex.rows[entry.conversationId]=next;
      };
      update(`Incremental queue: ${catalog.length} conversations retained · ${selected.length} to check (${workplan.auditing} older full-history audits) · ${workplan.excluded} verified chats deferred. No older backups removed.`);
      const startupMs = performance.now() - startupAt;
      addPhase('startupBeforeHistory', startupMs);
      if (DS.isDiagnosticTraceActive?.('normal')) DS.traceEvent?.('research-export', 'startup-ready', {
        operation: 'run-resumable-archive', trigger: 'user-start',
        durationMs: Math.round(startupMs), launchWaitMs: Math.round(launchWaitMs),
        selectedConversations: catalog.length,queuedConversations:selected.length,
        skippedFromQueue:workplan.excluded,olderAudits:workplan.auditing,
        githubSummaries: githubCoverage.indexed,
        // No conversation IDs, chat content, auth data or GitHub credentials.
        phases: Object.fromEntries(['startupBeforeDiscovery','startupAccountRead','startupCheckpointReset','downloadPermission','selectionCheckpointRead','exportDbOpen','discovery','githubResearchIndexRead','incrementalIndexRead','checkpointDispatchSync','workplanBuildSync']
          .filter(name => Number.isFinite(phaseMs[name]))
          .map(name => [name, {wallMs:Math.round(phaseMs[name]), calls:phaseCount[name]||0}]))
      });
      renderPhaseTimings();
      progressStage('export',selected.length,selected.length ? `0/${selected.length} active conversations · ${workplan.excluded} retained` : `No changed histories · ${catalog.length} already retained`);
      if (!catalog.length) throw Error('No conversations found.');
      update(`${selectionNote(selection)} Active work: ${selected.length}; verified histories deferred: ${workplan.excluded}.`);
      const staged=[];let totalMessages=0,totalMemories=0,failed=0,historyFailed=0,partNumber=1;
      let skippedUnchanged=0,skippedGithubFast=0,skippedGithubRemoteOnly=0;
      const reusedArchiveParts=new Map();
      const githubRemoteOnlyIds=[];
      let rulebookStateChats=0,storyMomentChats=0,oocDirectiveCount=0;
      let memoryAuthFailures=0;
      const remainingFiles = new Map();
      boundary('retrieval-start',{conversations:selected.length});
      const flush=async (terminal = false, finalizationReason = terminal ? 'terminal-completion' : 'size-limit') => {
        if (!staged.length) return;
        ensureNotCancelled();
        const stagedConversationCounts = new Map();
        for (const item of staged) if (item.conversationId) {
          stagedConversationCounts.set(item.conversationId,
            (stagedConversationCounts.get(item.conversationId) || 0) + 1);
        }
        const report={finalizationReason,discovery:selection.discovery,selectedBots:selection.discovery.scannedBots,botSelection:limit,selectedConversations:catalog.length,queuedConversations:selected.length,skippedFromQueue:workplan.excluded,olderAudits:workplan.auditing,processedConversations:completed.size,
          conversationsInThisPart:[...stagedConversationCounts.keys()],messagesRead:totalMessages,memoriesRead:totalMemories,
          memoryFailures:failed,historyFailures:historyFailed,historyComplete:completeCount,modelEvidenceCoverage:{status:messageEvidenceStatus,matchedRowsSoFar:messageEvidenceCount,accountPolicy:'verified-scopes-only',routingCause:'not-inferred'},
          exportMode:'incremental-changed-conversations',requestedArchiveMode:fresh?'fresh':'incremental',archiveCoverage:'part-of-run-not-independent-completeness',unchangedVerifiedConversations:skippedUnchanged,
          githubFastSkippedConversations:skippedGithubFast,
          githubRemoteOnlyConversations:skippedGithubRemoteOnly,
          githubRemoteOnlyIds:githubRemoteOnlyIds,
          previousArchivePartsRequired:[...reusedArchiveParts.keys()],
          archiveNote:fresh?'Fresh requested a new archive. Keep all parts; successful completion and individual field coverage must be checked.':'This part contains changed conversations only. Keep earlier verified ZIP parts for locally reused chats. Remote-only skips require your encrypted GitHub Research backup.',
          memoryStatuses:{...memoryStatusCounts},
          storyExport:{scope:'new-or-rebuilt-conversations-only',rulebookStateChats,storyMomentChats,oocDirectiveCount,
            coverage:'Only data returned by existing conversation/history APIs and explicit user OOC lines; missing private state is not inferred'},
          characterFilesInThisPart:staged.filter(x=>x.kind==='character').map(x=>x.entry.name),
          characterCompleteness:{uniqueBotsCollected:characterByBot.size,fetchStatuses:{...characterStatusCounts},
            historicalFallbackRecords:[...characterByBot.values()].filter(c=>c.historicalFallback?.status==='previously-verified-not-current').length,
            linkedLorebooksRead:[...characterByBot.values()].reduce((n,c)=>n+(c.linkedLorebooks||[]).filter(b=>
              (b.status==='present'||b.status==='empty') && b.paginationComplete===true).length,0),
            fieldStatuses:[...characterByBot.values()].reduce((sum,c)=>{for(const [key,count] of Object.entries(c.completeness?.fieldStatuses||{}))sum[key]=(sum[key]||0)+count;return sum;},{}),
            errorCount:characterErrors.length,
            issueBreakdown:characterErrors.reduce((counts,error)=>{
              const key=error.scope==='lorebook' && /pagination incomplete/i.test(String(error.reason||''))
                ? 'lorebook-pagination-incomplete'
                : (error.scope==='character'||error.scope==='refresh')&&error.failureKind==='empty-record'
                  ? (error.scope==='refresh'?'character-refresh-empty-record-retained':'character-api-empty-record')
                  : error.scope==='character' && error.status==='fetch_failed'
                  ? 'character-metadata-fetch-failed'
                  : `${String(error.scope||'other')}:${String(error.status||'unknown')}`;
              counts[key]=(counts[key]||0)+1;return counts;
            },{}),
            errorsTruncated:Math.max(0,characterErrors.length-500),
            // Keep full actionable per-bot failure details for typical exports,
            // bounded for extremely large exports. No IDs are sent to Inspector.
            errors:characterErrors.slice(-500)},
          incompleteConversations:[...stagedConversationCounts.keys()].filter(id=>{
            const record=completed.get(id);return record && (!record.historyComplete||record.memoryStatus==='unavailable'||!record.memoryComplete);
          })};
        update(`Saving and verifying archive part ${partNumber}...`);
        if(resumeScope&&await normalResumeScope()!==resumeScope)throw Error('Native account changed; export stopped before saving this part.');
        const info=await measure('zipBuildAndDownloadTotal',()=>downloadPart(staged.map(x=>x.entry),partNumber,report,resumeScope));
        renderPhaseTimings();

        const ready=[];
        for(const [id,count] of stagedConversationCounts){
          const remaining=(remainingFiles.get(id)||0)-count;
          remainingFiles.set(id,remaining);
          if(remaining>0)continue;
          const row=completed.get(id);
          if(row)ready.push({id,row});
        }
        // Finish verification bookkeeping even if cancellation arrived after
        // the file was saved; an interrupted transaction remains resumable.
        boundary('verified-checkpoints-start',{partNumber,conversations:ready.length});
        // Sequential IDB requests keep only one full record live at a time.
        // Use 16-record atomic slices to amortize transaction setup/commit.
        for(let i=0;i<ready.length;i+=16){
          const committed=await commitVerifiedCheckpointSlice(ready.slice(i,i+16),info.filename);
          for(const {id,summary,fullAudit} of committed){
            const source=entryById.get(id);
            if(source)markVerifiedRow(source,summary,{fullAudit:fullAuditIds.has(id)||fullAudit});
          }
          // Each committed IDB transaction already yields to the event loop.
          // Do not add a throttled timer or another task for every slice.
          if ((i+16)%128===0) boundary('verified-checkpoints-progress',{partNumber,completed:Math.min(i+16,ready.length),conversations:ready.length});
        }
        await saveIndex();
        boundary('verified-checkpoints-complete',{partNumber,conversations:ready.length,finalizationReason,compressedBytes:info.bytes,messagesRead:totalMessages});
        saved++;
        normalCritical('normal-part-verified',{partNumber,finalizationReason,compressedBytes:info.bytes,conversations:stagedConversationCounts.size,verifiedParts:saved,messagesRead:totalMessages,memoriesRead:totalMemories});
        // Historical retention is additional local evidence, not a condition
        // for a successfully verified archive or its existing checkpoints.
        if(resumeScope){
          const rows=[...characterPartByBot].filter(([,name])=>name===info.filename).map(([id])=>characterByBot.get(id)).filter(Boolean);
          try{for(let i=0;i<rows.length;i+=32)await retainVerifiedCharacters(resumeScope,rows.slice(i,i+32));}
          catch{addPhase('historicalCharacterRetentionFailed',0);}
        }
        staged.length=0;partNumber++;
        if (!terminal) boundary('retrieval-resumed',{conversations:completed.size,verifiedParts:saved});
      };
      let messageEvidenceCache=Object.create(null),messageEvidenceStatus='unavailable',messageEvidenceCount=0;
      if(observationAccount&&resumeScope){
        const scopes=new Set(),until=Date.now();let cursor=null,pages=0,complete=false;
        const add=(row,source)=>{
          if(!UUID.test(row?.id||'')||!UUID.test(row?.conversationId||''))return;
          const at=typeof row.createdAt==='string'?Date.parse(row.createdAt):row.createdAt;
          if(!Number.isSafeInteger(at))return;
          const key=row.conversationId+':'+row.id+':'+at,prior=messageEvidenceCache[key]||{};
          const merged={...prior,...row,role:'bot',evidenceSources:[...new Set([...(prior.evidenceSources||[]),source])]};
          for(const f of ['requestedModel','actualModel','responseEngine','serverModel','toolkitModel','previousId']){if(prior[f]&&row[f]&&prior[f]!==row[f])merged.conflictingModel=true;merged[f]=prior[f]||row[f];}
          merged.conflictingModel=merged.conflictingModel===true||prior.conflictingModel===true||row.conflictingModel===true;
          merged.conflictingPreviousId=prior.conflictingPreviousId===true||!!(prior.previousId&&row.previousId&&prior.previousId!==row.previousId);
          merged.modelResponseObserved=prior.modelResponseObserved===true||row.modelResponseObserved===true;
          const observations=[...new Map([...researchEvidenceObservations(prior),...researchEvidenceObservations(row)].map(v=>[JSON.stringify(v),v])).values()];
          merged.observations=observations.slice(0,64);
          merged.observationCoverageIncomplete=prior.observationCoverageIncomplete===true||row.observationCoverageIncomplete===true||(Array.isArray(row.observations)&&row.observations.length>64)||observations.length>64;
          messageEvidenceCache[key]=merged;
        };
        try{do{ensureNotCancelled();const result=await readLocalResearchPage(observationAccount,resumeScope,'models',until,cursor);if(result.next&&JSON.stringify(result.next)===JSON.stringify(cursor))throw Error('model-evidence-cursor-stalled');
          if(/^[a-f0-9]{64}$/.test(result.verifiedScope||''))scopes.add(result.verifiedScope);
          for(const row of result.rows)add(row,'account-scoped-durable-ledger');
          pages++;cursor=result.next;if(!cursor){complete=true;break;}await yieldLocal();
        }while(pages<400);messageEvidenceStatus=complete?'durable-models-read':'durable-models-partial';}catch{ensureNotCancelled();messageEvidenceStatus='durable-models-unavailable-or-partial';}
        try{if(scopes.size){const result=await DS.storageGet('messageGenerationMetadata');const raw=result?.messageGenerationMetadata;if(raw&&typeof raw==='object'&&!Array.isArray(raw)){for(const row of Object.values(raw))if(row?.role==='bot'&&scopes.has(row.accountScope))add(row,'verified-scope-local-cache');messageEvidenceStatus+='; scoped-cache-read';}}}catch{messageEvidenceStatus+='; scoped-cache-unavailable';}
      }
      let partSize=0;
      for (let index=0;index<selected.length;index++) {
        ensureNotCancelled();
        // Persist a small in-flight window before any checkpoint may become
        // staged. If a tab crashes midway, remaining work stays pending on
        // Resume even if a chat had a verified older ZIP. Avoid a write for
        // every one of thousands of conversations during Verify all.
        if (index%64===0) {
          for(let j=index;j<Math.min(index+64,selected.length);j++) {
            const queued=selected[j],old=exportIndex.rows[queued.conversationId]||{};
            exportIndex.rows[queued.conversationId]={...old,botId:queued.botId,backup:'pending'};
          }
          await saveIndex();
        }
        const entry=selected[index];
        update(`Conversation ${index+1}/${selected.length} · ${entry.botName||'Chat'} · ${totalMessages} messages · ${totalMemories} Memories · ${saved} saved parts`);
        let checkpoint=freshExclusive?undefined:await withStore('get',entry.conversationId);
        if(restoreDb&&!fresh&&!verifyAll&&!fullAuditIds.has(entry.conversationId)&&(!checkpoint?.history?.messages?.length||checkpoint.state==='verified')){const restored=await restoredRecord(entry);if(restored&&(!checkpoint?.history?.messages?.length||restored.at>Number(checkpoint.history.lastCheckedAt||checkpoint.history.lastVerifiedAt||checkpoint.at||0))){if(!memoryNeedsResume(checkpoint?.memory)&&Number(checkpoint.memory.checkedAt||0)>Number(restored.memory?.checkedAt||0))restored.memory=checkpoint.memory;checkpoint=restored;}}
        const verifiedBefore = checkpoint;
        if (wasLegacyCountOnlyMismatch(checkpoint)) {
          // Keep downloaded message and Memory records; rebuild only the
          // corrected ZIP metadata from the local checkpoint on Resume.
          checkpoint={...checkpoint,history:{...checkpoint.history,complete:true,error:null}};
          await withStore('put',checkpoint);
          update(`Reusing saved chat data for ${index+1}/${selected.length}; correcting a message-count warning`);
        }
        const remote=githubCoverage.records.get(entry.conversationId);
        if (!fresh && !verifyAll && !fullAuditIds.has(entry.conversationId) && await canSkipGithubVerifiedLocal(entry,checkpoint,remote,
            characterMode)) {
          // GitHub and the complete local verified ZIP agree on count and
          // latest ID. A recent history check means no new API page is needed.
          skippedUnchanged++;skippedGithubFast++;
          markVerified(entry,checkpoint);
          reusedArchiveParts.set(String(checkpoint.lastVerifiedPart),
            (reusedArchiveParts.get(String(checkpoint.lastVerifiedPart))||0)+1);
          totalMessages+=checkpoint.history.messages.length;
          totalMemories+=Array.isArray(checkpoint.memory?.items)?checkpoint.memory.items.length:0;
          completeCount++;
          memoryStatusCounts[checkpoint.memory.status]=(memoryStatusCounts[checkpoint.memory.status]||0)+1;
          completed.set(entry.conversationId,{conversationId:entry.conversationId,
            historyComplete:true,memoryStatus:checkpoint.memory.status,memoryComplete:true,reused:true});
          progressTick(index+1,selected.length,`${skippedGithubFast} GitHub-verified chats skipped without history requests · ${totalMessages} saved messages`);
          if (index%25===0) await yieldLocal();
          continue;
        }
        if (!fresh && !verifyAll && !fullAuditIds.has(entry.conversationId) && characterMode==='reuse' && remote &&
            (!checkpoint?.history?.complete || checkpoint.state!=='verified') &&
            entry.expectedMessages===remote.messageCount) {
          // After cache loss, GitHub may be the only verified archive. Check
          // live newest ID/count before accepting the remote record, rather
          // than downloading all old pages or fabricating a local checkpoint.
          let verified=false;
          try {verified=await measure('githubNewestPageVerification',()=>latestPageMatchesGithub(entry,remote));}
          catch (error) {if(cancelled)throw error;}
          if (verified) {
            skippedGithubRemoteOnly++;githubRemoteOnlyIds.push(entry.conversationId);
            exportIndex.rows[entry.conversationId]={botId:entry.botId,backup:'github',
              savedMessages:remote.messageCount,listedMessages:remote.messageCount,
              newestMessageId:remote.newestMessageId,activityStamp:listActivityStamp(entry),
              checkedAt:Date.now(),fullCheckedAt:0};
            completed.set(entry.conversationId,{conversationId:entry.conversationId,
              historyComplete:true,memoryStatus:'github-verified',memoryComplete:true,reusedGithub:true});
            progressTick(index+1,selected.length,`${skippedGithubRemoteOnly} conversations already backed up on GitHub · newest page verified`);
            if (index%25===0) await yieldLocal();
            continue;
          }
        }
        // Missing, changed or older checkpoints still read the newest API
        // page, then stop at the saved high-water mark. Fresh downloads all.
        let historyError = null;
        const savedHistory = checkpoint?.history;
        try {
          const stagedHistory=stagedHistoryForResume(checkpoint,entry,resumeRecord);
          const history=stagedHistory||await measure('historyReadTotal',()=>restoreDb&&restoreReadsAllowed&&savedHistory?.complete&&savedHistory.messages?.length&&!fullAuditIds.has(entry.conversationId)?checkRestoredHistory(entry,savedHistory,()=>readHistory(entry,savedHistory.restoredBaseline?null:savedHistory,true),observationAccount):readHistory(entry,savedHistory,verifyAll||fullAuditIds.has(entry.conversationId)));
          if(restoreDb&&history.complete){try{await confirmSameCachedAccount(observationAccount);await retainRestoredLiveHistory(entry,history);}catch(e){if(savedHistory?.restoredBaseline||cancelled)throw e;addPhase('restoredCacheWriteSkipped',0);}}
          lastRetrievalStepAt=Date.now();
          const sync=history.sync || {};
          if (sync.mode === 'catch-up') {
            update(`Caught up conversation ${index+1}/${selected.length}: +${sync.added||0} messages, ${sync.updated||0} refreshed · ${sync.fetchedPages||0} pages checked`);
          } else if (sync.mode === 'full-reconcile-missing-anchor') {
            update(`Re-read conversation ${index+1}/${selected.length}: previous latest message no longer exists; saved missing records retained locally`);
          }
          const refreshMemory = !stagedHistory && needsFreshMemorySnapshot(verifiedBefore, history, verifyAll || fullAuditIds.has(entry.conversationId));
          if (!refreshMemory && await mayReuseVerifiedArchive(verifiedBefore,entry,history,characterMode)) {
            // Nothing changed on the newest history page. Keep the verified
            // checkpoint as-is rather than writing its entire message array
            // and reserializing every reply into another ZIP.
            checkpoint=verifiedBefore;
            markVerified(entry,checkpoint,{fullAudit:verifyAll||fullAuditIds.has(entry.conversationId)});
            skippedUnchanged++;
            const oldPart=String(checkpoint.lastVerifiedPart);
            reusedArchiveParts.set(oldPart,(reusedArchiveParts.get(oldPart)||0)+1);
            const oldMemory=checkpoint.memory;
            totalMessages+=checkpoint.history.messages.length;
            totalMemories+=Array.isArray(oldMemory?.items)?oldMemory.items.length:0;
            completeCount++;
            memoryStatusCounts[oldMemory.status]=(memoryStatusCounts[oldMemory.status]||0)+1;
            completed.set(entry.conversationId,{conversationId:entry.conversationId,
              historyComplete:true,memoryStatus:oldMemory.status,memoryComplete:true,reused:true});
            progressTick(index+1,selected.length,
              `${skippedUnchanged} verified chats unchanged · ${totalMessages} messages retained · ${saved} new ZIP parts`);
            if(index % 25===0)await yieldLocal();
            continue;
          }
          checkpoint={...checkpoint,conversationId:entry.conversationId,entry,history,
            // Reset to the first Memory page before persisting new history.
            // Previous verified ZIP/GitHub copies remain intact. A partial
            // refresh must not be merged with an older complete snapshot.
            ...(refreshMemory ? {memory:{status:'unavailable',reason:'memory-refresh-pending',items:[],pages:0,paginationComplete:false,nextCursor:null}} : {}),
            state:'staged',at:Date.now()};
          // A resumed staged history (including its pending Memory cursor)
          // is already committed for this exact selection/run. Do not clone it
          // back to IDB just to change its timestamp. Subsequent Memory pages
          // and ZIP verification still commit normally.
          if(!stagedHistory)await withStore('put',checkpoint);
          else addPhase('checkpointStagedHistoryReuse',0);
        } catch (error) {
          ensureNotCancelled();
          if (savedHistory?.restoredBaseline) throw error;
          historyError=error;
          if (savedHistory?.complete && Array.isArray(savedHistory.messages)) {
            // Never discard a successful earlier snapshot if a catch-up
            // request fails. Record its stale status in the ZIP metadata,
            // and retry on the next Start / Resume.
            checkpoint={...checkpoint,entry,history:{...savedHistory,
              sync:{mode:'catch-up-failed',checkedAt:Date.now(),error:
                String(error?.message||error).slice(0,160)}},state:'staged',at:Date.now()};
            update(`History catch-up failed for ${index+1}/${selected.length}; preserving ${savedHistory.messages.length} previously saved messages`);
          } else {
            checkpoint={...checkpoint,conversationId:entry.conversationId,entry,
              history:{messages:[],header:null,pages:0,expected:entry.expectedMessages,
                complete:false,error:'History API failed: '+String(error?.status || error?.message || 'unknown').slice(0,120)},
              state:'failed-history',at:Date.now()};
          }
          await withStore('put',checkpoint);
        }
        if (!historyError && memoryNeedsResume(checkpoint.memory)) {
          const memory=await measure('memoryReadTotal',()=>readMemories(entry, checkpoint.memory, async partial => {
            checkpoint={...checkpoint,memory:partial,state:'staged',at:Date.now()};
            await withStore('put',checkpoint);
          }));
          checkpoint={...checkpoint,memory,state:'staged',at:Date.now()};
          await withStore('put',checkpoint);
          lastRetrievalStepAt=Date.now();
        }
        if (historyError) {
          // Catch-up failures must not erase previously saved native Memories.
          if (!checkpoint.memory) checkpoint.memory={status:'not-checked',reason:'history-read-failed',items:null};
          ++historyFailed;
        }
        const history=checkpoint.history,memory=checkpoint.memory;
        if(restoreDb&&!historyError&&!memoryNeedsResume(memory)&&Number(memory.checkedAt)>0){try{await confirmSameCachedAccount(observationAccount);await restoreApi.put(restoreDb,restoreScope,'memory',entry.conversationId,{at:memory.checkedAt,quality:2,memory});}catch{addPhase('restoredMemoryWriteSkipped',0);}}
        totalMessages+=history.messages.length;
        if (Array.isArray(memory?.items)) totalMemories+=memory.items.length;
        if (memory?.status === 'unavailable') {
          failed++;
          if (['auth-unavailable','auth-rejected','access-denied','unexpected-memory-format','invalid-json','not-enabled'].includes(memory.reason)) memoryAuthFailures++;
        }
        completed.set(entry.conversationId,{conversationId:entry.conversationId,historyComplete:history.complete && history.sync?.mode!=='catch-up-failed',memoryStatus:memory.status,memoryComplete:!memoryNeedsResume(memory)});
        if (history.complete && history.sync?.mode!=='catch-up-failed') completeCount++;
        memoryStatusCounts[memory.status]=(memoryStatusCounts[memory.status]||0)+1;
        // One character snapshot/file per unique bot across all archive parts.
        // Each conversation points to its file; a later part may reference an
        // earlier part, so also record which ZIP contains the character JSON.
        if (!characterByBot.has(entry.botId)) {
          const character=await measure('characterReadTotal',()=>readCharacter(entry,characterMode,fresh,resumeScope));
          lastRetrievalStepAt=Date.now();
          characterByBot.set(entry.botId,character);
          if(restoreDb&&character.fetchStatus==='present'&&!character.lastRefreshError&&!character.historicalFallback){const captured=Date.parse(character.fetchedAt);if(Number.isFinite(captured)&&captured>0){try{await confirmSameCachedAccount(observationAccount);await restoreApi.put(restoreDb,restoreScope,'character',entry.botId,{at:captured,quality:2,record:character});}catch{addPhase('restoredCharacterWriteSkipped',0);}}}
          characterStatusCounts[character.fetchStatus]=(characterStatusCounts[character.fetchStatus]||0)+1;
          for (const err of character.completeness?.errors||[]) characterErrors.push({botId:entry.botId,...err,...(err.scope==='character'?{httpStatus:err.httpStatus??character.httpStatus??null,failureKind:characterFailureKind(err.status,err.httpStatus??character.httpStatus,err.reason)}:{})});
          if (character.lastRefreshError) characterErrors.push({botId:entry.botId,scope:'refresh',...character.lastRefreshError,failureKind:characterFailureKind(character.lastRefreshError.status,character.lastRefreshError.httpStatus,character.lastRefreshError.reason)});
          const file=await zippedEntry(characterFile(entry.botId),character);
          const projected=archiveProjectedBytes(file);
          if (projected>PART_TARGET) throw Error('A character file exceeds the archive size limit');
          if (staged.length && archivePartReason(partSize,staged.length,projected,1)) {await flush(false,archivePartReason(partSize,staged.length,projected,1));partSize=0;}
          characterPartByBot.set(entry.botId,`spicychat-research-${runId}-part-${String(partNumber).padStart(3,'0')}.zip`);
          staged.push({conversationId:null,kind:'character',entry:file});
          partSize+=projected;
        }
        // These files are derived from already-fetched history/metadata only;
        // adding them never triggers more network requests or invalidates a
        // completed history/Memory checkpoint.
        const storyResearch=await measure('storyStateIndex',()=>collectResearchStoryData(entry,history));
        if(storyResearch.rulebook.status==='present') rulebookStateChats++;
        if(storyResearch.moments.status==='present') storyMomentChats++;
        oocDirectiveCount+=storyResearch.ooc.found;
        // Keep unedited JSON and original message fields, including exact Markdown and timestamps.
        const fileList=[];
        // Conversation-specific API metadata stays intact, while the repeated
        // nested character object lives once in characters/<bot-id>.json.
        const slimRow = entry.row && typeof entry.row==='object' && !Array.isArray(entry.row)
          ? Object.fromEntries(Object.entries(entry.row).filter(([key])=>key!=='character')) : entry.row;
        fileList.push(await zippedEntry(`conversations/${entry.conversationId}/conversation.json`,{
          conversation:{...entry,row:slimRow},conversationType:cloneRows[entry.conversationId]?.bot===entry.botId?"cloned":creationRows[entry.conversationId]?.bot===entry.botId?"new":"unknown",cloneAncestry:cloneRows[entry.conversationId]?.bot===entry.botId?cloneRows[entry.conversationId]:undefined,characterFile:characterFile(entry.botId),
          characterArchivePart:characterPartByBot.get(entry.botId),
          history:{expected:reportedHistoryCount(entry,history),evidence:historyEvidence(entry,history),retrieved:history.messages.length,pages:history.pages,
            complete:history.complete && history.sync?.mode!=='catch-up-failed',
            error:history.sync?.mode==='catch-up-failed' ? 'Catch-up API unavailable; saved snapshot reused' : history.error,
            countWarning:countWarningFor(reportedHistoryCount(entry,history),history.messages.length),apiMetadata:history.header,
            newestSavedMessageId:history.newestMessageId||String(history.messages.at(-1)?.id||''),
            sync:history.sync||null,orphanedCheckpointMessages:history.orphanedMessages?.length||0},
          memoryStatus:memory.status,memoryError:memory.reason||null,
          memoryPaginationComplete:!memoryNeedsResume(memory),memoryCheckedAt:memory.checkedAt||null,
          storyResearchFiles:{rulebookStates:'rulebook-states.json',storyMoments:'story-moments.json',
            oocDirectives:'ooc-directives.json'},
          storyResearchStatus:{rulebook:storyResearch.rulebook.status,moments:storyResearch.moments.status,
            ooc:storyResearch.ooc.status,historyComplete:storyResearch.rulebook.historyComplete}}));
        fileList.push(await zippedEntry(`conversations/${entry.conversationId}/rulebook-states.json`,storyResearch.rulebook));
        fileList.push(await zippedEntry(`conversations/${entry.conversationId}/story-moments.json`,storyResearch.moments));
        fileList.push(await zippedEntry(`conversations/${entry.conversationId}/ooc-directives.json`,storyResearch.ooc));
        fileList.push(await zippedEntry(`conversations/${entry.conversationId}/memories.json`,{conversationId:entry.conversationId,
          source:'spicychat-native-memories',status:memory.status,reason:memory.reason||null,httpStatus:memory.httpStatus||null,
          paginationComplete:!memoryNeedsResume(memory),checkedAt:memory.checkedAt||null,pages:memory.pages|| (Array.isArray(memory.items)&&memory.items.length ? 1 : 0),
          memories:memory.items}));
        const messageEvidence=researchMessageEvidence(entry.conversationId,history.messages,messageEvidenceCache);
        if(messageEvidence.length){fileList.push(await zippedEntry(`conversations/${entry.conversationId}/generation-metadata.json`,{schema:'dsq-research-message-evidence-v1',conversationId:entry.conversationId,source:'verified-account-local-evidence-matched-message-conversation-date',rows:messageEvidence}));messageEvidenceCount+=messageEvidence.length;}
        let chunkIndex=1;
        // Bound each worker handoff to 150 messages (or less). The worker
        // serializes each message once, and can split earlier for 2 MB chunks.
        for(let offset=0;offset<history.messages.length;offset+=150){
          ensureNotCancelled();
          const batch=history.messages.slice(offset,offset+150);
          const packed=await zippedMessages(entry.conversationId,batch,chunkIndex,generationEvidence);
          chunkIndex=packed.nextChunkIndex;
          fileList.push(...packed.entries);
          await yieldLocal();
        }
        if(!history.messages.length){
          const packed=await zippedMessages(entry.conversationId,[],chunkIndex,generationEvidence);
          fileList.push(...packed.entries);
        }
        // A deleted/regenerated latest message requires a full live-history
        // reconcile. Preserve any previously exported records that disappeared
        // from that API snapshot as separate, clearly historical ZIP entries.
        // Never mix them with the current conversation timeline or silently
        // discard them from the local checkpoint.
        const orphaned = Array.isArray(history.orphanedMessages) ? history.orphanedMessages : [];
        for (let offset=0;offset<orphaned.length;offset+=150) {
          ensureNotCancelled();
          fileList.push(await zippedEntry(
            `conversations/${entry.conversationId}/previously-saved-unavailable-${String(1+Math.floor(offset/150)).padStart(4,'0')}.json`,
            {conversationId:entry.conversationId,status:'previously-saved-not-in-current-api-history',
             note:'Historical backup copy only. Do not treat these records as currently available messages.',
             messages:orphaned.slice(offset,offset+150)}));
          await yieldLocal();
        }
        remainingFiles.set(entry.conversationId, fileList.length);
        for (const file of fileList) {
          const projected=archiveProjectedBytes(file);
          if(staged.length && archivePartReason(partSize,staged.length,projected,1)) {await flush(false,archivePartReason(partSize,staged.length,projected,1));partSize=0;}
          if(projected>PART_TARGET) throw Error('A single file exceeds the archive size limit');
          staged.push({conversationId:entry.conversationId,entry:file});partSize+=projected;
        }
        if (historyError && [401, 403, 429].includes(Number(historyError?.httpStatus || 0))) {
          await flush(false,'partial-history-failure');
          throw Error('Chat history was rejected or rate-limited. Stopped to protect the account; saved parts are verified and can be resumed.');
        }
        if (memoryAuthFailures >= 2 || memory?.reason === 'rate-limited') {
          await flush(false,'partial-memory-failure');
          throw Error('Native Memory access failed on multiple conversations. Stopped further Memory requests; completed data is checkpointed.');
        }
        progressTick(index+1,selected.length,`${index+1}/${selected.length} conversations · ${totalMessages} messages · ${totalMemories} Memories · ${saved} ZIP parts`);
        if(index+1<selected.length)await paceDelay(350);
      }
      boundary('retrieval-loop-complete',{conversations:completed.size});
      update('Collecting locally retained generation, model and action observations…');
      const localEvidence=await collectLocalResearchEvidence(observationAccount,resumeScope,async file=>{
        const projected=archiveProjectedBytes(file),reason=archivePartReason(partSize,staged.length,projected,1);
        if(staged.length&&reason){await flush(false,reason);partSize=0;}
        if(projected>PART_TARGET)throw Error('A local observation file exceeds the archive size limit');
        staged.push({kind:'local-observations',entry:file});partSize+=projected;
      });
      // All archive-entry calls above are individually awaited. This marker
      // reports the observed queue size; it does not infer worker completion.
      boundary('worker-entry-drain-observed',{entries:staged.length});
      if (staged.length) await flush(true);
      else await saveIndex(); // includes audited/reused chats even when no new ZIP was needed
      if(resumeRecord)await withStore('put',{conversationId:NORMAL_RUN_KEY,version:0,completedAt:Date.now()});
      boundary('local-export-complete',{verifiedParts:saved});
      progressFinish();
      renderPhaseTimings();
      const failedCharacters=characterStatusCounts.fetch_failed||0;
      const emptyCharacters=characterErrors.filter(error=>error.scope==='character'&&error.failureKind==='empty-record').length;
      const retainedEmptyRefreshes=characterErrors.filter(error=>error.scope==='refresh'&&error.failureKind==='empty-record').length;
      const incompleteLorebooks=characterErrors.filter(error=>error.scope==='lorebook' &&
        /pagination incomplete/i.test(String(error.reason||''))).length;
      const exportSummary = `Export finished (${selection.discovery.scannedBots} bots, ${catalog.length} saved conversations, ${selected.length} checked, ${workplan.excluded} already backed up and deferred): ${skippedUnchanged} unchanged local chats reused (${skippedGithubFast} skipped without history requests), ${skippedGithubRemoteOnly} verified only on GitHub, ${totalMessages} messages checked in this run, ${totalMemories} native Memories checked, ${characterByBot.size} updated character records, ${saved} new ZIP parts. ${emptyCharacters} empty character API records (HTTP 200), ${Math.max(0,failedCharacters-emptyCharacters)} other character fetch failures, ${retainedEmptyRefreshes} empty refreshes with earlier character data retained, ${incompleteLorebooks} incomplete Lorebooks, ${characterErrors.length} metadata issues; ${failed} Memory reads unavailable, ${historyFailed} history reads failed.` +
        (skippedUnchanged || skippedGithubRemoteOnly ? ' Keep older ZIP parts and any GitHub Research backups for reused chats; Fresh creates a complete standalone archive.' : '');
      if(queuedAccountId&&(historyFailed||failed))exportOutcome='partial';
      const evidenceSummary=` Local evidence: ${localEvidence.collections.generations.rows} generation observations, ${localEvidence.collections.actions.rows} action observations, ${messageEvidenceCount} matched message metadata records (cache: ${messageEvidenceStatus}).`;
      update(exportSummary+evidenceSummary);
      // Stage only changed Research records. The browser's GitHub backup
      // service then uploads them when authorized; download verification and
      // saved ZIPs do not depend on GitHub availability.
      try {
        if (!selected.length) {
          update(`${exportSummary}${evidenceSummary}\n\nNo changed Research records to stage; existing GitHub and ZIP backups are unchanged.`);
        } else {
        boundary('github-staging-start',{conversations:selected.length});
        const github=await measure('githubStagingTotal',()=>stageVerifiedResearchGithub(selected,characterByBot,runId));
        boundary('github-staging-complete',{configured:!!github?.configured});
        if(github?.configured)update(`${exportSummary}${evidenceSummary}\n\nGitHub research ${github.queued?'upload queued':'staged but not queued'}: ${github.staged} changed records, ${github.reused} already staged, ${github.skipped} skipped. Check GitHub Backup for upload status. Keep earlier ZIP parts for unchanged chats.`);
        else update(`${exportSummary}${evidenceSummary}\n\nGitHub research backup isn't configured here. ZIP exports are local; enable the Research category in GitHub Backup to send verified records.`);
        }
      } catch(error) {
        if(cancelled)exportOutcome='cancelled';
        boundary('github-staging-incomplete',{outcome:error?.message==='cancelled'?'cancelled':'failed'});
        update(`${exportSummary}${evidenceSummary}\n\nZIP downloads are verified, but GitHub staging needs attention: ${error?.message||error}. Your saved exports are safe.`);
      }
    } catch (error) {
      exportOutcome = error?.message === 'cancelled' ? 'cancelled' : 'failed';
      progressStop(error?.message==='cancelled' ? 'Cancelled' : 'Stopped');
      update(error?.message==='cancelled' ? `Stopped. ${saved} archive parts verified; completed conversations remain locally checkpointed.` :
        `Stopped: ${error?.message||error}. ${saved} archive parts verified. Local checkpoints are preserved for Resume.`);
    } finally {
      boundary('terminal-completion',{outcome:exportOutcome,verifiedParts:saved});
      document.removeEventListener('visibilitychange',exportVisibilityChanged);
      exportPhase=null;
      stopArchiveWorker();
      linkedLorebookRunCache.clear();
      linkedLorebookInFlight.clear();
      characterCheckpointCacheEnabled=false;characterCheckpointCache.clear();
      if (progressTimer) {clearTimeout(progressTimer); progressTimer=null;}
      if (pendingProgress) {applyProgress(pendingProgress);pendingProgress='';}
      renderPhaseTimings();
      console.info('[DragonScript Research Export] Archive backend:',archiveBackend,'Phase timings (ms; API phases include network pacing):', {...phaseMs});
      if (exportOp) DS.diagOperationEnd?.(exportOp, {
        outcome: exportOutcome, counts: { scanned: selected.length, changed: completed.size, skipped: selected.length - completed.size },
        meta: { archiveBackend, verifiedParts: saved,
          phases: Object.fromEntries(Object.entries(phaseMs).map(([name, ms]) => [name, {
            wallMs: Math.round(ms), count: phaseCount[name] || 0,
            maxWallMs: Math.round(phaseMaxMs[name] || 0)
          }])), activeMeasurement: 'phase-wall-includes-api-and-download-waits' }
      });
      // No export database connection lives beyond a user-requested run.
      const finishedDb=exportDb;
      exportDb=null;
      try { finishedDb?.close(); } catch {}
      endRestoredBaseline();
      normalCritical('normal-resource-cleanup',{outcome:exportOutcome,verifiedParts:saved,outstandingWorkerJobs:workerRequests.size,linkedLorebookCacheSize:linkedLorebookRunCache.size,databaseReleased:exportDb===null});
      normalCritical('normal-terminal-completion',{outcome:exportOutcome,verifiedParts:saved,conversations:completed.size,selected: selected.length,phases:researchPhaseMetrics(),historicalRetentionFailures:phaseCount.historicalCharacterRetentionFailed||0});
      running=false;startButton.disabled=false;freshButton.disabled=false;scanButton.disabled=false;quickScanButton.disabled=false;verifyButton.disabled=false;cancelButton.disabled=true;if(githubButton)githubButton.disabled=false;setLimitDisabled(false);
    }
    return exportOutcome;
  }
  // Separate, account-scoped messages-only snapshot. It never marks full
  // Research checkpoints verified or stages anything to GitHub. A partial
  // download may be repeated after interruption; only complete verified parts
  // advance the saved cursor. New sessions always rediscover the entire account.
  async function recoverPendingSpeedPart(state,catalog){
    const pending=state.pendingPart;
    if(!pending)return state;
    const {filename,bytes,after,next,part,messages,ids}=pending;
    if(!/^spicychat-research-speed-[a-f0-9]{32}-part-\d{3,}\.zip$/.test(filename)||!Number.isSafeInteger(bytes)||bytes<=100||bytes>300_000_000||
      !Number.isFinite(after)||after<=0||part!==state.parts+1||!Number.isSafeInteger(next)||next<=state.next||next>catalog.length||
      !Number.isSafeInteger(messages)||messages<0||!(await loadRestoreApi()).validSpeedRange(state,catalog,pending))throw Error('Pending Speed download checkpoint is invalid; verified parts retained.');
    ensureNotCancelled();
    const result=await verifyRequest(filename,bytes,after);
    ensureNotCancelled();
    if(result.ok){
      await retainSpeedArchiveReceipts(state,ids);
      const committed=speedCommittedState({...state,next,exported:speedExported(state)+ids.length,skipped:(state.skipped||0)+(pending.skipped||0),parts:part,messages:state.messages+messages,complete:next===catalog.length,totalConversations:catalog.length,lastVerifiedPart:filename,pendingPart:null,unresolved:null});
      await commitSpeedPart(committed,catalog.slice(state.next,next).map(e=>e.conversationId));
      boundary('speed-part-recovered',{...speedCoverage(committed),partNumber:part,compressedBytes:bytes,messages,conversations:ids.length,finalizationReason:pending.finalizationReason||'legacy-unknown'});
      return committed;
    }
    // A missing browser receipt is not proof that a ZIP never reached disk.
    // Do not automatically redownload a possibly verified part.
    if(!['download-not-found','interrupted','size-mismatch'].includes(result.status))throw Error('Previous Speed ZIP verification is pending or unavailable. Check Downloads and resume.');
    if(!await confirmResearch(`The previous Speed ZIP (${filename}) could not be verified (${result.status}). Continue only if that file is absent or unusable. Keep any verified ZIPs; do not keep two copies of the same part.`, 'speed-download-recovery'))throw Error('Previous Speed download remains unresolved; all checkpoints retained.');
    ensureNotCancelled();await confirmSameCachedAccount(speedAccountId);ensureNotCancelled();
    const cleared={...state,pendingPart:null};await withStore('put',cleared);return cleared;
  }
  function speedResourceSnapshot(){return {bridgeReadsPending:speedBridgePending,workerJobsPending:workerRequests.size,workerPresent:!!archiveWorker,workerStarting:!!archiveWorkerStartup,progressTimerPending:!!progressTimer,downloadVerificationPending,downloadUrlGracePending,dbConnectionOpen:!!exportDb};}
  async function runSpeed(exclusive, verifiedAccountId = null, resumeOnly=false, preferDelta=speedDeltaInput?.checked!==false, preferVerify=speedVerifyInput?.checked===true) {
    if(!exclusive)throw Error('Speed export requires browser Web Locks to protect its checkpoints.');
    running=true;cancelled=false;speedCancelAt=null;progressBegin('speed');archiveWorkerDisabled=false;archiveBackend='not-started';
    for(const key of Object.keys(phaseMs)){delete phaseMs[key];delete phaseCount[key];delete phaseMaxMs[key];}
    for(const b of [startButton,freshButton,scanButton,quickScanButton,verifyButton,githubButton,speedButton])b.disabled=true;
    cancelButton.disabled=false;setLimitDisabled(true);
    document.addEventListener('visibilitychange',exportVisibilityChanged);boundary('speed-startup');
    let verifiedParts=0,outcome='failed',retained=null;
    let entries=[],pendingIds=[],size=0,queued=0,pendingMessages=0,pendingWarnings=0,pendingLegacy=0,pendingSkipped=0,processedThrough=0,pendingSkipIds=[];
    let retainedState=null,selectionReused=null,liveHistories=0,reusedHistories=0,retrievalStartedAt=null,lastJournalAt=0,terminalFailure=null;
    try {
      if(!DS.state?.settings?.enabled||!DS.state?.settings?.showBulkChatResearchExport)throw Error('Enable Research Export in QoL Settings first.');
      if(!await measure('downloadPermission',()=>DS.requestDownloadPermission?.()))throw Error('Downloads permission is needed to verify saved ZIP parts.');
      ensureNotCancelled();
      if(verifiedAccountId)await confirmSameCachedAccount(verifiedAccountId);
      ensureNotCancelled();
      const account=verifiedAccountId?{id:verifiedAccountId}:await speedNativeRequest('account');
      if(typeof account.id!=='string'||!account.id||account.id.length>160)throw Error('Native account identity unavailable.');
      speedAccountId=account.id;
      const accountScope=await resumeScopeForId(speedAccountId);
      await beginRestoredBaseline(accountScope);
      const cloneRows=await DS.readVerifiedConversationClones?.()||{};
      const creationRows=await DS.readVerifiedConversationCreations?.()||{};
      const generationEvidence=await researchGenerationEvidence();
      activeDatabase=await speedDatabaseForAccount(speedAccountId);
      exportDb=await openDb();exportDb.onversionchange=()=>{exportDb?.close();exportDb=null;cancelled=true;};
      const stateKey='__speed_run_v1__';
      let state=await withStore('get',stateKey);retainedState=state;
      if(state?.complete){
        // Crash after the final atomic ZIP commit is still a completed run.
        // Show the durable receipt; an explicit confirmation starts a new snapshot.
        if(resumeOnly||!await confirmResearch(`Previous Speed snapshot already verified: ${speedResult(state)} in ${state.parts} ZIP parts. Start a new snapshot? Cancel keeps the completed result.`,'speed-start-new')){
          outcome='completed';retained={...speedCoverage(state),stagedConversations:0};progressFinish();
          update(`Previous Speed export completed: ${speedResult(state)}, ${state.messages} messages, ${state.parts} verified ZIP parts. No duplicate download started.`);return outcome;
        }
      }else if(resumeOnly&&!state)throw Error('Saved Speed run is unavailable; do not start a new snapshot automatically.');
      const resumed=!!state&&!state.complete;
      if(!resumed&&preferDelta&&!restoreDb&&preferVerify&&!await confirmResearch('No restored ZIP cache is available. Verify all will read and export every conversation. Continue with a full snapshot?','speed-verify-no-baseline')){outcome='cancelled';return outcome;}
      if(resumed&&!resumeOnly&&((state.verifyAll===true)!==preferVerify||(state.delta===true)!==preferDelta)){
        if(!await confirmResearch('An unfinished Speed run uses '+(state.verifyAll?'full-history verification':'recent-history catch-up')+' and '+(state.delta?'changed-only output':'full snapshot output')+'. Resume with its original mode? Start another run after it completes to change the mode.','speed-resume-mode')){outcome='cancelled';return outcome;}
      }
      if(!resumed){
        // Speed Fresh resets working checkpoints, not verified historical character snapshots.
        await clearResearchCheckpoints(true);
        state={conversationId:stateKey,sessionId:crypto.randomUUID(),next:0,exported:0,skipped:0,delta:!!restoreDb&&preferDelta,verifyAll:preferVerify===true,parts:0,messages:0,complete:false,stagedThrough:0,lastProgressAt:Date.now()};
      }
      // Legacy parts may have a different runId after each restart. Whole-chat
      // Speed parts remain independently importable; new parts share one ID.
      if(!/^[a-f0-9]{32}$/.test(state.archiveRunId||'')){
        state={...state,archiveRunId:crypto.randomUUID().replaceAll('-','')};
        // The running receipt below commits the ID and state together before discovery.
      }
      state={...state,runReceipt:speedRunReceipt(state,'running'),lastProgressAt:Date.now()};await withStore('put',state);retainedState=state;runId=state.archiveRunId;
      retained={...speedCoverage(state),stagedConversations:0};
      speedTrace('speed-run-configuration',{fresh:!resumed,resumed,verifyAll:state.verifyAll===true,messagesOnly:true,memories:false,characterDefinitions:false,lorebooks:false,rulebooks:false,github:false,...retained});
      boundary(resumed?'speed-resume':'speed-discovery-start',{mode:'speed',fresh:!resumed,resumed,...retained});
      // A completed selection belongs only to this interrupted snapshot. All
      // new snapshots start with an empty speed database and an exhaustive scan.
      // A new exclusive Speed run has just cleared all mutable checkpoints.
      let selection=resumed?await withStore('get','__pilot_selection__'):null;
      if(!selection||selection.limit!=='all'||!Array.isArray(selection.entries)){
        if(state.next>0)throw Error('Saved Speed catalog is missing; verified parts retained. Do not restart discovery over this cursor.');
        selectionReused=false;selection=await measure('discovery',()=>discoverSelection('all',false,false,null,!resumed));
      }else {selectionReused=true;speedTrace('speed-resume',{...retained});boundary('speed-discovery-reused',{conversations:selection.entries.length});}
      const catalog=selection.entries;
      if(!catalog.length)throw Error('No conversations found.');
      if(new Set(catalog.map(e=>e.conversationId)).size!==catalog.length)throw Error('Saved Speed catalog contains duplicate conversations; checkpoint retained.');
      if(!Number.isSafeInteger(state.next)||state.next<0||state.next>catalog.length||!Number.isSafeInteger(speedExported(state))||!Number.isSafeInteger(state.skipped??0)||speedExported(state)<0||(state.skipped??0)<0||speedExported(state)+(state.skipped??0)!==state.next)throw Error('Speed checkpoint cursor is invalid.');
      speedTrace('speed-discovery-complete',{conversations:catalog.length,cacheHits:selectionReused?(selection.discovery?.scannedBots||0):(selection.discovery?.reusedBotScans||0),cacheMisses:selectionReused?0:(selection.discovery?.liveBotChecks||0),selectionReused});boundary('discovery-complete',{conversations:catalog.length});
      if(resumed)state=await recoverPendingSpeedPart(state,catalog);state={...state,totalConversations:catalog.length,stagedThrough:Math.max(state.next,state.stagedThrough||0)};await withStore('put',state);retainedState=state;
      retained={...speedCoverage(state),stagedConversations:0};
      processedThrough=state.next;
      progressStage('export',catalog.length,`${state.next}/${catalog.length} checked conversations · ${state.verifyAll?'Verify all histories':'Catch up'}`);
      progressTick(state.next,catalog.length);
      const flush=async(reason)=>{
        if(processedThrough===state.next)return;
        ensureNotCancelled();
        const next=processedThrough;
        if(!entries.length){
          if(await normalResumeScope()!==accountScope)throw Error('Native account changed; Speed export stopped before saving progress.');
          const committed=speedCommittedState({...state,next,exported:speedExported(state),skipped:(state.skipped||0)+pendingSkipped,complete:next===catalog.length,unresolved:null});
          await commitSpeedPart(committed,pendingSkipIds);state=committed;retainedState=state;
          pendingSkipped=0;pendingSkipIds=[];retained={...speedCoverage(state),stagedConversations:0};
          return;
        }
        const report={exportMode:'messages-only-speed',snapshotId:state.sessionId,botSelection:'all',selectedConversations:catalog.length,speedVerification:state.verifyAll?'full-history':'catch-up-when-available',
          fromConversation:speedExported(state)+1,throughConversation:speedExported(state)+queued,messagesInThisPart:pendingMessages,
          ...(state.delta?{speedDelta:true,archiveCoverage:'changed-conversations-only',selectedConversationsMeaning:'catalog-size-upper-bound',catalogCheckedThrough:next,unchangedSkipped:(state.skipped||0)+pendingSkipped,deltaRunComplete:next===catalog.length}:{}),
          includes:{messages:true,memories:false,characterDefinitions:false,lorebooks:false,rulebooks:false,storyResearch:false},
          finalizationReason:reason,completeSnapshot:!state.delta&&next===catalog.length,historyCoverage:'observed-native-pagination-not-count-guarantee',nativeHistoryCompleteness:'not-independently-proven',countDiscrepanciesInPart:pendingWarnings,legacyHistoriesInPart:pendingLegacy,priorLegacyPartCoverageUnknown:!!state.priorLegacyPartCoverageUnknown};
        if(await normalResumeScope()!==accountScope)throw Error('Native account changed; Speed export stopped before saving this part.');
        const partNumber=state.parts+1, partMessages=pendingMessages, partConversations=queued;
        speedTrace('speed-part-finalizing',{partNumber,finalizationReason:reason,projectedBytes:size,conversations:queued,messages:pendingMessages,entries:entries.length,...retained});
        const info=await downloadPart(entries,state.parts+1,report,accountScope,async receipt=>{
          // Persist an intent before the click; a crash after verification but
          // before the atomic cursor commit can recover the exact same part.
          state={...state,pendingPart:{...receipt,next,part:state.parts+1,messages:pendingMessages,ids:[...pendingIds],skipped:pendingSkipped,finalizationReason:reason}};
          await withStore('put',state);retainedState=state;
        });
        // No new API reads after this point until the verified cursor commits.
        await retainSpeedArchiveReceipts(state,pendingIds);
        const committed=speedCommittedState({...state,next,exported:speedExported(state)+queued,skipped:(state.skipped||0)+pendingSkipped,parts:state.parts+1,messages:state.messages+pendingMessages,complete:next===catalog.length,lastVerifiedPart:info.filename,unresolved:null,pendingPart:null});
        await commitSpeedPart(committed,[...pendingIds,...pendingSkipIds]);state=committed;retainedState=state;verifiedParts++;
        entries=[];size=0;queued=0;pendingMessages=0;pendingIds=[];pendingWarnings=0;pendingLegacy=0;pendingSkipped=0;pendingSkipIds=[];
        retained={...speedCoverage(state),stagedConversations:0};
        const partEvidence={partNumber,finalizationReason:reason,compressedBytes:info.bytes,conversations:partConversations,messages:partMessages,...retained};
        speedTrace('speed-part-verified',partEvidence);
        boundary('speed-part-verified',partEvidence);
        boundary('verified-checkpoints-complete',{conversations:state.next,verifiedParts:state.parts});
      };
      if(state.parts&&!Object.hasOwn(state,'priorLegacyPartCoverageUnknown')){state={...state,priorLegacyPartCoverageUnknown:true};await withStore('put',state);}
      else if(!state.parts&&!Object.hasOwn(state,'priorLegacyPartCoverageUnknown'))state.priorLegacyPartCoverageUnknown=false;
      speedTrace('speed-retrieval-start',{conversations:catalog.length-state.next,...retained});boundary('retrieval-start',{conversations:catalog.length-state.next,...retained});
      retrievalStartedAt=performance.now();
      for(let i=state.next;i<catalog.length;i++){
        ensureNotCancelled();const entry=catalog[i];
        const key='__speed_history_'+entry.conversationId;
        // Fresh exclusive run + unique catalog IDs means no staged record can
        // exist for this conversation. Resume must still inspect every key,
        // including rows committed after the last progress journal.
        const prior=resumed?await withStore('get',key):null;
        let history,readLive=false,historyReadyAt=performance.now();
        if(prior?.sessionId===state.sessionId&&prior.botId===entry.botId&&prior.history?.complete===true&&Array.isArray(prior.history.messages)&&!prior.history.messages[0]?.prev_id&&(!state.verifyAll||prior.history.sync?.mode==='speed-full')){history=prior.history;reusedHistories++;}
        else{
          try{
            readLive=true;
            const fullRead=()=>readSpeedHistory(entry,()=>({...retained,conversationIndex:i+1,totalConversations:catalog.length}));
            if(state.verifyAll){
              // Promote an untouched legacy ZIP receipt before replacing the live cache.
              if(restoreDb)try{await restoreApi.archiveReceipt(restoreDb,restoreScope,entry.conversationId,entry.botId);}catch{addPhase('restoredArchiveCompareFailed',0);}
              await confirmSameCachedAccount(speedAccountId);
              history=await measure('historyReadTotal',fullRead);
              addPhase('speedFullHistoryVerification',0);
            }else{
              const restored=await restoredRecord(entry);
              history=await measure('historyReadTotal',()=>restored?.history?.messages?.length?checkRestoredHistory(entry,restored.history,fullRead,speedAccountId):fullRead());
            }
            if(restoreDb){await confirmSameCachedAccount(speedAccountId);await retainRestoredLiveHistory(entry,history);}
          }
          catch(error){
            if(error?.message!=='cancelled'){
              const evidence=error.speedEvidence||speedPageEvidence(error,0,0);
              // Save ordinal and categorical failure only, no message or auth data.
              state={...state,unresolved:{index:i,conversationId:entry.conversationId,...evidence,at:Date.now()}};
              await withStore('put',state);retainedState=state;
            }
            throw error;
          }
          historyReadyAt=performance.now();
          await withStore('put',{conversationId:key,sessionId:state.sessionId,botId:entry.botId,history});liveHistories++;
        }
        retained.stagedConversations=i+1-state.next;
        state={...state,stagedThrough:Math.max(state.stagedThrough||0,i+1),lastProgressAt:Date.now()};retainedState=state;
        if(i===state.next||i+1===catalog.length||(i+1)%25===0||Date.now()-lastJournalAt>=SPEED_PROGRESS_INTERVAL){
          state={...state,runReceipt:speedRunReceipt(state,'running')};await withStore('put',state);retainedState=state;lastJournalAt=Date.now();
          speedTrace('speed-checkpoint-progress',{conversationIndex:i+1,totalConversations:catalog.length,...speedCoverage(state),stagedConversations:Math.max(0,state.stagedThrough-state.next)});
        }
        ensureNotCancelled();
        lastRetrievalStepAt=Date.now();
        if(state.delta&&await speedArchiveMatch(entry,history)){
          pendingSkipped++;pendingSkipIds.push(entry.conversationId);processedThrough=i+1;
          // Commit long runs of unchanged chats without producing empty ZIPs.
          if(!entries.length&&(pendingSkipped>=25||i+1===catalog.length))await flush('unchanged-progress');
          progressTick(i+1,catalog.length,`${i+1}/${catalog.length} checked · ${speedExported(state)} ZIP-verified · ${(state.skipped||0)+pendingSkipped} unchanged · ${queued} staged`);
          if(readLive){
            addPhase('speedHistoryPostReadWork',performance.now()-historyReadyAt);
            if(i+1<catalog.length){const remaining=350-(performance.now()-historyReadyAt);if(remaining>0)await paceDelay(remaining,'speedHistoryGapPacing');}
          }
          continue;
        }
        // Minimal metadata is retained so each message file has a chat ID,
        // bot ID, ordering and verification evidence; no definition fetches.
        const files=[await zippedEntry(`conversations/${entry.conversationId}/conversation.json`,{
          conversation:{conversationId:entry.conversationId,botId:entry.botId,botName:entry.botName,row:{id:entry.conversationId,character_id:entry.botId,createdAt:entry.row?.createdAt,user_persona_id:entry.row?.user_persona_id,num_messages:entry.row?.num_messages,message_count:entry.row?.message_count}},
          conversationType:cloneRows[entry.conversationId]?.bot===entry.botId?"cloned":creationRows[entry.conversationId]?.bot===entry.botId?"new":"unknown",cloneAncestry:cloneRows[entry.conversationId]?.bot===entry.botId?cloneRows[entry.conversationId]:undefined,
          history:{expected:reportedHistoryCount(entry,history),evidence:historyEvidence(entry,history),retrieved:history.messages.length,pages:history.pages,complete:history.complete===true,countWarning:countWarningFor(reportedHistoryCount(entry,history),history.messages.length),paginationEvidence:history.terminalEvidence||'legacy-checkpoint',nativeCountAgreement:reportedHistoryCount(entry,history)===null?'unknown':reportedHistoryCount(entry,history)===history.messages.length?'matched':'discrepancy',sync:{checkedAt:history.lastCheckedAt,mode:history.sync?.mode||null,fullAudit:state.verifyAll===true},apiMetadata:history.header?.userPersona?{userPersona:history.header.userPersona}:null},
          memoryStatus:'not-requested',exportMode:'messages-only-speed'})];
        let chunkIndex=1;
        for(let offset=0;offset<history.messages.length||offset===0;offset+=150){
          ensureNotCancelled();const packed=await zippedMessages(entry.conversationId,history.messages.slice(offset,offset+150),chunkIndex,generationEvidence);
          files.push(...packed.entries);chunkIndex=packed.nextChunkIndex;
          await yieldLocal();
        }
        const bytes=files.reduce((sum,file)=>sum+archiveProjectedBytes(file),0);
        // The durable history is already staged. Keep only compressed entries
        // for one bounded part in RAM, never all uncompressed histories.
        // Preserve whole chats for compatibility with earlier Speed parts.
        if(archivePartReason(0,0,bytes,files.length))throw Error('One conversation exceeds the shared archive part limit. Use full Research Export for this conversation.');
        const reason=archivePartReason(size,entries.length,bytes,files.length);
        if(entries.length&&reason){await flush(reason);retained.stagedConversations=1;}
        entries.push(...files);size+=bytes;queued++;processedThrough=i+1;pendingIds.push(entry.conversationId);pendingMessages+=history.messages.length;
        pendingWarnings+=countWarningFor(reportedHistoryCount(entry,history),history.messages.length)?1:0;pendingLegacy+=history.terminalEvidence?0:1;retained.stagedConversations=queued;
        progressTick(i+1,catalog.length,`${i+1}/${catalog.length} histories ready · ${speedExported(state)} ZIP-verified · ${(state.skipped||0)+pendingSkipped} unchanged · ${queued} staged`);
        // Packing and verified downloads count toward the existing minimum
        // post-history request spacing, rather than adding a redundant wait.
        if(readLive){
          const postReadMs=performance.now()-historyReadyAt;
          addPhase('speedHistoryPostReadWork',postReadMs);
          if(i+1<catalog.length){const remaining=350-(performance.now()-historyReadyAt);if(remaining>0)await paceDelay(remaining,'speedHistoryGapPacing');}
        }
      }
      addPhase('speedRetrievalLoopWall',performance.now()-retrievalStartedAt);retrievalStartedAt=null;
      boundary('retrieval-loop-complete',{conversations:catalog.length});
      await flush('terminal-completion');outcome='completed';progressFinish();
      boundary('speed-complete',retained);
      update(`Speed export complete for discovered catalog: ${speedResult(state)}, ${state.messages} messages, ${state.parts} verified ZIP parts. ${state.delta?'Keep earlier backups and these new parts together.'+(state.parts?'':' No changes needed a ZIP.'):'Keep all parts from this snapshot.'} Native count discrepancies and legacy pagination evidence are recorded in ZIP metadata; ZIP verification is not proof of historical completeness. Full Research and GitHub backups are unchanged.`);
    }catch(error){
      outcome=speedFailureClass(error)==='cancelled'?'cancelled':'failed';terminalFailure=outcome==='cancelled'?'cancelled':error?.speedEvidence?.failureClass||speedFailureClass(error);progressStop(outcome==='cancelled'?'Cancelled':'Stopped');
      boundary(outcome==='cancelled'?'speed-cancelled':'speed-interruption',{...retained,...(error?.speedEvidence||{}),failureClass:terminalFailure});
      const failure=error?.speedEvidence;
      const detail=failure?` (${failure.failureClass}; history page ${failure.pageIndex}; ${failure.retryCount} retries; HTTP ${failure.responseStatus||'unavailable'}${failure.observedRows!=null?'; '+failure.observedRows+' rows':''}${failure.requestedPageLimit!=null?'; requested '+failure.requestedPageLimit:''})`:'';
      update(`Speed export ${outcome==='cancelled'?'cancelled': 'stopped: '+String(error?.message||error)+detail}. ${verifiedParts} parts verified this attempt; ${retained?.verifiedConversations||0} conversations already verified in ZIPs, ${retained?.unchangedSkipped||0} unchanged skipped, ${retained?.stagedConversations||0} staged this attempt. Use Speed / Resume or Start / Resume saved mode to keep verified parts and reuse completed local histories from the unfinished batch.`);
    }finally{
      if(retrievalStartedAt!==null)addPhase('speedRetrievalLoopWall',performance.now()-retrievalStartedAt);
      const before=speedResourceSnapshot(),temporaryEntries=entries.length,projectedTemporaryBytes=size;
      // Read back authoritative state rather than overwriting a commit whose
      // acknowledgement might have been lost. Persist the terminal outcome.
      if(exportDb&&retainedState?.sessionId)try{
        const saved=await withStore('get','__speed_run_v1__');
        if(saved?.sessionId===retainedState.sessionId){
          const merged={...saved,stagedThrough:Math.max(saved.next||0,saved.stagedThrough||0,retainedState.stagedThrough||0)};
          if(saved.complete){if(outcome!=='completed'){update('Speed snapshot completed: '+speedResult(saved)+' in '+saved.parts+' ZIP parts.');progressFinish();}outcome='completed';terminalFailure=null;retained={...speedCoverage(saved),stagedConversations:0};}
          merged.runReceipt=speedRunReceipt(merged,outcome,terminalFailure);await withStore('put',merged);retainedState=merged;
        }
      }catch{speedTrace('speed-terminal-receipt-unconfirmed',{outcome});}
      // Only temporary archive buffers are discarded. Histories and pending
      // download receipts remain durable; never clear checkpoints on cancellation.
      entries.length=0;pendingIds.length=0;
      document.removeEventListener('visibilitychange',exportVisibilityChanged);
      stopArchiveWorker();const db=exportDb;exportDb=null;try{db?.close();}catch{}activeDatabase=DATABASE;speedAccountId=null;endRestoredBaseline();
      if(progressTimer){clearTimeout(progressTimer);progressTimer=null;}if(pendingProgress){applyProgress(pendingProgress);pendingProgress='';}
      const cleanup={outcome,before,after:speedResourceSnapshot(),temporaryEntryReferencesDiscarded:temporaryEntries,projectedTemporaryBytesDiscarded:projectedTemporaryBytes,selectionReused,liveHistoriesCheckpointed:liveHistories,reusedHistoriesProcessed:reusedHistories,pendingDownloadReceipt:retainedState?!!retainedState.pendingPart:null,retainedHistoryCountScope:'processed-prefix-only',cancelToCleanupMs:speedCancelAt===null?null:Math.max(0,Date.now()-speedCancelAt),...retained};
      speedTrace('speed-resource-cleanup',cleanup);
      speedTrace('speed-terminal-completion',{outcome,partsVerifiedThisAttempt:verifiedParts,...retained,phases:researchPhaseMetrics()});boundary('terminal-completion',{outcome,verifiedParts,...retained});exportPhase=null;
      renderPhaseTimings();running=false;for(const b of [startButton,freshButton,scanButton,quickScanButton,verifyButton,githubButton,speedButton])b.disabled=false;
      cancelButton.disabled=true;setLimitDisabled(false);
    }
    return outcome;
  }
  function setLimitDisabled(busy) {
    limitInput.disabled = busy || allBotsInput.checked;
    allBotsInput.disabled = busy;
    if(characterRetryInput) characterRetryInput.disabled=busy;
    if(speedButton) speedButton.disabled=busy;
    if(speedDeltaInput)speedDeltaInput.disabled=busy;
    if(speedVerifyInput)speedVerifyInput.disabled=busy;
  }
  function chosenLimit() {
    if (allBotsInput.checked) return 'all';
    const n=Number(limitInput.value);
    if (!Number.isSafeInteger(n) || n < 1) throw Error('Choose a whole number of bots (1 or more), or select All bots.');
    return n;
  }
  let activeResearchConfirmation = null;
  function researchPageCurrent(panel, href) {
    return !!panel?.isConnected && href===workspaceHref && location.href === href && !window.__DSQ_TAB_GATE__?.paused &&
      DS.state?.settings?.enabled === true && DS.state?.settings?.showBulkChatResearchExport === true;
  }
  function confirmResearch(message, stage) {
    if(activeResearchConfirmation) return Promise.resolve(false);
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    if(!researchPageCurrent(panel,href))return Promise.resolve(false);
    const dialog=document.createElement('dialog');
    if(typeof dialog.showModal!=='function'){update('Confirmation UI unavailable in this browser. Nothing changed.');return Promise.resolve(false);}
    dialog.dataset.dsOwned='1';dialog.id='ds-research-confirmation';
    dialog.setAttribute('aria-labelledby','ds-research-confirmation-title');
    dialog.setAttribute('aria-describedby','ds-research-confirmation-description');
    dialog.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,calc(100vw - 32px));max-height:85vh;box-sizing:border-box;overflow:auto;padding:18px;background:#181a22;color:#f5f5f5;border:1px solid #778;border-radius:12px;box-shadow:0 10px 60px #000b;font:14px/1.5 sans-serif;';
    const title=document.createElement('h3');title.id='ds-research-confirmation-title';title.textContent='Confirm Research Export';title.style.cssText='font-size:17px;margin:0 0 10px';
    const body=document.createElement('p');body.id='ds-research-confirmation-description';body.textContent=message;body.style.cssText='white-space:pre-wrap;margin:0 0 18px;overflow-wrap:anywhere';
    const row=document.createElement('div');row.style.cssText='display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap';
    const no=document.createElement('button'),yes=document.createElement('button');
    for(const button of [no,yes]){button.type='button';button.style.cssText='padding:8px 14px;border:1px solid #697590;border-radius:7px;background:#343e5e;color:white;font:14px sans-serif;cursor:pointer';}
    no.textContent='Cancel';no.autofocus=true;yes.textContent='Continue';row.append(no,yes);dialog.append(title,body,row);
    const started=performance.now(),previous=document.activeElement;
    return new Promise(resolve=>{
      let done=false;
      const finish=accepted=>{
        if(done)return;done=true;
        const confirmed=accepted===true&&researchPageCurrent(panel,href)&&!cancelled;
        activeResearchConfirmation=null;
        syncQueueControls();
        window.removeEventListener('pagehide',cancel);window.removeEventListener('popstate',cancel);
        try{if(dialog.open)dialog.close();}catch{}dialog.remove();
        try{if(previous?.isConnected&&!document.hidden)previous.focus({preventScroll:true});}catch{}
        try{DS.traceEvent?.('research-export','confirmation-closed',{stage,confirmationMode:'async-ui',confirmationWallMs:Math.round(performance.now()-started),confirmed});}catch{}
        resolve(confirmed);
      };
      const cancel=()=>finish(false);activeResearchConfirmation=cancel;syncQueueControls();
      no.addEventListener('click',cancel);yes.addEventListener('click',()=>finish(true));
      dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});dialog.addEventListener('close',cancel);
      window.addEventListener('pagehide',cancel,{once:true});window.addEventListener('popstate',cancel,{once:true});
      try{DS.traceEvent?.('research-export','confirmation-opened',{stage,confirmationMode:'async-ui'});}catch{}
      try{document.body.append(dialog);dialog.showModal();no.focus({preventScroll:true});}catch{finish(false);update('Confirmation could not be opened. Nothing changed.');}
    });
  }
  async function confirmSameCachedAccount(expected) {
    // Local bridge identity only: never issue a fresh native account request
    // solely because the user spent time in an asynchronous dialog.
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    const id=await DS.readPersonaHistoryAccount?.({cachedOnly:true});
    if(id!==expected||!researchPageCurrent(panel,href)||cancelled)throw Error('The verified native session changed or expired while waiting. Resume again; checkpoints are unchanged.');
  }
  async function launchLegacy(action, fresh = false) {
    if (running || launching) return;
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    if(!researchPageCurrent(panel,href)||startButton?.disabled)return;
    const handlerAt=performance.now();
    const launchTrace=(event,meta={})=>{try{DS.traceEvent?.('research-export',event,{action,fresh,...meta});}catch{}};
    launchTrace('launch-handler-entered');
    let limit;
    if (action !== 'speed' && action !== 'github') {
      try { limit=chosenLimit(); } catch (error) { update(error.message); return; }
    }
    // Claim ownership before the first await, including the confirmation.
    // Keep all controls frozen until cancellation or the export finishes.
    launching=true;cancelled=false;
    const controls=[startButton,freshButton,scanButton,quickScanButton,verifyButton,githubButton,speedButton,limitInput,allBotsInput,characterRetryInput].filter(Boolean);
    const previous=controls.map(button=>[button,button.disabled]);
    for(const button of controls)button.disabled=true;
    syncQueueControls();
    try {
      const confirmLaunch=message=>confirmResearch(message,'launch');
      if(action==='speed'&&!await confirmLaunch('Export all chats in messages-only Speed mode? This resumes any unfinished Speed snapshot. It skips Memories, character definitions and GitHub publication. Keep earlier verified Speed ZIP parts.'))return;
      if(limit==='all'&&action==='scan-full'&&!await confirmLaunch('Full scan will recheck ALL bots and conversations, potentially taking hours. Continue?'))return;
      if(limit==='all'&&(action==='export'||action==='fresh')&&!await confirmLaunch('Export all saved conversations? This may take a long time and create many ZIP parts. Continue?'))return;
      if(action==='verify-all'&&!await confirmLaunch('Verify all saved chat histories, including older messages? This may take hours. Previous checkpoints and ZIP files are preserved. Continue?'))return;
      if(fresh&&!await confirmLaunch('Download all selected conversations, native Memories and character metadata again? This resets working research checkpoints but keeps account-matched verified character snapshots as historical fallbacks. Previously downloaded ZIP files are not removed.'))return;
      if(!researchPageCurrent(panel,href)||cancelled)return;
      const requestAt=performance.now();
      launchTrace('launch-confirmed',{confirmationMode:'async-ui',confirmationWallMs:Math.round(requestAt-handlerAt)});
      const job=async(exclusive=false)=>{
        if(!researchPageCurrent(panel,href)||cancelled)return;
        launchTrace('launch-run-granted',{waitMs:Math.round(performance.now()-requestAt),exclusive});
        if(action==='export'&&!fresh&&exclusive){
          const checkAt=performance.now();
          const pending=await pendingSpeedResume();
          launchTrace('launch-resume-checked',{durationMs:Math.round(performance.now()-checkAt),hasPendingSpeed:!!pending});
          if(pending){
            if(!await confirmResearch('An unfinished messages-only Speed export was found for this account. Resume Speed with its saved configuration? Cancel leaves all checkpoints unchanged.','resume-speed'))return;
            if(!researchPageCurrent(panel,href)||cancelled)return;
            return runSpeed(exclusive,pending.accountId,false,pending.delta,pending.verifyAll);
          }
        }
        if(!researchPageCurrent(panel,href)||cancelled)return;
        return action==='speed'?runSpeed(exclusive):action==='github'?sendSavedResearchGithub():action==='scan'?scanOnly(limit,true):action==='scan-full'?scanOnly(limit,false):run(limit,fresh,performance.now()-requestAt,action==='verify-all',exclusive);
      };
      // Preserve existing single-flight protection, never hold the lock during
      // the initial confirmation. The resume decision is under the lock.
      if(navigator.locks?.request){
        const lockName='dsq-research-export-v1';
        const queryAt=performance.now();
        const info=await navigator.locks.query?.();
        launchTrace('launch-lock-inspected',{durationMs:Math.round(performance.now()-queryAt)});
        const exclusiveHeld=info&&[...info.held,...info.pending].some(l=>l.name===lockName&&l.mode==='exclusive');
        if(exclusiveHeld){update('A Research Export is already running in another SpicyChat tab. Finish or cancel it there first.');return;}
        const sharedHeld=info?.held.some(l=>l.name===lockName&&l.mode==='shared');
        if(sharedHeld){
          update('Waiting for the current Your Stats read to finish before starting Research Export…');
          const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),35000);
          try{await navigator.locks.request(lockName,{mode:'exclusive',signal:ctl.signal},async()=>{clearTimeout(timer);await job(true);});}finally{clearTimeout(timer);}
        }else await navigator.locks.request(lockName,{mode:'exclusive',ifAvailable:true},async lock=>{
          if(!lock){update('Another Research Export or Your Stats read is active. Wait for that read to finish and try again.');return;}
          await job(true);
        });
      }else await job();
    }catch(error){update(`Research Export could not start: ${error?.message||error}`);}
    finally{launching=false;for(const [button,disabled] of previous)if(button.isConnected)button.disabled=disabled;syncQueueControls();if(!queuePaused&&!cancelled)void drainResearchQueue();}
  }
  const RESEARCH_QUEUE_MODES=Object.freeze({speed:'Speed / Resume',fresh:'Fresh',export:'Start / Resume', 'verify-all':'Verify all','scan-full':'Full scan',scan:'Scan bots'});
  const RESEARCH_QUEUE_LIMIT=12;
  let queueReady=false,queueAdding=false,queuePaused=false,queueEpoch=0,queueSerial=0,queueDiscarded=false;
  let queueActive=null,queueWait=null,queueStage='',queueNotice='',queueModeInput,queueAddButton,queueResumeButton,queueClearButton,queueRows,queueStatus;
  const researchQueue=[];
  // Only tab-local job instructions, never tokens, chat content, or native IDs.
  // Restored instructions are untrusted until explicitly approved again and
  // matched to the live native account under the existing export lock.
  const QUEUE_JOURNAL_KEY='dsq-research-export-queue-v1';
  let queueJournalReady=false,queueJournalWarning='',queueNeedsApproval=false;
  const recoveryModes=new Set(['normal','speed','scan','scan-full']);
  function queueRecord(job){return {mode:job.mode,limit:job.limit,characterMode:job.characterMode,speedDelta:job.speedDelta!==false,speedVerify:job.speedVerify===true,scope:job.scope,recovery:job.startedMode||job.recovery||null,freshResetDone:job.mode==='fresh'&&job.freshResetDone===true};}
  function persistResearchQueue(){
    if(!queueJournalReady)return;
    try{
      const jobs=[...(queueActive?[queueActive]:[]),...researchQueue].map(queueRecord);
      if(jobs.length)sessionStorage.setItem(QUEUE_JOURNAL_KEY,JSON.stringify({version:1,jobs}));
      else sessionStorage.removeItem(QUEUE_JOURNAL_KEY);
      queueJournalWarning='';
    }catch{queueJournalWarning='Queue could not be saved in this tab. Export checkpoints are separate; keep this tab open.';}
  }
  function restoreResearchQueue(){
    try{
      const raw=sessionStorage.getItem(QUEUE_JOURNAL_KEY);
      if(!raw)return;
      if(raw.length>24000)throw Error('queue too large');
      const saved=JSON.parse(raw);
      if(saved?.version!==1||!Array.isArray(saved.jobs)||saved.jobs.length>RESEARCH_QUEUE_LIMIT+1)throw Error('invalid queue');
      const jobs=saved.jobs.map(j=>{
        if(!j||!Object.hasOwn(RESEARCH_QUEUE_MODES,j.mode)||!(j.limit==='all'||Number.isSafeInteger(j.limit)&&j.limit>0)||!['reuse','retry-failed','refresh'].includes(j.characterMode)||!/^[a-f0-9]{64}$/.test(j.scope)||!(j.recovery==null||recoveryModes.has(j.recovery)))throw Error('invalid job');
        // Recovery can only refer to the corresponding actual execution mode.
        if(j.recovery&&!(j.mode==='export'&&['normal','speed'].includes(j.recovery)||['fresh','verify-all'].includes(j.mode)&&j.recovery==='normal'||j.mode===j.recovery))throw Error('invalid recovery');
        return {serial:++queueSerial,mode:j.mode,limit:j.limit,characterMode:j.characterMode,speedDelta:j.speedDelta!==false,speedVerify:j.speedVerify===true,scope:j.scope,recovery:j.recovery||null,freshResetDone:j.mode==='fresh'&&j.freshResetDone===true,requestAt:performance.now()};
      });
      if(jobs.some(j=>j.scope!==jobs[0].scope))throw Error('mixed accounts');
      researchQueue.push(...jobs);queuePaused=jobs.length>0;queueNeedsApproval=queuePaused;
      if(queuePaused)queueNotice='Restored saved queue. Resume queue to continue; no export starts automatically after reload.';
    }catch{try{sessionStorage.removeItem(QUEUE_JOURNAL_KEY);}catch{}queueNotice='Saved queue could not be restored. Existing export checkpoints are unchanged.';}
    finally{queueJournalReady=true;}
  }
  function protectResearchNavigation(){return !!document.getElementById('ds-bulk-research-panel')&&!cancelled&&(running||launching||queueAdding||researchQueue.length>0&&!queuePaused);}
  function blockedResearchNavigation(){queueNotice='Research Export is active. Cancel first, or wait for completion and close the exporter. You can use another tab.';syncQueueControls();}
  function guardResearchClick(e){
    if(!protectResearchNavigation()||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const a=e.target?.closest?.('a[href]');
    if(!a||a.closest('#ds-bulk-research-panel,#ds-research-confirmation')||a.hasAttribute('download')||a.target&&a.target.toLowerCase()!=='_self')return;
    if(a.href===workspaceHref)return;
    e.preventDefault();e.stopImmediatePropagation();blockedResearchNavigation();
  }
  function guardResearchNavigate(e){
    if(!protectResearchNavigation()||!e.cancelable||!e.destination?.sameDocument||e.destination.url===workspaceHref)return;
    e.preventDefault();blockedResearchNavigation();
  }
  function guardResearchUnload(e){if(protectResearchNavigation()){e.preventDefault();e.returnValue='';}}
  function leaveResearchWorkspace(){
    persistResearchQueue();
    if(running||launching||queueAdding||researchQueue.length){stopResearchQueue();stopArchiveWorker('cancelled');}
  }
  function checkResearchRoute(){if(location.href!==workspaceHref&&!cancelled)leaveResearchWorkspace();}
  function installResearchNavigationGuard(){
    document.addEventListener('click',guardResearchClick,true);
    window.navigation?.addEventListener('navigate',guardResearchNavigate);
    window.navigation?.addEventListener('currententrychange',checkResearchRoute);
    window.addEventListener('popstate',checkResearchRoute);
    window.addEventListener('pagehide',leaveResearchWorkspace);
  }
  function removeResearchNavigationGuard(){
    document.removeEventListener('click',guardResearchClick,true);
    window.navigation?.removeEventListener('navigate',guardResearchNavigate);
    window.navigation?.removeEventListener('currententrychange',checkResearchRoute);
    window.removeEventListener('popstate',checkResearchRoute);
    window.removeEventListener('pagehide',leaveResearchWorkspace);
    window.removeEventListener('beforeunload',guardResearchUnload);
  }
  async function resumeResearchQueue(){
    if(!queueReady||running||launching||queueAdding||!researchQueue.length)return;
    const panel=document.getElementById('ds-bulk-research-panel');if(!researchPageCurrent(panel,workspaceHref))return;
    cancelled=false;queueAdding=true;const epoch=queueEpoch;syncQueueControls();
    try{
      if(!await confirmResearch('Continue the saved queue in this order?\n\n'+researchQueue.map(queueLabel).join('\n')+'\n\nInterrupted jobs resume saved progress, without another Fresh reset. Pending Fresh jobs still perform their originally requested reset.','queue-resume'))return;
      if(epoch!==queueEpoch||cancelled||!researchPageCurrent(panel,workspaceHref))return;
      queueNeedsApproval=false;queuePaused=false;queueNotice='';
    }finally{queueAdding=false;syncQueueControls();if(!queuePaused&&!queueNeedsApproval&&!cancelled)void drainResearchQueue();}
  }
  function queueMode(action,fresh){return fresh?'fresh':action;}
  function queueLabel(job){return `${job.recovery?'Resume interrupted '+RESEARCH_QUEUE_MODES[job.mode]:RESEARCH_QUEUE_MODES[job.mode]} · ${job.limit==='all'?'All bots':job.limit+' bots'}${job.mode==='speed'?(job.speedVerify?' · Verify all histories':' · Catch up')+(job.speedDelta===false?' · Full snapshot':' · Changed only if cache restored'):' · '+({'reuse':'Reuse cached metadata','retry-failed':'Retry incomplete metadata','refresh':'Refresh metadata'}[job.characterMode]||'Reuse cached metadata')}`;}
  function queueTrace(event,meta={}){try{DS.traceEvent?.('research-export',event,{pending:researchQueue.length,...meta});}catch{}}
  function syncQueueControls(){
    if(!queueStatus)return;
    persistResearchQueue();
    window.removeEventListener('beforeunload',guardResearchUnload);
    if(protectResearchNavigation())window.addEventListener('beforeunload',guardResearchUnload);
    const busy=running||launching||queueAdding;
    const available=queueReady&&!!navigator.locks?.request;
    const legacyBusy=(running||launching)&&!queueActive;
    if(queueAddButton)queueAddButton.disabled=!available||legacyBusy||queueAdding||researchQueue.length>=RESEARCH_QUEUE_LIMIT||!!activeResearchConfirmation||cancelled&&busy;
    if(queueModeInput)queueModeInput.disabled=!available||queueAdding;
    if(queueResumeButton)queueResumeButton.disabled=!available||busy||!queuePaused||!researchQueue.length;
    if(queueClearButton)queueClearButton.disabled=!researchQueue.length||queueAdding;
    if(queueReady){
      for(const b of [startButton,scanButton,quickScanButton,verifyButton,freshButton,speedButton])b.disabled=busy;
      githubButton.disabled=busy||researchQueue.length>0;
      setLimitDisabled(busy);
      cancelButton.disabled=!(running||launching||queueAdding);
    }
    queueStatus.textContent=[queueActive?`${queueStage==='waiting'?'Waiting for exclusive access':'Running'}: ${queueLabel(queueActive)}`:'',queuePaused&&researchQueue.length?'Queue paused. Review the previous result before resuming.':'',queueNotice,queueJournalWarning].filter(Boolean).join('\n')||(!available?'Queue requires browser Web Locks.':'Jobs run one at a time. Reloading this tab restores the queue paused. Cancel or close before leaving.');
    queueRows.replaceChildren();
    researchQueue.forEach((job,i)=>{
      const row=document.createElement('div');row.style.cssText='display:flex;gap:6px;align-items:center;margin:4px 0;min-width:0';
      const label=document.createElement('span');label.style.cssText='flex:1;overflow-wrap:anywhere';label.textContent=`${i+1}. ${queueLabel(job)}`;
      const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.style.cssText='padding:4px 7px;border-radius:5px;background:#343e5e;color:white;cursor:pointer';
      remove.addEventListener('click',()=>{const at=researchQueue.indexOf(job);if(at>=0){researchQueue.splice(at,1);queueTrace('queue-removed',{mode:job.mode});if(!researchQueue.length&&!queueAdding){queuePaused=false;queueNeedsApproval=false;}syncQueueControls();}});
      row.append(label,remove);queueRows.append(row);
    });
  }
  function stopResearchQueue({discard=false}={}){
    queueEpoch++;queueDiscarded=discard;cancelled=true;queuePaused=!discard&&researchQueue.length>0;
    if(discard)researchQueue.length=0;
    queueWait?.abort();activeResearchConfirmation?.();
    queueNotice=discard?'Queue cleared.':'Stopping current work; queued jobs are paused.';
    syncQueueControls();
  }
  async function executeQueuedResearch(job,panel,href){
    if(!researchPageCurrent(panel,href)||cancelled)throw Error('The export page or session is no longer available.');
    // A fresh native check, under the existing exclusive lock, before any
    // checkpoint resets or downloads. Account IDs never enter queue diagnostics.
    const id=(await speedNativeRequest('account')).id;
    if((job.accountId&&id!==job.accountId)||await resumeScopeForId(id)!==job.scope)throw Error('Native account changed. Nothing in this queued job was started.');
    ensureNotCancelled();
    if(!researchPageCurrent(panel,href))throw Error('Research Export page changed.');
    const startMode=mode=>{ensureNotCancelled();job.startedMode=mode;persistResearchQueue();};
    if(job.recovery==='speed'){
      const pending=await pendingSpeedResume(true);
      if(!pending||pending.accountId!==id)throw Error('No unfinished Speed snapshot found. Check saved downloads; remove this recovery job and start a new Speed export only if needed.');
      startMode('speed');return runSpeed(true,id,true);
    }
    if(job.recovery==='normal'){
      if(job.mode==='fresh'&&!job.freshResetDone)throw Error('Fresh reset was not confirmed before the interruption. Existing checkpoints are unchanged by recovery. Remove this recovery job and explicitly choose Start / Resume or Fresh.');
      startMode('normal');return run(job.limit,false,performance.now()-job.requestAt,job.mode==='verify-all',true,id,job.characterMode);
    }
    if(job.mode==='speed'){startMode('speed');return runSpeed(true,id,false,job.speedDelta!==false,job.speedVerify===true);}
    if(job.mode==='export'){
      const pending=await pendingSpeedResume();
      if(pending){
        if(pending.accountId!==id)throw Error('Saved Speed export belongs to another account.');
        if(!await confirmResearch('An unfinished Speed export was found. Resume that messages-only export instead of normal Research Export? Cancel pauses the queue without changing checkpoints.','resume-speed'))return 'cancelled';
        await confirmSameCachedAccount(id);
        startMode('speed');return runSpeed(true,id,false,pending.delta,pending.verifyAll);
      }
    }
    ensureNotCancelled();
    if(!researchPageCurrent(panel,href))throw Error('Research Export page changed.');
    if(job.mode==='scan'||job.mode==='scan-full'){startMode(job.mode);return scanOnly(job.limit,job.mode==='scan');}
    startMode('normal');return run(job.limit,job.mode==='fresh',performance.now()-job.requestAt,job.mode==='verify-all',true,id,job.characterMode);
  }
  async function drainResearchQueue(){
    if(launching||running||queueAdding||queuePaused||queueNeedsApproval||!researchQueue.length||!navigator.locks?.request)return;
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    if(!researchPageCurrent(panel,href)){queuePaused=true;queueNotice='Return to Research Export to review pending jobs.';syncQueueControls();return;}
    launching=true;cancelled=false;queueDiscarded=false;
    try{
      while(researchQueue.length&&!queuePaused&&!cancelled&&!queueAdding){
        const job=researchQueue.shift();queueActive=job;queueStage='waiting';queueNotice='';
        const ctl=new AbortController();queueWait=ctl;syncQueueControls();
        queueTrace('queue-waiting',{mode:job.mode});
        let outcome='failed',started=false;
        try{
          // No ifAvailable, no steal: wait behind other Research Export / Stats
          // owners, without a polling loop or arbitrary 35-second export timeout.
          await navigator.locks.request('dsq-research-export-v1',{mode:'exclusive',signal:ctl.signal},async lock=>{
            if(!lock||ctl.signal.aborted||cancelled||!researchPageCurrent(panel,href))return;
            queueWait=null;queueStage='running';started=true;syncQueueControls();
            queueTrace('queue-started',{mode:job.mode,waitMs:Math.round(performance.now()-job.requestAt)});
            outcome=await executeQueuedResearch(job,panel,href);
          });
        }catch(error){
          outcome=cancelled||ctl.signal.aborted?'cancelled':'failed';
          if(outcome==='failed')queueNotice=`${RESEARCH_QUEUE_MODES[job.mode]} could not start or finish: ${String(error?.message||error).slice(0,240)}`;
        }finally{queueWait=null;queueActive=null;queueStage='';}
        // Retain an interrupted job ahead of all subsequent jobs. Recovery
        // of a started Fresh is always normal resume, never another reset.
        if(outcome!=='completed'&&!queueDiscarded){
          job.recovery=job.startedMode||job.recovery||null;delete job.startedMode;
          researchQueue.unshift(job);queueNeedsApproval=true;
        }
        if(cancelled||outcome!=='completed'||!researchPageCurrent(panel,href)){
          queuePaused=researchQueue.length>0||queueAdding;
          if(!queueNotice||cancelled)queueNotice=cancelled?'Stopped. Saved export progress is retained.':`${RESEARCH_QUEUE_MODES[job.mode]} did not fully complete. Check the result before resuming.`;
          queueTrace('queue-paused',{mode:job.mode,outcome:cancelled?'cancelled':outcome||'failed'});syncQueueControls();break;
        }
        queueTrace('queue-completed',{mode:job.mode});queueNotice=`${RESEARCH_QUEUE_MODES[job.mode]} finished.`;
        syncQueueControls();
      }
    }finally{
      launching=false;queueActive=null;queueWait=null;queueStage='';
      if(cancelled&&researchQueue.length)queuePaused=true;
      syncQueueControls();
      // A job may have been approved while the previous job was finishing.
      if(!queueAdding&&!queuePaused&&!cancelled&&researchQueue.length)void drainResearchQueue();
    }
  }
  async function enqueueResearch(mode){
    if(!queueReady||!navigator.locks?.request||((running||launching)&&!queueActive)||queueAdding||activeResearchConfirmation||!RESEARCH_QUEUE_MODES[mode]||researchQueue.length>=RESEARCH_QUEUE_LIMIT||cancelled&&(running||launching))return;
    const panel=document.getElementById('ds-bulk-research-panel'),href=location.href;
    if(!researchPageCurrent(panel,href))return;
    let limit,characterMode=characterRetryInput?.value||'reuse';const speedDelta=speedDeltaInput?.checked!==false,speedVerify=speedVerifyInput?.checked===true;
    try{limit=mode==='speed'?'all':chosenLimit();}catch(error){queueNotice=error.message;syncQueueControls();return;}
    if(!running&&!launching)cancelled=false;
    const epoch=queueEpoch;queueAdding=true;queueNotice='';syncQueueControls();
    try{
      // When adding behind an active job, bind to that job's already verified
      // account. Do not compete with the active Speed history reader.
      const accountId=queueActive?.accountId||researchQueue[0]?.accountId||(await speedNativeRequest('account')).id;
      const scope=await resumeScopeForId(accountId);
      if([queueActive,...researchQueue].some(j=>j&&j.scope!==scope))throw Error('Queued jobs belong to a different account. Resume using that account or clear the queue.');
      if(queueEpoch!==epoch||!researchPageCurrent(panel,href)||cancelled)return;
      const job={serial:++queueSerial,mode,limit,characterMode,speedDelta,speedVerify,accountId,scope,requestAt:performance.now()};
      const descriptions={speed:'Check all conversations, messages only. With a restored cache, changed-only mode skips backed-up unchanged histories. Without one, a full snapshot is produced. Verify all reads every history from the native API, including older edits; it can take substantially longer. Resume retains its original mode.',fresh:'Download the selected chats, Memories and character metadata again. Fresh resets working normal Research checkpoints; it does not remove previously downloaded ZIPs or Speed checkpoints.',export:'Continue an interrupted normal export or check recent changes. If an unfinished Speed snapshot exists, the existing resume confirmation will still apply.', 'verify-all':'Check all selected saved chat histories, including older messages. Existing verified ZIP parts are preserved.', 'scan-full':'Recheck all bots and conversations within the selected scope. No ZIP export.',scan:'Update recent bot and conversation discovery. No ZIP export.'};
      if(!await confirmResearch(`${queueLabel(job)}\n\n${descriptions[mode]}\n\nThis job will start automatically when its turn and the export lock are available. Keep this Research Export tab open. Jobs can take hours.`, 'queue-approve'))return;
      if(queueEpoch!==epoch||!researchPageCurrent(panel,href)||cancelled)return;
      researchQueue.push(job);queueTrace('queue-added',{mode});if(!queuePaused)queueNotice=`Added ${RESEARCH_QUEUE_MODES[mode]} to the queue.`;
    }catch(error){queueNotice=`Could not queue export: ${String(error?.message||error).slice(0,240)}`;}
    finally{queueAdding=false;if(!researchQueue.length&&!launching)queuePaused=false;syncQueueControls();if(!queuePaused&&!cancelled)void drainResearchQueue();}
  }
  async function launch(action,fresh=false){
    if(action==='github'||!navigator.locks?.request){
      if(!queueReady||queueAdding||researchQueue.length||launching||running)return;
      return launchLegacy(action,fresh);
    }
    return enqueueResearch(queueMode(action,fresh));
  }
  function render() {
    if(document.getElementById('ds-bulk-research-panel')) return;
    const panel=document.createElement('section');panel.id='ds-bulk-research-panel';
    panel.style.cssText='position:fixed;z-index:2147483000;right:10px;top:70px;width:min(540px,calc(100vw - 20px));box-sizing:border-box;max-height:80vh;overflow-y:auto;overflow-x:hidden;padding:12px 14px;background:#181a22;color:#f5f5f5;border:1px solid #777;border-radius:12px;box-shadow:0 5px 35px #000a;font:13px/1.4 sans-serif';
    const title=document.createElement('h3');title.textContent='Bulk Chat, Memory & Character Research Export';title.style.cssText='margin:0 0 6px;font-size:17px;line-height:1.3';panel.append(title);
    const hint=document.createElement('p');hint.textContent='Start / Resume continues an interrupted full export or checks recent changes and a small rotation of older chats. The full catalog and older verified ZIP/GitHub backups remain necessary. Scan bots updates recent discovery; Full scan discovers every bot; Verify all checks every saved history; Fresh rebuilds a complete standalone archive. Older edits or native Memory changes may require Verify all / Fresh. Speed / Resume checks all chats, messages only; restored caches can skip unchanged backups. Start / Resume checks for an unfinished Speed snapshot first and asks before continuing it; Speed / Resume explicitly uses its separate messages-only checkpoints.';hint.style.cssText='margin:0 0 8px';panel.append(hint);
    const selectors=document.createElement('div');selectors.style.cssText='display:flex;align-items:center;gap:12px;flex-wrap:wrap';
    const label=document.createElement('label');label.textContent='Up to this many recent bots ';label.style.whiteSpace='nowrap';
    limitInput=document.createElement('input');limitInput.type='number';limitInput.min='1';limitInput.step='1';limitInput.value=String(DEFAULT_BOTS);limitInput.title='Maximum number of distinct bots to select. If fewer are available, all available bots within the selection are used.';limitInput.style.cssText='width:65px;color:black';label.append(limitInput);selectors.append(label);
    const allLabel=document.createElement('label');allLabel.style.cssText='display:flex;align-items:center;gap:6px;white-space:nowrap';
    allBotsInput=document.createElement('input');allBotsInput.type='checkbox';allLabel.append(allBotsInput,document.createTextNode('All bots'));selectors.append(allLabel);panel.append(selectors);
    allBotsInput.addEventListener('change',()=>setLimitDisabled(false));
    const charRow=document.createElement('label');charRow.style.cssText='display:flex;align-items:center;gap:6px;margin:6px 0;flex-wrap:wrap';
    charRow.append(document.createTextNode('Character metadata: '));
    characterRetryInput=document.createElement('select');characterRetryInput.title='Reuse character checkpoints, retry failed or incomplete linked Lorebooks, or refresh all bots. Cached snapshots refresh when their conversations are checked; select Refresh all to update every bot.';
    for (const [value,name] of [['reuse','Reuse cached / update stale'],['retry-failed','Retry failed / incomplete'],['refresh','Refresh all character metadata']]) {
      const option=document.createElement('option');option.value=value;option.textContent=name;characterRetryInput.append(option);
    }
    characterRetryInput.style.cssText='max-width:100%;background:#343e5e;color:white;padding:4px;border-radius:5px';
    charRow.append(characterRetryInput);panel.append(charRow);

    const speedDeltaRow=document.createElement('label');speedDeltaRow.style.cssText='display:flex;align-items:center;gap:6px;margin:6px 0';
    speedDeltaInput=document.createElement('input');speedDeltaInput.type='checkbox';speedDeltaInput.checked=true;speedDeltaRow.append(speedDeltaInput,document.createTextNode('Speed: export only new or changed chats when a ZIP cache is restored'));speedDeltaRow.title='Uncheck to include all conversations. An interrupted run retains its original mode. Keep prior ZIPs when exporting changes only.';panel.append(speedDeltaRow);
    const speedVerifyRow=document.createElement('label');speedVerifyRow.style.cssText='display:flex;align-items:center;gap:6px;margin:6px 0';
    speedVerifyInput=document.createElement('input');speedVerifyInput.type='checkbox';speedVerifyInput.checked=false;speedVerifyRow.append(speedVerifyInput,document.createTextNode('Speed: Verify all (check older messages too)'));speedVerifyRow.title='Read all native history pages, not just recent changes. With changed-only enabled, unchanged backed-up chats are skipped. This is slower; resume preserves verified progress.';panel.append(speedVerifyRow);
    const buttons=document.createElement('div');buttons.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:9px 0;max-width:100%;min-width:0';
    startButton=document.createElement('button');startButton.textContent='Start / Resume saved mode';
    scanButton=document.createElement('button');scanButton.textContent='Scan bots';scanButton.title='Incremental: scan recent bot/chat changes and reuse older verified scans';
    quickScanButton=document.createElement('button');quickScanButton.textContent='Full scan';quickScanButton.title='Exhaustive bot and conversation discovery only (may take hours)';
    verifyButton=document.createElement('button');verifyButton.textContent='Verify all';verifyButton.title='Check every saved chat history and refresh native Memories, including old edits, without clearing previous archive parts';
    freshButton=document.createElement('button');freshButton.textContent='Fresh';freshButton.title='Download all chats, Memories and character metadata again, clearing only research checkpoints';freshButton.setAttribute('aria-label','Download fresh');
    speedButton=document.createElement('button');speedButton.id='ds-research-speed-all';speedButton.textContent='Speed / Resume';speedButton.title='Check every conversation, messages only. Separate resumable snapshot; no Memories, character definitions, linked books or GitHub staging.';speedButton.disabled=true;
    const mergeSpeedButton=document.createElement('button');mergeSpeedButton.type='button';mergeSpeedButton.textContent='Merge Research ZIPs';mergeSpeedButton.title='Combine already exported Speed and normal Research ZIP parts locally, without fetching chats.';mergeSpeedButton.addEventListener('click',()=>window.open(chrome.runtime.getURL('shared/speed-zip-merge.html'),'_blank','noopener'));
    const restoreButton=document.createElement('button');restoreButton.type='button';restoreButton.textContent='Restore Research ZIP cache';restoreButton.title='Use existing Research ZIPs as a local catch-up baseline; does not overwrite active export checkpoints.';
    const clearRestoreButton=document.createElement('button');clearRestoreButton.type='button';clearRestoreButton.textContent='Clear restored cache';clearRestoreButton.title='Remove the restored ZIP baseline for this account, without deleting working checkpoints or ZIP files.';clearRestoreButton.addEventListener('click',()=>void restoreResearchFiles([],true));
    const restoreInput=document.createElement('input');restoreInput.type='file';restoreInput.accept='.zip,application/zip';restoreInput.multiple=true;restoreInput.hidden=true;
    restoreButton.addEventListener('click',()=>{if(running||launching||queueAdding){update('Finish or cancel the current operation before restoring a cache.');return;}restoreInput.click();});
    restoreInput.addEventListener('change',()=>{const files=[...restoreInput.files];restoreInput.value='';void restoreResearchFiles(files);});panel.append(restoreInput);
    githubButton=document.createElement('button');githubButton.textContent='Send saved research to GitHub';githubButton.title='Stage previously verified Research Export checkpoints for your configured private GitHub backup. Does not download chats or create new ZIPs.';
    cancelButton=document.createElement('button');cancelButton.textContent='Cancel';cancelButton.disabled=true;
    const close=document.createElement('button');close.textContent='Close';
    // Restore the previous scan scope before accepting Start / Resume.
    // Without this guard the UI defaults to 50 after a reload, even if the
    // saved checkpoint covered thousands of bots or All bots.
    startButton.disabled=true;scanButton.disabled=true;quickScanButton.disabled=true;verifyButton.disabled=true;freshButton.disabled=true;
    for(const b of [startButton,quickScanButton,scanButton,verifyButton,freshButton,speedButton,mergeSpeedButton,restoreButton,clearRestoreButton,githubButton,cancelButton,close]) b.style.cssText='flex:0 1 auto;max-width:100%;padding:6px 8px;border-radius:6px;background:#343e5e;color:white;cursor:pointer;white-space:normal;overflow-wrap:anywhere;font:12px sans-serif';
    buttons.append(startButton,quickScanButton,scanButton,verifyButton,freshButton,speedButton,mergeSpeedButton,restoreButton,clearRestoreButton,githubButton,cancelButton,close);panel.append(buttons);
    const queueBox=document.createElement('section');queueBox.style.cssText='border-top:1px solid #3b4259;padding:8px 0;min-width:0';
    const queueHeading=document.createElement('div');queueHeading.textContent='Export queue';queueHeading.style.fontWeight='600';queueBox.append(queueHeading);
    const queueControls=document.createElement('div');queueControls.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:5px 0;align-items:center';
    queueModeInput=document.createElement('select');queueModeInput.setAttribute('aria-label','Next export mode');queueModeInput.style.cssText='max-width:100%;background:#343e5e;color:white;padding:5px;border-radius:5px';
    for(const [mode,name] of Object.entries(RESEARCH_QUEUE_MODES)){const opt=document.createElement('option');opt.value=mode;opt.textContent=name;queueModeInput.append(opt);}
    const queueButton=(label,handler)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='padding:6px 8px;border-radius:6px;background:#343e5e;color:white;cursor:pointer;font:12px sans-serif';b.addEventListener('click',handler);return b;};
    queueAddButton=queueButton('Queue next',()=>enqueueResearch(queueModeInput.value));
    queueResumeButton=queueButton('Resume queue',()=>resumeResearchQueue());
    queueClearButton=queueButton('Clear pending',()=>{researchQueue.length=0;queuePaused=false;queueNeedsApproval=false;queueNotice='Pending jobs cleared. Current job is unchanged.';queueTrace('queue-cleared');syncQueueControls();});
    queueControls.append(queueModeInput,queueAddButton,queueResumeButton,queueClearButton);queueBox.append(queueControls);
    queueStatus=document.createElement('div');queueStatus.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;opacity:.85';queueStatus.setAttribute('role','status');
    queueRows=document.createElement('div');queueRows.setAttribute('aria-label','Pending export jobs');queueBox.append(queueStatus,queueRows);panel.append(queueBox);syncQueueControls();
    const progressBox=document.createElement('div');
    progressBox.style.cssText='padding:8px 0;margin:4px 0 8px;border-top:1px solid #3b4259;border-bottom:1px solid #3b4259';
    progressTitle=document.createElement('div');progressTitle.textContent='Ready · 3 steps';
    progressTitle.style.cssText='font-weight:600;margin-bottom:5px';
    const track=document.createElement('div');track.setAttribute('role','progressbar');
    track.setAttribute('aria-label','Research Export current step');track.setAttribute('aria-valuemin','0');
    track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow','0');
    track.style.cssText='height:8px;background:#323a4e;border-radius:6px;overflow:hidden';
    progressMeter=document.createElement('div');progressMeter.style.cssText='width:0%;height:100%;background:#719bd3;transition:width .15s linear';track.append(progressMeter);
    progressEta=document.createElement('div');progressEta.textContent='ETA appears after a few completed items';
    progressEta.style.cssText='color:#c9d7ed;margin-top:5px';
    progressDetail=document.createElement('div');progressDetail.style.cssText='opacity:.85;overflow-wrap:anywhere';
    phaseTimingsLabel=document.createElement('div');
    phaseTimingsLabel.style.cssText='opacity:.72;font-size:11px;overflow-wrap:anywhere;margin-top:5px';
    phaseTimingsLabel.textContent='Phase timings appear after export work completes';
    progressBox.append(progressTitle,track,progressEta,progressDetail,phaseTimingsLabel);panel.append(progressBox);
    log=document.createElement('pre');log.textContent='Loading saved Research Export selection…';
    log.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0;font:12px/1.5 monospace';log.setAttribute('role','status');panel.append(log);
    startButton.addEventListener('click',()=>launch('export'));
    scanButton.addEventListener('click',()=>launch('scan'));
    quickScanButton.addEventListener('click',()=>launch('scan-full'));
    verifyButton.addEventListener('click',()=>launch('verify-all'));
    freshButton.addEventListener('click',()=>launch('export',true));
    githubButton.addEventListener('click',()=>launch('github'));
    speedButton.addEventListener('click',()=>launch('speed'));
    cancelButton.addEventListener('click',()=>{
      const syncAt=performance.now();
      if(progressState?.mode==='speed'&&running){speedCancelAt=Date.now();speedTrace('speed-cancel-requested',{...speedResourceSnapshot(),at:speedCancelAt});}
      stopResearchQueue();cancelButton.disabled=true;stopArchiveWorker('cancelled');
      const syncMs=performance.now()-syncAt;
      addPhase('cancelDispatchSync',syncMs);
      if (syncMs >= 32) phaseAttribution('cancelDispatchSync',syncMs);
      update('Stopping; saved research checkpoints are preserved...');
    });
    close.addEventListener('click',()=>{if(running||launching||queueAdding){update('Cancel the export or confirmation before closing.');return;}persistResearchQueue();removeResearchNavigationGuard();panel.remove();});
    document.documentElement.append(panel);
    installResearchNavigationGuard();
    setLimitDisabled(true);
    // Only load the small selection summary at panel startup; thousands of
    // saved conversation records are read when an export actually begins.
    void (async () => {
      try {
        let summary = await withStore('get','__pilot_selection_summary__');
        if (!summary) {
          // Upgrade a previously saved selection once, after the panel paints.
          await yieldLocal();
          const old = await withStore('get','__pilot_selection__');
          if (old?.mode==='per-bot-all-v2' && Array.isArray(old.entries)) {
            summary = {conversationId:'__pilot_selection_summary__',limit:old.limit,conversationCount:old.entries.length,at:Date.now()};
            await withStore('put',summary);
          } else {
            const unfinished = await withStore('get','__recent_bot_scan__');
            if (unfinished?.limit === 'all' || Number.isSafeInteger(unfinished?.limit)) {
              summary={conversationId:'__pilot_selection_summary__',limit:unfinished.limit,at:Date.now()};
              await withStore('put',summary);
            }
          }
        }
        if (!panel.isConnected) return;
        const interrupted=await withStore('get',NORMAL_RUN_KEY);
        if(!panel.isConnected)return;
        const priorLimit = interrupted?.version===1?interrupted.limit:summary?.limit;
        if(interrupted?.version===1&&['reuse','retry-failed','refresh'].includes(interrupted.mode))characterRetryInput.value=interrupted.mode;
        if (priorLimit === 'all') allBotsInput.checked = true;
        else if (Number.isSafeInteger(priorLimit) && priorLimit > 0) limitInput.value = String(priorLimit);
        setLimitDisabled(false);
        const count = Number.isSafeInteger(summary?.conversationCount) ? summary.conversationCount : null;
        applyProgress(interrupted?.version===1 ? 'Interrupted normal Research Export found. Start / Resume checks for unfinished Speed first; otherwise restores the saved normal configuration after account verification.' : count !== null
          ? `Restored selection: ${count} conversations. Start / Resume reuses saved discovery for an interrupted export; otherwise checks for new bots and conversations.`
          : 'Ready. Start / Resume checks recent bots and conversations; Full scan checks the entire account.');
        restoreResearchQueue();queueReady=true;syncQueueControls();
        void navigator.locks?.request?.('dsq-research-export-v1',{mode:'exclusive',ifAvailable:true},lock=>lock&&!running&&!launching?pendingSpeedResume(true):null).then(saved=>{if(!saved||!panel.isConnected||running||launching||queuePaused)return;const total=saved.total?' / '+saved.total:'';applyProgress(saved.complete?`Last Speed export completed: ${saved.checkedConversations}${total} checked · ${saved.verifiedConversations} ZIP-verified · ${saved.unchangedSkipped} unchanged skipped · ${saved.verifiedParts} ZIP parts.`:`Interrupted Speed export: ${saved.checkedConversations}${total} checked · ${saved.verifiedConversations} ZIP-verified · ${saved.unchangedSkipped} unchanged skipped; at least ${saved.staged} more histories staged. Last durable status: ${saved.status}. Use Speed / Resume.`);}).catch(()=>{});
      } catch (error) {
        if (!panel.isConnected) return;
        applyProgress('Could not read saved Research Export checkpoints. Start and Fresh are disabled to avoid changing data. Check browser storage and reopen the exporter.');
      }
    })();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
})();
