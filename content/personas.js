if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;
  let personaPickerLightweightLastRun = 0;
  let lastPersonaPickerRoot = null;
  let lastPersonaPickerOptions = null;
  let lastPersonaPickerSignature = '';
  const acceptedPersonaPrompts = new WeakSet();


  function cleanText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function waitFor(check, timeout = 4500, step = 150) {
    return new Promise(resolve => {
      const started = Date.now();

      const tick = () => {
        const value = check();
        if (value) {
          resolve(value);
          return;
        }

        if (Date.now() - started >= timeout) {
          resolve(null);
          return;
        }

        setTimeout(tick, step);
      };

      tick();
    });
  }

  function labelLooksBad(text) {
    const normalized = DS.normalize(text);

    return (
      !text ||
      text.length > 120 ||
      ["default", "back", "yes", "no", "manage personas", "search"].includes(normalized) ||
      normalized.includes("change persona") ||
      normalized.includes("manage personas")
    );
  }



  function cleanPersonaName(value) {
    const localClean = cleanText(value)
      .replace(/\s*\bDefault\b\s*$/i, "")
      .replace(/Default$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (typeof DS.cleanPersonaName === "function") {
      return DS.cleanPersonaName(localClean);
    }

    return localClean;
  }

  function looksLikeNonPersonaChoice(text) {
    const value = DS.normalize(cleanPersonaName(text));
    const compact = value.replace(/[^a-z0-9]+/g, "");

    // Payment labels sometimes arrive as one glued-together text node, e.g.
    // "CryptocurrenciesOne time payment". Check both normal and compact text
    // so those cannot survive just because there is no word boundary.
    const blockedFragments = [
      "creditcard",
      "debitcard",
      "venmo",
      "alipay",
      "paypal",
      "applepay",
      "googlepay",
      "klarna",
      "cashapp",
      "onetimepayment",
      "paymentmethod",
      "cryptocurrency",
      "cryptocurrencies",
      "paywith"
    ];

    return blockedFragments.some(fragment => compact.includes(fragment));
  }

  function personaNameLooksGood(text) {
    const value = cleanPersonaName(text);
    const normalized = DS.normalize(value);

    return !!(
      value &&
      value.length <= 80 &&
      !labelLooksBad(value) &&
      !looksLikeNonPersonaChoice(value) &&
      normalized !== "default" &&
      !normalized.includes("chat with") &&
      !normalized.includes("don't show") &&
      !normalized.includes("dont show")
    );
  }

  function labelLooksLikePersonaChoice(label) {
    if (!label) return false;

    const input = label.querySelector("input[type='radio'][value]");
    if (!input) return false;

    // Native picker rows have a stable identifier, even without an avatar or
    // an English heading (the new full-screen picker asks who will chat).
    if (label.closest('[data-testid="ChoosePersona-PersonaOptions"]') &&
        input.name === 'ChoosePersona-Persona' &&
        label.querySelector('[data-testid="PersonaCard-Name"]')) return true;

    // A persona row should have an avatar. Payment choices can have logos too,
    // so an image by itself is not enough to prove this is the persona picker.
    const avatar = label.querySelector("img[src], img[alt]");
    if (!avatar) return false;

    // Reject obvious non-persona radio choices before looking at ancestors.
    if (looksLikeNonPersonaChoice(label.textContent || "")) return false;

    let node = label;

    for (let i = 0; node && i < 9; i++, node = node.parentElement) {
      if (node === document.body || node.id === "root") break;

      const text = DS.normalize(node.textContent || "");
      const hasStrongPersonaContext =
        text.includes("change persona") ||
        text.includes("choose persona") ||
        text.includes("choose a persona") ||
        text.includes("select persona") ||
        text.includes("select a persona") ||
        text.includes("manage personas");

      const hasChatWithButton = !!node.querySelector(
        "button [data-translate-key='chat:modal.choosePersona.cta.chatWith'], " +
        "button[data-translate-key='chat:modal.choosePersona.cta.chatWith']"
      );

      if (hasStrongPersonaContext || hasChatWithButton) return true;

      // Once we hit the actual dialog/overlay containing this radio choice,
      // stop. Otherwise climbing farther can reach the QoL panel's own
      // "Persona switch" text and accidentally bless an unrelated modal.
      const isDialogBoundary =
        node.getAttribute?.("role") === "dialog" ||
        node.getAttribute?.("aria-modal") === "true" ||
        (node.classList?.contains("fixed") &&
          node.querySelector("input[type='radio'][value]"));

      if (isDialogBoundary) break;
    }

    return false;
  }

  function sanitizeSavedPersonas(personas) {
    return (personas || []).filter(persona => {
      const name = cleanPersonaName(persona?.name || persona?.label || "");
      return personaNameLooksGood(name);
    });
  }

  function isPersonasListPage() {
    return location.pathname === "/personas" || location.pathname === "/personas/";
  }

  function cleanupPersonaDescriptionExpansion() {
    DS.qsa(".ds-persona-description-expanded, [data-ds-persona-toggle-expanded]").forEach(el => {
      el.classList.remove("ds-persona-description-expanded");
      delete el.dataset.dsPersonaDescriptionExpanded;
      delete el.dataset.dsPersonaToggleExpanded;
    });

    DS.qsa(".ds-persona-description-toggle").forEach(button => button.remove());
  }

  function findPersonaCard(link) {
    return (
      link?.closest?.("div[tabindex='-1']") ||
      link?.closest?.("div[class*='rounded-large']") ||
      link?.parentElement?.parentElement ||
      null
    );
  }

  function findPersonaDescription(card) {
    if (!card) return null;

    const direct = card.querySelector("[data-testid='PersonaCard-Highlights'], span.line-clamp-3, span[class*='line-clamp-3']");
    if (direct && cleanText(direct.textContent).length > 20) return direct;

    return DS.qsa("span", card)
      .filter(el => !el.classList.contains("font-bold") && !el.closest?.(".ds-persona-id-panel"))
      .filter(el => cleanText(el.textContent).length > 40)
      .sort((a, b) => cleanText(b.textContent).length - cleanText(a.textContent).length)[0] || null;
  }

  function setPersonaDescriptionExpanded(description, toggle, expanded) {
    // React/persona refreshes may call this repeatedly with unchanged state.
    // Avoid attribute/text writes that wake observers and replace text nodes.
    if (description.classList.contains("ds-persona-description-expanded") !== expanded) {
      description.classList.toggle("ds-persona-description-expanded", expanded);
    }
    if (expanded) {
      if (description.dataset.dsPersonaDescriptionExpanded !== "1") description.dataset.dsPersonaDescriptionExpanded = "1";
    } else if (description.hasAttribute("data-ds-persona-description-expanded")) {
      delete description.dataset.dsPersonaDescriptionExpanded;
    }
    const state = expanded ? "1" : "0";
    const aria = expanded ? "true" : "false";
    const label = expanded ? "Show less" : "Show more";
    if (toggle.dataset.dsExpanded !== state) toggle.dataset.dsExpanded = state;
    if (toggle.getAttribute("aria-expanded") !== aria) toggle.setAttribute("aria-expanded", aria);
    if (toggle.textContent !== label) toggle.textContent = label;
  }

  function ensurePersonaDescriptionToggle(card, description) {
    if (!card || !description) return null;

    // 0.1.8.56-0.1.8.63 expanded every description immediately. Strip that
    // old state unless this page's new toggle explicitly expanded the card.
    if (description.dataset.dsPersonaToggleExpanded !== "1") {
      if (description.classList.contains("ds-persona-description-expanded")) description.classList.remove("ds-persona-description-expanded");
      if (description.hasAttribute("data-ds-persona-description-expanded")) delete description.dataset.dsPersonaDescriptionExpanded;
    }

    const textLength = cleanText(description.textContent).length;
    const visiblyClamped = !!(description.clientHeight && description.scrollHeight > description.clientHeight + 1);
    const needsToggle = visiblyClamped || textLength > 100;

    let toggle = card.querySelector(".ds-persona-description-toggle");
    if (!needsToggle) {
      toggle?.remove();
      if (description.classList.contains("ds-persona-description-expanded")) description.classList.remove("ds-persona-description-expanded");
      if (description.hasAttribute("data-ds-persona-description-expanded")) delete description.dataset.dsPersonaDescriptionExpanded;
      if (description.hasAttribute("data-ds-persona-toggle-expanded")) delete description.dataset.dsPersonaToggleExpanded;
      return null;
    }

    if (toggle && toggle._dsPersonaDescription !== description) {
      toggle.remove();
      toggle = null;
    }

    if (!toggle) {
      toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "ds-inline-expand-toggle ds-persona-description-toggle";
      toggle.textContent = "Show more";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Expand persona description");

      const footer = description.parentElement || card;
      footer.appendChild(toggle);
      toggle._dsPersonaDescription = description;

      toggle.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();

        const expanded = toggle.dataset.dsExpanded !== "1";
        description.dataset.dsPersonaToggleExpanded = expanded ? "1" : "0";
        setPersonaDescriptionExpanded(description, toggle, expanded);
      });
    }

    const expanded = description.dataset.dsPersonaToggleExpanded === "1";
    setPersonaDescriptionExpanded(description, toggle, expanded);
    return toggle;
  }

  DS.applyPersonaDescriptionExpansion = function applyPersonaDescriptionExpansion() {
    const settings = DS.state.settings || {};
    const picker = isPersonasListPage() ? findPersonaPicker() : null;
    const enabled = !!(settings.enabled && settings.expandPersonaDescriptions && isPersonasListPage() && !picker);

    if (!enabled) {
      cleanupPersonaDescriptionExpansion();
      return;
    }

    const activeToggles = new Set();
    const activeDescriptions = new Set();

    const cards = picker ? DS.qsa("label", picker).filter(labelLooksLikePersonaChoice) : DS.qsa("a[aria-label='edit-persona'][href*='/personas/edit/']").map(findPersonaCard).filter(Boolean);
    cards.forEach(card => {
      const description = findPersonaDescription(card);
      if (!description) return;

      const toggle = ensurePersonaDescriptionToggle(card, description);
      if (toggle) activeToggles.add(toggle);
      activeDescriptions.add(description);
    });

    DS.qsa(".ds-persona-description-toggle").forEach(toggle => {
      if (!activeToggles.has(toggle)) toggle.remove();
    });

    DS.qsa(".ds-persona-description-expanded").forEach(description => {
      if (!activeDescriptions.has(description)) {
        description.classList.remove("ds-persona-description-expanded");
        delete description.dataset.dsPersonaDescriptionExpanded;
        delete description.dataset.dsPersonaToggleExpanded;
      }
    });
  };

  // My Personas: only count the live site cards. Do not use locally saved
  // personas: that archive may contain personas no longer on the account.
  function livePersonaCount() {
    const ids = new Set();
    for (const link of document.querySelectorAll("a[aria-label='edit-persona'][href*='/personas/edit/']")) {
      const id = String(link.getAttribute("href") || "").match(/\/personas\/edit\/([^/?#]+)/i)?.[1];
      if (id) ids.add(id.toLowerCase());
    }
    return ids.size;
  }

  // The exact account quota wins. The subscription portal's verified plan
  // identifiers use paid_minimal/basic/premium (also inside purchase-option
  // IDs such as sc-usd-1y-paid_basic-199.95). Only exact tier tokens or
  // those structured plan IDs are recognized; generic paid roles are not.
  const PERSONA_PLAN_LIMITS = Object.freeze({
    free: 3,
    getataste: 10,
    truesupporter: 50,
    imallin: 100
  });
  const PERSONA_LIMIT_CHOICE_KEY = "dsPersonaLimitChoiceV1"; // existing v0.2.67 preference
  const PERSONA_LIMIT_OPTIONS = Object.freeze([
    ["auto", "Choose plan"],
    ["3", "Free (3)"],
    ["10", "Get A Taste (10)"],
    ["50", "True Supporter (50)"],
    ["100", "I'm All In (100)"]
  ]);
  let personaLimitChoice = "auto";
  let personaLimitChoiceRead = null;
  let personaAccountLimit = 0;
  let personaAccountLimitChecked = false;
  let personaAccountLimitPending = null;

  const PERSONA_ROLE_LIMITS = Object.freeze({
    paid_minimal: 10,
    paid_basic: 50,
    paid_premium: 100
  });
  function planLimitFromLabel(raw) {
    const clean = cleanText(raw).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]/g, "");
    // Visible portal plan names append the billing cadence, but a monthly
    // and annual plan of the same tier have the same persona quota.
    return PERSONA_PLAN_LIMITS[clean] || PERSONA_PLAN_LIMITS[clean.replace(/(?:annual|monthly|yearly)$/, "")] || 0;
  }
  function planLimitFromVerifiedCode(raw) {
    if (typeof raw !== "string") return 0;
    const code = raw.trim().toLowerCase();
    if (Object.hasOwn(PERSONA_ROLE_LIMITS, code)) return PERSONA_ROLE_LIMITS[code];
    // Price/billing details can change; require the exact bounded paid tier
    // component in a formatted SpicyChat plan code, not a fuzzy substring.
    const match = /^sc-[a-z]{3}-(?:1[mwy]|[0-9]+[dmy])-((?:paid_minimal|paid_basic|paid_premium))(?:-[0-9]+(?:\.[0-9]+)?)?$/.exec(code);
    return match ? PERSONA_ROLE_LIMITS[match[1]] : 0;
  }

  // Explicit quota > verified account subscription code > human plan name.
  // Do not infer account tiers from a public advert or save the user record.
  function accountPersonaLimit(response) {
    const user = response?.user || response?.data?.user ||
      (response?.data?.subscription || response?.data?.role ? response.data : null);
    if (!user || typeof user !== "object") return 0;
    const subscription = user.subscription && typeof user.subscription === "object" ? user.subscription : {};
    const sources = [user, subscription, user.limits, subscription.limits].filter(value => value && typeof value === "object");
    for (const source of sources) {
      for (const key of ["max_personas", "persona_limit", "personas_limit", "max_persona_count", "persona_slots", "maxPersonas", "personaLimit", "personaSlots"]) {
        const value = source[key];
        if (typeof value !== "number" && typeof value !== "string") continue;
        const numeric = Number(value);
        if (Number.isInteger(numeric) && [3, 10, 50, 100].includes(numeric)) return numeric;
      }
    }
    const status = cleanText(subscription.status).toLowerCase();
    if (status && !["active", "trialing", "trial", "grace_period"].includes(status)) return 0;
    for (const source of [subscription, user]) {
      for (const key of ["role", "subscription_role", "subscriptionRole", "plan_id", "planId", "plan_code", "planCode", "subscription_plan_id", "subscriptionPlanId"]) {
        const limit = planLimitFromVerifiedCode(source[key]);
        if (limit) return limit;
      }
    }
    for (const source of [subscription, user]) {
      for (const key of ["plan_name", "planName", "tier_name", "tierName", "subscription_plan", "subscriptionPlan"]) {
        const limit = planLimitFromLabel(source[key]);
        if (limit) return limit;
      }
    }
    for (const value of [subscription.name, subscription.plan, subscription.role, user.plan]) {
      if (typeof value !== "string") continue;
      const limit = planLimitFromLabel(value);
      if (limit) return limit;
    }
    return 0;
  }

  DS.parsePersonaAccountLimit = accountPersonaLimit;

  async function readPersonaLimitChoice() {
    if (!personaLimitChoiceRead) {
      personaLimitChoiceRead = (async () => {
        try {
          const stored = await DS.storageGet?.([PERSONA_LIMIT_CHOICE_KEY]);
          const value = String(stored?.[PERSONA_LIMIT_CHOICE_KEY] || "auto");
          personaLimitChoice = PERSONA_LIMIT_OPTIONS.some(([id]) => id === value) ? value : "auto";
        } catch { personaLimitChoice = "auto"; }
      })();
    }
    await personaLimitChoiceRead;
  }

  // Check only after the user enables this indicator. The optional, existing
  // authenticated read service is reused without exposing/storing credentials.
  // Custom Lite packages without that service still get the manual fallback.
  function requestPersonaAccountLimit() {
    if (personaAccountLimitChecked || personaAccountLimitPending ||
        !DS.state?.settings?.enabled || !DS.state.settings.showPersonaLimitIndicator ||
        !isPersonasListPage()) return;
    const request = DS.privateLorebookAuth?.request;
    if (typeof request !== "function") {
      personaAccountLimitChecked = true;
      return;
    }
    personaAccountLimitPending = Promise.resolve().then(() => typeof DS.readSubscriptionSnapshot === 'function'
      ? DS.readSubscriptionSnapshot().then(snapshot => snapshot.personaLimit)
      : request("/v2/users", "GET").then(accountPersonaLimit))
      .then(result => { personaAccountLimit = Number(result)||0; })
      .catch(() => { personaAccountLimit = 0; })
      .finally(() => {
        personaAccountLimitPending = null;
        personaAccountLimitChecked = true;
        if (DS.state?.settings?.enabled && DS.state.settings.showPersonaLimitIndicator && isPersonasListPage()) {
          DS.applyPersonaLimitIndicator?.();
        }
      });
  }

  // A plan label elsewhere in navigation (for example Voice's "I'm All In"
  // requirement) is *not* evidence of the current user's subscription.
  function nativePersonaLimit(create) {
    const ancestor = create?.closest("[role='group']") || create?.parentElement;
    const page = create?.closest("main") || document.querySelector("[data-testid='Personas-PageStaticMetaTags']")?.parentElement || document.body;
    if (!page) return 0;

    const quotaSelectors = [
      "[data-testid='PersonaLimit']", "[data-testid='PersonasLimit']",
      "[data-testid='Personas-Quota']", "[data-testid='PersonaCount']",
      "[data-testid='Personas-Count']"
    ];
    for (const container of [ancestor, ...quotaSelectors.flatMap(selector => [...page.querySelectorAll(selector)])]) {
      if (!container || container.closest?.("#ds-persona-limit-indicator")) continue;
      for (const el of container.querySelectorAll("span, small, p, output")) {
        if (el.closest("#ds-persona-limit-indicator") || el.children.length) continue;
        const label = cleanText(el.textContent);
        if (label.length > 90) continue;
        const match = label.match(/\b\d{1,3}\s*(?:\/|of)\s*(3|10|50|100)\s*(?:personas?\b|slots?\b|$)/i);
        if (match) return Number(match[1]);
      }
    }

    for (const node of [document.documentElement, page]) {
      if (!node) continue;
      const raw = node.getAttribute("data-current-subscription-plan") ||
        node.getAttribute("data-user-subscription-plan") ||
        node.getAttribute("data-account-subscription-plan");
      const limit = planLimitFromLabel(raw);
      if (limit) return limit;
    }
    for (const element of document.querySelectorAll(
      "[data-testid='CurrentSubscriptionPlan'],[data-testid='ActiveSubscriptionPlan'],[data-testid='AccountSubscriptionPlan']"
    )) {
      if (element.closest("#ds-persona-limit-indicator")) continue;
      const text = cleanText(element.textContent);
      if (text.length > 90) continue;
      const plan = text.replace(/^(?:current|active|your|account)\s+(?:subscription\s+)?plan\s*[:\-]?\s*/i, "");
      const limit = planLimitFromLabel(plan);
      if (limit) return limit;
    }
    return 0;
  }

  DS.applyPersonaLimitIndicator = async function applyPersonaLimitIndicator() {
    const indicatorId = "ds-persona-limit-indicator";
    const current = document.getElementById(indicatorId);
    if (!DS.state?.settings?.enabled || !DS.state.settings.showPersonaLimitIndicator || !isPersonasListPage()) {
      current?.remove();
      return;
    }

    // Put the count with the native page heading, like the Favorites count,
    // instead of beside the sticky Create New button at the foot of the page.
    // This heading is the site-provided translation target and is independent
    // of the active display language.
    const title = document.querySelector("[data-translate-key='personas:page.title']");
    const heading = title?.closest("p,h1,h2,h3");
    const headingArea = heading?.parentElement;
    if (!heading || !headingArea) { current?.remove(); return; }
    const create = document.querySelector("a[href$='/personas/create'],a[href*='/personas/create?']");

    await readPersonaLimitChoice();
    // Prefer the site's live quota. The account-specific read is best effort;
    // do not pause the page or guess from a generic subscription upsell.
    const nativeLimit = nativePersonaLimit(create);
    if (!nativeLimit) requestPersonaAccountLimit();

    let bar = current;
    if (!bar) {
      bar = document.createElement("div");
      bar.id = indicatorId;
      bar.dataset.dsOwned = "1";
      const countLabel = document.createElement("span");
      countLabel.dataset.dsPersonaLimitCount = "1";
      bar.append(countLabel);
    }
    // React can recreate the page header without removing a previous QoL
    // node. Reattach the same node (and its selector listener) safely.
    if (bar.parentElement !== headingArea || bar.previousElementSibling !== heading) {
      heading.insertAdjacentElement("afterend", bar);
    }

    const count = livePersonaCount();
    const detectedLimit = nativeLimit || personaAccountLimit;
    const limit = detectedLimit || Number(personaLimitChoice) || 0;
    const label = bar.querySelector("[data-ds-persona-limit-count]");
    const next = limit ? `${count} / ${limit} personas` : `${count} personas`;
    if (label && label.textContent !== next) label.textContent = next;

    let select = bar.querySelector("select[data-ds-persona-plan-fallback]");
    if (detectedLimit) {
      // Keep a previously chosen manual plan saved; automatic detection always
      // wins for display, and the manual fallback remains available later.
      select?.remove();
      bar.title = "Persona limit detected from SpicyChat's account information.";
    } else {
      if (!select) {
        select = document.createElement("select");
        select.dataset.dsPersonaPlanFallback = "1";
        select.setAttribute("aria-label", "Persona plan (manual fallback)");
        select.title = "SpicyChat did not provide a verified limit. Choose your plan manually; this does not change your subscription.";
        // Keep appearance entirely in the dedicated Persona feature CSS.
        // In particular, never use color:initial on <option> (unreadable
        // light popup with the site's dark theme, even without Dark Reader).
        for (const [value, title] of PERSONA_LIMIT_OPTIONS) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = title;
          select.append(option);
        }
        select.addEventListener("change", async () => {
          const choice = select.value;
          if (!PERSONA_LIMIT_OPTIONS.some(([id]) => id === choice)) return;
          personaLimitChoice = choice;
          try { await DS.storageSet?.({ [PERSONA_LIMIT_CHOICE_KEY]: choice }); }
          catch { select.title = "The plan choice could not be saved."; }
          DS.applyPersonaLimitIndicator?.();
        });
        bar.append(select);
      }
      if (select.value !== personaLimitChoice) select.value = personaLimitChoice;
      bar.title = personaLimitChoice === "auto"
        ? "Subscription limit not confirmed by SpicyChat. Choose a plan to show a manual estimate."
        : "Manual plan selection; this limit has not been verified against your subscription.";
    }
  };

  // The native editor can use the account's default Persona in its page
  // metadata even though the form belongs to a different Persona.
  let personaEditorTitleBinding = null;
  DS.releasePersonaEditorTitle = function releasePersonaEditorTitle() {
    const previous = personaEditorTitleBinding;
    personaEditorTitleBinding = null;
    previous?.observer.disconnect();
    previous?.input.removeEventListener("input", previous.sync);
  };
  DS.syncPersonaEditorTitle = function syncPersonaEditorTitle() {
    const route = location.pathname;
    const form = /^\/personas\/edit\/[^/]+\/?$/i.test(route) &&
      document.querySelector('[data-testid="PersonaForm-Form"]');
    const input = form?.querySelector?.('[data-testid="PersonaForm-NameInput"]');
    if (!DS.state.settings.enabled || !input?.isConnected) {
      DS.releasePersonaEditorTitle();
      return;
    }
    const title = document.querySelector("head > title");
    const og = document.querySelector('meta[property="og:title"]');
    if (personaEditorTitleBinding?.route === route && personaEditorTitleBinding.input === input &&
        personaEditorTitleBinding.title === title && personaEditorTitleBinding.og === og) {
      personaEditorTitleBinding.sync();
      return;
    }
    DS.releasePersonaEditorTitle();
    const sync = () => {
      if (location.pathname !== route || !DS.state.settings.enabled || !input.isConnected ||
          document.querySelector('[data-testid="PersonaForm-Form"]') !== form ||
          form.querySelector('[data-testid="PersonaForm-NameInput"]') !== input) return;
      const name = String(input.value || "").trim();
      if (!name) return;
      const correct = value => /^(Edit ).+(['’]s Persona - Spicychat)$/i.test(value)
        ? value.replace(/^(Edit ).+(['’]s Persona - Spicychat)$/i, (_, prefix, suffix) => prefix + name + suffix)
        : value;
      const title = document.title, corrected = correct(title);
      if (title !== corrected) document.title = corrected;
      const og = document.querySelector('meta[property="og:title"]');
      if (og) {
        const value = og.getAttribute("content") || "", next = correct(value);
        if (value !== next) og.setAttribute("content", next);
      }
    };
    // Observe only editor-page metadata: React may update it after mounting.
    const observer = new MutationObserver(sync);
    if (title) observer.observe(title, { childList: true, characterData: true, subtree: true });
    if (og) observer.observe(og, { attributes: true, attributeFilter: ["content"] });
    input.addEventListener("input", sync);
    personaEditorTitleBinding = { route, input, title, og, observer, sync };
    sync();
  };

  function renderPersonaIdPanel(host,id,people){
    const engine=globalThis.DSQPersonaRules;if(!host||!engine?.uuid.test(id||''))return;
    const mini=engine.miniId(id,people),native=id.toLowerCase(),signature=mini+'|'+native;
    let panel=host.querySelector(':scope > .ds-persona-id-panel');
    if(panel?.dataset.signature===signature)return;
    panel?.remove();panel=document.createElement('div');panel.className='ds-persona-id-panel';panel.dataset.dsOwned='1';panel.dataset.signature=signature;
    panel.style.cssText='display:flex;flex-direction:column;gap:3px;max-width:100%;min-width:0;grid-column:1 / -1;overflow-wrap:anywhere;font-size:12px;margin:6px 0';
    for(const [label,value] of [['QoL ID',mini],['Native ID',native]]){
      const row=document.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-width:0';
      const text=document.createElement('span');text.textContent=label+': '+value;text.style.cssText='overflow-wrap:anywhere;min-width:0';
      const copy=document.createElement('button');copy.type='button';copy.textContent='Copy';copy.setAttribute('aria-label','Copy '+label);
      copy.onclick=async event=>{event.preventDefault();event.stopPropagation();try{await navigator.clipboard.writeText(value);DS.setQuickStatus?.(label+' copied.');}catch{DS.setQuickStatus?.('Clipboard unavailable; select the ID to copy it.');}};
      row.append(text,copy);panel.append(row);
    }
    host.append(panel);
  }
  function applyPersonaIdPanels(){
    if(!DS.state.settings.enabled||DS.state.settings.showPersonaIds!==true){document.querySelectorAll('.ds-persona-id-panel').forEach(panel=>panel.remove());return;}
    const engine=globalThis.DSQPersonaRules;if(!engine?.miniId)return;
    const roster=[...(DS.state.savedPersonas||[])];
    if(isPersonasListPage()){
      const links=[...document.querySelectorAll("a[aria-label='edit-persona'][href*='/personas/edit/']")];
      for(const link of links){const p=DS.extractPersonaFromPersonasCard(link);if(p)roster.push(p);}
      for(const link of links){const id=link.getAttribute('href')?.match(/\/personas\/edit\/([^/?#]+)/i)?.[1];if(engine.uuid.test(id||''))renderPersonaIdPanel(findPersonaCard(link),id,roster);}
    }else{
      const id=location.pathname.match(/^\/personas\/edit\/([^/]+)\/?$/i)?.[1];
      const form=document.querySelector('[data-testid="PersonaForm-Form"]');
      if(engine.uuid.test(id||'')&&form?.querySelector('[data-testid="PersonaForm-NameInput"]'))renderPersonaIdPanel(form,id,roster);
    }
  }

  DS.applyPersonaPageTools = async function applyPersonaPageTools() {
    DS.syncPersonaEditorTitle?.();
    applyPersonaIdPanels();
    maybeMigrateVisiblePersonaList();
    await DS.applyPersonaLimitIndicator?.();
    DS.applyPersonaDescriptionExpansion?.();

    if (isPersonasListPage()) {
      await DS.scanPersonasFromPage?.();
    } else if (/^\/personas\/edit\//i.test(location.pathname)) {
      await DS.capturePersonaFromEditPage?.();
    }
  };

  DS.getPersonaDescriptionFromCard = function getPersonaDescriptionFromCard(card) {
    const direct = card?.querySelector?.("[data-testid='PersonaCard-Highlights'], span.line-clamp-3, span[class*='line-clamp-3']");
    const directText = cleanText(direct?.textContent || "");
    if (directText.length > 20) return directText;

    const descriptions = DS.qsa("span, p, div", card)
      .filter(el => !el.closest?.(".ds-persona-local-note, .ds-persona-picker-meta, .ds-persona-title, .ds-persona-alias, .ds-persona-metadata-edit, .ds-persona-metadata-panel, .ds-persona-id-panel") && !el.querySelector?.(".ds-persona-local-note, .ds-persona-picker-meta, .ds-persona-title, .ds-persona-alias, .ds-persona-metadata-edit, .ds-persona-metadata-panel, .ds-persona-id-panel"))
      .map(el => cleanText(el.textContent))
      .filter(text => text.length > 70)
      .sort((a, b) => b.length - a.length);

    return descriptions[0] || "";
  };

  DS.extractPersonaFromModalLabel = function extractPersonaFromModalLabel(label) {
    if (!labelLooksLikePersonaChoice(label)) return null;

    const input = label.querySelector("input[type='radio'][value]");
    const id = cleanText(input?.value || "");
    if (!id) return null;

    const avatar =
      label.querySelector("img[src*='avatars']")?.src ||
      label.querySelector("img[alt]")?.src ||
      "";

    const imgName = cleanPersonaName(
      label.querySelector("img[alt]")?.getAttribute("alt") || ""
    );

    const nameCandidates = DS.qsa("span, p, h2, h3", label)
      .filter(el => !el.closest?.(".ds-persona-picker-meta, .ds-persona-title, .ds-persona-alias, .ds-persona-local-note, .ds-persona-id-panel"))
      .map(el => cleanPersonaName(el.textContent))
      .filter(personaNameLooksGood)
      .filter(text => !text.includes("\n"));

    const nativeName = cleanPersonaName(label.querySelector('[data-testid="PersonaCard-Name"]')?.textContent || '');
    const name =
      (personaNameLooksGood(nativeName) ? nativeName : "") ||
      (personaNameLooksGood(imgName) ? imgName : "") ||
      nameCandidates.find(Boolean) ||
      "";

    const description = DS.getPersonaDescriptionFromCard(label);

    if (!name) return null;

    return {
      id,
      name,
      description,
      avatar,
      active: !!input.checked || label.getAttribute("data-selected") === "true",
      selected: !!input.checked || label.getAttribute("data-selected") === "true",
      source: "persona-picker",
      updatedAt: Date.now()
    };
  };

  DS.extractPersonaFromPersonasCard = function extractPersonaFromPersonasCard(link) {
    const id = String(link.href || "").match(/\/personas\/edit\/([^/?#]+)/i)?.[1] || "";
    if (!id) return null;

    let card = link;

    for (let i = 0; card && i < 8; i++, card = card.parentElement) {
      if (card === document.body || card.id === "root") break;

      const img = card.querySelector("img[alt]");
      const nameFromImg = cleanPersonaName(img?.getAttribute("alt") || "");
      const nameFromText = DS.qsa("span, p, h2, h3", card)
        .filter(el => !el.closest?.(".ds-persona-title, .ds-persona-alias, .ds-persona-local-note, .ds-persona-picker-meta, .ds-persona-id-panel"))
        .map(el => cleanPersonaName(el.textContent))
        .find(personaNameLooksGood);

      const nativeName = cleanPersonaName(card.querySelector('[data-testid="PersonaCard-Name"]')?.textContent || "");
      const name =
        (personaNameLooksGood(nativeName) ? nativeName : "") ||
        (personaNameLooksGood(nameFromImg) ? nameFromImg : "") ||
        nameFromText ||
        "";
      const description = DS.getPersonaDescriptionFromCard(card);

      if (name) {
        return {
          id,
          name,
          description,
          avatar: img?.src || "",
          source: "/personas",
          updatedAt: Date.now()
        };
      }
    }

    return null;
  };

  let editorAvatarAttempt = null;
  DS.capturePersonaFromEditPage = async function capturePersonaFromEditPage() {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.savePersonasFromPages) return null;

    const match = String(location.pathname || "").match(/^\/personas\/edit\/([^/?#]+)/i);
    if (!match) return null;

    const id = cleanText(match[1]);
    const form = document.querySelector("form");
    const nameField = form?.querySelector("input[name='name']");
    const highlightField = form?.querySelector("textarea[name='highlights'], textarea[name='highlight'], textarea[name='description']");
    if (!id || !form || !nameField) return null;

    const name = cleanPersonaName(nameField.value || "");
    const description = String(highlightField?.value || "").trim();
    if (!name) return null;
    const preview = form.querySelector("img[src]");
    const avatar = String(preview?.currentSrc || preview?.src || "");
    const previous = (DS.state.savedPersonas || []).find(persona => String(persona?.id || "") === id) || {};
    const nextDescription = description || previous.description || previous.highlights || "";
    const nextAvatar = avatar || previous.avatar || "";
    let avatarDataUrl = String(previous.avatarDataUrl || "");
    const avatarNeeded = !avatarDataUrl && nextAvatar && typeof DS.capturePersonaAvatarDataUrl === "function";
    const sameAttempt = editorAvatarAttempt?.id === id && editorAvatarAttempt?.url === nextAvatar;
    const mayCaptureAvatar = avatarNeeded && !(sameAttempt && (editorAvatarAttempt.pending || Date.now() < editorAvatarAttempt.retryAt));
    if (!mayCaptureAvatar && cleanPersonaName(previous.name || "") === name &&
        String(previous.description || previous.highlights || "") === nextDescription &&
        String(previous.avatar || "") === nextAvatar && previous.source === "/personas/edit") {
      const p = DS.state.runtimePerformance ||= {};
      p.personaEditorUnchangedSkips = Number(p.personaEditorUnchangedSkips || 0) + 1;
      return previous;
    }
    const op = DS.diagOperationStart?.('personas', 'capture-editor-fields', {
      trigger: 'persona-editor-change', reason: 'preserve-visible-persona-locally',
      phase: 'capture-and-deduplicate', parentOperationId: ''
    });
    if (mayCaptureAvatar) {
      const route = location.href;
      const attempt = editorAvatarAttempt = { id, url: nextAvatar, pending: true, retryAt: 0 };
      try { avatarDataUrl = await DS.capturePersonaAvatarDataUrl(nextAvatar); } catch {} finally {
        attempt.pending = false; attempt.retryAt = Date.now() + 30000;
      }
      // An awaited avatar read must not save an older editor snapshot over newer typing or navigation.
      const current = (DS.state.savedPersonas || []).find(p => String(p?.id || "") === id);
      if (location.href !== route || !form.isConnected || !DS.state?.settings?.enabled || !DS.state.settings.savePersonasFromPages ||
          cleanPersonaName(nameField.value || "") !== name || String(highlightField?.value || "").trim() !== description ||
          String(preview?.currentSrc || preview?.src || "") !== avatar || (current || null) !== (previous.id ? previous : null)) {
        DS.diagOperationEnd?.(op, { outcome: 'cancelled', meta: { reason: 'editor-changed-during-avatar-read' } });
        return null;
      }
    }
    const changed =
      cleanPersonaName(previous.name || "") !== name ||
      String(previous.description || previous.highlights || "") !== nextDescription ||
      String(previous.avatar || "") !== nextAvatar ||
      String(previous.avatarDataUrl || "") !== avatarDataUrl ||
      String(previous.source || "") !== "/personas/edit";

    const nextPersona = {
      ...previous,
      id,
      name,
      description: nextDescription,
      highlights: nextDescription,
      avatar: nextAvatar,
      avatarDataUrl,
      source: "/personas/edit",
      localCopyVersion: Math.max(4, Number(previous.localCopyVersion) || 0),
      capturedFields: {
        ...(previous.capturedFields || {}),
        name: !!name,
        text: !!nextDescription,
        avatarLocal: !!avatarDataUrl,
        avatarUrl: !!nextAvatar
      },
      updatedAt: changed ? Date.now() : Number(previous.updatedAt || Date.now())
    };

    if (changed) {
      const next = DS.cleanPersonas?.([
        ...(DS.state.savedPersonas || []).filter(persona => String(persona?.id || "") !== id),
        nextPersona
      ]) || [];
      await DS.savePersonas?.(next);
    }
    DS.diagOperationEnd?.(op, { outcome: changed ? 'updated' : 'unchanged',
      counts: { scanned: 1, changed: changed ? 1 : 0, skipped: changed ? 0 : 1 },
      meta: { hasText: !!nextDescription, hasLocalAvatar: !!avatarDataUrl } });
    return nextPersona;
  };

  // Read current persisted rules before converting aliases. Never overwrite
  // a different edit arriving from Options or account sync.
  let personaMigrationBusy=false;
  async function migrateLivePersonaRules(people, stillCurrent=()=>true){
    const engine=globalThis.DSQPersonaRules, original=DS.state?.settings?.autoPersonaRules;
    if(personaMigrationBusy||!engine?.migratePersonaTargets||!original||!stillCurrent()||!DS.state?.persistedSettingsReady)return;
    const result=engine.migratePersonaTargets(original,people);
    if(!result.ok||!result.changed)return;
    personaMigrationBusy=true;
    try{
      const saved=await DS.storageGet(["settings"],{strict:true});
      if(!stillCurrent()||DS.state.settings.autoPersonaRules!==original||saved?.settings?.autoPersonaRules!==original)return;
      await DS.saveSettingsPatch?.({autoPersonaRules:result.text},{immediate:true});
    }catch{}finally{personaMigrationBusy=false;}
  }
  function livePersonaRoster(picker){
    if(!picker?.isConnected||picker.getAttribute('data-testid')!=='ChoosePersona'||picker.querySelector('[aria-busy="true"],[data-testid*="LoadMore"],[data-testid*="Loading"],[data-testid*="Pagination"]'))return null;
    const labels=[...picker.querySelectorAll('label')].filter(label=>label.querySelector('input[type="radio"][value]'));
    const people=labels.map(label=>DS.extractPersonaFromModalLabel(label)).filter(p=>personaAssignmentUUID.test(p?.id||''));
    // No migration from a partial or filtered set of native Persona choices.
    if(!people.length||labels.some(label=>{const input=label.querySelector('input[type="radio"][value]');return personaAssignmentUUID.test(input?.value||'')&&!people.some(p=>ruleNorm(p.id)===ruleNorm(input.value));}))return null;
    return people;
  }
  let lastMigrationList=null;
  function maybeMigrateVisiblePersonaList(){
    if(!DS.state.settings.enabled||!isPersonasListPage()||document.querySelector('[aria-busy="true"],[data-testid*="LoadMore"],[data-testid*="Pagination"],[data-testid*="Loading"]')){lastMigrationList=null;return;}
    const links=[...document.querySelectorAll("a[aria-label='edit-persona'][href*='/personas/edit/']")];
    const people=links.map(link=>DS.extractPersonaFromPersonasCard(link)).filter(p=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p?.id||''));
    if(!links.length||people.length!==links.length){lastMigrationList=null;return;}
    const signature=location.href+'|'+JSON.stringify(people.map(p=>[p.id,p.name]).sort());
    if(lastMigrationList?.signature!==signature){lastMigrationList={signature,at:Date.now()};return;}
    if(Date.now()-lastMigrationList.at<200)return;
    // Older cached native records with the same name but a different ID make
    // uniqueness uncertain; defer to the native picker rather than guessing.
    const cached=DS.state.savedPersonas||[];
    const roster=[...people,...cached.filter(p=>!people.some(x=>ruleNorm(x.id)===ruleNorm(p.id))&&people.some(x=>ruleNorm(x.name)===ruleNorm(p.name)))];
    const href=location.href;
    void migrateLivePersonaRules(roster,()=>location.href===href&&isPersonasListPage());
  }

  DS.scanPersonasFromPage = async function scanPersonasFromPage() {
    const { settings } = DS.state;
    if (!settings.enabled || !settings.savePersonasFromPages) return;
    const op = DS.diagOperationStart?.('personas', 'scan-visible-personas', {
      trigger: location.pathname.startsWith('/personas') ? 'persona-page-navigation' : 'native-persona-picker-change',
      reason: 'synchronize-locally-visible-personas', phase: 'scan-and-compare'
    });

    let found = [];
    const onPersonasPage =
      location.pathname === "/personas" ||
      location.pathname.startsWith("/personas/");

    if (onPersonasPage) {
      found = DS.qsa("a[href*='/personas/edit/']")
        .map(link => DS.extractPersonaFromPersonasCard(link))
        .filter(Boolean);
    } else {
      const picker = findPersonaPicker();
      found = (picker ? DS.qsa("label", picker) : [])
        .map(label => DS.extractPersonaFromModalLabel(label))
        .filter(Boolean);
    }

    const cleanedExisting = sanitizeSavedPersonas(DS.state.savedPersonas || []);
    const removedBadSavedPersonas =
      cleanedExisting.length !== (DS.state.savedPersonas || []).length;

    if (!found.length) {
      if (removedBadSavedPersonas) {
        await DS.savePersonas(DS.cleanPersonas(cleanedExisting));
      }
      DS.diagOperationEnd?.(op, { outcome: removedBadSavedPersonas ? 'updated' : 'unchanged',
        counts: { scanned: 0, changed: removedBadSavedPersonas ? 1 : 0, skipped: cleanedExisting.length } });
      return;
    }

    const byKey = new Map();

    // Normal My Personas scans historically replaced the saved list with only
    // what SpicyChat currently showed. Preserve explicitly pinned local copies,
    // and optionally preserve every previously seen persona so users can keep a
    // local template after deleting a server-side persona to free a slot.
    for (const persona of cleanedExisting) {
      if (!onPersonasPage || settings.keepLocalPersonaCopies || persona.pinnedLocalCopy) {
        const key = persona.id || persona.name;
        if (key) byKey.set(key, persona);
      }
    }

    for (const persona of found) {
      const key = persona.id || persona.name;
      const previous = byKey.get(key) || cleanedExisting.find(item => (item.id || item.name) === key) || {};
      const previousText = String(previous.description || previous.highlights || "").trim();
      const foundText = String(persona.description || persona.highlights || "").trim();
      const preserveFullText = !!previousText && (previous.source === "/personas/edit" || previousText.length > foundText.length);
      const mergedText = preserveFullText ? previousText : foundText;
      const previousAvatar = String(previous.avatar || "");
      const foundAvatar = String(persona.avatar || "");
      const avatarChanged = !!(previousAvatar && foundAvatar && previousAvatar !== foundAvatar);
      byKey.set(key, {
        ...previous,
        ...persona,
        description: mergedText,
        highlights: mergedText,
        source: preserveFullText ? previous.source : persona.source,
        // Never lose a locally cached avatar image just because the live card
        // only exposes its CDN URL on a later scan.
        avatarDataUrl: avatarChanged ? (persona.avatarDataUrl || "") : (previous.avatarDataUrl || persona.avatarDataUrl || ""),
        pinnedLocalCopy: !!previous.pinnedLocalCopy
      });
    }

    const next = DS.cleanPersonas([...byKey.values()]);
    const hash = JSON.stringify(
      next.map(p => [
        p.id,
        p.name,
        p.avatar || "",
        p.description?.slice(0, 80) || "",
        !!p.active
      ])
    );

    if (hash === DS.state.lastPersonaSaveHash) {
      DS.diagOperationEnd?.(op, { outcome: 'unchanged',
        counts: { scanned: found.length, changed: 0, skipped: found.length },
        meta: { retained: next.length } });
      return;
    }

    DS.state.lastPersonaSaveHash = hash;
    await DS.savePersonas(next);
    DS.diagOperationEnd?.(op, { outcome: 'updated',
      counts: { scanned: found.length, changed: found.length, skipped: 0 }, meta: { retained: next.length } });
  };

  DS.acceptPersonaChangeModal = function acceptPersonaChangeModal() {
    const { settings } = DS.state;
    if (!settings.enabled || !settings.autoAcceptPersonaChange) return false;

    const modals = DS.qsa('[aria-labelledby="confirmation modal"], div.fixed, [role="dialog"]');

    for (const modal of modals) {
      const text = DS.normalize(modal.textContent);

      if (!text.includes("change persona") && !text.includes("changing persona")) continue;
      if (!text.includes("sure") && !text.includes("yes")) continue;

      const yesButton = DS.qsa("button", modal).find(button => {
        return DS.normalize(button.textContent) === "yes";
      });

      if (yesButton && isVisible(yesButton) && !acceptedPersonaPrompts.has(yesButton)) {
        acceptedPersonaPrompts.add(yesButton);
        yesButton.click();
        return true;
      }
    }

    return false;
  };

  function findChatDropdownButton() {
    return (
      document.querySelector('button[aria-label="chat-dropdown"]') ||
      DS.qsa("button").find(button =>
        button.querySelector("svg.lucide-ellipsis, svg[class*='lucide-ellipsis']")
      ) ||
      null
    );
  }

  function findMenuButtonByLabel(labelText) {
    const wanted = DS.normalize(labelText);

    return DS.qsa("button")
      .filter(button => !button.closest("#ds-qol-panel"))
      .find(button => {
        const aria = DS.normalize(button.getAttribute("aria-label") || "");
        const text = DS.normalize(button.textContent || "");

        return aria === wanted || text === wanted;
      }) || null;
  }

  DS.readNativeActivePersona = function readNativeActivePersona() {
    const pill = document.querySelector('[data-testid="ChatHeroPersonaPill-Button"]');
    if (!pill?.isConnected || pill.closest('[hidden],[aria-hidden="true"]')) return null;
    const name = cleanText(pill.querySelector('[data-chat-hero-text="true"]')?.textContent || '');
    if (!name) return null;
    return { name, avatar: pill.querySelector('img')?.currentSrc || pill.querySelector('img')?.src || '', source: 'native-chat-persona' };
  };

  function findPersonaPicker() {
    const native = document.querySelector('[data-testid="ChoosePersona"]');
    if (native?.isConnected && native.getClientRects().length) {
      lastPersonaPickerRoot = native;
      return native;
    }
    // Once a real native picker is identified, avoid searching every label on
    // the page again until React unmounts it. This cache contains only a DOM
    // reference and is discarded automatically when the modal disappears.
    if (lastPersonaPickerRoot?.isConnected &&
        lastPersonaPickerRoot.getClientRects().length &&
        lastPersonaPickerRoot.querySelector("label input[type='radio'][value]")) {
      return lastPersonaPickerRoot;
    }
    lastPersonaPickerRoot = null;
    const labels = DS.qsa("label")
      .filter(label => !!label.querySelector("input[type='radio'][value]"))
      .filter(label => !!DS.extractPersonaFromModalLabel(label));

    if (!labels.length) return null;

    let root = labels[0];

    for (let i = 0; root && i < 8; i++, root = root.parentElement) {
      if (root === document.body || root.id === "root") break;

      const count = root.querySelectorAll("label input[type='radio'][value]").length;
      const text = DS.normalize(root.textContent);

      if (count >= labels.length && (text.includes("persona") || count >= 2)) {
        lastPersonaPickerRoot = root;
        return root;
      }
    }

    lastPersonaPickerRoot = labels[0].closest("[role='dialog']") ||
      labels[0].closest("div.fixed") ||
      labels[0].parentElement;
    return lastPersonaPickerRoot;
  }

  DS.findNativePersonaPicker = findPersonaPicker;

  DS.isPersonaPickerOpen = function isPersonaPickerOpen() {
    return !!findPersonaPicker();
  };

  let personaAssignmentRoute = '';
  let personaAssignmentConsumed = false;
  let personaAssignmentEpoch = 0;
  function syncPersonaAssignmentRoute() {
    const route = location.pathname;
    if (route !== personaAssignmentRoute) {
      personaAssignmentRoute = route;
      personaAssignmentConsumed = false;
      personaAssignmentMetadataRetries=0; personaAssignmentRetryAt=0;
      personaAssignmentEpoch++;
      personaSettleAttempted=false; personaSettleUntil=0;
    }
    return route;
  }
  const {parse:parseAutoPersonaRules,match:matchAutoPersonaRule,normalize:ruleNorm,uuid:personaAssignmentUUID}=globalThis.DSQPersonaRules || {parse:()=>[],match:()=>null,normalize:v=>String(v??'').trim().toLowerCase(),uuid:/^[0-9a-f-]{36}$/i};
  function freshPickerScope() {
    const page = DS.getPageState?.() || {};
    if (page.isSingleChatPage && !page.conversationId && personaAssignmentUUID.test(page.chatId || '')) return page.chatId.toLowerCase();
    if (page.isBotProfilePage && personaAssignmentUUID.test(page.botId || '')) return page.botId.toLowerCase();
    return '';
  }
  // An unsaved native greeting has a placeholder message ID. Do not infer
  // freshness merely from one message: saved greeting-only chats also exist.
  function freshGreetingScope(botId) {
    const page = DS.getPageState?.() || {};
    if (!page.isSingleChatPage || page.conversationId || !botId) return false;
    const root = document.querySelector('[data-testid="ChatPage"]');
    const bot = root?.querySelector(`[data-testid="Chatbot-${botId}"]`);
    const list = bot?.querySelector('[data-testid="ChatMessageList"]');
    const messages = list?.querySelectorAll('[data-testid="ChatMessageItem"]');
    return !!(messages?.length === 1 && messages[0].id === 'message-undefined' &&
      bot.querySelector('[data-testid="ChatHeroPersonaPill-Button"]') &&
      root.querySelector('[data-testid="ChatTopMenu-MoreButton"]'));
  }
  const nativePickerSelector = '[data-testid="ChoosePersona"]';
  const startButtonSelector = '[data-testid="ChoosePersona-StartChatButton"]';
  function automaticPicker() {
    const picker = document.querySelector(nativePickerSelector);
    return picker?.isConnected && picker.getClientRects().length && picker.querySelector(startButtonSelector) ? picker : null;
  }
  let automaticPersonaBusy = false;
  let manualPersonaSwitchBusy = false;
  let personaAssignmentAttempt = 0;
  let personaAssignmentScheduled = false;
  let personaAssignmentMetadataRetries = 0;
  let personaAssignmentRetryAt = 0;
  let personaSettleAttempted = false;
  let personaSettleUntil = 0;
  function schedulePersonaSettle(routeKey) {
    if (personaSettleAttempted || !DS.getPageState?.()?.isSingleChatPage) return;
    personaSettleAttempted=true;
    personaSettleUntil=Date.now()+1800;
    const epoch=personaAssignmentEpoch;
    for (const delay of [250,750,1600]) setTimeout(()=>{
      if (personaAssignmentEpoch===epoch && location.pathname===routeKey && !personaAssignmentConsumed) DS.scheduleAutomaticPersonaAssignment();
    },delay);
  }
  const autoPersonaAllowed = () => DS.canStartForegroundWork?.() !== false && !DS.isQolPausedForTab?.() && !DS.isQolWorkerTab?.() && !DS.state?.qolBackgroundWorker && !DS.state?.quickDislikeWorker && !DS.state?.recommendationWorker && !DS.state?.listingRefillWorker && !DS.state?.bulkChatHistoryLoadActive && !(document.wasDiscarded && document.hidden);
  function readNativeRuleFields(botId) {
    let fields=null;
    const receive=event=>{try { const value=JSON.parse(event.detail);if(ruleNorm(value.characterId)===botId)fields=value; } catch {}};
    window.addEventListener('ds-qol-native-persona-rule-result-v1',receive);
    try { window.dispatchEvent(new CustomEvent('ds-qol-native-persona-rule-read-v1',{detail:botId})); }
    finally { window.removeEventListener('ds-qol-native-persona-rule-result-v1',receive); }
    return fields;
  }
  DS.scheduleAutomaticPersonaAssignment = function scheduleAutomaticPersonaAssignment() {
    if (!DS.state?.persistedSettingsReady || !DS.state.settings?.enabled || !DS.state.settings.enableAutoPersonaAssignment || !autoPersonaAllowed()) return;
    syncPersonaAssignmentRoute();
    if (personaAssignmentConsumed || automaticPersonaBusy || manualPersonaSwitchBusy || personaAssignmentScheduled || Date.now()<personaAssignmentRetryAt || !freshPickerScope()) return;
    personaAssignmentScheduled=true;
    // Do not wake the heavyweight cosmetic/slow pass for this small task.
    queueMicrotask(()=>{personaAssignmentScheduled=false;void DS.applyAutomaticPersonaAssignment();});
  };
  window.addEventListener('ds-qol-native-persona-rule-ready-v1',()=>DS.scheduleAutomaticPersonaAssignment());
  document.addEventListener('visibilitychange',()=>DS.scheduleAutomaticPersonaAssignment());
  function cancelDeferredPersonaRetry(event) {
    if(event.isTrusted && (personaAssignmentRetryAt || Date.now()<personaSettleUntil) && location.pathname===personaAssignmentRoute && !automaticPersonaBusy){
      personaAssignmentConsumed=true;personaAssignmentRetryAt=0;personaSettleUntil=0;
    }
  }
  // A user interaction while waiting for the bounded read retry wins too.
  for(const name of ['pointerdown','keydown']) document.addEventListener(name,cancelDeferredPersonaRetry,true);
  DS.applyAutomaticPersonaAssignment = async function applyAutomaticPersonaAssignment() {
    const routeKey = syncPersonaAssignmentRoute();
    const s = DS.state?.settings || {};
    if (!DS.state?.persistedSettingsReady || !s.enabled || !s.enableAutoPersonaAssignment || !autoPersonaAllowed() || automaticPersonaBusy || manualPersonaSwitchBusy || Date.now()<personaAssignmentRetryAt) return;
    const botId = freshPickerScope();
    const initialPicker = automaticPicker();
    if (!botId || personaAssignmentConsumed) return;
    if (!initialPicker && !freshGreetingScope(botId)) {
      // On a fresh route the native greeting and menu may mount after the
      // first mutation callback. A single bounded settle window supplements
      // the existing observer. Never act on a saved conversation route.
      schedulePersonaSettle(routeKey);
      return;
    }
    const engine=globalThis.DSQPersonaRules;
    if (!engine || !engine.isValid(s.autoPersonaRules)) return;
    const rules = parseAutoPersonaRules(s.autoPersonaRules);
    if ((!rules.length && !s.rememberLastPersonaPerBot) || (initialPicker && !initialPicker.querySelector('label input[type="radio"][value]'))) return;
    // Never open another menu behind an unrelated native dialog or while a
    // user has a nonempty composer draft. A picker already open is allowed.
    const composer = document.querySelector('[data-testid="ChatV2MessageBox-Textarea-Input"], [data-testid="ChatComposer"] textarea, [data-testid="ChatComposer"] [contenteditable="true"]');
    if (!initialPicker && (document.querySelector('[role="dialog"]') || String(composer?.value ?? composer?.textContent ?? '').trim())) return;
    if (!initialPicker && !isVisible(document.querySelector('[data-testid="ChatTopMenu-MoreButton"][aria-label="chat-dropdown"]'))) {schedulePersonaSettle(routeKey);return;}
    automaticPersonaBusy = true;
    personaAssignmentConsumed = true;
    const epoch = personaAssignmentEpoch;
    const attempt = ++personaAssignmentAttempt;
    let manual = false;
    const foregroundToken = DS.foregroundWorkToken?.();
    let stage = 'resolving';
    let outcome = 'no-match';
    const cancel = event => { if (event.isTrusted) manual = true; };
    // Real interactions anywhere in the page win over a pending automatic
    // switch, including typing, manual menu actions and dismissing the picker.
    for (const name of ['pointerdown','keydown']) document.addEventListener(name,cancel,true);
    const valid = () => !manual && !manualPersonaSwitchBusy && DS.foregroundWorkCurrent?.(foregroundToken) !== false && autoPersonaAllowed() && location.pathname === routeKey && personaAssignmentRoute === routeKey && personaAssignmentEpoch === epoch && personaAssignmentAttempt === attempt && freshPickerScope() === botId && DS.state?.settings?.enabled && DS.state.settings.enableAutoPersonaAssignment && DS.state.settings.autoPersonaRules === s.autoPersonaRules && DS.state.settings.rememberLastPersonaPerBot === s.rememberLastPersonaPerBot && DS.canStartForegroundWork?.() !== false;
    const wait = (check, ms=5000) => waitFor(() => !valid() ? {aborted:true} : check(), ms, 100);
    const selected = picker => [...picker.querySelectorAll('input[type="radio"][value]')].filter(input=>input.checked).map(input=>input.value).join('|');
    const initial = initialPicker ? selected(initialPicker) : '';
    const stillInitial = () => !initialPicker || (initialPicker.isConnected && automaticPicker() === initialPicker && initial === selected(initialPicker));
    try {
      let decision=engine.resolve(rules,botId,null);
      let metadataSource='not-required',metadataRetryBlocked=false;
      if(decision.unresolved){
        const native=readNativeRuleFields(botId);
        if(native){decision=engine.resolve(rules,botId,native);metadataSource='native-response';}
      }
      if (decision.unresolved && typeof DS.fetchPublicCharacterFieldsDetailed === 'function' && valid()) {
        const result = await DS.fetchPublicCharacterFieldsDetailed(botId,{ruleMetadataOnly:true});
        metadataRetryBlocked=['unavailable','restricted','id-mismatch','identity-unverified','rate-limited'].includes(result?.status);
        if (result?.ok && ruleNorm(result.fields?.characterId) === botId) {decision=engine.resolve(rules,botId,result.fields);metadataSource='direct-read';}
        else if (valid() && !initialPicker && !['unavailable','restricted','id-mismatch','identity-unverified','rate-limited'].includes(result?.status) && personaAssignmentMetadataRetries<1){
          // One bounded retry before touching any native menu; never retry a write.
          personaAssignmentMetadataRetries++;personaAssignmentConsumed=false;personaAssignmentRetryAt=Date.now()+1500;
          setTimeout(()=>{if(location.pathname===routeKey&&personaAssignmentEpoch===epoch)DS.scheduleAutomaticPersonaAssignment();},1600);
        }
      }
      (DS.state.runtimePerformance||(DS.state.runtimePerformance={})).lastAutoPersonaMetadataSource=metadataSource;
      if(decision.unresolved){
        outcome='metadata-unresolved';
        // A successful but incomplete profile response is common before tags
        // hydrate. Allow one bounded read-only retry without opening a picker.
        // Do not bypass unresolved rules using an old archive snapshot.
        if(valid()&&!initialPicker&&!metadataRetryBlocked&&personaAssignmentMetadataRetries<1){
          personaAssignmentMetadataRetries++;personaAssignmentConsumed=false;personaAssignmentRetryAt=Date.now()+1500;
          setTimeout(()=>{if(location.pathname===routeKey&&personaAssignmentEpoch===epoch)DS.scheduleAutomaticPersonaAssignment();},1600);
        }
        return;
      }
      if(!valid()||!stillInitial()){outcome='cancelled';return;}
      let rule=decision.rule, historyFallback=false,nativeHistoryScope=null;
      if(!rule&&s.rememberLastPersonaPerBot){
        const identity=await DS.readObservedAccountScope?.();if(!valid()||!stillInitial())return;
        let observed={state:'none'};
        if(identity){
          try{const data=await DS.storageGet('dsqNativePersonaHistoryV1',{strict:true});const group=data.dsqNativePersonaHistoryV1?.accounts?.[identity.scope];observed=engine.nativeHistoryChoice(group,botId);}catch{outcome='history-storage-unavailable';return;}
          const check=await DS.readObservedAccountScope?.();if(!valid()||!stillInitial()||check?.scope!==identity.scope)return;
          if(observed.state==='review'){outcome='native-history-review-required';return;}
          if(observed.state==='observed'){rule={persona:observed.persona};historyFallback=true;nativeHistoryScope=identity.scope;}
        }
        // Desktop Your Stats remains a fallback only if no conflicting native
        // association was observed. Never start a new native account request.
        if(!rule&&!DS.isNativeAndroidStorage?.()&&typeof DS.readPersonaHistoryAccount==='function'){
          const account=await DS.readPersonaHistoryAccount({cachedOnly:true});if(!valid()||!stillInitial()||typeof account!=='string'||!account||account.length>160||/[\s\x00-\x1f\x7f]/.test(account))return;
          const normalized=personaAssignmentUUID.test(account)?account.toLowerCase():account;
          const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+normalized));
          const accountKey=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
          const result=await chrome.runtime.sendMessage({type:'DSQ_PERSONA_LAST',botId,accountKey});
          if(!result?.ok||!personaAssignmentUUID.test(result.persona||'')||!valid()||!stillInitial()||await DS.readPersonaHistoryAccount({cachedOnly:true})!==account)return;
          rule={persona:result.persona};historyFallback=true;
        }
      }
      if (!rule || !valid() || !stillInitial()) return;
      let picker=initialPicker;
      if (!picker) {
        if (!freshGreetingScope(botId) || automaticPicker()) {outcome='surface-changed';return;}
        const saved=(DS.state.savedPersonas||[]).filter(p=>ruleNorm(p.id)===ruleNorm(rule.persona));
        // Even a matching native pill name cannot establish identity; open the picker.
        if (historyFallback && saved.length===1 && rules.some(r=>r.field!=='fallback-id'&&[ruleNorm(saved[0].id),ruleNorm(saved[0].name)].includes(ruleNorm(r.persona)))) return;
        stage='menu';
        const menu=document.querySelector('[data-testid="ChatTopMenu-MoreButton"][aria-label="chat-dropdown"]');
        if(!isVisible(menu)) {outcome='menu-unavailable';return;}
        if(menu.getAttribute('aria-expanded')!=='true') DS.realClick(menu,{scroll:false});
        const item=await wait(()=>{
          if (!freshGreetingScope(botId)) return {aborted:true};
          const button=document.querySelector('[role="menu"] button[role="menuitem"][aria-label="Change Persona"]');
          return isVisible(button)?button:null;
        },3000);
        if(!item||item.aborted||!valid()||!freshGreetingScope(botId)){outcome='menu-not-ready';return;}
        stage='opening-picker';
        DS.realClick(item,{scroll:false});
        const opened=await wait(()=>{DS.acceptPersonaChangeModal?.();return automaticPicker();},15000);
        if(!opened||opened.aborted||!valid()){outcome='picker-not-ready';return;}
        picker=opened;
      }
      stage='selecting';
      const ready=await wait(()=>picker.isConnected&&picker.querySelector('label input[type="radio"][value]')&&picker,5000);
      if(!ready||ready.aborted||!valid()||automaticPicker()!==picker){outcome='picker-changed';return;}
      // Read directly from this native picker, including mobile rows outside
      // the viewport. Do not depend on a previously cached desktop picker.
      const choices=[...picker.querySelectorAll('label')].filter(label=>label.getClientRects().length&&label.querySelector('input[type=radio][value]')).map(label=>({label,persona:DS.extractPersonaFromModalLabel(label)})).filter(item=>item.persona);
      const roster=livePersonaRoster(picker);
      const available=roster||choices.map(x=>x.persona);
      let mapped;
      if(!historyFallback&&DS.resolveLibraryPersona)try{mapped=await DS.resolveLibraryPersona(rule.persona,available);}catch{}
      if(mapped===false||!valid()||automaticPicker()!==picker){outcome='library-target-unavailable';return;}
      const resolved=engine.resolvePersonaTarget(mapped||rule.persona,available,{allowNames:!!roster});
      // A short alias needs an unfiltered native roster; a UUID may be matched directly.
      if(resolved.status!=='resolved'||(!roster&&!personaAssignmentUUID.test(rule.persona))){outcome='target-not-unique-or-unavailable';DS.setQuickStatus?.('Automatic Persona: target is ambiguous or unavailable. Review the rule using the native Persona ID.');return;}
      const matching=choices.filter(item=>ruleNorm(item.persona.id)===resolved.id);
      if(matching.length!==1){outcome='target-not-unique-or-unavailable';return;}
      const target=matching[0];
      // Persist canonical IDs after native identity resolution, without
      // changing the existing rule order or advancing the chat.
      if(roster)await migrateLivePersonaRules(roster,()=>valid()&&automaticPicker()===picker);
      if(!valid()||!stillInitial()||automaticPicker()!==picker)return;
      if(nativeHistoryScope){const current=await DS.readObservedAccountScope?.();if(current?.scope!==nativeHistoryScope||!valid()||!stillInitial()||automaticPicker()!==picker)return;}
      if(historyFallback&&rules.some(r=>r.field!=='fallback-id'&&engine.resolvePersonaTarget(r.persona,roster||choices.map(x=>x.persona)).id===resolved.id))return;
      const input=target.label.querySelector('input[type="radio"]');
      if(!input||input.disabled||!valid()){outcome='target-not-ready';return;}
      const targetValue=input.value;
      if(!input.checked) input.click();
      // Wait for the native controlled selection, then submit exactly once.
      // Let the native controlled radio state settle; no fixed foreground delay.
      const confirmedSelection=await wait(()=>{
        if(automaticPicker()!==picker)return {aborted:true};
        const button=picker.querySelector(startButtonSelector);
        return selected(picker)===targetValue&&isVisible(button)?button:null;
      },3000);
      if(!confirmedSelection||confirmedSelection.aborted||!valid()||selected(picker)!==targetValue){outcome='selection-not-confirmed';return;}
      stage='submitting';
      confirmedSelection.click();
      // Do not retry a native submit on a slow response. The active name is
      // the positive readback, not just the disappearance of the picker.
      const completed=await waitFor(()=>{
        if(manual||!autoPersonaAllowed()||DS.foregroundWorkCurrent?.(foregroundToken)===false)return {aborted:true};
        const page=DS.getPageState?.()||{};
        if(location.pathname!==routeKey&&!(page.isSingleChatPage&&ruleNorm(page.chatId)===botId&&page.conversationId))return {aborted:true};
        if(automaticPicker())return null;
        const active=DS.readNativeActivePersona?.();
        const sameName=choices.filter(item=>ruleNorm(item.persona.name)===ruleNorm(target.persona.name));
        if(!active||ruleNorm(active.name)!==ruleNorm(target.persona.name))return null;
        if(sameName.length===1)return active;
        const avatarKey=value=>{if(!value)return '';try{const u=new URL(value,location.href);return u.origin+u.pathname;}catch{return '';}};
        const key=avatarKey(active.avatar),matches=sameName.filter(item=>avatarKey(item.persona.avatar)===key);
        return key&&matches.length===1&&ruleNorm(matches[0].persona.id)===resolved.id?active:null;
      },7000,150);
      outcome=completed&&!completed.aborted?'verified':'submitted-unverified';
    } catch {outcome='error';} finally {
      for (const name of ['pointerdown','keydown']) document.removeEventListener(name,cancel,true);
      automaticPersonaBusy=false;
      // A retained Android tab can lose foreground ownership during a read.
      // Resume only a read-only attempt; never replay a native menu/submit.
      if(DS.androidLifecycle?.managed && !manual && stage==='resolving' && (DS.foregroundWorkCurrent?.(foregroundToken)===false || !autoPersonaAllowed()) && location.pathname===routeKey && personaAssignmentEpoch===epoch){
        personaAssignmentConsumed=false; personaAssignmentRetryAt=0;
      }
      const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
      perf.lastAutoPersonaStage=stage;perf.lastAutoPersonaOutcome=manual?'manual-cancelled':outcome;
      perf.lastAutoPersonaVisibility=document.hidden?'hidden':'visible';
      if (!manual && !personaAssignmentConsumed && (DS.androidLifecycle?.managed || personaAssignmentEpoch!==epoch) && autoPersonaAllowed()) DS.scheduleAutomaticPersonaAssignment();
    }
  };
  DS.applyPersonaPickerLightweight = async function applyPersonaPickerLightweight() {
    syncPersonaAssignmentRoute();
    const settings = DS.state?.settings || {};
    const picker = findPersonaPicker();
    if (!picker) {
      lastPersonaPickerOptions = null;
      lastPersonaPickerSignature = '';
      return false;
    }

    void DS.applyAutomaticPersonaAssignment();

    // The native picker can animate/re-render while it is open. Keep QoL's
    // modal-specific work bounded so those native updates do not wake the full
    // chat runtime every ~2 seconds.
    const now = Date.now();
    if (now - personaPickerLightweightLastRun < 700) return true;
    personaPickerLightweightLastRun = now;

    // Most observer passes are from native animations or adjacent chat UI.
    // Extracting descriptions and rewriting organizer controls for identical
    // options was taking hundreds of milliseconds. A small, read-only option
    // signature lets the expensive work run only when the picker changes.
    if (!settings.enabled || !settings.enablePersonaOrganizer) DS.removePersonaPickerOrganization?.();
    const inputs = picker.querySelectorAll("label input[type='radio'][value]");
    const signature = `${!!settings.enabled}:${!!settings.enablePersonaOrganizer}:${!!settings.expandPersonaDescriptions}:${!!settings.personaShowLocalMetaInPicker}:${settings.personaFolders || ""}:${DS.personaOrganizerOptionsSignature?.()||""}|` + Array.from(inputs, input => {
      const label = input.closest('label');
      const text = (label?.querySelector('[data-testid="PersonaCard-Name"]')?.textContent || '') + ':' + (label?.querySelector('[data-testid="PersonaCard-Highlights"]')?.textContent || label?.textContent || '');
      return `${input.value}:${input.checked ? 1 : 0}:${input.disabled ? 1 : 0}:${text}`;
    }).join('|');
    const unchanged = lastPersonaPickerOptions === inputs[0] &&
      lastPersonaPickerRoot === picker && lastPersonaPickerSignature === signature;
    const organizationChanged = settings.enablePersonaOrganizer && DS.personaPickerToolbarWanted?.()!==false && !picker.querySelector('.ds-persona-picker-org-toolbar') && !!inputs.length;
    lastPersonaPickerOptions = inputs[0] || null;
    lastPersonaPickerSignature = signature;
    if (unchanged && !organizationChanged) {
      // Confirmation is a separate modal and must remain responsive even if
      // the persona options themselves did not change.
      if (settings.enabled && settings.autoAcceptPersonaChange) DS.acceptPersonaChangeModal?.();
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.unchangedPersonaPickerRefreshesSkipped = (perf.unchangedPersonaPickerRefreshesSkipped || 0) + 1;
      return true;
    }

    DS.applyPersonaDescriptionExpansion?.();
    if (settings.enabled && settings.savePersonasFromPages) {
      await DS.scanPersonasFromPage?.();
    }
    if (settings.enabled && settings.enablePersonaOrganizer) {
      await DS.applyPersonaPickerOrganization?.();
    }
    if (settings.enabled && settings.autoAcceptPersonaChange) {
      DS.acceptPersonaChangeModal?.();
    }
    return true;
  };

  function getVisiblePersonaLabels() {
    const picker = findPersonaPicker();
    return (picker ? DS.qsa("label", picker) : [])
      .filter(label => {
        const rect = label.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .filter(label => !!label.querySelector("input[type='radio'][value]"))
      .map(label => ({ label, persona: DS.extractPersonaFromModalLabel(label) }))
      .filter(item => item.persona);
  }

  function isVisible(el) {
  if (!el) return false;
  if (el.disabled) return false;

  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;

  const style = getComputedStyle(el);

  return (
    style.display !== "none" &&
    style.visibility !== "hidden" &&
    style.opacity !== "0"
  );
}

function buttonLooksLikePersonaConfirm(button) {
  if (!button || !isVisible(button)) return false;

  const text = DS.normalize(button.textContent || "");
  const aria = DS.normalize(button.getAttribute("aria-label") || "");

  const hasChatWithKey = !!button.querySelector(
    "[data-translate-key='chat:modal.choosePersona.cta.chatWith']"
  );

  return (
    hasChatWithKey ||
    /^chat with\b/.test(text) ||
    /^chat with\b/.test(aria)
  );
}

function findPersonaConfirmButton() {
  const nativePicker = document.querySelector('[data-testid="ChoosePersona"]');
  if (nativePicker?.isConnected) {
    const button = nativePicker.querySelector('[data-testid="ChoosePersona-StartChatButton"]');
    return isVisible(button) ? button : null;
  }
  const buttons = DS.qsa("button")
    .filter(button => !button.closest("#ds-qol-panel"))
    .filter(isVisible);

  const exact = buttons.find(buttonLooksLikePersonaConfirm);
  if (exact) return exact;

  const picker = findPersonaPicker();

  if (picker) {
    const pickerButtons = buttons.filter(button => picker.contains(button));

    const likely = pickerButtons
      .filter(button => {
        const text = DS.normalize(button.textContent || "");

        return (
          text &&
          !["back", "cancel", "close", "no", "yes", "manage personas"].includes(text) &&
          !text.includes("don't show") &&
          !text.includes("dont show")
        );
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();

        return br.top - ar.top || br.width - ar.width;
      });

    return likely[0] || null;
  }

  return null;
}

function forceReactClick(el) {
  if (!el) return false;

  el.scrollIntoView({
    block: "center",
    inline: "center"
  });

  const rect = el.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;

  const eventBase = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: x,
    clientY: y,
    screenX: window.screenX + x,
    screenY: window.screenY + y,
    button: 0,
    buttons: 1
  };

  const targets = [
    el,
    el.querySelector("[data-translate-key='chat:modal.choosePersona.cta.chatWith']"),
    el.querySelector("span span"),
    el.querySelector("span")
  ].filter(Boolean);

  for (const target of targets) {
    try {
      target.focus?.();
    } catch {}

    for (const type of [
      "pointerover",
      "pointerenter",
      "mouseover",
      "mouseenter",
      "pointermove",
      "mousemove",
      "pointerdown",
      "mousedown",
      "pointerup",
      "mouseup",
      "click"
    ]) {
      try {
        const event = type.startsWith("pointer")
          ? new PointerEvent(type, {
              ...eventBase,
              pointerId: 1,
              pointerType: "mouse",
              isPrimary: true
            })
          : new MouseEvent(type, eventBase);

        target.dispatchEvent(event);
      } catch {
        target.dispatchEvent(new MouseEvent(type, eventBase));
      }
    }

    try {
      target.click?.();
    } catch {}
  }

  return true;
}

async function clickPersonaConfirmButton() {
  const button = await waitFor(() => findPersonaConfirmButton(), 7000, 150);
  if (!button) {
    DS.setQuickStatus?.("Persona selected, but the native confirmation button was not found.");
    return false;
  }
  if (button.matches('[data-testid="ChoosePersona-StartChatButton"]')) {
    button.click();
    // Do not submit twice if native navigation is still in progress.
    return !!(await waitFor(() => !button.isConnected || !findPersonaPicker(), 7000, 150));
  }
  forceReactClick(button);
  await DS.sleep(800);
  return true;
}

  async function openPersonaPicker() {
    let picker = findPersonaPicker();
    if (picker) return picker;

    const hero = document.querySelector('[data-testid="ChatHeroPersonaPill-Button"]');
    // The user may hide the native pill for presentation only. An explicit
    // QoL switch can still use the original native button and confirmation.
    const hiddenByQol = document.documentElement.getAttribute("data-ds-hide-chat-persona-pill") === "1" &&
      hero?.isConnected && !hero.disabled && !hero.closest('[hidden],[aria-hidden="true"]');
    if (!isVisible(findChatDropdownButton()) && (isVisible(hero) || hiddenByQol)) {
      hero.click();
      // Native change confirmation is intentionally respected unless the
      // user's existing auto-accept option is enabled.
      picker = await waitFor(() => {
        DS.acceptPersonaChangeModal?.();
        return findPersonaPicker();
      }, 15000);
      if (picker) await DS.scanPersonasFromPage?.();
      else DS.setQuickStatus?.("Confirm Change Persona in SpicyChat, then choose a persona.");
      return picker;
    }

    const dropdown = findChatDropdownButton();
    if (!dropdown) {
      DS.setQuickStatus?.("Could not find chat menu.");
      return null;
    }

    if (dropdown.getAttribute("aria-expanded") !== "true") DS.realClick(dropdown);

    const changePersonaButton = await waitFor(
      () => findMenuButtonByLabel("Change Persona"),
      3000
    );

    if (!changePersonaButton) {
      DS.setQuickStatus?.("Could not find Change Persona.");
      return null;
    }

    DS.realClick(changePersonaButton);

    picker = await waitFor(() => { DS.acceptPersonaChangeModal?.(); return findPersonaPicker(); }, 15000);

    if (!picker) {
      DS.setQuickStatus?.("Could not find persona picker.");
      return null;
    }

    await DS.scanPersonasFromPage?.();
    return picker;
  }

  function findPersonaChoice(persona) {
    const targetId = cleanText(persona?.id || "");
    const targetName = DS.normalize(persona?.name || "");

    const choices = getVisiblePersonaLabels();

    const byId = choices.find(item => targetId && item.persona.id === targetId);
    if (byId || /^[0-9a-f-]{36}$/i.test(targetId)) return byId || null;
    const byName = choices.filter(item => targetName && DS.normalize(item.persona.name) === targetName);
    return byName.length === 1 ? byName[0] : null;
  }

  DS.openPersonaPicker = openPersonaPicker;

  DS.switchToPersona = async function switchToPersona(personaIdOrName) {
    syncPersonaAssignmentRoute();
    personaAssignmentConsumed = true;
    personaAssignmentAttempt++;
    manualPersonaSwitchBusy = true;
    try {
    if (!DS.isSingleChatPage()) {
      DS.setQuickStatus?.("Open a chat first.");
      return false;
    }

    // Only QoL-owned Persona switches can be guarded; never intercept or
    // alter the native picker or attempt to rewrite a native conversation.
    const scope=DS.getCurrentChatScope?.();
    if(DS.state.settings?.enableStoryDashboard&&scope?.persisted&&/^[0-9a-f-]{36}$/i.test(scope.botId)&&/^[0-9a-f-]{36}$/i.test(scope.conversationId)){
      const key=`qolConversationPersonaReferenceV1:${scope.botId.toLowerCase()}/${scope.conversationId.toLowerCase()}`;
      try{const data=await DS.storageGet([key],{strict:true});if(DS.getCurrentChatScope?.()?.key!==scope.key)return false;if(data[key]?.locked===true){DS.setQuickStatus?.('This conversation has a QoL Persona switch guard. Start a new conversation or disable the guard in Story Dashboard.');return false;}}catch{DS.setQuickStatus?.('Could not verify the conversation Persona guard. Reopen this chat and try again.');return false;}
    }
    const wanted = DS.normalize(personaIdOrName);
    const persona = (DS.state.savedPersonas || []).find(item => {
      return (
        DS.normalize(item.id) === wanted ||
        DS.normalize(item.name) === wanted
      );
    });

    if (!persona) {
      DS.setQuickStatus?.("Persona not found. Open /personas first.");
      return false;
    }

    DS.setQuickStatus?.(`Switching to ${persona.name}...`, true);

    const picker = await openPersonaPicker();
    if (!picker) return false;

    await DS.scanPersonasFromPage?.();

    let choice = findPersonaChoice(persona);
    if (!choice && DS.state.settings.enablePersonaOrganizer) {
      DS.state.personaPickerFilter = 'all';
      await DS.applyPersonaPickerOrganization?.();
      choice = findPersonaChoice(persona);
    }

    if (!choice) {
      DS.setQuickStatus?.(persona.pinnedLocalCopy
        ? `${persona.name} is saved locally but is not currently available in SpicyChat's persona picker. Restore it as new from the Local Persona Library if you have a free slot.`
        : `Could not find ${persona.name} in SpicyChat's persona picker.`);
      return false;
    }

    const input = choice.label.querySelector("input[type='radio']");
    const alreadySelected =
      !!input?.checked || choice.label.getAttribute("data-selected") === "true";

    if (!alreadySelected) {
      DS.realClick(choice.label);
      await DS.sleep(500);
    }

    const confirmed = await clickPersonaConfirmButton();

    await DS.sleep(700);
    DS.acceptPersonaChangeModal?.();
    await DS.sleep(700);
    DS.acceptPersonaChangeModal?.();

    if (!confirmed) {
      return false;
    }

    const active = DS.readNativeActivePersona?.();
    if (active && DS.normalize(active.name) === DS.normalize(persona.name)) {
      DS.setQuickStatus?.(`Persona switched to ${persona.name}.`);
      return true;
    }
    DS.setQuickStatus?.(`Persona change requested for ${persona.name}. Check the native chat to confirm.`);
    return !findPersonaPicker();
    } finally { manualPersonaSwitchBusy = false; }
  };

  function personaOptionLabel(persona, index) {
    const name = cleanPersonaName(persona.name || persona.label || "");
    return name ? `${index + 1}. ${name}` : `Persona ${index + 1}`;
  }

  function ensurePersonaQuickSwitchPanel() {
    const panel = document.getElementById("ds-qol-panel");
    if (!panel) return;

    const body = panel.querySelector(".ds-qol-body");
    if (!body) return;

    let row = document.getElementById("ds-qol-persona-row");

    if (
      !DS.isSingleChatPage() ||
      DS.state.settings.showPersonaQuickSwitch === false ||
      DS.state.settings.quickPanelShowPersona === false
    ) {
      row?.remove();
      return;
    }

    let personas = DS.cleanPersonas(
      sanitizeSavedPersonas(DS.state.savedPersonas || [])
    );
    if (DS.state.settings.enablePersonaOrganizer && typeof DS.sortPersonasByOrganization === "function") {
      personas = DS.sortPersonasByOrganization(personas);
    }
    const limit = Math.max(1, Number(DS.state.settings.personaQuickSwitchLimit || 6));
    const shown = personas.slice(0, limit);
    const signature = JSON.stringify(
      shown.map(persona => [persona.id, persona.name, persona.avatar || ""])
    );

    if (!row) {
      row = document.createElement("div");
      row.id = "ds-qol-persona-row";
      row.className = "ds-qol-persona-card";

      const label = document.createElement("div");
      label.className = "ds-qol-mini-label";
      label.textContent = "Persona switch";
      const buttonsHost = document.createElement("div");
      buttonsHost.id = "ds-qol-persona-buttons";
      buttonsHost.className = "ds-qol-persona-buttons";
      const controls = document.createElement("div");
      controls.className = "ds-qol-persona-controls";
      const select = document.createElement("select");
      select.id = "ds-qol-persona-select";
      select.title = "Saved personas";
      const switchButton = document.createElement("button");
      switchButton.id = "ds-qol-persona-switch";
      switchButton.type = "button";
      switchButton.textContent = "Switch";
      controls.append(select, switchButton);
      const note = document.createElement("div");
      note.id = "ds-qol-persona-note";
      note.className = "ds-qol-small-note";
      row.append(label, buttonsHost, controls, note);

      body.appendChild(row);

      switchButton.addEventListener("click", () => {
        const select = document.getElementById("ds-qol-persona-select");
        DS.switchToPersona(select?.value || "");
      });
    }

    const existingNote = row.querySelector("#ds-qol-persona-note");
    if (shown.length && existingNote) {
      existingNote.textContent = "";
      existingNote.style.display = "none";
    }

    if (row.dataset.dsPersonaSignature === signature) return;
    row.dataset.dsPersonaSignature = signature;

    const buttons = row.querySelector("#ds-qol-persona-buttons");
    const select = row.querySelector("#ds-qol-persona-select");
    const note = row.querySelector("#ds-qol-persona-note");

    if (!shown.length) {
      buttons.replaceChildren();
      const emptyOption = document.createElement("option");
      emptyOption.value = "";
      emptyOption.textContent = "No personas saved yet";
      select.replaceChildren(emptyOption);
      select.disabled = true;
      row.querySelector("#ds-qol-persona-switch").disabled = true;
      note.style.display = "block";
      note.textContent = "Open /personas or the Change Persona picker once so QoL can save them.";
      return;
    }

    note.textContent = "";
    note.style.display = "none";
    select.disabled = false;
    row.querySelector("#ds-qol-persona-switch").disabled = false;

    select.title = shown.length < personas.length
      ? `Showing first ${shown.length} of ${personas.length} saved personas.`
      : `${personas.length} saved persona${personas.length === 1 ? "" : "s"}.`;

    const optionNodes = shown.map((persona, index) => {
      const option = document.createElement("option");
      option.value = persona.id || persona.name;
      option.textContent = personaOptionLabel(persona, index);
      return option;
    });
    select.replaceChildren(...optionNodes);

    const buttonNodes = shown.map((persona, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ds-qol-persona-pill";
      button.title = persona.name || "";
      button.dataset.personaKey = persona.id || persona.name;
      button.textContent = String(index + 1);
      return button;
    });
    buttons.replaceChildren(...buttonNodes);

    buttons.querySelectorAll("button[data-persona-key]").forEach(button => {
      button.addEventListener("click", () => {
        DS.switchToPersona(button.dataset.personaKey || "");
      });
    });
  }

  DS.ensurePersonaQuickSwitchPanel = ensurePersonaQuickSwitchPanel;

  DS.applyPersonaQuickSwitch = function applyPersonaQuickSwitch() {
    ensurePersonaQuickSwitchPanel();
  };

  DS.applyPersonas = async function applyPersonas() {
    syncPersonaAssignmentRoute();
    if (!DS.state.settings.enabled) return;

    void DS.applyAutomaticPersonaAssignment();
    await DS.scanPersonasFromPage?.();
    await DS.applyPersonaPickerOrganization?.();
    DS.acceptPersonaChangeModal?.();
    DS.applyPersonaQuickSwitch?.();
  };
})();
}
