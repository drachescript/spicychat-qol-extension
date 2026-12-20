// Firefox: navigator.locks is the page's LockManager seen through an Xray.
// Calling it from a content script always rejects with "Permission denied to
// access property 'then'" (even a callback returning undefined), while the
// callback still runs unlocked. Route requests through the page's own
// LockManager with page-realm callbacks/promises, keeping callback results
// and errors on the extension side. Other browsers are left untouched.
(() => {
  "use strict";
  try {
    const W = window.wrappedJSObject, pageLocks = W?.navigator?.locks;
    if (typeof exportFunction !== "function" || typeof cloneInto !== "function" || !pageLocks || typeof pageLocks.request !== "function") return;
    if (navigator.locks?.__dsqPageRealm) return;
    const abortError = () => new DOMException("The lock request was aborted.", "AbortError");
    function request(name, optionsOrCallback, maybeCallback) {
      const callback = typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback;
      const options = typeof optionsOrCallback === "function" ? {} : (optionsOrCallback || {});
      if (typeof callback !== "function") return Promise.reject(new TypeError("navigator.locks.request requires a callback"));
      const { signal, ...rest } = options;
      return new Promise((resolve, reject) => {
        let value, error, failed = false, entered = false, abandoned = false;
        // AbortSignal cannot be handed to the page's LockManager from here, so
        // honor it locally: abort before the grant rejects at once, and a later
        // grant is released immediately without running the callback.
        if (signal) {
          if (signal.aborted) { reject(signal.reason ?? abortError()); return; }
          signal.addEventListener("abort", () => {
            if (entered) return;
            abandoned = true;
            reject(signal.reason ?? abortError());
          }, { once: true });
        }
        const pageOptions = cloneInto(rest, window);
        const pageCallback = exportFunction(lock => {
          if (abandoned) return undefined;
          entered = true;
          let release;
          const gate = new W.Promise(exportFunction(done => { release = done; }, window));
          Promise.resolve().then(() => callback(lock)).then(
            result => { value = result; },
            caught => { failed = true; error = caught; }
          ).finally(() => release());
          return gate;
        }, window);
        const settled = exportFunction(() => failed ? reject(error) : resolve(value), window);
        const rejected = exportFunction(reason => {
          let message = "Lock request failed";
          try { message = String(reason?.message || reason || message); } catch {}
          const name = (() => { try { return String(reason?.name || "Error"); } catch { return "Error"; } })();
          reject(name === "AbortError" ? abortError() : new Error(message));
        }, window);
        try { pageLocks.request(String(name), pageOptions, pageCallback).then(settled, rejected); }
        catch (caught) { reject(caught); }
      });
    }
    function query() {
      return new Promise((resolve, reject) => {
        try {
          pageLocks.query().then(
            exportFunction(snapshot => { try { resolve(JSON.parse(JSON.stringify(snapshot))); } catch (e) { reject(e); } }, window),
            exportFunction(reason => reject(new Error(String(reason?.message || reason || "Lock query failed"))), window)
          );
        } catch (caught) { reject(caught); }
      });
    }
    const locks = Object.freeze({ request, query, __dsqPageRealm: true });
    Object.defineProperty(navigator, "locks", { configurable: true, enumerable: true, get: () => locks });
  } catch {}
})();

// Native retained-document ownership (independent of document.hidden).
(() => {
  "use strict";
  if (globalThis.DSQAndroidLifecycle) return;
  const root = globalThis, name = "ds-android-tab-lifecycle-v1";
  let state = null, revision = 0, accountRevision = 0;
  const subscribers = new Set(), active = new Map(), retiredHints = new Map();
  const MAX = 64, TTL = 15 * 60 * 1000;
  let activityTimer = null;
  const valid = v => v && [1, name, "android-tab-lifecycle-v1"].includes(v.schema) &&
    Number.isSafeInteger(v.epoch) && v.epoch >= 0 &&
    [v.instanceId, v.tabId].every(x => (typeof x === "string" && x.length > 0 && x.length <= 160) || Number.isSafeInteger(x)) &&
    [v.foreground, v.appVisible, v.retained, v.desktopTabs].every(x => typeof x === "boolean");
  const canStart = () => !state || (state.foreground && state.appVisible && !state.handoff);
  const capture = () => revision;
  const current = token => !state || (token === revision && canStart());
  const isRestriction = value => /foreground-tab-required/i.test(String(value?.error?.message || value?.error || value?.code || value?.message || value || ""));
  function publish() {
    if (!state) return;
    const at = Date.now();
    for (const [id, row] of active) if (row.until <= at) { active.delete(id); retireHint(id, at); }
    for (const [id, until] of retiredHints) if (until <= at) retiredHints.delete(id);
    const generation = [...active.values()].filter(x => x.kind === "generation").length;
    const chatExport = [...active.values()].filter(x => x.kind === "chat-export").length;
    const detail = {schema:1, instanceId:state.instanceId, tabId:state.tabId, epoch:state.epoch, generation, chatExport, observedAt:at, expiresAt:active.size ? Math.max(...[...active.values()].map(x=>x.until)) : at};
    try { root.dispatchEvent(new CustomEvent("ds-qol-android-activity-v1", {detail})); } catch {}
    clearTimeout(activityTimer); activityTimer = null;
    if (active.size) activityTimer = setTimeout(publish, Math.max(1, Math.min(...[...active.values()].map(x=>x.until))-at));
  }
  function update() {
    const v = root.__dsAndroidTabLifecycle;
    if (!valid(v)) return;
    const next = {schema:1, epoch:v.epoch, instanceId:v.instanceId, tabId:v.tabId, foreground:v.foreground, appVisible:v.appVisible, retained:v.retained, desktopTabs:false, handoff:!!v.handoff};
    // A document never adopts another document's identity or a stale native epoch.
    if (state && (next.instanceId !== state.instanceId || next.tabId !== state.tabId || next.epoch < state.epoch)) return;
    if (state && JSON.stringify(next) === JSON.stringify(state)) return;
    const previous = state; state = Object.freeze(next); revision++;
    for (const fn of [...subscribers]) try { fn(state, previous); } catch {}
    publish();
  }
  // A retired hint suppresses duplicate activity only. Expiry is not proof
  // of native generation completion and never records a quota observation.
  function retireHint(key, at = Date.now()) {
    retiredHints.delete(key); retiredHints.set(key, at + TTL);
    while (retiredHints.size > MAX * 2) retiredHints.delete(retiredHints.keys().next().value);
  }
  function activity(kind, id, phase) {
    if (!state || !["generation", "chat-export"].includes(kind) || typeof id !== "string" || id.length > 100 || !id) return;
    const key = kind + ":" + id;
    if (phase === "end") { if (active.delete(key)) { retireHint(key); publish(); } return; }
    if ((retiredHints.get(key) || 0) > Date.now()) return;
    if (phase === "start" && active.has(key)) return;
    if (phase !== "start" && !(phase === "touch" && active.has(key))) return;
    if (active.size >= MAX && !active.has(key)) return;
    active.set(key, {kind, until:Date.now()+TTL}); publish();
  }
  const subscribe = fn => { subscribers.add(fn); return () => subscribers.delete(fn); };
  const waitForeground = () => canStart() ? Promise.resolve() : new Promise(resolve => {
    const off = subscribe(() => { if (canStart()) { off(); resolve(); } });
  });
  root.DSQAndroidLifecycle = Object.freeze({get state(){return state;}, get managed(){return !!state;}, get accountRevision(){return accountRevision;}, canStart, capture, current, subscribe, waitForeground, isRestriction, activity});
  root.addEventListener(name, update);
  root.document?.addEventListener(name, update);
  root.addEventListener("storage", e => {
    if (!state || !/firebase|(?:^|[-_:])auth(?:$|[-_:])|access.?token|id.?token/i.test(String(e.key||""))) return;
    accountRevision++; revision++;
    for (const fn of [...subscribers]) try { fn(state, state, "account-change"); } catch {}
  });
  update();
})();

// One-shot WebExtension API compatibility for early document-start loaders.
// Orion/iOS can expose a working runtime without runtime.id, and some
// implementations accept only Promise calls (or only callback calls).
(() => {
  "use strict";
  if (globalThis.DSQBrowserApiCompat?.version >= 2) return;

  // Prefer Chromium's chrome API, but a browser API may be the only working
  // implementation in Firefox/Orion. Do not treat a failed read as empty data.
  function uniqueProviders(getter) {
    const providers = [getter(globalThis.chrome), getter(globalThis.browser)];
    return providers.filter((value, index) => value && providers.indexOf(value) === index);
  }

  function readLocal(keys) {
    const lifecycle = globalThis.DSQAndroidLifecycle;
    if (lifecycle?.canStart() === false) return Promise.resolve(null);
    const ownership = lifecycle?.capture();
    const providers = uniqueProviders(root => root?.storage?.local)
      .filter(store => typeof store.get === "function");
    if (!providers.length) return Promise.resolve(null);
    return new Promise(resolve => {
      let done = false;
      let sourceIndex = 0;
      let sourceTimer = null;
      const deadline = setTimeout(() => finish(null), 6500);
      function finish(value) {
        if (done) return;
        done = true;
        clearTimeout(deadline);
        clearTimeout(sourceTimer);
        resolve(lifecycle?.current(ownership) !== false && value && typeof value === "object" && !Array.isArray(value) ? value : null);
      }
      function nextProvider() {
        if (done) return;
        clearTimeout(sourceTimer);
        if (sourceIndex >= providers.length) return finish(null);
        const storage = providers[sourceIndex++];
        let active = true;
        const complete = (value, failed = false) => {
          if (done || !active) return;
          active = false;
          clearTimeout(sourceTimer);
          if (globalThis.DSQAndroidLifecycle?.isRestriction(value)) return finish(null);
          if (failed || !value || typeof value !== "object" || Array.isArray(value)) nextProvider();
          else finish(value);
        };
        if (sourceIndex < providers.length) {
          // Only try a second API after a stalled primary. Do not duplicate
          // normal storage reads or hold a failing API open indefinitely.
          sourceTimer = setTimeout(() => complete(null, true), 3200);
        }
        const callback = value => {
          let error = false;
          try { error = !!(globalThis.chrome?.runtime?.lastError || globalThis.browser?.runtime?.lastError); }
          catch { error = true; }
          complete(value, error);
        };
        const accept = (result, retryWithoutCallback = false) => {
          if (result && typeof result.then === "function") {
            Promise.resolve(result).then(value => complete(value), () => {
              if (retryWithoutCallback) readWithoutCallback();
              else complete(null, true);
            });
          } else if (result && typeof result === "object") complete(result);
          else if (!retryWithoutCallback) complete(null, true);
        };
        // Some Promise-only shims reject a callback asynchronously instead of
        // throwing. Retry once without a callback; never retry a valid read.
        function readWithoutCallback() {
          if (!active || done) return;
          try { accept(storage.get(keys)); }
          catch { complete(null, true); }
        }
        try { accept(storage.get(keys, callback), true); }
        catch { readWithoutCallback(); }
      }
      nextProvider();
    });
  }

  function watchLocal(handler) {
    const events = uniqueProviders(root => root?.storage?.onChanged);
    for (const event of events) {
      if (typeof event.addListener !== "function") continue;
      try { event.addListener(handler); return true; } catch {}
    }
    return false;
  }

  function listenRuntime(handler) {
    const events = uniqueProviders(root => root?.runtime?.onMessage);
    for (const event of events) {
      if (typeof event.addListener !== "function") continue;
      try { event.addListener(handler); return true; } catch {}
    }
    return false;
  }

  function extensionUrl(relativePath) {
    const runtimes = uniqueProviders(root => root?.runtime);
    for (const runtime of runtimes) {
      if (typeof runtime.getURL !== "function") continue;
      try {
        const url = runtime.getURL(relativePath);
        // Native WebView wrappers can return app-local HTTPS or asset URLs;
        // trust only getURL() from the extension runtime, never page input.
        if (typeof url === "string" && url.trim()) return url;
      } catch {}
    }
    return null;
  }

  globalThis.DSQBrowserApiCompat = Object.freeze({ version: 2, readLocal, watchLocal, listenRuntime, extensionUrl });
})();
