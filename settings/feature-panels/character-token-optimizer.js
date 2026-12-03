// Feature-owned Settings panel; remains independent of the Creation Audit checkbox.
(() => {
  "use strict";
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) && !profile.features.includes("character-token-optimizer")) return;
  const host = document.getElementById("ds-feature-panel-character-token-optimizer");
  if (!host) return;
  const card = document.createElement("section"); card.className = "card"; card.id = "characterTokenOptimizerCard";
  const heading = document.createElement("h2"); heading.textContent = "Character Token Optimizer";
  const row = document.createElement("label"); row.className = "row";
  const check = document.createElement("input"); check.type = "checkbox"; check.id = "enableCharacterTokenOptimizer";
  const text = document.createElement("span"); text.textContent = "Show Optimize Tokens in Chatbot, Persona and supported Lorebook editors";
  const hint = document.createElement("p"); hint.className = "hint";
  hint.textContent = "Shows native counts where available and local estimates, formatting and repeated-text checks, and editable previews. Download or import public Archive recommendations from the optimizer. Compare provisional combined Lorebook context from local candidate files or manually selected backup entries. Editor text and scenario inputs remain local. Review suggestions before applying; never saves or publishes automatically.";
  row.append(check, text); card.append(heading, row, hint); host.replaceWith(card);
  const readers = window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null);
  const loaders = window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null);
  readers.enableCharacterTokenOptimizer = () => !!document.getElementById("enableCharacterTokenOptimizer")?.checked;
  loaders.enableCharacterTokenOptimizer = settings => { check.checked = !!settings.enableCharacterTokenOptimizer; };
})();
