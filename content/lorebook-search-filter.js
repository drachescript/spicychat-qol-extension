if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL = window.DragonScriptQoL || {};
  // Native Narrow by Features replaces the old local search filter.
  // Retain cleanup hooks for existing runtime and old injected markup only.
  function cleanup() {
    document.getElementById("ds-lorebook-search-filter")?.remove();
    document.getElementById("ds-lorebook-search-filter-style")?.remove();
    for (const node of document.querySelectorAll(".ds-lorebook-search-filter-hidden, [data-ds-lorebook-search-hidden]")) {
      node.classList.remove("ds-lorebook-search-filter-hidden");
      node.removeAttribute("data-ds-lorebook-search-hidden");
    }
    try { sessionStorage.removeItem("ds-qol-lorebook-search-only-v1"); } catch {}
  }
  DS.removeLorebookSearchFilter = cleanup;
  DS.applyLorebookSearchFilter = cleanup;
})();
}
