if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const STYLE_ID = "ds-qol-accessibility-style";
  const QOL_SURFACES = [
    "#ds-chat-search-panel",
    "#ds-memory-bulk-toolbar",
    ".ds-formatting-toolbar",
    ".ds-smart-filter-toolbar",
    ".ds-recommendation-toolbar",
    ".ds-bot-organizer-popover",
    ".ds-android-qol-menu",
    ".ds-favorite-history-dialog",
    ".ds-character-profile-dialog",
    ".ds-tool-modal-dialog",
    "#ds-chat-export-modal .ds-export-dialog"
  ].join(",\n");

  function allowedScale(value, fallback = 100) {
    const number = Number(value);
    return [80, 90, 100, 110, 125, 150].includes(number) ? number : fallback;
  }

  function lineHeightFor(value) {
    if (value === "comfortable") return "1.55";
    if (value === "spacious") return "1.75";
    return "";
  }

  DS.applyAccessibilitySettings = function applyAccessibilitySettings() {
    const settings = DS.state?.settings || {};
    const enabled = settings.enabled !== false;
    const uiScale = enabled ? allowedScale(settings.qolInterfaceScale) : 100;
    const chatScale = enabled ? allowedScale(settings.chatTextScale) : 100;
    const lineMode = enabled && ["native", "comfortable", "spacious"].includes(settings.chatLineSpacing)
      ? settings.chatLineSpacing
      : "native";
    const lineHeight = lineHeightFor(lineMode);
    const compactCards = enabled && settings.mobileCardColumns === "two";
    const signature = `${uiScale}|${chatScale}|${lineMode}|${compactCards}`;

    if (DS.state.accessibilityStyleSignature === signature && document.getElementById(STYLE_ID)) return false;
    DS.state.accessibilityStyleSignature = signature;

    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      document.documentElement.appendChild(style);
    }

    const chatRules = [];
    // Prefer the native message-body marker. Only scale the innermost text
    // hosts, never a bubble column, its layout wrappers, or both a parent
    // and its child: percentage font sizes compound when applied twice.
    // Keep the old overflow-wrap fallback for older native message layouts.
    // Do not paint or reset native/custom bubble backgrounds here.
    const row = 'div[id^="message-"]';
    const body = '[data-testid="ChatBubble-Content"]';
    const textHost = ':is([data-testid="ChatMessageContentV2"], div[class*="overflow-wrap"])';
    const excluded = ':is(button, [role="button"], textarea, input, select, [contenteditable="true"], [data-ds-owned="1"], .ds-generation-metadata, .ds-message-quick-actions, .ds-translation-output)';
    const safeHost = `:not(${excluded}, ${excluded} *, [data-chat-bubble-side], [data-testid="ChatBubble-Column"], [class*="!max-w-[650px]"])`;
    const leaf = `${textHost}:not(:has(${textHost}))${safeHost}`;
    const hosts = [
      `${row} ${body} ${leaf}`,
      `${row} ${body}:not(:has(${textHost}))${safeHost}`,
      `${row}:not(:has(${body})) ${leaf}`
    ];
    const textDescendants = hosts.map(host => `${host} :is(p, span, li, blockquote):not(${excluded}, ${excluded} *)`);
    if (chatScale !== 100) {
      chatRules.push(`
        ${hosts.join(",\n")} {
          font-size: ${chatScale}% !important;
        }
        ${textDescendants.join(",\n")} {
          font-size: inherit;
        }
      `);
    }
    if (lineHeight) {
      chatRules.push(`
        ${[...hosts, ...textDescendants].join(",\n")} {
          line-height: ${lineHeight} !important;
        }
      `);
    }

    const uiRule = uiScale === 100 ? "" : `
      ${QOL_SURFACES} {
        zoom: ${uiScale / 100};
      }
    `;

    // Match only known native card grids; never change global site zoom or
    // the native message/composer layout. CSS handles future mounted cards.
    const cardRule = compactCards ? `
      @media (max-width: 700px) {
        div.grid[style*="grid-template-columns"]:has(> [data-testid="Hits-HitCard"] [data-testid="CharacterCard"]),
        div.grid[style*="grid-template-columns"]:has(> [data-testid="CharacterCard"]) {
          grid-template-columns: repeat(2,minmax(0,1fr)) !important;
        }
      }
    ` : "";
    style.textContent = `${chatRules.join("\n")}\n${uiRule}\n${cardRule}\n#ds-chat-export-modal .ds-export-dialog { --ds-export-scale: ${uiScale / 100}; }`;
    return true;
  };
})();

}
