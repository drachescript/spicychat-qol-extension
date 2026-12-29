
function performancePageFamily(path) {
  const value = String(path || "");
  if (/^\/chat\/:id/.test(value) || /^\/chat\//.test(value)) return "chat";
  if (/^\/chatbot\/edit/.test(value) || /^\/chatbot\/create/.test(value)) return "bot-editor";
  if (/^\/lorebook\/(?:edit|create)/.test(value)) return "lorebook-editor";
  if (/^\/creator\//.test(value)) return "creator";
  if (/^\/my-creations\//.test(value)) return "my-creations";
  if (/^\/chats/.test(value)) return "chat-list";
  if (value === "/" || /^\/(?:recommended-bots|favorite-bots|discover|search-chatbot)/.test(value)) return "listing";
  return "other";
}

function listingLongTaskReportLine(runtime, page) {
  const summary = runtime?.listingLongTaskSummary;
  const path = String(page || "").split("?")[0];
  if (!summary || summary.path !== path || !["/", "/favorite-bots", "/recommended-bots"].includes(path)) return "";
  return `Listing Long Tasks (${summary.route}, current route only): ${Number(summary.count || 0)} tasks; cumulative ${Number(summary.totalMs || 0).toFixed(1)} ms; max ${Number(summary.maxMs || 0).toFixed(1)} ms; QoL-marker overlap ${Number(summary.qolOverlapCount || 0)}; without overlap ${Number(summary.noQolOverlapCount || 0)}. Browser tasks can include native SpicyChat work; overlap does not prove QoL caused a task.`;
}

function runtimeProbeStageLine(context) {
  const stage = String(context?.probe?.lightStartupStage || context?.pageDiagnostics?.runtimeStartup?.stage || "");
  const phase = context?.probe?.lightStartupFailedPhase || context?.pageDiagnostics?.runtimeStartup?.failedPhase;
  const kind = context?.probe?.lightStartupErrorType || context?.pageDiagnostics?.runtimeStartup?.errorType;
  const step = context?.probe?.lightStartupFailedStep || context?.pageDiagnostics?.runtimeStartup?.failedStep;
  const warnings = context?.pageDiagnostics?.runtimeStartup?.warnings || context?.probe?.lightStartupWarnings || [];
  const warningText = Array.isArray(warnings) && warnings.length ? ` Optional runtime failures (disabled checks or incomplete helpers): ${warnings.map(row => `${row.step}/${row.errorType}`).join(", ")}.` : "";
  return stage && stage !== "unknown" ? `Lightweight runtime startup stage: ${stage}${stage === "error" && (phase || step || kind) ? ` (${[phase,step,kind].filter(Boolean).join(" / ")})` : ""} (an answered probe is separate from full snapshot availability).${warningText}` : "";
}

function runtimeDiagnosticPhaseLine(context) {
  const status = String(context?.runtimeStatus || "");
  if (context?.runtimeAvailable && context?.pageDiagnostics) return "Live runtime diagnostic state: full snapshot available." + (context.probe && !context.probe.lightRuntimeAnswered ? " Lightweight probe did not respond; the full snapshot independently succeeded." : "");
  if (status === "runtime-initializing") return "Live runtime diagnostic state: initializing; lightweight transport responded.";
  if (status === "runtime-paused") return "Live runtime diagnostic state: paused; lightweight transport responded.";
  if (status === "runtime-startup-incomplete") return "Live runtime diagnostic state: startup incomplete; lightweight transport responded.";
  if (["runtime-lightweight-ok-full-snapshot-timeout", "runtime-full-snapshot-error"].includes(status)) return "Live runtime diagnostic state: lightweight transport responded; full snapshot unavailable.";
  if (["light-probe-unreachable", "current-runtime-ping-ok-lightweight-unavailable"].includes(status)) return "Live runtime diagnostic state: lightweight diagnostic transport did not return a response; runtime health is unknown.";
  if (status === "runtime-tab-loading") return "Live runtime diagnostic state: tab loading; no finished document has been verified.";
  if (status === "runtime-content-script-unavailable") return "Live runtime diagnostic state: content script receiver unavailable; runtime health is unverified.";
  if (status === "runtime-messaging-failure") return "Live runtime diagnostic state: diagnostic message transport error or timeout; runtime health is unverified.";
  if (status === "runtime-marked-stale-after-update") return "Live runtime diagnostic state: tabs marked stale after an extension update. Refresh an idle affected tab manually and recheck; do not reload protected, generating or exporting tabs. No receiver is not proof of intentional suspension or a crash.";
  if (["no-spicychat-tab", "page-found-runtime-unreachable", "runtime-version-mismatch"].includes(status)) return "Live runtime diagnostic state: no verified current live runtime; this does not establish that QoL is disabled.";
  return "Live runtime diagnostic state: unverified; live page counters are unavailable.";
}

function performanceSnapshotFromContext(context) {
  const runtimeAvailable = !!(context?.runtimeAvailable && context?.pageDiagnostics);
  const runtime = context?.pageDiagnostics?.runtimePerformance || {};
  const perf = Array.isArray(context?.pageDiagnostics?.performance) ? context.pageDiagnostics.performance : [];
  const byName = name => perf.find(entry => String(entry?.name || "").toLowerCase() === name)?.maxMs || 0;
  const page = sanitizeDiagnosticPath(context?.url || "");
  const sampleStartedAt = Number(runtime.sampleStartedAt || 0);
  const sampleSeconds = sampleStartedAt ? Math.max(1, (Date.now() - sampleStartedAt) / 1000) : 0;
  return {
    savedAt: Date.now(),
    page,
    pageFamily: performancePageFamily(page),
    sampleSeconds: Math.round(sampleSeconds * 10) / 10,
    schedulerRuns: Number(runtime.runtimeKernelRuns || 0),
    longTaskMaxMs: Number(runtime.maxLongTaskMs || 0),
    longTasks: Number(runtime.longTasks || 0),
    messageLaneRequests: Number(runtime.messageLaneScheduleRequests || runtime.messageLaneSchedules || 0),
    messageLaneRuns: Number(runtime.messageLaneRuns || 0),
    messageLaneCoalesced: Number(runtime.messageLaneScheduleCoalesced || 0),
    cacheInvalidations: Number(runtime.messageCacheInvalidations || 0),
    mutations: Number(runtime.mutations || 0),
    quickPanelUpdateMaxMs: Number(byName("update panel") || 0),
    quickPanelCreateMaxMs: Number(byName("create panel") || 0),
    quickPanelRefreshCoalesced: Number(runtime.quickPanelUpdateCoalesced || 0),
    runtimePlanCacheHits: Number(runtime.runtimePlanCacheHits || 0),
    buildBundleStepSkips: Number(runtime.buildBundleStepSkips || 0),
    optionsOperations: {
      settingsLoadMs: Number(OPTIONS_PERFORMANCE.loadMs || 0),
      maxStorageReadMs: Number(OPTIONS_PERFORMANCE.storageReadMaxMs || 0),
      maxStorageWriteMs: Number(OPTIONS_PERFORMANCE.storageWriteMaxMs || 0),
      bulkDislikeAvgBotMs: Number(OPTIONS_PERFORMANCE.bulkDislikeLastRun?.avgBotMs || 0),
      bulkDislikeBots: Number(OPTIONS_PERFORMANCE.bulkDislikeLastRun?.bots || 0),
      managerRenderMaxMs: Object.fromEntries(Object.entries(OPTIONS_PERFORMANCE.managerRenders || {})
        .map(([key, sample]) => [key, Number(sample.maxMs || 0)]))
    }
  };
}

async function showFeaturePerformanceBreakdown() {
  const host=$("controlFeaturePerformance"), button=$("controlReadFeaturePerformance");
  if(!host||!button)return;button.disabled=true;host.textContent="Reading existing local measurements…";
  try{
    const ctx=await runtimeMessageWithTimeout({type:"DS_GET_DIAGNOSTIC_CONTEXT"},supportDiagnosticRuntimeTimeoutMs());
    const rows=ctx?.pageDiagnostics?.performance;
    if(!ctx?.runtimeAvailable||!Array.isArray(rows)||!rows.length){host.textContent="No measured feature steps available. Enable Performance Diagnostics, reproduce the lag in a SpicyChat tab, then read again.";return;}
    const ordered=rows.slice().sort((a,b)=>Number(b.initialSyncTotalMs||0)-Number(a.initialSyncTotalMs||0)||Number(b.totalMs||0)-Number(a.totalMs||0)).slice(0,30);
    const table=document.createElement('table');table.style.width='100%';const head=document.createElement('thead'),tr=document.createElement('tr');
    for(const name of ['Feature step','Calls','Initial sync total (ms)','Initial sync max (ms)','Wall max (ms)']){const th=document.createElement('th');th.textContent=name;tr.append(th);}head.append(tr);table.append(head);const body=document.createElement('tbody');
    for(const row of ordered){const tr=document.createElement('tr');for(const value of [String(row.name||'Unknown'),row.calls,row.initialSyncTotalMs,row.initialSyncMaxMs,row.maxMs]){const td=document.createElement('td');td.textContent=typeof value==='number'&&Number.isFinite(value)?String(Math.round(value*10)/10):typeof value==='string'?value:'—';tr.append(td);}body.append(tr);}table.append(body);
    const note=document.createElement('p');note.className='hint';note.textContent='Highest initial synchronous cost first. Initial call timing excludes later async continuations; wall time includes waiting and yielding. Steps may overlap; do not add them as exclusive CPU time. This is a current-document sample, not proof of causation.';const wrap=document.createElement('div');wrap.style.overflowX='auto';wrap.append(table);host.replaceChildren(note,wrap);
  }catch(e){host.textContent='Could not read measurements: '+String(e?.message||e);}finally{button.disabled=false;}
}

async function savePerformanceBaseline() {
  const status = $("controlSupportStatus");
  const context = await runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, 12000);
  if (!context?.pageDiagnostics) {
    if (status) status.textContent = "No reachable source SpicyChat tab. Open Settings from a SpicyChat tab and try again.";
    return null;
  }
  const snapshot = performanceSnapshotFromContext(context);
  await storageSet({ [PERFORMANCE_BASELINE_KEY]: snapshot });
  if (status) status.textContent = `Performance baseline saved from ${snapshot.page || "the source page"}.`;
  return snapshot;
}

function percentChange(current, baseline) {
  const a = Number(current || 0), b = Number(baseline || 0);
  if (!b) return a ? "new" : "same";
  const pct = ((a - b) / b) * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(Math.abs(pct) >= 10 ? 0 : 1)}%`;
}

async function comparePerformanceBaseline({ returnText = false } = {}) {
  const result = await storageGet([PERFORMANCE_BASELINE_KEY]);
  const baseline = result[PERFORMANCE_BASELINE_KEY];
  const context = await runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, supportDiagnosticRuntimeTimeoutMs());
  if (!baseline || !context?.pageDiagnostics) {
    const text = !baseline ? "No performance baseline saved yet." : "No reachable source SpicyChat tab for comparison.";
    if (!returnText) { const status = $("controlSupportStatus"); if (status) status.textContent = text; }
    return text;
  }
  const current = performanceSnapshotFromContext(context);
  const baselineSeconds = Number(baseline.sampleSeconds || 0);
  const currentSeconds = Number(current.sampleSeconds || 0);
  const sameFamily = !!baseline.pageFamily && baseline.pageFamily === current.pageFamily;
  const durationRatio = baselineSeconds && currentSeconds ? Math.max(baselineSeconds, currentSeconds) / Math.max(1, Math.min(baselineSeconds, currentSeconds)) : Infinity;
  if (!baseline.pageFamily || !baselineSeconds) {
    const text = "The saved baseline uses the older comparison format. This is expected once after the comparison update: save a new performance baseline now, then compare again after using the same page type for a similar amount of time.";
    if (!returnText) { const status = $("controlSupportStatus"); if (status) status.textContent = text; }
    return text;
  }
  if (!sameFamily || durationRatio > 4) {
    const text = `Baseline not directly comparable: saved ${baseline.pageFamily || baseline.page || "unknown"} for ${Math.round(baselineSeconds)}s, current ${current.pageFamily || current.page || "unknown"} for ${Math.round(currentSeconds)}s. Save a baseline on the same page type after a similar amount of use.`;
    if (!returnText) { const status = $("controlSupportStatus"); if (status) status.textContent = text; }
    return text;
  }
  const perMinute = (value, seconds) => Number(value || 0) * 60 / Math.max(1, Number(seconds || 1));
  const rawMetrics = [
    ["Browser long-task max", "longTaskMaxMs", "ms"],
    ["Mini Panel update max", "quickPanelUpdateMaxMs", "ms"],
    ["Mini Panel create max", "quickPanelCreateMaxMs", "ms"]
  ];
  const rateMetrics = [
    ["Message-lane requests/min", "messageLaneRequests"],
    ["Message-lane runs/min", "messageLaneRuns"],
    ["Cache invalidations/min", "cacheInvalidations"],
    ["DOM mutations/min", "mutations"],
    ["Mini Panel coalesced/min", "quickPanelRefreshCoalesced"],
    ["Runtime-plan cache hits/min", "runtimePlanCacheHits"],
    ["Omitted-bundle skips/min", "buildBundleStepSkips"]
  ];
  const lines = rawMetrics.map(([label, key, unit]) => `${label}: ${baseline[key] || 0}${unit} → ${current[key] || 0}${unit} (${percentChange(current[key], baseline[key])})`);
  for (const [label, key] of rateMetrics) {
    const before = perMinute(baseline[key], baselineSeconds);
    const after = perMinute(current[key], currentSeconds);
    lines.push(`${label}: ${before.toFixed(1)} → ${after.toFixed(1)} (${percentChange(after, before)})`);
  }
  // Per-operation numbers are shown only when both recordings observed that
  // operation. Unlike session totals they need no duration normalization.
  const operationLabels = [
    ["Settings load", "settingsLoadMs"],
    ["Slowest storage read", "maxStorageReadMs"],
    ["Slowest storage write", "maxStorageWriteMs"],
    ["Bulk Dislike average/bot", "bulkDislikeAvgBotMs"]
  ];
  for (const [label, key] of operationLabels) {
    const before = Number(baseline.optionsOperations?.[key] || 0);
    const after = Number(current.optionsOperations?.[key] || 0);
    if (before > 0 && after > 0) lines.push(`${label}: ${Math.round(before)}ms → ${Math.round(after)}ms (${percentChange(after, before)})`);
  }
  for (const [key, beforeRaw] of Object.entries(baseline.optionsOperations?.managerRenderMaxMs || {})) {
    const before = Number(beforeRaw || 0);
    const after = Number(current.optionsOperations?.managerRenderMaxMs?.[key] || 0);
    if (before > 0 && after > 0) lines.push(`Manager ${key} max render: ${Math.round(before)}ms → ${Math.round(after)}ms (${percentChange(after, before)})`);
  }
  const heading = `Baseline saved ${new Date(Number(baseline.savedAt || 0)).toLocaleString()} · ${baseline.pageFamily} · ${Math.round(baselineSeconds)}s vs ${Math.round(currentSeconds)}s`;
  if (returnText) return [heading, ...lines].join("\n");
  const host = $("controlPerformanceDiff");
  if (host) host.replaceChildren(...lines.map(line => makeElement("div", { className: "control-performance-row", text: line })));
  const status = $("controlSupportStatus");
  if (status) status.textContent = `Compared with a matching ${baseline.pageFamily} baseline. Count metrics are normalized per minute.`;
  return lines.join("\n");
}

let generalDashboardFlight = null;
async function setupControlCenterView(explicit = false) {
  if (!["control", "general"].includes(activeOptionsTab()) || explicit !== true) return;
  if (generalDashboardFlight) return generalDashboardFlight;
  const button = $("refreshGeneralDashboard"); if(button)button.disabled=true;
  generalDashboardFlight = Promise.all([renderCreatorWorkspace(), renderControlStorageBreakdown()]).finally(()=>{generalDashboardFlight=null;if(button)button.disabled=false;});
  return generalDashboardFlight;
}

function setupControlCenterControls() {
  $("refreshGeneralDashboard")?.addEventListener("click",()=>setupControlCenterView(true).catch(error=>{const host=$("creatorWorkspaceSummary");if(host)host.textContent=String(error?.message||error);}));
  setupSupportReportFallbackButtons();
  setupSupportFeaturePrivacyControls();
  $("openCommandPaletteFromOptions")?.addEventListener("click", async () => {
    await flushSettingsAutosave({ force: true });
    const status = $("commandPaletteStatus");
    const response = await runtimeMessage({ type: "DS_OPTIONS_OPEN_COMMAND_PALETTE" });
    if (status) status.textContent = response?.ok ? "Palette opened in the SpicyChat source tab." : (response?.error || "Open Settings from a SpicyChat tab first.");
  });
  $("clearCommandPaletteHistory")?.addEventListener("click", async () => {
    const status = $("commandPaletteStatus");
    const response = await runtimeMessage({ type: "DS_OPTIONS_CLEAR_COMMAND_PALETTE" });
    if (status) status.textContent = response?.ok ? "Palette pins and recent actions cleared on the source SpicyChat site." : (response?.error || "Could not reach the source SpicyChat tab.");
  });
  $("openCreatorBackupManager")?.addEventListener("click", () => jumpToOptionsSearch("bot-tools", "backup manager"));
  $("openCreationAuditSettings")?.addEventListener("click", () => jumpToOptionsSearch("bot-tools", "creation audit"));
  $("openWikiImporterSettings")?.addEventListener("click", () => jumpToOptionsSearch("bot-tools", "wiki web lorebook import"));
  $("openDataTools")?.addEventListener("click", () => setActiveTab("data"));
  $("runFullDataHealth")?.addEventListener("click", runFullDataHealth);
  $("runMigrationDryRun")?.addEventListener("click", runMigrationDryRun);
  $("controlReadFeaturePerformance")?.addEventListener("click", showFeaturePerformanceBreakdown);
  $("savePerformanceBaseline")?.addEventListener("click", savePerformanceBaseline);
  $("comparePerformanceBaseline")?.addEventListener("click", () => comparePerformanceBaseline());
  $("controlCopySupport")?.addEventListener("click", async () => {
    const status = $("controlSupportStatus");
    if (status) status.textContent = "Building diagnostics, performance, self-check, data health and baseline comparison…";
    const copied = await copyAllSupportInfo();
    if (status) status.textContent = copied
      ? "Full support check copied. It includes no chat text or saved private content."
      : isAndroidSupportWebView()
        ? "Clipboard unavailable; use Support report text in Quick diagnostics."
        : "Clipboard access failed; the full support check was placed in Data & Backup instead.";
  });
  $("controlDownloadSupport")?.addEventListener("click", async () => {
    const status = $("controlSupportStatus");
    if (status) status.textContent = "Building full support check for download…";
    const downloaded = await downloadAllSupportInfo();
    if (status) status.textContent = downloaded
      ? (isAndroidSupportWebView()
          ? (lastAndroidSupportExportState === "verified"
              ? "Android verified that the support report was saved; saved history was retained."
              : lastAndroidSupportExportState === "native"
              ? "Android accepted the support export request. Check Downloads; completion isn't verified and history was kept."
              : "Android couldn't save a file. The report was copied instead, and saved history was kept.")
          : "Support download requested. Check Downloads; support history was kept unless completion was confirmed.")
      : (isAndroidSupportWebView()
          ? "Android could not export this report. The text remains in Quick diagnostics under Support report text; support history was kept."
          : "Could not download the full support check; review Quick diagnostics for details.");
  });
}

function supportReportFilename(kind = "support-info") {
  const manifest = chrome.runtime.getManifest?.() || {};
  const version = String(displayReleaseVersion(manifest.version || "unknown") || "unknown")
    .replace(/[^0-9A-Za-z._-]+/g, "-");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const safeKind = String(kind || "support-info").replace(/[^0-9A-Za-z._-]+/g, "-");
  return `spicychat-qol-${safeKind}-v${version}-${stamp}.txt`;
}

let lastAndroidSupportExportState = "";
let lastAndroidSupportFileResult = { started: false, verified: false };
// Android fallback has its own report area. Never repurpose the settings
// import/backup editor for a diagnostic text export.
function showSupportReportFallback(text) {
  const box = $("dsSupportFallbackText");
  const host = $("dsSupportTextFallback");
  if (!box || !host) return false;
  box.value = String(text || "");
  host.hidden = false;
  return true;
}
function setupSupportReportFallbackButtons() {
  $("dsSupportFallbackCopy")?.addEventListener("click", async () => {
    const body = $("dsSupportFallbackText")?.value || "";
    try {
      await navigator.clipboard.writeText(body);
      const status = $("diagnosticsStatus");
      if (status) status.textContent = "Support report text copied.";
    } catch {
      $("dsSupportFallbackText")?.focus();
      $("dsSupportFallbackText")?.select();
      const status = $("diagnosticsStatus");
      if (status) status.textContent = "Clipboard unavailable. Report selected for manual copying.";
    }
  });
  $("dsSupportFallbackSelect")?.addEventListener("click", () => {
    const box = $("dsSupportFallbackText");
    box?.focus();
    box?.select();
  });
}


function isAndroidSupportWebView() {
  return !!(nativeAndroidOptionsStorage() || window.flutter_inappwebview?.callHandler || window._dsRequestExport ||
    /\bwv\b|; wv\)|Flutter/i.test(navigator.userAgent || ""));
}

// File saving is a native Android action, not a web anchor download. The
// bridge may acknowledge the request without confirming that a file exists.
// Never clear history on the strength of this acknowledgement alone.
async function requestAndroidSupportFile(text, filename) {
  const body = String(text || "");
  const empty = { started: false, verified: false };
  if (!body) return empty;
  const expectedBytes = new TextEncoder().encode(body).byteLength;
  const bridge = window.flutter_inappwebview;
  const normalize = raw => {
    let result = raw;
    if (typeof result === "string") {
      try { result = JSON.parse(result); } catch {}
    }
    if (result === false || result?.ok === false || result?.success === false || result?.error || result?.canceled) return empty;
    const bytes = Number(result?.bytes ?? result?.bytesWritten ?? result?.savedBytes ?? result?.fileSize ?? NaN);
    const verified = result?.ok === true && result?.verified === true && bytes === expectedBytes;
    return { started: verified || (Number.isFinite(bytes) && bytes === expectedBytes), verified, bytes: verified ? bytes : null };
  };
  if (bridge?.callHandler) {
    // One native file-picker request only. Never retry after a possible
    // timeout, which could save a duplicate or clear history incorrectly.
    const payload = { text: body, filename, mimeType: "text/plain;charset=utf-8" };
    try {
      let timer;
      const response = await Promise.race([
        Promise.resolve().then(() => bridge.callHandler("saveFile", JSON.stringify(payload)))
          .then(value => ({ value }), error => ({ error })),
        new Promise(resolve => { timer = setTimeout(() => resolve({ timedOut: true }), 30000); })
      ]);
      clearTimeout(timer);
      if (response.timedOut || response.error) return empty;
      return normalize(response.value);
    } catch { return empty; }
  }
  if (typeof window._dsRequestExport === "function") {
    try { return normalize(await window._dsRequestExport(body, filename)); }
    catch { return empty; }
  }
  return empty;
}

async function preserveAndroidSupportFallback(text) {
  const hasReportArea = showSupportReportFallback(text);
  const box = hasReportArea ? null : $("settingsJson");
  if (box) box.value = String(text || "");
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(String(text || ""));
      return { copied: true, selectable: hasReportArea || !!box };
    }
  } catch {}
  if (box) {
    setActiveTab("data");
    box.focus();
    box.select();
  }
  return { copied: false, selectable: hasReportArea || !!box };
}

async function downloadSupportText(text, filename, successMessage = "Support report downloaded.") {
  const status = $("diagnosticsStatus");
  const body = String(text || "");
  if (!body.trim()) {
    if (status) status.textContent = "There is no report to download yet.";
    return false;
  }

  const mime = "text/plain;charset=utf-8";
  if (isAndroidSupportWebView()) {
    const result = await requestAndroidSupportFile(body, filename);
    lastAndroidSupportFileResult = result;
    const fallback = result.verified ? { copied: false } : await preserveAndroidSupportFallback(body);
    lastAndroidSupportExportState = result.verified ? "verified" : result.started ? "native" : fallback.copied ? "copied" : "manual";
    if (status) status.textContent = result.verified
      ? `Android verified the saved report (${result.bytes} bytes).${fallback.copied ? " A copy was also placed on the clipboard." : ""}`
      : result.started
        ? `Android accepted ${filename}, but did not verify file completion. History was kept.`
      : (fallback.copied
          ? "Android file export was unavailable. Report copied instead; no file has been verified."
          : "Android file export and clipboard are unavailable. Report is available in Support report text for manual copying.");
    // Copying text is NOT evidence that a file download started.
    return result.started;
  }
  try {
    if (await tryNativeBackupSave(body, filename, mime)) {
      if (status) status.textContent = successMessage;
      return true;
    }
  } catch {}

  try {
    if (chrome.permissions?.contains) {
      const allowed = await new Promise(resolve => {
        try { chrome.permissions.contains({ permissions: ["downloads"] }, value => resolve(!chrome.runtime.lastError && !!value)); }
        catch { resolve(false); }
      });
      if (allowed && await browserManagerDownload(body, filename, mime, true)) {
        if (status) status.textContent = successMessage;
        return true;
      }
    }
  } catch {}

  try {
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (status) status.textContent = successMessage;
    return true;
  } catch (error) {
    const box = $("settingsJson");
    if (box) {
      box.value = body;
      setActiveTab("data");
      box.focus();
      box.select();
    }
    if (status) status.textContent = `Download failed${error?.message ? `: ${error.message}` : "."} The report was placed in Data / Backup instead.`;
    return false;
  }
}

function sanitizeDiagnosticPath(url) {
  try {
    const parsed = new URL(url || "");
    return parsed.pathname
      .replace(/\/(chat|chats|chatbot|story|lorebook)\/[0-9a-f-]{8,}/ig, "/$1/:id")
      .replace(/\/(creator|profile)\/[^/]+/ig, "/$1/:name");
  } catch {
    return "unknown";
  }
}

// Support files are regularly shared in public bug threads. Report feature counts
// by category by default; exact option names need an explicit, session-only choice.
function supportIncludeFeatureNames() {
  return !!document.querySelector('[data-ds-support-feature-names]:checked');
}

function supportFeatureCounts(enabledKeys) {
  const categories = {
    "Chat and memory": 0,
    "Bot discovery and filtering": 0,
    "Lorebooks and creation": 0,
    "Personas": 0,
    "Interface and appearance": 0,
    "Other tools": 0
  };
  for (const name of enabledKeys) {
    if (/context|memory|chat|message|ooc|reply|rpstate|story|generation|translation|bookmark/i.test(name)) categories["Chat and memory"]++;
    else if (/block|filter|favorite|later|creatorBot|listing|card|botStatus|dislike|lessLike/i.test(name)) categories["Bot discovery and filtering"]++;
    else if (/lorebook|botCreation|creation|editor|tagAlias|wiki/i.test(name)) categories["Lorebooks and creation"]++;
    else if (/persona/i.test(name)) categories.Personas++;
    else if (/hide|show|background|bubble|scroll|sidebar|panel|theme|focus|image|animation/i.test(name)) categories["Interface and appearance"]++;
    else categories["Other tools"]++;
  }
  return Object.entries(categories).map(([category, count]) => `${category} ${count}`).join("; ");
}

// Only simple metrics and sanitized names are exported. No chat content is
// collected by this sanitizer and no report is uploaded anywhere.
function sanitizeSupportReportText(raw) {
  return String(raw || "")
    .replace(/\b(?:https?:\/\/|wss?:\/\/)[^\s<>"']+/gi, "[URL omitted]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[ID omitted]")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "[email omitted]")
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+\/-]+/gi, "$1 [redacted]")
    .replace(/((?:["']?)(?:authorization|cookie|x-guest-userid|guestuserid|access_token|refresh_token|sessionId|api_key)(?:["']?)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;|}]+)/gi, "$1[redacted]");
}

function setupSupportFeaturePrivacyControls() {
  const toggles = [...document.querySelectorAll('[data-ds-support-feature-names]')];
  for (const toggle of toggles) {
    toggle.checked = false;
    toggle.addEventListener('change', () => {
      for (const other of toggles) if (other !== toggle) other.checked = toggle.checked;
    });
  }
}

const DS_MEMORY_MANAGER_UI_OBSERVATION_KEY = "dsMemoryManagerUiObservationV1";
const DS_MEMORY_IMPORT_RESULT_KEY = "dsMemoryImportLastResultV1";

function formatNativeMemoryImportResult(value) {
  const stages = new Set(['editor-missing', 'save-unavailable', 'editor-value-rejected', 'unconfirmed', 'confirmed', 'preview-opened', 'started', 'not-started', 'duplicates-only', 'stopped']);
  if (!value || value.schema !== 1 || !stages.has(value.stage) ||
      !['ok', 'failed', 'pending'].includes(value.outcome)) return 'Native Memory import: no recorded attempt.';
  const nativeCards = Math.max(0, Math.min(10000, Math.floor(Number(value.nativeCards) || 0)));
  const recognizedRows = Math.max(0, Math.min(10000, Math.floor(Number(value.recognizedRows) || 0)));
  const date = Number(value.at);
  const at = Number.isFinite(date) && date > 0 && date <= Date.now() + 60000
    ? new Date(date).toISOString() : 'unknown';
  const counts = ["selected", "imported", "skipped", "pinFailures"].filter(key => Number.isInteger(value[key])).map(key => `${key} ${Math.max(0, Math.min(10000, value[key]))}`).join("; ");
  return `Native Memory import (last attempt): ${value.outcome}; stage ${value.stage}; UI ${value.ui === 'v2' ? 'New V2' : value.ui === 'legacy' ? 'Legacy' : 'Unknown'}; native cards ${nativeCards}; recognized cards ${recognizedRows}${counts ? `; ${counts}` : ""}; at ${at}. No memory text or chat IDs included.`;
}


function formatMemoryManagerUiStatus(live, last) {
  const kind = value => value === "v2" ? "New V2" : value === "legacy" ? "Legacy" : "Unknown";
  const open = live?.open === true;
  const liveVersion = open ? kind(live?.version) : "Not open in sampled tab";
  const safeLast = last && last.schema === 1 && (last.version === "v2" || last.version === "legacy")
    && Number.isFinite(Number(last.observedAt)) && Number(last.observedAt) > 0
    && Number(last.observedAt) <= Date.now() + 60000;
  const lastSeen = safeLast ? `; last observed ${kind(last.version)} at ${new Date(Number(last.observedAt)).toISOString()} (may be another chat/tab)` : "; no recorded observation";
  return `Memory Manager UI: ${liveVersion}${open ? `; ${Math.max(0, Math.floor(Number(live.visibleRows) || 0))} visible memories; import ${live.canImport ? "supported" : "unavailable/unknown"}` : ""}${lastSeen}. UI-based detection, not an API version or a rollout flag.`;
}

async function copyDiagnostics({ returnOnly = false } = {}) {
  const status = $("diagnosticsStatus");
  if (status && !returnOnly) status.textContent = "Building diagnostic info...";

  const diagnosticStorageKeys = [
    "settings",
    OPENED_KEY,
    BLOCKED_BOTS_KEY,
    NOT_INTERESTED_KEY,
    FAVORITE_CREATORS_KEY,
    FOLLOWED_CREATORS_KEY,
    FAVORITE_BOTS_KEY,
    LATER_BOTS_KEY,
    BOT_ORGANIZER_KEY,
    CHAT_ORGANIZER_KEY,
    PERSONAS_KEY,
    LEGACY_PERSONAS_KEY,
    PERSONA_ORG_KEY,
    OOC_TEMPLATES_KEY,
    GENERATION_PROFILES_KEY,
    SMART_FILTER_PRESETS_KEY,
    SMART_FILTER_PINNED_KEY,
    BOT_EDITOR_DRAFT_HISTORY_KEY,
    CHAT_BOOKMARKS_KEY,
    SAI_TOOLKIT_PRESENCE_KEY,
    SPICYCHAT_BETA_CAPABILITIES_KEY,
    "cardTokenFetchDiagnosticsV1",
    DS_MEMORY_MANAGER_UI_OBSERVATION_KEY,
    DS_MEMORY_IMPORT_RESULT_KEY
  ];

  // Support diagnostics must degrade per source instead of losing the whole
  // section because one large/local store stalls after an extension restart.
  const [resultValue, context, bytesValue, largeStatsValue, recoverySnapshotMeta] = await runSupportSources([
    () => promiseWithValueTimeout(storageGet(diagnosticStorageKeys), nativeAndroidOptionsStorage() ? 7500 : 3500, null),
    () => runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, supportDiagnosticRuntimeTimeoutMs()),
    () => promiseWithValueTimeout(storageBytesInUse(null), nativeAndroidOptionsStorage() ? 7500 : 2000, null),
    () => promiseWithValueTimeout(readLargeStorageStats(), nativeAndroidOptionsStorage() ? 7500 : 2500, null),
    () => promiseWithValueTimeout(readRecoverySnapshotMeta(), 2000, null)
  ]);
  const result = resultValue && typeof resultValue === "object" ? resultValue : {};
  const bytes = validStorageMeasurement(bytesValue);
  const largeStorageStats = largeStatsValue && typeof largeStatsValue === "object" ? largeStatsValue : {};
  const largeStorageStatsAvailable = !!(largeStatsValue && typeof largeStatsValue === "object");
  const largeStorageCount = key => {
    if (!largeStorageStatsAvailable || !Object.prototype.hasOwnProperty.call(largeStorageStats, key)) return "unavailable";
    return storageCountLabel(largeStorageStats, key);
  };
  const partialSources = [];
  if (!resultValue) partialSources.push("local dataset summary");
  if (!Number.isFinite(bytes)) partialSources.push("storage size");
  if (!largeStatsValue) partialSources.push("large-data counts");

  const settings = { ...DEFAULT_SETTINGS, ...(result.settings || {}) };
  const availableFeatureKeys = [...new Set(OPTIONAL_FEATURE_KEYS)].filter(key => !isSettingOwnedByExcludedFeature(key));
  const configuredFeatures = availableFeatureKeys.filter(key => settings[key] === true);
  const device = PLATFORM_API?.detectEnvironment?.() || detectSettingsEnvironment();
  const effective = PLATFORM_API?.applyEffectiveSettings?.(settings, DEFAULT_SETTINGS, device)?.settings || settings;
  const isSupported = key => PLATFORM_API?.settingCompatibility?.(key, device)?.supported !== false;
  const featureActive = (key, seen = new Set()) => {
    if (seen.has(key) || settings.enabled === false || effective[key] !== true || !isSupported(key)) return false;
    const parent = dependencyParentFor(key)?.parent;
    return !parent || featureActive(parent, new Set([...seen, key]));
  };
  const enabledFeatures = configuredFeatures.filter(key => featureActive(key));
  const inactiveFeatures = configuredFeatures.filter(key => !featureActive(key));
  const unavailableFeatures = availableFeatureKeys.filter(key => !isSupported(key));
  const personas = Array.isArray(result[PERSONAS_KEY]) ? result[PERSONAS_KEY] : result[LEGACY_PERSONAS_KEY];

  const diagnosticLines = [
    "SpicyChat QoL diagnostics",
    `Generated: ${new Date().toISOString()}`,
    `Version: ${displayReleaseVersion(chrome.runtime.getManifest?.().version || "unknown")}`,
    `Browser: ${navigator.userAgent}`,
    `Platform: ${navigator.platform || "unknown"}`,
    (() => { const p = context?.pageDiagnostics?.buildProfile; return context?.runtimeAvailable && context?.pageDiagnostics ? `Build profile: ${p?.label || p?.id || "Full"}; bundles ${(p?.bundles || []).join(", ") || "unknown"}` : "Build profile: unavailable with runtime data"; })(),
    ...(() => { const f=context?.pageDiagnostics?.featureRuntime;if(!context?.runtimeAvailable||!f)return [];return [
      `Feature runtime (${f.coverage}): ${f.buildType}; source ${f.sourceRevision||"unknown"}; catalogue ${f.catalogueVersion||"unknown"}; recipe ${f.recipeSchemaVersion??"unknown"}`,
      `Installed features: ${f.installedFeatureIds?.join(", ")||"unknown"}`,
      `Explicit selection: ${f.explicitFeatureIds?.join(", ")??"unknown"}; required dependencies: ${f.requiredFeatureIds?.join(", ")??"unknown"}`,
      `Audited features: ${(f.features||[]).map(x=>`${x.id}: ${x.status}`).join("; ")}`,
      `Enabled audited features: ${f.enabledAuditedFeatureIds?.join(", ")||"none observed"}; active lifecycle steps: ${f.lifecycleActiveSteps?.join(", ")||"none observed"}`,
      `Audited resources: ${(f.features||[]).filter(x=>x.runtime).map(x=>`${x.id}: ${Object.entries(x.runtime).map(([k,v])=>`${k}=${v===true?"yes":v===false?"no":"unknown"}`).join(", ")}`).join("; ")||"unavailable"}`,
      `Loaded optional modules: ${f.loadedModules?.join(", ")||"none observed"}`,
      `Deferred optional modules: ${f.deferredModules?.join(", ")||"none observed"}; reason ${f.deferReason||"none observed"}`,
      `Pending / failed optional modules: ${f.pendingModules?.join(", ")||"none"} / ${f.failedModules?.join(", ")||"none"}`,
      `Missing audited dependencies: ${(f.missingDependencies||[]).map(x=>`${x.feature} needs ${x.dependency}`).join(", ")||"none observed"}`,
      `Runtime suspension: tab ${f.suspension?.tabPaused?"paused":"not paused"}; adaptive phase ${f.suspension?.adaptivePhase??"unknown"}; foreground ${f.suspension?.foregroundUnavailable?"unavailable":"not suspended"}; adaptive ${f.suspension?.adaptiveConfigured===true?"enabled":f.suspension?.adaptiveConfigured===false?"disabled":"unknown"}; hidden pause ${f.suspension?.hiddenPauseConfigured===true?"enabled":f.suspension?.hiddenPauseConfigured===false?"disabled":"unknown"}; eligibility ${f.suspension?.adaptiveEligibility||"unknown"}`,
      `Native capabilities: ${Object.entries(f.nativeCapabilities||{}).map(([k,v])=>`${k} ${v}`).join(", ")||"unknown"}; Toolkit ${f.toolkit?.detected?"detected":"not confirmed"}`
    ];})(),
    `SpicyChat page: ${sanitizeDiagnosticPath(context?.url || "")}`,
    formatMemoryManagerUiStatus(context?.runtimeAvailable ? context?.pageDiagnostics?.memoryManager : null, result[DS_MEMORY_MANAGER_UI_OBSERVATION_KEY]),
    formatNativeMemoryImportResult(result[DS_MEMORY_IMPORT_RESULT_KEY]),
    `Runtime data: ${context?.runtimeAvailable && context?.pageDiagnostics ? "available" : `unavailable — ${context?.runtimeStatus || "runtime-unreachable"}${context?.runtimeError ? ` (${context.runtimeError})` : ""}; runtime counters below are omitted or unavailable`}`,
    ...(context?.probe ? [`Runtime check: ${Number(context.probe.pingsAnswered || 0)}/${Number(context.probe.tabsPinged || 0)} tab pings answered; lightweight runtime ${context.probe.lightRuntimeAnswered ? "answered" : "unavailable"}; full snapshot ${context.probe.snapshotsAnswered ? "answered" : "unavailable"}.` ] : []),
    (() => { const q = context?.probe; return q ? `Runtime probe: ping ${Number(q.pingsAnswered || 0)}/${Number(q.tabsPinged || 0)} replied; current-version ${Number(q.currentVersionPings ?? q.pingsAnswered ?? 0)}; lightweight ${Number(q.lightProbesAnswered || 0)}/${Number(q.lightProbesAttempted || 0)}; snapshots ${Number(q.snapshotsAnswered || 0)}/${Number(q.snapshotsAttempted || 0)}; ${Number(q.tabsFlaggedStale || 0)} stored stale markers (not confirmed failures), ${Number(q.sampledPausedTabs || 0)} sampled paused; ping failures ${Number(q.pingNoReceiver || 0)} no receiver${Number.isInteger(q.staleNoReceiver)?` (${q.staleNoReceiver} update-marked / ${q.unmarkedNoReceiver} unmarked)`:""} / ${Number(q.pingTimeouts || 0)} timeout / ${Number(q.pingMessagingErrors || 0)} messaging error` : "Runtime probe: no result"; })(),
    ...(context?.probe?.staleNoReceiver ? ["Runtime guidance: refresh an idle affected tab manually after updating. Do not reload protected, generating or exporting chats. No receiver is not an intentional suspension observation."] : []),
    ...(runtimeProbeStageLine(context) ? [runtimeProbeStageLine(context)] : []),
    runtimeDiagnosticPhaseLine(context),
    (() => { const p = context?.pageDiagnostics?.diagnosticProtocol; return p ? `Dragon's SpicyChat Diagnostic Extension protocol: v${Number(p.protocolVersion || 1)}; ${p.inspectorConnected ? `paired${p.inspectorVersion ? ` with Inspector ${p.inspectorVersion}` : " with Inspector"}` : "Inspector not currently paired"}; QoL ${p.runState || "unknown"}` : "Dragon's SpicyChat Diagnostic Extension protocol: unavailable with runtime data"; })(),
    `S.AI Toolkit detected: ${result[SAI_TOOLKIT_PRESENCE_KEY]?.detected ? "yes" : "no"}`,
    (() => { const beta = result[SPICYCHAT_BETA_CAPABILITIES_KEY] || {}; const caps = beta.capabilities || {}; const rulebooks = caps.rulebooks && caps.rulebooks !== "unknown" ? `; Rulebooks ${caps.rulebooks}` : ""; return `SpicyChat beta/experimental access: ${beta.detected ? "detected" : "not detected"}; Public Lorebooks ${caps.publicLorebooks || "unknown"}; Story Mode ${caps.storyMode || "unknown"}${rulebooks}`; })(),
    `S.AI compatibility enabled: ${settings.saiToolkitCompatibility ? "yes" : "no"}`,
    Number.isFinite(bytes) ? `chrome.storage.local: ${(bytes / 1024).toFixed(1)} KB` : "chrome.storage.local: unavailable",
    `Backup schema supported: v${BACKUP_FORMAT_VERSION}`,
    (() => {
      const platform = PLATFORM_API?.detectEnvironment?.() || detectSettingsEnvironment();
      const desired = { ...DEFAULT_SETTINGS, ...(loadedSettingsSnapshot || settings) };
      const compatibility = PLATFORM_API?.applyEffectiveSettings?.(desired, DEFAULT_SETTINGS, platform);
      const dormantCount = Object.keys(compatibility?.dormant || {}).length;
      return `QoL device compatibility: ${platform?.label || platform?.platform || "unknown"}; schema v${Number(PLATFORM_API?.schemaVersion || 0) || "unavailable"}; ${dormantCount} saved preference${dormantCount === 1 ? "" : "s"} inactive on this device`;
    })(),
    recoverySnapshotMeta ? `Recovery snapshot: yes (${recoverySnapshotMeta.createdAt ? new Date(recoverySnapshotMeta.createdAt).toISOString() : "details load on demand"}; ${recoverySnapshotMeta.reason})` : "Recovery snapshot: none",
    `Opened: ${countStoreItems(result[OPENED_KEY], "opened")}`,
    `Blocked: ${countStoreItems(result[BLOCKED_BOTS_KEY])}`,
    `Not interested: ${countStoreItems(result[NOT_INTERESTED_KEY])}`,
    `Favorite bots: ${countStoreItems(result[FAVORITE_BOTS_KEY])}`,
    `Favorite creators: ${countStoreItems(result[FAVORITE_CREATORS_KEY], "creator")}`,
    `Followed creators: ${countStoreItems(result[FOLLOWED_CREATORS_KEY], "creator")}`,
    `Later: ${countStoreItems(result[LATER_BOTS_KEY])}`,
    `Bot organization: ${Object.keys(result[BOT_ORGANIZER_KEY]?.meta || {}).length}`,
    `Chat organization: ${Object.keys(normalizeChatOrganization(result[CHAT_ORGANIZER_KEY]).meta).length}`,
    `Bot availability checks: ${largeStorageCount(BOT_AVAILABILITY_KEY)}`,
    `Saved bot copies: ${largeStorageCount(BOT_ARCHIVE_KEY)}`,
    `Tracked Lorebook status: ${largeStorageCount(LOREBOOK_STATUS_KEY)}`,
    `Large-data ${largeStorageBackendLabel()}: ${largeStorageCount(BOT_AVAILABILITY_KEY)} availability records · ${largeStorageCount(BOT_ARCHIVE_KEY)} archive records · ${largeStorageCount(LOREBOOK_STATUS_KEY)} Lorebook status records`,
    `Personas: ${countStoreItems(personas, "persona")}`,
    `Persona organization: ${Object.keys(result[PERSONA_ORG_KEY]?.meta || {}).length}`,
    `OOC presets: ${countStoreItems(result[OOC_TEMPLATES_KEY], "ooc")}`,
    `Generation profiles: ${countStoreItems(result[GENERATION_PROFILES_KEY], "profiles")}`,
    `Smart filter presets: ${normalizeSmartFilterPresets(result[SMART_FILTER_PRESETS_KEY]).length}; pinned: ${normalizeSmartFilterPins(result[SMART_FILTER_PINNED_KEY], result[SMART_FILTER_PRESETS_KEY]).length}`,
    `Editor draft snapshots: ${Object.values(normalizeBotEditorDraftHistory(result[BOT_EDITOR_DRAFT_HISTORY_KEY]).entries).reduce((n, list) => n + list.length, 0)}`,
    ...(() => {
      const values = Object.values(result[CHAT_BOOKMARKS_KEY] || {}).filter(chat => Array.isArray(chat?.entries) && chat.entries.length);
      const total = values.reduce((n, chat) => n + chat.entries.length, 0);
      const live = context?.runtimeAvailable ? context?.pageDiagnostics?.runtimePerformance : null;
      const current = Number(live?.bookmarkCurrentChatCount);
      const currentText = Number.isFinite(current) && current >= 0 && live?.bookmarkCurrentChatCount !== undefined
        ? String(current) : "unavailable (no confirmed current-chat bookmark scope)";
      return [`Message bookmarks: ${total} across ${values.length} chats; current chat: ${currentText}`];
    })(),
    `Configured feature switches: ${configuredFeatures.length} of ${availableFeatureKeys.length} included; active by settings ${enabledFeatures.length}; enabled but inactive ${inactiveFeatures.length}; unsupported on device ${unavailableFeatures.length} (not a live runtime feature count).`,
    `Active setting categories: ${supportFeatureCounts(enabledFeatures)}`,
    ...(supportIncludeFeatureNames() ? [`Active setting names (sharing enabled): ${enabledFeatures.join(", ") || "none"}`, `Inactive enabled setting names: ${inactiveFeatures.join(", ") || "none"}`] : []),
    ...(partialSources.length ? [`Partial diagnostics: ${partialSources.join(", ")} timed out or were unavailable; the rest of this section is still valid.`] : [])
  ];

  const openedLifecycle=await runtimeMessageWithTimeout({type:"DSQ_OPENED_LIFECYCLE_SUMMARY"},1000);
  if(openedLifecycle?.ok){const c=openedLifecycle.counts||{};diagnosticLines.push(`Opened lifecycle (worker session): temporary additions ${Number(c.temporaryAdded||0)}; temporary removals ${Number(c.temporaryRemoved||0)}; promotions ${Number(c.promoted||0)}; preserved-entry updates ${Number(c.preserved||0)}; unresolved promotion requests ${Number(c.unresolved||0)}`);}
  const runtimeLog = Array.isArray(context?.pageDiagnostics?.runtimeLog) ? context.pageDiagnostics.runtimeLog.slice(-60) : [];
  if (runtimeLog.length) {
    const grouped = new Map();
    for (const entry of runtimeLog) {
      const area = String(entry?.area || "runtime").replace(/[^a-z0-9-]/gi, "").slice(0, 32) || "runtime";
      const level = /^(warn|error)$/i.test(entry?.level || "") ? String(entry.level).toLowerCase() : "info";
      const group = `${area}/${level}`;
      grouped.set(group, (grouped.get(group) || 0) + 1);
    }
    diagnosticLines.push(`QoL runtime log: ${runtimeLog.length} events (only category and severity totals, no messages or IDs)`);
    diagnosticLines.push(`  ${[...grouped].map(([label, count]) => `${label} ${count}`).join("; ")}`);
  } else {
    diagnosticLines.push(context?.runtimeAvailable ? "QoL runtime log: no recent entries" : "QoL runtime log: unavailable because no open SpicyChat content runtime responded");
  }

  const tokenFetchDiag = result.cardTokenFetchDiagnosticsV1 && typeof result.cardTokenFetchDiagnosticsV1 === "object" ? result.cardTokenFetchDiagnosticsV1 : null;
  if (tokenFetchDiag) {
    diagnosticLines.push(`Card token fetch: background ${Number(tokenFetchDiag.requests || 0)} requests / ${Number(tokenFetchDiag.successes || 0)} success; MAIN-world ${Number(tokenFetchDiag.mainWorldRequests || 0)} requests / ${Number(tokenFetchDiag.mainWorldSuccesses || 0)} success / ${Number(tokenFetchDiag.mainWorldFailures || 0)} failed (${Object.entries(tokenFetchDiag.mainWorldFailureReasons || {}).map(([k,v])=>k+" "+Number(v||0)).join(", ")||"reason not recorded"}), captured-auth ${Number(tokenFetchDiag.mainWorldCapturedAuth || 0)}; ${Number(tokenFetchDiag.timeouts || 0)} background timeouts; HTTP 401 ${Number(tokenFetchDiag.http401 || 0)}, 403 ${Number(tokenFetchDiag.http403 || 0)}, 404 ${Number(tokenFetchDiag.http404 || 0)}, 429 ${Number(tokenFetchDiag.http429 || 0)}, other ${Number(tokenFetchDiag.httpOther || 0)}; network ${Number(tokenFetchDiag.networkFailures || 0)}; parse ${Number(tokenFetchDiag.parseFailures || 0)}; auth provided ${Number(tokenFetchDiag.authProvided || 0)} / missing ${Number(tokenFetchDiag.authMissing || 0)}; IndexedDB auth ${Number(tokenFetchDiag.indexedDbAuth || 0)}; last ${tokenFetchDiag.lastStatus || "none"}${Number(tokenFetchDiag.lastHttpStatus || 0) ? ` HTTP ${Number(tokenFetchDiag.lastHttpStatus || 0)}` : ""} in ${Number(tokenFetchDiag.lastElapsedMs || 0)} ms`);
  } else {
    diagnosticLines.push("Card token fetch: no background fetch attempts recorded yet");
  }
  {
    const archiveRuntime = context?.pageDiagnostics?.runtimePerformance || {};
  if (context?.runtimeAvailable && (archiveRuntime.pictureRestoreStatus || archiveRuntime.pictureStorageReadFailures || archiveRuntime.pictureStorageWriteFailures || archiveRuntime.pictureStorageVerifiedWrites)) {
    diagnosticLines.push(`Picture recovery: ${archiveRuntime.pictureRestoreStatus || 'not observed'}; reads failed ${Number(archiveRuntime.pictureStorageReadFailures || 0)}; writes failed ${Number(archiveRuntime.pictureStorageWriteFailures || 0)}; verified saves ${Number(archiveRuntime.pictureStorageVerifiedWrites || 0)}`);
  }
    diagnosticLines.push(`Bot archive preservation: ${Number(archiveRuntime.botArchiveSeenQueued || 0)} public observations queued; ${Number(archiveRuntime.botArchiveSeenMerged || 0)} merged in ${Number(archiveRuntime.botArchiveSeenBatches || 0)} batched flushes; ${Number(archiveRuntime.botArchiveSeenUnchanged || 0)} unchanged snapshots skipped; ${Number(archiveRuntime.botArchiveWrites || 0)} archive writes; ${Number(archiveRuntime.ownBotBackupSaves || 0)} own-bot editor saves`);
  }

  const refill = context?.pageDiagnostics?.listingRefill;
  if (refill) {
    diagnosticLines.push(`Listing refill: ${Number(refill.visible || 0)}/${Number(refill.target || settings.autoFillTargetCards || 50)} visible; ${Number(refill.hidden || 0)} hidden; ${Number(refill.pagesLoaded || 0)} helper pages; ${Number(refill.received || 0)} cards received; ${Number(refill.metadataExtracted || 0)} metadata records; ${Number(refill.tagsRestored || 0)} tag rows rebuilt; ${Number(refill.appended || 0)} added; ${Number(refill.duplicates || 0)} duplicates; ${Number(refill.blockedRejected || 0)} blocked rejects (${Number(refill.blockedBotRejected || 0)} explicit bots, ${Number(refill.blockedCreatorRejected || 0)} creators, ${Number(refill.blockedTagRejected || 0)} tags, ${Number(refill.blockedWordRejected || 0)} words); ${Number(refill.languageRejected || 0)} language rejects; ${Number(refill.smartFilterRejected || 0)} Smart Filter rejects; ${Number(refill.helperFailures || 0)} helper failures; ${Number(refill.helperReuses || 0)} helper reuses; ${Number(refill.helperRecoveries || 0)} helper recoveries; ${Number(refill.helperGcClosed || 0)} stale helper tabs closed; last page ${Number(refill.lastPage || 0) || "—"}; ${refill.running ? (refill.stopping ? "stopping" : "running") : (refill.paused ? "paused" : "idle")}${refill.lastError ? `; last error: ${refill.lastError}` : ""}`);
  }

  if (settings.performanceDiagnostics && Array.isArray(context?.pageDiagnostics?.performance)) {
    const perf = context.pageDiagnostics.performance.slice(0, 15);
    diagnosticLines.push(`QoL performance mode: ${context?.pageDiagnostics?.runtimePerformance?.mode || settings.runtimePerformanceMode || "adaptive"}`);
    const runtime = context?.pageDiagnostics?.runtimePerformance || {};
    diagnosticLines.push(`QoL scheduler: plan ${runtime.currentRuntimePlan || "unknown"}; ${Number(runtime.schedules || 0)} schedules; ${Number(runtime.messageLaneRuns || 0)} message-lane runs; ${Number(runtime.messageLaneScheduleCoalesced || 0)} duplicate lane schedules coalesced; ${Number(runtime.messageLaneDirtyRoots || 0)} dirty roots processed; last lane ${Number(runtime.lastMessageLaneDirtyRoots || 0)} roots; ${Number(runtime.historyBatches || 0)} history batches; ${Number(runtime.slowLaneQuietDeferrals || 0)} quiet-gap deferrals; ${Number(runtime.disabledFeatureStepSkips || 0)} disabled-feature steps skipped; ${Number(runtime.routeFeatureStepSkips || 0)} off-route feature steps skipped; ${Number(runtime.buildBundleStepSkips || 0)} omitted-bundle steps skipped; ${Number(runtime.runtimeKernelRuns || 0)} individual feature dispatches (several per pass); ${Number(runtime.runtimePlanCacheHits || 0)} runtime-plan cache hits; ${Number(runtime.mutations || 0)} mutations; ${Number(runtime.chatLocalMutations || 0)} chat-local; ${Number(runtime.qolOnlyMutations || 0)} QoL-only ignored; ${Number(runtime.deferredWhileScrolling || 0)} scroll deferrals; ${Number(runtime.desktopAppGuardDelays || 0)} desktop-app guard delays; ${Number(runtime.quickPanelStateSkips || 0)} unchanged Mini Panel refreshes skipped; ${Number(runtime.quickPanelLayoutSkips || 0)} unchanged Mini Panel layouts skipped; ${Number(runtime.quickPanelUpdateCoalesced || 0)} rapid Mini Panel refreshes coalesced; ${Number(runtime.loadedChatMessages || 0)} loaded messages; history low-impact ${runtime.historyBatchActive ? "active" : "inactive"}`);
    diagnosticLines.push(`Message decoration: ${Number(runtime.messageLaneChunkedPasses || 0)} chunked passes; ${Number(runtime.messageLaneChunkedRoots || 0)} roots in chunks; ${Number(runtime.messageLaneDeferredRoots || 0)} older roots deferred; ${Number(runtime.messageEnhancerIncrementalLanePasses || 0)} lane-only enhancer passes; ${Number(runtime.criticalMessageEnhancerPassesDeferred || 0)} critical full-message passes moved to the incremental lane; Mini Panel render-quiet deferrals ${Number(runtime.quickPanelRenderQuietDeferrals || 0)}`);
    diagnosticLines.push(`Storage write batching: ${Number(runtime.storageWriteRequests || 0)} save requests → ${Number(runtime.storageWriteBatches || 0)} browser writes; ${Number(runtime.storageWriteMergedKeys || 0)} same-key writes merged; ${Number(runtime.storageWriteImmediateFlushes || 0)} immediate flushes`);
    diagnosticLines.push(`Message edit guard: ${Number(runtime.messageEditGuardsStarted || 0)} started; ${Number(runtime.messageEditGuardsSettled || 0)} settled; ${Number(runtime.messageEditMutationSkips || 0)} edit mutations skipped; ${Number(runtime.messageEditLaneSkips || 0)} lane runs skipped; ${Number(runtime.messageEditCriticalSkips || 0)} critical runs skipped`);
    diagnosticLines.push(`Chat header self-repair: ${Number(runtime.chatHeaderRepairRequests || 0)} repair requests; last source ${runtime.lastChatHeaderRepairSource || "none"}`);
    if (context?.pageDiagnostics?.chatLayout) {
      const layout = context.pageDiagnostics.chatLayout;
      diagnosticLines.push(`Chat layout: viewport ${Number(layout.viewport || 0)} px; root ${Number(layout.root || 0)} px; composer host ${Number(layout.composer || 0)} px; title host ${Number(layout.titleHost || 0)} px; title ${Number(layout.title || 0)} px`);
      diagnosticLines.push(`Composer shortcuts: ${layout.shortcutPlacement || "none"}; holder ${Number(layout.shortcutWidth || 0)} px; ${Number(layout.shortcutControls || 0)} controls; textarea right padding ${layout.textareaPaddingRight || "unknown"}; overlap ${layout.shortcutOverlap ? "YES" : "no"}`);
    }
    diagnosticLines.push(`Opened-history persistence: queued ${Number(runtime.openedSaveQueued || 0)}; coalesced ${Number(runtime.openedSaveCoalesced || 0)}; flushes ${Number(runtime.openedSaveFlushes || 0)}; pending ${Number(runtime.openedSavePending || 0)}; last ${Number(runtime.openedSaveLastMs || 0)} ms`);
    diagnosticLines.push(`Saved/opened lane: ${Number(runtime.savedOpenedLaneSchedules || 0)} schedules; ${Number(runtime.savedOpenedLaneRuns || 0)} runs; last source ${runtime.lastSavedOpenedLaneSource || "none"}`);
    const blockBatchRemaining = runtime.blockedBotRefreshPending ? Math.max(0, Math.ceil((Number(runtime.blockedBotRefreshSettleAt || 0) - Date.now()) / 1000)) : 0;
    diagnosticLines.push(`Blocked-bot refresh batching: ${Number(runtime.blockedBotRefreshDeferrals || 0)} deferred single-block changes; ${Number(runtime.blockedBotRefreshFlushes || 0)} settled refreshes; ${runtime.blockedBotRefreshPending ? `pending (${blockBatchRemaining}s remaining)` : "idle"}`);
    diagnosticLines.push(`Listing name sort: ${runtime.listingSortMode || "native"}; ${Number(runtime.listingSortLoadedCards || 0)} loaded cards; ${Number(runtime.listingSortReorders || 0)} DOM reorders; ${Number(runtime.listingSortRevisionSkips || 0)} unchanged-revision scans skipped`);
    diagnosticLines.push(`Notification auto-read: ${Number(runtime.notificationAutoReadAttempts || 0)} attempts; ${Number(runtime.notificationAutoReadClicks || 0)} native clicks; ${Number(runtime.notificationAutoReadSuccesses || 0)} cleared; ${Number(runtime.notificationAutoReadUncleared || 0)} still unread; ${Number(runtime.notificationAutoReadMissingButtons || 0)} missing-button checks; ${Number(runtime.notificationAutoReadFailures || 0)} failures; last source ${runtime.notificationAutoReadLastSource || "none"}`);
    diagnosticLines.push(`Incremental chat work: search ${Number(runtime.chatSearchIncrementalUpdates || 0)} updates / ${Number(runtime.chatSearchFullPasses || 0)} full passes; message actions ${Number(runtime.messageOptionsIncrementalUpdates || 0)}; alternate dialogue ${Number(runtime.alternateDialogueIncrementalUpdates || 0)}; translation ${Number(runtime.translationIncrementalUpdates || 0)}`);
    diagnosticLines.push(`Installed desktop-app performance guard: ${runtime.desktopAppGuardActive ? "active" : "inactive"}`);
    diagnosticLines.push(`Chat visibility: ${Number(runtime.chatUnexpectedEmptyTransitions || 0)} sudden empty transitions; ${Number(runtime.chatUnexpectedEmptyRecovered || 0)} recovered without reload; ${Number(runtime.chatUnexpectedEmptyUnresolved || 0)} still empty after checks; last before ${Number(runtime.chatUnexpectedEmptyLastBefore || 0)} messages; last empty ${Number(runtime.chatUnexpectedEmptyLastAt || 0) ? new Date(Number(runtime.chatUnexpectedEmptyLastAt)).toISOString() : "none"}; last recovery ${Number(runtime.chatUnexpectedEmptyLastRecoveryMs || 0)} ms; visibility ${runtime.chatUnexpectedEmptyLastVisibility || "unknown"}; generation ${runtime.chatUnexpectedEmptyLastGeneration || "unknown"}`);
    { const v = context?.pageDiagnostics?.runtimeContext?.chatVisibility;
      if (v) diagnosticLines.push(formatChatVisibilityStatus(v));
      const n=context?.pageDiagnostics?.runtimeContext?.nonChatVisibility;
      if(n){const dims=Object.entries(n.nodes||{}).map(([k,x])=>`${k}: ${x?`${x.width}×${x.height} (${x.display}, ${x.visibility}, opacity ${x.opacity})`:"missing"}`).join("; "); diagnosticLines.push(`Non-chat page layout: ${dims}; meaningful content ${n.meaningful?"yes":"no"}; suspicious ${n.suspicious?"yes":"no"}; last sustained warning ${n.recent?.at?new Date(n.recent.at).toISOString():"none"}. Layout evidence does not prove renderer failure.`);}
    }
    diagnosticLines.push(`Message cache: ${Number(runtime.messageCacheHits || 0)} hits; ${Number(runtime.messageCacheMisses || 0)} misses; ${Number(runtime.messageCacheInvalidations || 0)} actual invalidations; ${Number(runtime.messageCacheInvalidationRequests || 0)} requests; ${Number(runtime.messageCacheInvalidationDeduped || 0)} duplicate invalidations avoided; ${Number(runtime.messageCacheNonTextSkips || 0)} non-text message mutations kept cached; ${Number(runtime.messageCacheFingerprintSkips || 0)} unchanged-text invalidations skipped`);
    if (Number(runtime.longTasks || 0)) diagnosticLines.push(`Browser long tasks: ${Number(runtime.longTasks || 0)}; last ${Number(runtime.lastLongTaskMs || 0)} ms; max ${Number(runtime.maxLongTaskMs || 0)} ms; QoL-overlap ${Number(runtime.longTasksWithQolOverlap || 0)}; no-QoL-overlap ${Number(runtime.longTasksWithoutQolOverlap || 0)}; last overlap ${runtime.lastLongTaskOverlap || "none"}`);
    const listingLongTaskLine = listingLongTaskReportLine(runtime, sanitizeDiagnosticPath(context?.url || ""));
    if (listingLongTaskLine) diagnosticLines.push(listingLongTaskLine);
    diagnosticLines.push(`Slow native click events: ${Number(runtime.nativeSlowClickSamples || 0)}; worst input delay ${Number(runtime.nativeWorstInputDelayMs || 0)} ms; worst click duration ${Number(runtime.nativeWorstClickMs || 0)} ms; last category ${runtime.nativeLastSlowClickCategory || "none"}`);
    diagnosticLines.push(`QoL performance entries: ${perf.length}`);
    perf.forEach(entry => diagnosticLines.push(`  ${entry.name}: ${entry.calls} calls, avg ${entry.averageMs} ms, max ${entry.maxMs} ms, last ${entry.lastMs || 0} ms, total ${entry.totalMs} ms`));
  }
  if (context?.pageDiagnostics?.androidEnvironment) {
    const env = context.pageDiagnostics.androidEnvironment;
    diagnosticLines.push(`Android detected: ${env.android ? "yes" : "no"}; WebView detected: ${env.webview ? "yes" : "no"}; installed/standalone app: ${env.installedApp ? `yes (${env.displayMode || "standalone"})` : "no"}; Firefox-family: ${env.firefox || env.waterfox ? "yes" : "no"}; Opera: ${env.opera ? "yes" : "no"}`);
  }
  const text = sanitizeSupportReportText(diagnosticLines.join("\n"));
  if (returnOnly) return text;

  try {
    await navigator.clipboard.writeText(text);
    if (status) status.textContent = "Copied. No chat text or saved private content was included.";
  } catch {
    const box = $("settingsJson");
    if (box) {
      box.value = text;
      setActiveTab("data");
      box.focus();
      box.select();
    }
    if (status) status.textContent = "Clipboard access failed, so the diagnostic text was placed in Data / Backup instead.";
  }
  return text;
}

async function downloadDiagnostics() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Building diagnostic info for download...";
  try {
    const text = await copyDiagnostics({ returnOnly: true });
    return downloadSupportText(text, supportReportFilename("diagnostics"), "Diagnostic info downloaded. No chat text was included.");
  } catch (error) {
    if (status) status.textContent = `Could not build diagnostic info: ${error?.message || String(error || "unknown error")}`;
    return false;
  }
}

function formatChatVisibilityStatus(v) {
  if (!v) return "Current chat DOM: unavailable";
  const mounted = Number(v.mounted || 0);
  const checked = Number(v.inspected || 0);
  const hidden = Number(v.hidden || 0);
  const folded = Number(v.qolFolded || 0);
  const details = [
    `${Number(v.cssHidden || 0)} CSS-hidden`,
    `${Number(v.zeroLayout || 0)} no-size`,
    `${Number(v.transparent || 0)} transparent`,
    `${folded} intentionally folded by QoL`
  ];
  const source = v.hiddenSource;
  const sourceText = source ? `; first hidden element ${source.tag || "element"} (${source.property || source.cause || "unknown"}, ${Number(source.ancestorDepth || 0)} levels above message); source ${source.sourceHint || "unknown"}; rule ${source.selectorHint || "unknown"}${source.qolHideReason ? `; QoL hide reason ${source.qolHideReason}` : ""}${Array.isArray(source.classes) && source.classes.length ? `; classes ${source.classes.join(", ")}` : ""}` : "";
  const last = v.recentForegroundEvent;
  const historyText = last ? `; foreground visibility alerts ${Number(last.count || 0)}; latest ${new Date(Number(last.lastAt || 0)).toISOString()} during ${last.trigger || "unknown"} (generation ${last.generation || "unknown"}), ${Number(last.mounted || 0)} mounted, ${Number(last.hidden || 0)}/${Number(last.inspected || 0)} hidden; latest style ${last.hiddenSource?.property || "unknown"} from ${last.hiddenSource?.sourceHint || "unknown"}, rule ${last.hiddenSource?.selectorHint || "unknown"}; QoL display features enabled: ${Array.isArray(last.activeQolDisplayFeatures) && last.activeQolDisplayFeatures.length ? last.activeQolDisplayFeatures.join(", ") : "none"}` : "; no sustained foreground hide captured";
  return `Current chat DOM: ${mounted} mounted; ${hidden}/${checked} recent messages not rendered (${details.join(", ")}); source tab ${v.sourceTabVisible === false ? "in background" : v.sourceTabVisible === true ? "visible" : "visibility unknown"}; chat performance CSS ${v.performanceMode ? "on" : "off"}; composer present ${v.composerPresent ? "yes" : "no"}${sourceText}${historyText}. This checks layout only, not whether chat text was deleted.`;
}

function performanceWarningLines(context, settings) {
  const lines = [];
  const runtime = context?.pageDiagnostics?.runtimePerformance || {};
  const perf = Array.isArray(context?.pageDiagnostics?.performance) ? context.pageDiagnostics.performance : [];
  for (const entry of perf.slice(0, 20)) {
    const max = Number(entry?.maxMs || 0);
    if (max >= 5000) lines.push(`CRITICAL wall-time spike: ${entry.name} max ${max} ms (may include async waiting; compare browser long tasks).`);
    else if (max >= 1000) lines.push(`Large wall-time spike: ${entry.name} max ${max} ms (may include waiting).`);
    else if (max >= 250) lines.push(`Slow QoL step: ${entry.name} max ${max} ms wall time.`);
  }
  const visibility = context?.pageDiagnostics?.runtimeContext?.chatVisibility;
  if (visibility?.recentForegroundEvent?.lastAt) {
    const event = visibility.recentForegroundEvent;
    lines.push(`Chat display warning: QoL saw ${Number(event.hidden || 0)} of ${Number(event.inspected || 0)} sampled message containers hidden in a foreground chat during ${event.trigger || "unknown"}. The messages were still mounted. Cause is not established; inspect the Current chat DOM line for CSS clues.`);
  }
  if (visibility && Number(visibility.inspected || 0) >= 2 &&
      Number(visibility.hidden || 0) === Number(visibility.inspected || 0) &&
      Number(visibility.qolFolded || 0) === 0) {
    lines.push(`Possible hidden-chat UI: all ${Number(visibility.inspected)} recent message roots are present but not rendered; ${Number(visibility.cssHidden || 0)} CSS-hidden, ${Number(visibility.zeroLayout || 0)} no-size, ${Number(visibility.transparent || 0)} transparent. ${visibility.sourceTabVisible === false ? "The source chat tab was in the background when checked, so this alone cannot confirm a visible-page failure." : "The source chat tab was visible when checked."} This does not prove messages were deleted or that QoL caused it.`);
  }
  const window = context?.pageDiagnostics?.runtimeContext?.observedLongTaskWindow;
  if (window && (Number(window.count30s) >= 30 || Number(window.totalMs30s) >= 1500)) lines.push(`Sustained browser main-thread load: ${Number(window.count30s)} observed long tasks / ${Number(window.totalMs30s)} ms in the last 30 seconds. This is browser work, not QoL CPU attribution.`);
  if (Number(runtime.longTaskTotalMs || 0) >= 10000) lines.push(`Cumulative browser long-task time: ${Number(runtime.longTaskTotalMs).toFixed(0)} ms across the sampled runtime (not a rate or QoL attribution).`);
  const invalidations = Number(runtime.messageCacheInvalidations || 0);
  const requests = Number(runtime.messageCacheInvalidationRequests || 0);
  if (requests >= 500 && invalidations / Math.max(1, requests) > 0.8) lines.push(`High message-cache churn: ${invalidations}/${requests} invalidation requests caused real invalidations.`);
  if (Number(runtime.maxLongTaskMs || 0) >= 250) {
    const overlapMax = Number(runtime.maxLongTaskWithQolOverlapMs || 0);
    const noOverlapMax = Number(runtime.maxLongTaskWithoutQolOverlapMs || 0);
    if (noOverlapMax >= 250 && noOverlapMax >= overlapMax) lines.push(`Browser main-thread stall observed: max ${noOverlapMax} ms with no timed QoL step overlapping it.`);
    else if (overlapMax >= 250) lines.push(`Browser main-thread stall observed: max ${overlapMax} ms while a QoL step was active (${runtime.lastLongTaskOverlap || "overlap source unavailable"}).`);
    else lines.push(`Browser main-thread stall observed: max long task ${Number(runtime.maxLongTaskMs || 0)} ms.`);
  }
  if (Number(runtime.loadedChatMessages || 0) >= Number(settings.largeChatPerformanceThreshold || 300) && !settings.autoPerformanceLargeChats) lines.push(`Large chat detected (${Number(runtime.loadedChatMessages || 0)} messages) while automatic large-chat performance mode is off.`);
  return lines;
}

async function copyPerformanceReport({ returnOnly = false } = {}) {
  const status = $("diagnosticsStatus");
  if (status && !returnOnly) status.textContent = "Building performance report...";
  const [stored, context, liveTabValue] = await Promise.all([
    storageGet(["settings", "cardTokenFetchDiagnosticsV1", AUTO_AFK_STATUS_KEY]),
    runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, supportDiagnosticRuntimeTimeoutMs()),
    runtimeMessageWithTimeout({ type: "DS_GET_SPICYCHAT_TAB_SUMMARY" }, 1500)
  ]);
  const liveTabSummary = liveTabValue?.ok && liveTabValue.summary && typeof liveTabValue.summary === "object" ? liveTabValue.summary : null;
  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  const manifest = chrome.runtime.getManifest?.() || {};
  const runtimeAvailable = !!(context?.runtimeAvailable && context?.pageDiagnostics);
  const runtime = context?.pageDiagnostics?.runtimePerformance || {};
  const perf = Array.isArray(context?.pageDiagnostics?.performance) ? context.pageDiagnostics.performance.slice(0, 20) : [];
  const env = context?.pageDiagnostics?.androidEnvironment || detectSettingsEnvironment();
  const warnings = runtimeAvailable ? performanceWarningLines(context, settings)
    : [`QoL runtime snapshot unavailable (${context?.runtimeStatus || "diagnostic-request-timeout"}). Page counters are unavailable, not zero measurements. ${context?.runtimeError || "Retry after reloading the affected SpicyChat tab."}`];
  const sampleContext = context?.pageDiagnostics?.runtimeContext || {};
  const backgroundSample = runtimeAvailable && sampleContext.visibilityState === "hidden";
  const sampledPath = String(context?.url || "").replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/, 1)[0];
  const offChatSample = runtimeAvailable && !/^\/chat\//.test(sampledPath);
  const sampleScope = !runtimeAvailable ? "No content runtime available; only Settings measurements were collected."
    : backgroundSample ? "Background tab: current activity and zero Long Task samples cannot describe responsiveness in a visible chat."
    : offChatSample ? "Not a chat page: message counters and chat latency were not measured here."
    : "Visible chat or page sample; measurements reflect this tab, not all open SpicyChat tabs.";
  const readAvg = OPTIONS_PERFORMANCE.storageReads ? OPTIONS_PERFORMANCE.storageReadTotalMs / OPTIONS_PERFORMANCE.storageReads : 0;
  const writeAvg = OPTIONS_PERFORMANCE.storageWrites ? OPTIONS_PERFORMANCE.storageWriteTotalMs / OPTIONS_PERFORMANCE.storageWrites : 0;
  let lines = [
    "SpicyChat QoL performance report",
    `Generated: ${new Date().toISOString()}`,
    `Version: ${displayReleaseVersion(manifest.version || "unknown")}`,
    `Browser: ${navigator.userAgent}`,
    `Platform: ${navigator.platform || "unknown"}`,
    (() => { const p = context?.pageDiagnostics?.buildProfile; return context?.runtimeAvailable && context?.pageDiagnostics ? `Build profile: ${p?.label || p?.id || "Full"}; bundles ${(p?.bundles || []).join(", ") || "unknown"}` : "Build profile: unavailable with runtime data"; })(),
    ...(() => { const f=context?.pageDiagnostics?.featureRuntime;if(!context?.runtimeAvailable||!f)return [];return [
      `Feature runtime (${f.coverage}): ${f.buildType}; source ${f.sourceRevision||"unknown"}; catalogue ${f.catalogueVersion||"unknown"}; recipe ${f.recipeSchemaVersion??"unknown"}`,
      `Installed features: ${f.installedFeatureIds?.join(", ")||"unknown"}`,
      `Explicit selection: ${f.explicitFeatureIds?.join(", ")??"unknown"}; required dependencies: ${f.requiredFeatureIds?.join(", ")??"unknown"}`,
      `Audited features: ${(f.features||[]).map(x=>`${x.id}: ${x.status}`).join("; ")}`,
      `Enabled audited features: ${f.enabledAuditedFeatureIds?.join(", ")||"none observed"}; active lifecycle steps: ${f.lifecycleActiveSteps?.join(", ")||"none observed"}`,
      `Audited resources: ${(f.features||[]).filter(x=>x.runtime).map(x=>`${x.id}: ${Object.entries(x.runtime).map(([k,v])=>`${k}=${v===true?"yes":v===false?"no":"unknown"}`).join(", ")}`).join("; ")||"unavailable"}`,
      `Loaded optional modules: ${f.loadedModules?.join(", ")||"none observed"}`,
      `Deferred optional modules: ${f.deferredModules?.join(", ")||"none observed"}; reason ${f.deferReason||"none observed"}`,
      `Pending / failed optional modules: ${f.pendingModules?.join(", ")||"none"} / ${f.failedModules?.join(", ")||"none"}`,
      `Missing audited dependencies: ${(f.missingDependencies||[]).map(x=>`${x.feature} needs ${x.dependency}`).join(", ")||"none observed"}`,
      `Runtime suspension: tab ${f.suspension?.tabPaused?"paused":"not paused"}; adaptive phase ${f.suspension?.adaptivePhase??"unknown"}; foreground ${f.suspension?.foregroundUnavailable?"unavailable":"not suspended"}; adaptive ${f.suspension?.adaptiveConfigured===true?"enabled":f.suspension?.adaptiveConfigured===false?"disabled":"unknown"}; hidden pause ${f.suspension?.hiddenPauseConfigured===true?"enabled":f.suspension?.hiddenPauseConfigured===false?"disabled":"unknown"}; eligibility ${f.suspension?.adaptiveEligibility||"unknown"}`,
      `Native capabilities: ${Object.entries(f.nativeCapabilities||{}).map(([k,v])=>`${k} ${v}`).join(", ")||"unknown"}; Toolkit ${f.toolkit?.detected?"detected":"not confirmed"}`
    ];})(),
    `SpicyChat page: ${sanitizeDiagnosticPath(context?.url || "")}`,
    `Runtime data: ${runtimeAvailable ? "available" : `unavailable — ${context?.runtimeStatus || "snapshot-request-timeout"}; Options-page measurements below are still valid`}`,
    (() => { const q = context?.probe; return q ? `Runtime probe: ${Number(q.tabsPinged || 0)}/${Number(q.tabsFound || 0)} tabs pinged; ${Number(q.pingsAnswered || 0)} replies, ${Number(q.currentVersionPings ?? q.pingsAnswered ?? 0)} current-version; ${Number(q.lightProbesAnswered || 0)}/${Number(q.lightProbesAttempted || 0)} lightweight; ${Number(q.snapshotsAnswered || 0)}/${Number(q.snapshotsAttempted || 0)} full snapshots; ${Number(q.tabsFlaggedStale || 0)} stored stale markers (not confirmed failures); ${Number(q.tabsDiscarded || 0)} discarded, ${Number(q.tabsLoading || 0)} loading, ${Number(q.tabsNoPingReply || 0)} no reply (not proof of failure); ping failures ${Number(q.pingNoReceiver || 0)} no receiver${Number.isInteger(q.staleNoReceiver)?` (${q.staleNoReceiver} update-marked / ${q.unmarkedNoReceiver} unmarked)`:""} / ${Number(q.pingTimeouts || 0)} timeout / ${Number(q.pingMessagingErrors || 0)} messaging error` : "Runtime probe: no results received"; })(),
    ...(context?.probe?.staleNoReceiver ? ["Runtime guidance: refresh an idle affected tab manually after updating. Do not reload protected, generating or exporting chats. No receiver is not an intentional suspension observation."] : []),
    ...(runtimeProbeStageLine(context) ? [runtimeProbeStageLine(context)] : []),
    runtimeDiagnosticPhaseLine(context),
    ...(runtimeAvailable && listingLongTaskReportLine(runtime, sampledPath) ? [listingLongTaskReportLine(runtime, sampledPath)] : []),
    `Sample scope: ${sampleScope}`,
    (() => { const p = context?.pageDiagnostics?.diagnosticProtocol; return p ? `Dragon's SpicyChat Diagnostic Extension protocol: v${Number(p.protocolVersion || 1)}; ${p.inspectorConnected ? `paired${p.inspectorVersion ? ` with Inspector ${p.inspectorVersion}` : " with Inspector"}` : "Inspector not currently paired"}; QoL ${p.runState || "unknown"}; operation markers ${Number(p.counters?.operationsStarted || 0)}/${Number(p.counters?.operationsEnded || 0)}; network markers ${Number(p.counters?.networkStarted || 0)}/${Number(p.counters?.networkEnded || 0)}` : "Dragon's SpicyChat Diagnostic Extension protocol: unavailable"; })(),
    `Environment: Android ${env.android ? "yes" : "no"}; WebView ${env.webview ? "yes" : "no"}; installed/standalone ${env.installedApp ? `yes (${env.displayMode || "standalone"})` : "no"}; Firefox-family ${env.firefox || env.waterfox ? "yes" : "no"}; Opera ${env.opera ? "yes" : "no"}`,
    (() => { const d = stored.cardTokenFetchDiagnosticsV1 || {}; return `Card token fetch: background ${Number(d.requests || 0)}/${Number(d.successes || 0)} success; MAIN ${Number(d.mainWorldRequests || 0)}/${Number(d.mainWorldSuccesses || 0)} success / ${Number(d.mainWorldFailures || 0)} failed (${Object.entries(d.mainWorldFailureReasons || {}).map(([k,v])=>k+" "+Number(v||0)).join(", ")||"reason not recorded"}), captured-auth ${Number(d.mainWorldCapturedAuth || 0)}; timeouts ${Number(d.timeouts || 0)}; 401 ${Number(d.http401 || 0)}; 403 ${Number(d.http403 || 0)}; 429 ${Number(d.http429 || 0)}; network ${Number(d.networkFailures || 0)}; auth missing ${Number(d.authMissing || 0)}; IndexedDB auth ${Number(d.indexedDbAuth || 0)}; last ${d.lastStatus || "none"} ${Number(d.lastElapsedMs || 0)} ms`; })(),
    `Bot archive preservation: ${Number(runtime.botArchiveSeenQueued || 0)} public observations queued; ${Number(runtime.botArchiveSeenMerged || 0)} merged in ${Number(runtime.botArchiveSeenBatches || 0)} batches; ${Number(runtime.botArchiveSeenUnchanged || 0)} unchanged snapshots skipped; ${Number(runtime.botArchiveWrites || 0)} archive writes; ${Number(runtime.ownBotBackupSaves || 0)} own-bot editor saves`,
    `Performance mode: configured ${settings.runtimePerformanceMode || "adaptive"}; effective ${runtime.mode || settings.runtimePerformanceMode || "adaptive"}`,
    (() => { const c = context?.pageDiagnostics?.runtimeContext || {}; return `Runtime context: visibility ${c.visibilityState || "unknown"}; focus ${c.focused == null ? "unknown" : (c.focused ? "yes" : "no")}; mounted ${Number(c.mountedMessages || runtime.loadedChatMessages || 0)}; DOM ${Number(c.domNodes || 0)}; heap ${Number(c.heapBytes || 0) ? `${Math.round(Number(c.heapBytes) / 1048576)} MB` : "n/a"}; Long Task 10s ${Number(c.recentLongTaskMs10s || 0)} ms; 30s ${Number(c.recentLongTaskMs30s || 0)} ms`; })(),
    `Performance controls: large-chat auto ${settings.autoPerformanceLargeChats ? "on" : "off"} @ ${Number(settings.largeChatPerformanceThreshold || 300)} messages; defer while typing ${settings.deferQolWhileTyping ? "on" : "off"}; edit quieting ${settings.pauseQolWhileMessageEditing !== false ? "on" : "off"}; hidden-tab pause ${settings.pauseQolInHiddenTabs ? "on" : "off"}; desktop-app guard ${settings.desktopAppPerformanceGuard !== false ? "on" : "off"}; disabled-feature deep sleep always on; reduced QoL animations ${settings.reduceQolAnimations ? "on" : "off"}`,
    (() => { const a = liveTabSummary || stored[AUTO_AFK_STATUS_KEY] || {}; const source = liveTabSummary ? "live" : (a.at ? "last scan" : "unavailable"); return `SpicyChat tabs (${source}): ${Number(a.totalSpicyTabs || 0)} total; ${Number(a.loadedNormal || 0)} normal loaded; ${Number(a.discardedNormal || 0)} normal unloaded; ${Number(a.workerTabs || 0)} workers (${Number(a.loadedWorkers || 0)} loaded); PC protection ${settings.lowMemoryProtectionEnabled ? `on, limit ${Math.min(20, Math.max(1, Number(settings.maxAwakeSpicyTabs) || 3))}` : "off"}`; })(),
    `Loaded chat messages: ${Number(runtime.loadedChatMessages || 0)}`,
    `Chat visibility: ${Number(runtime.chatUnexpectedEmptyTransitions || 0)} sudden empty transitions; ${Number(runtime.chatUnexpectedEmptyRecovered || 0)} recovered without reload; ${Number(runtime.chatUnexpectedEmptyUnresolved || 0)} still empty after checks; last before ${Number(runtime.chatUnexpectedEmptyLastBefore || 0)} messages; ${Number(runtime.preventedChatContainerHides || 0)} unsafe QoL hides prevented`,
    (() => { const v = context?.pageDiagnostics?.runtimeContext?.chatVisibility; return formatChatVisibilityStatus(v); })(),
    ...((settings.performanceDiagnostics && Array.isArray(context?.pageDiagnostics?.slowFeatureSamples))
      ? context.pageDiagnostics.slowFeatureSamples.slice(-30).map(item => `Slow QoL step: ${String(item.feature || "unknown").slice(0,90)} ${Number(item.durationMs || 0).toFixed(1)} ms on ${String(item.route || "").slice(0,90)} (${new Date(Number(item.at || Date.now())).toISOString()})`)
      : []),
    `Scheduler: plan ${runtime.currentRuntimePlan || "unknown"}; ${Number(runtime.schedules || 0)} scheduling requests (not completed passes); ${Number(runtime.messageLaneSchedules || 0)} message-lane schedule requests; ${Number(runtime.messageLaneScheduleCoalesced || 0)} duplicate requests coalesced; ${Number(runtime.messageLaneRuns || 0)} runs; ${Number(runtime.messageLaneDirtyRoots || 0)} dirty roots; ${Number(runtime.disabledFeatureStepSkips || 0)} disabled-feature steps skipped; ${Number(runtime.routeFeatureStepSkips || 0)} off-route feature steps skipped; ${Number(runtime.buildBundleStepSkips || 0)} omitted-bundle steps skipped; ${Number(runtime.runtimeKernelRuns || 0)} kernel-dispatched feature runs; ${Number(runtime.runtimePlanCacheHits || 0)} runtime-plan cache hits; ${Number(runtime.typingDeferrals || 0)} typing deferrals; ${Number(runtime.deferredWhileScrolling || 0)} scroll deferrals; ${Number(runtime.desktopAppGuardDelays || 0)} installed-app delays; ${Number(runtime.quickPanelStateSkips || 0)} unchanged Mini Panel refreshes skipped; ${Number(runtime.quickPanelLayoutSkips || 0)} unchanged Mini Panel layouts skipped; ${Number(runtime.quickPanelUpdateCoalesced || 0)} rapid Mini Panel refreshes coalesced`,
    ...(runtimeAvailable ? [`Adaptive workload: optional listing grants ${Number(runtime.optionalListingAdmissionGrants || 0)}; bypasses ${Number(runtime.optionalListingAdmissionBypasses || 0)}; admission wait ${Number(runtime.optionalListingAdmissionWaitMs || 0)} ms wall; shared chat-list collections ${Number(runtime.chatListSharedRowCollections || 0)}; cosmetic lookup rebuild skips ${Number(runtime.cosmeticSettingLookupRebuildSkips || 0)}; detached media references ${Number(runtime.adaptiveLifecycleReleasedMediaEntries || 0)}; obsolete message-root references ${Number(runtime.obsoleteMessageRootReferencesReleased || 0)} (not bytes); observed generation starts/ends ${Number(runtime.adaptiveGenerationObservedStarts || 0)}/${Number(runtime.adaptiveGenerationObservedEnds || 0)} (not complete activity); async local confirmations ${Number(runtime.localAsyncConfirmations || 0)}, wait ${Number(runtime.localAsyncConfirmationWaitMs || 0)} ms wall.`] : []),
    ...(runtimeAvailable ? [`Adaptive tab lifecycle: ${settings.adaptiveTabLifecycle ? "enabled" : "disabled"}; pace ${["fast", "balanced", "gentle"].includes(settings.adaptiveTabLifecyclePace) ? settings.adaptiveTabLifecyclePace : "balanced"}; phase ${["off/exempt", "visible", "background", "idle", "deep idle"][Number(runtime.adaptiveLifecyclePhase || 0)] || "unknown"}; ${Number(runtime.adaptiveLifecycleTransitions || 0)} transitions; hidden slow requests deferred ${Number(runtime.hiddenSlowSchedulesDeferred || 0)}; cancelled slow timers ${Number(runtime.hiddenSlowTimersCancelled || 0)}; paused message requests deferred ${Number(runtime.hiddenMessageLaneDeferrals || 0)}; Mini Panel refreshes deferred ${Number(runtime.adaptiveLifecyclePanelDeferrals || 0)}; ${Number(runtime.adaptiveLifecycleCacheReleases || 0)} listing cache releases (${Number(runtime.adaptiveLifecycleReleasedCardEntries || 0)} card entries / ${Number(runtime.adaptiveLifecycleReleasedRowEntries || 0)} row entries, not bytes); ${Number(runtime.adaptiveLifecycleProtectionBypasses || 0)} protection bypasses; ${Number(runtime.adaptiveLifecycleReleaseBypasses || 0)} unsafe release skips; last settled visible wake dispatch ${Number(runtime.adaptiveLifecycleLastResumeDispatchWallMs || 0)} ms wall, ${Number(runtime.adaptiveLifecycleResumeDispatchSamples || 0)} samples (not full render time).`] : []),
    `Android QoL pacing: ${env.android ? "active" : "not Android"}; ${Number(runtime.androidMessageLaneDeferrals || 0)} delayed message updates; ${Number(runtime.androidRuntimeDeferrals || 0)} delayed maintenance passes; ${Number(runtime.androidPostStallQuietWindows || 0)} post-stall quiet windows (last observed ${Number(runtime.androidPostStallLastMs || 0)} ms). These counts are scheduling changes, not proof of the stall cause.`,
    `Message decoration: ${Number(runtime.messageLaneChunkedPasses || 0)} chunked passes; ${Number(runtime.messageLaneChunkedRoots || 0)} roots processed in chunks; ${Number(runtime.messageLaneDeferredRoots || 0)} older roots deferred; ${Number(runtime.messageEnhancerIncrementalLanePasses || 0)} lane-only enhancer passes; ${Number(runtime.criticalMessageEnhancerPassesDeferred || 0)} critical full-message passes deferred; Mini Panel render-quiet deferrals ${Number(runtime.quickPanelRenderQuietDeferrals || 0)}`,
    ...(runtimeAvailable ? [
      `Message remount guard: ${Number(runtime.messageDetachedMutationSkips || 0)} detached mutation nodes excluded from text-cache work; ${Number(runtime.messageMutationTextRoots || 0)} text-changed roots vs ${Number(runtime.messageMutationNonTextRoots || 0)} other message-root changes; ${Number(runtime.messageCacheDetachedSkips || 0)} detached invalidations skipped (sampled tab only)`,
      `Rulebook Explore QoL work: ${Number(runtime.rulebookExploreScans || 0)} scans / ${Number(runtime.rulebookExploreCardsChecked || 0)} cards checked; ${Number(runtime.rulebookExploreUnchangedPassesSkipped || 0)} unchanged passes skipped; worst scan ${Number(runtime.rulebookExploreWorstScanMs || 0)} ms (sampled tab only)`
    ] : []),
    `Storage write batching: ${Number(runtime.storageWriteRequests || 0)} save requests → ${Number(runtime.storageWriteBatches || 0)} browser writes; ${Number(runtime.storageWriteMergedKeys || 0)} same-key writes merged; ${Number(runtime.storageWriteImmediateFlushes || 0)} immediate flushes`,
    `Generation metadata storage (sampled tab, attempts not unique messages): ${Object.hasOwn(runtime,"generationMetadataWriteAttempts") ? `${runtime.generationMetadataWriteAttempts} completed attempts; ${runtime.generationMetadataSubmitted ?? "not measured"} submitted rows; ${runtime.generationMetadataRetained ?? "not measured"} retained display rows; ${runtime.generationMetadataLedgerSaved ?? "not measured"} ledger acknowledgements; ${runtime.generationMetadataLedgerAdded ?? "not measured"} new ledger rows; ${runtime.generationMetadataSaveFailures ?? 0} failed attempts; ${runtime.generationMetadataCacheWriteFailures ?? "not measured"} display-cache write failures; ${runtime.generationMetadataTerminalFailures ?? "not measured"} terminal failures; ${runtime.generationMetadataQueueWaitMs ?? "not measured"} ms background queue; ${runtime.generationMetadataCacheReadMs ?? "not measured"} ms cache read; ${runtime.generationMetadataLedgerMs ?? "not measured"} ms ledger; ${runtime.generationMetadataMergeMs ?? "not measured"} ms merge; ${runtime.generationMetadataCacheWriteMs ?? "not measured"} ms cache write` : "no measurements available"}.`,
    `Mutations: ${Number(runtime.mutations || 0)} total in ${Number(runtime.observerBatches || 0)} observer batches; ${Number(runtime.chatLocalMutations || 0)} chat-local; ${Number(runtime.composerOnlyMutationSkips || 0)} composer-only skipped; ${Number(runtime.qolOnlyMutations || 0)} QoL-owned ignored (${Number(runtime.observerQolOnlyBatches || 0)} pure + ${Number(runtime.observerMixedQolBatches || 0)} mixed batches)`,
    `Message edit guard: ${Number(runtime.messageEditGuardsStarted || 0)} started; ${Number(runtime.messageEditGuardsSettled || 0)} settled; ${Number(runtime.messageEditMutationSkips || 0)} edit mutations skipped; ${Number(runtime.messageEditLaneSkips || 0)} lane runs skipped; ${Number(runtime.messageEditCriticalSkips || 0)} critical runs skipped`,
    `Chat header self-repair: ${Number(runtime.chatHeaderRepairRequests || 0)} repair requests; last source ${runtime.lastChatHeaderRepairSource || "none"}`,
    ...(context?.pageDiagnostics?.chatLayout ? [
      `Chat layout: viewport ${Number(context.pageDiagnostics.chatLayout.viewport || 0)} px; root ${Number(context.pageDiagnostics.chatLayout.root || 0)} px; composer host ${Number(context.pageDiagnostics.chatLayout.composer || 0)} px; title host ${Number(context.pageDiagnostics.chatLayout.titleHost || 0)} px; title ${Number(context.pageDiagnostics.chatLayout.title || 0)} px`,
      `Composer shortcuts: ${context.pageDiagnostics.chatLayout.shortcutPlacement || "none"}; holder ${Number(context.pageDiagnostics.chatLayout.shortcutWidth || 0)} px; ${Number(context.pageDiagnostics.chatLayout.shortcutControls || 0)} controls; textarea right padding ${context.pageDiagnostics.chatLayout.textareaPaddingRight || "unknown"}; overlap ${context.pageDiagnostics.chatLayout.shortcutOverlap ? "YES" : "no"}`
    ] : []),
    `Opened-history persistence: queued ${Number(runtime.openedSaveQueued || 0)}; coalesced ${Number(runtime.openedSaveCoalesced || 0)}; flushes ${Number(runtime.openedSaveFlushes || 0)}; pending ${Number(runtime.openedSavePending || 0)}; last ${Number(runtime.openedSaveLastMs || 0)} ms`,
    `Auto-AFK: ${settings.autoAfkEnabled ? "on" : "off"}; ${Math.min(43200, Math.max(15, Number(settings.autoAfkMinutes) || 240))} min; action ${settings.autoAfkAction === "close" ? "close" : "discard"}; scopes ${(() => { const scopes = [settings.autoAfkChats !== false ? "chats" : "", settings.autoAfkHome ? "home" : "", settings.autoAfkProfiles ? "profiles" : ""].filter(Boolean); return scopes.length ? scopes.join(", ") : (settings.autoAfkEnabled ? "chats (legacy fallback)" : "none"); })()}; low-memory ${settings.lowMemoryProtectionEnabled ? `on @ ${Math.min(20, Math.max(1, Number(settings.maxAwakeSpicyTabs) || 3))} awake tabs` : "off"}`,
    `Disabled-feature deep sleep: always on; ${Number(runtime.disabledFeatureStepSkips || 0)} scheduler steps skipped`,
    `Saved/opened lane: ${Number(runtime.savedOpenedLaneSchedules || 0)} schedules; ${Number(runtime.savedOpenedLaneRuns || 0)} runs; last source ${runtime.lastSavedOpenedLaneSource || "none"}`,
    `Blocked-bot refresh batching: ${Number(runtime.blockedBotRefreshDeferrals || 0)} deferred single-block changes; ${Number(runtime.blockedBotRefreshFlushes || 0)} settled refreshes; ${Number(runtime.blockedBotMutationSkips || 0)} immediate listing mutations skipped; ${runtime.blockedBotRefreshPending ? `pending (${Math.max(0, Math.ceil((Number(runtime.blockedBotRefreshSettleAt || 0) - Date.now()) / 1000))}s remaining)` : "idle"}`,
    `Slow-step throttle: ${Number(runtime.throttledStepRuns || 0)} permitted checks; ${Number(runtime.slowStepThrottleSkips || 0)} repeated checks prevented (not completed scans); by group ${Object.entries(runtime.slowStepThrottleCategories || {}).filter(([k]) => ["layout", "listing", "profile", "other"].includes(k)).map(([k,v]) => `${k} ${Number(v) || 0}`).join(", ") || "none"}`,
    `Listing workload guard: ${Number(runtime.listingNonCardCriticalSkips || 0)} non-card critical passes skipped; ${Number(runtime.listingScheduleDeferrals || 0)} mutation bursts coalesced; ${Number(runtime.listingDuplicateRefillCardsRemoved || 0)} duplicate refill cards removed; ${Number(runtime.cardTokenHiddenQueuePauses || 0)} hidden-tab token queue pauses`,
    `Listing name sort: ${runtime.listingSortMode || "native"}; ${Number(runtime.listingSortLoadedCards || 0)} loaded cards; ${Number(runtime.listingSortReorders || 0)} DOM reorders; ${Number(runtime.listingSortNoopSkips || 0)} identical passes skipped; ${Number(runtime.listingSortAlreadyOrdered || 0)} first-pass no-ops; ${Number(runtime.listingSortRevisionSkips || 0)} unchanged-revision scans skipped`,
    `Notification auto-read: ${Number(runtime.notificationAutoReadAttempts || 0)} attempts; ${Number(runtime.notificationAutoReadClicks || 0)} native clicks; ${Number(runtime.notificationAutoReadSuccesses || 0)} cleared; ${Number(runtime.notificationAutoReadUncleared || 0)} still unread; ${Number(runtime.notificationAutoReadMissingButtons || 0)} missing-button checks; ${Number(runtime.notificationAutoReadFailures || 0)} failures; last source ${runtime.notificationAutoReadLastSource || "none"}`,
    `Message cache: ${Number(runtime.messageCacheHits || 0)} hits; ${Number(runtime.messageCacheMisses || 0)} misses; ${Number(runtime.messageCacheInvalidations || 0)} actual invalidations; ${Number(runtime.messageCacheInvalidationRequests || 0)} requests; ${Number(runtime.messageCacheInvalidationDeduped || 0)} duplicates avoided; ${Number(runtime.messageCacheNonTextSkips || 0)} non-text mutations kept cached; ${Number(runtime.messageCacheFingerprintSkips || 0)} unchanged-text invalidations skipped; observer collapsed ${Number(runtime.messageCacheMutationCandidateNodes || 0)} changed nodes to ${Number(runtime.messageCacheMutationRoots || 0)} message-root targets (${Number(runtime.messageCacheMutationNodesCollapsed || 0)} node walks avoided)`,
    `Message lane empty runs: ${Number(runtime.messageLaneEmptyRuns || 0)}; drained continuation skips: ${Number(runtime.messageLaneEmptyChunkSkips || 0)}; concurrent card filter coalesces: ${Number(runtime.cardFilterConcurrentCoalesces || 0)}`,
    `Performance scope: ${formatRoutePerformanceScope(context?.pageDiagnostics?.routePerformanceScope)}`,
    `Browser long tasks: ${Number(runtime.longTasks || 0)}; max ${Number(runtime.maxLongTaskMs || 0)} ms; last ${Number(runtime.lastLongTaskMs || 0)} ms; QoL-overlap ${Number(runtime.longTasksWithQolOverlap || 0)}; no-QoL-overlap ${Number(runtime.longTasksWithoutQolOverlap || 0)}; last overlap ${runtime.lastLongTaskOverlap || "none"}`,
    `Native click timing (Event Timing, slow events only): ${Number(runtime.nativeSlowClickSamples || 0)} samples; worst input delay ${Number(runtime.nativeWorstInputDelayMs || 0)} ms; worst click duration ${Number(runtime.nativeWorstClickMs || 0)} ms; last category ${runtime.nativeLastSlowClickCategory || "none"}; optional work delayed for native actions ${Number(runtime.nativeActionQuietDeferrals || 0)} times`,
    `Mobile native text-selection quieting: ${Number(runtime.mobileTextSelectionStarts || 0)} touch starts; ${Number(runtime.mobileTextSelectionChanges || 0)} selected-text changes; no native selection events blocked`,
    `Card-token request guard: MAIN bridge ${Number(runtime.cardTokenMainCircuitTrips || 0)} trips / ${Number(runtime.cardTokenMainCircuitSkips || 0)} skipped retries${Number(runtime.cardTokenMainCircuitUntil || 0) > Date.now() ? ` / cooling down ${Math.ceil((Number(runtime.cardTokenMainCircuitUntil) - Date.now()) / 1000)}s` : ""}; auth ${Number(runtime.cardTokenAuthCircuitTrips || 0)} rejected / ${Number(runtime.cardTokenAuthSkips || 0)} no-auth skips; background no-auth ${Number(runtime.cardTokenBackgroundAuthSkips || 0)} skipped`,
    `Options page: load ${OPTIONS_PERFORMANCE.loadMs.toFixed(1)} ms; DOM ${document.getElementsByTagName("*").length} nodes; storage reads ${OPTIONS_PERFORMANCE.storageReads} avg ${readAvg.toFixed(2)} ms max ${OPTIONS_PERFORMANCE.storageReadMaxMs.toFixed(2)} ms; writes ${OPTIONS_PERFORMANCE.storageWrites} avg ${writeAvg.toFixed(2)} ms max ${OPTIONS_PERFORMANCE.storageWriteMaxMs.toFixed(2)} ms`,
    ...(OPTIONS_PERFORMANCE.slowStorageReads.length ? [`Options slow storage reads (wall time, not CPU or browser-internal execution time): ${OPTIONS_PERFORMANCE.slowStorageReads.map(item => `${item.keys} ${item.ms} ms${item.bytes ? ` (${(item.bytes / 1024).toFixed(1)} KB)` : ""} [large-store messaging/paging ${item.largeMs ?? "n/a"} ms; Chrome callback incl. browser queue ${item.localMs ?? "n/a"} ms; other wrapper work/wait ${item.otherMs ?? "n/a"} ms]`).join("; ")}`] : []),
    ...(OPTIONS_PERFORMANCE.slowStorageWrites.length ? [`Options slow storage writes (Chrome callback wall time, includes browser queue; no payload serialization performed for diagnostics): ${OPTIONS_PERFORMANCE.slowStorageWrites.map(item => `${item.keys} ${item.ms} ms`).join("; ")}`] : []),
    `Options Settings phases (wall timings unless named CPU/construct/commit; frame proxy is not measured input latency; browser Long Tasks are not attributed to QoL): ${Object.entries(OPTIONS_PERFORMANCE.phases || {}).sort((a,b) => b[1].maxMs - a[1].maxMs).map(([name,v]) => `${name}: ${v.count} calls, max ${v.maxMs.toFixed(1)} ms, last ${v.lastMs.toFixed(1)} ms, total ${v.totalMs.toFixed(1)} ms`).join("; ") || "none"}`,
    `Settings Long Task API: ${OPTIONS_PERFORMANCE.longTaskSupported ? "available" : "not supported"}`,
    `Options search renders: settings ${OPTIONS_PERFORMANCE.searchRenders}; feature catalogue ${OPTIONS_PERFORMANCE.featureRenders}`,
    `Options heavy UI: ${OPTIONS_PERFORMANCE.heavyManagerIdleSlices} idle slices; ${OPTIONS_PERFORMANCE.savedManagerRefreshBatches} saved-manager refresh batches covering ${OPTIONS_PERFORMANCE.savedManagerRefreshKinds} manager kinds; ${OPTIONS_PERFORMANCE.blockedManagerRefreshBatches} blocked-manager refresh batches`,
    `Warnings: ${warnings.length}`,
    ...warnings.map(line => `  ! ${line}`),
    `QoL timing entries: ${perf.length}`,
    ...perf.map(entry => `  ${entry.name}: ${entry.calls} calls, avg ${entry.averageMs} ms, max ${entry.maxMs} ms, last ${entry.lastMs || 0} ms, total ${entry.totalMs} ms`)
  ];
  if (!runtimeAvailable) {
    const runtimePrefixes = ["Bot archive preservation:", "Performance mode:", "Loaded chat messages:", "Scheduler:", "Storage write batching:", "Mutations:", "Message edit guard:", "Chat header self-repair:", "Chat layout:", "Opened-history persistence:", "Auto-AFK:", "Disabled-feature deep sleep:", "Saved/opened lane:", "Blocked-bot refresh batching:", "Listing workload guard:", "Listing name sort:", "Notification auto-read:", "Message cache:", "Browser long tasks:", "Card-token request guard:", "QoL timing entries:"];
    lines = lines.filter(line => !runtimePrefixes.some(prefix => String(line).startsWith(prefix)) && !/^  .+: \d+ calls,/.test(String(line)));
  }
  const text = lines.join("\n");
  if (returnOnly) return text;

  try {
    await navigator.clipboard.writeText(text);
    if (status) status.textContent = `Performance report copied${warnings.length ? ` with ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}. No chat text was included.`;
  } catch {
    const box = $("settingsJson");
    if (box) { box.value = text; setActiveTab("data"); box.focus(); box.select(); }
    if (status) status.textContent = "Clipboard access failed, so the performance report was placed in Data / Backup instead.";
  }
  return text;
}

async function downloadPerformanceReport() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Building performance report for download...";
  try {
    const text = await copyPerformanceReport({ returnOnly: true });
    return downloadSupportText(text, supportReportFilename("performance"), "Performance report downloaded. No chat text was included.");
  } catch (error) {
    if (status) status.textContent = `Could not build performance report: ${error?.message || String(error || "unknown error")}`;
    return false;
  }
}

async function buildPerformanceSelfCheckText() {
  const started = performance.now();
  const readStarted = performance.now();
  const readPromise = storageGetChecked(["settings"]).then(read => ({ read, storageMs: performance.now() - readStarted }));
  const contextPromise = runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, supportDiagnosticRuntimeTimeoutMs());
  const [{ read, storageMs }, context] = await Promise.all([readPromise, contextPromise]);
  const settings = { ...DEFAULT_SETTINGS, ...(read.data?.settings || {}) };
  const liveRuntimeAvailable = !!(context?.runtimeAvailable && context?.pageDiagnostics);
  const warnings = performanceWarningLines(context, settings);
  if (!liveRuntimeAvailable) warnings.push(`A live SpicyChat QoL runtime snapshot was unavailable (${context?.runtimeStatus || "timed-out"}). Current page timings could not be confirmed; a diagnostic timeout alone does not show that QoL is disabled.`);
  if (storageMs >= 350) warnings.push(`Settings storage took ${storageMs.toFixed(0)} ms to respond. This is a measured delay, not proof that QoL caused the slowdown.`);
  const total = performance.now() - started;
  const domNodes = document.getElementsByTagName("*").length;
  const manifest = chrome.runtime.getManifest?.() || {};
  const lines = [
    "SpicyChat QoL performance self-check",
    `Generated: ${new Date().toISOString()}`,
    `Version: ${displayReleaseVersion(manifest.version || "unknown")}`,
    `Browser: ${navigator.userAgent}`,
    `Platform: ${navigator.platform || "unknown"}`,
    ...(() => { const f=context?.pageDiagnostics?.featureRuntime;if(!context?.runtimeAvailable||!f)return [];return [
      `Feature runtime (${f.coverage}): ${f.buildType}; source ${f.sourceRevision||"unknown"}; catalogue ${f.catalogueVersion||"unknown"}; recipe ${f.recipeSchemaVersion??"unknown"}`,
      `Installed features: ${f.installedFeatureIds?.join(", ")||"unknown"}`,
      `Explicit selection: ${f.explicitFeatureIds?.join(", ")??"unknown"}; required dependencies: ${f.requiredFeatureIds?.join(", ")??"unknown"}`,
      `Audited features: ${(f.features||[]).map(x=>`${x.id}: ${x.status}`).join("; ")}`,
      `Enabled audited features: ${f.enabledAuditedFeatureIds?.join(", ")||"none observed"}; active lifecycle steps: ${f.lifecycleActiveSteps?.join(", ")||"none observed"}`,
      `Audited resources: ${(f.features||[]).filter(x=>x.runtime).map(x=>`${x.id}: ${Object.entries(x.runtime).map(([k,v])=>`${k}=${v===true?"yes":v===false?"no":"unknown"}`).join(", ")}`).join("; ")||"unavailable"}`,
      `Loaded optional modules: ${f.loadedModules?.join(", ")||"none observed"}`,
      `Deferred optional modules: ${f.deferredModules?.join(", ")||"none observed"}; reason ${f.deferReason||"none observed"}`,
      `Pending / failed optional modules: ${f.pendingModules?.join(", ")||"none"} / ${f.failedModules?.join(", ")||"none"}`,
      `Missing audited dependencies: ${(f.missingDependencies||[]).map(x=>`${x.feature} needs ${x.dependency}`).join(", ")||"none observed"}`,
      `Runtime suspension: tab ${f.suspension?.tabPaused?"paused":"not paused"}; adaptive phase ${f.suspension?.adaptivePhase??"unknown"}; foreground ${f.suspension?.foregroundUnavailable?"unavailable":"not suspended"}; adaptive ${f.suspension?.adaptiveConfigured===true?"enabled":f.suspension?.adaptiveConfigured===false?"disabled":"unknown"}; hidden pause ${f.suspension?.hiddenPauseConfigured===true?"enabled":f.suspension?.hiddenPauseConfigured===false?"disabled":"unknown"}; eligibility ${f.suspension?.adaptiveEligibility||"unknown"}`,
      `Native capabilities: ${Object.entries(f.nativeCapabilities||{}).map(([k,v])=>`${k} ${v}`).join(", ")||"unknown"}; Toolkit ${f.toolkit?.detected?"detected":"not confirmed"}`
    ];})(),
    `SpicyChat page: ${sanitizeDiagnosticPath(context?.url || "")}`,
    `Self-check total: ${total.toFixed(1)} ms`,
    `Settings storage read: ${storageMs.toFixed(1)} ms${read.ok ? "" : ` (failed: ${read.error || "unknown error"})`}`,
    `Settings DOM: ${domNodes} nodes`,
    `Source SpicyChat runtime: ${liveRuntimeAvailable ? "reachable" : "unavailable (historical or cached context may be shown)"}`,
    (() => { const p = context?.pageDiagnostics?.diagnosticProtocol; return p ? `Dragon's SpicyChat Diagnostic Extension: ${p.inspectorConnected ? `paired${p.inspectorVersion ? ` (${p.inspectorVersion})` : ""}` : "not paired"}; protocol v${Number(p.protocolVersion || 1)}; QoL ${p.runState || "unknown"}` : "Dragon's SpicyChat Diagnostic Extension: protocol unavailable"; })(),
    `Warnings: ${warnings.length}`,
    ...warnings.map(line => `  ! ${line}`)
  ];
  return lines.join("\n");
}

async function buildFastSupportSnapshot() {
  const manifest = chrome.runtime.getManifest?.() || {};
  const [quickStored, bytesValue, largeStatsValue, liveTabValue] = await runSupportSources([
    () => promiseWithValueTimeout(storageGet(["settings", AUTO_AFK_STATUS_KEY, DS_MEMORY_MANAGER_UI_OBSERVATION_KEY, DS_MEMORY_IMPORT_RESULT_KEY]), nativeAndroidOptionsStorage() ? 7500 : 1500, null),
    () => promiseWithValueTimeout(storageBytesInUse(null), nativeAndroidOptionsStorage() ? 7500 : 1500, null),
    () => promiseWithValueTimeout(readLargeStorageStats(), nativeAndroidOptionsStorage() ? 7500 : 1500, null),
    () => promiseWithValueTimeout(runtimeMessageWithTimeout({ type: "DS_GET_SPICYCHAT_TAB_SUMMARY" }, 1200), 1400, null)
  ]);
  const stored = quickStored && typeof quickStored === "object" ? quickStored : {};
  const largeStatsReady = !!(largeStatsValue && typeof largeStatsValue === "object");
  const largeStats = largeStatsReady ? largeStatsValue : {};
  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  const afk = stored[AUTO_AFK_STATUS_KEY] || {};
  const liveTabs = liveTabValue?.ok && liveTabValue.summary && typeof liveTabValue.summary === "object" ? liveTabValue.summary : null;
  const tabState = liveTabs || afk;
  const bytes = validStorageMeasurement(bytesValue);
  const androidTabProbeUnavailable = isAndroidSupportWebView() && !liveTabs;
  const tabLabel = liveTabs
    ? "Live tab check"
    : afk.at
      ? `Last tab scan ${new Date(Number(afk.at)).toISOString()}`
      : "Tab check unavailable";
  return [
    "SpicyChat QoL fast support snapshot",
    `Generated: ${new Date().toISOString()}`,
    `Version: ${displayReleaseVersion(manifest.version || "unknown")}`,
    `Browser: ${navigator.userAgent}`,
    `Platform: ${navigator.platform || "unknown"}`,
    `Memory Manager UI: ${formatMemoryManagerUiStatus(null, stored[DS_MEMORY_MANAGER_UI_OBSERVATION_KEY]).replace(/^Memory Manager UI: /, "")}`,
    formatNativeMemoryImportResult(stored[DS_MEMORY_IMPORT_RESULT_KEY]),
    `Options DOM: ${document.getElementsByTagName("*").length} nodes`,
    `chrome.storage.local: ${Number.isFinite(bytes) ? `${(bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 1 : 2)} MB` : "size read timed out"}`,
    `Auto-AFK: ${settings.autoAfkEnabled ? "on" : "off"} @ ${Math.min(43200, Math.max(15, Number(settings.autoAfkMinutes) || 240))} min`,
    largeStatsReady
      ? `Large-data ${largeStorageBackendLabel()}: ${storageCountLabel(largeStats, BOT_AVAILABILITY_KEY)} availability · ${storageCountLabel(largeStats, BOT_ARCHIVE_KEY)} archive records · ${storageCountLabel(largeStats, LOREBOOK_STATUS_KEY)} Lorebook status records`
      : `Large-data ${largeStorageBackendLabel()}: count unavailable; full support sections continue independently`,
    `PC protection: ${settings.lowMemoryProtectionEnabled ? `on; keep ${Math.min(20, Math.max(1, Number(settings.maxAwakeSpicyTabs) || 3))} normal tabs awake` : "off"}`,
    androidTabProbeUnavailable
      ? "Android app tab check: unavailable through the WebView extension bridge; zero tabs is NOT a measurement."
      : `${tabLabel}: ${Number(tabState.totalSpicyTabs || 0)} SpicyChat tabs; ${Number(tabState.loadedNormal || 0)} normal loaded; ${Number(tabState.discardedNormal || 0)} normal unloaded; ${Number(tabState.workerTabs || 0)} workers`,
    "This snapshot is deliberately lightweight and should still appear when a content runtime or a heavier support section is stuck."
  ].join("\n");
}

// Android has no browser extension background service worker. Keep the
// bounded Android timeline in the APK's persistent chrome.storage.local bridge.
// Only the dedicated history key is ever written or cleared here.
const DS_ANDROID_SUPPORT_HISTORY_KEY = "dsAndroidSupportHistoryV1";
async function readAndroidSupportHistory({ summaryOnly = false } = {}) {
  const read = await promiseWithValueTimeout(chromeLocalGet([DS_ANDROID_SUPPORT_HISTORY_KEY]), 7500, null);
  if (!read) return { ok: false, text: "Android support history unavailable; retained." };
  const state = read[DS_ANDROID_SUPPORT_HISTORY_KEY];
  if (state && (state.schema !== 1 || !Array.isArray(state.rows)))
    return { ok: false, error: "Unknown Android history schema; original data was preserved." };
  const history = state || { schema: 1, next: 1, dropped: 0, rows: [] };
  const rows = history.rows;
  const through = Math.max(0, Number(history.next || 1) - 1);
  const result = { ok: true, count: rows.length, through,
    dropped: Math.max(0, Number(history.dropped) || 0), compressedBatches: 0,
    storedIn: "Android local storage" };
  if (summaryOnly) return result;
  const lines = [
    `History: ${rows.length} saved checks across Android QoL updates; ${result.dropped} oldest checks removed by the bounded history limit.`,
    "Android history contains only page types, QoL versions and numeric performance/warning counters. No chat text, account IDs or bot IDs."
  ];
  for (const row of rows) {
    const metrics = Object.entries(row.metrics || {}).filter(([k, v]) =>
      /^[a-zA-Z][a-zA-Z0-9]{0,70}$/.test(k) && Number.isFinite(Number(v)))
      .map(([k, v]) => `${k}=${Number(v)}`).join("; ");
    const at = Number(row.at);
    const date = Number.isFinite(at) && at > 0 ? new Date(at).toISOString() : "unknown time";
    lines.push(`${date} | v${String(row.version || "unknown").slice(0, 24)} | ${String(row.page || "other").slice(0, 24)} | warnings=${Number(row.levels?.warn || 0)}; errors=${Number(row.levels?.error || 0)}${metrics ? ` | ${metrics}` : ""}`);
  }
  return { ...result, text: lines.join("\n") };
}
async function clearAndroidSupportHistory(through = null) {
  const key = DS_ANDROID_SUPPORT_HISTORY_KEY;
  const value = (await chrome.storage.local.get(key))?.[key];
  if (value && (value.schema !== 1 || !Array.isArray(value.rows)))
    return { ok: false, error: "Unknown history schema; no data was removed." };
  const state = value || { schema: 1, next: 1, dropped: 0, rows: [] };
  const target = through == null ? Number.MAX_SAFE_INTEGER : Number(through);
  if (!Number.isSafeInteger(target) || target < 0)
    return { ok: false, error: "Invalid history checkpoint." };
  const retained = state.rows.filter(row => Number(row.seq || 0) > target);
  const removed = state.rows.length - retained.length;
  await chrome.storage.local.set({ [key]: { ...state, rows: retained, dropped: 0 } });
  const confirmed = (await chrome.storage.local.get(key))?.[key];
  if (!confirmed || !Array.isArray(confirmed.rows) ||
      confirmed.rows.some(row => Number(row.seq || 0) <= target))
    return { ok: false, error: "Could not verify Android history removal." };
  return { ok: true, cleared: removed, remaining: confirmed.rows.length };
}
// Saved support history is a small, privacy-safe timeline kept across normal
// updates. This is not a copy of chat messages or the full Settings database.
async function readSavedSupportHistory({ summaryOnly = false } = {}) {
  if (isAndroidSupportWebView()) {
    try { return await readAndroidSupportHistory({ summaryOnly }); }
    catch (error) { return { ok: false, text: String(error?.message || error), count: 0, through: 0 }; }
  }
  const timeoutMs = summaryOnly ? (isAndroidSupportWebView() ? 5500 : 12000)
    : (isAndroidSupportWebView() ? 4000 : 45000);
  const result = await runtimeMessageWithTimeout({ type: "DS_SUPPORT_HISTORY_GET", summaryOnly }, timeoutMs).catch(() => null);
  const error = String(result?.error || (result?.__dsTimeout ? "The history lookup timed out." : "Support history could not be checked.")).slice(0, 180);
  return result?.ok ? result : { ok: false, text: error, count: 0, through: 0 };
}
async function refreshSavedSupportStatus() {
  const label = $("dsSupportHistoryStatus");
  if (!label) return;
  // A status refresh must not decompress every archived report into Settings.
  const history = await readSavedSupportHistory({ summaryOnly: true });
  label.textContent = history.ok
    ? `${history.count} saved checks (${history.compressedBatches || 0} compressed batches)${history.dropped ? ` · ${history.dropped} checks were already removed by the old history limit` : ""}. Saved separately from Settings. Download all support info to export; clear manually if the file can't be verified.`
    : `Saved support history could not be checked: ${history.text}`;
}
async function clearSavedSupportHistory() {
  if (!confirm("Clear saved support history? This cannot be undone unless you downloaded a copy.")) return;
  const result = isAndroidSupportWebView()
    ? await clearAndroidSupportHistory().catch(error => ({ ok: false, error: String(error) }))
    : await runtimeMessageWithTimeout({ type: "DS_SUPPORT_HISTORY_CLEAR" }, 12000).catch(() => null);
  if (result?.ok) {
    await runtimeMessageWithTimeout({ type: "DS_CLEAR_PAGE_RUNTIME_LOG" }, 1500).catch(() => null);
    const status = $("diagnosticsStatus");
    if (status) status.textContent = "Saved support history cleared. New checks will be recorded as you use SpicyChat.";
    await refreshSavedSupportStatus();
  } else {
    const status = $("diagnosticsStatus");
    if (status) status.textContent = `Could not confirm saved support history was cleared: ${result?.error || (result?.__dsTimeout ? "Background request timed out; check saved history again." : "No successful background response; reload QoL Settings and retry.")}`;
    await refreshSavedSupportStatus();
  }
}
// Download verification is deliberately separate from starting a download. A
// clicked <a download> cannot prove that the browser actually saved a file.
async function downloadSupportVerified(text, compressed) {
  // Android's bridge only accepts text. Do not allocate/serialize/compress a
  // second copy of the report on the WebView main thread before exporting it.
  if (isAndroidSupportWebView()) {
    lastAndroidSupportFileResult = { started: false, verified: false };
    const started = await downloadSupportText(text, supportReportFilename("support-info"), "Support file requested on Android.");
    return { started, verified: started && lastAndroidSupportFileResult.verified === true, isGzip: false };
  }
  const isGzip = !!compressed && typeof CompressionStream === "function";
  const raw = isGzip
    ? await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")), {headers:{"Content-Type":"application/gzip"}}).blob()
    : new Blob([text], { type: "text/plain;charset=utf-8" });
  if (!raw.size) throw new Error("The generated support file was empty.");
  const filename = isGzip ? supportReportFilename("support-info").replace(/\.txt$/, ".txt.gz") : supportReportFilename("support-info");
  let permission = false;
  try { permission = !!chrome.downloads?.download && !!chrome.downloads?.onChanged &&
    await new Promise(resolve => chrome.permissions.contains({ permissions: ["downloads"] }, allowed =>
      resolve(!chrome.runtime.lastError && !!allowed))); } catch {}
  if (permission) {
    const url = URL.createObjectURL(raw);
    try {
      const result = await new Promise(resolve => {
        let id = null, settled = false;
        const done = (verified, started) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          chrome.downloads.onChanged.removeListener(onChanged);
          resolve({ verified, started, isGzip });
        };
        const onChanged = delta => {
          if (delta.id !== id) return;
          if (delta.state?.current === "complete") done(true, true);
          else if (delta.state?.current === "interrupted") done(false, true);
        };
        const timer = setTimeout(() => done(false, id !== null), 45000);
        chrome.downloads.onChanged.addListener(onChanged);
        chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false }, downloadId => {
          if (chrome.runtime.lastError || !Number.isSafeInteger(downloadId) || downloadId < 0) done(false, false);
          else {
            id = downloadId;
            // Handles a completed small download before the callback is delivered.
            chrome.downloads.search({ id }, matches => {
              if (settled || chrome.runtime.lastError) return;
              const state = matches?.[0]?.state;
              if (state === "complete") done(true, true);
              else if (state === "interrupted") done(false, true);
            });
          }
        });
      });
      if (result.started) return result;
    } catch {}
    finally { setTimeout(() => URL.revokeObjectURL(url), 90000); }
  }
  // Fallback can trigger a download but can't confirm browser completion.
  if (isGzip) {
    const url = URL.createObjectURL(raw);
    try {
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = filename;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      return { started: true, verified: false, isGzip: true };
    } finally { setTimeout(() => URL.revokeObjectURL(url), 90000); }
  }
  const started = await downloadSupportText(text, filename, "Support report download started.");
  return { started, verified: false, isGzip: false };
}

let supportBuildBusy = false;
async function buildAllSupportInfo({ history = null, historyPromise: suppliedHistoryPromise = null } = {}) {
  return withSharedSupportRuntimeSnapshot(async () => {
  const android = nativeAndroidOptionsStorage();
  const historyRead = () => (typeof suppliedHistoryPromise === "function" ? suppliedHistoryPromise() : suppliedHistoryPromise) || (history ? Promise.resolve(history) : readSavedSupportHistory());
  const historyPromise = android ? null : historyRead();
  const sectionTimeoutMs = android ? 12000 : 7000;
  const timed = (promise, label) => promiseWithSupportTimeout(promise, sectionTimeoutMs,
    `${label} timed out; other support sections continued.`);
  const sectionsToBuild = [
    () => buildFastSupportSnapshot().catch(error => `Fast snapshot unavailable: ${error?.message || error}`),
    () => copyDiagnostics({ returnOnly: true }).catch(error => `Diagnostic info unavailable: ${error?.message || error}`),
    () => timed(copyPerformanceReport({ returnOnly: true }), "Performance report").catch(error => `Performance report unavailable: ${error?.message || error}`),
    () => timed(buildPerformanceSelfCheckText(), "Performance self-check").catch(error => `Performance self-check unavailable: ${error?.message || error}`),
    async () => { try {
      const health = await collectDataHealth({ lightweight: true });
      return [health.summaryText, ...(health.rows || []).map(row => `${String(row.state || "ok").toUpperCase()}: ${row.label}: ${row.detail}`)].join("\n");
    } catch (error) { return `Data health check failed: ${error?.message || error}`; } },
    () => promiseWithValueTimeout(storageGet([PERFORMANCE_BASELINE_KEY]), android ? 5000 : 1500, {}).then(stored => stored?.[PERFORMANCE_BASELINE_KEY] ? timed(comparePerformanceBaseline({ returnText: true }), "Performance baseline comparison").catch(() => "") : "")
  ];
  let results;
  if (android) {
    results = [];
    for (const build of sectionsToBuild) { results.push(await build()); await new Promise(resolve => setTimeout(resolve, 0)); }
  } else results = await Promise.all(sectionsToBuild.map(build => build()));
  const [fastSnapshot, diagnosticText, performanceText, selfCheckText, healthValue, baselineText] = results;
  lastPerformanceSelfCheckText = selfCheckText;

  const sections = [
    "SpicyChat QoL support info",
    `Generated: ${new Date().toISOString()}`,
    "Paste or attach this whole report when someone asks for QoL diagnostics/support info.",
    android ? "Support builder: Android sections run sequentially; storage measurements are shared; deep data checks are on demand." : "Support builder: lightweight state is captured first; heavier sections run in parallel and are independently capped.",
    "",
    "===== FAST SNAPSHOT =====",
    fastSnapshot,
    "",
    "===== DIAGNOSTIC INFO =====",
    diagnosticText,
    "",
    "===== PERFORMANCE REPORT =====",
    performanceText,
    "",
    "===== PERFORMANCE SELF-CHECK =====",
    selfCheckText,
    "",
    "===== DATA HEALTH =====",
    healthValue
  ];
  if (String(baselineText || "").trim()) {
    sections.push("", "===== PERFORMANCE BASELINE COMPARISON =====", baselineText);
  }
  const statsDiag = await promiseWithValueTimeout(storageGet(['dsqStatsDiagnosticV1:account','dsqStatsDiagnosticV1:dashboard','dsqStatsDiagnosticV1:import-finished','dsqStatsDiagnosticV1:scan-finished','dsqIdleReadConfigV1']), 1500, {});
  sections.push('', '===== YOUR STATS =====');
  for (const kind of ['account','dashboard','import-finished','scan-finished']) {
    const row=statsDiag?.['dsqStatsDiagnosticV1:'+kind];
    sections.push(kind+': '+(row?Object.entries(row).filter(([k,v])=>/^(at|ok|changedAccount|durationMs|conversations|records|processed|stored|duplicate|older|conflict|complete|partial|failed|fileIndex|fileCount|bots|visited|skipped|cancelled|checkpoint|requests)$/.test(k)&&(typeof v==='boolean'||Number.isFinite(v))).map(([k,v])=>k+'='+v).join(' · '):'unavailable'));
  }
  sections.push('Idle scanning: '+(statsDiag?.dsqIdleReadConfigV1?.enabled?'enabled':'disabled'));
  sections.push('', '===== SHARED SCANNER / FOR YOU / SYNC =====');
  const scanKeys=['dsqIdleReadStatusV1','dsqIdleReadConfigV1','dsqScannerSyncConfigV1','dsqScannerSyncStatusV1','qolSyncStateV1','qolSyncBlockProtectionV1','dsqForYouSupportV1','dsqScannerVerifiedSessionV1'];
  const scan=await promiseWithValueTimeout(storageGet(scanKeys),1500,{});
  const fields=(row,keys)=>row?keys.filter(k=>typeof row[k]==='boolean'||Number.isFinite(row[k])||(typeof row[k]==='string'&&/^[a-z-]{1,32}$/i.test(row[k]))).map(k=>k+'='+row[k]).join(' · '):'unavailable';
  const sr=scan?.dsqIdleReadStatusV1, cfg=scan?.dsqIdleReadConfigV1, sc=scan?.dsqScannerSyncConfigV1, ss=scan?.dsqScannerSyncStatusV1;
  sections.push('Scanner: '+fields(sr,['state','at','requests','phase'])+' · '+fields(cfg,['enabled','mode','history','interval']));
  for(const [name,task] of Object.entries(sr?.tasks||{}).slice(0,20))if(/^[a-z-]{1,40}$/i.test(name))sections.push('Task '+name+': '+fields(task,['state','done','total','requests','retries','at']));
  sections.push('Scanner sync: '+fields(sc,['role','interval'])+' · '+fields(ss,['at','state','status','lastSuccessAt','lastUploadAt','lastDownloadAt','uploaded','downloaded','bytes','fullRead','changedCloudKeys','uploadBytes','downloadBytes','serializationMs','encryptionMs','causalFormat','causalConflicts']));
  sections.push('For You: '+fields(scan?.dsqForYouSupportV1,['at','rankMs','recommendations','candidates','eligible','evidenceRows','positiveFacets','profileReady','coldSample','firstRecommendationMs','firstCardsMs','firstRenderedCardMs','prefilterEligible']));
  const rejection=scan?.dsqForYouSupportV1?.rejectionReasons;for(const [reason,count] of Object.entries(rejection||{})){if(/^[a-zA-Z]{1,40}$/.test(reason)&&Number.isSafeInteger(count)&&count>=0)sections.push('For You rejection: '+reason+'='+count);}
  const state=scan?.qolSyncStateV1, receipt=state?.lastReceipt;
  sections.push('Cloud sync: '+fields(state,['automatic','paused','lastSyncAt','lastSyncAttemptAt','lastErrorAt']));
  sections.push('Last verified receipt: '+fields(receipt,['at','verified','settingsDownloaded']));
  sections.push('Blocked removal protection (latest decision): '+fields(scan?.qolSyncBlockProtectionV1||receipt?.blockProtection,['at','retainedUnverified','retainedConcurrent','verifiedUnblocks','unaccounted']));
  for(const scope of ['blockedBots','favoriteBots','laterBots','notInterestedBots','openedChats']){
    sections.push(scope+' received: '+fields(receipt?.downloaded?.[scope],['added','removed'])+'; sent: '+fields(receipt?.uploaded?.[scope],['parts','records'])+'; total: '+(Number.isSafeInteger(receipt?.localTotals?.[scope])?receipt.localTotals[scope]:'unknown'));
  }
  const privateScope=scan?.dsqScannerVerifiedSessionV1?.key||sc?.scope;
  if(/^[a-f0-9]{64}$/.test(privateScope||'')){
    const key='dsqPrivateForYouAutoV1:'+privateScope;
    const pd=await promiseWithValueTimeout(storageGet([key]),1000,{});
    sections.push('Private For You sync: '+fields(pd?.[key],['mode','interval','lastCheckAt','lastSuccessAt']));
  }
  const saved = await (historyPromise || historyRead());
  if (saved?.ok && saved.count) sections.push("", "===== SAVED SUPPORT HISTORY =====", saved.text);
  else sections.push("", "===== SAVED SUPPORT HISTORY =====", saved?.ok ? "No saved checks yet." : `Could not read saved support history: ${saved?.text || "unknown error"}`);
  return sanitizeSupportReportText(sections.join("\n"));
  });
}

async function copyAllSupportInfo() {
  if (supportBuildBusy) return false;
  supportBuildBusy = true;
  try { return await copyAllSupportInfoOnce(); }
  finally { supportBuildBusy = false; }
}
async function copyAllSupportInfoOnce() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Building full support report...";
  const text = await buildAllSupportInfo();
  try {
    await navigator.clipboard.writeText(text);
    if (status) status.textContent = "Full support report copied. Paste it into Discord, GitHub, or wherever you were asked to send it.";
    return true;
  } catch {
    if (isAndroidSupportWebView() && showSupportReportFallback(text)) {
      $("dsSupportFallbackText")?.focus();
      $("dsSupportFallbackText")?.select();
      if (status) status.textContent = "Clipboard access failed. Support report text is selected below for manual copying.";
    } else {
      const box = $("settingsJson");
      if (box) {
        box.value = text;
        setActiveTab("data");
        box.focus();
        box.select();
      }
      if (status) status.textContent = "Clipboard access failed; the full report was placed in Data / Backup for manual copying.";
    }
    return false;
  }
}

async function downloadAllSupportInfo() {
  if (supportBuildBusy) return false;
  supportBuildBusy = true;
  try { return await downloadAllSupportInfoOnce(); }
  finally { supportBuildBusy = false; }
}
async function downloadAllSupportInfoOnce() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Building full support report for download...";
  try {
    // Capture the checkpoint before building. A later sample must survive.
    // A slow/corrupt history archive must not prevent a new current report.
    // Its error is written into the report, and no history is deleted.
    let historyPromise;
    const getHistory = () => historyPromise ||= readSavedSupportHistory();
    const text = await buildAllSupportInfo({ historyPromise: nativeAndroidOptionsStorage() ? getHistory : getHistory() });
    const history = await getHistory();
    const compressed = !isAndroidSupportWebView() && new TextEncoder().encode(text).byteLength > 256 * 1024;
    const saved = await downloadSupportVerified(text, compressed);
    if (!saved.started) {
      if (status) status.textContent = isAndroidSupportWebView()
        ? "Android did not accept the support file export. The report is in Support report text below; saved history was kept."
        : "Could not start the support download. Saved history was kept.";
      return false;
    }
    if (!saved.verified) {
      if (status) status.textContent = isAndroidSupportWebView()
        ? (lastAndroidSupportExportState === "native"
            ? "Android accepted the file export request. Check Downloads; file completion could not be verified. Support history was kept."
            : "Android file export was unavailable. The report remains in Support report text below; support history was kept.")
        : "Report download started, but saving the file could not be verified. Support history was kept.";
      await refreshSavedSupportStatus();
      return true;
    }
    if (isAndroidSupportWebView()) {
      await refreshSavedSupportStatus();
      if (status) status.textContent = "Full support report saved. Android support history was retained for comparison; clear it manually if desired.";
      return true;
    }
    if (!history?.ok || !history.through) {
      if (status) status.textContent = "Report saved. Saved support history could not be verified and was kept.";
      return true;
    }
    const cleared = isAndroidSupportWebView()
      ? await clearAndroidSupportHistory(history.through).catch(error => ({ ok: false, error: String(error) }))
      : await runtimeMessageWithTimeout({ type: "DS_SUPPORT_HISTORY_CLEAR", through: history.through }, 45000).catch(() => null);
    if (cleared?.ok) {
      await refreshSavedSupportStatus();
      if (status) status.textContent = `Full support report saved${saved.isGzip ? " as .txt.gz" : ""}. ${cleared.cleared || 0} included history checks cleared; any newer checks were kept.`;
    } else if (status) status.textContent = `Report saved, but clearing included history was not confirmed: ${cleared?.error || "No successful background response. Check saved history again."}`;
    return true;
  } catch (error) {
    if (status) status.textContent = `Could not download support info: ${error?.message || String(error || "unknown error")}. History was kept.`;
    return false;
  }
}

async function recheckRefreshedSpicyChatTab() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Rechecking current SpicyChat tabs (read-only; no tabs will be reloaded)…";
  const response = await runtimeMessageWithTimeout({type:"DS_GET_DIAGNOSTIC_CONTEXT"},
    supportDiagnosticRuntimeTimeoutMs()).catch(() => null);
  if (status) status.textContent = response
    ? `${runtimeDiagnosticPhaseLine(response)} ${response.runtimeError || ""}`.trim()
    : "Diagnostic relay did not answer. No tabs were reloaded; try again after manually refreshing one SpicyChat tab.";
  return !!response?.runtimeAvailable;
}

async function runPerformanceSelfCheck({ returnOnly = false } = {}) {
  const status = $("diagnosticsStatus");
  if (status && !returnOnly) status.textContent = "Running local performance self-check...";
  try {
    const text = await buildPerformanceSelfCheckText();
    lastPerformanceSelfCheckText = text;
    if (!returnOnly && status) {
      const summary = text.split("\n").find(line => line.startsWith("Self-check total:")) || "Self-check finished.";
      const warnings = Number((text.match(/^  ! /gm) || []).length);
      status.textContent = `${summary.replace("Self-check total:", "Self-check:")} ${warnings} warning${warnings === 1 ? "" : "s"}.`;
    }
    return text;
  } catch (error) {
    const text = `SpicyChat QoL performance self-check\nGenerated: ${new Date().toISOString()}\nSelf-check failed: ${error?.message || String(error || "unknown error")}`;
    lastPerformanceSelfCheckText = text;
    if (!returnOnly && status) status.textContent = `Performance self-check failed: ${error?.message || String(error || "unknown error")}`;
    return text;
  }
}

async function downloadPerformanceSelfCheck() {
  const status = $("diagnosticsStatus");
  if (status) status.textContent = "Running performance self-check for download...";
  const text = await runPerformanceSelfCheck({ returnOnly: true });
  return downloadSupportText(text, supportReportFilename("performance-self-check"), "Performance self-check downloaded.");
}

async function resetPerformanceCounters() {
  const status = $("diagnosticsStatus");
  const response = await runtimeMessage({ type: "DS_RESET_PAGE_PERFORMANCE" });
  OPTIONS_PERFORMANCE.storageReads = 0;
  OPTIONS_PERFORMANCE.storageReadTotalMs = 0;
  OPTIONS_PERFORMANCE.storageReadMaxMs = 0;
  OPTIONS_PERFORMANCE.storageWrites = 0;
  OPTIONS_PERFORMANCE.storageWriteTotalMs = 0;
  OPTIONS_PERFORMANCE.storageWriteMaxMs = 0;
  OPTIONS_PERFORMANCE.searchRenders = 0;
  OPTIONS_PERFORMANCE.featureRenders = 0;
  OPTIONS_PERFORMANCE.heavyManagerIdleSlices = 0;
  OPTIONS_PERFORMANCE.savedManagerRefreshBatches = 0;
  OPTIONS_PERFORMANCE.savedManagerRefreshKinds = 0;
  OPTIONS_PERFORMANCE.blockedManagerRefreshBatches = 0;
  OPTIONS_PERFORMANCE.slowStorageReads = [];
  OPTIONS_PERFORMANCE.slowStorageWrites = [];
  OPTIONS_PERFORMANCE.phases = {};
  if (status) status.textContent = response?.ok ? "Performance counters reset for Settings and the source SpicyChat tab." : "Settings counters reset. No reachable SpicyChat source tab responded.";
}

// On-demand local performance summary: no new background watcher or remote calls.
async function refreshPerformanceTroubleshooter() {
  const output = $("performanceTroubleshooterResults");
  if (!output) return;
  output.textContent = "Reading local feature timings…";
  const response = await runtimeMessageWithTimeout({ type: "DS_GET_DIAGNOSTIC_CONTEXT" }, supportDiagnosticRuntimeTimeoutMs()).catch(() => null);
  const runtime = response?.pageDiagnostics;
  if (!runtime || response?.runtimeAvailable === false) {
    output.textContent = "No responsive SpicyChat page was found. Open a chat with QoL enabled, then try again. Android WebView may not expose this runtime to Settings; use Copy all support info in that case.";
    return;
  }
  const enabled = !!$("performanceDiagnostics")?.checked;
  const entries = Array.isArray(runtime.performance) ? runtime.performance : [];
  const rows = entries.filter(entry => Number.isFinite(Number(entry?.totalMs)) && Number(entry.totalMs) > 0)
    .sort((a,b) => Number(b.totalMs || 0) - Number(a.totalMs || 0)).slice(0, 8);
  const notes = [
    `Page: ${sanitizeDiagnosticPath(response?.url || "") || "unknown"}`,
    `Local timing collection: ${enabled ? "ON" : "OFF"}`,
    "These are elapsed timings (which may include waiting), not proven CPU usage or causation."
  ];
  if (!rows.length) notes.push("No feature timings collected yet. Enable local performance timings, use a chat for a while, then refresh.");
  else {
    notes.push("Top recorded QoL steps by total elapsed time:");
    rows.forEach(item => notes.push(`• ${String(item.name || "step").slice(0,70)}: ${Number(item.totalMs || 0).toFixed(1)} ms total; ${Number(item.calls || 0)} calls; ${Number(item.maxMs || 0).toFixed(1)} ms max`));
  }
  const counters = runtime.runtimePerformance || {};
  notes.push(`Observer batches: ${Number(counters.observerBatches || 0)}; message-lane runs: ${Number(counters.messageLaneRuns || 0)}; skipped disabled steps: ${Number(counters.disabledFeatureStepSkips || 0)}`);
  const emptyTransitions = Number(counters.chatUnexpectedEmptyTransitions || 0);
  if (emptyTransitions) notes.push(`Possible blank-chat transitions: ${emptyTransitions}; recovered ${Number(counters.chatUnexpectedEmptyRecovered || 0)}; still empty after checks ${Number(counters.chatUnexpectedEmptyUnresolved || 0)}; last previous count ${Number(counters.chatUnexpectedEmptyLastBefore || 0)}; generation ${counters.chatUnexpectedEmptyLastGeneration || "unknown"} (DOM-only observation; no proof of deletion)`);
  output.textContent = notes.join("\n");
}

function formatRoutePerformanceScope(scope) {
  if (!scope?.visits?.length) return "Document/route breakdown unavailable; existing counters are cumulative for the sampled runtime.";
  return `document ${scope.document}; age ${scope.documentAgeMs} ms; reset ${Number(scope.reset||0)}; recent route visits (wall timings, not CPU): ` + scope.visits.map(v => `#${v.visit} ${v.route} ${v.elapsedMs}ms; ${v.count} Long Tasks / ${v.totalMs}ms, max ${v.maxMs}ms; overlap ${v.overlap}, measured sync overlap ${v.syncOverlap}; ${v.inputCount} slow clicks; worst input ${v.worstInputMs}ms; steps ${Object.entries(v.steps || {}).sort((a,b)=>b[1].totalWallMs-a[1].totalWallMs).slice(0,4).map(([k,x])=>`${k}: ${x.calls} / ${Math.round(x.totalWallMs)}ms`).join(", ")}`).join(" | ");
}
