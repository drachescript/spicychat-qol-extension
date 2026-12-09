
async function markUpdatesSeen() {
  const version = chrome.runtime.getManifest?.().version || "";
  if (!version) return;
  await storageSet({ [LAST_SEEN_VERSION_KEY]: version, [RELEASE_NOTICE_KEY]: null });
  applyFeatureChangeBadges(version);
  showSettingsToast("New/updated setting markers cleared.");
}

function promiseWithTimeout(promise, timeoutMs, label = "operation") {
  let timer = 0;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

async function readBundledOptionsText(name) {
  const filename = String(name || "").trim();
  if (!filename) throw new Error("Missing bundled text filename");

  // Android Options is rendered from an in-memory HTML document. Older
  // WebView builds can leave fetch(CHANGELOG.md) pending forever even though
  // the APK already exposes the file through optionsReadBundledText. Prefer
  // that native path directly instead of depending on fetch interception.
  if (window.__spicyChatQolAndroidWebView || window.__spicyChatQolAndroidApp) {
    try {
      const bridge = window.flutter_inappwebview;
      if (bridge?.callHandler) {
        const text = await promiseWithTimeout(
          bridge.callHandler("optionsReadBundledText", filename),
          3500,
          `Android ${filename} bridge`
        );
        if (typeof text === "string" && text.trim()) return text;
      }
    } catch (error) {
      console.warn(`[DS Options] Native ${filename} read failed; trying packaged fetch.`, error);
    }
  }

  const url = chrome.runtime?.getURL?.(filename) || filename;
  const response = await promiseWithTimeout(
    fetch(url, { cache: "no-store" }),
    5000,
    `${filename} fetch`
  );
  if (!response?.ok) throw new Error(`${filename} returned HTTP ${response?.status || 0}`);
  return await promiseWithTimeout(response.text(), 3000, `${filename} text read`);
}

// The Markdown files are the single source of release history. Parse only
// headings and plain text, never execute or insert HTML from a release note.
function parseChangelogReleases(text) {
  const plain = value => String(value || "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").trim();
  const releases = [];
  let release = null, group = null;
  for (const raw of String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (/^##\s+/.test(line)) {
      release = { title: plain(line.replace(/^##\s+/, "")), groups: [] };
      releases.push(release); group = null;
    } else if (release && /^###\s+/.test(line)) {
      group = { title: plain(line.replace(/^###\s+/, "")), items: [] };
      release.groups.push(group);
    } else if (release && line && !/^#/.test(line)) {
      if (!group) { group = { title: "", items: [] }; release.groups.push(group); }
      const bullet = /^[-*]\s+/.test(line);
      // Portable Markdown comments are hidden by ordinary Markdown readers.
      // They identify local controls only; they are never interpreted as URLs.
      const settingIds = [];
      const content = plain(line.replace(/^[-*]\s+/, "").replace(/<!--\s*qol-setting:([A-Za-z][A-Za-z0-9_-]{0,79})\s*-->/g, (_, id) => {
        if (!settingIds.includes(id) && settingIds.length < 4) settingIds.push(id);
        return "";
      }));
      if (content) group.items.push({ text: content, bullet, settingIds });
    }
  }
  return releases.filter(release => release.groups.some(group => group.items.length));
}

function createChangelogRelease(release, latest = false) {
  const details = makeElement("details", { className: "changelog-version" });
  details.open = latest;
  const summary = makeElement("summary", { text: /^\d/.test(release.title) ? `v${release.title}` : release.title });
  if (latest) summary.append(makeElement("span", { className: "changelog-current-label", text: "Latest" }));
  details.append(summary);
  const entries = [];
  for (const group of release.groups) {
    const container = group.title ? makeElement("details", { className: "changelog-category" }) : makeElement("div", { className: "changelog-ungrouped" });
    if (group.title) {
      container.append(makeElement("summary", { text: group.title }));
      container.open = latest;
    }
    let list = null;
    const items = [];
    for (const item of group.items) {
      const node = makeElement(item.bullet ? "li" : "p", { text: item.text });
      if (item.bullet) {
        if (!list) { list = makeElement("ul"); container.append(list); }
        list.append(node);
      } else {
        list = null;
        container.append(node);
      }
      for (const id of item.settingIds || []) {
        // Avoid dangling shortcuts for omitted Lite modules when the target is
        // already known to be unavailable. Deferred panels are resolved only on click.
        const control = $(id);
        if (!control?.closest(".tab-page") && !window.dsqDeferredFeaturePanelTabForControl?.(id)) continue;
        const label = control?.closest("label")?.textContent?.trim() || (control?.matches("button") ? control.textContent.trim() : "") || id.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
        const link = makeElement("button", { className: "changelog-setting-link", text: (item.settingIds.length === 1 ? "Open setting" : `Open: ${label}`), attrs: { type: "button", title: label, "aria-label": `Open setting: ${label}` } });
        link.addEventListener("click", () => {
          const unavailable = () => showSettingsToast("This setting is unavailable in this build or could not be loaded.");
          if (!revealSettingsTarget(id, { exactControl: true, onMissing: unavailable })) unavailable();
        });
        node.append(document.createTextNode(" "), link);
      }
      items.push({ node, text: item.text });
    }
    details.append(container);
    entries.push({ container, title: group.title, items });
  }
  return { details, title: release.title, entries };
}

async function loadChangelog({ force = false } = {}) {
  const host = $("changelogContent");
  if (!host || host.dataset.loading === "1" || (!force && host.dataset.loaded === "1")) return;
  host.dataset.loading = "1";
  delete host.dataset.loaded;
  host.textContent = "Loading changelog...";
  try {
    const releases = parseChangelogReleases(await readBundledOptionsText("CHANGELOG.md"));
    if (!releases.length) throw new Error("No release entries found");
    const current = releases.map((release, i) => createChangelogRelease(release, i === 0));
    let archived = [], archivePromise = null, archiveLoaded = false;
    let searchStates = null;
    const toolbar = makeElement("div", { className: "changelog-toolbar" });
    const search = makeElement("input", { attrs: { type: "search", placeholder: "Search release notes…", "aria-label": "Search release notes", autocomplete: "off" } });
    const includeArchive = makeElement("button", { text: "Search older releases", attrs: { type: "button" } });
    const expand = makeElement("button", { text: "Expand all", attrs: { type: "button" } });
    const collapse = makeElement("button", { text: "Collapse all", attrs: { type: "button" } });
    const status = makeElement("p", { className: "hint", attrs: { role: "status" } });
    toolbar.append(search, includeArchive, expand, collapse);
    const recent = makeElement("div", { className: "changelog-older-list" }, current.map(item => item.details));
    const archive = makeElement("details", { className: "changelog-older" });
    const archiveTitle = makeElement("summary", { text: "Archived releases — v0.1 & v0.2" });
    const archiveBody = makeElement("div", { className: "changelog-older-list" });
    archive.append(archiveTitle, archiveBody);
    const allReleases = () => [...current, ...archived];
    const allDetails = () => [archive, ...allReleases().flatMap(item => [item.details, ...item.entries.map(group => group.container).filter(node => node.tagName === "DETAILS")])];
    function applySearch() {
      const query = search.value.trim().toLocaleLowerCase();
      if (query && !searchStates) searchStates = new Map(allDetails().map(node => [node, node.open]));
      let count = 0, archiveCount = 0;
      for (const release of allReleases()) {
        const releaseMatch = !query || (`v${release.title}`).toLocaleLowerCase().includes(query);
        let matched = false;
        for (const group of release.entries) {
          const groupMatch = releaseMatch || group.title.toLocaleLowerCase().includes(query);
          let any = false;
          for (const item of group.items) {
            const hit = groupMatch || item.text.toLocaleLowerCase().includes(query);
            item.node.hidden = !hit; any ||= hit;
          }
          group.container.hidden = !any;
          if (query && any && group.container.tagName === "DETAILS") group.container.open = true;
          matched ||= any;
        }
        release.details.hidden = !matched;
        if (matched) { count++; if (archived.includes(release)) archiveCount++; if (query) release.details.open = true; }
      }
      // Keep the archive disclosure available even when current search has no hits.
      if (query && archiveLoaded && archiveCount) archive.open = true;
      if (!query && searchStates) {
        for (const [node, open] of searchStates) node.open = open;
        searchStates = null;
      }
      status.textContent = `${count} ${query ? "matching " : ""}release sections${archiveLoaded ? " · includes archived history" : " · older history not loaded"}`;
    }
    async function loadArchive() {
      if (archiveLoaded) return true;
      if (archivePromise) return archivePromise;
      archiveBody.textContent = "Loading older releases…";
      archivePromise = (async () => {
        try {
          const old = parseChangelogReleases(await readBundledOptionsText("CHANGELOG-LEGACY.md"));
          if (!old.length) throw new Error("No archived entries found");
          archived = old.map(release => createChangelogRelease(release));
          if (searchStates) for (const item of archived) {
            searchStates.set(item.details, false);
            for (const group of item.entries) if (group.container.tagName === "DETAILS") searchStates.set(group.container, false);
          }
          archiveBody.replaceChildren(...archived.map(item => item.details));
          archiveLoaded = true;
          archiveTitle.textContent = `Archived releases — v0.1 & v0.2 (${archived.length})`;
          includeArchive.hidden = true;
          applySearch(); return true;
        } catch (error) {
          console.warn("[DS Options] Could not load archived changelog", error);
          const note = makeElement("p", { className: "hint", text: "Older release notes could not be loaded from this installation. Current release notes are still available." });
          const retry = makeElement("button", { text: "Retry older releases", attrs: { type: "button" } });
          retry.addEventListener("click", loadArchive);
          const online = makeElement("a", { text: "Read archived notes on GitHub", attrs: { href: "https://github.com/drachescript/spicychat-qol-extension/blob/main/CHANGELOG-LEGACY.md", target: "_blank", rel: "noopener noreferrer" } });
          archiveBody.replaceChildren(note, retry, online); return false;
        } finally { archivePromise = null; }
      })();
      return archivePromise;
    }
    archive.addEventListener("toggle", () => { if (archive.open && !archiveLoaded && !archiveBody.childNodes.length) loadArchive(); });
    includeArchive.addEventListener("click", () => { archive.open = true; loadArchive(); });
    search.addEventListener("input", applySearch);
    const setAll = open => {
      // Do not fetch archived notes just because the user expands the current series.
      for (const node of allDetails()) {
        if (node === archive && !archiveLoaded && open) continue;
        node.open = open && !node.hidden;
        if (searchStates) searchStates.set(node, node.open);
      }
    };
    expand.addEventListener("click", () => setAll(true));
    collapse.addEventListener("click", () => setAll(false));
    host.replaceChildren(toolbar, status, recent, archive);
    applySearch();
    host.dataset.loaded = "1";
  } catch (error) {
    console.error("[DS Options] Could not load changelog", error);
    const message = makeElement("span", { text: "Could not load the changelog. " });
    const retry = makeElement("button", { text: "Retry", attrs: { type: "button" } });
    retry.addEventListener("click", () => loadChangelog({ force: true }));
    host.replaceChildren(message, retry);
  } finally {
    delete host.dataset.loading;
  }
}
