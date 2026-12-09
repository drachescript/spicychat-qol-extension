// Passive snapshot only: reads SpicyChat's currently visible Rulebook HUD.
// Never infer a missing/unlisted Rulebook from an absent HUD or export
// creator-only influence instructions.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const tidy = value => String(value || "").replace(/\s+/g, " ").trim();
  function nativeClock() {
    const labels = [...document.querySelectorAll('[data-testid="RulebookMeterPanelCard-story-clock"] [data-testid="RulebookMeterPanelCard-ClockLabel"]')];
    if (labels.length !== 1) return null;
    const label = tidy(labels[0].textContent);
    const match = label.match(/^Day (\d+)\s*[·•]\s*(\d{1,2}):(\d{2})$/i);
    if (!match || Number(match[1]) < 1 || Number(match[2]) > 23 || Number(match[3]) > 59) return null;
    return {source:'native-mounted-story-clock',label,day:Number(match[1]),hour:Number(match[2]),minute:Number(match[3])};
  }
  function nativeJournals() {
    return [...document.querySelectorAll('[data-testid="JournalTimeline"]')].slice(0,20).map(timeline => {
      const container = timeline.parentElement;
      const id = String(container?.id || '').match(/^rulebook-panel-card-(.+)$/)?.[1] || null;
      const entries = [...timeline.querySelectorAll('[data-testid="JournalTimeline-Entry"]')].slice(0,1000).map(entry => ({
        when:tidy(entry.querySelector('[data-testid="JournalTimeline-Entry-When"]')?.textContent) || null,
        label:tidy(entry.querySelector('[data-testid="JournalTimeline-Entry-Label"]')?.textContent)
      })).filter(entry => entry.label);
      return {source:'native-mounted-journal',meterId:id,label:tidy(timeline.querySelector('[data-testid="JournalTimeline-Label"]')?.textContent)||null,
        reportedCountLabel:tidy(timeline.querySelector('[data-testid="JournalTimeline-Count"]')?.textContent)||null,
        entries,complete:false};
    });
  }
  function snapshot() {
    const panel = document.querySelector('[data-testid="RulebookMeterPanel"]');
    const storyClock = nativeClock(), journals = nativeJournals();
    if (!panel && !storyClock && !journals.length) return null;
    const meters = [...(panel?.querySelectorAll('[data-testid^="RulebookMeterPanel-Meter-"]') || [])].map(node => {
      const id = String(node.getAttribute("data-testid") || "").replace("RulebookMeterPanel-Meter-", "");
      const labelValue = tidy(node.getAttribute("aria-label"));
      const valueText = tidy(node.querySelector(`[data-testid="RulebookMeterPanel-Value-${CSS.escape(id)}"]`)?.textContent);
      const numericValue = Number(valueText);
      const meter = { id, label: tidy(labelValue.replace(/:\s*[-+]?\d+(?:\.\d+)?\s*$/, "")) };
      if (valueText && Number.isFinite(numericValue)) meter.value = numericValue;
      return meter;
    }).filter(meter => meter.id && meter.label);
    const foot = tidy(document.querySelector('[data-testid="RulebookExplanationSheet-RulebookLine"]')?.textContent);
    const name = foot.match(/Rulebook:\s*(.+?)\s+v\d+\s+by\s+@/i)?.[1] || null;
    const id = tidy(panel?.getAttribute("data-rulebook-id") || panel?.closest("[data-rulebook-id]")?.getAttribute("data-rulebook-id"));
    const status = tidy(document.querySelector('[data-testid="RulebookStatusLine"], [data-testid="RulebookHud-StatusLine"], [data-rulebook-status-line]')?.textContent);
    return { source: "visible-rulebook-hud-at-export", capturedAt: new Date().toISOString(),
      ...(name ? { name } : {}), ...(id ? { id } : {}), ...(status ? { status } : {}), meters, ...(storyClock ? {storyClock} : {}), ...(journals.length ? {journals} : {}) };
  }
  window.DragonScriptQoL ||= {};
  window.DragonScriptQoL.snapshotVisibleRulebook = snapshot;
  window.DragonScriptQoL.getMountedNativeStoryClock = nativeClock;
  window.DragonScriptQoL.getMountedNativeJournals = nativeJournals;
})();
}
