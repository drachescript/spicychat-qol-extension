// Start after core scheduler, diagnostics, and split runtime modules are registered.
if (!window.__DSQ_TAB_GATE__?.paused) {
  const DS = window.DragonScriptQoL;
  if (DS?.isQuickDislikeJobDocument?.()) {
    DS.markRuntimeStartup?.("worker");
  } else if (typeof DS?.startMainRuntime === "function") {
    Promise.resolve(DS.startMainRuntime()).catch(error => {
      // State is recorded by main.js; avoid an unhandled startup rejection.
      console.error("[DragonScript QoL] Main startup failed", String(error?.name || "Error"));
    });
  } else if (DS) {
    // A late scheduler factory can defer main.js startup briefly. Its successful
    // initialization consumes this flag and starts the runtime exactly once.
    DS.__qolMainStartupPending = true;
  }
}
