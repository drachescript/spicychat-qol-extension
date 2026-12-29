if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  function cleanText(value) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/\u200b/g, "")
      .replace(/\r/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }


  function cleanMessageText(value) {
    return String(value || "")
      .replace(/\u00a0/g, " ")
      .replace(/\u200b/g, "")
      .replace(/\r/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{4,}/g, "\n\n\n")
      .trim();
  }

  function cleanInline(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function norm(value) {
    return cleanText(value)
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/[’]/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function classText(el) {
    return String(el?.getAttribute?.("class") || "");
  }

  function isVisible(el) {
    if (!el) return false;

    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }

    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function qsa(selector, root = document) {
    return DS.qsa ? DS.qsa(selector, root) : Array.from(root.querySelectorAll(selector));
  }

  async function waitFor(getter, timeoutMs = 2000, intervalMs = 80) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      try {
        const value = getter();
        if (value) return value;
      } catch {}
      await DS.sleep(intervalMs);
    }
    return null;
  }

  function isInsideMessage(el) {
    return !!el.closest("[id^='message-']");
  }

  function ignoredArea(el, { allowInsideMessage = false } = {}) {
    if (!allowInsideMessage && isInsideMessage(el)) return true;

    return !!el.closest(
      [
        "#ds-qol-panel",
        "#ds-chat-export-modal",
        "nav",
        "aside",
        "script",
        "style",
        "noscript",
        "svg",
        "select",
        "textarea",
        "input",
        "[data-testid='LocaleSelector']",
        "[data-testid='GetPremiumButton']",
        "[data-testid='FloatingUpgradeCta']",
        "[aria-label='theme']",
        "[aria-label='Globe-button']",
        "[aria-label='login']",
        "[aria-label='Sign In']",
        "[aria-label='Sign Out']",
        "[data-announcekit-mode]"
      ].join(", ")
    );
  }

  function looksLikeUiText(text) {
    const value = norm(text);

    if (!value) return true;

    const exact = new Set([
      "home",
      "chats",
      "my personas",
      "create",
      "chatbot",
      "lorebook",
      "group",
      "voice",
      "my creations",
      "chatbots",
      "lorebooks",
      "groups",
      "voices",
      "favorites",
      "recommendations",
      "leaderboard",
      "blocked creators",
      "subscribe",
      "help",
      "sign in",
      "sign out",
      "terms",
      "privacy",
      "refunds",
      "reporting",
      "guidelines",
      "support",
      "affiliates",
      "true supporter",
      "get premium",
      "premium",
      "upgrade",
      "copy",
      "edit",
      "report",
      "regenerate",
      "continue",
      "rate",
      "listen",
      "cancel",
      "done",
      "save",
      "remove",
      "start new chat",
      "share chatbot",
      "view saved chats",
      "remove messages",
      "clone conversation",
      "change title",
      "set voice",
      "unlock custom voices",
      "generation settings",
      "en",
      "de",
      "fr",
      "es",
      "it",
      "pt",
      "nl",
      "pl",
      "ru",
      "ja",
      "ko",
      "zh"
    ]);

    if (exact.has(value)) return true;

    return (
      value.includes("web version:") ||
      value.includes("download spicychat") ||
      value.includes("context limit reached") ||
      value.includes("i'm all in") ||
      value.includes("im all in") ||
      value.includes("get premium") ||
      value.includes("subscribe now") ||
      value.includes("spicychat is powered by ai") ||
      value.includes("all conversations are fictional") ||
      value.includes("you are not registered") ||
      value.includes("register/upgrade plan") ||
      value.includes("terms privacy refunds") ||
      value.includes("narrow by tag") ||
      value.includes("search tags") ||
      value.includes("include exclude") ||
      value.includes("select the first message to remove")
    );
  }

  function getRoot() {
    return (
      document.querySelector("[data-testid='ChatPage']") ||
      document.querySelector("main") ||
      document.querySelector("[role='main']") ||
      document.body
    );
  }

  function getBotName() {
    if (typeof DS.getCurrentBotName === "function") {
      const name = cleanText(DS.getCurrentBotName());
      if (name) return name;
    }

    const h1 = cleanText(document.querySelector("a[aria-label='chatbot-profile'] h1, h1")?.textContent);
    if (h1 && !looksLikeUiText(h1)) return h1;

    const title = cleanText(document.title)
      .replace(/^Chat with\s+/i, "")
      .replace(/\s+on\s+Spicychat.*$/i, "")
      .replace(/\s*[-|]\s*SpicyChat.*$/i, "")
      .replace(/\s*[-|]\s*Spicychat.*$/i, "");

    return title || "Bot";
  }

  function getMessageRoots() {
    const root = getRoot();

    return qsa("div[id^='message-']", root)
      .filter(el => !el.parentElement?.closest?.("div[id^='message-']"))
      .filter(el => cleanText(el.textContent).length > 0 || !!el.querySelector('img[data-testid="ChatBubbleImage-Image"]')); // querySelectorAll already returns document order.
  }

  function findMessageTextContainer(bubble) {
    const nativeBody = bubble.querySelector('[data-testid="ChatBubble-Content"]');
    if (nativeBody) return nativeBody;
    const candidates = qsa("div, p", bubble)
      .filter(isVisible)
      .filter(el => {
        const cls = classText(el).toLowerCase();
        return cls.includes("overflow-wrap") || cls.includes("whitespace-pre-wrap") || cls.includes("break-words") || cls.includes("prose");
      })
      .filter(el => cleanText(el.textContent).length > 0)
      .sort((a, b) => cleanText(b.textContent).length - cleanText(a.textContent).length);

    // SpicyChat has changed the message-text classes a few times. The bubble is
    // still a useful fallback because buttons and other controls are ignored by
    // the text reader below.
    return candidates[0] || bubble || null;
  }

  function findMessageBubble(root) {
    const nativeBubble = root.querySelector('[data-testid="ChatBubble-Column"]');
    if (nativeBubble) return nativeBubble;
    const candidates = qsa("div", root)
      .filter(isVisible)
      .filter(el => {
        const cls = classText(el);
        if (!cls.includes("rounded")) return false;
        if (!findMessageTextContainer(el)) return false;
        if (el.closest("#ds-qol-panel, #ds-chat-export-modal")) return false;
        return true;
      })
      .sort((a, b) => {
        const at = cleanText(a.textContent).length;
        const bt = cleanText(b.textContent).length;
        return at - bt;
      });

    return candidates[0] || null;
  }

  // A native command contains both a preview and the full collapsed aside.
  // Read only the authoritative aside, never classify its entire message as OOC.
  function nativeCommandText(el, includeDirectives) {
    if (!includeDirectives) return "";
    const aside = el.querySelector('[data-testid="CustomCommandRenderer-Aside"]');
    const preview = el.querySelector('[data-testid="CustomCommandRenderer-Preview"]');
    const text = cleanMessageText(aside?.textContent || preview?.textContent?.replace(/^\s*:\s*/, "") || "");
    return text ? `\n\n[Directive: ${text}]\n\n` : "";
  }

  function extractNodeText(node, { allowHiddenDirectives = false, nativeDirectives = null } = {}) {
    if (!node) return "";

    if (node.nodeType === Node.TEXT_NODE) return DS.getOriginalChatDisplayNodeText?.(node) ?? node.nodeValue ?? "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const el = node;
    if (nativeDirectives !== null && el.matches('[data-testid="CustomCommandRenderer"]')) return nativeCommandText(el, nativeDirectives);
    const tag = el.tagName.toLowerCase();

    if (["script", "style", "noscript", "svg", "button", "select", "input", "textarea"].includes(tag)) {
      return "";
    }

    if (!allowHiddenDirectives && !isVisible(el)) return "";
    if (tag === "br") return "\n";

    const inner = Array.from(el.childNodes)
      .map(child => extractNodeText(child, { allowHiddenDirectives, nativeDirectives }))
      .join("");
    const text = cleanText(inner);

    if (!text) return "";

    if (tag === "pre") return `\n\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
    if (tag === "code") return `\`${cleanInline(inner)}\``;
    if (tag === "q") return `"${cleanInline(inner)}"`;
    if (tag === "em" || tag === "i") return `*${cleanInline(inner)}*`;
    if (tag === "strong" || tag === "b") return `**${cleanInline(inner)}**`;
    if (tag === "del" || tag === "s") return `~~${cleanInline(inner)}~~`;

    const cls = classText(el).toLowerCase();
    if (tag === "span" && /(^|\s)italic(\s|$)/.test(cls)) return `*${cleanInline(inner)}*`;
    if (tag === "span" && /(^|\s)(font-bold|font-semibold|font-extrabold)(\s|$)/.test(cls)) return `**${cleanInline(inner)}**`;
    if (tag === "span" && /(^|\s)line-through(\s|$)/.test(cls)) return `~~${cleanInline(inner)}~~`;

    if (tag === "li") return `\n- ${cleanInline(inner)}\n`;
    if (["p", "blockquote"].includes(tag)) return `\n\n${inner.trim()}\n\n`;

    return inner;
  }

  function isDirectiveText(text) {
    const value = norm(text);

    return (
      value.startsWith("directed") ||
      value.startsWith("directive") ||
      value.startsWith("[ooc") ||
      value.startsWith("ooc:") ||
      value.includes("[ooc:")
    );
  }

  function extractDirectiveBlock(block) {
    const aside = block.querySelector("aside");
    const asideText = cleanText(aside?.textContent || "");

    if (asideText) return `[Directive: ${asideText}]`;

    const text = cleanText(block.innerText || block.textContent);
    return text || "";
  }

  function extractNativeCommandMessage(container, includeDirectives, fast) {
    const body = container.matches('[data-testid="ChatMessageContentV2"]') ? container : container.querySelector('[data-testid="ChatMessageContentV2"]');
    if (!body?.querySelector('[data-testid="CustomCommandRenderer"]')) return null;
    return cleanMessageText(fast ? extractNodeTextFast(body, includeDirectives) : extractNodeText(body, { nativeDirectives: includeDirectives }));
  }

  function extractMessageText(container, settings) {
    const includeDirectives = !!settings.chatExportIncludeOocDirectives;
    const native = extractNativeCommandMessage(container, includeDirectives, false);
    if (native !== null) return native;
    const pieces = [];

    const children = Array.from(container.children).filter(child => {
      if (child.closest(".ds-message-quick-actions")) return false;
      return cleanText(child.textContent).length > 0;
    });

    const blocks = children.length ? children : [container];

    for (const block of blocks) {
      if (!isVisible(block)) continue;
      if (block.closest("button, [role='button']")) continue;

      const hasDirective = !!block.querySelector("aside") || isDirectiveText(block.textContent);

      if (hasDirective) {
        if (!includeDirectives) continue;
        const directive = cleanText(extractDirectiveBlock(block));
        if (directive) pieces.push(directive);
        continue;
      }

      const text = cleanMessageText(extractNodeText(block));
      if (!text) continue;
      if (!includeDirectives && isDirectiveText(text)) continue;
      if (looksLikeUiText(text)) continue;

      pieces.push(text);
    }

    return cleanMessageText(pieces.join("\n\n"));
  }

  function findSpeakerName(root, bubble, textContainer) {
    const nativeName = cleanText(bubble.querySelector('[data-testid="ChatBubbleHeader-AvatarName"] p')?.textContent || "");
    if (nativeName) return nativeName;
    const botName = getBotName();
    const contentTop = textContainer?.getBoundingClientRect?.().top || Infinity;

    const candidates = qsa("p, span, h1, h2, h3", bubble)
      .filter(isVisible)
      .filter(el => !el.closest("button, [role='button'], svg"))
      .filter(el => el.getBoundingClientRect().top < contentTop - 1)
      .map(el => cleanText(el.textContent))
      .filter(text => text.length > 0 && text.length <= 80)
      .filter(text => !looksLikeUiText(text))
      .filter(text => !/^[A-Z]{1,3}$/.test(text));

    const named = candidates.find(Boolean);
    if (named) return named;

    const cls = classText(bubble);
    const rowText = classText(root.querySelector(".items-center") || root);

    if (cls.includes("bg-blumine") || rowText.includes("justify-between")) return "You";

    return botName;
  }

  function findSpeakerAvatar(root, textContainer) {
    const nativeAvatar = root.querySelector('[data-testid="ChatBubbleHeader-AvatarName"] img');
    if (nativeAvatar) return nativeAvatar.currentSrc || nativeAvatar.src || "";
    const contentTop = textContainer?.getBoundingClientRect?.().top || Infinity;
    const candidates = qsa("img", root)
      .filter(img => !img.matches('[data-testid="ChatBubbleImage-Image"]'))
      .filter(isVisible)
      .filter(img => img.getBoundingClientRect().top <= contentTop + 4)
      .filter(img => {
        const rect = img.getBoundingClientRect();
        return rect.width >= 20 && rect.width <= 96 && rect.height >= 20 && rect.height <= 110;
      });
    return candidates[0]?.src || "";
  }

  function cleanMessageBody(text, speaker, botName) {
    let next = cleanMessageText(text);

    for (const name of [speaker, botName].filter(Boolean)) {
      next = next.replace(new RegExp(`^${escapeRegExp(name)}\\s*:?\\s*`, "i"), "").trim();
    }

    return cleanMessageText(next);
  }

  function rectSnapshot(el) {
    const rect = el?.getBoundingClientRect?.();
    if (!rect) return null;
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height
    };
  }

  function rectsOverlap(a, b) {
    if (!a || !b || !a.width || !a.height || !b.width || !b.height) return false;
    const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (!width || !height) return false;
    const overlap = width * height;
    const smaller = Math.min(a.width * a.height, b.width * b.height);
    return smaller > 0 && overlap / smaller >= 0.8;
  }

  function extractNodeTextFast(node, nativeDirectives = null) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) return DS.getOriginalChatDisplayNodeText?.(node) ?? node.nodeValue ?? "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const el = node;
    if (nativeDirectives !== null && el.matches('[data-testid="CustomCommandRenderer"]')) return nativeCommandText(el, nativeDirectives);
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "svg", "button", "select", "input", "textarea"].includes(tag)) return "";
    if (tag === "br") return "\n";

    const inner = Array.from(el.childNodes).map(child => extractNodeTextFast(child, nativeDirectives)).join("");
    if (!cleanText(inner)) return "";
    if (tag === "pre") return `\n\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
    if (tag === "code") return `\`${cleanInline(inner)}\``;
    if (tag === "q") return `"${cleanInline(inner)}"`;
    if (tag === "em" || tag === "i") return `*${cleanInline(inner)}*`;
    if (tag === "strong" || tag === "b") return `**${cleanInline(inner)}**`;
    if (tag === "del" || tag === "s") return `~~${cleanInline(inner)}~~`;

    const cls = classText(el).toLowerCase();
    if (tag === "span" && /(^|\s)italic(\s|$)/.test(cls)) return `*${cleanInline(inner)}*`;
    if (tag === "span" && /(^|\s)(font-bold|font-semibold|font-extrabold)(\s|$)/.test(cls)) return `**${cleanInline(inner)}**`;
    if (tag === "span" && /(^|\s)line-through(\s|$)/.test(cls)) return `~~${cleanInline(inner)}~~`;
    if (tag === "li") return `\n- ${cleanInline(inner)}\n`;
    if (["p", "blockquote"].includes(tag)) return `\n\n${inner.trim()}\n\n`;
    return inner;
  }

  function extractMessageTextFast(container, settings) {
    const includeDirectives = !!settings.chatExportIncludeOocDirectives;
    const native = extractNativeCommandMessage(container, includeDirectives, true);
    if (native !== null) return native;
    const pieces = [];
    const children = Array.from(container.children).filter(child => {
      if (child.closest?.(".ds-message-quick-actions")) return false;
      return cleanText(child.textContent).length > 0;
    });
    const blocks = children.length ? children : [container];

    for (const block of blocks) {
      if (block.closest?.("button, [role='button']")) continue;
      const hasDirective = !!block.querySelector?.("aside") || isDirectiveText(block.textContent);
      if (hasDirective) {
        if (!includeDirectives) continue;
        const aside = cleanText(block.querySelector?.("aside")?.textContent || block.textContent || "");
        if (aside) pieces.push(aside.startsWith("[") ? aside : `[Directive: ${aside}]`);
        continue;
      }
      const text = cleanMessageText(extractNodeTextFast(block));
      if (!text || (!includeDirectives && isDirectiveText(text)) || looksLikeUiText(text)) continue;
      pieces.push(text);
    }
    return cleanMessageText(pieces.join("\n\n"));
  }

  // Native conversation image storage path verified against a successful CDN
  // response. Do not resolve arbitrary relative paths, or guess image IDs.
  const NATIVE_IMAGE_PATH = /^conversations\/kp:[a-f0-9]{32}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.webp$/i;
  const NATIVE_IMAGE_ORIGIN = 'https://cdn.nd-api.com';
  function safeExportImageUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 4096) return '';
    const value = raw.trim().replace(/&amp;/g, '&');
    if (NATIVE_IMAGE_PATH.test(value)) return `${NATIVE_IMAGE_ORIGIN}/${value}`;
    if (!/^https?:\/\//i.test(value)) return '';
    try {
      const url = new URL(value);
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '';
      // Repair existing checkpoints produced by the old location.origin
      // resolver only when the path matches the verified native format.
      if (['spicychat.ai','www.spicychat.ai'].includes(url.hostname) && !url.search && !url.hash && NATIVE_IMAGE_PATH.test(url.pathname.slice(1))) return `${NATIVE_IMAGE_ORIGIN}${url.pathname}`;
      if (/(?:^|\/)avatars?\//i.test(url.pathname) || /\b(?:class|type)=avatar/i.test(url.search)) return '';
      return url.href;
    } catch { return ''; }
  }

  function exportImageUrls(message, opts) {
    if (!opts.includeImageLinks || !Array.isArray(message.images)) return [];
    return [...new Set(message.images.map(safeExportImageUrl).filter(Boolean))];
  }
  function nativeImageMetadata(row) {
    if (typeof row?.image_url !== 'string' || !row.image_url.trim()) return undefined;
    const url = safeExportImageUrl(row.image_url);
    const storagePath = NATIVE_IMAGE_PATH.test(row.image_url) ? row.image_url : undefined;
    const result = { source: 'native-message-field', status: url ? 'link-observed' : 'link-unresolved', url: url || undefined, storagePath,
      mediaFileId: typeof row.media_file_id === 'string' && row.media_file_id.length <= 200 ? row.media_file_id : undefined,
      isNsfw: typeof row.is_nsfw === 'boolean' ? row.is_nsfw : undefined };
    if (typeof row.image_prompt === 'string' && row.image_prompt.length <= 20000) result.imagePrompt = row.image_prompt;
    return [result];
  }
  function exportImageMetadata(message, opts) {
    if (!opts.includeImageLinks || !Array.isArray(message.imageMetadata)) return undefined;
    return message.imageMetadata.map(item => {
      const {imagePrompt,...meta}=item;
      return {...meta,url:safeExportImageUrl(item.url)||undefined,...(!opts.censored&&typeof imagePrompt==='string'?{imagePrompt}:{} )};
    });
  }
  function unresolvedImageNote(message, opts) {
    return opts.includeImageLinks && Array.isArray(message.imageMetadata) && message.imageMetadata.some(item=>item.status==='link-unresolved') ? 'Generated image link unavailable in this capture.' : '';
  }

  function imageLikeUrl(raw) {
    try {
      const url = new URL(raw, location.origin);
      return /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:$|[?#])/i.test(url.pathname) ||
        /(?:^|\/)images?\//i.test(url.pathname);
    } catch { return false; }
  }

  function collectExportImageLinks(row = null, text = '', textContainer = null) {
    const urls = [];
    const seen = new Set();
    const add = (raw, knownImage = false) => {
      const url = safeExportImageUrl(raw);
      if (!url || (!knownImage && !imageLikeUrl(url)) || seen.has(url) || urls.length >= 20) return;
      seen.add(url); urls.push(url);
    };
    // A message may contain Markdown images or HTML img tags in its content.
    const content = String(text || '').slice(0, 200000);
    for (const hit of content.matchAll(/!\[[^\]]*\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+[^)]*)?\)/gi)) add(hit[1], true);
    for (const hit of content.matchAll(/<img\b[^>]*\bsrc\s*=\s*['"](https?:\/\/[^'"\s>]+)['"][^>]*>/gi)) add(hit[1], true);
    const mediaFields = ['images', 'image_urls', 'imageUrls', 'image_url', 'imageUrl',
      'attachments', 'attachment', 'media', 'picture', 'pictures'];
    const visit = (value, imageContext = false, depth = 0) => {
      if (depth > 3 || urls.length >= 20) return;
      if (typeof value === 'string') { add(value, imageContext); return; }
      if (Array.isArray(value)) { value.slice(0, 20).forEach(item => visit(item, imageContext, depth + 1)); return; }
      if (!value || typeof value !== 'object') return;
      const type = String(value.type || value.mimeType || value.mime_type || value.content_type || value.contentType || '').toLowerCase();
      // Never label videos/audio/files as images solely because a media key exists.
      if (type && !/(?:image|photo|picture)/.test(type)) return;
      const isImage = imageContext || /(?:image|photo|picture)/.test(type);
      for (const key of ['url','src','imageUrl','image_url','image','href','link']) {
        if (typeof value[key] === 'string') add(value[key], isImage);
      }
      for (const key of mediaFields) if (value[key] != null) visit(value[key], isImage || /image|picture/.test(key), depth + 1);
    };
    if (row && typeof row === 'object') for (const key of mediaFields) {
      if (row[key] != null) visit(row[key], /image|picture/.test(key));
    }
    // Limit DOM lookup to actual message body, excluding chat header/avatar.
    if (textContainer?.querySelectorAll) {
      const body = textContainer.matches?.('[data-testid="ChatBubble-Content"]') ? textContainer : textContainer.querySelector('[data-testid="ChatBubble-Content"]');
      const scope = body || textContainer;
      for (const img of scope.querySelectorAll('img[src]')) {
        if (img.closest('[data-testid="ChatBubbleHeader"],[data-testid="Avatar"],[data-testid="Avatar-Button"],button,[data-ds-owned="1"]')) continue;
        add(img.currentSrc || img.getAttribute('src'), true);
      }
      for (const link of scope.querySelectorAll('a[href]')) {
        if (!link.closest('[data-testid="ChatBubbleHeader"],button,[data-ds-owned="1"]')) add(link.getAttribute('href'), false);
      }
    }
    return urls;
  }

  function domGeneratedImageMetadata(textContainer) {
    const body = textContainer?.matches?.('[data-testid="ChatBubble-Content"]') ? textContainer : textContainer?.querySelector?.('[data-testid="ChatBubble-Content"]');
    const nativeImages = body ? Array.from(body.querySelectorAll('img[data-testid="ChatBubbleImage-Image"]')).slice(0,20) : [];
    return nativeImages.length ? nativeImages.map(img=>{const url=safeExportImageUrl(img.currentSrc||img.getAttribute('src'));return {source:'native-message-image',status:url?'link-observed':'link-unresolved',url:url||undefined};}) : undefined;
  }

  function collectMessagesFast(settings = DS.state?.settings || {}, rootsOverride = []) {
    const botName = getBotName();
    const isGroup = !!currentGroupProfile();
    const messages = [];
    const roots = Array.isArray(rootsOverride) ? rootsOverride.slice() : [];
    roots.sort((a, b) => {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });

    for (const root of roots) {
      const rawId = String(root?.id || "");
      if (!rawId) continue;
      const bubble = root.querySelector('[data-testid="ChatBubble-Column"]') || root.querySelector("div[class*='m-[0_10px_0_53px]'], div[class*='m-[0_32px_0_10px]']") ||
        root.querySelector("div[class*='bg-blumine'], div[class~='bg-gray-4']");
      if (!bubble) {
        messages.push(...collectMessages(settings, [root]));
        continue;
      }

      const bubbleClass = classText(bubble);
      const isUser = bubble.getAttribute("data-chat-bubble-side") === "user" || bubbleClass.includes("m-[0_10px_0_53px]") || bubbleClass.includes("bg-blumine");
      const textContainer = bubble.querySelector('[data-testid="ChatBubble-Content"]') || bubble.querySelector("div[class*='overflow-wrap']") || bubble.querySelector("div.flex.flex-col.w-full");
      if (!textContainer) {
        messages.push(...collectMessages(settings, [root]));
        continue;
      }

      const named = cleanText(bubble.querySelector('[data-testid="ChatBubbleHeader-AvatarName"] p')?.textContent || bubble.querySelector("p")?.textContent || "");
      const groupSpeaker = !isUser && isGroup ? mountedGroupSpeaker(root) : null;
      const speaker = groupSpeaker?.name || (!isUser && isGroup ? "Unknown group speaker" : (named && !looksLikeUiText(named) ? named : (isUser ? "You" : botName)));
      const text = cleanMessageBody(extractMessageTextFast(textContainer, settings), speaker, botName);
      const images = collectExportImageLinks(null, text, textContainer);
      const imageMetadata = domGeneratedImageMetadata(textContainer);
      if ((!text && !images.length && !imageMetadata?.length) || (text && looksLikeUiText(text) && !imageMetadata?.length)) continue;

      messages.push({
        id: rawId.replace(/^message-/, ""),
        speaker,
        ...(!isUser && isGroup ? {authorId:groupSpeaker?.authorId,speakerSource:groupSpeaker?.source || 'unverified'} : {}),
        text,
        role: isUser ? "user" : "bot",
        avatar: !isUser&&isGroup ? groupSpeaker?.avatar||'' : bubble.querySelector('[data-testid="ChatBubbleHeader-AvatarName"] img')?.src || findSpeakerAvatar(root,textContainer),
        images, imageMetadata
      });
    }
    return messages;
  }

  function collectMessages(settings = DS.state?.settings || {}, rootsOverride = null) {
    const botName = getBotName();
    const isGroup = !!currentGroupProfile();
    const seenIds = new Set();
    const renderedCopies = new Map();
    const messages = [];
    const roots = Array.isArray(rootsOverride) ? rootsOverride : getMessageRoots();

    for (const root of roots) {
      const rawId = String(root.id || "");
      if (rawId && seenIds.has(rawId)) continue;
      if (rawId) seenIds.add(rawId);

      const bubble = findMessageBubble(root);
      if (!bubble) continue;

      const textContainer = findMessageTextContainer(bubble);
      if (!textContainer) continue;

      const detectedSpeaker = findSpeakerName(root, bubble, textContainer);
      const bubbleClass = classText(bubble);
      const isUser = bubble.getAttribute("data-chat-bubble-side") === "user" || bubbleClass.includes("m-[0_10px_0_53px]") || bubbleClass.includes("bg-blumine") || detectedSpeaker === "You";
      const groupSpeaker = !isUser && isGroup ? mountedGroupSpeaker(root) : null;
      const speaker = groupSpeaker?.name || (!isUser && isGroup ? 'Unknown group speaker' : detectedSpeaker);
      const text = cleanMessageBody(extractMessageText(textContainer, settings), speaker, botName);
      const images = collectExportImageLinks(null, text, textContainer);
      const imageMetadata = domGeneratedImageMetadata(textContainer);

      if ((!text && !images.length && !imageMetadata?.length) || (text && looksLikeUiText(text) && !imageMetadata?.length)) continue;

      // SpicyChat can briefly render two copies of the same row during a rerender.
      // Only drop copies that occupy the same place on screen. Identical messages
      // later in the conversation are kept.
      const bodyKey = norm(`${speaker}\n${text}\n${images.join("\n")}\n${imageMetadata?.length && !images.length ? rawId : ""}`);
      const rect = rectSnapshot(root);
      const copies = renderedCopies.get(bodyKey) || [];
      if (copies.some(copy => (rawId && copy.id === rawId) || rectsOverlap(rect, copy.rect))) continue;
      copies.push({ id: rawId, rect });
      renderedCopies.set(bodyKey, copies);

      messages.push({
        id: rawId.replace(/^message-/, ""),
        speaker,
        ...(!isUser && isGroup ? {authorId:groupSpeaker?.authorId,speakerSource:groupSpeaker?.source || 'unverified'} : {}),
        text,
        role: isUser ? "user" : "bot",
        avatar: !isUser&&isGroup ? groupSpeaker?.avatar||'' : findSpeakerAvatar(root, textContainer),
        images, imageMetadata
      });
    }

    return messages;
  }

  function hrefFor(selector) {
    const el = document.querySelector(selector);
    const href = el?.getAttribute?.("href") || "";

    if (!href) return "";

    try {
      return new URL(href, location.origin).href;
    } catch {
      return href;
    }
  }

  function elementBeforeFirstMessage(el, firstMessage) {
    if (!firstMessage || !el) return true;
    return !!(el.compareDocumentPosition(firstMessage) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  function exportTagLabelAllowed(value) {
    const key=norm(value);
    return !!key&&key!=='see what moves these meters'&&!/^playing as/i.test(key);
  }
  function collectTopTags(firstMessage) {
    const botName = getBotName();
    const tags = [];
    const seen = new Set();

    qsa("button", getRoot())
      .filter(isVisible)
      .filter(button => elementBeforeFirstMessage(button, firstMessage))
      .filter(button => !ignoredArea(button, { allowInsideMessage: false }))
      .filter(button => !button.getAttribute("aria-label"))
      .forEach(button => {
        const text = cleanText(button.textContent);
        const key = norm(text);
        const loadPreviousKey = button.querySelector("[data-translate-key='chat:page.action.loadPreviousMessages']");

        if (!text || text.length > 40) return;
        if (loadPreviousKey || key === "load previous messages") return;
        if (seen.has(key)) return;
        if (looksLikeUiText(text) || !exportTagLabelAllowed(text)) return;
        if (key === norm(botName)) return;

        seen.add(key);
        tags.push(text);
      });

    return tags;
  }

  function collectVisibleIntro(firstMessage, info) {
    const ignored = new Set([
      norm(info.name),
      norm(info.creator),
      ...info.tags.map(norm)
    ]);

    const candidates = qsa("p", getRoot())
      .filter(isVisible)
      .filter(p => elementBeforeFirstMessage(p, firstMessage))
      .filter(p => !ignoredArea(p, { allowInsideMessage: false }))
      .map(p => cleanText(p.textContent))
      .filter(text => text.length >= 12)
      .filter(text => !looksLikeUiText(text))
      .filter(text => !ignored.has(norm(text)))
      .filter(text => !text.startsWith("@"));

    return candidates[0] || "";
  }

  function collectVisibleSection(labelNames, firstMessage) {
    const labels = labelNames.map(norm);

    const labelNodes = qsa("h1, h2, h3, h4, h5, label, p, span, div", getRoot())
      .filter(isVisible)
      .filter(el => elementBeforeFirstMessage(el, firstMessage))
      .filter(el => !ignoredArea(el, { allowInsideMessage: false }))
      .filter(el => {
        const text = norm(el.textContent);
        return labels.includes(text) || labels.some(label => text === `${label}:`);
      });

    for (const labelEl of labelNodes) {
      const labelText = cleanText(labelEl.textContent);
      const parent = labelEl.parentElement;

      const candidates = [
        labelEl.nextElementSibling,
        parent?.querySelector("textarea"),
        parent?.querySelector("[contenteditable='true']"),
        parent?.nextElementSibling,
        parent?.parentElement?.nextElementSibling
      ].filter(Boolean);

      for (const candidate of candidates) {
        if (!isVisible(candidate) || ignoredArea(candidate, { allowInsideMessage: false })) continue;

        const text = cleanText(candidate.value || candidate.innerText || candidate.textContent);
        if (text && text.length > 8 && !looksLikeUiText(text) && !labels.includes(norm(text))) {
          return text;
        }
      }

      const parentText = cleanText(parent?.innerText || parent?.textContent || "");
      if (parentText.length > labelText.length + 12) {
        const text = cleanText(parentText.replace(labelText, ""));
        if (text && !looksLikeUiText(text)) return text;
      }
    }

    return "";
  }

  function currentGroupProfile() {
    const link = document.querySelector("a[aria-label='chatbot-profile'][href*='/group/']");
    return link && /\/group\/[0-9a-f-]{36}\/?$/i.test(link.pathname) ? link : null;
  }
  function mountedGroupSpeaker(root) {
    const bot=root?.querySelector('[data-testid="ChatBubble-Column"][data-chat-bubble-side="bot"]');
    const header = bot?.querySelector('[data-testid="ChatBubbleHeader-AvatarName"]');
    const link = header?.querySelector('a[href*="/chatbot/"], a[href*="/group/"]');
    const match = link?.origin === location.origin && link.pathname.match(/^\/(?:[a-z]{2}\/)?chatbot\/([0-9a-f-]{36})\/?$/i);
    const name = cleanInline(link?.querySelector('p.chatHeaderName')?.textContent || header?.querySelector('p.chatHeaderName')?.textContent || '');
    if(!name || (link && !match))return null; // Group/profile links are not individual author evidence.
    return {name,authorId:match ? match[1].toLowerCase() : undefined,avatar:header?.querySelector('img')?.src || link?.querySelector('img')?.src || '',source:'mounted-message'};
  }
  const groupSpeakerCache = new WeakMap();
  function groupSpeakerEvidence(visibleBot) {
    if (groupSpeakerCache.has(visibleBot)) return groupSpeakerCache.get(visibleBot);
    const byId = new Map();
    for (const root of getMessageRoots()) {
      const speaker = mountedGroupSpeaker(root);
      const id=String(root.id).replace(/^message-/, '').toLowerCase();
      if(!speaker||!EXPORT_UUID.test(id))continue;
      if(byId.has(id)){const prior=byId.get(id);if(!prior||prior.name!==speaker.name||prior.authorId!==speaker.authorId)byId.set(id,null);}
      else byId.set(id,speaker);
    }
    groupSpeakerCache.set(visibleBot,byId);
    return byId;
  }
  // Legacy group captures may contain the group name for every AI row.
  // Repair only the export copy using exact mounted IDs; never rewrite a saved checkpoint.
  function groupExportRow(message, evidence) {
    if (!evidence || !['bot','assistant','character'].includes(String(message.role || '').toLowerCase()) || message.speakerSource === 'mounted-message') return message;
    const observed = evidence.get(String(message.id||'').toLowerCase());
    return {...message,speaker:observed?.name || 'Unknown group speaker',avatar:observed?.avatar || '',authorId:observed?.authorId,speakerSource:observed?.source || 'unverified'};
  }
  function visibleGroupMembers() {
    const members = [],seenIds=new Set();
    for (const button of document.querySelectorAll('[data-testid="GroupChatCharacterSelector-MemberButton"]')) {
      const image = button.querySelector('img'),link=button.querySelector('a[href*="/chatbot/"]');
      const match=link?.origin===location.origin&&link.pathname.match(/^\/(?:[a-z]{2}\/)?chatbot\/([0-9a-f-]{36})\/?$/i);
      const id=match?match[1].toLowerCase():undefined,name=cleanInline(image?.alt || button.textContent);
      if(!name||(id&&seenIds.has(id)))continue;
      if(id)seenIds.add(id);members.push({name,avatar:image?.src||'',...(id?{id}:{} )});
    }
    // Name-only selector entries are observations, not verified member IDs.
    return members;
  }
  function collectBotInfo() {
    const firstMessage = getMessageRoots()[0] || null;
    const info = {
      name: getBotName(),
      creator: cleanText(document.querySelector("a[aria-label='creator-profile']")?.textContent || ""),
      chatUrl: location.href,
      profileUrl: hrefFor("a[aria-label='chatbot-profile']"),
      tags: [],
      intro: "",
      description: "",
      personality: "",
      scenario: "",
      lorebook: "",
      definition: ""
    };

    info.tags = collectTopTags(firstMessage);
    info.intro = collectVisibleIntro(firstMessage, info);
    info.description = collectVisibleSection(["description", "bot description", "character description"], firstMessage);
    info.personality = collectVisibleSection(["personality", "character personality"], firstMessage);
    info.scenario = collectVisibleSection(["scenario", "setting"], firstMessage);
    info.lorebook = collectVisibleSection(["lorebook", "lore book", "lore", "world info"], firstMessage);
    info.definition = collectVisibleSection(["definition", "character definition", "bot definition"], firstMessage);

    for (const key of Object.keys(info)) {
      if (Array.isArray(info[key])) continue;
      info[key] = cleanText(info[key]);
    }

    if (currentGroupProfile()) {
      info.type = 'group';
      info.members = visibleGroupMembers();
      info.membershipSource = 'visible-selector';
    }
    return info;
  }

  async function collectAvailableBotInfo() {
    const visible = collectBotInfo();
    if (visible.type === 'group') return { ...visible, source: 'visible-group-chat' };
    const botId = String(location.pathname.match(/^\/chat\/([^/]+)/)?.[1] || "").trim();
    let remote = null;

    try {
      if (botId && typeof DS.fetchCharacterArchiveData === "function") {
        remote = await DS.fetchCharacterArchiveData(botId);
      }
    } catch {}

    if (!remote) return { ...visible, source: "visible-chat" };

    const pick = (a, b) => cleanText(a || b || "");
    const list = (...values) => [...new Set(values.flat().filter(Boolean).map(item => cleanText(item)).filter(Boolean))];

    return {
      ...visible,
      id: botId || remote.id || "",
      name: pick(remote.name, visible.name),
      creator: pick(remote.creator, visible.creator),
      avatar: pick(remote.avatar, visible.avatar),
      visibility: pick(remote.visibility, visible.visibility),
      createdAt: remote.createdAt || visible.createdAt || null,
      profileUrl: visible.profileUrl || (botId ? `${location.origin}/chatbot/${botId}` : ""),
      // Character/profile tags are authoritative when available. The broad
      // visible chat button fallback must not append Persona or meter controls.
      tags: list(Array.isArray(remote.tags)&&remote.tags.length?remote.tags:visible.tags||[]).filter(exportTagLabelAllowed),
      greeting: pick(remote.greeting, visible.greeting || visible.intro),
      alternateGreetings: Array.isArray(remote.alternateGreetings) ? remote.alternateGreetings : [],
      intro: visible.intro,
      description: pick(remote.description, visible.description),
      personality: pick(remote.personality, visible.personality),
      scenario: pick(remote.scenario, visible.scenario),
      examples: pick(remote.examples, visible.examples),
      lorebook: visible.lorebook,
      definition: pick(remote.personality, visible.definition),
      source: remote.source || "visible-chat"
    };
  }

  function formatBotInfo(botInfo) {
    const lines = ["## Bot info"];

    if (botInfo.name) lines.push(`Name: ${botInfo.name}`);
    if (botInfo.type === "group") lines.push(`Group members (visible): ${(botInfo.members || []).map(m=>m.name).join(", ") || "Not observed"}`);
    if (botInfo.creator) lines.push(`Creator: ${botInfo.creator}`);
    if (botInfo.profileUrl) lines.push(`Profile: ${botInfo.profileUrl}`);
    if (botInfo.tags.length) lines.push(`Tags: ${botInfo.tags.join(", ")}`);
    if (botInfo.createdAt) lines.push(`Created: ${new Date(botInfo.createdAt).toLocaleString()}`);
    if (botInfo.visibility) lines.push(`Visibility: ${botInfo.visibility}`);
    if (botInfo.source) lines.push(`Bot info source: ${botInfo.source}`);

    const blocks = [
      ["Greeting", botInfo.greeting],
      ["Alternate greetings", (botInfo.alternateGreetings || []).join("\n\n---\n\n")],
      ["Visible intro", botInfo.intro],
      ["Description", botInfo.description],
      ["Personality", botInfo.personality],
      ["Scenario", botInfo.scenario],
      ["Example dialogue", botInfo.examples],
      ["Lorebook", botInfo.lorebook],
      ["Definition", botInfo.definition]
    ].filter(([, value]) => value);

    for (const [label, value] of blocks) {
      lines.push(`\n### ${label}\n${value}`);
    }

    return cleanText(lines.join("\n"));
  }

  function formatNumber(value, digits = 2) {
    if (!Number.isFinite(Number(value))) return "";
    return Number(value).toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
  }

  function metadataLines(record) {
    if (!record || typeof record !== "object") return [];
    const lines = [];
    if (record.createdAt) {
      const date = new Date(record.createdAt);
      if (!Number.isNaN(date.getTime())) lines.push(date.toLocaleString());
    }
    const requested = cleanInline(record.requestedModel || record.inferenceModel);
    const engine = cleanInline(record.responseEngine || record.engine);
    const actual = cleanInline(record.actualModel), hint = cleanInline(record.serverModel || record.model), toolkit = cleanInline(record.toolkitModel);
    if(record.conflictingModel)lines.push('Conflicting historical model evidence — not resolved');
    else {
      if(requested)lines.push('Requested model: '+requested);
      if(engine)lines.push('Response engine: '+engine);
      if(actual)lines.push('Actual model: '+actual);
      if(hint)lines.push('Server model hint (unverified): '+hint);
      if(toolkit)lines.push('Toolkit historical label (unverified): '+toolkit);
    }
    if (record.elapsedMs != null && Number.isFinite(Number(record.elapsedMs))) lines.push(`${formatNumber(Number(record.elapsedMs) / 1000, 1)}s generation`);
    const settings = record.settings || record.inferenceSettings;
    if (settings && typeof settings === "object") {
      const parts = [];
      const add = (label, value, digits = 2) => { if (value != null && Number.isFinite(Number(value))) parts.push(`${label} ${formatNumber(value, digits)}`); };
      add("Max", settings.maxTokens ?? settings.max_tokens ?? settings.max_new_tokens, 0);
      add("Temp", settings.temperature);
      add("Top P", settings.topP ?? settings.top_p);
      add("Top K", settings.topK ?? settings.top_k, 0);
      add("Repeat", settings.repetitionPenalty ?? settings.repetition_penalty);
      if (parts.length) lines.push(parts.join(" · "));
    }
    return lines;
  }

  async function loadGenerationMetadata() {
    try {
      const key = DS.MESSAGE_GENERATION_METADATA_KEY || "messageGenerationMetadata";
      const result = await DS.storageGet?.(key);
      const store = result?.[key];
      return store && typeof store === "object" && !Array.isArray(store) ? store : {};
    } catch {
      return {};
    }
  }

  const exportModelFields=['requestedModel','responseEngine','actualModel','serverModel','toolkitModel'];
  function exportMessageTimestamp(value){
    const n=typeof value==='number'?value:typeof value==='string'&&/^\d{13}$/.test(value)?Number(value):typeof value==='string'&&/^\d{4}-\d\d-\d\dT/.test(value)?Date.parse(value):NaN;
    return Number.isSafeInteger(n)&&n>=946684800000&&n<=8640000000000000?n:null;
  }
  function exportMetadataFor(message,metadata,ids){
    const record=metadata[String(message.id||'').toLowerCase()]||metadata[message.id];
    const time=exportMessageTimestamp;
    if(record&&String(record.conversationId||'').toLowerCase()===String(ids.conversationId||'').toLowerCase()&&ids.conversationId&&time(message.createdAt)&&time(record.createdAt)===time(message.createdAt)){
      const {accountScope:_,...safe}=record;return safe;
    }
    return time(message.createdAt)?{createdAt:time(message.createdAt)}:null;
  }
  async function recoverExportModels(messages,metadata,ids,context){
    if(!context||context.budget<=0||!ids.conversationId||!exportSameChat(ids)||DS.canStartForegroundWork?.()===false||DS.sharedRuntimeCapability?.("historicalModelLookup")!==true)return;
    const missing=messages.filter(m=>['bot','assistant','character','ai'].includes(m.role)&&EXPORT_UUID.test(m.id||'')&&exportMessageTimestamp(m.createdAt)&&!['actualModel','responseEngine','conflictingModel'].some(k=>exportMetadataFor(m,metadata,ids)?.[k])).slice(0,Math.min(context.budget,200));
    if(!missing.length)return;
    if(!context.scopePromise)context.scopePromise=Promise.resolve(DS.readObservedAccountScope?.()).catch(()=>null);
    const identity=await context.scopePromise;if(!identity||!exportSameChat(ids)){context.budget=0;return;}
    const current=await DS.readObservedAccountScope?.();if(current?.scope!==identity.scope||!exportSameChat(ids)){context.budget=0;return;}
    context.budget-=missing.length;const refs=missing.map(m=>({id:m.id.toLowerCase(),createdAt:exportMessageTimestamp(m.createdAt)}));
    const reply=await new Promise(resolve=>{let done=false;const timer=setTimeout(()=>finish(null),8000);function finish(v){if(done)return;done=true;clearTimeout(timer);resolve(v);}try{chrome.runtime.sendMessage({type:'DSQ_MESSAGE_METADATA_LOOKUP',accountScope:identity.scope,importedScope:identity.importedScope&&identity.importedScope===current.importedScope?identity.importedScope:null,conversationId:ids.conversationId,refs},v=>finish(chrome.runtime.lastError?null:v));}catch{finish(null);}});
    const after=await DS.readObservedAccountScope?.();if(!reply?.ok||!Array.isArray(reply.rows)||after?.scope!==identity.scope||after?.importedScope!==current.importedScope||!exportSameChat(ids)){context.budget=0;return;}
    const expected=new Set(refs.map(r=>r.id+':'+r.createdAt));for(const r of reply.rows){if(r?.conversationId!==ids.conversationId||!expected.has(r.id+':'+r.createdAt))continue;
      const prior=metadata[r.id];const exact=prior&&prior.conversationId===r.conversationId&&exportMessageTimestamp(prior.createdAt)===r.createdAt&&(prior.accountScope===identity.scope||prior.accountScope&&prior.accountScope===identity.importedScope)?prior:{};
      const merged={...exact,...r,role:'bot',source:r.evidenceOrigins?.some(x=>x==='imported-portable'||x==='imported-legacy'||x==='imported-research')?'retained-model-evidence-with-imports':'retained-local-model-evidence',accountScope:identity.scope,modelResponseObserved:exact.modelResponseObserved===true||r.modelResponseObserved===true,settings:{...(r.settings||{}),...(exact.settings||{})}};
      for(const field of exportModelFields)if(exact[field])merged[field]=exact[field];
      if(exact.conflictingModel||r.conflictingModel||exportModelFields.some(k=>exact[k]&&r[k]&&exact[k]!==r[k]))merged.conflictingModel=true;
      metadata[r.id]=merged;
    }
  }
  function styleSnapshot(el, fallback = {}) {
    if (!el) return { ...fallback };
    try {
      const css = getComputedStyle(el);
      return {
        background: css.backgroundColor || fallback.background || "",
        color: css.color || fallback.color || "",
        borderColor: css.borderColor || fallback.borderColor || "",
        borderWidth: css.borderWidth || fallback.borderWidth || "",
        borderStyle: css.borderStyle || fallback.borderStyle || "",
        borderRadius: css.borderRadius || fallback.borderRadius || "",
        fontFamily: css.fontFamily || fallback.fontFamily || "",
        fontSize: css.fontSize || fallback.fontSize || "",
        lineHeight: css.lineHeight || fallback.lineHeight || "",
        padding: css.padding || fallback.padding || ""
      };
    } catch {
      return { ...fallback };
    }
  }

  function captureAppearanceTemplate() {
    const roots = getMessageRoots();
    let userBubble = null;
    let botBubble = null;
    for (const root of roots) {
      const bubble = findMessageBubble(root);
      if (!bubble) continue;
      const cls = classText(bubble);
      const isUser = cls.includes("m-[0_10px_0_53px]") || cls.includes("bg-blumine");
      if (isUser && !userBubble) userBubble = bubble;
      if (!isUser && !botBubble) botBubble = bubble;
      if (userBubble && botBubble) break;
    }
    const body = styleSnapshot(document.body, { background: "#0b0b0d", color: "#eee" });
    const bot = styleSnapshot(botBubble, { background: "#17171b", color: body.color, borderRadius: "16px" });
    const user = styleSnapshot(userBubble, { background: "#163241", color: body.color, borderRadius: "16px" });
    const inlineCode = document.querySelector("div[id^='message-'] .ds-alt-dialogue, div[id^='message-'] code:not(pre code), div[id^='message-'] blockquote.bg-colorHighlight");
    const code = styleSnapshot(inlineCode, { background: "#24242b", color: body.color, borderRadius: "5px" });
    return { body, bot, user, code, capturedAt: Date.now() };
  }

  // Status dividers may render inside a message row or between message rows.
  // Inspect the currently mounted chat only, and associate each divider with
  // the closest preceding message row in DOM order.
  // This is NOT a full Rulebook state or a replay of unmounted history.
  function collectVisibleRulebookState(messages = []) {
    const root = getRoot();
    const messageRoots = getMessageRoots();
    const dividers = qsa('[data-testid="RulebookStatusDividers"]', root)
      .filter(el => !el.closest('#ds-chat-export-modal, #ds-qol-panel'));
    const events = [];
    // Track actual DOM nodes, not their text: two distinct Story Moments may
    // have identical wording after one message and must remain separate.
    const seenNodes = new Set();
    const positions = new Map((messages || []).map((message, index) => [String(message.id || ''), index + 1]));
    // DOM order is essential: a divider belongs to the most recent message.
    const items = [
      ...messageRoots.map(el => ({ el, isMessage: true })),
      ...dividers.map(el => ({ el, isMessage: false }))
    ].sort((a, b) => a.el === b.el ? 0 :
      (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    let currentMessageId = null;
    for (const item of items) {
      if (item.isMessage) {
        currentMessageId = String(item.el.id || '').replace(/^message-/, '') || null;
        continue;
      }
      const divider = item.el;
      // Multiple Rulebook changes can share one divider; preserve each one.
      const changes = qsa('[data-testid="RulebookStatusDividers-Divider"]', divider);
      const labels = changes.length ? changes : [divider];
      for (const label of labels) {
        const raw = cleanInline(label.textContent);
        if (!raw || raw.length > 2000) continue;
        const type = /\bstory\s+moments?\b/i.test(raw) ? 'story-moments'
          : /\bstory\s+(?:time|clock)\b/i.test(raw) ? 'story-time' : 'other';
        // Guard against the same nested label appearing in multiple container
        // queries, but never collapse distinct updates by text or message ID.
        if (seenNodes.has(label)) continue;
        seenNodes.add(label);
        events.push({
          type,
          text: raw,
          messageId: currentMessageId,
          ...(currentMessageId && positions.has(currentMessageId)
            ? { messageNumber: positions.get(currentMessageId) } : {})
        });
      }
    }
    return {
      source: 'mounted-rulebook-status-dividers',
      capturedAt: new Date().toISOString(),
      coverage: 'currently-mounted-chat-only',
      complete: false,
      mountedMessages: messageRoots.length,
      nativeStoryClock: DS.getMountedNativeStoryClock?.() || null,
      nativeJournals: DS.getMountedNativeJournals?.() || [],
      events
    };
  }

  function plainRulebookState(state, opts = {}) {
    const lines = [
      'Source: Rulebook status updates visible in currently mounted chat messages',
      'Coverage: mounted chat only; API-fetched older messages do not contain these divider events',
      'Complete Rulebook state backup: no',
      `Captured: ${state?.capturedAt || 'unknown'}`
    ];
    const events = Array.isArray(state?.events) ? state.events : [];
    if (!events.length) lines.push('No Rulebook status updates found in mounted chat.');
    for (const event of events) {
      const position = event.messageNumber ? ` #${event.messageNumber}` : '';
      lines.push(`Message${position} [${event.messageId || 'unknown'}] (${event.type}): ${event.text}`);
    }
    if (state?.nativeStoryClock) lines.push(`Native Story Clock (mounted): ${state.nativeStoryClock.label}`);
    for (const journal of opts.censored ? [] : (state?.nativeJournals || [])) {
      lines.push(`Native journal (mounted only, not complete): ${journal.label || journal.meterId || 'unknown'} · ${journal.reportedCountLabel || 'count unknown'}`);
      for (const entry of journal.entries || []) lines.push(`[${entry.when || 'time unknown'}] ${entry.label}`);
    }
    return lines.join('\n');
  }

  async function buildExportData(settings, messageOverride = null, captureStatus = null) {
    const messages = Array.isArray(messageOverride) ? [] : collectMessages(settings);
    const ids=chatRouteIds(),href=exportRouteKey(),epoch=exportRouteEpoch();
    const guard=()=>{if(exportRouteKey()!==href||exportRouteEpoch()!==epoch||!exportSameChat(ids))throw Error("Conversation changed while preparing export.");};
    const metadata=await loadGenerationMetadata();guard();
    if(Array.isArray(messageOverride)){
      for(let i=0;i<messageOverride.length;i++){
        messages.push({...messageOverride[i]});
        if(i%2048===2047){await new Promise(done=>setTimeout(done,0));guard();}
      }
    }
    if(Array.isArray(messageOverride)&&settings.chatExportIncludeGenerationDetails!==false){const context={budget:1000};for(let i=0;i<messages.length&&context.budget>0;i+=200){await recoverExportModels(messages.slice(i,i+200),metadata,ids,context);guard();}}
    for(let i=0;i<messages.length;i++){
      const message=messages[i];message.metadata=exportMetadataFor(message,metadata,ids);
      if(i%1024===1023){await new Promise(done=>setTimeout(done,0));guard();}
    }
    const botInfo=await collectAvailableBotInfo();guard();
    const optimizedAccount=settings.chatExportOptimizedInternal===true&&captureStatus?.source==='api'&&captureStatus?.complete===true?await exportAccountScope():null;guard();
    const cloneAncestry=await DS.readVerifiedConversationClone?.(ids.conversationId,ids.characterId);guard();
    const creation=cloneAncestry?null:await DS.readVerifiedConversationCreation?.(ids.conversationId,ids.characterId);guard();
    return {
      exportedAt: new Date().toISOString(),
      optimizedAccount,
      chatUrl: href,
      activePersonaAtExport: DS.readNativeActivePersona?.() || null,
      botInfo,cloneAncestry,conversationType:cloneAncestry?"cloned":creation?"new":"unknown",
      rulebook: settings.chatExportIncludeRulebook === true ? (DS.snapshotVisibleRulebook?.() || null) : null,
      rulebookState: settings.chatExportIncludeRulebookState === true ? collectVisibleRulebookState(messages) : null,
      appearanceTemplate: captureAppearanceTemplate(),
      messages,
      olderMessagesAvailable: !!findLoadPreviousMessagesButton(),
      captureStatus: captureStatus ? {...captureStatus,messages:undefined,session:undefined} : null,
      includesOocDirectives: settings.chatExportIncludeOocDirectives === true
    };
  }

  // Same native endpoint and cursor contract as Research Export. Read only when
  // explicitly requested; do not put memory text in checkpoints or diagnostics.
  function scrubExportMemory(value, depth=0) {
    if(depth>25)return '[depth-limit]';
    if(Array.isArray(value))return value.map(v=>scrubExportMemory(v,depth+1));
    if(!value||typeof value!=='object')return value;
    return Object.fromEntries(Object.entries(value).filter(([k])=>!/(?:authorization|credential|password|cookie|api.?key|secret|bearer|jwt|(?:auth|access|refresh|id|session)?_?token(?:$|_))/i.test(k)).map(([k,v])=>[k,scrubExportMemory(v,depth+1)]));
  }
  async function readExportMemories(ids, {active=()=>true,progress=()=>{}}={}) {
    const items=[], seen=new Set(); let pages=0,cursor='', bytes=0;
    const result=(status,reason=null)=>({source:'native-memory-api',conversationId:ids.conversationId,status,reason,items,pages,paginationComplete:status==='retrieved'||status==='empty-confirmed',nextCursor:cursor||null,checkedAt:new Date().toISOString()});
    const current=()=>active()&&exportSameChat(ids)&&DS.canStartForegroundWork?.()!==false;
    const valid=id=>typeof id==='string'&&id.toLowerCase().startsWith(ids.conversationId+'.')&&EXPORT_UUID.test(id.slice(ids.conversationId.length+1));
    if(!EXPORT_UUID.test(ids.conversationId)||!EXPORT_UUID.test(ids.characterId)||typeof DS.researchReadConversationMemories!=='function')return result('unavailable','memory-reader-unavailable');
    const runId=`chat-memory-${Date.now()}-${Math.random().toString(36).slice(2,12)}`;
    while(pages<1000){
      if(!current())return result('unavailable','cancelled-or-chat-changed');
      progress(`Reading native Memories · ${items.length} retrieved`);
      let response;
      try{response=await DS.researchReadConversationMemories(ids.conversationId,runId,cursor,'chat-export');}catch{return result('unavailable','request-error');}
      if(!current())return result('unavailable','cancelled-or-chat-changed');
      if(!response?.ok)return result('unavailable',response?.status||'memory-api-not-confirmed');
      if(response.conversationId!==ids.conversationId||!Array.isArray(response.memories)||response.memories.length>50)return result('unavailable','unexpected-memory-response');
      const page=response.memories;
      const pageIds=page.map(m=>String(m?.id||'').toLowerCase());
      if(pageIds.some(id=>!valid(id)||seen.has(id))||new Set(pageIds).size!==pageIds.length)return result('unavailable','invalid-or-repeated-memory-id');
      const clean=page.map(m=>scrubExportMemory(m));
      bytes+=JSON.stringify(clean).length;
      if(bytes>16*1024*1024)return result('unavailable','memory-snapshot-size-limit');
      for(let i=0;i<clean.length;i++){seen.add(pageIds[i]);items.push(clean[i]);}
      pages++;
      if(page.length<50){cursor='';return result(items.length?'retrieved':'empty-confirmed');}
      cursor=pageIds.at(-1);
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    return result('unavailable','memory-page-safety-limit');
  }
  DS.readCurrentChatNativeMemories = function readCurrentChatNativeMemories(options = {}) {
    return readExportMemories(chatRouteIds(), options);
  };
  async function attachExportMemories(data,opts,progress,active=()=>true){
    if(!opts.includeMemories||opts.censored)return data;
    const ids=chatRouteIds();
    if(!exportDataCurrent(data)||!active())throw Error('Chat changed or export closed.');
    const memories=await readExportMemories(ids,{active,progress});
    if(!exportDataCurrent(data)||!active())throw Error('Chat changed or export closed.');
    return {...data,nativeMemories:memories};
  }
  function memoryExportValue(data,opts){
    if(!opts.includeMemories)return undefined;
    if(opts.censored)return {status:'omitted-censored',paginationComplete:false,reason:'Native Memory content is not covered by message censorship'};
    return data.nativeMemories||{status:'not-fetched',paginationComplete:false,reason:'Fetched on Copy, Download or Print'};
  }
  function plainExportMemories(data,opts){
    const value=memoryExportValue(data,opts);
    return value?JSON.stringify(value,null,2):'';
  }

  function plainBotInfo(botInfo) {
    const lines = [];
    if (botInfo.name) lines.push(`Name: ${botInfo.name}`);
    if (botInfo.type === "group") lines.push(`Group members (visible): ${(botInfo.members || []).map(m=>m.name).join(", ") || "Not observed"}`);
    if (botInfo.creator) lines.push(`Creator: ${botInfo.creator}`);
    if (botInfo.profileUrl) lines.push(`Profile: ${botInfo.profileUrl}`);
    if (botInfo.tags.length) lines.push(`Tags: ${botInfo.tags.join(", ")}`);
    if (botInfo.createdAt) lines.push(`Created: ${new Date(botInfo.createdAt).toLocaleString()}`);
    if (botInfo.visibility) lines.push(`Visibility: ${botInfo.visibility}`);
    if (botInfo.source) lines.push(`Bot info source: ${botInfo.source}`);
    for (const [label, value] of [["Greeting", botInfo.greeting], ["Alternate greetings", (botInfo.alternateGreetings || []).join("\n\n---\n\n")], ["Visible intro", botInfo.intro], ["Description", botInfo.description], ["Personality", botInfo.personality], ["Scenario", botInfo.scenario], ["Example dialogue", botInfo.examples], ["Lorebook", botInfo.lorebook], ["Definition", botInfo.definition]]) {
      if (value) lines.push(`\n${label}:\n${value}`);
    }
    return lines.join("\n").trim();
  }

  function plainRulebook(rulebook, opts = {}) {
    const lines = [rulebook.name ? `Name: ${rulebook.name}` : "Name: not exposed by visible HUD",
      ...(rulebook.id ? [`ID: ${rulebook.id}`] : []),
      ...(rulebook.status ? [`Status: ${rulebook.status}`] : []),
      `Captured: ${rulebook.capturedAt}`,
      ...rulebook.meters.map(m => `${m.label}: ${m.value ?? "unknown"}`)];
    if (!opts.includeRulebookState) {
      if (rulebook.storyClock) lines.push(`Native Story Clock (mounted): ${rulebook.storyClock.label}`);
      for (const journal of opts.censored ? [] : (rulebook.journals || [])) {
        lines.push(`Native journal (mounted only, not complete): ${journal.label || journal.meterId || 'unknown'}`);
        for (const entry of journal.entries || []) lines.push(`[${entry.when || 'time unknown'}] ${entry.label}`);
      }
    }
    return lines.join("\n");
  }

  function historyVerificationNote(status, fallbackCount=0) {
    if(status?.source!=='api')return '';
    const rows=status.rawUniqueCount??fallbackCount;
    const freshness=Number(status.currentSessionTimings?.cachedMessagesReused||0)>0||status.incrementalSnapshot||status.localGraphReview?' Earlier cached message bodies were not all revalidated; use Fresh API capture to check older edits.':'';
    if(!status.complete){
      const detail=graphCountNote(status);
      return `History completeness: unverified (${status.completeness||status.reason||'API capture'}; ${rows} unique API rows; ${status.expectedCount||'unknown'} reported).${detail?' '+detail+'. Raw history retained; do not assume every row belongs to a verified active chain.':''}${freshness}`;
    }
    const graph=graphCountNote(status);
    if(graph)return `${status.checkpoint?"Saved":"In-memory"} message graph verified: ${graph}. ${status.expectedCount||'unknown'} native reported (advisory). Export retains raw API order and off-branch replies.${status.savedGraphAudit?.endpointRootInferred?' The oldest root is supported by endpoint exhaustion, not an explicit predecessor field.':''}${freshness}`;
    if(status.rawCountDifference!==0)return `Active API chain verified: ${rows} unique rows; ${status.expectedCount||'unknown'} native reported (advisory counter, not active history length).${freshness}`;
    return freshness.trim();
  }

  function makePlainText(data, opts) {
    const parts = [`SpicyChat Export`, `Exported: ${new Date(data.exportedAt).toLocaleString()}`, `Chat: ${data.chatUrl}`,`Conversation type: ${data.conversationType||"unknown"}`];
    { const note=historyVerificationNote(data.captureStatus,data.messages.length); if(note)parts.push(note); }
    if (opts.includeBotInfo) parts.push(`BOT INFO\n${plainBotInfo(data.botInfo)}`);
    if (opts.includeRulebook && data.rulebook) parts.push(`RULEBOOK SNAPSHOT (at export, not message history)\n${plainRulebook(data.rulebook, opts)}`);
    if (opts.includeRulebookState && data.rulebookState) parts.push(`RULEBOOK STATE UPDATES (mounted messages only)\n${plainRulebookState(data.rulebookState, opts)}`);
    const messages = data.messages.map((message, index) => {
      const number = opts.numberMessages ? `${index + 1 + Number(opts.offset || 0)}. ` : "";
      const meta = opts.includeGenerationDetails ? metadataLines(message.metadata) : [];
      const urls = exportImageUrls(message, opts);
      const unavailable = unresolvedImageNote(message, opts);
      const images = (urls.length ? `\nImage links:\n${urls.map(url => `- ${url}`).join('\n')}` : '') + (unavailable ? `\n${unavailable}` : '');
      return `${number}${message.speaker}${exportMessageTypeLabel(message)}${message.branchMembership==='off-branch'?' [off-branch reply]':''}${meta.length ? ` [${meta.join(" · ")}]` : ""}\n${message.text}${images}`;
    });
    if (opts.bodyOnly) return messages.join("\n\n");
    if(opts.includeMemories)parts.push(`NATIVE MEMORIES (separate snapshot)\n${plainExportMemories(data,opts)}`);
    parts.push(`MESSAGES\n${messages.join("\n\n") || "No chat messages found."}`);
    return parts.join("\n\n---\n\n");
  }

  function escapeMd(value) {
    return String(value || "").replace(/\\/g, "\\\\").replace(/([`])/g, "\\$1");
  }

  function makeMarkdown(data, opts) {
    const parts = ["# SpicyChat Export", `- Exported: ${new Date(data.exportedAt).toLocaleString()}`, `- Chat: ${data.chatUrl}`,`- Conversation type: ${data.conversationType||"unknown"}`];
    { const note=historyVerificationNote(data.captureStatus,data.messages.length); if(note)parts.push(`- ${note}`); }
    if (opts.includeBotInfo) {
      parts.push("## Bot info");
      if (data.botInfo.name) parts.push(`**Name:** ${escapeMd(data.botInfo.name)}`);
      if (data.botInfo.type === "group") parts.push(`**Group members (visible):** ${escapeMd((data.botInfo.members || []).map(m=>m.name).join(", ") || "Not observed")}`);
      if (data.botInfo.creator) parts.push(`**Creator:** ${escapeMd(data.botInfo.creator)}`);
      if (data.botInfo.profileUrl) parts.push(`**Profile:** ${data.botInfo.profileUrl}`);
      if (data.botInfo.tags.length) parts.push(`**Tags:** ${data.botInfo.tags.map(escapeMd).join(", ")}`);
      if (data.botInfo.createdAt) parts.push(`**Created:** ${escapeMd(new Date(data.botInfo.createdAt).toLocaleString())}`);
      if (data.botInfo.visibility) parts.push(`**Visibility:** ${escapeMd(data.botInfo.visibility)}`);
      if (data.botInfo.source) parts.push(`**Bot info source:** ${escapeMd(data.botInfo.source)}`);
      for (const [label, value] of [["Greeting", data.botInfo.greeting], ["Alternate greetings", (data.botInfo.alternateGreetings || []).join("\n\n---\n\n")], ["Visible intro", data.botInfo.intro], ["Description", data.botInfo.description], ["Personality", data.botInfo.personality], ["Scenario", data.botInfo.scenario], ["Example dialogue", data.botInfo.examples], ["Lorebook", data.botInfo.lorebook], ["Definition", data.botInfo.definition]]) {
        if (value) parts.push(`### ${label}\n\n${value}`);
      }
    }
    if (opts.includeRulebook && data.rulebook) parts.push(`## Rulebook snapshot (at export)\n\n${escapeMd(plainRulebook(data.rulebook, opts))}`);
    if (opts.includeRulebookState && data.rulebookState) parts.push(`## Rulebook state updates (mounted messages only)\n\n${escapeMd(plainRulebookState(data.rulebookState, opts))}`);
    if(opts.includeMemories&&!opts.bodyOnly)parts.push(`## Native Memories (separate snapshot)\n\n${plainExportMemories(data,opts)}`);
    parts.push("## Messages");
    const messageStart = parts.length;
    data.messages.forEach((message, index) => {
      const prefix = opts.numberMessages ? `${index + 1 + Number(opts.offset || 0)}. ` : "";
      parts.push(`### ${prefix}${escapeMd(message.speaker)}${exportMessageTypeLabel(message)}${message.branchMembership==='off-branch'?' [off-branch reply]':''}`);
      const meta = opts.includeGenerationDetails ? metadataLines(message.metadata) : [];
      if (meta.length) parts.push(`*${meta.map(escapeMd).join(" · ")}*`);
      parts.push(message.text);
      const urls = exportImageUrls(message,opts);
      if (urls.length) parts.push(`Image links:\n${urls.map(url => `- ${escapeMd(url)}`).join('\n')}`);
      const unavailable = unresolvedImageNote(message,opts); if(unavailable) parts.push(unavailable);
    });
    if (!data.messages.length) parts.push("No chat messages found.");
    return (opts.bodyOnly ? parts.slice(messageStart) : parts).join("\n\n");
  }

  function exportMessageType(message){
    const role=String(message.role||'').toLowerCase();
    if(['user','human'].includes(role))return {messageType:'normal',messageTypeSource:'user-role'};
    if(['system','directive','ooc'].includes(role))return {messageType:role,messageTypeSource:'explicit-native-role'};
    if(!['bot','assistant','character','ai'].includes(role))return {messageType:'unknown',messageTypeSource:'unavailable'};
    if(message.previousId===null)return {messageType:'greeting',messageTypeSource:'native-root'};
    const kind=message.metadata?.generationKind;
    if(kind==='regeneration'||kind==='continuation'||kind==='normal')return {messageType:kind==='regeneration'?'regenerated':kind,messageTypeSource:'observed-native-generation'};
    if(message.metadata?.continued)return {messageType:'continuation',messageTypeSource:'observed-native-generation'};
    if(message.nativeAlternative===true||message.metadata?.isAlternative===true)return {messageType:'alternative',messageTypeSource:'native-alternative-flag'};
    if(message.nativeAlternative===false)return {messageType:'normal',messageTypeSource:'native-non-alternative-flag'};
    return {messageType:'unknown',messageTypeSource:'unavailable'};
  }
  function exportMessageTypeLabel(message){
    const type=exportMessageType(message).messageType;
    return type==='normal'?'': ' ['+({greeting:'Greeting',regenerated:'Regenerated',alternative:'Alternative reply',continuation:'Continued',system:'System',directive:'Directive',ooc:'OOC',unknown:'Type unknown'}[type])+']';
  }
  function verifiedExportPositions(data){
    const s=data.captureStatus;
    return s?.source==='api'&&s.complete===true&&!s.previousRecoveryBackup&&!s.incrementalSnapshot&&!s.headChanged&&!s.localGraphReview&&!s.savedGraphAudit?.offBranchCount&&!s.filteredCount&&Number.isSafeInteger(s.rawUniqueCount)&&s.rawUniqueCount>0&&s.rawUniqueCount===(s.diskOnly?s.messageCount:data.messages.length)&&data.includesOocDirectives===true;
  }
  function jsonMessageEntry(message, opts, index) {
    const urls = exportImageUrls(message,opts);
    return {
      number: opts.numberMessages ? index + 1 : undefined,
      activeChainPosition: opts.verifiedPositions ? index+1 : undefined,
      id: message.id || undefined,
      // Raw predecessor, not inferred from adjacent exported messages or generation metadata.
      previousId: message.previousId===null||typeof message.previousId==='string'&&message.previousId?message.previousId:undefined,
      branchMembership: message.branchMembership || undefined,
      createdAt: message.createdAt || message.metadata?.createdAt || undefined,
      speaker: message.speaker, role: message.role || undefined, text: message.text,
      contentAvailability: message.contentAvailability,
      ...exportMessageType(message),
      authorId: message.authorId || undefined, speakerSource: message.speakerSource || undefined,
      avatar: opts.includeAvatars ? message.avatar || undefined : undefined,
      images: urls.length ? urls : undefined,
      imageMetadata: exportImageMetadata(message,opts),
      generation: opts.includeGenerationDetails ? message.metadata || undefined : undefined
    };
  }

  function jsonData(data, opts) {
    const messageOpts={...opts,verifiedPositions:verifiedExportPositions(data)};
    const snapshot = data.rulebook ? {...data.rulebook} : undefined;
    const state = data.rulebookState ? {...data.rulebookState} : undefined;
    if (snapshot && opts.includeRulebookState && state) { delete snapshot.journals; delete snapshot.storyClock; }
    if (opts.censored) { if (snapshot) delete snapshot.journals; if (state) delete state.nativeJournals; }
    return JSON.stringify({
      format: "SpicyChat QoL chat export",
      version: 2,
      censored: opts.censored === true ? true : undefined,
      exportedAt: data.exportedAt,
      chatUrl: data.chatUrl,
      bot: opts.includeBotInfo ? data.botInfo : undefined,
      conversationType: data.conversationType || (data.cloneAncestry?"cloned":"unknown"),
      cloneAncestry: !opts.censored ? data.cloneAncestry || undefined : undefined,
      activePersonaAtExport: opts.includeBotInfo && !opts.censored && data.activePersonaAtExport ? { name: data.activePersonaAtExport.name, source: data.activePersonaAtExport.source, avatar: opts.includeAvatars ? data.activePersonaAtExport.avatar || undefined : undefined } : undefined,
      rulebookSnapshot: opts.includeRulebook ? snapshot : undefined,
      rulebookState: opts.includeRulebookState ? state : undefined,
      nativeMemories: memoryExportValue(data,opts),
      history: data.captureStatus ? {
        source: data.captureStatus.source || undefined,
        requestedSource: data.captureStatus.requestedSource || undefined,
        complete: data.captureStatus.complete === true,
        includesOocDirectives: data.includesOocDirectives === true,
        nativeDirectiveCoverage: data.includesOocDirectives!==true?'excluded-by-setting':data.messages.some(m=>['system','directive','ooc'].includes(m.role))?'explicit-special-rows-observed-full-availability-unknown':'requested-availability-unknown',
        numbering: verifiedExportPositions(data)?'verified-active-chain':'export-relative-not-verified-active-position',
        expectedCount: data.captureStatus.expectedCount || undefined,
        completeness: data.captureStatus.completeness,
        rawUniqueCount: data.captureStatus.rawUniqueCount,
        rawRowsSeen: data.captureStatus.rawRowsSeen,
        rawCountDifference: data.captureStatus.rawCountDifference,
        duplicateRawRows: data.captureStatus.duplicateRawRows,
        missingRawIds: data.captureStatus.missingRawIds,
        filteredCount: data.captureStatus.filteredCount,
        countChanged: data.captureStatus.countChanged,
        messageCount: data.messages.length,
        pages: data.captureStatus.pages || undefined,
        pageLimit: data.captureStatus.limit || undefined,
        elapsedMs: data.captureStatus.elapsedMs || undefined,
        elapsedTimingKind: data.captureStatus.checkpoint ? 'legacy-cumulative-session-wall' : undefined,
        originalRetrievalMs: data.captureStatus.originalRetrievalMs ?? undefined,
        retrievalElapsedMs: data.captureStatus.retrievalElapsedMs ?? undefined,
        currentSessionTimings: data.captureStatus.currentSessionTimings,
        cachedContentFreshness: Number(data.captureStatus.currentSessionTimings?.cachedMessagesReused||0)>0||data.captureStatus.incrementalSnapshot||data.captureStatus.localGraphReview ? "older-cached-bodies-not-fully-revalidated" : undefined,
        reason: data.captureStatus.reason || undefined,
        nativeClicks: data.captureStatus.clicked || undefined,
        nativeRequests: data.captureStatus.nativeRequests || undefined,
        nativeSuccesses: data.captureStatus.nativeSuccesses || undefined,
        nativeAuthRaces: data.captureStatus.authRaces || undefined,
        nativeAuthRefreshes: data.captureStatus.authRefreshes || undefined,
        nativeResumes: data.captureStatus.resumes || undefined,
        jobId: data.captureStatus.jobId || undefined,
        checkpointAt: data.captureStatus.checkpointAt || undefined,
        lastReportedCount: data.captureStatus.lastReportedCount || undefined,
        headChanged: data.captureStatus.headChanged,
        automaticRefresh: data.captureStatus.automaticRefresh || undefined,
        branchRecovered: data.captureStatus.branchRecovered || undefined,
        error: data.captureStatus.error || undefined,
        parentLinkEvidence: {field:'messages[].previousId',source:'explicit-history-api-predecessor-or-saved-link-evidence',root:null,missing:'not observed or conflicting',scope:'raw saved history, including off-branch replies when present; filtered messages may be absent',notInferredFromOrder:true},
        chainLinksChecked: data.captureStatus.linksChecked,
        chainLinkContradictions: data.captureStatus.chainBreaks,
        verificationEvidence: data.captureStatus.verificationEvidence,
        savedChainAudit: data.captureStatus.savedChainAudit,
        localGraphReview: data.captureStatus.localGraphReview || undefined,
        rawGraph: data.captureStatus.savedGraphAudit ? {
          rawMessageCount:data.captureStatus.savedGraphAudit.distinctSavedIds,
          verifiedActiveChainCount:data.captureStatus.savedGraphAudit.graphVerified?data.captureStatus.savedGraphAudit.verifiedActiveChainLength:null,
          headReachableCount:data.captureStatus.savedGraphAudit.headReachableCount??data.captureStatus.savedGraphAudit.verifiedActiveChainLength,
          offBranchCount:data.captureStatus.savedGraphAudit.graphVerified?data.captureStatus.savedGraphAudit.offBranchCount:null,
          unclassifiedCount:data.captureStatus.savedGraphAudit.graphVerified?0:data.captureStatus.savedGraphAudit.offBranchCount,
          headChainBoundary:data.captureStatus.savedGraphAudit.headChainBoundary,
          inheritedPrefixCandidate:data.captureStatus.savedGraphAudit.inheritedPrefixCandidate===true,
          rawMounted:data.captureStatus.savedGraphAudit.rawMounted,
          structurallyVerified:data.captureStatus.savedGraphAudit.graphVerified,
          rawOrder:true, activeChainOrderMatches:data.captureStatus.savedGraphAudit.activeChainOrderMatches,
          membershipLabelsAvailable:Array.isArray(data.captureStatus.branchOffIds),
          endpointRootInferred:data.captureStatus.savedGraphAudit.endpointRootInferred
        } : undefined,
        incrementalSnapshot: data.captureStatus.incrementalSnapshot,
        incrementalRuns: data.captureStatus.incrementalRuns,
        initialExpectedCount: data.captureStatus.initialExpectedCount,
        initialRawUniqueCount: data.captureStatus.initialRawUniqueCount,
        requestMs: data.captureStatus.requestMs,
        checkpointMs: data.captureStatus.checkpointMs,
        chainVerificationCpuMs: data.captureStatus.chainVerificationCpuMs,
        checkpointWriteUnconfirmed: data.captureStatus.checkpointWriteUnconfirmed,
        retries: data.captureStatus.retries,
        authRefreshes: data.captureStatus.authRefreshes
      } : undefined,
      messages: data.messages.map((message, index) => jsonMessageEntry(message, messageOpts, index))
    }, null, 2);
  }

  function escapeHtmlText(value) {
    return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function richTextHtml(value) {
    let html = escapeHtmlText(value);

    // The exported message text keeps the same lightweight Markdown markers
    // SpicyChat uses for bold, italics, strike-through and code.
    const fenced = [];
    html = html.replace(/```([\s\S]*?)```/g, (_, code) => {
      const index = fenced.push(`<pre><code>${code.replace(/^\n|\n$/g, "")}</code></pre>`) - 1;
      return `@@DS_CODE_${index}@@`;
    });
    html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    html = html.replace(/\n/g, "<br>");
    html = html.replace(/@@DS_CODE_(\d+)@@/g, (_, index) => fenced[Number(index)] || "");
    return html;
  }

  function cssExportValue(value, fallback) {
    const text = String(value || "").replace(/[{}<>]/g, "").replace(/;+/g, " ").trim();
    return text || fallback;
  }

  function makeHtml(data, opts) {
    const bot = data.botInfo || {};
    const appearance = data.appearanceTemplate || {};
    const bodyStyle = appearance.body || {};
    const botStyle = appearance.bot || {};
    const userStyle = appearance.user || {};
    const codeStyle = appearance.code || {};
    const matched = opts.layout !== "transcript";
    const vars = matched ? `
      --ds-export-page-bg:${cssExportValue(bodyStyle.background, "#0b0b0d")};
      --ds-export-page-text:${cssExportValue(bodyStyle.color, "#eee")};
      --ds-export-font:${cssExportValue(bodyStyle.fontFamily, "system-ui,-apple-system,Segoe UI,sans-serif")};
      --ds-export-font-size:${cssExportValue(bodyStyle.fontSize, "15px")};
      --ds-export-line-height:${cssExportValue(bodyStyle.lineHeight, "1.5")};
      --ds-export-bot-bg:${cssExportValue(botStyle.background, "#17171b")};
      --ds-export-bot-text:${cssExportValue(botStyle.color, bodyStyle.color || "#eee")};
      --ds-export-bot-border:${cssExportValue(botStyle.borderColor, "#292930")};
      --ds-export-bot-border-width:${cssExportValue(botStyle.borderWidth, "1px")};
      --ds-export-bot-border-style:${cssExportValue(botStyle.borderStyle, "solid")};
      --ds-export-bot-radius:${cssExportValue(botStyle.borderRadius, "16px")};
      --ds-export-user-bg:${cssExportValue(userStyle.background, "#163241")};
      --ds-export-user-text:${cssExportValue(userStyle.color, bodyStyle.color || "#fff")};
      --ds-export-user-border:${cssExportValue(userStyle.borderColor, "transparent")};
      --ds-export-user-border-width:${cssExportValue(userStyle.borderWidth, "1px")};
      --ds-export-user-border-style:${cssExportValue(userStyle.borderStyle, "solid")};
      --ds-export-user-radius:${cssExportValue(userStyle.borderRadius, "16px")};
      --ds-export-code-bg:${cssExportValue(codeStyle.background, "#24242b")};
      --ds-export-code-text:${cssExportValue(codeStyle.color, bodyStyle.color || "#eee")};
      --ds-export-code-border:${cssExportValue(codeStyle.borderColor, "transparent")};
      --ds-export-code-radius:${cssExportValue(codeStyle.borderRadius, "5px")};` : "";
    const avatarIndex = new Map();
    const avatarUrls = [];
    if (opts.includeAvatars) {
      for (const message of data.messages) {
        const url = String(message.avatar || "").trim();
        if (!url || avatarIndex.has(url)) continue;
        avatarIndex.set(url, avatarUrls.length);
        avatarUrls.push(url);
      }
    }
    const cssUrl = value => String(value || "").replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/[\r\n]/g, "").replace(/</g, "%3C").replace(/>/g, "%3E");
    const avatarCss = avatarUrls.map((url, index) => `.avatar-${index}{background-image:url("${cssUrl(url)}")}`).join("");
    const infoBlocks = opts.includeBotInfo ? `
      <section class="bot-info">
        <h2>${escapeHtmlText(bot.name || "Bot")}</h2>
        ${bot.creator ? `<p class="muted">${escapeHtmlText(bot.creator)}</p>` : ""}
        ${bot.type === "group" ? `<p>Group members (visible): ${escapeHtmlText((bot.members || []).map(m=>m.name).join(", ") || "Not observed")}</p>` : ""}
        ${bot.tags?.length ? `<div class="tags">${bot.tags.map(tag => `<span>${escapeHtmlText(tag)}</span>`).join("")}</div>` : ""}
        ${[["Description", bot.description], ["Personality", bot.personality], ["Scenario", bot.scenario], ["Lorebook", bot.lorebook], ["Definition", bot.definition]].filter(([,v]) => v).map(([label,v]) => `<details><summary>${label}</summary><div>${richTextHtml(v)}</div></details>`).join("")}
      </section>` : "";
    const rulebookBlock = opts.includeRulebook && data.rulebook ? `<section class="bot-info"><h2>Rulebook snapshot (at export)</h2><pre>${escapeHtmlText(plainRulebook(data.rulebook, opts))}</pre></section>` : "";
    const rulebookStateBlock = opts.includeRulebookState && data.rulebookState ? `<section class="bot-info"><h2>Rulebook state updates (mounted messages only)</h2><pre>${escapeHtmlText(plainRulebookState(data.rulebookState, opts))}</pre></section>` : "";
    const messages = data.messages.map((message, index) => {
      const meta = opts.includeGenerationDetails ? metadataLines(message.metadata) : [];
      const role = ["user", "human"].includes(String(message.role || "").toLowerCase()) ? "user" : "bot";
      const avatarId = opts.includeAvatars ? avatarIndex.get(String(message.avatar || "").trim()) : undefined;
      const avatar = Number.isInteger(avatarId) ? (opts.streamAvatars
        ? `<span class="avatar" style="${escapeHtmlText(`background-image:url("${cssUrl(message.avatar)}")`)}" aria-hidden="true"></span>`
        : `<span class="avatar avatar-${avatarId}" aria-hidden="true"></span>`) : "";
      const urls = exportImageUrls(message,opts);
      const unavailable = unresolvedImageNote(message,opts);
      const linkedImages = (urls.length ? `<div class="message-images">Image links: ${urls.map((url, i) => `<a href="${escapeHtmlText(url)}" target="_blank" rel="noopener noreferrer">Image ${i + 1}</a>`).join(' · ')}</div>` : '') + (unavailable ? `<div class="message-images">${escapeHtmlText(unavailable)}</div>` : '');
      const messageId = escapeHtmlText(message.id || "");
      const createdAt = Number(message.createdAt || message.metadata?.createdAt || 0) || 0;
      return `<article class="message ${matched ? "match" : "transcript"} role-${role}"${messageId ? ` data-message-id="${messageId}"` : ""}${createdAt ? ` data-created-at="${createdAt}"` : ""}>
        <header>${avatar}<div><strong>${opts.numberMessages ? `${index + 1 + Number(opts.offset || 0)}. ` : ""}${escapeHtmlText(message.speaker)}${exportMessageTypeLabel(message)}${message.branchMembership==='off-branch'?' [off-branch reply]':''}</strong>${meta.length ? `<small>${escapeHtmlText(meta.join(" · "))}</small>` : ""}</div></header>
        <div class="body">${richTextHtml(message.text)}${linkedImages}</div>
      </article>`;
    }).join("\n");
    if (opts.bodyOnly) return messages;
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlText(bot.name || "SpicyChat")} chat export</title><style>
      :root{color-scheme:dark;${vars}}*{box-sizing:border-box}body{margin:0;background:${matched ? "var(--ds-export-page-bg)" : "#0b0b0d"};color:${matched ? "var(--ds-export-page-text)" : "#eee"};font:${matched ? "var(--ds-export-font-size)/var(--ds-export-line-height) var(--ds-export-font)" : "15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif"}}main{max-width:900px;margin:auto;padding:28px 18px 60px}h1,h2{margin:.2em 0}.muted,small{color:#aaa}.export-meta{margin-bottom:18px;color:#999}.bot-info{padding:16px;border:1px solid #2b2b31;border-radius:14px;background:#141417;margin-bottom:22px}.tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.tags span{background:#24242b;padding:3px 8px;border-radius:999px;font-size:12px}details{margin-top:8px;border-top:1px solid #2b2b31;padding-top:8px}summary{cursor:pointer}.messages{display:flex;flex-direction:column;gap:14px}.message{break-inside:avoid}.message header{display:flex;gap:10px;align-items:center;margin-bottom:7px}.message header .avatar{width:38px;height:38px;flex:0 0 38px;background-size:cover;background-position:center;border-radius:9px}${avatarCss}.message header div{display:flex;flex-direction:column}.message.match{padding:14px 16px;max-width:min(100%,650px)}.message.match.role-bot{align-self:flex-start;background:var(--ds-export-bot-bg);color:var(--ds-export-bot-text);border:var(--ds-export-bot-border-width) var(--ds-export-bot-border-style) var(--ds-export-bot-border);border-radius:var(--ds-export-bot-radius)}.message.match.role-user{align-self:flex-end;background:var(--ds-export-user-bg);color:var(--ds-export-user-text);border:var(--ds-export-user-border-width) var(--ds-export-user-border-style) var(--ds-export-user-border);border-radius:var(--ds-export-user-radius)}.message.transcript{padding:10px 0;border-bottom:1px solid #24242a;border-radius:0;background:none}.message-images{font-size:.85em;margin-top:8px;overflow-wrap:anywhere}.message-images a{color:#85bdff;text-decoration:underline}.body{white-space:normal;overflow-wrap:anywhere}.body code{padding:.08em .34em;background:var(--ds-export-code-bg,#24242b);color:var(--ds-export-code-text,inherit);border:1px solid var(--ds-export-code-border,transparent);border-radius:var(--ds-export-code-radius,5px);font:inherit;box-decoration-break:clone;-webkit-box-decoration-break:clone}.body pre code{display:block;padding:10px;white-space:pre-wrap}@media print{:root{color-scheme:light}body{background:#fff;color:#111}.bot-info,.message.match{background:#fff!important;color:#111!important;border-color:#ccc!important}.muted,small,.export-meta{color:#555}.tags span{background:#eee}.message.transcript{border-color:#ddd}main{max-width:none;padding:0}}
    </style></head><body><main><h1>SpicyChat Export</h1><div class="export-meta">Exported ${escapeHtmlText(new Date(data.exportedAt).toLocaleString())} · ${escapeHtmlText(data.chatUrl)} · Conversation: ${escapeHtmlText(data.conversationType||"unknown")}</div>${historyVerificationNote(data.captureStatus,data.messages.length) ? `<p class="export-meta">${escapeHtmlText(historyVerificationNote(data.captureStatus,data.messages.length))}</p>` : ""}${infoBlocks}${rulebookBlock}${rulebookStateBlock}${opts.includeMemories?`<section class="bot-info"><h2>Native Memories (separate snapshot)</h2><pre>${escapeHtmlText(plainExportMemories(data,opts))}</pre></section>`:""}<section class="messages">${messages || "<p>No chat messages found.</p>"}</section></main></body></html>`;
  }

  function safeBaseName(value) {
    return cleanText(value).replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "spicychat";
  }

  function renderFormat(data, opts) {
    // Only transform an in-memory export copy. Never touch API history or native messages.
    if (opts.censored && typeof DS.censorChatExportText === "function") {
      data = { ...data, messages: (data.messages || []).map(message => ({ ...message,
        text: DS.censorChatExportText(message.text, message.role || message.speaker) })) };
    }
    if (opts.format === "markdown") return { text: makeMarkdown(data, opts), mime: "text/markdown;charset=utf-8", ext: "md" };
    if (opts.format === "json" || opts.format === "json.gz") return { text: jsonData(data, opts), mime: "application/json;charset=utf-8", ext: "json" };
    if (opts.format === "html") return { text: makeHtml(data, opts), mime: "text/html;charset=utf-8", ext: "html" };
    return { text: makePlainText(data, opts), mime: "text/plain;charset=utf-8", ext: "txt" };
  }

  function createCaptureSession(settings, initialMessages = []) {
    const session = {
      settings, byId: new Map(), order: [], orderSet: new Set(), cancelled: false, clicked: 0, stalled: 0,
      nativeStats: { runs: 0, requests: 0, successes: 0, retries: 0, authRaces: 0, authRefreshes: 0, authRefreshTimeouts: 0 }
    };
    for (const message of initialMessages) {
      const id = message.id || `fallback:${message.speaker}:${message.text}`;
      if (!session.byId.has(id)) {
        session.byId.set(id, { ...message, id: message.id || "" });
        session.order.push(id);
        session.orderSet.add(id);
      }
    }
    return session;
  }

  function mergeCapturedMessages(session, rootsOverride = null) {
    const allRoots = getMessageRoots();
    const parseRoots = Array.isArray(rootsOverride) ? rootsOverride : allRoots;
    const current = collectMessages(session.settings, parseRoots);
    const orderSet = session.orderSet instanceof Set ? session.orderSet : (session.orderSet = new Set(session.order));

    for (const message of current) {
      const id = message.id || `fallback:${message.speaker}:${message.text}`;
      session.byId.set(id, { ...message, id: message.id || "" });
    }

    const currentIds = allRoots
      .map(root => String(root?.id || "").replace(/^message-/, ""))
      .filter(id => id && session.byId.has(id));

    for (let i = 0; i < currentIds.length; i++) {
      const id = currentIds[i];
      if (orderSet.has(id)) continue;

      let nextKnown = null;
      for (let j = i + 1; j < currentIds.length; j++) {
        if (orderSet.has(currentIds[j])) {
          nextKnown = currentIds[j];
          break;
        }
      }
      if (nextKnown) {
        session.order.splice(session.order.indexOf(nextKnown), 0, id);
        orderSet.add(id);
        continue;
      }

      let prevKnown = null;
      for (let j = i - 1; j >= 0; j--) {
        if (orderSet.has(currentIds[j])) {
          prevKnown = currentIds[j];
          break;
        }
      }
      if (prevKnown) session.order.splice(session.order.indexOf(prevKnown) + 1, 0, id);
      else session.order.push(id);
      orderSet.add(id);
    }

    for (const message of current) {
      if (message.id) continue;
      const id = `fallback:${message.speaker}:${message.text}`;
      if (orderSet.has(id)) continue;
      session.order.push(id);
      orderSet.add(id);
    }

    return session.order.map(id => session.byId.get(id)).filter(Boolean);
  }

  function capturedMessagesFromSession(session) {
    return session.order.map(id => session.byId.get(id)).filter(Boolean);
  }

  function mergeCapturedNativeBatch(session, roots) {
    const parsed = collectMessagesFast(session.settings, roots);
    const orderSet = session.orderSet instanceof Set ? session.orderSet : (session.orderSet = new Set(session.order));
    const newIds = [];

    for (const message of parsed) {
      const id = message.id || `fallback:${message.speaker}:${message.text}`;
      session.byId.set(id, { ...message, id: message.id || "" });
      if (!orderSet.has(id)) {
        newIds.push(id);
        orderSet.add(id);
      }
    }

    if (newIds.length) {session.order.unshift(...newIds);touchExportActivity(DS.state.chatExportLock);}
    return capturedMessagesFromSession(session);
  }

  function beginExportLock() {
    DS.handleChatExportRouteChange?.();
    if (!DS.canStartForegroundWork() || DS.state.chatExportLock?.active) return null;
    const lock = { active: true, cancelled: false, url: exportRouteKey(), routeEpoch:exportRouteEpoch(), activityId: globalThis.crypto?.randomUUID?.() || String(Date.now()) };
    DS.androidLifecycle?.activity("chat-export",lock.activityId,"start");
    DS.state.chatExportLock = lock;
    document.documentElement.dataset.dsChatExporting = "1";
    return lock;
  }

  function exportLockRouteCurrent(lock) {
    return !!lock && !lock.routeInvalidated && DS.state.chatExportLock === lock && lock.active && exportRouteKey() === lock.url && exportRouteEpoch()===lock.routeEpoch;
  }

  function touchExportActivity(lock,force=false) {
    if(!lock?.activityId||!exportLockRouteCurrent(lock)||!DS.androidLifecycle?.managed)return;
    const at=Date.now();if(!force&&at-(lock.lastActivityAt||0)<2000)return;
    lock.lastActivityAt=at;DS.androidLifecycle.activity("chat-export",lock.activityId,"touch");
  }
  function endExportLock(lock) {
    if (!lock) return;
    if (lock.activityId && !lock.activityEnded) {
      lock.activityEnded = true;
      DS.androidLifecycle?.activity("chat-export",lock.activityId,"end");
    }
    lock.active = false;
    if (DS.state.chatExportLock === lock) {
      DS.state.chatExportLock = null;
      document.documentElement.removeAttribute("data-ds-chat-exporting");
    }
  }

  function bindExportModalRoute(modal) {
    modal._dsExportRoute = exportRouteKey();
  }

  DS.handleChatExportRouteChange = function handleChatExportRouteChange() {
    exportRouteEpoch();
    const lock = DS.state.chatExportLock;
    if (lock?.active && lock.url !== exportRouteKey()) {
      lock.routeInvalidated = true;
      lock.cancelled = true;
      lock.stopReason = "route-changed";
      endExportLock(lock);
      document.getElementById("ds-chat-export-progress")?.remove();
    }
    const modal = document.getElementById("ds-chat-export-modal");
    if (modal?._dsExportRoute && modal._dsExportRoute !== exportRouteKey()) modal.remove();
  };

  function findLoadPreviousMessagesButton({ readyOnly = false } = {}) {
    // Prefer SpicyChat's translation marker so long native exports do not scan
    // every message action button on every readiness check.
    const keyed = document.querySelector('[data-testid="ChatMessageList-LoadPreviousButton"]') || document.querySelector("[data-translate-key='chat:page.action.loadPreviousMessages']")?.closest?.("button") || null;
    if (keyed?.isConnected) {
      if (!readyOnly || (!keyed.disabled && keyed.getAttribute("aria-disabled") !== "true")) return keyed;
      return null;
    }

    // Text fallback for markup/localization changes. This is intentionally only
    // used when the stable translation marker is absent.
    return qsa("button").find(button => {
      const text = norm(button.textContent);
      if (!text.includes("load previous messages")) return false;
      if (!readyOnly) return true;
      return !button.disabled && button.getAttribute("aria-disabled") !== "true";
    }) || null;
  }

  function messageRootsFromMutationNode(node) {
    if (!(node instanceof Element)) return [];
    const roots = [];
    if (node.matches?.("div[id^='message-']")) roots.push(node);
    node.querySelectorAll?.("div[id^='message-']").forEach(root => roots.push(root));
    return roots.filter(root => !root.parentElement?.closest?.("div[id^='message-']"));
  }

  function sortMessageRootsInDomOrder(roots) {
    return [...new Set((roots || []).filter(root => root?.isConnected))].sort((a, b) => {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
  }

  function getUncapturedNativeRoots(knownIds) {
    const root = getRoot();
    const out = [];
    root?.querySelectorAll?.("div[id^='message-']").forEach(message => {
      if (message.parentElement?.closest?.("div[id^='message-']")) return;
      const id = String(message.id || "").replace(/^message-/, "");
      if (!id || knownIds.has(id)) return;
      out.push(message);
    });
    return sortMessageRootsInDomOrder(out);
  }

  function nativeHistoryAttr(name) {
    return Math.max(0, Number(document.documentElement?.getAttribute(name) || 0) || 0);
  }

  function nativeHistoryTelemetry() {
    return {
      requestSeq: nativeHistoryAttr("data-ds-chat-history-main-seq"),
      requestAt: nativeHistoryAttr("data-ds-chat-history-main-at"),
      responseSeq: nativeHistoryAttr("data-ds-chat-history-main-response-seq"),
      responseRequestSeq: nativeHistoryAttr("data-ds-chat-history-main-response-request-seq"),
      responseStatus: nativeHistoryAttr("data-ds-chat-history-main-response-status"),
      responseAt: nativeHistoryAttr("data-ds-chat-history-main-response-at"),
      responseMs: nativeHistoryAttr("data-ds-chat-history-main-response-ms"),
      successes: nativeHistoryAttr("data-ds-chat-history-main-successes"),
      auth401s: nativeHistoryAttr("data-ds-chat-history-main-auth-401s"),
      authAt: nativeHistoryAttr("data-ds-card-token-main-auth-at"),
      hasAuth: document.documentElement?.getAttribute("data-ds-card-token-main-auth") === "1"
    };
  }

  function nativeHistoryRequestSeq() {
    return nativeHistoryTelemetry().requestSeq;
  }

  function nativeHistoryTiming({ attempt = 0, mountedMessages = 0, recentRequestMs = 0 } = {}) {
    const mounted = Math.max(0, Number(mountedMessages || 0));
    const recent = Math.max(0, Number(recentRequestMs || 0));
    const pressureMs = Math.min(18000, Math.floor(mounted / 500) * 2200);
    const networkBase = Math.max(9000, Math.min(22000, recent > 0 ? recent * 4 + 3500 : 9000));
    const retryExtra = Math.min(12000, Math.max(0, Number(attempt || 0)) * 3000);
    return {
      responseTimeoutMs: Math.min(60000, networkBase + pressureMs + retryExtra),
      renderQuietMs: Math.min(2600, 900 + Math.floor(mounted / 500) * 180),
      buttonGoneMs: Math.min(5000, 1800 + Math.floor(mounted / 500) * 250),
      buttonReturnMs: Math.min(10000, 2200 + Math.floor(mounted / 500) * 650),
      readyButtonMs: Math.min(30000, 8000 + pressureMs + retryExtra),
      authRefreshMs: Math.min(30000, 10000 + Math.floor(mounted / 500) * 1200 + retryExtra)
    };
  }

  async function waitForNativeAuthRefresh(afterTs, timeoutMs) {
    const refreshed = await waitFor(() => {
      const state = nativeHistoryTelemetry();
      return state.hasAuth && state.authAt > Number(afterTs || 0) ? state : null;
    }, timeoutMs, 180);
    return refreshed || null;
  }

  function clickAndWaitForNativeBatch(button, knownIds, { synthetic = false, attempt = 0 } = {}) {
    return new Promise(resolve => {
      let finished = false;
      let clicked = false;
      let sawBusyState = false;
      let sawButtonReplacement = false;
      let buttonGoneAt = 0;
      let lastAddedAt = 0;
      let observedRequestSeq = 0;
      let observedResponse = null;
      const before = nativeHistoryTelemetry();
      const added = new Map();
      const mountedMessages = document.querySelectorAll("div[id^='message-']").length;
      const timing = nativeHistoryTiming({ attempt, mountedMessages, recentRequestMs: before.responseMs });

      // Re-query immediately before the click. React replaces this button after
      // each history page, and Native resume/retry must always target the live
      // control rather than a detached element from the previous page.
      let activeButton = findLoadPreviousMessagesButton({ readyOnly: true });
      if (!activeButton && button?.isConnected && !button.disabled && button.getAttribute("aria-disabled") !== "true") activeButton = button;

      const cleanup = () => {
        if (finished) return;
        finished = true;
        clearInterval(pollTimer);
        clearTimeout(timeoutTimer);
        try { observer.disconnect(); } catch {}
      };
      const finish = (progressed, extra = {}) => {
        if (finished) return;
        const current = findLoadPreviousMessagesButton();
        const after = nativeHistoryTelemetry();
        cleanup();
        resolve({
          progressed,
          clicked,
          requestObserved: after.requestSeq > before.requestSeq,
          responseObserved: after.responseSeq > before.responseSeq,
          nativeRequestDelta: Math.max(0, after.requestSeq - before.requestSeq),
          nativeSuccessDelta: Math.max(0, after.successes - before.successes),
          nativeAuth401Delta: Math.max(0, after.auth401s - before.auth401s),
          requestSeq: observedRequestSeq || (after.requestSeq > before.requestSeq ? after.requestSeq : 0),
          httpStatus: Number(observedResponse?.responseStatus || 0) || 0,
          responseAt: Number(observedResponse?.responseAt || 0) || 0,
          responseMs: Number(observedResponse?.responseMs || 0) || 0,
          authRace: Number(observedResponse?.responseStatus || 0) === 401,
          sawBusyState,
          sawButtonReplacement,
          buttonGone: !current,
          buttonReady: !!current && !current.disabled && current.getAttribute("aria-disabled") !== "true",
          addedRoots: sortMessageRootsInDomOrder([...added.values()]),
          timing,
          ...extra
        });
      };
      const inspectAdded = node => {
        for (const root of messageRootsFromMutationNode(node)) {
          const id = String(root?.id || "").replace(/^message-/, "");
          if (!id || knownIds.has(id) || added.has(id)) continue;
          added.set(id, root);
          lastAddedAt = Date.now();
        }
      };
      const check = () => {
        if (finished) return;
        const current = findLoadPreviousMessagesButton();
        const telemetry = nativeHistoryTelemetry();
        if (telemetry.requestSeq > before.requestSeq && !observedRequestSeq) observedRequestSeq = telemetry.requestSeq;

        if (observedRequestSeq && telemetry.responseSeq > before.responseSeq && telemetry.responseRequestSeq === observedRequestSeq) {
          observedResponse = telemetry;
          if (telemetry.responseStatus === 401) return finish(false, { authRace: true });
          if (telemetry.responseStatus >= 400 || telemetry.responseStatus === 0) {
            return finish(false, { httpError: telemetry.responseStatus || 0 });
          }
        }

        if (!current) {
          if (!buttonGoneAt) buttonGoneAt = Date.now();
        } else {
          buttonGoneAt = 0;
          if (current !== activeButton) sawButtonReplacement = true;
          if (current.disabled || current.getAttribute("aria-disabled") === "true") sawBusyState = true;
        }

        const now = Date.now();
        const quietFor = lastAddedAt ? now - lastAddedAt : 0;
        const currentReady = !!current && !current.disabled && current.getAttribute("aria-disabled") !== "true";
        const requestObserved = !!observedRequestSeq;
        const responseSucceeded = !!observedResponse && observedResponse.responseStatus >= 200 && observedResponse.responseStatus < 400;

        // New IDs are authoritative progress. On huge DOMs React can take much
        // longer to settle, so the quiet window grows with mounted-message load.
        if (added.size && quietFor >= timing.renderQuietMs && (currentReady || (buttonGoneAt && now - buttonGoneAt >= timing.buttonGoneMs))) {
          return finish(true);
        }

        // A disappearing button is only accepted as the end of active history
        // after a real successful SpicyChat history response, never after a 401.
        if (!added.size && requestObserved && responseSucceeded && buttonGoneAt && now - buttonGoneAt >= timing.buttonGoneMs) {
          return finish(true);
        }
      };

      const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
          if (mutation.type === "childList") {
            for (const node of mutation.addedNodes || []) inspectAdded(node);
          }
          if (mutation.type === "attributes") check();
        }
        check();
      });
      observer.observe(getRoot() || document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["disabled", "aria-disabled"]
      });

      const pollTimer = setInterval(check, 250);
      const timeoutTimer = setTimeout(() => finish(added.size > 0, { timedOut: true }), timing.responseTimeoutMs);

      clicked = clickPreviousMessagesButton(activeButton, { synthetic });
      if (!clicked) finish(false, { clickFailed: true });
    });
  }


  function clickPreviousMessagesButton(button, { synthetic = false } = {}) {
    if (!button || !button.isConnected) return false;

    try {
      if (synthetic && typeof DS.realClick === "function") {
        DS.realClick(button, { scroll: false });
      } else {
        // Native .click() is the least invasive path for SpicyChat's React
        // handler and does not move the user's scroll position.
        button.click();
      }
      return true;
    } catch {
      return false;
    }
  }


  // Match exactly the native saved conversation route (including localized URLs).
  // A bot-only route is never resolved through the bot's implicit latest chat.
  function exportRouteIds(raw=location.href) {
    try{
      const url=new URL(raw,location.href),parts=url.pathname.split('/').filter(Boolean);
      if(!['https://spicychat.ai','https://www.spicychat.ai'].includes(url.origin))return {characterId:"",conversationId:""};
      if(/^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0]||''))parts.shift();
      if(parts[0]!=='chat'||!EXPORT_UUID.test(parts[1]||'')||parts.length!==2&&parts.length!==3||parts.length===3&&!EXPORT_UUID.test(parts[2]))return {characterId:"",conversationId:""};
      return {characterId:parts[1].toLowerCase(),conversationId:(parts[2]||'').toLowerCase()};
    }catch{return {characterId:"",conversationId:""};}
  }
  function chatRouteIds(){return exportRouteIds();}
  function exportRouteKey(raw=location.href){
    const ids=exportRouteIds(raw);
    return ids.characterId?new URL(raw,location.href).origin+'/chat/'+ids.characterId+(ids.conversationId?'/'+ids.conversationId:''):String(raw);
  }
  function exportDataCurrent(data){return exportRouteKey(data?.chatUrl)===exportRouteKey();}

  function normalizeApiAvatar(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith("/")) return `${location.origin}${raw}`;
    return `${location.origin}/${raw.replace(/^\/+/, "")}`;
  }

  function explicitApiParent(row) {
    if(!row || typeof row!=='object')return undefined;
    const snake=Object.hasOwn(row,'prev_id'),camel=Object.hasOwn(row,'prevId');
    if(!snake&&!camel)return undefined;
    const normalize=value=>value===null?null:typeof value==='string'?(value.trim()||null):undefined;
    const parent=normalize(snake?row.prev_id:row.prevId);
    if(parent===undefined||(snake&&camel&&parent!==normalize(row.prevId)))return undefined;
    return parent;
  }
  // Old saved pages already retain raw API link evidence independently of
  // generation metadata. Restore it at read time; no migration or API fetch.
  function checkpointRowsWithParents(page) {
    if(!Array.isArray(page?.messages))throw Error('Checkpoint is missing message data.');
    const links=new Map();
    for(const pair of Array.isArray(page.linkEvidence)?page.linkEvidence:[]){
      if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string')continue;
      const [id,raw]=pair,parent=raw.trim()||null;
      if(links.has(id)&&links.get(id)!==parent)links.set(id,undefined);
      else links.set(id,parent);
    }
    return page.messages.map(m=>{
      if(m.parentLinkUnavailable===true){const {previousId:_,...rest}=m;return rest;}
      if(!links.has(m.id))return m;
      const parent=links.get(m.id);
      // Never turn conflicting evidence into a claimed link.
      if(parent===undefined||(Object.hasOwn(m,'previousId')&&m.previousId!==parent)){
        const {previousId:_,...rest}=m;return rest;
      }
      return Object.hasOwn(m,'previousId')?m:{...m,previousId:parent};
    });
  }
  function apiHistoryMessages(data, settings, fallbackBotName, cachedVisibleBot = null, keepParentIds = true) {
    const rows = Array.isArray(data?.messages) ? data.messages : [];
    const personaName = cleanInline(data?.userPersona?.name || "You") || "You";
    const userAvatar = normalizeApiAvatar(data?.userPersona?.avatar_url || data?.userPersona?.avatarUrl);
    const visibleBot = cachedVisibleBot || collectBotInfo();
    const botName = cleanInline(fallbackBotName || visibleBot?.name || "Bot") || "Bot";
    const botAvatar = normalizeApiAvatar(visibleBot?.avatar || "");
    const groupEvidence = visibleBot?.type === 'group' ? groupSpeakerEvidence(visibleBot) : null;

    return rows.map(row => {
      const role = String(row?.role || "").toLowerCase();
      const isUser = role === "user" || role === "human";
      const values=[row?.content,row?.text,row?.message];
      const observedContent=values.find(v=>typeof v==='string'&&v.length)||values.find(v=>typeof v==='string');
      const rawContent = observedContent??'';
      const text = cleanMessageText(typeof rawContent === 'string' ? rawContent : '');
      const images = collectExportImageLinks(row, typeof rawContent === 'string' ? rawContent : '');
      const imageMetadata = nativeImageMetadata(row);
      const id = String(row?.id || "").trim();
      const observed = !isUser && groupEvidence ? groupEvidence.get(id.toLowerCase()) : null;
      const previousId=explicitApiParent(row);
      return {
        nativeAlternative: typeof row?.is_alternative==="boolean"?row.is_alternative:undefined,
        id,
        ...(previousId!==undefined?(keepParentIds?{previousId}:{}):(Object.hasOwn(row||{},'prev_id')||Object.hasOwn(row||{},'prevId'))?{parentLinkUnavailable:true}:{}),
        speaker: isUser ? personaName : ['bot','assistant','character','ai'].includes(role)?groupEvidence ? observed?.name || 'Unknown group speaker' : botName : ['system','directive','ooc'].includes(role)?role.toUpperCase():'Unknown speaker',
        ...(groupEvidence && !isUser ? {authorId:observed?.authorId,speakerSource:observed?.source || 'unverified'} : {}),
        text,
        ...(rawContent!==text?{optimizedText:rawContent}:{}),
        contentAvailability:observedContent===undefined?'unavailable':observedContent.length?'provided':'empty-provided',
        avatar: isUser ? userAvatar : groupEvidence ? observed?.avatar || '' : botAvatar,
        images, imageMetadata,
        createdAt: exportMessageTimestamp(row?.createdAt ?? row?.created_at),
        role: role || "unknown"
      };
    }).filter(message => {
      // Preserve identified empty/special native rows when full coverage was
      // explicitly requested. Otherwise their omission makes positions drift.
      if (!message.text && !message.images?.length && !message.imageMetadata?.length && !(settings.chatExportIncludeOocDirectives===true&&message.id)) return false;
      if (!settings.chatExportIncludeOocDirectives && !["user", "human", "bot", "assistant", "character"].includes(message.role)) return false;
      return true;
    });
  }

  function apiRowStartsConversation(row) {
    if (!row || typeof row !== "object") return false;
    if (Object.prototype.hasOwnProperty.call(row, "prev_id")) return row.prev_id == null || String(row.prev_id || "").trim() === "";
    if (Object.prototype.hasOwnProperty.call(row, "prevId")) return row.prevId == null || String(row.prevId || "").trim() === "";
    return false;
  }

  // Return the consecutive, explicitly linked prefix only. For repair,
  // require every row (including its tail) to provide an unambiguous link.
  function recoveryRepairPrefix(rows,expected,forbidden){
    if(!Array.isArray(rows)||!expected)return [];
    const prefix=[], seen=new Set();let next=expected;
    for(const r of rows){
      const id=String(r?.id||'').trim();
      const snake=!!r&&Object.hasOwn(r,'prev_id'),camel=!!r&&Object.hasOwn(r,'prevId');
      const prev=snake?String(r.prev_id??'').trim():camel?String(r.prevId??'').trim():null;
      if(!next||!id||id!==next||seen.has(id)||forbidden.has(id)||prev===null||
          (snake&&camel&&prev!==String(r.prevId??'').trim())||prev===id||seen.has(prev)||forbidden.has(prev))break;
      prefix.push([id,prev]);seen.add(id);next=prev;
    }
    return prefix;
  }
  // API response order is not necessarily the active predecessor order. Only
  // accept a unique, explicitly linked path starting at the saved parent.
  // This is not a sort by date, nor a way to jump over an unavailable parent.
  function recoveryLinkedPath(rows,expected,forbidden,limit){
    if(!Array.isArray(rows)||!rows.length||rows.length>limit||!expected)return null;
    const nodes=new Map();
    for(const row of rows){
      const id=String(row?.id||'').trim(),snake=!!row&&Object.hasOwn(row,'prev_id'),camel=!!row&&Object.hasOwn(row,'prevId');
      const prev=snake?String(row.prev_id??'').trim():camel?String(row.prevId??'').trim():null;
      if(!id||nodes.has(id)||prev===null||prev===id||(snake&&camel&&prev!==String(row.prevId??'').trim()))return null;
      nodes.set(id,{row,prev});
    }
    if(!nodes.has(expected))return null;
    const chosen=[],links=[],used=new Set();let next=expected;
    while(next&&nodes.has(next)){
      if(used.has(next)||forbidden.has(next))return null;
      const node=nodes.get(next);chosen.push(node.row);links.push([next,node.prev]);used.add(next);next=node.prev;
    }
    if(next&&(used.has(next)||forbidden.has(next)))return null;
    return {rows:chosen,links,excluded:rows.length-chosen.length,expectedPosition:rows.findIndex(r=>String(r?.id||'').trim()===expected)+1,reordered:chosen.some((r,i)=>r!==rows[i])};
  }
  function recoveryRejectedPageEvidence(rows,expected,cursor){
    const map=new Map();let mismatchParent="",missingIdentityRows=0,missingParentFields=0,duplicateIdentityRows=0,conflictingDuplicateRows=0,adjacentMismatches=0,explicitRoots=0,earlyRoots=0,dualFieldConflicts=0,firstMismatchRow=0;
    const idOf=r=>String(r?.id||'').trim();
    const has=r=>r&&typeof r==='object'&&(Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId'));
    const parent=r=>has(r)?String(r.prev_id??r.prevId??'').trim():null;
    for(let i=0;i<rows.length;i++){
      const r=rows[i],id=idOf(r),p=parent(r);if(!id)missingIdentityRows++;
      else if(map.has(id)){duplicateIdentityRows++;if(map.get(id)!==p)conflictingDuplicateRows++;}else map.set(id,p);
      if(r&&Object.hasOwn(r,'prev_id')&&Object.hasOwn(r,'prevId')&&String(r.prev_id??'').trim()!==String(r.prevId??'').trim())dualFieldConflicts++;
      if(p===null)missingParentFields++;
      if(p===''){explicitRoots++;if(i<rows.length-1)earlyRoots++;}
      if(i<rows.length-1&&p!==idOf(rows[i+1])){adjacentMismatches++;if(!firstMismatchRow){firstMismatchRow=i+1;mismatchParent=p||"";}}
    }
    return {responseRows:rows.length,responseUniqueIds:map.size,missingIdentityRows,missingParentFields,duplicateIdentityRows,conflictingDuplicateRows,adjacentMismatches,explicitRoots,earlyRoots,dualFieldConflicts,firstMismatchRow,mismatchParentInResponse:!!mismatchParent&&map.has(mismatchParent),mismatchParentPosition:mismatchParent?rows.findIndex(r=>idOf(r)===mismatchParent)+1:0,boundaryMatches:!!expected&&idOf(rows[0])===expected,expectedParentInResponse:!!expected&&map.has(expected),cursorRepeated:!!cursor&&map.has(cursor)};
  }
  function exportInterruption(kind){
    const e=Error(kind==='foreground-interrupted'?'Foreground ownership changed; export paused. Return to the same chat and retry.':'Conversation identity changed; export stopped. No other chat history was mixed.');
    e.recoveryKind=kind;return e;
  }
  function exportHistoryFailureKind(error){
    const message=String(error?.message||'');
    if(typeof error?.recoveryKind==='string')return error.recoveryKind;
    if(/Automatic branch recovery reached its 25-page limit/i.test(message))return 'branch-recovery-page-limit';
    if(/Automatic branch recovery reached its size limit|Recovery storage safety limit reached/i.test(message))return 'branch-recovery-size-limit';
    if(/checkpoint storage timed out/i.test(message))return 'checkpoint-timeout';
    if(/checkpoint/i.test(message))return 'checkpoint-error';
    if(/conversation or foreground changed/i.test(message))return 'foreground-or-route-changed';
    if(/invalid.*page|invalid messages collection|valid first page/i.test(message))return 'invalid-history-page';
    const kind=String(error?.status||error?.name||'export-error');
    return /^[a-zA-Z0-9_-]{1,80}$/.test(kind)?kind:'export-error';
  }

  function retryableHistoryError(error) {
    const status = Number(error?.httpStatus || 0);
    const kind = String(error?.status || "").toLowerCase();
    return status === 408 || status === 425 || status === 429 || status >= 500 ||
      kind.includes("timeout") || kind.includes("network") || kind === "bridge-request-not-acknowledged" || kind === "bridge-dispatch-failure" || kind === "bridge-unavailable";
  }

  async function fetchApiHistoryPageWithRetry(characterId, conversationId, options, metrics, lock) {
    const ids = {characterId,conversationId};
    if (!hasExactExportConversation(ids) || !exportSameChat(ids)) throw Error("Conversation identity unavailable or changed; history request stopped.");
    let lastError = null;
    const route = exportRouteKey(), routeEpoch=exportRouteEpoch(), ownership = DS.foregroundWorkToken?.();
    for (let attempt = 0; attempt < 4; attempt++) {
      if (lock?.cancelled) throw new Error("cancelled");
      if(exportRouteKey()!==route||exportRouteEpoch()!==routeEpoch||lock?.routeInvalidated||(lock?.url&&lock.url!==route))throw exportInterruption('conversation-changed');
      if(DS.foregroundWorkCurrent?.(ownership)===false)throw exportInterruption('foreground-interrupted');
      const started = performance.now();
      try {
        const response = await DS.fetchChatHistoryPage(characterId, conversationId, options);
        if(lock?.routeInvalidated||exportRouteKey()!==route||exportRouteEpoch()!==routeEpoch)throw exportInterruption('conversation-changed');
        if(DS.foregroundWorkCurrent?.(ownership)===false)throw exportInterruption('foreground-interrupted');
        metrics.requestMs += performance.now() - started;
        metrics.networkMs += Number(response?.elapsedMs || 0);
        metrics.authRefreshes += Number(response?.authRefreshes || 0);
        if(Array.isArray(response?.data?.messages)&&response.data.messages.some(row=>row?.conversation_id!=null&&String(row.conversation_id).toLowerCase()!==conversationId.toLowerCase()))throw Error('History response belongs to a different conversation; capture retained.');
        touchExportActivity(lock);
        return response;
      } catch (error) {
        metrics.requestMs += performance.now() - started;
        metrics.authRefreshes += Number(error?.authRefreshes || 0);
        lastError = error;
        if (lock?.stopReason || lock?.cancelled || attempt >= 3 || !retryableHistoryError(error) || (options.limit>50&&attempt>=1&&canDownsizeExportHistoryError(error,options.lastId))) throw error;
        metrics.retries++;
        const limited=Number(error?.httpStatus)===429;
        const delay=limited?Math.max(Number(error.retryAfterMs)||0,5000*2**attempt)+Math.floor(Math.random()*750):[450,1000,2200][attempt];
        if(delay>120000)throw error; // Leave the saved cursor for a later retry.
        const until=Date.now()+delay;
        while(Date.now()<until){
          if(lock?.cancelled||lock?.stopReason||lock?.routeInvalidated||exportRouteKey()!==route||exportRouteEpoch()!==routeEpoch||DS.foregroundWorkCurrent?.(ownership)===false)throw error;
          touchExportActivity(lock);
          await new Promise(done=>setTimeout(done,Math.min(500,until-Date.now())));
        }
      }
    }
    throw lastError || new Error("chat history API failed");
  }

  // A slow or oversized read is safe to retry at exactly the same cursor.
  // Never downsize on authentication, rate-limit or route/account failures.
  function canDownsizeExportHistoryError(error,cursor){
    const status=Number(error?.httpStatus||0),kind=String(error?.status||'');
    return [400,413,422,408,504].includes(status)||(!cursor&&status===404)||(!status&&['timeout','bridge-response-timeout','bridge-timeout','network-failure'].includes(kind));
  }
  function exportPageTooLarge(rows){
    const json=JSON.stringify(rows);
    return json.length>2*1024*1024&&new Blob([json]).size>7*1024*1024;
  }
  async function fetchExportPageWithSizeFallback(fetch, cursor, limit, onResize=()=>{}) {
    const sizes=[...new Set([limit,100,50])].filter((n,i)=>i===0||n<limit);
    for(const size of sizes){
      try{const data=await fetch(cursor,size);if(Array.isArray(data?.messages)&&(data.messages.length>10000||exportPageTooLarge(data.messages))){const e=Error('Native history page exceeds local safety limit');e.httpStatus=413;throw e;}return {data,limit:size};}
      catch(error){
        if(!canDownsizeExportHistoryError(error,cursor)||size===sizes.at(-1))throw error;
        onResize();
      }
    }
  }

  function historyPageAdvance(data, cursor, seen, expectedPrev = '') {
    if (!Array.isArray(data?.messages)) return false;
    const rows=data.messages;
    if (!rows.length) return !expectedPrev;
    const ids=rows.map(row=>String(row?.id||'').trim());
    if(ids.some(id=>!id||id===cursor||seen.has(id))||new Set(ids).size!==ids.length)return false;
    if(expectedPrev&&ids[0]!==expectedPrev)return false;
    for(let i=0;i+1<rows.length;i++){
      const prev=String(rows[i]?.prev_id??rows[i]?.prevId??'').trim();
      if(prev&&prev!==ids[i+1]||!prev&&apiRowStartsConversation(rows[i]))return false;
    }
    return true;
  }
  // Retry the same requested cursor, at most twice per capture, before
  // persisting a duplicate/no-progress/contradictory older page. Never skip
  // a predecessor or use the native count as a completeness guarantee.
  async function retryAnomalousHistoryPage(data, cursor, limit, seen, expectedPrev, metrics, fetch, canContinue, expectedCount=0) {
    const shortEmpty=Array.isArray(data?.messages)&&!data.messages.length&&Number(expectedCount)>seen.size;
    if(!cursor||(!shortEmpty&&historyPageAdvance(data,cursor,seen,expectedPrev)))return {data,limit};
    for(const size of [100,50]){
      if(size>=limit||Number(metrics.anomalyRetries||0)>=2||!canContinue())continue;
      metrics.paginationRetries=Number(metrics.paginationRetries||0)+1;
      metrics.anomalyRetries=Number(metrics.anomalyRetries||0)+1;
      let alternate;
      try{alternate=await fetch(cursor,size);}catch(error){if(!canContinue())throw error;break;}
      if(!canContinue())throw Error('Conversation changed or history fetch stopped.');
      // Do not replace an anomalous nonempty page with an empty page, even
      // where predecessor evidence is missing.
      if(alternate?.messages?.length&&historyPageAdvance(alternate,cursor,seen,expectedPrev))return {data:alternate,limit:size};
    }
    return {data,limit};
  }

  function exportEta(started, count, expectedCount) {
    const elapsedMs = Math.max(0, performance.now() - started);
    const total = Math.max(0, Number(expectedCount || 0));
    const done = Math.max(0, Number(count || 0));
    const etaMs = total > done && done > 0 ? Math.max(0, Math.round((elapsedMs / done) * (total - done))) : 0;
    return { elapsedMs: Math.round(elapsedMs), etaMs };
  }

  function formatExportDuration(ms) {
    const seconds = Math.max(0, Math.round(Number(ms || 0) / 1000));
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  }

  function isAndroidExportHost() {
    return DS.isNativeAndroidStorage?.() === true ||
      !!(DS.state?.platformEnvironment?.android ?? DS.getPlatformEnvironment?.()?.android) ||
      /Android/i.test(navigator.userAgent || "");
  }
  // The Android/legacy path has no durable worker checkpoint. Audit its
  // bounded raw identities locally; do not infer parent links from ordering.
  function auditInMemoryExportGraph(parents, bodies, mounted, reason, conflictingParents) {
    const ids=[...parents.keys()], active=new Map(), visited=new Map();
    const report={schemaVersion:2,distinctSavedIds:ids.length,verifiedActiveChainLength:0,offBranchCount:0,structuralIssues:0,rawCountMatches:true,activeChainOrderMatches:true,endpointRootInferred:false,graphVerified:false,scope:'in-memory raw graph; no older server edit revalidation'};
    if(!ids.length||ids.length>50000||conflictingParents||!['api-exhausted','api-chain-start'].includes(reason)){
      report.structuralIssues=1;return {report,offBranchIds:null};
    }
    // Match the saved-graph root policy: only the oldest genuinely absent
    // predecessor field may be inferred from an exhausted endpoint.
    const tail=ids.at(-1), parentOf=id=>id===tail&&parents.get(id)===undefined&&reason==='api-exhausted'?null:parents.get(id);
    report.endpointRootInferred=parents.get(tail)===undefined&&reason==='api-exhausted';
    let roots=0;
    for(const id of ids){const prev=parentOf(id);if(prev===null)roots++;else if(typeof prev!=='string'||!parents.has(prev))report.structuralIssues++;}
    let cursor=ids[0];
    while(typeof cursor==='string'&&parents.has(cursor)&&!active.has(cursor)){
      active.set(cursor,active.size);cursor=parentOf(cursor);
    }
    if(cursor!==null||roots!==1)report.structuralIssues++;
    report.verifiedActiveChainLength=active.size;
    let last=-1;for(const id of ids){if(active.has(id)){const ordinal=active.get(id);if(ordinal<=last)report.activeChainOrderMatches=false;last=ordinal;}}
    // Iterative path compression: every alternative must join the same root.
    for(const id of ids){if(visited.has(id))continue;let cur=id,good=false;const path=[],local=new Set();
      while(typeof cur==='string'&&parents.has(cur)&&!local.has(cur)){
        if(visited.has(cur)){good=visited.get(cur);break;}
        local.add(cur);path.push(cur);const prev=parentOf(cur);if(prev===null){good=active.has(cur);break;}cur=prev;
      }
      for(const key of path)visited.set(key,good);
    }
    const off=[];for(const id of ids){if(!visited.get(id))report.structuralIssues++;if(!active.has(id)){off.push(id);if(!bodies.has(id))report.structuralIssues++;}}
    report.offBranchCount=off.length;
    const evidence=compareMountedExportIds(new Set([...active.keys()]),mounted);
    report.mounted=evidence;if(exportMountedConflict(evidence))report.structuralIssues++;
    report.headReachableCount=active.size;
    report.headChainBoundary=cursor===null?'root':active.has(cursor)?'cycle':typeof cursor==='string'?'missing-parent':'missing-link';
    report.rawMounted=compareMountedExportIds(new Set(ids),mounted);
    const prefixCount=ids.length-active.size;
    const detachedPrefix=prefixCount>0&&ids.every((id,i)=>active.has(id)===(i<active.size));
    const unresolvedPrefix=detachedPrefix?ids.slice(active.size).filter(id=>typeof parentOf(id)==='string'&&!parents.has(parentOf(id))).length:0;
    report.unresolvedPrefixParentCount=unresolvedPrefix;
    report.inheritedPrefixCandidate=report.headChainBoundary==='missing-parent'&&detachedPrefix&&unresolvedPrefix>=Math.max(1,prefixCount-1);
    report.graphVerified=report.structuralIssues===0;
    report.unclassifiedCount=report.graphVerified?0:off.length;
    report.offBranchMembershipVerified=report.graphVerified;
    return {report,offBranchIds:report.graphVerified?off:null,activeIds:[...active.keys()]};
  }
  async function loadAllMessagesViaApiLegacy({ settings, lock = null, onProgress = null, boundedLocal=false } = {}) {
    const ids = chatRouteIds();
    if (!hasExactExportConversation(ids)) throw Error(UNRESOLVED_EXPORT_CONVERSATION);
    if (typeof DS.fetchChatHistoryPage !== "function") {
      throw new Error("chat history API unavailable");
    }

    const token = DS.diagOperationStart?.("chat-export", "api-history-export", {
      characterId: ids.characterId,
      hasConversationId: !!ids.conversationId
    });
    const started = performance.now();
    const ownership = DS.foregroundWorkToken?.();
    const originalUrl = exportRouteKey(),originalEpoch=exportRouteEpoch();
    const guard = () => {
      if (lock?.routeInvalidated || exportRouteKey() !== originalUrl || exportRouteEpoch()!==originalEpoch) throw exportInterruption('conversation-changed');
      if(DS.foregroundWorkCurrent?.(ownership)===false)throw exportInterruption('foreground-interrupted');
    };
    const metrics = { requestMs: 0, networkMs: 0, retries: 0, authRefreshes: 0 };
    let chosenLimit = 0;
    let expectedCount = 0;
    let persona = null;
    let pages = 0;
    let lastId = "";
    let reason = "api-complete";
    let reachedStart = false;
    const byId = new Map();
    const orderNewestFirst = [];
    const visibleBot = collectBotInfo() || {};
    const botName = visibleBot.name || "Bot";
    const rawIds = new Set(), rawParents = new Map();
    let conflictingParents=0, headChanged=false, graphHeadUnconfirmed=false;
    let rawRowsSeen = 0, duplicateRawRows = 0, missingRawIds = 0, countChanged = false;
    const boundedMobile = isAndroidExportHost()||boundedLocal;
    let capturedTextChars = 0;
    let linksChecked=0, chainBreaks=0, lastExpectedPrev="", previousRaw=null;
    const absorb = data => {
      if(!Array.isArray(data?.messages))throw Error("History API returned an invalid messages collection.");
      const reported = Math.max(0, Number(data?.num_messages || 0));
      if (reported && expectedCount && reported !== expectedCount) countChanged = true;
      for (const row of Array.isArray(data?.messages) ? data.messages : []) {
        rawRowsSeen++;
        const id = String(row?.id || "").trim();
        if (!id) { missingRawIds++; continue; }
        if (rawIds.has(id)) { duplicateRawRows++; continue; }
        if(previousRaw){
          const prev=String(previousRaw.prev_id??previousRaw.prevId??'').trim();
          if(prev){linksChecked++;if(prev!==id)chainBreaks++;}
          else if(apiRowStartsConversation(previousRaw))chainBreaks++;
        }
        const parent=explicitApiParent(row);
        if(parent===undefined&&(Object.hasOwn(row,'prev_id')||Object.hasOwn(row,'prevId')))conflictingParents++;
        rawParents.set(id,parent);
        rawIds.add(id); previousRaw=row;
        if (boundedMobile) {
          const text = row?.content ?? row?.text ?? row?.message;
          if (typeof text === "string") capturedTextChars += text.length;
        }
        lastExpectedPrev=String(row.prev_id??row.prevId??'').trim();
      }
      const parsed = apiHistoryMessages(data, settings, botName, visibleBot);
      let added = 0;
      for (const message of parsed) {
        if (!message.id || byId.has(message.id)) continue;
        byId.set(message.id, message);
        orderNewestFirst.push(message.id);
        added++;
      }
      return added;
    };

    try {
      for (const candidate of [200, 100, 50]) {
        try {
          const first = await fetchApiHistoryPageWithRetry(
            ids.characterId,
            ids.conversationId,
            { limit: candidate, lastId: "" },
            metrics,
            lock
          );
          guard();
          chosenLimit = candidate;
          const data = first?.data || {};
          if(!Array.isArray(data.messages))throw Error("History API did not return a valid first page.");
          expectedCount = Math.max(0, Number(data?.num_messages || 0));
          persona = data?.userPersona || null;
          absorb(data);
          pages = 1;
          const rawRows = Array.isArray(data?.messages) ? data.messages : [];
          const oldest = rawRows.at(-1) || null;
          reachedStart = apiRowStartsConversation(oldest);
          lastId = reachedStart ? "" : String(oldest?.id || "").trim();
          onProgress?.({
            source: "api", phase: "fetched", count: byId.size,
            expectedCount, pages, limit: chosenLimit,
            retries: metrics.retries, authRefreshes: metrics.authRefreshes,
            ...exportEta(started, byId.size, expectedCount)
          });
          if (reachedStart) reason = "api-chain-start";
          break;
        } catch (error) {
          const status = Number(error?.httpStatus || 0);
          // Only page-size rejection should move down to a smaller page size.
          // Auth/network failures are retried by the authenticated request path
          // and must not be disguised as a page-size problem.
          if (candidate === 50 || ![400, 404, 413, 422].includes(status)) throw error;
        }
      }

      if (!chosenLimit) throw new Error("chat history API did not accept a page size");

      const seenCursors = new Set();
      while (lastId && !reachedStart) {
        // Older Android hosts lack a durable checkpoint adapter. Do not let
        // an unbounded in-memory crawl end in an OS low-memory process kill.
        if (boundedMobile && (rawIds.size >= 20000 || capturedTextChars >= 16 * 1024 * 1024)) {
          reason = boundedLocal?"local-permission-memory-limit":"android-in-memory-limit"; break;
        }
        if (lock?.cancelled) {
          reason = "cancelled";
          break;
        }
        if (seenCursors.has(lastId)) {
          reason = "api-cursor-loop";
          break;
        }
        seenCursors.add(lastId);

        guard();
        let data;
        const fetch=async(cursor,limit)=>(await fetchApiHistoryPageWithRetry(ids.characterId,ids.conversationId,{limit,lastId:cursor},metrics,lock))?.data||{};
        try {
          const page=await retryAnomalousHistoryPage(await fetch(lastId,chosenLimit),lastId,chosenLimit,rawIds,lastExpectedPrev,metrics,fetch,()=>exportRouteKey()===originalUrl&&exportRouteEpoch()===originalEpoch&&!lock?.cancelled&&DS.foregroundWorkCurrent?.(ownership)!==false,expectedCount);
          guard();data=page.data;chosenLimit=page.limit;
          if(!Array.isArray(data.messages))throw Error('Invalid history page.');
        } catch(error) {
          guard(); // Never expose a capture from a different conversation.
          reason=lock?.cancelled?'cancelled':'api-interrupted';
          metrics.errorKind=exportHistoryFailureKind(error);metrics.lastHttpStatus=Number(error?.httpStatus||0);
          break;
        }
        if (!expectedCount) expectedCount = Math.max(0, Number(data?.num_messages || 0));
        if (!persona && data?.userPersona) persona = data.userPersona;

        const rawRows = Array.isArray(data?.messages) ? data.messages : [];
        if (!rawRows.length) {
          absorb(data); // record a changed native counter even on the final empty page
          reason = "api-exhausted";
          break;
        }

        const rawBefore = rawIds.size;
        absorb(data);
        pages++;
        if (rawBefore === rawIds.size) { reason = "api-no-progress"; break; }
        const oldest = rawRows.at(-1) || null;
        reachedStart = apiRowStartsConversation(oldest);
        const nextCursor = reachedStart ? "" : String(oldest?.id || "").trim();

        onProgress?.({
          source: "api", phase: "fetched", count: byId.size,
          expectedCount, pages, limit: chosenLimit,
          retries: metrics.retries, authRefreshes: metrics.authRefreshes,
          ...exportEta(started, rawIds.size, expectedCount)
        });

        if (reachedStart) {
          reason = "api-chain-start";
          lastId = "";
          break;
        }
        if (!nextCursor || nextCursor === lastId) {
          reason = "api-cursor-stalled";
          break;
        }
        lastId = nextCursor;
        await DS.sleep?.(0);
      }

      guard();
      let messages = orderNewestFirst.map(id => byId.get(id)).filter(Boolean).reverse();
      if (reason === "api-complete") reason = "api-cursor-missing";
      const rawCountDifference = expectedCount > 0 ? expectedCount - rawIds.size : null;
      const filteredCount = Math.max(0, rawIds.size - messages.length);
      const evidence={reason,expectedCount,rawUniqueCount:rawIds.size,linksChecked,chainBreaks,lastExpectedPrev,countChanged,missingRawIds,duplicateRawRows,mountedEvidence:mountedExportEvidence(rawIds,ids,rawIds.size),cancelled:!!(lock?.cancelled||lock?.stopReason)};
      let graphStatus=null;
      if(['api-exhausted','api-chain-start'].includes(reason)&&rawIds.size&&rawIds.size<=50000&&
          (chainBreaks||lastExpectedPrev||conflictingParents||exportMountedConflict(evidence.mountedEvidence))&&
          !missingRawIds&&!duplicateRawRows&&!countChanged&&!lock?.cancelled&&!lock?.stopReason){
        const local=auditInMemoryExportGraph(rawParents,byId,mountedExportIds(ids),reason,conflictingParents);
        if(local.report.graphVerified){
          try{
            onProgress?.({source:'api',phase:'verify',phaseLabel:'Verifying active message graph',count:rawIds.size,rawUniqueCount:rawIds.size,expectedCount,pages,...exportEta(started,rawIds.size,expectedCount)});
            const checked=(await fetchApiHistoryPageWithRetry(ids.characterId,ids.conversationId,{limit:50,lastId:''},metrics,lock))?.data;
            guard();
            const prefix=[...rawIds].slice(0,20), rows=checked?.messages;
            headChanged=!Array.isArray(rows)||rows.length<prefix.length||!prefix.every((id,i)=>String(rows[i]?.id||'').trim()===id&&explicitApiParent(rows[i])===rawParents.get(id))||!!(expectedCount&&Number(checked?.num_messages||0)&&Number(checked.num_messages)!==expectedCount);
            // Recheck the mounted window after the asynchronous head request.
            local.report.mounted=compareMountedExportIds(new Set(local.activeIds),mountedExportIds(ids));
            if(exportMountedConflict(local.report.mounted)){local.report.structuralIssues++;local.report.graphVerified=false;}
          }catch(error){guard();graphHeadUnconfirmed=true;metrics.errorKind=exportHistoryFailureKind(error);}
        }
        if(headChanged||graphHeadUnconfirmed||lock?.cancelled||lock?.stopReason){local.report.graphVerified=false;local.report.structuralIssues++;local.offBranchIds=null;}
        local.report.offBranchMembershipVerified=local.report.graphVerified;
        local.report.unclassifiedCount=local.report.graphVerified?0:local.report.offBranchCount;
        graphStatus={savedGraphAudit:local.report,savedChainAudit:local.report,branchOffIds:local.report.graphVerified?local.offBranchIds:null};
        evidence.mountedEvidence=local.report.mounted||evidence.mountedEvidence;
        Object.assign(evidence,graphStatus,{headChanged,checkpointWriteUnconfirmed:graphHeadUnconfirmed,cancelled:!!(lock?.cancelled||lock?.stopReason)});
      }else if(conflictingParents){evidence.chainBreaks=Math.max(1,chainBreaks);}
      const verification=checkpointExportVerification(evidence);
      const {complete,completeness,verificationEvidence}=verification;
      if(complete&&graphStatus)messages=branchLabelRows(messages,graphStatus);
      const reportedDifference = expectedCount > 0 ? expectedCount - messages.length : 0;
      const elapsedMs = Math.round(performance.now() - started);
      const processingMs = Math.max(0, Math.round(elapsedMs - metrics.requestMs));

      const result = {
        messages,
        complete,
        cancelled: reason === "cancelled" || !!(lock?.cancelled||lock?.stopReason),
        headChanged,
        ...graphStatus,
        reason,
        source: "api",
        expectedCount,
        reportedDifference,
        completeness, verificationEvidence, linksChecked, chainBreaks, rawCountDifference, rawRowsSeen, rawUniqueCount: rawIds.size, duplicateRawRows, missingRawIds, filteredCount, countChanged,
        messageCount: messages.length,
        pages,
        limit: chosenLimit,
        persona,
        elapsedMs,
        requestMs: Math.round(metrics.requestMs),
        networkMs: Math.round(metrics.networkMs),
        processingMs,
        retries: metrics.retries,
        paginationRetries: Number(metrics.paginationRetries||0),
        errorKind: metrics.errorKind, lastHttpStatus: metrics.lastHttpStatus,
        authRefreshes: metrics.authRefreshes
      };

      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.chatExportApiRuns = Number(perf.chatExportApiRuns || 0) + 1;
      perf.chatExportApiLastMessages = messages.length;
      perf.chatExportApiLastExpected = expectedCount;
      perf.chatExportApiLastPages = pages;
      perf.chatExportApiLastMs = result.elapsedMs;
      perf.chatExportApiLastNetworkMs = result.networkMs;
      perf.chatExportApiLastRequestMs = result.requestMs;
      perf.chatExportApiLastProcessingMs = result.processingMs;
      perf.chatExportApiLastRetries = result.retries;
      perf.chatExportApiLastAuthRefreshes = result.authRefreshes;
      perf.chatExportApiLastReason = reason;

      DS.diagOperationEnd?.(token, {
        outcome: reason,
        counts: { scanned: messages.length, changed: messages.length, skipped: 0, errors: complete ? 0 : 1 },
        meta: {
          source: "api", pages, limit: chosenLimit, expectedCount, graphHeadUnconfirmed, headChanged, graphAudit:graphStatus?.savedGraphAudit,
          reportedDifference, completeness, rawCountDifference, rawRowsSeen, rawUniqueCount: rawIds.size, duplicateRawRows, missingRawIds, filteredCount, countChanged, elapsedMs: result.elapsedMs,
          requestMs: result.requestMs, networkMs: result.networkMs,
          nonRequestWallMs: result.processingMs, timingKind: "non-request-wall-includes-yields", retries: result.retries,
          authRefreshes: result.authRefreshes, paginationRetries: result.paginationRetries, errorKind: result.errorKind, lastHttpStatus: result.lastHttpStatus
        }
      });
      return result;
    } catch (error) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.chatExportApiFailures = Number(perf.chatExportApiFailures || 0) + 1;
      perf.chatExportApiLastError = String(error?.message || error || "unknown");
      DS.diagOperationEnd?.(token, {
        outcome: "api-error",
        counts: { scanned: byId.size, changed: byId.size, skipped: 0, errors: 1 },
        extra: {
          source: "api", error: perf.chatExportApiLastError,
          retries: metrics.retries, authRefreshes: metrics.authRefreshes,
          requestMs: Math.round(metrics.requestMs), networkMs: Math.round(metrics.networkMs)
        }
      });
      throw error;
    }
  }

  const EXPORT_DISK_THRESHOLD = 20000;
  const EXPORT_MEMORY_TEXT_BUDGET = 8 * 1024 * 1024;
  function exportNeedsDisk(rawCount, expectedCount, retainedTextChars=0){
    return Math.max(Number(rawCount)||0,Number(expectedCount)||0)>=EXPORT_DISK_THRESHOLD||retainedTextChars>=EXPORT_MEMORY_TEXT_BUDGET;
  }
  const EXPORT_UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const UNRESOLVED_EXPORT_CONVERSATION = "This chat has no verified saved conversation ID yet. Open the saved chat or retry after the first message.";
  function hasExactExportConversation(ids) {
    return EXPORT_UUID.test(ids.characterId) && EXPORT_UUID.test(ids.conversationId);
  }
  const exportSameChat = ids => {
    const now = chatRouteIds();
    return now.characterId === ids.characterId && now.conversationId === ids.conversationId;
  };
  // Isolated-world per-document identity. Do not use a DOM attribute or
  // page-provided route as document authorization. The background challenges
  // the currently live browser frame and compares this nonce and route epoch.
  let exportDocumentNonce=null;
  const exportBindings=new WeakMap();
  let lastExportRoute=null,exportEpoch=0;
  const exportRouteEpoch=()=>{const current=exportRouteKey();if(current!==lastExportRoute){lastExportRoute=current;exportEpoch++;}return exportEpoch;};
  async function exportAccountScope(){
    if(typeof DS.readObservedAccountScope==='function'){
      const identity=await DS.readObservedAccountScope().catch(()=>null);if(identity?.scope)return identity.scope;
    }
    // Lite builds may omit the Statistics content helper. Reuse the same local
    // native bridge, with no additional native request or exposed bearer.
    if(document.documentElement?.getAttribute('data-ds-card-token-main-auth')!=='1')return null;
    return new Promise(resolve=>{
      const requestId=crypto.randomUUID(),type='ds-qol-observed-scope-result-v1';
      const finish=value=>{clearTimeout(timer);window.removeEventListener(type,on);resolve(value);};
      const on=event=>{try{const d=JSON.parse(event.detail);if(d.requestId===requestId)finish(/^[a-f0-9]{64}$/.test(d.scope||'')?d.scope:null);}catch{}};
      const timer=setTimeout(()=>finish(null),2500);window.addEventListener(type,on);window.dispatchEvent(new CustomEvent('ds-qol-observed-scope-read-v1',{detail:requestId}));
    });
  }
  function checkpointRouteCurrent(ids,binding){
    return exportSameChat(ids)&&exportRouteKey()===binding.href&&exportRouteEpoch()===binding.routeEpoch&&DS.canStartForegroundWork?.()!==false;
  }
  chrome.runtime?.onMessage?.addListener?.((message,sender,reply)=>{
    if(message?.type!=='DS_CHAT_EXPORT_BINDING_PROBE')return;
    if(sender?.id!==chrome.runtime.id||window.top!==window||window.__DSQ_TAB_GATE__?.paused){reply({ok:false,reason:'inactive-document'});return false;}
    const binding=message.binding,ids={characterId:message.characterId,conversationId:message.conversationId};
    if(!binding||!exportDocumentNonce||binding.documentNonce!==exportDocumentNonce){reply({ok:false,reason:'document-mismatch'});return false;}
    if(!exportSameChat(ids)||binding.routeEpoch!==exportRouteEpoch()||DS.canStartForegroundWork?.()===false){reply({ok:false,reason:'route-changed'});return false;}
    const href=exportRouteKey(),epoch=exportRouteEpoch();
    exportAccountScope().then(scope=>{
      if(!scope)return reply({ok:false,reason:'account-unavailable'});
      if(scope!==binding.accountScope)return reply({ok:false,reason:'account-changed'});
      if(exportRouteKey()!==href||epoch!==exportRouteEpoch()||!exportSameChat(ids)||DS.canStartForegroundWork?.()===false)return reply({ok:false,reason:'route-changed'});
      reply({ok:true});
    },()=>reply({ok:false,reason:'account-unavailable'}));
    return true;
  });
  function checkpointBindingFailure(action,reason){
    const failure=Error('Conversation, document or native account changed or is unverified; saved checkpoint retained. Reload the exact saved chat and retry.');
    failure.recoveryKind='checkpoint-route-mismatch';failure.checkpointAction=action;failure.bindingReason=reason;
    return failure;
  }
  async function checkpointAccountMatches(ids,binding){
    for(const delay of [0,200,500]){
      if(delay)await new Promise(done=>setTimeout(done,delay));
      if(!checkpointRouteCurrent(ids,binding))return false;
      const scope=await exportAccountScope();
      if(scope)return scope===binding.accountScope&&checkpointRouteCurrent(ids,binding);
    }
    return false;
  }
  async function exportCheckpointCall(ids, action, payload = {}) {
    const start=performance.now();
    let failure=null;
    try{return await boundCheckpointCall(ids,action,payload);}
    catch(e){failure=e;throw e;}
    finally{
      try{
        const reason=String(failure?.bindingReason||failure?.recoveryKind||'');
        const safe=['account-unavailable','current-route-mismatch','navigation-pending','document-unconfirmed','route-changed-after-probe','route-changed','account-or-route-changed','checkpoint-timeout','checkpoint-error'];
        DS.traceEvent?.('chat-export','checkpoint-result',{action:/^[a-z-]{1,42}$/.test(action)?action:'other',outcome:failure?'error':'success',reason:failure?(safe.includes(reason)?reason:'other'):'none',durationMs:Math.round(performance.now()-start)},{critical:!!failure});
      }catch{}
    }
  }
  async function boundCheckpointCall(ids, action, payload = {}) {
    let binding=exportBindings.get(ids);
    if(action==='release'&&!binding)return {ok:true};
    if(!binding){
      const href=exportRouteKey(),routeEpoch=exportRouteEpoch();
      if(!exportSameChat(ids))throw checkpointBindingFailure(action,'route-changed');
      if(!exportDocumentNonce)exportDocumentNonce=crypto.randomUUID();
      window.DSCardTokenBridgeLoader?.ensure?.();
      let accountScope=await exportAccountScope();
      for(let attempt=0;!accountScope&&attempt<4;attempt++){
        await new Promise(resolve=>setTimeout(resolve,150*2**attempt));
        if(!exportSameChat(ids)||exportRouteKey()!==href||exportRouteEpoch()!==routeEpoch)throw checkpointBindingFailure(action,'route-changed');
        accountScope=await exportAccountScope();
      }
      if(!/^[a-f0-9]{64}$/.test(accountScope||''))throw checkpointBindingFailure(action,'account-unavailable');
      binding={documentNonce:exportDocumentNonce,operationNonce:crypto.randomUUID(),routeEpoch,accountScope,href};
      if(!checkpointRouteCurrent(ids,binding))throw checkpointBindingFailure(action,'route-changed');
      exportBindings.set(ids,binding);
    }
    // A release never reads/writes checkpoint contents; the worker matches the
    // exact lease, even when its initiating conversation has already closed.
    if(action==='release'){
      try{chrome.runtime.sendMessage({type:'DS_CHAT_EXPORT_CHECKPOINT',...ids,action,binding:{documentNonce:binding.documentNonce,operationNonce:binding.operationNonce,routeEpoch:binding.routeEpoch,accountScope:binding.accountScope}},()=>void chrome.runtime.lastError);}catch{}
      exportBindings.delete(ids);return {ok:true};
    }
    if(!checkpointRouteCurrent(ids,binding))throw checkpointBindingFailure(action,'route-changed');
    const send=()=>new Promise((resolve, reject) => {
      let settled = false;
      const finish = (result, error) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error || !result?.ok) {
          const failure=Error(String(error || result?.error || 'Checkpoint storage did not respond'));
          failure.recoveryKind=result?.code==='checkpoint-route-mismatch'?'checkpoint-route-mismatch':/timed out/i.test(failure.message)?'checkpoint-timeout':'checkpoint-error';
          failure.checkpointAction=action;failure.bindingReason=result?.bindingReason;reject(failure);
        }
        else resolve(result);
      };
      const timer=setTimeout(()=>finish(null,'Checkpoint storage timed out; reopen Export to read the last committed page.'),action==='download-status'?8000:['recovery-finish','recovery-audit','audit-saved-graph'].includes(action)?120000:30000);
      try {
        chrome.runtime.sendMessage({type:'DS_CHAT_EXPORT_CHECKPOINT',...ids,action,...payload,binding:{documentNonce:binding.documentNonce,operationNonce:binding.operationNonce,routeEpoch:binding.routeEpoch,accountScope:binding.accountScope}},reply=>finish(reply,chrome.runtime.lastError?.message));
      }catch(error){finish(null,error?.message);}
    });
    let result;
    // Only retry explicit preflight rejections: the worker has not opened a
    // transaction. Never retry a generic timeout/failed write blindly.
    for(let attempt=0;;attempt++){
      try{result=await send();break;}
      catch(error){
        if(attempt>=2||error.recoveryKind!=='checkpoint-route-mismatch'||!['current-route-mismatch','navigation-pending','document-unconfirmed','account-unavailable','route-changed-after-probe'].includes(error.bindingReason)||!checkpointRouteCurrent(ids,binding))throw error;
        await new Promise(r=>setTimeout(r,250*(attempt+1)));
        if(!await checkpointAccountMatches(ids,binding))throw checkpointBindingFailure(action,'account-or-route-changed');
      }
    }
    if(!checkpointRouteCurrent(ids,binding))throw checkpointBindingFailure(action,'route-changed');
    // An IDB transaction may complete after navigation. It belongs to the
    // original scoped job; never consume a stale response on the new page.
    if(!await checkpointAccountMatches(ids,binding))throw checkpointBindingFailure(action,'account-or-route-changed');
    return result;
  }
  function exportSessionSummary(status) {
    const t=status?.currentSessionTimings;
    if(!t)return '';
    const original=Number.isFinite(status.originalRetrievalMs)?formatExportDuration(status.originalRetrievalMs):'not separately recorded in this capture';
    return `Original retrieval: ${original} · ${Number(t.cachedMessagesReused||0).toLocaleString()} cached rows reused · ${Number(t.newlyRetrievedMessages||0).toLocaleString()} new rows · Current verification: ${formatExportDuration(t.currentVerificationMs||0)} · Current retrieval: ${formatExportDuration(t.currentRetrievalMs||0)}${t.currentRestoreMs?` · Local restoration: ${formatExportDuration(t.currentRestoreMs)}`:''}.`;
  }
  function exportProgressText(p) {
    const reported = p.expectedCount ? ` / ${p.expectedCount.toLocaleString()} reported` : ' · native count unavailable';
    const percent = p.phase==='recovery' ? (p.expectedCount?' (advisory; checking chain)':' · checking chain') : p.expectedCount ? ` · ${Math.min(100,100*p.rawUniqueCount/p.expectedCount).toFixed(1)}%${p.rawUniqueCount >= p.expectedCount ? ' (checking end)' : ''}` : '';
    const eta = p.etaMs > 0 ? ` · ETA ~${formatExportDuration(p.etaMs)}` : '';
    const speed = p.speed > 0 ? ` · ${p.speed.toFixed(0)} messages/s` : '';
    const checkpoint = p.checkpointAt ? ` · saved ${new Date(p.checkpointAt).toLocaleTimeString()}` : '';
    const lastRequest = p.lastRequestAt ? ` · last response ${new Date(p.lastRequestAt).toLocaleTimeString()}` : '';
    return `${p.phaseLabel || 'Fetching'} · ${Number(p.rawUniqueCount || 0).toLocaleString()} unique${reported}${percent} · ${p.pages || 0} pages · ${formatExportDuration(p.currentRunMs ?? p.elapsedMs)} this run${speed}${eta} · ${p.retries || 0} retries · ${p.authRefreshes || 0} auth refreshes${lastRequest}${checkpoint}`;
  }
  function exportProgressPanel(lock) {
    const panel = document.createElement('div');
    panel.id = 'ds-chat-export-progress';
    panel.style.cssText = 'position:fixed;z-index:2147483646;bottom:12px;right:12px;width:min(510px,calc(100vw - 24px));box-sizing:border-box;background:#17191e;color:#f0f0f0;border:1px solid #505965;padding:12px;border-radius:10px;font:13px/1.5 system-ui;box-shadow:0 4px 20px #0008';
    const title = document.createElement('strong'); title.textContent = 'Chat Export — local checkpoint';
    const status = document.createElement('div'); status.setAttribute('role','status'); status.textContent = 'Preparing authenticated export…';
    const actions = document.createElement('div'); actions.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
    const pause = makeExportButton('ds-export-pause','Pause');
    const partial = makeExportButton('ds-export-partial','Save partial export');
    const cancel = makeExportButton('ds-export-stop','Cancel fetching');
    for (const [button,reason] of [[pause,'paused'],[partial,'partial-requested'],[cancel,'cancelled']]) {
      button.addEventListener('click',()=>{
        lock.stopReason=reason;
        status.textContent='Stopping after the current page is safely saved…';
        for(const child of actions.children) child.disabled=true;
      }); actions.append(button);
    }
    panel.append(title,status,actions); document.getElementById(panel.id)?.remove(); document.documentElement.append(panel);
    return {update:p=>{if(!lock.stopReason) status.textContent=exportProgressText(p);},close:()=>panel.remove()};
  }
  function mobileExportPreparationPanel(lock) {
    const panel = document.createElement('div');
    panel.id = 'ds-chat-export-progress';
    DS.markQolOwned?.(panel, 'chat-export');
    panel.style.cssText='position:fixed;z-index:2147483646;bottom:12px;right:12px;width:min(480px,calc(100vw - 24px));box-sizing:border-box;background:#17191e;color:#f0f0f0;border:1px solid #505965;padding:12px;border-radius:10px;font:13px/1.5 system-ui;box-shadow:0 4px 20px #0008';
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Preparing chat export');
    const title=document.createElement('strong');title.textContent='Chat export';
    const status=document.createElement('div');status.setAttribute('role','status');status.textContent='Fetching chat history…';
    const note=document.createElement('div');note.textContent='The export window opens when history is ready. Page loading is available as a slower alternative.';
    const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
    const cancel=makeExportButton('ds-export-mobile-cancel','Cancel');
    const native=makeExportButton('ds-export-mobile-native','Use page loading instead');
    for(const b of [cancel,native]) b.style.cssText='background:#39445b;color:#fff;border:1px solid #677287;border-radius:7px;padding:8px 10px;font:inherit';
    function stop(page){
      if(lock.cancelled)return;
      lock.mobilePageRequested=page;lock.cancelled=true;
      cancel.disabled=native.disabled=true;
      status.textContent=page?'Stopping API fetch before opening page-loading options…':'Cancelling after the current request…';
    }
    cancel.addEventListener('click',()=>stop(false));native.addEventListener('click',()=>stop(true));
    actions.append(cancel,native);panel.append(title,status,note,actions);
    document.getElementById(panel.id)?.remove();document.documentElement.append(panel);
    return {update:text=>{if(!lock.cancelled&&panel.isConnected&&status.textContent!==text)status.textContent=text;},close:()=>panel.remove()};
  }
  function exportMessageAllowed(message, settings) {
    return settings.chatExportIncludeOocDirectives === true || ['user','human','bot','assistant','character'].includes(message.role);
  }
  // num_messages is a native reported counter, not an active-chain length.
  // A discrepancy is diagnostic only. A counter changing DURING capture still
  // indicates a potentially moving snapshot, as do changed head IDs.
  function checkpointExportVerification(job) {
    const terminal = ['api-exhausted','api-chain-start'].includes(job.reason);
    const n=Number(job.rawUniqueCount);
    const difference = job.expectedCount > 0 ? job.expectedCount-n : null;
    const chainCoverage=Number.isSafeInteger(n) && n>0 && Number(job.linksChecked||0)===n-1 && (n>1||job.reason==='api-chain-start'||job.rootEvidence==='saved-root-matched');
    const dangling=!!job.lastExpectedPrev;
    const mountedConflict=Number(job.mountedEvidence?.missing||0)>0||job.mountedEvidence?.orderMatches===false;
    const graph=job.savedGraphAudit;
    const graphCurrent=graph?.schemaVersion===2&&graph.jobId===job.jobId&&graph.revision===job.revision;
    const graphVerified=graphCurrent&&graph.graphVerified===true&&graph.rawCountMatches===true&&graph.structuralIssues===0&&graph.distinctSavedIds===n&&graph.verifiedActiveChainLength+graph.offBranchCount===n;
    const stable=terminal&&!job.countChanged&&!job.headChanged&&!job.missingRawIds&&!job.duplicateRawRows&&!job.incrementalSnapshot&&!mountedConflict&&!job.checkpointWriteUnconfirmed&&!job.previousRecoveryBackup&&!job.cancelled;
    const complete = stable && (graphCurrent?graphVerified:chainCoverage&&!dangling&&!job.chainBreaks);
    const rootEvidence=job.rootEvidence||(job.reason==='api-chain-start'?'explicit-root':job.reason==='api-exhausted'?(job.automaticRefresh?'saved-root-matched':'endpoint-exhausted'):'unverified');
    let completeness = 'pagination-unverified';
    if (terminal) {
      if (complete) completeness = graphVerified ? 'saved-branch-graph-verified' : difference===0 ? (job.reason==='api-chain-start'?'chain-start-count-consistent':'endpoint-exhausted-count-consistent') : 'active-chain-verified-native-count-advisory';
      else if (job.incrementalSnapshot) completeness = 'incremental-snapshot-unverified';
      else if (graphCurrent&&!graphVerified||job.chainBreaks||dangling||mountedConflict||job.missingRawIds||job.duplicateRawRows) completeness = 'active-chain-conflict-unverified';
      else if (job.countChanged||job.headChanged) completeness = 'snapshot-changed-unverified';
      else completeness = 'endpoint-ended-unverified';
    }
    return {complete,completeness,rawCountDifference:difference,terminal,
      verificationEvidence:{pagination:terminal?'terminal':'interrupted',nativeCount:difference===null?'unavailable':difference===0?'agrees':difference<0?'extra-api-rows':'fewer-api-rows',nativeCountPolicy:'advisory-not-active-chain-length',scope:graphCurrent?'saved-raw-graph':'active-api-chain',root:graphVerified?(graph.endpointRootInferred?'endpoint-exhausted-oldest-row':'explicit-root'):rootEvidence,chain:graphCurrent?(graphVerified?'head-to-root-graph-verified':'graph-unverified'):job.chainBreaks||dangling?'contradictions':chainCoverage?'all-adjacent-links-checked':job.linksChecked?'partial-link-evidence':'no-link-evidence',nativeCountChanged:!!job.countChanged,headChanged:!!job.headChanged,incrementalSnapshot:!!job.incrementalSnapshot,mounted:job.mountedEvidence||{status:'not-checked'}}};
  }
  // Compare native mounted IDs, not the UI's reported message count or text
  // rendering. Only use the exact native message list on the same saved route.
  // Raw IDs include intentionally filtered OOC/directive rows.
  function compareMountedExportIds(rawIds,mountedIds) {
    const unique=[...new Set(mountedIds)];
    if (!unique.length) return {status:'not-checked'};
    const missing=unique.filter(id=>!rawIds.has(id)).length;
    const wanted=new Set(unique);
    const actual=[]; for(const id of rawIds)if(wanted.has(id))actual.push(id); actual.reverse();
    const orderMatches=!missing&&actual.length===unique.length&&actual.every((id,i)=>id===unique[i]);
    return {status:missing||!orderMatches?'conflict':'matched',checked:unique.length,missing,orderMatches};
  }
  function mountedExportIds(ids) {
    if(!exportSameChat(ids))return [];
    const lists=document.querySelectorAll('[data-testid="ChatMessageList"]');
    if(lists.length!==1)return [];
    return [...new Set([...lists[0].querySelectorAll('[data-testid="ChatMessageItem"][id^="message-"]')].map(el=>el.id.slice(8)).filter(id=>EXPORT_UUID.test(id)))];
  }
  function mountedExportEvidence(rawIds,ids,expected) {
    if(rawIds.size!==expected||!rawIds.size)return {status:'not-checked'};
    return compareMountedExportIds(rawIds,mountedExportIds(ids));
  }
  async function savedMountedEvidence(ids,status){
    const mounted=mountedExportIds(ids),wanted=new Set(mounted),matched=new Set();
    if(!mounted.length)return {status:'not-checked'};
    for(const page of checkpointPageOrder(status,true)){
      const {page:record}=await exportCheckpointCall(ids,'page',{jobId:status.jobId,page,idsOnly:true});
      if(!Array.isArray(record.rawIds))throw Error('Saved ID evidence unavailable.');
      for(const id of record.rawIds)if(wanted.has(id))matched.add(id);
      if(matched.size===wanted.size)break;
    }
    // A moving mounted window is not evidence of a missing branch.
    if(JSON.stringify(mounted)!==JSON.stringify(mountedExportIds(ids)))return {status:'not-checked'};
    return compareMountedExportIds(matched,mounted);
  }
  const exportMountedConflict=e=>e?.status==='conflict'||Number(e?.missing||0)>0||e?.orderMatches===false;
  const EXPORT_BRANCH_MAX_PAGES=25, EXPORT_BRANCH_MAX_BYTES=8*1024*1024;
  // Page ranges are stored in chronological segment order. Within each segment
  // the API still supplies newest-first pages. Existing v1 captures need no migration.
  function checkpointSegments(status) {
    const segments=status.pageSegments|| (status.pages?[{first:1,last:status.pages}]:[]);
    let next=1;
    for(const range of segments){
      if(!Number.isSafeInteger(range.first)||!Number.isSafeInteger(range.last)||range.first!==next||range.last<range.first)throw Error('Invalid saved page ordering. Capture retained.');
      next=range.last+1;
    }
    if(next!==status.pages+1)throw Error('Saved page ranges do not cover the capture.');
    return segments;
  }
  function* checkpointPageOrder(status, newestFirst=false){
    const ranges=checkpointSegments(status);
    if(newestFirst){for(let s=ranges.length-1;s>=0;s--)for(let i=ranges[s].first;i<=ranges[s].last;i++)yield i;}
    else{for(const range of ranges)for(let i=range.last;i>=range.first;i--)yield i;}
  }
  // Local evidence audit, not an API scan. No chat content or message IDs leave
  // the report. Raw row numbers are one-based, including rows excluded by export filters.
  async function auditSavedGraph(status,onProgress=()=>{}){
    const ids=status.checkpointIds, mounted=mountedExportIds(ids);
    const diag=DS.diagOperationStart?.('chat-export','saved-chain-audit',{jobId:status.jobId});
    onProgress(`Checking saved message branches locally · ${Number(status.pages||0).toLocaleString()} pages · no history requests`);
    try{
      const result=await exportCheckpointCall(ids,'audit-saved-graph',{jobId:status.jobId,revision:status.revision,mountedIds:mounted});
      const latest=(await exportCheckpointCall(ids,'get')).job;
      if(!exportSameChat(ids)||latest?.jobId!==status.jobId||latest.revision!==status.revision||JSON.stringify(mounted)!==JSON.stringify(mountedExportIds(ids)))throw Error('Saved capture or mounted conversation changed during audit. Retry when the chat is idle.');
      const report={...result.report,jobId:status.jobId,revision:status.revision};
      if(report.schemaVersion!==2)throw Error('Invalid saved graph audit response.');
      const off=result.offBranchIds;
      if(off!==null&&(!Array.isArray(off)||off.length!==report.offBranchCount||new Set(off).size!==off.length||off.some(id=>typeof id!=='string'||!id)))throw Error('Invalid off-branch identity evidence.');
      DS.diagOperationEnd?.(diag,{outcome:report.graphVerified?'graph-verified':'graph-unverified',counts:{scanned:report.distinctSavedIds,changed:report.verifiedActiveChainLength,errors:report.structuralIssues},meta:{...report,examples:undefined}});
      return {report,offBranchIds:off};
    }catch(error){DS.diagOperationEnd?.(diag,{outcome:'graph-audit-unavailable',counts:{errors:1}});throw error;}
  }
  function graphAuditStatus(status,result){
    const graph=result.report;
    const next={...status,savedGraphAudit:graph,savedChainAudit:graph,branchOffIds:result.offBranchIds};
    Object.assign(next,checkpointExportVerification(next));
    // Never present an earlier backup as the current conversation.
    if(status.previousRecoveryBackup){next.complete=false;next.completeness='previous-snapshot-not-currently-verified';}
    return next;
  }
  function branchLabelRows(rows,status){
    const g=status?.savedGraphAudit;
    if(!g?.graphVerified||g.jobId!==status.jobId||g.revision!==status.revision||!Array.isArray(status.branchOffIds)||!g.offBranchCount)return rows;
    const off=new Set(status.branchOffIds);
    return rows.map(m=>({...m,branchMembership:off.has(m.id)?'off-branch':'active-chain'}));
  }
  function graphCountNote(status){
    const g=status?.savedGraphAudit;
    if(!g||g.jobId!==status.jobId||g.revision!==status.revision)return '';
    return `${g.distinctSavedIds.toLocaleString()} raw IDs · ${g.verifiedActiveChainLength.toLocaleString()} ${g.graphVerified?'verified active-chain':'head-reachable'} · ${g.offBranchCount.toLocaleString()} ${g.graphVerified?'off-branch (retained in backup)':'other rows (membership unverified)'}${g.inheritedPrefixCandidate?' · possible inherited history from a copied chat; predecessor IDs unresolved':''}${g.graphVerified?'':` · ${g.structuralIssues} structural issues`}${g.activeChainOrderMatches===false?' · raw row order differs from chain order':''}`;
  }
  async function auditCheckpointChain(status,onProgress=()=>{}){
    const ids=status.checkpointIds, started=performance.now();
    const current=(await exportCheckpointCall(ids,'get')).job;
    if(current?.jobId!==status.jobId||current.revision!==status.revision)throw Error('Saved capture changed. Reopen Export.');
    let checked=0,contradictions=0,missingEvidence=0,earlyStarts=0,duplicateSavedIds=0,ordinal=0,previous=null,cpuMs=0,readMs=0;
    const examples=[],positions=new Map();
    function compare(prev,actual){
      if(!prev||!prev.hasLink)return;
      if(!prev.expected){if(actual)earlyStarts++;return;}
      checked++;
      if(prev.expected===actual?.id)return;
      contradictions++;
      if(examples.length<20)examples.push({from:prev.position,observed:actual?.position||null,expectedId:prev.expected,reason:!actual?'nonempty-previous-link-at-api-end':prev.position.page===actual.position.page?'within-page-previous-id-mismatch':'cross-page-previous-id-mismatch'});
    }
    let pageCount=0;
    for(const page of checkpointPageOrder(status,true)){
      const readStart=performance.now();
      const {page:record}=await exportCheckpointCall(ids,'page',{jobId:status.jobId,page,idsOnly:true});
      readMs+=performance.now()-readStart;
      const t=performance.now();
      if(!Array.isArray(record.rawIds))throw Error('Saved page lacks raw ID evidence.');
      const links=new Map(record.linkEvidence||[]);
      for(let i=0;i<record.rawIds.length;i++){
        const id=String(record.rawIds[i]);
        const position={page,row:i+1,newestFirstOrdinal:++ordinal,oldestFirstRawOrdinal:status.rawUniqueCount-ordinal+1};
        const actual={id,position,hasLink:links.has(id),expected:String(links.get(id)||'').trim()};
        if(positions.has(id))duplicateSavedIds++;else positions.set(id,position);
        compare(previous,actual);
        if(!actual.hasLink)missingEvidence++;
        previous=actual;
      }
      cpuMs+=performance.now()-t;
      if(++pageCount%10===0)onProgress(`Auditing saved links · ${pageCount} / ${status.pages} pages`);
    }
    if(status.reason==='api-exhausted'||status.reason==='api-chain-start')compare(previous,null);
    const located=examples.map(({expectedId,...entry})=>{const expectedLocation=positions.get(expectedId)||null;return {...entry,expectedLocation,expectedTarget:expectedLocation?'present-in-saved-capture':'not-found-in-saved-capture',targetOrder:!expectedLocation?'unknown':expectedLocation.newestFirstOrdinal<=entry.from.newestFirstOrdinal?'same-or-newer-than-link-source':'older-than-link-source'};});
    const report={jobId:status.jobId,pages:pageCount,rawRowsChecked:ordinal,distinctSavedIds:positions.size,duplicateSavedIds,rawCountMatches:ordinal===status.rawUniqueCount,linksChecked:checked,contradictions,originalLinksChecked:status.linksChecked,originalContradictions:status.chainBreaks,missingLinkEvidence:missingEvidence,explicitStartBeforeEnd:earlyStarts,examples:located,examplesOmitted:Math.max(0,contradictions-located.length),verificationWallMs:Math.round(performance.now()-started),pageReadWallMs:Math.round(readMs),comparisonCpuMs:Math.round(cpuMs),scope:'Saved unique-ID positions are one-based, not original response offsets where duplicates were removed. No chat text or message IDs. A mismatch does not establish missing messages or its cause.'};
    const latest=(await exportCheckpointCall(ids,'get')).job;
    if(latest?.jobId!==status.jobId||latest.revision!==status.revision)throw Error('Saved capture changed during audit. Reopen Export.');
    const diag=DS.diagOperationStart?.('chat-export','saved-chain-audit',{jobId:status.jobId});
    const first=located[0];
    DS.diagOperationEnd?.(diag,{outcome:contradictions?'contradictions':'checked',counts:{scanned:checked,errors:contradictions},meta:{...report,examples:undefined,firstFromPage:first?.from.page,firstFromRow:first?.from.row,firstObservedPage:first?.observed?.page,firstObservedRow:first?.observed?.row,firstExpectedPage:first?.expectedLocation?.page,firstExpectedRow:first?.expectedLocation?.row,firstContradictionReason:first?.reason,firstExpectedTarget:first?.expectedTarget}});
    return report;
  }
  // Check actual content for the freshly observed overlap, not just IDs.
  async function savedHeadContentMatches(job, ids, rows, data, settings) {
    const wanted = new Set(rows.map(r=>String(r?.id||"").trim()));
    if(!wanted.size) return false;
    const cached=new Map(), seen=new Set();
    for(const page of checkpointPageOrder(job,true)){
      const {page:record}=await exportCheckpointCall(ids,'page',{jobId:job.jobId,page});
      if(!Array.isArray(record.rawIds)||!Array.isArray(record.messages))return false;
      for(const id of record.rawIds)if(wanted.has(id))seen.add(id);
      for(const m of record.messages)if(wanted.has(m.id))cached.set(m.id,m);
      if(seen.size===wanted.size)break;
      if(seen.size===0)return false;
    }
    if(seen.size!==wanted.size)return false;
    const live=new Map(apiHistoryMessages({...data,messages:rows},{...settings,chatExportIncludeOocDirectives:true},undefined,null,false).map(m=>[m.id,m]));
    const value=m=>m?JSON.stringify([m.id,m.optimizedText??m.text,m.role,m.createdAt,m.nativeAlternative??null,m.images||[],m.imageMetadata||[]]):null;
    return [...wanted].every(id=>value(live.get(id))===value(cached.get(id)));
  }
  // Explicit append-only update. Stage a small bounded batch and publish it in
  // one IDB transaction only after encountering the exact saved head. No prior
  // page is replaced. A rewritten or distant head requires a reviewed fresh capture.
  async function extendSavedCheckpoint(status,settings,onProgress=()=>{}, automatic=null){
    const ids=status.checkpointIds, started=performance.now();
    const current=(await exportCheckpointCall(ids,'get')).job;
    if(current?.jobId!==status.jobId||current.revision!==status.revision||!checkpointExportVerification(current).terminal)throw Error('Open a completed saved capture first.');
    const anchor=String(current.headIds?.[0]||'');
    if(!anchor)throw Error('Saved head unavailable. Capture unchanged.');
    const metrics=automatic?.metrics||{requestMs:0,networkMs:0,retries:0,authRefreshes:0}, lock=automatic?.lock||{active:true};
    const staged=[],freshIds=new Set(),seenCursors=new Set();
    let cursor='',found=false,reported=0,countChanged=false,headIds=[],expected='',checked=0,unknownLinks=0,requests=0;
    const bot=collectBotInfo()||{}, limit=current.limit||200;
    const readPrev=row=>String(row?.prev_id??row?.prevId??'').trim();
    const diag=DS.diagOperationStart?.('chat-export','api-history-append',{jobId:current.jobId});
    try{
      // This is an atomic append batch limit, not the full exporter history limit.
      // Never commit a prefix that has not reached the old head.
      for(let i=0;i<25;i++){
        if(!exportSameChat(ids))throw Error('Conversation changed. Capture unchanged.');
        if(lock.stopReason||lock.cancelled)throw Error('Append cancelled. Capture unchanged.');
        const response=i===0&&automatic?.first?{data:automatic.first}:await fetchApiHistoryPageWithRetry(ids.characterId,ids.conversationId,{limit,lastId:cursor},metrics,lock);
        requests++;
        if(!exportSameChat(ids))throw Error('Conversation changed. Capture unchanged.');
        const data=response?.data||{},rows=data.messages;
        if(!Array.isArray(rows)||!rows.length)throw Error('Saved head not reached. Capture unchanged.');
        const count=Math.max(0,Number(data.num_messages||0));
        if(i===0){reported=count;headIds=rows.slice(0,20).map(r=>String(r?.id||'').trim()).filter(Boolean);}
        else if(count&&reported&&count!==reported)countChanged=true;
        const prefix=[];
        for(const row of rows){
          const id=String(row?.id||'').trim();
          if(!id)throw Error('New history contains a row without an ID. Capture unchanged.');
          if(expected){checked++;if(expected!==id)throw Error('New history has a previous-link contradiction. Capture unchanged.');}
          else if(freshIds.size){unknownLinks++;if(automatic)throw Error('New history lacks a previous-link. Capture unchanged.');}
          if(id===anchor){
            const overlap=rows.slice(rows.indexOf(row)).filter(r=>current.headIds.includes(String(r.id)));
            if(!await savedHeadContentMatches(current,ids,overlap,data,settings))throw Error('Saved head message content changed. Use a fresh capture; prior capture retained.');
            found=true;break;
          }
          if(freshIds.has(id))throw Error('New history repeats an ID before the saved head. Capture unchanged.');
          freshIds.add(id);prefix.push(row);expected=readPrev(row);
          if(apiRowStartsConversation(row))throw Error('New history ended before the saved head. Capture unchanged.');
        }
        if(prefix.length){
          const messages=apiHistoryMessages({...data,userPersona:data.userPersona||current.persona,messages:prefix},{...settings,chatExportIncludeOocDirectives:true},bot.name,bot,false);
          staged.push({rawIds:prefix.map(r=>String(r.id).trim()),messages,cursorBefore:cursor,cursorAfter:String(prefix.at(-1).id).trim(),rawRows:prefix.length,duplicates:0,missing:0,chainBreaks:0,linksChecked:0,lastReportedCount:count,linkEvidence:prefix.filter(r=>Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId')).map(r=>[String(r.id).trim(),readPrev(r)])});
        }
        onProgress(`Checking new history · ${freshIds.size.toLocaleString()} new rows · ${requests} requests`);
        if(found)break;
        const next=String(rows.at(-1)?.id||'').trim();
        if(!next||next===cursor||seenCursors.has(next))throw Error('New history cursor loop. Capture unchanged.');
        seenCursors.add(next);cursor=next;
      }
      if(!found)throw Error('The saved head was not reached within the 25-page atomic append batch. Keep this capture or start a reviewed fresh capture.');
      if(!staged.length){const timings={cachedMessagesReused:current.rawUniqueCount,newlyRetrievedMessages:0,currentRetrievalMs:0,currentVerificationMs:Math.round(performance.now()-started),currentRunMs:Math.round(performance.now()-started)};DS.diagOperationEnd?.(diag,{outcome:'no-new-rows',counts:{scanned:0},meta:{jobId:current.jobId,requests,currentSessionTimings:timings}});return {added:0,status:{...status,currentSessionTimings:timings}};}
      if(countChanged)throw Error('Native count changed during the append. Capture unchanged; retry when the conversation is idle.');
      // Verify against all previously stored IDs, not just the head. This is
      // local storage I/O only. A regenerated branch can otherwise duplicate old IDs.
      let oldRows=0;
      const mounted=mountedExportIds(ids),wanted=new Set(mounted),matched=new Set([...freshIds].filter(id=>wanted.has(id)));
      let checkedPages=0;
      for await(const page of checkpointReadBatches({...current,checkpointIds:ids},{idsOnly:true,newestFirst:true})){
        if(!Array.isArray(page.rawIds))throw Error('Saved ID evidence unavailable. Capture unchanged.');
        for(const id of page.rawIds){if(freshIds.has(String(id)))throw Error('New rows overlap older saved history. Capture unchanged.');if(wanted.has(id))matched.add(id);oldRows++;}
        if(++checkedPages%25===0)onProgress(`Checking saved IDs · ${oldRows.toLocaleString()} / ${current.rawUniqueCount.toLocaleString()}`);
      }
      if(oldRows!==current.rawUniqueCount)throw Error('Saved ID count mismatch. Capture unchanged.');
      const mountedEvidence=JSON.stringify(mounted)===JSON.stringify(mountedExportIds(ids))?compareMountedExportIds(matched,mounted):{status:'not-checked'};
      if(exportMountedConflict(mountedEvidence))throw Error('Current mounted messages conflict with the append. Capture unchanged.');
      const addedActive=staged.reduce((n,p)=>n+p.messages.length,0),addedStandard=staged.reduce((n,p)=>n+p.messages.filter(m=>exportMessageAllowed(m,{})).length,0);
      const next={...current,currentSessionTimings:{cachedMessagesReused:current.rawUniqueCount,newlyRetrievedMessages:freshIds.size,currentRetrievalMs:Math.round(metrics.requestMs),currentVerificationMs:Math.max(0,Math.round(performance.now()-started-metrics.requestMs)),currentRunMs:Math.round(performance.now()-started),timingKind:"append verification includes local ID checks and staging"},revision:current.revision+1,pages:current.pages+staged.length,pageSegments:[...checkpointSegments(current),{first:current.pages+1,last:current.pages+staged.length}],rawUniqueCount:current.rawUniqueCount+freshIds.size,rawRowsSeen:current.rawRowsSeen+freshIds.size,allActiveCount:current.allActiveCount+addedActive,standardCount:current.standardCount+addedStandard,headIds,expectedCount:reported||0,lastReportedCount:reported||0,headChanged:false,priorHeadChanged:!!(current.priorHeadChanged||current.headChanged),countChanged:current.countChanged||countChanged,incrementalSnapshot:true,incrementalRuns:Number(current.incrementalRuns||0)+1,initialExpectedCount:current.initialExpectedCount??current.expectedCount,initialRawUniqueCount:current.initialRawUniqueCount??current.rawUniqueCount,linksChecked:current.linksChecked+checked,incrementalMissingLinks:Number(current.incrementalMissingLinks||0)+unknownLinks,checkpointAt:Date.now(),lastRequestAt:Date.now(),elapsedMs:Number(current.elapsedMs||0)+Math.round(performance.now()-started),requestMs:Number(current.requestMs||0)+Math.round(metrics.requestMs),networkMs:Number(current.networkMs||0)+Math.round(metrics.networkMs),retries:Number(current.retries||0)+metrics.retries,authRefreshes:Number(current.authRefreshes||0)+metrics.authRefreshes};
      next.mountedEvidence=mountedEvidence;
      Object.assign(next,checkpointExportVerification(next));
      if(lock.stopReason||lock.cancelled||!exportSameChat(ids))throw Error('Append cancelled. Capture unchanged.');
      const write=performance.now();
      await exportCheckpointCall(ids,'append',{job:next,appendPages:staged});
      const checkpointMs=Math.round(performance.now()-write);
      const n=settings.chatExportIncludeOocDirectives?next.allActiveCount:next.standardCount;
      const result={...next,currentSessionTimings:{...next.currentSessionTimings,currentRunMs:Math.round(performance.now()-started)},checkpoint:true,checkpointIds:ids,diskOnly:true,messages:[],messageCount:n,source:'api',filteredCount:next.rawUniqueCount-n};
      DS.diagOperationEnd?.(diag,{outcome:'appended',counts:{scanned:freshIds.size},meta:{jobId:next.jobId,requests,pages:staged.length,checkpointMs,requestMs:Math.round(metrics.requestMs),elapsedMs:Math.round(performance.now()-started),originalRetrievalMs:next.originalRetrievalMs,...result.currentSessionTimings,completeness:next.completeness}});
      return {added:freshIds.size,status:result};
    }catch(error){DS.diagOperationEnd?.(diag,{outcome:'append-not-confirmed',counts:{errors:1},meta:{jobId:current.jobId,requests,errorKind:String(error?.name||'error')}});throw error;}
  }
  function usesLegacyExport(ids) {
    // No checkpoint can safely be keyed by the bot ID alone.
    return !EXPORT_UUID.test(ids.characterId) || !EXPORT_UUID.test(ids.conversationId) || !navigator.locks?.request || !globalThis.chrome?.runtime?.id || DS.isNativeAndroidStorage?.() || DS.androidLifecycle?.managed || window.flutter_inappwebview?.callHandler || typeof window._dsRequestExport === 'function';
  }
  // Ordinary Copy/Export may finish a clean staged chain without a second
  // click. The audit is not publication authority: the recovery path must
  // still authenticate the live head, verify the endpoint/root, and commit
  // the exact stage transactionally. Leave unfinished tails and unsafe audits
  // in the existing review flow (no automatic new full retrieval).
  function canAutoFinishStagedRecovery(stage,audit,{continueRecovery=true,recoveryBoundaryOnly=false}={}) {
    const n=stage?.rawUniqueCount;
    if(!continueRecovery||recoveryBoundaryOnly||!Number.isSafeInteger(n)||n<1||
        !Number.isSafeInteger(stage.pages)||stage.pages<1||!stage.cursor||stage.lastExpectedPrev||
        audit?.auditComplete!==true||audit.baseMatches!==true||audit.canResume!==true||audit.structuralIssues!==0||
        audit.pagesRead!==stage.pages||audit.pagesExpected!==stage.pages||audit.rawRows!==n||
        audit.identityRows!==n||audit.uniqueIdentities!==n||audit.verifiedActiveChainLength!==n||
        audit.orderedVerifiedPrefix!==n||audit.verifiedLinks!==n-1||stage.linksChecked!==n-1||audit.pendingTailParent!==0) return false;
    return stage.lastHasLink===true
      ? audit.rootStatus==='explicit-root'&&audit.repairAssessment==='root-ready-for-existing-validation'&&audit.explicitRoots===1&&audit.missingLinkEvidence===0
      : stage.lastHasLink===false&&audit.rootStatus==='missing-root-evidence'&&audit.repairAssessment==='verify-end-at-saved-boundary'&&audit.explicitRoots===0&&audit.missingLinkEvidence===1;
  }
  function exportPermissionCall(action,value){
    return new Promise((resolve,reject)=>{
      let done=false;const timer=setTimeout(()=>finish(null,'Local export permission timed out.'),10000);
      function finish(result,error){if(done)return;done=true;clearTimeout(timer);if(error||!result?.ok)reject(Error(error||result?.error||'Local export permission unavailable.'));else resolve(result.state);}
      try{const ret=chrome.runtime.sendMessage({type:'DS_CHAT_EXPORT_CHECKPOINT',action,value},r=>finish(r,chrome.runtime.lastError?.message));ret?.then?.(r=>finish(r),e=>finish(null,e?.message));}catch(e){finish(null,e?.message);}
    });
  }
  async function ensureResumableExportPermission(ids){
    return navigator.locks.request('dsq-export-device-permission',async()=>{
      if(!exportSameChat(ids))throw Error('Conversation changed.');
      let state;
      try{state=await exportPermissionCall('permission-status');}
      catch(error){if(!exportSameChat(ids))throw Error('Conversation changed.');DS.setQuickStatus?.('Resumable storage unavailable; using a bounded in-memory export.');return false;}
      if(state==='unset'){
        const allow=confirm('Allow QoL to store resumable chat export captures on this device? Private conversation messages stay in this browser, are not synced or uploaded, and can be cleared in QoL Settings. This permission applies to all future chat exports on this device. Cancel uses bounded, non-resumable exports; you can change the choice in Settings at any time.');
        if(!exportSameChat(ids))throw Error('Conversation changed.');
        state=await exportPermissionCall('permission-set',allow?'granted':'denied');
      }
      return state==='granted';
    });
  }
  async function loadLegacyExportWithRecovery(args){
    const ids=chatRouteIds(),route=exportRouteKey(),epoch=exportRouteEpoch(),scope=await exportAccountScope().catch(()=>null);
    const current=()=>exportSameChat(ids)&&route===exportRouteKey()&&epoch===exportRouteEpoch()&&!args.lock?.routeInvalidated&&!args.lock?.cancelled&&!args.lock?.stopReason;
    try{const result=await loadAllMessagesViaApiLegacy(args);if(scope&&await exportAccountScope()!==scope)throw exportInterruption('conversation-changed');return result;}
    catch(error){
      if(exportHistoryFailureKind(error)!=='foreground-interrupted'||!scope||!current())throw error;
      for(let i=0;i<6;i++){
        await new Promise(r=>setTimeout(r,500));
        if(!current())throw error;
        if(DS.canStartForegroundWork?.()===false)continue;
        if(await exportAccountScope()!==scope||!current())throw error;
        try{DS.diagEvent?.('chat-export','foreground-retry',{outcome:'same-account-same-route',durable:false,attempt:1});}catch{}
        // Legacy WebView captures cannot persist cursors. Restart once;
        // never merge bodies from two native ownership epochs.
        const result=await loadAllMessagesViaApiLegacy(args);if(await exportAccountScope()!==scope||!current())throw exportInterruption('conversation-changed');return result;
      }
      throw error;
    }
  }
  async function loadAllMessagesViaApi({settings,lock=null,onProgress=null,forceNew=false,continueRecovery=true,reviewRecovery=false,recoveryBoundaryOnly=false,reviewSavedGraph=false,revalidateAll=false} = {}) {
    const ids=chatRouteIds();
    if (!hasExactExportConversation(ids)) throw Error(UNRESOLVED_EXPORT_CONVERSATION);
    if (lock?.routeInvalidated) throw Error("Conversation changed; export stopped.");
    if (usesLegacyExport(ids)) {
      return loadLegacyExportWithRecovery({settings,lock,onProgress});
    }
    if(!await ensureResumableExportPermission(ids)){
      if(reviewRecovery||recoveryBoundaryOnly||reviewSavedGraph)throw Error('Resumable storage is disabled. Enable it in QoL Settings to review saved captures.');
      return loadLegacyExportWithRecovery({settings,lock,onProgress,boundedLocal:true});
    }
    const runLock=lock || {active:true};
    return navigator.locks.request(`dsq-export:${ids.characterId}:${ids.conversationId}`,{ifAvailable:true},async owned=>{
      if(!owned) {
        const error=Error('Another tab or export operation is using this conversation. Finish or pause that export, then retry here. Saved progress is retained.');
        error.recoveryKind='export-lock-busy';
        const t=DS.diagOperationStart?.('chat-export','api-history-export',{hasConversationId:true,durable:true});
        DS.diagOperationEnd?.(t,{outcome:'lock-busy',meta:{errorKind:'export-lock-busy',pages:0,continueRecovery:!!continueRecovery}});
        throw error;
      }
      if(runLock.routeInvalidated || !exportSameChat(ids)) throw Error("Conversation changed; export stopped.");
      const panel=exportProgressPanel(runLock);
      const started=performance.now();
      const metrics={requestMs:0,networkMs:0,retries:0,authRefreshes:0};
      let checkpointMs=0, verificationMs=0, job=null, diskOnly=false, messages=[], retainedTextChars=0, rawIds=new Set(), priorElapsed=0, speedStart=performance.now(), startCount=0, lastProgressAt=0;
      let verified=false, restoreComplete=true;
      let recoveryState=null,recoveryAudit=null,autoFinishStage=null,recoveryPagesScanned=0,recoveryPagesSavedThisRun=0,recoveryRequests=0,recoveryBatches=0;
      let cachedMessagesReused=0, retrievalBase=0, retrievalStarted=started, currentVerificationMs=0,currentRestoreMs=0;
      const currentRetrievalMs=()=>retrievalStarted===null?0:Math.max(0,Math.round(performance.now()-retrievalStarted));
      const sessionTimings=(next)=>({cachedMessagesReused,newlyRetrievedMessages:Math.max(0,Number(next.rawUniqueCount||0)-cachedMessagesReused),currentVerificationMs,currentRestoreMs,currentRetrievalMs:currentRetrievalMs(),currentRunMs:Math.round(performance.now()-started)});
      const visited=new Set();
      const visibleBot=collectBotInfo()||{};
      const token=DS.diagOperationStart?.('chat-export','api-history-export',{hasConversationId:true,durable:true});
      const config={chatExportIncludeOocDirectives:settings.chatExportIncludeOocDirectives===true,chatExportDefaultFormat:settings.chatExportDefaultFormat||'text',chatExportIncludeBotInfo:!!settings.chatExportIncludeBotInfo,chatExportIncludeRulebook:!!settings.chatExportIncludeRulebook,chatExportIncludeRulebookState:!!settings.chatExportIncludeRulebookState,chatExportIncludeGenerationDetails:settings.chatExportIncludeGenerationDetails!==false,chatExportIncludeImageLinks:!!settings.chatExportIncludeImageLinks,chatExportIncludeAvatars:settings.chatExportIncludeAvatars!==false,chatExportNumberMessages:settings.chatExportNumberMessages!==false,chatExportHtmlLayout:settings.chatExportHtmlLayout||'bubbles'};
      const routeGuard=()=>{const binding=exportBindings.get(ids);if(!exportSameChat(ids)||binding&&!checkpointRouteCurrent(ids,binding))throw Error('Conversation changed; checkpoint kept.');};
      const elapsed=()=>priorElapsed+Math.round(performance.now()-started);
      const activeCount=()=>job ? (settings.chatExportIncludeOocDirectives ? job.allActiveCount : job.standardCount) : 0;
      function emit(phaseLabel, force=false) {
        if(!job) return;
        const speed=(job.rawUniqueCount-startCount)/Math.max(.001,(performance.now()-speedStart)/1000);
        const etaMs=speed>0&&job.expectedCount>job.rawUniqueCount ? Math.round((job.expectedCount-job.rawUniqueCount)*1000/speed):0;
        const p={source:'api',phase:'fetched',phaseLabel,count:activeCount(),rawUniqueCount:job.rawUniqueCount,expectedCount:job.expectedCount,pages:job.pages,retries:job.retries||0,authRefreshes:job.authRefreshes||0,elapsedMs:elapsed(),currentRunMs:Math.round(performance.now()-started),etaMs,speed,checkpointAt:job.checkpointAt,lastRequestAt:job.lastRequestAt,limit:job.limit};
        touchExportActivity(runLock);panel.update(p);onProgress?.(p);
        if(force||performance.now()-lastProgressAt>=5000){
          lastProgressAt=performance.now();
          const t=DS.diagOperationStart?.('chat-export','api-history-progress',{jobId:job.jobId});
          DS.diagOperationEnd?.(t,{outcome:phaseLabel,counts:{scanned:job.rawUniqueCount,changed:activeCount()},meta:{jobId:job.jobId,pages:job.pages,expectedCount:job.expectedCount,duplicateRawRows:job.duplicateRawRows,filteredCount:job.rawUniqueCount-activeCount(),elapsedMs:p.elapsedMs,etaMs,requestMs:Math.round(metrics.requestMs),checkpointMs:Math.round(checkpointMs),retries:p.retries,authRefreshes:p.authRefreshes}});
        }
      }
      async function commit(next,page=null) {
        routeGuard();const t=performance.now();
        const {savedGraphAudit:unusedGraph,savedChainAudit:unusedAudit,branchOffIds:unusedBranches,...storedNext}=next;
        const saved={...storedNext,revision:(job?.revision||0)+1,elapsedMs:elapsed(),requestMs:(job?.baseRequestMs||0)+Math.round(metrics.requestMs),networkMs:(job?.baseNetworkMs||0)+Math.round(metrics.networkMs),retries:(job?.baseRetries||0)+metrics.retries,paginationRetries:(job?.basePaginationRetries||0)+Number(metrics.paginationRetries||0),authRefreshes:(job?.baseAuthRefreshes||0)+metrics.authRefreshes,checkpointAt:Date.now(),checkpointMs:(job?.baseCheckpointMs||0)+Math.round(checkpointMs),chainVerificationCpuMs:(job?.baseVerificationMs||0)+Math.round(verificationMs),options:config};
        const timing=sessionTimings(next);
        saved.currentSessionTimings=timing;
        saved.retrievalElapsedMs=Number.isFinite(retrievalBase)?retrievalBase+timing.currentRetrievalMs:null;
        // Existing terminal captures predate split timings; their cumulative
        // elapsedMs may already include reopens. Never invent an original time.
        saved.originalRetrievalMs=next.originalRetrievalMs??(checkpointExportVerification(next).terminal&&Number.isFinite(saved.retrievalElapsedMs)?saved.retrievalElapsedMs:null);
        await exportCheckpointCall(ids,'commit',{job:saved,page});
        checkpointMs+=performance.now()-t;job=saved;
      }
      function setDiskMode(n,expected=job?.expectedCount){if(!diskOnly&&exportNeedsDisk(n,expected,retainedTextChars)){diskOnly=true;messages=[];retainedTextChars=0;}}
      function rememberPage(page){
        for(const id of page.rawIds)rawIds.add(id);
        if(page.cursorBefore)visited.add(page.cursorBefore);
        if(!diskOnly)for(const m of checkpointRowsWithParents(page))if(exportMessageAllowed(m,settings)){
          retainedTextChars+=String(m.text||'').length;
          setDiskMode(rawIds.size);
          if(diskOnly)break;
          messages.push(groupExportRow(m,visibleBot.type==='group'?groupSpeakerEvidence(visibleBot):null));
        }
      }
      function buildPage(data,cursorBefore,seen=rawIds,prior=job){
        const rows=Array.isArray(data?.messages)?data.messages:null;
        if(!rows)throw Error('History API returned an invalid messages collection.');
        const newIds=new Set();let duplicates=0,missing=0,chainBreaks=0,linksChecked=0;
        const fresh=[];
        for(const row of rows){
          const id=String(row?.id||'').trim();
          if(!id){missing++;continue;}
          if(seen.has(id)||newIds.has(id)){duplicates++;continue;}
          newIds.add(id);fresh.push(row);
        }
        const verifyStart=performance.now();
        // Only count contradictions when an explicit previous-message field exists.
        // API overlaps or omitted links do not prove a broken chain.
        for(let i=0;i+1<fresh.length;i++){
          const row=fresh[i],prev=row.prev_id??row.prevId;
          if(prev!=null&&String(prev).trim()){linksChecked++;if(String(prev).trim()!==String(fresh[i+1]?.id||'').trim())chainBreaks++;}
          else if(apiRowStartsConversation(row))chainBreaks++;
        }
        const oldest=fresh.at(-1)||null;
        const prevOf=row=>String(row?.prev_id??row?.prevId??'').trim();
        if(prior?.lastExpectedPrev&&fresh.length){linksChecked++;if(prior.lastExpectedPrev!==String(fresh[0].id))chainBreaks++;}
        if(prior?.lastExpectedPrev&&!rows.length){linksChecked++;chainBreaks++;}
        verificationMs+=performance.now()-verifyStart;
        const parsed=apiHistoryMessages({...data,userPersona:data?.userPersona||prior?.persona,messages:fresh},{...settings,chatExportIncludeOocDirectives:true},visibleBot.name,visibleBot,false);
        return {rawIds:[...newIds],messages:parsed,cursorBefore,rawRows:rows.length,duplicates,missing,chainBreaks,linksChecked,lastExpectedPrev:prevOf(oldest),headIds:rows.slice(0,20).map(r=>String(r?.id||'')).filter(Boolean),oldest:rows.at(-1)||null,linkEvidence:fresh.filter(r=>explicitApiParent(r)!==undefined).map(r=>[String(r.id),explicitApiParent(r)||''])};
      }
      async function fetchPage(cursor,limit){
        routeGuard();
        const response=await fetchApiHistoryPageWithRetry(ids.characterId,ids.conversationId,{limit,lastId:cursor},metrics,runLock);
        routeGuard();return response?.data||{};
      }
      async function ingest(data,cursor,limit){
        const page=buildPage(data,cursor);
        const reported=Math.max(0,Number(data?.num_messages||0));
        const old=job;
        const base=old||{jobId:crypto.randomUUID(),revision:0,pages:0,rawUniqueCount:0,rawRowsSeen:0,duplicateRawRows:0,missingRawIds:0,allActiveCount:0,standardCount:0,chainBreaks:0,linksChecked:0,headIds:page.headIds,expectedCount:reported,persona:data.userPersona?{name:data.userPersona.name,avatar_url:data.userPersona.avatar_url||data.userPersona.avatarUrl}:null,countChanged:false,headChanged:false,baseRequestMs:0,baseNetworkMs:0,baseRetries:0,baseAuthRefreshes:0};
        const reachedStart=page.rawIds.length>0&&apiRowStartsConversation(page.oldest);
        const nextCursor=reachedStart?'':String(page.oldest?.id||'').trim();
        let reason='fetching';
        if(!page.rawRows) reason='api-exhausted';
        else if(reachedStart)reason='api-chain-start';
        else if(!page.rawIds.length)reason='api-no-progress';
        else if(!nextCursor||nextCursor===cursor||visited.has(nextCursor))reason='api-cursor-loop';
        const countChanged=base.countChanged||!!(reported&&base.expectedCount&&reported!==base.expectedCount);
        const next={...base,limit,pages:base.pages+(page.rawRows?1:0),cursor:reason==='fetching'?nextCursor:(reason==='api-exhausted'||reason==='api-chain-start'?'':cursor),reason,expectedCount:base.expectedCount||reported,lastReportedCount:reported||base.lastReportedCount||base.expectedCount,countChanged,rawUniqueCount:base.rawUniqueCount+page.rawIds.length,rawRowsSeen:base.rawRowsSeen+page.rawRows,duplicateRawRows:base.duplicateRawRows+page.duplicates,missingRawIds:base.missingRawIds+page.missing,chainBreaks:base.chainBreaks+page.chainBreaks,linksChecked:base.linksChecked+page.linksChecked,lastExpectedPrev:page.rawIds.length?page.lastExpectedPrev:base.lastExpectedPrev,allActiveCount:base.allActiveCount+page.messages.length,standardCount:base.standardCount+page.messages.filter(m=>exportMessageAllowed(m,{})).length,lastRequestAt:Date.now()};
        // Avoid committing an empty repeated/stalled page with a cursor that cannot advance.
        const hasPage=page.rawRows>0;
        const record=hasPage?{rawIds:page.rawIds,messages:page.messages,cursorBefore:cursor,cursorAfter:nextCursor,rawRows:page.rawRows,duplicates:page.duplicates,missing:page.missing,chainBreaks:page.chainBreaks,linksChecked:page.linksChecked,lastReportedCount:reported,linkEvidence:page.linkEvidence}:null;
        await commit({...next,...checkpointExportVerification(next)},record);
        setDiskMode(job.rawUniqueCount,job.expectedCount);
        if(record)rememberPage(record);
        emit(reason==='fetching'?'Fetching':'Verifying history');
      }
      // A short native response can contain siblings from regeneration. Check
      // the endpoint and the entire head again, then let the worker validate
      // all parent paths and publish atomically. Never drop a sibling merely
      // to make the adjacent list look linear.
      async function replaceShortGraph(stored,first,limit){
        if(!stored||stored.rawUniqueCount>10000||!first.messages.length||first.messages.length>10000)return false;
        const guard=()=>{routeGuard();if(runLock.stopReason||runLock.cancelled||DS.canStartForegroundWork?.()===false)throw Error('Fresh capture stopped; previous capture retained.');};
        const page=buildPage(first,'',new Set(),{lastExpectedPrev:'',persona:stored.persona});
        if(page.missing||page.duplicates||page.lastExpectedPrev||!page.rawIds.length)return false;
        if(first.messages.some(r=>explicitApiParent(r)===undefined&&(Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId'))))throw Error('Conflicting predecessor fields; previous capture retained.');
        // Missing or ambiguous parents are left for the worker graph audit.
        // A missing oldest parent alone is permitted after endpoint exhaustion.
        const oldest=page.rawIds.at(-1),explicitRoot=apiRowStartsConversation(page.oldest);
        const reported=Math.max(0,Number(first.num_messages||0));
        const signature=d=>JSON.stringify([Number(d.num_messages||0),d.messages.map(r=>[String(r?.id||'').trim(),explicitApiParent(r),Object.hasOwn(r||{},'prev_id'),Object.hasOwn(r||{},'prevId')])]);
        guard();panel.update({phaseLabel:'Checking fresh history end',count:page.rawIds.length,rawUniqueCount:page.rawIds.length,pages:1,elapsedMs:elapsed()});
        const end=await fetchPage(oldest,limit);guard();
        if(!Array.isArray(end.messages)||end.messages.length||reported&&Number(end.num_messages||0)&&Number(end.num_messages)!==reported)return false;
        const head=await fetchPage('',limit);guard();
        if(!Array.isArray(head.messages)||signature(head)!==signature(first))throw Error('Conversation changed during fresh capture; previous capture retained.');
        // Use the last authenticated response so same-ID edits cannot reuse
        // older message bodies from the first read.
        if(head.messages.some(r=>explicitApiParent(r)===undefined&&(Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId'))))throw Error('Conflicting predecessor fields; previous capture retained.');
        const confirmed=buildPage(head,'',new Set(),{lastExpectedPrev:'',persona:stored.persona});
        const record={rawIds:confirmed.rawIds,messages:confirmed.messages,cursorBefore:'',cursorAfter:oldest,rawRows:confirmed.rawRows,duplicates:confirmed.duplicates,missing:confirmed.missing,chainBreaks:confirmed.chainBreaks,linksChecked:confirmed.linksChecked,lastReportedCount:reported,linkEvidence:confirmed.linkEvidence};
        const next={jobId:crypto.randomUUID(),revision:stored.revision+1,pages:1,limit,cursor:'',reason:explicitRoot?'api-chain-start':'api-exhausted',rootEvidence:explicitRoot?'explicit-root':'endpoint-exhausted',expectedCount:reported,lastReportedCount:reported,rawUniqueCount:record.rawIds.length,rawRowsSeen:record.rawRows,duplicateRawRows:0,missingRawIds:0,chainBreaks:record.chainBreaks,linksChecked:record.linksChecked,lastExpectedPrev:'',headIds:confirmed.headIds,persona:head.userPersona?{name:head.userPersona.name,avatar_url:head.userPersona.avatar_url||head.userPersona.avatarUrl}:null,countChanged:false,headChanged:false,allActiveCount:record.messages.length,standardCount:record.messages.filter(m=>exportMessageAllowed(m,{})).length,options:config,elapsedMs:Math.round(performance.now()-started),requestMs:Math.round(metrics.requestMs),networkMs:Math.round(metrics.networkMs),retries:metrics.retries,authRefreshes:metrics.authRefreshes,lastRequestAt:Date.now()};
        guard();const mounted=mountedExportIds(ids);
        const result=await exportCheckpointCall(ids,'replace-short-graph',{jobId:stored.jobId,revision:stored.revision,job:next,page:record,mountedIds:mounted});
        routeGuard();
        if(!result.job||result.job.jobId!==next.jobId||result.report?.graphVerified!==true)throw Error('Fresh capture confirmation unavailable; reopen Export.');
        job=graphAuditStatus(result.job,{report:{...result.report,jobId:next.jobId,revision:next.revision},offBranchIds:result.offBranchIds});
        verified=true;restoreComplete=true;diskOnly=true;messages=[];rawIds=new Set();retrievalStarted=null;
        job.currentSessionTimings={cachedMessagesReused:0,newlyRetrievedMessages:next.rawUniqueCount,currentRetrievalMs:Math.round(metrics.requestMs),currentVerificationMs:Math.max(0,Math.round(performance.now()-started-metrics.requestMs)),currentRestoreMs:0,currentRunMs:Math.round(performance.now()-started)};
        recoveryState=null;emit('Fresh history verified',true);return true;
      }
      // Recovery is a separate durable, unpublished scan. Normal Export continues
      // across 25-page/8-MiB batches after authenticated head and revision checks.
      // Advanced can explicitly request a single bounded batch.
      // The old snapshot remains current until the fresh chain is verified.
      async function recoverBranch(stored,first,limit){
        const stageStarted=performance.now(),seen=new Set();let lastRecoveryProgressAt=0;
        const prior={jobId:stored.jobId,revision:stored.revision};
        let stage=null,bytes=0,batchPages=0,initialRows=0,repairEpisodes=0;
        const headOverlap=first.messages.findIndex(row=>String(row?.id||'')===stored.headIds?.[0]);
        const guard=()=>{routeGuard();if(runLock.stopReason||runLock.cancelled||DS.canStartForegroundWork?.()===false){const e=Error('Recovery paused; previous capture retained.');e.recoveryKind='branch-recovery-paused';throw e;}};
        const readHead=data=>{
          if(!Array.isArray(data?.messages))throw Error('Invalid recovery history page.');
          const firstIds=data.messages.map(r=>String(r?.id||'').trim());
          const headLinks=data.messages.map(r=>Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId')?String(r.prev_id??r.prevId??'').trim():null);
          const expectedCount=Math.max(0,Number(data.num_messages||0));
          return {firstIds,headLinks,expectedCount};
        };
        const rememberState=(extra={})=>{
          recoveryState={priorPages:stored.pages,priorRows:stored.rawUniqueCount,savedPages:stage?.pages||0,savedRows:stage?.rawUniqueCount||0,scannedPages:recoveryPagesScanned,pagesSavedThisRun:recoveryPagesSavedThisRun,requests:recoveryRequests,batches:recoveryBatches,resumable:!!stage,audit:recoveryAudit,...extra};
          return recoveryState;
        };
        const stop=(kind,message,phase='recovery-validation',details={})=>{
          if(kind==='branch-recovery-link-conflict'){
            const t=DS.diagOperationStart?.('chat-export','staged-chain-failure');
            DS.diagOperationEnd?.(t,{outcome:phase,meta:{failurePhase:phase,savedPages:stage?.pages||0,savedRows:stage?.rawUniqueCount||0,expectedParentPresent:!!stage?.lastExpectedPrev,tailHasLink:!!stage?.lastHasLink,...details}});
          }
          const e=Error(message);e.recoveryKind=kind;throw e;
        };
        const fetchRecovery=async(cursor,size=limit)=>{guard();recoveryRequests++;const data=await fetchPage(cursor,size);guard();return data;};
        const assertHead=data=>{
          const head=readHead(data);
          if(JSON.stringify(head.firstIds)!==JSON.stringify(stage.firstIds)||JSON.stringify(head.headLinks)!==JSON.stringify(stage.headLinks)||head.expectedCount&&stage.lastReportedCount&&head.expectedCount!==stage.lastReportedCount)stop('branch-recovery-head-changed','Conversation changed during recovery. Pause new messages and retry; previous capture retained.');
        };
        const nextBatch=async(kind,message)=>{
          if(!continueRecovery)stop(kind,message);
          guard();progress('Recovery batch saved — checking current head');
          await DS.sleep?.(0);guard();
          // Never blindly retry a failed write or restart a moving head in the
          // same run. Re-read the exact committed stage before advancing.
          const saved=(await exportCheckpointCall(ids,'recovery-get',prior)).recovery;
          if(!saved||saved.jobId!==stage.jobId||saved.revision!==stage.revision||saved.cursor!==stage.cursor||saved.pages!==stage.pages)stop('branch-recovery-stage-changed','Saved recovery changed; reopen Export. Previous capture retained.');
          assertHead(await fetchRecovery(''));
          stage=saved;bytes=0;batchPages=0;seen.clear();recoveryBatches++;
          progress('Continuing saved recovery');
        };
        const progress=(phaseLabel)=>{
          const r=rememberState({restarted:!!recoveryState?.restarted});
          const p={source:'api',phase:'recovery',phaseLabel:continueRecovery?`${phaseLabel} · batch ${recoveryBatches}`:phaseLabel,count:stage?.allActiveCount||0,rawUniqueCount:r.savedRows,expectedCount:stage?.expectedCount||0,pages:r.savedPages,currentRunMs:Math.round(performance.now()-started),elapsedMs:elapsed(),checkpointAt:stage?.checkpointAt,retries:metrics.retries,authRefreshes:metrics.authRefreshes};
          touchExportActivity(runLock);panel.update(p);onProgress?.(p);
          if(phaseLabel==='Recovering updated conversation'&&performance.now()-lastRecoveryProgressAt<5000)return;
          lastRecoveryProgressAt=performance.now();
          const t=DS.diagOperationStart?.('chat-export','api-history-progress',{jobId:stored.jobId});
          DS.diagOperationEnd?.(t,{outcome:phaseLabel,counts:{scanned:r.savedRows,changed:r.pagesSavedThisRun},meta:{pages:r.savedPages,recoveryPagesScanned:r.scannedPages,recoveryPagesSaved:r.savedPages,recoveryPagesThisRun:r.pagesSavedThisRun,recoveryRowsSaved:r.savedRows,recoveryRequests:r.requests,priorPages:r.priorPages,recoveryBatches,previousReason:stored.reason,previousRawRows:stored.rawUniqueCount,previousComplete:!!stored.complete,previousChainBreaks:Number(stored.chainBreaks||0),previousHeadChanged:!!stored.headChanged,previousCountChanged:!!stored.countChanged,previousHeadOverlap:headOverlap,elapsedMs:p.currentRunMs}});
        };
        try{
          guard();recoveryRequests++; // first authenticated head response, already fetched by caller
          const head=readHead(first);
          if(!head.firstIds.length)stop('branch-recovery-head-unavailable','Fresh history has no head; previous saved capture retained.');
          stage=(await exportCheckpointCall(ids,'recovery-get',prior)).recovery;
          if(autoFinishStage&&(!stage||stage.jobId!==autoFinishStage.jobId||stage.revision!==autoFinishStage.revision||stage.cursor!==autoFinishStage.cursor||stage.pages!==autoFinishStage.pages))stop('branch-recovery-stage-changed','Saved recovery changed after the local audit. Reopen Export; both captures retained.');
          let obsolete=false;
          if(stage&&stage.pages){
            if(stage.limit!==limit)stop('branch-recovery-head-changed','Recovery page size changed; both saved captures retained.');
            try{assertHead(first);}catch(error){
              // Only replace an obsolete, unpublished stage, never the active backup.
              // A second authenticated observation must agree with the new head.
              if(error.recoveryKind!=='branch-recovery-head-changed'||!continueRecovery||autoFinishStage||stored.complete!==true||!checkpointExportVerification(stored).complete)throw error;
              const corroborated=await fetchRecovery('');
              if(JSON.stringify(readHead(corroborated))!==JSON.stringify(head))throw error;
              obsolete=true;first=corroborated;
            }
          }
          const initial=await exportCheckpointCall(ids,'recovery-begin',{...prior,...head,limit,restart:!!stage&&(!stage.pages||obsolete),obsoleteHead:obsolete,priorRecoveryId:stage?.jobId,priorRecoveryRevision:stage?.revision,persona:first.userPersona?{name:first.userPersona.name,avatar_url:first.userPersona.avatar_url||first.userPersona.avatarUrl}:null});
          stage=initial.recovery;initialRows=stage.rawUniqueCount||0;recoveryBatches++;guard();rememberState({restarted:!!initial.restarted});
          progress(initial.restarted?'History changed — new recovery stage':stage.pages?'Resuming saved branch recovery':'Preparing branch recovery');
          let explicitRoot=!!stage.pages&&stage.lastHasLink&&!stage.lastExpectedPrev;
          let terminal=explicitRoot;
          // If the first page was already saved in a prior invocation, never
          // re-fetch it as older history; resume at the exact persisted cursor.
          while(!terminal){
            if(recoveryBoundaryOnly&&recoveryPagesSavedThisRun>=1)stop('branch-recovery-page-limit','Boundary page verified and saved. Reopen Export to audit or continue; previous capture retained.');
            if(batchPages>=EXPORT_BRANCH_MAX_PAGES||!continueRecovery&&recoveryPagesScanned>=EXPORT_BRANCH_MAX_PAGES)await nextBatch('branch-recovery-page-limit','Recovery paused after its 25-page batch. Continue saved recovery; previous capture retained.');
            guard();const cursor=stage.cursor;
            let data=stage.pages?await fetchRecovery(cursor):first;
            const checkCount=d=>{const n=Math.max(0,Number(d?.num_messages||0));if(n&&stage.lastReportedCount&&n!==stage.lastReportedCount)stop('branch-recovery-head-changed','Conversation count changed during recovery. Retry when idle; previous capture retained.');return n;};
            if(!Array.isArray(data?.messages))stop('invalid-history-page','Invalid recovery history page.');
            let count=checkCount(data);
            if(!data.messages.length&&!stage.lastExpectedPrev){terminal=true;break;}
            if(autoFinishStage)stop('branch-recovery-link-conflict','History continues beyond the audited saved boundary. Review recovery before fetching more; both captures retained.','automatic-boundary-not-terminal',{responseRows:data.messages.length});
            recoveryPagesScanned++;batchPages++;
            const priorLink=stage.lastExpectedPrev;
            const makePage=d=>buildPage(d,cursor,seen,{lastExpectedPrev:priorLink,persona:stage.persona});
            const validPage=p=>p.rawIds.length&&!p.missing&&!p.duplicates&&!p.chainBreaks&&p.linksChecked===p.rawIds.length-1+(priorLink?1:0)&&(!stage.pages||!!priorLink);
            let page=makePage(data),graphRepair=false;
            // A rejected response may straddle a missing or misordered parent.
            // Ask the same authenticated cursor for a smaller page; do not
            // invent a continuation. If that fails, corroborate an explicit
            // predecessor path across two authenticated responses.
            if(!validPage(page)){
              const evidence=recoveryRejectedPageEvidence(data.messages,priorLink,cursor);
              const originalDetails={...evidence,chainBreaks:page.chainBreaks,duplicateRows:page.duplicates,missingRows:page.missing,linksChecked:page.linksChecked};
              const forbidden=new Set([...seen,...stage.firstIds,...(stage.cursorHistory||[]),cursor].filter(Boolean));
              const prefix=recoveryRepairPrefix(data.messages,priorLink,forbidden);
              let repaired=false;
              if(stage.pages&&priorLink&&repairEpisodes<3){
                repairEpisodes++;
                // At most three smaller requests per conflict, three conflicts
                // per invocation. The persisted head limit never changes.
                const sizes=[...new Set([prefix.length,Math.min(8,limit-1),1])].filter(n=>n>=1&&n<limit);
                for(const size of sizes){
                  guard();progress('Checking broken history link with a smaller request');
                  const t=DS.diagOperationStart?.('chat-export','staged-chain-repair');
                  const meta={savedPages:stage.pages,savedRows:stage.rawUniqueCount,requestedLimit:size,verifiedResponsePrefix:prefix.length,firstMismatchRow:evidence.firstMismatchRow,mismatchParentInResponse:evidence.mismatchParentInResponse,mismatchParentPosition:evidence.mismatchParentPosition,repairEpisode:repairEpisodes};
                  let alternative;
                  try{metrics.paginationRetries=Number(metrics.paginationRetries||0)+1;alternative=await fetchRecovery(cursor,size);checkCount(alternative);}
                  catch(error){DS.diagOperationEnd?.(t,{outcome:'repair-request-failed',meta:{...meta,errorKind:exportHistoryFailureKind(error)}});throw error;}
                  const rows=alternative?.messages;
                  const verifiedPrefix=recoveryRepairPrefix(rows,priorLink,forbidden);
                  const agrees=verifiedPrefix.every(([id,prev],i)=>i>=prefix.length||(prefix[i][0]===id&&prefix[i][1]===prev));
                  const exact=Array.isArray(rows)&&rows.length>0&&rows.length<=size&&verifiedPrefix.length===rows.length&&agrees;
                  const candidate=exact?makePage(alternative):null;
                  const accepted=!!candidate&&!!validPage(candidate)&&!!String(candidate.oldest?.id||'').trim()&&String(candidate.oldest.id).trim()!==cursor;
                  DS.diagOperationEnd?.(t,{outcome:accepted?'repair-page-verified':'repair-page-rejected',meta:{...meta,returnedRows:Array.isArray(rows)?rows.length:0,verifiedRows:verifiedPrefix.length,agreesWithOriginalPrefix:agrees,accepted}});
                  if(accepted){data=alternative;page=candidate;count=checkCount(data);repaired=true;break;}
                }
                if(!repaired&&!evidence.boundaryMatches&&evidence.expectedParentInResponse){
                  const path=recoveryLinkedPath(data.messages,priorLink,forbidden,limit);
                  if(path){
                    guard();progress('Confirming explicit predecessor path');
                    const t=DS.diagOperationStart?.('chat-export','staged-chain-repair');
                    const meta={repairMode:'explicit-parent-path',savedPages:stage.pages,savedRows:stage.rawUniqueCount,requestedLimit:limit,responseRows:data.messages.length,expectedParentPosition:path.expectedPosition,pathRows:path.rows.length,offPathRows:path.excluded,repairEpisode:repairEpisodes};
                    let confirmation;
                    try{metrics.paginationRetries=Number(metrics.paginationRetries||0)+1;confirmation=await fetchRecovery(cursor,limit);checkCount(confirmation);}
                    catch(error){DS.diagOperationEnd?.(t,{outcome:'graph-confirmation-failed',meta:{...meta,errorKind:exportHistoryFailureKind(error)}});throw error;}
                    const checked=recoveryLinkedPath(confirmation?.messages,priorLink,forbidden,limit);
                    const agrees=!!checked&&JSON.stringify(checked.links)===JSON.stringify(path.links);
                    const candidate=agrees?makePage({...confirmation,messages:checked.rows}):null;
                    const accepted=!!candidate&&!!validPage(candidate)&&!!String(candidate.oldest?.id||'').trim()&&String(candidate.oldest.id).trim()!==cursor;
                    DS.diagOperationEnd?.(t,{outcome:accepted?'graph-path-confirmed':'graph-path-rejected',meta:{...meta,confirmedPathRows:checked?.rows.length||0,confirmedOffPathRows:checked?.excluded||0,agrees,accepted}});
                    if(accepted){data={...confirmation,messages:checked.rows};page=candidate;count=checkCount(data);graphRepair=true;repaired=true;}
                  }
                }
              }
              if(!repaired)stop('branch-recovery-link-conflict','History still has a missing or inconsistent link after bounded repair checks. Saved recovery and previous capture retained.','rejected-api-page',{...originalDetails,verifiedResponsePrefix:prefix.length,repairEpisodes});
            }
            const nextCursor=String(page.oldest?.id||'').trim();
            if(!nextCursor||nextCursor===cursor)stop('branch-recovery-link-conflict','Fresh history cursor did not advance. Previous capture retained.','cursor-not-advanced',{responseRows:data.messages.length});
            const record={rawIds:page.rawIds,messages:page.messages,cursorBefore:cursor,cursorAfter:nextCursor,rawRows:page.rawRows,duplicates:0,missing:0,chainBreaks:0,linksChecked:page.linksChecked,lastReportedCount:count,linkEvidence:page.linkEvidence};
            const pageBytes=new TextEncoder().encode(JSON.stringify(record)).length;
            if(bytes+pageBytes>EXPORT_BRANCH_MAX_BYTES){
              if(!bytes)stop('branch-recovery-size-limit','One recovery page exceeds the safety limit; previous capture retained.');
              await nextBatch('branch-recovery-batch-size','Recovery batch reached its size budget. Continue saved recovery; previous capture retained.');
              continue; // The oversize-for-this-batch page was not committed; fetch its same cursor in the new batch.
            }
            guard();let next;
            try{next=await exportCheckpointCall(ids,'recovery-commit',{...prior,recoveryId:stage.jobId,recoveryRevision:stage.revision,page:record,graphRepair});}
            catch(error){const t=DS.diagOperationStart?.('chat-export','staged-chain-failure');DS.diagOperationEnd?.(t,{outcome:'page-commit-rejected-or-unconfirmed',meta:{failurePhase:'page-commit-rejected-or-unconfirmed',savedPages:stage.pages,savedRows:stage.rawUniqueCount,...recoveryRejectedPageEvidence(data.messages,priorLink,cursor)}});throw error;}
            stage=next.recovery;bytes+=pageBytes;recoveryPagesSavedThisRun++;for(const id of page.rawIds)seen.add(id);
            explicitRoot=apiRowStartsConversation(page.oldest);terminal=explicitRoot;
            progress('Recovering updated conversation');await DS.sleep?.(0);
          }
          if(recoveryBoundaryOnly)stop('branch-recovery-page-limit','Boundary check reached the end; reopen Export to review and explicitly continue final verification. Both captures retained.');
          if(!stage.pages||stage.lastExpectedPrev||stage.linksChecked!==stage.rawUniqueCount-1)stop('branch-recovery-link-conflict','Fresh branch could not be fully verified. Previous capture retained.','terminal-link-count',{linksChecked:stage.linksChecked,rawIdentities:stage.rawUniqueCount});
          // Recheck the complete authenticated first-page ID/link sequence at
          // publication, not just the first 20 IDs. Do not merge a moving head.
          assertHead(await fetchRecovery(''));
          guard();progress('Checking saved recovery chain');
          const writeStart=performance.now();
          let promoted;
          try{promoted=await exportCheckpointCall(ids,'recovery-finish',{...prior,recoveryId:stage.jobId,recoveryRevision:stage.revision,reason:explicitRoot?'api-chain-start':'api-exhausted',mountedIds:mountedExportIds(ids),options:config,timings:{elapsedMs:Math.round(performance.now()-started),requestMs:Math.round(metrics.requestMs),networkMs:Math.round(metrics.networkMs),retries:metrics.retries,authRefreshes:metrics.authRefreshes,chainVerificationCpuMs:Math.round(verificationMs)}});}
          catch(error){if(/disagrees with the mounted conversation/i.test(String(error?.message||'')))error.branchMountedConflict=true;
            const t=DS.diagOperationStart?.('chat-export','staged-chain-failure');
            DS.diagOperationEnd?.(t,{outcome:'promotion-rejected',meta:{failurePhase:'promotion-rejected',savedPages:stage.pages,savedRows:stage.rawUniqueCount,mountedConflict:!!error.branchMountedConflict,rootExplicit:explicitRoot}});throw error;}
          checkpointMs+=performance.now()-writeStart;routeGuard();
          job=promoted.job;verified=true;restoreComplete=true;diskOnly=true;rawIds=new Set();messages=[];visited.clear();
          // Earlier recovery batches have their own wall time; do not claim
          // the final invocation is the original retrieval duration.
          job.currentSessionTimings={cachedMessagesReused:Math.min(job.rawUniqueCount,initialRows),newlyRetrievedMessages:Math.max(0,job.rawUniqueCount-initialRows),currentRetrievalMs:Math.round(metrics.requestMs),currentVerificationMs:Math.max(0,Math.round(performance.now()-stageStarted-metrics.requestMs)),currentRestoreMs:0,currentRunMs:Math.round(performance.now()-started),timingKind:'recovery final invocation; earlier batches retained on disk'};
          Object.assign(job,checkpointExportVerification(job));cachedMessagesReused=job.currentSessionTimings.cachedMessagesReused;priorElapsed=0;retrievalBase=null;retrievalStarted=null;
          rememberState({resumable:false,promoted:true});emit('Refreshed current history',true);
        }catch(error){
          // Only safe counts cross into the UI/diagnostics. No checkpoint IDs,
          // conversation text, raw cursor or unverified branch is exported.
          error.recoveryState=rememberState({restarted:!!recoveryState?.restarted,audit:recoveryPagesSavedThisRun?null:recoveryAudit,resumable:!!stage&&exportHistoryFailureKind(error)!=='branch-recovery-size-limit'});
          throw error;
        }
      }
      async function recoverWithOneRetry(stored,first,limit){
        try{await recoverBranch(stored,first,limit);}
        catch(error){
          if(continueRecovery||!error.branchMountedConflict||runLock.stopReason||runLock.cancelled)throw error;
          // The API may briefly lag after regeneration. One new head read,
          // never an indefinite retry loop or a merge with mounted text.
          await DS.sleep?.(350);
          await recoverBranch(stored,await fetchPage('',limit),limit);
        }
      }
      try {
        routeGuard();
        let stored,bootstrapPage=null;
        try{stored=(await exportCheckpointCall(ids,'get')).job;}
        catch(error){
          if(error.bindingReason!=='account-unavailable'||reviewRecovery||recoveryBoundaryOnly)throw error;
          // Firefox's injected MAIN bridge can miss the site's initial bearer.
          // A successful authenticated read on this exact route establishes
          // scope; never open a checkpoint before scope is confirmed.
          bootstrapPage=await fetchExportPageWithSizeFallback(fetchPage,'',200,()=>metrics.paginationRetries=(metrics.paginationRetries||0)+1);
          routeGuard();
          stored=(await exportCheckpointCall(ids,'get')).job;
        }
        const localStage=stored&&!forceNew?(await exportCheckpointCall(ids,'recovery-get',{jobId:stored.jobId,revision:stored.revision})).recovery:null;
        if(recoveryBoundaryOnly&&!localStage){const e=Error('No saved recovery boundary is available. No history fetched.');e.recoveryKind='branch-recovery-stage-changed';throw e;}
        // An obsolete stage cannot be resumed against a different head. Check
        // the live head before requesting manual audit review, but leave all
        // explicit review/boundary modes untouched. Recovery itself requires a
        // second matching observation and the background revision check.
        let obsoleteStageHead=false;
        if(localStage?.pages&&continueRecovery&&!reviewRecovery&&!recoveryBoundaryOnly&&!reviewSavedGraph&&stored?.complete===true&&checkpointExportVerification(stored).complete&&localStage.limit===stored.limit){
          const probe=bootstrapPage?.limit===stored.limit?bootstrapPage:await fetchExportPageWithSizeFallback(fetchPage,'',stored.limit,()=>metrics.paginationRetries=(metrics.paginationRetries||0)+1);
          routeGuard();
          if(probe.limit===stored.limit&&Array.isArray(probe.data?.messages)&&probe.data.messages.length){
            const ids=probe.data.messages.map(r=>String(r?.id||'').trim()),links=probe.data.messages.map(r=>Object.hasOwn(r,'prev_id')||Object.hasOwn(r,'prevId')?String(r.prev_id??r.prevId??'').trim():null),count=Number(probe.data.num_messages||0);
            obsoleteStageHead=JSON.stringify(ids)!==JSON.stringify(localStage.firstIds)||JSON.stringify(links)!==JSON.stringify(localStage.headLinks)||!!(count&&localStage.lastReportedCount&&count!==localStage.lastReportedCount);
          }
          bootstrapPage=probe;
        }
        if(localStage&&localStage.pages&&!obsoleteStageHead){
          const state={priorPages:stored.pages,priorRows:stored.rawUniqueCount,savedPages:localStage.pages,savedRows:localStage.rawUniqueCount,scannedPages:0,pagesSavedThisRun:0,requests:0,batches:0,resumable:true};
          recoveryState=state;
          panel.update({phaseLabel:'Auditing staged history locally',count:0,rawUniqueCount:localStage.rawUniqueCount,pages:localStage.pages,elapsedMs:elapsed()});
          const diag=DS.diagOperationStart?.('chat-export','staged-chain-audit');
          try{
            recoveryAudit=(await exportCheckpointCall(ids,'recovery-audit',{jobId:stored.jobId,revision:stored.revision,recoveryId:localStage.jobId,recoveryRevision:localStage.revision})).audit;
            if(!recoveryAudit)throw Error('Staged audit did not return a report.');
            state.audit=recoveryAudit;state.resumable=recoveryAudit.canResume===true;
            DS.diagOperationEnd?.(diag,{outcome:recoveryAudit.repairAssessment,counts:{scanned:recoveryAudit.identityRows,errors:recoveryAudit.structuralIssues},meta:recoveryAudit});
          }catch(error){
            state.resumable=false;
            DS.diagOperationEnd?.(diag,{outcome:'audit-unavailable',meta:{savedPages:localStage.pages,savedRows:localStage.rawUniqueCount}});
            const e=Error('Local staged audit could not finish. No history fetched; both captures retained.');e.recoveryKind='branch-recovery-audit-unavailable';e.recoveryState=state;throw e;
          }
          routeGuard();
          const autoFinish=!reviewRecovery&&canAutoFinishStagedRecovery(localStage,recoveryAudit,{continueRecovery,recoveryBoundaryOnly});
          if((!reviewRecovery&&!autoFinish)||!state.resumable||runLock.cancelled||runLock.stopReason||DS.canStartForegroundWork?.()===false){
            const e=Error(state.resumable?'Local staged audit finished. Review the report before retrying the saved boundary or continuing.':'Local staged audit found structural issues or exceeded its safety budget. No history fetched; both captures retained.');
            e.recoveryKind='branch-recovery-audit-review';e.recoveryState=state;throw e;
          }
          if(autoFinish){
            autoFinishStage=localStage;
            panel.update({phaseLabel:'Verifying saved history boundary',count:0,rawUniqueCount:localStage.rawUniqueCount,pages:localStage.pages,elapsedMs:elapsed()});
            const t=DS.diagOperationStart?.('chat-export','staged-chain-auto-finish');
            DS.diagOperationEnd?.(t,{outcome:'boundary-verification-started',counts:{scanned:localStage.rawUniqueCount},meta:{pages:localStage.pages,rootStatus:recoveryAudit.rootStatus}});
          }
        }
        // Every new or resumed invocation makes an authenticated history request.
        // Never return cached transcript content merely because a URL was opened.
        let limit=stored?.limit||bootstrapPage?.limit||200;
        const head=bootstrapPage?.limit===limit?bootstrapPage:await fetchExportPageWithSizeFallback(fetchPage,'',limit,()=>metrics.paginationRetries=(metrics.paginationRetries||0)+1);
        let first=head.data;limit=head.limit;
        if(!first||!Array.isArray(first.messages))throw Error('History API did not return a valid first page.');
        // A normal Export click on a completed but adjacency-conflicted large
        // capture is a review, not a request to rebuild. Authenticate the live
        // head once, audit the saved graph locally, and leave every page intact.
        // Explicit Resume/Fresh continue using their existing recovery paths.
        if(reviewSavedGraph&&!forceNew&&!localStage&&stored&&stored.rawUniqueCount>=EXPORT_DISK_THRESHOLD&&checkpointExportVerification(stored).terminal&&(stored.chainBreaks||stored.lastExpectedPrev)){
          const verificationStarted=performance.now(),currentIds=first.messages.map(row=>String(row?.id||'').trim());
          const savedIds=[],savedLinks=new Map();
          for(const page of checkpointPageOrder(stored,true)){
            const {page:record}=await exportCheckpointCall(ids,'page',{jobId:stored.jobId,page,idsOnly:true});
            if(!Array.isArray(record.rawIds))throw Error('Saved head identity evidence is unavailable; capture retained.');
            savedIds.push(...record.rawIds);
            for(const pair of record.linkEvidence||[])savedLinks.set(pair[0],pair[1]);
            if(savedIds.length>=currentIds.length)break;
          }
          const count=Number(first.num_messages||0),headMatches=currentIds.length>0&&currentIds.length===Math.min(currentIds.length,savedIds.length)&&currentIds.every((id,i)=>id&&id===savedIds[i])&&JSON.stringify(currentIds.slice(0,stored.headIds?.length||20))===JSON.stringify(stored.headIds)&&(!count||!stored.expectedCount||count===stored.expectedCount)&&first.messages.every(row=>{const parent=explicitApiParent(row);return parent===undefined?!Object.hasOwn(row||{},'prev_id')&&!Object.hasOwn(row||{},'prevId'):savedLinks.has(String(row.id))&&savedLinks.get(String(row.id))===(parent||'');});
          if(!headMatches || !await savedHeadContentMatches(stored,ids,first.messages,first,settings)){await recoverWithOneRetry(stored,first,limit);stored=null;}
          if(stored){
          const n=settings.chatExportIncludeOocDirectives?stored.allActiveCount:stored.standardCount;
          let review={...stored,checkpoint:true,checkpointIds:ids,diskOnly:true,messages:[],messageCount:n,source:'api',filteredCount:stored.rawUniqueCount-n,localGraphReview:true,headChanged:stored.headChanged||!headMatches,previousRecoveryBackup:!headMatches||!!stored.headChanged};
          Object.assign(review,checkpointExportVerification(review));
          try{
            const local=await auditSavedGraph(review,text=>panel.update({phaseLabel:text,rawUniqueCount:stored.rawUniqueCount,expectedCount:stored.expectedCount,pages:stored.pages,elapsedMs:elapsed()}));
            routeGuard();if(!runLock.stopReason&&!runLock.cancelled)review=graphAuditStatus(review,local);
          }catch(error){review.complete=false;review.completeness='saved-graph-audit-unavailable';}
          routeGuard();
          if(runLock.stopReason||runLock.cancelled){review.complete=false;review.cancelled=true;review.completeness='saved-graph-audit-cancelled';}
          const verificationMs=Math.round(performance.now()-verificationStarted);
          review.currentSessionTimings={cachedMessagesReused:stored.rawUniqueCount,newlyRetrievedMessages:0,currentRetrievalMs:0,currentVerificationMs:verificationMs,currentRunMs:Math.round(performance.now()-started)};
          if(!review.complete&&!review.cancelled&&continueRecovery&&review.savedGraphAudit&&!review.savedGraphAudit.graphVerified){await recoverWithOneRetry(stored,first,limit);stored=null;}
          if(stored){
          DS.diagOperationEnd?.(token,{outcome:review.complete?'saved-graph-reviewed':'saved-graph-unverified',counts:{scanned:stored.rawUniqueCount,changed:0,errors:review.complete?0:1},meta:{pages:stored.pages,rawUniqueCount:stored.rawUniqueCount,headMatches,completeness:review.completeness,originalRetrievalMs:stored.originalRetrievalMs,...review.currentSessionTimings}});
          return review;
          }
          }
        }
        const requestedFresh=forceNew||revalidateAll;
        if(stored&&revalidateAll&&!forceNew){await recoverWithOneRetry(stored,first,limit);stored=null;}
        if(stored&&(forceNew||!recoveryBoundaryOnly&&(!localStage||!localStage.pages)&&stored.rawUniqueCount<=10000&&recoveryRejectedPageEvidence(first.messages,'','').adjacentMismatches)){
          // A full short capture can safely supersede an empty or obsolete
          // stage without deleting the last saved snapshot first.
          recoveryState={priorPages:stored.pages,priorRows:stored.rawUniqueCount,savedPages:localStage?.pages||0,savedRows:localStage?.rawUniqueCount||0,resumable:!!localStage};
          if(await replaceShortGraph(stored,first,limit))stored=null;
          else recoveryState=null;
        }
        if(stored&&forceNew){
          // Keep the existing paginated fresh path (including raw graph audit)
          // for conversations that do not fit the atomic short replacement.
          // It is intentionally destructive only after explicit confirmation.
          if(!confirm('This chat needs a full paginated fresh capture. Starting over replaces its saved local checkpoint and unfinished recovery. Open and save the previous backup first if needed. Continue?')){const e=Error('Fresh capture cancelled; previous capture retained.');e.recoveryKind='branch-recovery-paused';throw e;}
          routeGuard();if(runLock.cancelled||runLock.stopReason)throw Error('Fresh capture cancelled; previous capture retained.');
          await exportCheckpointCall(ids,'clear',{jobId:stored.jobId,revision:stored.revision});stored=null;
        }
        const existingRecovery=stored&&!requestedFresh?(await exportCheckpointCall(ids,'recovery-get',{jobId:stored.jobId,revision:stored.revision})).recovery:null;
        if(autoFinishStage&&(!existingRecovery||existingRecovery.jobId!==autoFinishStage.jobId||existingRecovery.revision!==autoFinishStage.revision||runLock.stopReason||runLock.cancelled)){
          const e=Error('Saved recovery changed or was stopped. Both captures retained.');e.recoveryKind='branch-recovery-stage-changed';e.recoveryState=recoveryState;throw e;
        }
        if(existingRecovery&&!runLock.stopReason&&!runLock.cancelled){await recoverWithOneRetry(stored,first,limit);stored=null;}
        if(stored && !requestedFresh && checkpointExportVerification(stored).terminal && !runLock.stopReason && !runLock.cancelled){
          const previousHead=Array.isArray(stored.headIds)?stored.headIds:[];
          // Short captures are cheap to refresh, including same-ID edits.
          if(stored.rawUniqueCount<=200 && stored.pages<=EXPORT_BRANCH_MAX_PAGES && first.messages.length>0 && first.messages.length<=limit){
            await recoverWithOneRetry(stored,first,limit);stored=null;
          }
          if(stored && !runLock.stopReason && !runLock.cancelled){
            // Large captures may append only when the freshly observed head
            // contains an exact, ordered overlap with the old head. Otherwise
            // preserve the old snapshot and offer a prominent fresh capture.
            const freshIds=first.messages.map(row=>String(row?.id||'').trim());
            const at=freshIds.indexOf(previousHead[0]);
            const adjacentConsistent=first.messages.every((row,i)=>{if(i===first.messages.length-1)return true;const prev=String(row?.prev_id??row?.prevId??'').trim();return !prev||prev===freshIds[i+1];});
            const overlap=at>0&&previousHead.length>=2&&(at<19?Math.min(freshIds.length-at,previousHead.length)>=2:freshIds.length-at>=previousHead.length)&&freshIds.slice(at,at+previousHead.length).every((id,i)=>id===previousHead[i])&&freshIds.every(Boolean)&&new Set(freshIds).size===freshIds.length&&adjacentConsistent;
            if(overlap&&!stored.chainBreaks&&!stored.missingRawIds&&!stored.headChanged&&!exportMountedConflict(stored.mountedEvidence)){
              try{
                const appended=await extendSavedCheckpoint({...stored,checkpointIds:ids},settings,text=>{panel.update({phaseLabel:text,count:stored.rawUniqueCount,rawUniqueCount:stored.rawUniqueCount,expectedCount:stored.expectedCount,pages:stored.pages,elapsedMs:elapsed()});}, {first,metrics,lock:runLock});
                if(appended.added){DS.diagOperationEnd?.(token,{outcome:'auto-appended',counts:{changed:appended.added},meta:{pages:appended.status.pages,rawUniqueCount:appended.status.rawUniqueCount}});return appended.status;}
              }catch(error){
                // A lost storage acknowledgement could have committed the append.
                // Reopen authoritative state instead of operating on an old revision.
                const latest=(await exportCheckpointCall(ids,'get')).job;
                if(latest?.jobId!==stored.jobId||latest?.revision!==stored.revision)throw Error('Saved capture changed during refresh. Reopen Export.');
              }
            }
          }
        }
        if(job){ /* Fresh short capture already committed. */ }
        else if(stored){
          const head=Array.isArray(stored.headIds)?stored.headIds:[];
          const currentHead=first.messages.slice(0,20).map(m=>String(m?.id||'')).filter(Boolean);
          const reported=Number(first.num_messages||0);
          // An overlapping ID is not proof of an unchanged active branch.
          const changed=stored.headChanged||stored.countChanged||exportMountedConflict(stored.mountedEvidence)||JSON.stringify(currentHead)!==JSON.stringify(head)||!!(reported&&stored.expectedCount&&reported!==stored.expectedCount);
          if(changed||!await savedHeadContentMatches(stored,ids,first.messages,first,settings)||(!checkpointExportVerification(stored).complete&&checkpointExportVerification(stored).terminal&&!stored.savedGraphAudit?.graphVerified)){
            await recoverWithOneRetry(stored,first,limit);
          }else{
          verified=true;priorElapsed=Number(stored.elapsedMs||0);
          cachedMessagesReused=Number(stored.rawUniqueCount||0);
          retrievalBase=Number.isFinite(stored.retrievalElapsedMs)?stored.retrievalElapsedMs:null;
          retrievalStarted=null;currentVerificationMs=Math.round(performance.now()-started);
          const restoreStarted=performance.now();
          job={...stored,baseRequestMs:Number(stored.requestMs||0),baseNetworkMs:Number(stored.networkMs||0),baseRetries:Number(stored.retries||0),basePaginationRetries:Number(stored.paginationRetries||0),baseAuthRefreshes:Number(stored.authRefreshes||0),baseCheckpointMs:Number(stored.checkpointMs||0),baseVerificationMs:Number(stored.chainVerificationCpuMs||0)};
          job.headChanged=false;job.countChanged=false;
          setDiskMode(job.rawUniqueCount,job.expectedCount);
          if(job.pageSegments?.length>1){diskOnly=true;messages=[];}
          startCount=job.rawUniqueCount;speedStart=performance.now();
          emit('Restoring checkpoint',true);
          restoreComplete=false;
          // Restore only IDs for large jobs; message bodies remain on disk.
          const skipDiskRestore=diskOnly&&checkpointExportVerification(job).terminal;
          for(let i=1;!skipDiskRestore&&i<=job.pages;){
            const numbers=Array.from({length:Math.min(4,job.pages-i+1)},(_,n)=>i+n);
            const r=await exportCheckpointCall(ids,'page-batch',{jobId:job.jobId,revision:job.revision,pageNumbers:numbers,idsOnly:diskOnly});
            if(!Array.isArray(r.pages)||!r.pages.length||r.pages.length>numbers.length||r.pages.some((row,n)=>row?.number!==numbers[n]||!row.page))throw Error('Invalid saved checkpoint page batch; capture retained.');
            for(const row of r.pages)rememberPage(row.page);
            i+=r.pages.length;routeGuard();touchExportActivity(lock);await DS.sleep?.(0);
          }
          if(!skipDiskRestore&&rawIds.size!==job.rawUniqueCount)throw Error('Saved checkpoint ID count mismatch; no data removed.');
          restoreComplete=true;currentRestoreMs=Math.round(performance.now()-restoreStarted);
          startCount=job.rawUniqueCount;speedStart=performance.now();
          const resumeToken=DS.diagOperationStart?.('chat-export','api-history-resume',{jobId:job.jobId});
          DS.diagOperationEnd?.(resumeToken,{outcome:'restored',counts:{scanned:job.rawUniqueCount},meta:{jobId:job.jobId,pages:job.pages}});
          if(!checkpointExportVerification(job).terminal&&job.cursor&&!['api-cursor-loop','api-no-progress'].includes(job.reason))job.reason='fetching';
          // A partial checkpoint need not contain older mounted messages yet.
          // For terminal captures, verify the actual mounted IDs before reuse,
          // including disk-only captures and previously appended page segments.
          if(checkpointExportVerification(job).terminal){
            const evidence=skipDiskRestore?await savedMountedEvidence(ids,job):mountedExportEvidence(rawIds,ids,job.rawUniqueCount);
            // A matching 20-ID head is not enough if a deeper part of the
            // freshly returned first page has changed. Compare the full known
            // prefix, including captures stored as append segments.
            const currentIds=first.messages.map(row=>String(row?.id||'').trim());
            const savedPrefix=[];
            if(skipDiskRestore){
              for(const page of checkpointPageOrder(job,true)){
                const {page:record}=await exportCheckpointCall(ids,'page',{jobId:job.jobId,page,idsOnly:true});
                savedPrefix.push(...record.rawIds);
                if(savedPrefix.length>=currentIds.length)break;
              }
            }else{for(const id of rawIds){if(savedPrefix.length>=currentIds.length)break;savedPrefix.push(id);}}
            const prefixConflict=currentIds.length>savedPrefix.length||currentIds.some((id,i)=>id!==savedPrefix[i]);
            if(exportMountedConflict(evidence)||prefixConflict){
              verified=false;job=null; // Never turn the obsolete checkpoint into a partial current export.
              await recoverWithOneRetry(stored,first,limit);
            }else{job.mountedEvidence=evidence;await commit({...job,...checkpointExportVerification(job)});}
          }else{
            await commit({...job,...checkpointExportVerification(job)});
            if(job.reason==='fetching')retrievalStarted=performance.now();
          }
          }
        }else{
          verified=true;speedStart=performance.now();
          await ingest(first,'',limit);
        }
        while(job.reason==='fetching'&&job.cursor){
          if(runLock.stopReason||runLock.cancelled){const reason=runLock.stopReason||'cancelled';await commit({...job,reason,...checkpointExportVerification({...job,reason})});break;}
          if(visited.has(job.cursor)){const reason='api-cursor-loop';await commit({...job,reason,...checkpointExportVerification({...job,reason})});break;}
          const cursor=job.cursor;
          const fetched=await fetchExportPageWithSizeFallback(fetchPage,cursor,job.limit,()=>metrics.paginationRetries=(metrics.paginationRetries||0)+1);
          const page=await retryAnomalousHistoryPage(fetched.data,cursor,fetched.limit,rawIds,job.lastExpectedPrev,metrics,fetchPage,()=>exportSameChat(ids)&&!runLock.cancelled&&!runLock.stopReason&&DS.canStartForegroundWork?.()!==false,job.expectedCount);
          routeGuard();
          await ingest(page.data,cursor,page.limit);
          await DS.sleep?.(0);
        }
      }catch(error){
        // A failed write may have actually committed before the reply was lost.
        // Do not retry a POST or advance from an uncertain cursor in memory.
        // Opening Export again reads the last authoritative transaction.
        if(!verified||!job||!exportSameChat(ids)){
          if(recoveryState&&!error.recoveryState)error.recoveryState=recoveryState;
          DS.diagOperationEnd?.(token,{outcome:['branch-recovery-page-limit','branch-recovery-batch-size','branch-recovery-paused','branch-recovery-audit-review'].includes(exportHistoryFailureKind(error))?'recovery-paused':'api-error',counts:recoveryState?{scanned:recoveryState.savedRows,changed:recoveryPagesSavedThisRun}:undefined,meta:{errorKind:exportHistoryFailureKind(error),checkpointAction:error?.checkpointAction,bindingReason:error?.bindingReason,lastHttpStatus:Number(error?.httpStatus||0),pages:recoveryState?recoveryPagesScanned:job?.pages||0,recoveryPagesScanned:recoveryState?recoveryPagesScanned:undefined,recoveryPagesSaved:recoveryState?.savedPages,recoveryPagesThisRun:recoveryState?recoveryPagesSavedThisRun:undefined,recoveryRowsSaved:recoveryState?.savedRows,recoveryRequests:recoveryState?recoveryRequests:undefined,recoveryBatches:recoveryState?.batches,priorPages:recoveryState?.priorPages,paginationRetries:Number(metrics.paginationRetries||0)}});
          throw error;
        }
        // Restore the authoritative saved state before offering a partial file.
        const originalError=String(error?.message||error||'export interrupted');
        const latest=await exportCheckpointCall(ids,'get').catch(()=>null);
        if(!job||!latest?.job||latest.job.jobId!==job.jobId)throw Error(`${originalError}. Reopen Export to resume; saved checkpoints have not been cleared.`);
        if(latest.job.revision!==job.revision||!restoreComplete){job=latest.job;diskOnly=true;messages=[];}
        const reason=runLock.stopReason||'api-interrupted';
        const failed={...job,reason,errorKind:exportHistoryFailureKind(error),lastHttpStatus:Number(error?.httpStatus||0),...checkpointExportVerification({...job,reason})};
        try{await commit(failed);}catch{job={...failed,checkpointWriteUnconfirmed:true};}
        emit('Interrupted — checkpoint retained',true);
      }finally{panel.close();await exportCheckpointCall(ids,'release').catch(()=>{});}
      const mountedEvidence=rawIds.size===job.rawUniqueCount?mountedExportEvidence(rawIds,ids,job.rawUniqueCount):job.mountedEvidence||{status:'not-checked'};
      let auditedJob={...job,mountedEvidence};
      const preAudit=checkpointExportVerification(auditedJob);
      if(preAudit.terminal&&!preAudit.complete&&(job.chainBreaks||job.lastExpectedPrev)&&!job.countChanged&&!job.headChanged&&!job.missingRawIds&&!job.duplicateRawRows&&!job.incrementalSnapshot&&!job.checkpointWriteUnconfirmed&&!exportMountedConflict(mountedEvidence)&&!runLock.stopReason&&!runLock.cancelled){
        const auditStarted=performance.now();
        try{
          const local=await auditSavedGraph({...auditedJob,checkpointIds:ids},text=>panel.update({phaseLabel:text,rawUniqueCount:job.rawUniqueCount,expectedCount:job.expectedCount,pages:job.pages,elapsedMs:elapsed()}));
          routeGuard();if(!runLock.stopReason&&!runLock.cancelled)auditedJob=graphAuditStatus(auditedJob,local);
        }catch(error){/* No optimistic upgrade. The original saved pages remain available for a manual audit. */}
        finally{await exportCheckpointCall(ids,'release').catch(()=>{});}
        currentVerificationMs+=Math.round(performance.now()-auditStarted);
      }
      const verification=checkpointExportVerification(auditedJob);
      if(verification.terminal&&exportMountedConflict(mountedEvidence))throw Error('Current conversation changed during export verification. Retry the API capture; saved checkpoint retained.');
      const n=activeCount();
      const result={...auditedJob,...verification,currentSessionTimings:{...(job.currentSessionTimings||sessionTimings(job)),currentVerificationMs,currentRunMs:Math.round(performance.now()-started)},messages:diskOnly?[]:branchLabelRows(messages.reverse(),auditedJob),diskOnly,checkpoint:true,checkpointIds:ids,messageCount:n,cancelled:['paused','cancelled','partial-requested'].includes(job.reason),source:'api',filteredCount:job.rawUniqueCount-n,reportedDifference:job.expectedCount?job.expectedCount-n:0,processingMs:Math.max(0,elapsed()-Number(job.requestMs||0)),elapsedMs:elapsed(),checkpointMs:(job.baseCheckpointMs||0)+Math.round(checkpointMs),chainVerificationCpuMs:(job.baseVerificationMs||0)+Math.round(verificationMs)};
      // Do not retain a second full message array inside diagnostic metadata.
      const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
      Object.assign(perf,{chatExportApiRuns:Number(perf.chatExportApiRuns||0)+1,chatExportApiLastMessages:n,chatExportApiLastExpected:job.expectedCount,chatExportApiLastPages:job.pages,chatExportApiLastMs:result.currentSessionTimings.currentRunMs,chatExportApiLastNetworkMs:Math.round(metrics.networkMs),chatExportApiLastRequestMs:Math.round(metrics.requestMs),chatExportApiLastProcessingMs:Math.max(0,result.currentSessionTimings.currentRunMs-Math.round(metrics.requestMs)),chatExportApiLastRetries:metrics.retries,chatExportApiLastAuthRefreshes:metrics.authRefreshes,chatExportApiLastReason:job.reason});
      DS.diagOperationEnd?.(token,{outcome:job.reason,counts:{scanned:job.rawUniqueCount,changed:n,errors:verification.complete?0:1},meta:{jobId:job.jobId,pages:job.pages,recoveryPagesScanned:recoveryState?recoveryPagesScanned:undefined,recoveryPagesSaved:recoveryState?.savedPages,recoveryPagesThisRun:recoveryState?recoveryPagesSavedThisRun:undefined,recoveryRowsSaved:recoveryState?.savedRows,recoveryRequests:recoveryState?recoveryRequests:undefined,recoveryBatches:recoveryState?.batches,expectedCount:job.expectedCount,rawUniqueCount:job.rawUniqueCount,duplicateRawRows:job.duplicateRawRows,filteredCount:result.filteredCount,rawCountDifference:verification.rawCountDifference,completeness:verification.completeness,chainBreaks:job.chainBreaks,linksChecked:job.linksChecked,headChanged:job.headChanged,elapsedMs:result.currentSessionTimings.currentRunMs,cumulativeSessionWallMs:result.elapsedMs,elapsedTimingKind:"current-session-wall",originalRetrievalMs:result.originalRetrievalMs,...result.currentSessionTimings,requestMs:Math.round(metrics.requestMs),checkpointMs:Math.round(checkpointMs),chainVerificationCpuMs:Math.round(verificationMs),retries:metrics.retries,paginationRetries:Number(metrics.paginationRetries||0),errorKind:job.errorKind,lastHttpStatus:job.lastHttpStatus,authRefreshes:metrics.authRefreshes}});
      return result;
    });
  }

  // A recovered capture is stored on disk regardless of size. That is a
  // storage detail, not a reason to force ordinary chats into the large-file UI.
  // Reacquire the capture lock and read the exact committed revision in
  // chronological order. Never upgrade an incomplete capture to complete.
  async function restoreOrdinaryExport(status, settings, lock, onProgress) {
    if (!status.diskOnly || status.complete !== true || status.cancelled ||
        !status.checkpoint || !Number.isSafeInteger(status.rawUniqueCount) ||
        status.rawUniqueCount <= 0 || status.rawUniqueCount >= EXPORT_DISK_THRESHOLD ||
        !Number.isSafeInteger(status.messageCount) || status.messageCount < 0 ||
        status.messageCount > status.rawUniqueCount) return status;
    const ids = status.checkpointIds;
    const guard = () => {
      if (!exportSameChat(ids) || lock?.cancelled || lock?.stopReason) throw Error('Copy or export stopped; saved capture retained.');
    };
    guard();
    const started = performance.now();
    const diag = DS.diagOperationStart?.('chat-export','ordinary-checkpoint-restore');
    try {
      return await withSavedCheckpoint(status, async () => {
        guard();
        const current = (await exportCheckpointCall(ids,'get')).job;
        if (current?.jobId !== status.jobId || current.revision !== status.revision ||
            !checkpointExportVerification({...current,savedGraphAudit:status.savedGraphAudit}).complete) throw Error('Saved capture changed; retry Copy or Export.');
        const messages = [], seen = new Set();
        let pages = 0;
        const progress = () => onProgress?.({source:'api',phase:'restore',phaseLabel:'Restoring saved messages',count:messages.length,rawUniqueCount:status.rawUniqueCount,expectedCount:status.expectedCount,pages,elapsedMs:Math.round(performance.now()-started)});
        progress();
        for await (const rows of checkpointExportRows(status,settings.chatExportIncludeOocDirectives === true,{},undefined,false,false)) {
          guard();
          for (const row of rows) {
            if (!row.id || seen.has(row.id) || messages.length >= status.messageCount) throw Error('Saved message identity or count mismatch; capture retained.');
            seen.add(row.id); messages.push(row);
          }
          pages++;
          if (pages % 4 === 0) {touchExportActivity(lock);progress();}
        }
        guard();
        if (messages.length !== status.messageCount || pages !== status.pages) throw Error('Saved message or page count mismatch; capture retained.');
        const ms = Math.round(performance.now()-started);
        DS.diagOperationEnd?.(diag,{outcome:'restored',counts:{scanned:messages.length},meta:{pages,elapsedMs:ms}});
        return {...status,diskOnly:false,messages,currentSessionTimings:{...status.currentSessionTimings,currentRestoreMs:Number(status.currentSessionTimings?.currentRestoreMs||0)+ms,currentRunMs:Number(status.currentSessionTimings?.currentRunMs||0)+ms}};
      });
    } catch (error) {
      DS.diagOperationEnd?.(diag,{outcome:'restore-failed',counts:{errors:1}});
      throw error;
    }
  }

  async function loadExportHistory({ session = null, lock = null, onProgress = null, mode = "", allowFallback = true, forceNew = false, continueRecovery = true, reviewRecovery=false, recoveryBoundaryOnly=false,reviewSavedGraph=false,revalidateAll=false } = {}) {
    const settings = session?.settings || DS.state?.settings || {};
    const selected = mode === "native" || mode === "api"
      ? mode
      : (settings.chatExportHistoryMode === "native" ? "native" : "api");

    if (lock?.routeInvalidated) throw Error("Conversation changed; export stopped.");
    // API exports must never fall back to the bot's implicit/latest conversation.
    if (selected === "api" && !hasExactExportConversation(chatRouteIds())) throw Error(UNRESOLVED_EXPORT_CONVERSATION);
    if (selected === "native") {
      onProgress?.({ source: "dom", phase: "start", count: session ? session.order.length : getMessageRoots().length });
      const domResult = await loadAllPreviousMessages({ session, lock, onProgress });
      return { ...domResult, source: "dom", requestedSource: "native" };
    }

    try {
      const captured = await loadAllMessagesViaApi({ settings, lock, onProgress, forceNew, continueRecovery, reviewRecovery, recoveryBoundaryOnly,reviewSavedGraph,revalidateAll });
      const apiResult = await restoreOrdinaryExport(captured, settings, lock, onProgress);
      if (apiResult.messages.length || apiResult.checkpoint || apiResult.cancelled) return { ...apiResult, requestedSource: "api" };
      throw new Error("API export returned no messages");
    } catch (error) {
      if (!allowFallback || (EXPORT_UUID.test(chatRouteIds().conversationId))) throw error;
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.chatExportDomFallbacks = Number(perf.chatExportDomFallbacks || 0) + 1;
      onProgress?.({ source: "dom", phase: "fallback", count: session ? session.order.length : getMessageRoots().length });
      const domResult = await loadAllPreviousMessages({ session, lock, onProgress });
      return {
        ...domResult,
        source: "dom-fallback",
        requestedSource: "api",
        apiError: String(error?.message || error || "API export failed")
      };
    }
  }

  async function loadAllPreviousMessages({ session = null, lock = null, onProgress = null } = {}) {
    const settings = session?.settings || DS.state?.settings || {};
    const capture = session || createCaptureSession(settings);
    capture.nativeStats ||= { runs: 0, requests: 0, successes: 0, retries: 0, authRaces: 0, authRefreshes: 0, authRefreshTimeouts: 0 };
    capture.nativeStats.runs = Number(capture.nativeStats.runs || 0) + 1;
    let messages = capture.order.length ? capturedMessagesFromSession(capture) : mergeCapturedMessages(capture);

    let retries = Number(capture.nativeStats.retries || 0);
    let nativeRequests = Number(capture.nativeStats.requests || 0);
    let nativeSuccesses = Number(capture.nativeStats.successes || 0);
    let authRaces = Number(capture.nativeStats.authRaces || 0);
    let authRefreshes = Number(capture.nativeStats.authRefreshes || 0);
    let authRefreshTimeouts = Number(capture.nativeStats.authRefreshTimeouts || 0);
    const resumeCount = Math.max(0, Number(capture.nativeStats.runs || 1) - 1);

    onProgress?.({
      count: messages.length, clicked: capture.clicked, phase: resumeCount ? "resume" : "start", source: "dom",
      nativeRequests, nativeSuccesses, authRaces, authRefreshes, resumes: resumeCount
    });

    const ownsHistoryPause = !DS.state.bulkChatHistoryLoadActive;
    if (ownsHistoryPause) {
      DS.state.bulkChatHistoryLoadActive = true;
      DS.state.bulkChatHistoryLoadNeedsRefresh = false;
      DS.setClassState?.(document.documentElement, "ds-qol-history-loading", true);
    }

    document.documentElement.setAttribute("data-ds-chat-export-native-loading", "1");

    const initialMountedMessages = document.querySelectorAll("div[id^='message-']").length;
    const token = DS.diagOperationStart?.("chat-export", "load-older-messages", {
      initialMessages: messages.length, initialMountedMessages, resumeCount,
      priorRequests: nativeRequests, priorSuccesses: nativeSuccesses, priorAuthRaces: authRaces
    });
    const started = performance.now();
    let reason = "native-limit";
    const originalUrl=exportRouteKey(),originalEpoch=exportRouteEpoch(),ownership=DS.foregroundWorkToken?.();
    const nativeCurrent=()=>exportRouteKey()===originalUrl&&exportRouteEpoch()===originalEpoch&&DS.foregroundWorkCurrent?.(ownership)!==false;
    const nativeGuard=()=>{if(!nativeCurrent())throw Error('Conversation or foreground changed; native capture stopped.');};
    let parsedRoots = 0;
    let zeroGrowthLoads = 0;

    const persistStats = () => {
      capture.nativeStats.requests = nativeRequests;
      capture.nativeStats.successes = nativeSuccesses;
      capture.nativeStats.retries = retries;
      capture.nativeStats.authRaces = authRaces;
      capture.nativeStats.authRefreshes = authRefreshes;
      capture.nativeStats.authRefreshTimeouts = authRefreshTimeouts;
    };

    const progress = (phase, extra = {}) => {
      persistStats();
      onProgress?.({
        source: "dom", count: messages.length, clicked: capture.clicked, phase,
        retries, nativeRequests, nativeSuccesses, authRaces, authRefreshes,
        authRefreshTimeouts, resumes: resumeCount, ...extra
      });
    };

    const reconcileMounted = roots => {
      nativeGuard();
      const candidates = sortMessageRootsInDomOrder([
        ...(Array.isArray(roots) ? roots : []),
        ...getUncapturedNativeRoots(capture.orderSet)
      ]);
      if (!candidates.length) return 0;
      const before = capture.order.length;
      parsedRoots += candidates.length;
      messages = mergeCapturedNativeBatch(capture, candidates);
      return Math.max(0, capture.order.length - before);
    };

    const currentTiming = attempt => nativeHistoryTiming({
      attempt,
      mountedMessages: document.querySelectorAll("div[id^='message-']").length,
      recentRequestMs: nativeHistoryTelemetry().responseMs
    });
    const waitForAnyButton = (attempt = 0) => {
      const timing = currentTiming(attempt);
      return waitFor(() => findLoadPreviousMessagesButton(), timing.buttonReturnMs, 150);
    };
    const waitForReadyButton = (attempt = 0) => {
      const timing = currentTiming(attempt);
      return waitFor(() => findLoadPreviousMessagesButton({ readyOnly: true }), timing.readyButtonMs, 180);
    };

    try {
      for (let i = 0; i < 1000; i++) {
        nativeGuard();
        if (capture.cancelled || lock?.cancelled || lock?.stopReason) {
          reason = "cancelled";
          break;
        }

        let button = findLoadPreviousMessagesButton();
        if (!button) {
          button = await waitForAnyButton(0);
          if (!button) {
            reconcileMounted([]);
            reason = "native-end-unverified";
            break;
          }
        }

        if (button.disabled || button.getAttribute("aria-disabled") === "true") {
          button = await waitForReadyButton(0);
          if (!button) {
            reconcileMounted([]);
            reason = findLoadPreviousMessagesButton() ? "stalled" : "native-end-unverified";
            break;
          }
        }

        const beforeCount = capture.order.length;
        let loadState = null;
        let authRefreshTimedOut = false;
        let nonAuthHttpError = 0;

        for (let attempt = 0; attempt < 4; attempt++) {
          nativeGuard();
          if (capture.cancelled || lock?.cancelled || lock?.stopReason) break;

          let currentButton = findLoadPreviousMessagesButton({ readyOnly: true });
          if (!currentButton) currentButton = await waitForReadyButton(attempt);
          nativeGuard();
          if(capture.cancelled||lock?.cancelled||lock?.stopReason)break;

          if (!currentButton) {
            const anyButton = findLoadPreviousMessagesButton() || await waitForAnyButton(attempt);
            if (!anyButton) {
              loadState = {
                progressed: true, clicked: false, requestObserved: false, responseObserved: false,
                nativeRequestDelta: 0, nativeSuccessDelta: 0, nativeAuth401Delta: 0,
                buttonGone: true, buttonReady: false, addedRoots: [], noButtonBeforeClick: true
              };
              break;
            }
            retries++;
            progress("waiting-button", { attempt: attempt + 1 });
            continue;
          }

          loadState = await clickAndWaitForNativeBatch(currentButton, capture.orderSet, {
            synthetic: attempt > 0,
            attempt
          });
          nativeGuard();
          if (loadState.clicked) capture.clicked++;
          nativeRequests += Number(loadState.nativeRequestDelta || 0);
          nativeSuccesses += Number(loadState.nativeSuccessDelta || 0);
          authRaces += Number(loadState.nativeAuth401Delta || 0);
          if (attempt) retries++;
          progress(attempt ? "retrying" : "loading", {
            attempt: attempt + 1,
            httpStatus: Number(loadState.httpStatus || 0) || 0
          });

          if (loadState.authRace || Number(loadState.httpStatus || 0) === 401) {
            const responseAt = Number(loadState.responseAt || Date.now());
            const refreshTimeout = Number(loadState.timing?.authRefreshMs || currentTiming(attempt).authRefreshMs);
            progress("auth-refresh-wait", { authRace: true, authRefreshTimeoutMs: refreshTimeout });

            const refreshed = await waitForNativeAuthRefresh(responseAt, refreshTimeout);
            if (!refreshed) {
              authRefreshTimeouts++;
              authRefreshTimedOut = true;
              progress("auth-refresh-timeout", { authRace: true });
              break;
            }

            authRefreshes++;
            progress("auth-refreshed", { authAt: refreshed.authAt });
            // SpicyChat often remounts/replaces the button after refreshing auth.
            // Do not reuse the pre-401 element; wait for a fresh live control.
            await waitForReadyButton(attempt + 1);
            continue;
          }

          const status = Number(loadState.httpStatus || 0) || 0;
          if (status >= 400) {
            nonAuthHttpError = status;
            if (status === 408 || status === 425 || status === 429 || status >= 500) {
              await DS.sleep?.(Math.min(3000, 450 * (attempt + 1)));
              continue;
            }
            break;
          }

          if (loadState.progressed) break;

          // No request means the click missed SpicyChat's current React handler.
          // A request with no completed response can simply be a busy giant DOM,
          // so let the adaptive timeout/backoff grow before the next live click.
          await DS.sleep?.(loadState.requestObserved ? Math.min(1800, 450 + attempt * 300) : 250);
        }

        if (capture.cancelled || lock?.cancelled || lock?.stopReason) {
          reason = "cancelled";
          break;
        }

        if (authRefreshTimedOut) {
          reconcileMounted([]);
          messages = capturedMessagesFromSession(capture);
          reason = "native-auth-refresh-timeout";
          break;
        }

        if (nonAuthHttpError && !loadState?.progressed) {
          reconcileMounted([]);
          messages = capturedMessagesFromSession(capture);
          reason = `native-http-${nonAuthHttpError}`;
          break;
        }

        if (loadState?.noButtonBeforeClick) {
          reconcileMounted([]);
          reason = "native-end-unverified";
          break;
        }

        const addedNow = reconcileMounted(loadState?.addedRoots || []);
        const growth = capture.order.length - beforeCount;
        const grew = growth > 0 || addedNow > 0;
        if (grew) {
          zeroGrowthLoads = 0;
          capture.stalled = 0;
        } else {
          zeroGrowthLoads++;
        }

        messages = capturedMessagesFromSession(capture);
        progress("captured", { httpStatus: Number(loadState?.httpStatus || 0) || 0 });

        // A successful response that removes the load button without adding IDs
        // is an exhausted active-history page. This is valid even when
        // SpicyChat's displayed count differs because of regenerations/replaced
        // messages; completion follows the active message chain, not the badge.
        if (!grew && loadState?.nativeSuccessDelta > 0 && loadState?.buttonGone) {
          const returned = await waitForAnyButton(0);
          reconcileMounted([]);
          messages = capturedMessagesFromSession(capture);
          if (!returned) {
            reason = "complete";
            break;
          }
        }

        if (!grew) {
          capture.stalled++;
          if (loadState?.requestObserved && !loadState?.responseObserved) reason = "native-response-timeout";
          else reason = loadState?.requestObserved ? "native-no-growth" : "native-no-request";
          break;
        }

        let nextButton = findLoadPreviousMessagesButton();
        if (!nextButton) nextButton = await waitForAnyButton(0);
        reconcileMounted([]);
        messages = capturedMessagesFromSession(capture);
        if (!nextButton) {
          reason = Number(loadState?.nativeSuccessDelta||0)>0 ? "complete" : "native-end-unverified";
          break;
        }

        if (zeroGrowthLoads >= 2) {
          reason = "stalled";
          break;
        }

        await DS.sleep?.(0);
      }

      reconcileMounted([]);
      messages = capturedMessagesFromSession(capture);

      let remainingButton = findLoadPreviousMessagesButton();
      if (!remainingButton && reason === "complete") remainingButton = await waitForAnyButton(0);
      const complete = !remainingButton && reason === "complete";
      if (!complete && reason === "complete") reason = "limit";
      const mountedMessages = document.querySelectorAll("div[id^='message-']").length;
      const elapsedMs = Math.round(performance.now() - started);
      persistStats();

      const result = {
        session: capture,
        messages,
        clicked: capture.clicked,
        complete,
        cancelled: reason === "cancelled",
        reason,
        source: "dom",
        messageCount: messages.length,
        initialMountedMessages,
        mountedMessages,
        parsedRoots,
        retries,
        nativeRequests,
        nativeSuccesses,
        authRaces,
        authRefreshes,
        authRefreshTimeouts,
        resumes: resumeCount,
        elapsedMs
      };

      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.chatExportNativeRuns = Number(perf.chatExportNativeRuns || 0) + 1;
      perf.chatExportNativeLastMessages = messages.length;
      perf.chatExportNativeLastMounted = mountedMessages;
      perf.chatExportNativeLastParsedRoots = parsedRoots;
      perf.chatExportNativeLastRetries = retries;
      perf.chatExportNativeLastRequests = nativeRequests;
      perf.chatExportNativeLastSuccesses = nativeSuccesses;
      perf.chatExportNativeLastAuthRaces = authRaces;
      perf.chatExportNativeLastAuthRefreshes = authRefreshes;
      perf.chatExportNativeLastAuthRefreshTimeouts = authRefreshTimeouts;
      perf.chatExportNativeLastResumes = resumeCount;
      perf.chatExportNativeLastMs = elapsedMs;
      perf.chatExportNativeLastReason = reason;

      DS.diagOperationEnd?.(token, {
        outcome: reason,
        counts: { scanned: parsedRoots, changed: messages.length, skipped: 0, errors: complete || reason === "cancelled" ? 0 : 1 },
        extra: {
          source: "dom", initialMountedMessages, mountedMessages, retries, nativeRequests, nativeSuccesses,
          authRaces, authRefreshes, authRefreshTimeouts, resumes: resumeCount, elapsedMs
        }
      });
      return result;
    } finally {
      persistStats();
      document.documentElement.removeAttribute("data-ds-chat-export-native-loading");
      if (ownsHistoryPause) {
        DS.state.bulkChatHistoryLoadActive = false;
        DS.setClassState?.(document.documentElement, "ds-qol-history-loading", false);
        DS.state.bulkChatHistoryLoadNeedsRefresh = false;
        DS.state.messageDirtyRoots?.clear?.();
        if (DS.state.messageDirtyQueue) DS.state.messageDirtyQueue.length = 0;

        const counters = DS.state?.runtimePerformance || (DS.state.runtimePerformance = {});
        counters.chatExportHistoryCatchupSkips = Number(counters.chatExportHistoryCatchupSkips || 0) + 1;
      }
    }
  }



  // Record only browser state and fixed error categories, never clipboard text,
  // chat identifiers, or browser error messages.
  function clipboardErrorKind(error) {
    const name = String(error?.name || '');
    return ['NotAllowedError','SecurityError','NotSupportedError','AbortError','TypeError','DataError','InvalidStateError'].includes(name) ? name : 'other';
  }

  async function copyTextValue(text, { active = () => true, diagnostics = null } = {}) {
    const value = String(text || "");
    const note = (key, value) => { if (diagnostics) diagnostics[key] = value; };
    const fallback = () => {
      if (!active()) return false;
      const helper = document.createElement("textarea");
      helper.value = value;
      helper.readOnly = true;
      helper.inputMode = "none";
      helper.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.appendChild(helper);
      try {
        helper.focus({preventScroll:true});
        helper.select();
        helper.setSelectionRange(0,value.length);
        const ok = document.execCommand("copy") === true;
        note('legacyCopy', ok ? 'copied' : 'rejected');
        if (ok) note('clipboardMethod', 'legacy');
        return ok;
      } catch (error) { note('legacyCopy', clipboardErrorKind(error)); return false; }
      finally { helper.remove(); }
    };
    if (!active()) return false;
    // WebView clipboard permission can fail asynchronously. Try the existing
    // synchronous copy API while an actual button click is still active.
    if (DS.isNativeAndroidStorage?.() && navigator.userActivation?.isActive !== false && fallback()) return true;
    if (typeof navigator.clipboard?.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(value);
        note('writeText', 'copied'); note('clipboardMethod', 'writeText');
        return true;
      } catch (error) { note('writeText', clipboardErrorKind(error)); }
    } else note('writeText', 'unavailable');
    return fallback();
  }

  // Start the permission-sensitive request during the original Copy gesture.
  // Supply a Blob only after complete history has been verified and formatted.
  // This avoids losing transient activation during network/storage work. Never
  // write an empty placeholder, partial history or a different conversation.
  function startChatClipboard() {
    const diagnostics = {
      initialActivation: navigator.userActivation?.isActive ?? null,
      initialFocus: document.hasFocus?.() ?? null,
      deferredClipboard: 'unavailable'
    };
    let pending = null, resolvePayload, rejectPayload, payloadSettled = false, delivered = false;
    const cancel = () => {
      if (!rejectPayload || payloadSettled) return;
      payloadSettled = true;
      rejectPayload(new Error('Copy cancelled before verified text was ready'));
    };
    if (DS.isNativeAndroidStorage?.() || DS.getPlatformEnvironment?.()?.android) {
      diagnostics.deferredClipboard = 'android-legacy';
    } else if (diagnostics.initialActivation === false || diagnostics.initialFocus === false) {
      diagnostics.deferredClipboard = 'no-active-gesture-or-focus';
    } else if (typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
      const payload = new Promise((resolve, reject) => { resolvePayload = resolve; rejectPayload = reject; });
      // Some browsers reject write before they consume the supplied promise.
      // Always handle both rejections, including cancellation before retrieval.
      payload.catch(() => {});
      try {
        pending = Promise.resolve(navigator.clipboard.write([new ClipboardItem({'text/plain': payload})])).then(
          () => ({ok:true}), error => ({ok:false, reason:clipboardErrorKind(error)})
        );
        diagnostics.deferredClipboard = 'requested';
      } catch (error) {
        diagnostics.deferredClipboard = clipboardErrorKind(error);
        cancel();
      }
    }
    return {
      diagnostics, cancel,
      async write(text, active) {
        diagnostics.finalActivation = navigator.userActivation?.isActive ?? null;
        diagnostics.finalFocus = document.hasFocus?.() ?? null;
        if (!active()) { cancel(); return false; }
        if (pending && !payloadSettled) {
          try {
            const blob = new Blob([String(text || '')], {type:'text/plain'});
            payloadSettled = true;
            resolvePayload(blob); delivered = true;
          } catch (error) { diagnostics.deferredClipboard = clipboardErrorKind(error); cancel(); }
          const result = await pending;
          if (result.ok && delivered && active()) {
            diagnostics.deferredClipboard = 'copied'; diagnostics.clipboardMethod = 'deferred';
            return true;
          }
          diagnostics.deferredClipboard = result.ok ? 'finished-after-stop' : result.reason;
        }
        return active() && await copyTextValue(text, {active, diagnostics});
      }
    };
  }

  async function downloadText(text, mime, filename) {
    if (typeof DS.downloadTextFile !== "function") return { ok: false, error: "Download helper unavailable." };
    try { return await DS.downloadTextFile(text, filename, mime, { requestPermission: true }); }
    catch (error) { return { ok: false, error: String(error?.message || error) }; }
  }

  function printHtml(html) {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "1px";
    frame.style.height = "1px";
    frame.style.border = "0";
    frame.style.opacity = "0";
    frame.style.pointerEvents = "none";

    const cleanup = () => {
      try { frame.remove(); } catch {}
      try { URL.revokeObjectURL(url); } catch {}
    };

    frame.addEventListener("load", () => {
      setTimeout(() => {
        try {
          const printWindow = frame.contentWindow;
          if (!printWindow) throw new Error("Print frame unavailable");
          printWindow.focus();
          printWindow.print();
          setTimeout(cleanup, 1000);
        } catch {
          cleanup();
          DS.setQuickStatus?.("Print failed. Download the HTML and print it from the browser.");
        }
      }, 150);
    }, { once: true });
    frame.addEventListener("error", () => {
      cleanup();
      DS.setQuickStatus?.("Print failed. Download the HTML and print it from the browser.");
    }, { once: true });
    frame.src = url;
    document.documentElement.appendChild(frame);
  }

  function makeExportSelect(id, labelText, values) {
    const label = document.createElement("label");
    label.appendChild(document.createTextNode(labelText));
    const select = document.createElement("select");
    select.id = id;
    for (const [value, text] of values) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      select.appendChild(option);
    }
    label.appendChild(select);
    return { label, select };
  }

  function makeExportCheckbox(id, labelText) {
    const label = document.createElement("label");
    label.className = "ds-export-check";
    const input = document.createElement("input");
    input.id = id;
    input.type = "checkbox";
    label.appendChild(input);
    label.appendChild(document.createTextNode(` ${labelText}`));
    return { label, input };
  }

  function makeExportButton(id, text, ariaLabel = "") {
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.textContent = text;
    if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
    return button;
  }

  // Generate one bounded fragment at a time. File System Access streams directly
  // to a user-chosen file on supporting browsers; Blob fallback buffers the
  // output bytes, not a second entire transcript string.
  function streamExportHeader(data, opts, count) {
    if(opts.format==='json'||opts.format==='json.gz'){
      const base=JSON.parse(jsonData({...data,messages:[]},opts));
      delete base.messages;
      if(base.history)base.history.messageCount=count;
      return JSON.stringify(base).slice(0,-1)+',"messages":[';
    }
    if(opts.format==='markdown')return makeMarkdown({...data,messages:[]},opts).replace(/No chat messages found\.$/,'');
    if(opts.format==='html')return makeHtml({...data,messages:[]},opts).replace(/<p>No chat messages found\.<\/p><\/section><\/main><\/body><\/html>$/,'');
    return makePlainText({...data,messages:[]},opts).replace(/No chat messages found\.$/,'');
  }
  function streamExportFragment(data, opts, rows, offset) {
    if(!rows.length)return '';
    if(opts.censored&&typeof DS.censorChatExportText==='function')rows=rows.map(m=>({...m,text:DS.censorChatExportText(m.text,m.role||m.speaker)}));
    const body={...data,messages:rows};
    const options={...opts,offset,bodyOnly:true,streamAvatars:true};
    if(opts.format==='json'||opts.format==='json.gz'){const messageOpts={...opts,verifiedPositions:verifiedExportPositions(data)};return (offset?',':'')+rows.map((message,i)=>JSON.stringify(jsonMessageEntry(message,messageOpts,offset+i))).join(',');}
    if(opts.format==='markdown')return makeMarkdown(body,options)+'\n\n';
    if(opts.format==='html')return makeHtml(body,options)+'\n';
    return makePlainText(body,options)+'\n\n';
  }
  function exportFormatSpec(format) {
    return format==='json.gz'?{ext:'json.gz',mime:'application/gzip'}:format==='json'?{ext:'json',mime:'application/json;charset=utf-8'}:format==='markdown'?{ext:'md',mime:'text/markdown;charset=utf-8'}:format==='html'?{ext:'html',mime:'text/html;charset=utf-8'}:{ext:'txt',mime:'text/plain;charset=utf-8'};
  }
  async function* checkpointReadBatches(status, {idsOnly=false,newestFirst=false}={}) {
    const ids=status.checkpointIds;
    const order=checkpointPageOrder(status,newestFirst);
    let pending=[];
    while(true){
      while(pending.length<4){const next=order.next();if(next.done)break;pending.push(next.value);}
      if(!pending.length)break;
      const response=await exportCheckpointCall(ids,'page-batch',{jobId:status.jobId,revision:status.revision,pageNumbers:pending,idsOnly});
      const records=response.pages;
      if(!Array.isArray(records)||!records.length||records.length>pending.length||records.some((r,i)=>r?.number!==pending[i]||!r.page))throw Error('Invalid saved page batch. Capture retained.');
      pending=pending.slice(records.length);
      for(const record of records)yield record.page;
    }
    const latest=(await exportCheckpointCall(ids,'get')).job;
    if(latest?.jobId!==status.jobId||latest.revision!==status.revision)throw Error('Saved capture changed during export. Reopen Export; checkpoint retained.');
  }
  async function* checkpointExportRows(status, includeOoc, metadata, onPage, recover=false, includeGeneration=true) {
    const ids=status.checkpointIds;
    const groupEvidence=currentGroupProfile()?groupSpeakerEvidence({}):null;
    let readPages=0;const context={budget:recover?1000:0};
    const off=status.savedGraphAudit?.graphVerified&&status.savedGraphAudit.jobId===status.jobId&&status.savedGraphAudit.revision===status.revision&&status.savedGraphAudit.offBranchCount&&Array.isArray(status.branchOffIds)?new Set(status.branchOffIds):null;
    for await(const page of checkpointReadBatches(status)){
      const messages=checkpointRowsWithParents(page);
      const rows=[];
      for(let i=messages.length-1;i>=0;i--){
        const m=groupExportRow(messages[i],groupEvidence);
        if(!exportMessageAllowed(m,{chatExportIncludeOocDirectives:includeOoc}))continue;
        rows.push(off?{...m,branchMembership:off.has(m.id)?'off-branch':'active-chain'}:m);
      }
      if(recover)await recoverExportModels(rows,metadata,ids,context);
      for(const m of rows)m.metadata=exportMetadataFor(m,metadata,ids);
      yield rows;onPage?.(++readPages);
    }
  }
  async function downloadStreamedChat(data, opts, {disk=false,onProgress=()=>{}}={}) {
    const status=data.captureStatus||{};
    const spec=exportFormatSpec(opts.format);
    const filename=`${safeBaseName(data.botInfo?.name)}-chat-export${status.complete===false?'-partial':''}.${spec.ext}`;
    const total=disk?Number(data.messageCount||0):data.messages.length;
    const diag=DS.diagOperationStart?.('chat-export','api-export-file',{jobId:status.jobId,format:opts.format,count:total});
    const phaseStarted=performance.now();
    let offset=0,writer=null,downloadStarted=false,serializeCpuMs=0,encodeCpuMs=0,pageReadWallMs=0,sinkWriteWallMs=0,pipelineWallMs=0,confirmationWallMs=0,outputBytes=0;
    const phaseMetrics=()=>({fileGenerationWallMs:Math.round(pipelineWallMs),compressionPipelineWallMs:opts.format==='json.gz'?Math.round(pipelineWallMs):null,fileTotalWallMs:Math.round(performance.now()-phaseStarted),serializationCpuMs:Math.round(serializeCpuMs),encodingCpuMs:Math.round(encodeCpuMs),pageReadWallMs:Math.round(pageReadWallMs),pipelineWallMs:Math.round(pipelineWallMs),compressionEnabled:opts.format==='json.gz',sinkWriteWallMs:Math.round(sinkWriteWallMs),downloadConfirmationWallMs:Math.round(confirmationWallMs),outputBytes});
    try{
      if(opts.format==='json.gz'&&typeof CompressionStream!=='function')throw Error('This browser does not provide GZIP compression. Select JSON instead.');
      // The picker must be invoked while the actual user click is still active.
      if(opts.fileHandle){writer=await opts.fileHandle.createWritable();}
      else if(typeof window.showSaveFilePicker==='function'&&opts.streamToDisk===true){
        const handle=await window.showSaveFilePicker({suggestedName:filename});writer=await handle.createWritable();
      }
      if(disk&&opts.includeBotInfo){data={...data,botInfo:await collectAvailableBotInfo()};}
      if(disk)data=await attachExportMemories(data,opts,onProgress,()=>exportSameChat(status.checkpointIds));
      const metadata=disk?await loadGenerationMetadata():{};
      const batches=disk?checkpointExportRows(status,data.includesOocDirectives,metadata,undefined,opts.includeGenerationDetails&&!opts.censored,opts.includeGenerationDetails): (async function*(){for(let i=0;i<data.messages.length;i+=200)yield data.messages.slice(i,i+200);})();
      async function* fragments(){
        let t=performance.now();const header=streamExportHeader(data,opts,total);serializeCpuMs+=performance.now()-t;yield header;
        const source=batches[Symbol.asyncIterator]();let lastProgress=-Infinity;
        while(true){
          t=performance.now();const next=await source.next();pageReadWallMs+=performance.now()-t;if(next.done)break;const rows=next.value;
          if(disk&&!exportSameChat(status.checkpointIds))throw Error('Conversation changed; export stopped. Checkpoint retained.');
          if(rows.length){t=performance.now();const fragment=streamExportFragment(data,opts,rows,offset);serializeCpuMs+=performance.now()-t;yield fragment;offset+=rows.length;}
          if(offset===total||performance.now()-lastProgress>=150){lastProgress=performance.now();onProgress(`${opts.format==='json.gz'?'Compressing':'Preparing file'} · ${offset.toLocaleString()} / ${total.toLocaleString()} messages`);}
          // A disk read provides an asynchronous yield. For memory-backed
          // exports, yield periodically so the UI remains responsive.
          if(!disk&&offset%2000===0)await DS.sleep?.(0);
        }
        if(offset!==total)throw Error(`Saved message count changed (${offset} / ${total}); file not marked successful.`);
        if(opts.format==='json'||opts.format==='json.gz')yield ']}';
        else if(opts.format==='html')yield '</section></main></body></html>';
      }
      const iterator=fragments();const encoder=new TextEncoder();
      let stream=new ReadableStream({async pull(controller){try{const r=await iterator.next();if(r.done)controller.close();else {const t=performance.now();const bytes=encoder.encode(r.value);encodeCpuMs+=performance.now()-t;controller.enqueue(bytes);}}catch(error){controller.error(error);}},cancel(){return iterator.return?.();}});
      if(opts.format==='json.gz')stream=stream.pipeThrough(new CompressionStream('gzip'));
      const pipeStart=performance.now();let outcome='download-unconfirmed';
      if(writer){
        const fileWriter=writer;
        await stream.pipeTo(new WritableStream({async write(bytes){const t=performance.now();try{await fileWriter.write(bytes);outputBytes+=bytes.byteLength;}finally{sinkWriteWallMs+=performance.now()-t;}},async close(){const t=performance.now();try{await fileWriter.close();}finally{sinkWriteWallMs+=performance.now()-t;}},abort:reason=>fileWriter.abort(reason)}));
        pipelineWallMs=performance.now()-pipeStart;writer=null;downloadStarted=true;outcome='file-saved';onProgress('File saved successfully. Checkpoint retained.');
      }else{
        const blob=await new Response(stream,{headers:{'Content-Type':spec.mime}}).blob();
        pipelineWallMs=performance.now()-pipeStart;outputBytes=blob.size;
        onProgress(`Preparing browser download · ${(blob.size/1048576).toFixed(1)} MiB`);
        const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;
        try{document.documentElement.append(a);a.click();downloadStarted=true;}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
        onProgress('Download requested. Checking browser confirmation if available…');
        const confirmStart=performance.now();
        // No new required permission. Exact blob URL only; on browsers that
        // omit blob downloads from the API we continue to report unconfirmed.
        if(status.checkpointIds){
          for(let attempt=0;attempt<6;attempt++){
            if(attempt)await new Promise(resolve=>setTimeout(resolve,1000));
            const result=await exportCheckpointCall(status.checkpointIds,'download-status',{blobUrl:url}).catch(()=>({state:'unavailable'}));
            if(result.state==='complete'){outcome='download-completed';break;}
            if(result.state==='interrupted'){outcome='download-interrupted';break;}
            if(result.state==='unavailable')break;
            if(result.state==='in_progress')outcome='download-in-progress';
          }
        }
        confirmationWallMs=performance.now()-confirmStart;
        onProgress(outcome==='download-completed'?'Browser confirmed download completed. Checkpoint retained.':outcome==='download-interrupted'?'Browser reported an interrupted download. Retry from the saved capture.':outcome==='download-in-progress'?'Download still in progress. Completion not yet confirmed; checkpoint retained.':'Download requested. Browser save completion is not confirmed; checkpoint retained.');
      }
      DS.diagOperationEnd?.(diag,{outcome,counts:{scanned:offset},meta:{jobId:status.jobId,format:opts.format,...phaseMetrics(),timingNote:'Pipeline wall includes overlapping reads, serialization, compression and output; compression CPU is not independently observable.'}});
      const timings=phaseMetrics();
      onProgress(`${outcome==='file-saved'?'File saved successfully':outcome==='download-completed'?'Browser confirmed download completed':outcome==='download-interrupted'?'Browser reported an interrupted download':outcome==='download-in-progress'?'Download still in progress; completion unconfirmed':'Download requested; completion unconfirmed'}. File generation: ${formatExportDuration(timings.fileGenerationWallMs)} · Download confirmation: ${formatExportDuration(timings.downloadConfirmationWallMs)}.${status.checkpoint?' Checkpoint retained.':''}`);
      return {ok:outcome!=='download-interrupted',downloadStarted,outcome,timings};
    }catch(error){
      if(writer)try{await writer.abort();}catch{}
      const message=String(error?.message||error);onProgress(`File not confirmed: ${message}. Saved capture retained; retry without fetching again.`);
      DS.diagOperationEnd?.(diag,{outcome:'file-error',counts:{scanned:offset,errors:1},meta:{jobId:status.jobId,format:opts.format,...phaseMetrics(),errorKind:String(error?.name||'file-error')}});
      return {ok:false,error:message};
    }
  }
  async function withSavedCheckpoint(status,task){
    const ids=status.checkpointIds;
    return navigator.locks.request(`dsq-export:${ids.characterId}:${ids.conversationId}`,{ifAvailable:true},async owned=>{
      if(!owned)throw Error('Another tab is using this capture.');
      try{return await task();}finally{await exportCheckpointCall(ids,'release').catch(()=>{});}
    });
  }
  async function showSavedChainAudit(status,onProgress){
    return withSavedCheckpoint(status,async()=>{
      const terminal=['api-exhausted','api-chain-start'].includes(status.reason);
      const local=terminal?await auditSavedGraph(status,onProgress):null;
      const report=local?local.report:await auditCheckpointChain(status,onProgress);
      if(local)Object.assign(status,graphAuditStatus(status,local));
      else status.savedChainAudit=report;
      const copied=await copyTextValue(JSON.stringify(report,null,2));
      if(local){onProgress(`${graphCountNote(status)}. ${status.complete?'Saved capture ready to export.':'Capture remains unverified for normal export.'} ${copied?'Privacy-safe report copied.':'Report included in JSON export.'}`);return report;}
      const first=report.examples[0];
      onProgress(`Checked ${report.linksChecked.toLocaleString()} links · ${report.contradictions} contradictions · ${report.missingLinkEvidence} rows without link evidence.${first?` First mismatch: page ${first.from.page}, row ${first.from.row} → ${first.observed?`page ${first.observed.page}, row ${first.observed.row}`:'API end'} (${first.reason}).`:''} ${copied?'Privacy-safe report copied.':'Could not copy report; download JSON to include the audit.'}`);
      return report;
    });
  }
  function messageRoleCounts(rows, counts={user:0,bot:0,other:0,offBranch:0}){
    for(const row of rows||[]){
      if(row.branchMembership==='off-branch'){counts.offBranch++;continue;}
      if(row.role==='user')counts.user++;
      else if(['bot','assistant','character','ai'].includes(row.role))counts.bot++;
      else counts.other++;
    }
    return counts;
  }
  function roleCountLabel(counts,verified){
    const total=counts.user+counts.bot+counts.other;
    return `${verified?'Verified captured active-chain posts':'Available captured posts (not verified total)'}: ${total.toLocaleString()} · User: ${counts.user.toLocaleString()} · Bot(s): ${counts.bot.toLocaleString()}${counts.other?' · Unknown/other: '+counts.other.toLocaleString():''}${counts.offBranch?' · Off-branch rows excluded: '+counts.offBranch.toLocaleString():''}`;
  }
  async function showLargeCheckpointModal(status, settings) {
    if(!exportSameChat(status.checkpointIds))return;
    document.getElementById('ds-chat-export-modal')?.remove();
    const modal=document.createElement('div');modal.id='ds-chat-export-modal';bindExportModalRoute(modal);
    const backdrop=document.createElement('div');backdrop.className='ds-export-backdrop';
    const dialog=document.createElement('div');dialog.className='ds-export-dialog ds-export-dialog-v2';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label','Large chat export');
    const head=document.createElement('div');head.className='ds-export-head';
    const details=document.createElement('div');const title=document.createElement('h2');title.textContent=status.previousRecoveryBackup?'Previous saved backup — not current history':'Large chat export';
    const summary=document.createElement('p');const note=document.createElement('p');
    note.textContent=status.previousRecoveryBackup?'This is the earlier saved snapshot, not a verified export of the current conversation. Recovery progress remains separate. Download the backup if needed, then continue recovery.':status.localGraphReview?'Saved history reviewed locally after an authenticated head check. No older messages were fetched again. Raw replies, including alternatives, are retained. This does not revalidate older server edits.':'Automatic preview is disabled. Full message pages are stored in this browser’s QoL IndexedDB, excluded from cloud sync. Export can append verified new messages automatically. Fresh API capture rechecks short chats before replacing saved data. Full paginated restarts require confirmation.';
    details.append(title,summary,note);const close=makeExportButton('ds-export-large-close','×','Close');head.append(details,close);
    const controls=document.createElement('div');controls.className='ds-export-controls';
    const format=makeExportSelect('ds-export-large-format','Format',[['json.gz','Compressed JSON (.json.gz)'],['json','JSON backup'],['text','Plain text'],['markdown','Markdown'],['html','HTML archive']]);
    format.select.value=typeof CompressionStream==='function'?'json.gz':'json';
    const layout=makeExportSelect('ds-export-large-layout','HTML layout',[['bubbles','Match current chat appearance'],['transcript','Clean transcript']]);layout.select.value=settings.chatExportHtmlLayout||'bubbles';
    const options=[['bot','Bot info',!!settings.chatExportIncludeBotInfo],['rulebook','Rulebook snapshot',!!settings.chatExportIncludeRulebook],['ruleState','Visible Rulebook state',!!settings.chatExportIncludeRulebookState],['memories','Native Memories (private snapshot)',settings.chatExportIncludeNativeMemories===true],['ooc','OOC/directives',!!settings.chatExportIncludeOocDirectives],['generation','Captured timestamps/model details',settings.chatExportIncludeGenerationDetails!==false],['numbers','Message numbers',settings.chatExportNumberMessages!==false],['avatars','Avatars',settings.chatExportIncludeAvatars!==false],['images','Message image links and metadata',!!settings.chatExportIncludeImageLinks],['censored','Censored copy',false]];
    const checks={};controls.append(format.label,layout.label);
    for(const [key,label,value] of options){const c=makeExportCheckbox('ds-export-large-'+key,label);c.input.checked=value;checks[key]=c.input;controls.append(c.label);}
    if(status.previousRecoveryBackup){checks.rulebook.checked=false;checks.ruleState.checked=false;checks.memories.checked=false;}
    checks.censored.disabled=!settings.enableChatWordCensor||!String(settings.chatWordCensorList||'').trim();
    const progress=document.createElement('p');progress.setAttribute('role','status');
    const actions=document.createElement('div');actions.className='ds-export-actions';
    const download=makeExportButton('ds-export-large-download',status.previousRecoveryBackup?'Download previous backup':status.complete?'Download saved capture':'Save partial capture');
    const save=makeExportButton('ds-export-large-save','Save directly to file…');save.hidden=typeof window.showSaveFilePicker!=='function';
    const resume=makeExportButton('ds-export-large-resume','Resume fetching');resume.hidden=status.terminal||['api-cursor-loop','api-no-progress'].includes(status.reason);
    const fresh=makeExportButton('ds-export-large-fresh','Start fresh capture…');
    const clear=makeExportButton('ds-export-large-clear','Clear saved capture…');
    const audit=makeExportButton('ds-export-large-audit','Audit saved chain / copy report');
    const roleCounts=makeExportButton('ds-export-large-role-counts','Count user / bot posts');
    const appendNew=makeExportButton('ds-export-large-append','Fetch new messages');appendNew.title='Append up to 25 API pages atomically if the saved head is found. Does not revalidate older edits.';appendNew.hidden=!status.terminal;
    const native=makeExportButton('ds-export-large-native','Load full chat through page (very slow)');
    if(status.previousRecoveryBackup){resume.hidden=false;resume.textContent='Continue recovery until verified';appendNew.hidden=true;fresh.hidden=true;clear.hidden=true;native.hidden=true;}
    const optimized=makeExportButton('ds-export-large-optimized','Copy for ChatGPT…');optimized.hidden=!!status.previousRecoveryBackup;
    actions.append(download,save,optimized,resume,appendNew,audit,roleCounts,fresh,native,clear);dialog.append(head,controls,progress,actions);modal.append(backdrop,dialog);document.documentElement.append(modal);
    let busy=false;
    const sync=()=>{download.textContent=status.previousRecoveryBackup?'Download previous backup':status.complete?'Download saved capture':'Save partial capture';const count=checks.ooc.checked?status.allActiveCount:status.standardCount;const difference=status.rawCountDifference;summary.textContent=`${count.toLocaleString()} exportable messages · ${status.rawUniqueCount.toLocaleString()} unique API rows · ${status.pages} saved pages · ${status.completeness}${difference===null?'':difference<0?` · ${-difference} more API rows than reported (advisory)`:difference>0?` · ${difference} fewer API rows than reported (advisory)`:' · native count agrees'}${status.headChanged?' · saved snapshot head changed since capture':''}${graphCountNote(status)?` · ${graphCountNote(status)}`:status.chainBreaks?` · ${status.chainBreaks} row-order mismatches (run local branch audit)`:''}${status.incrementalSnapshot?' · append-only snapshot, older history not revalidated':''}.`;layout.select.disabled=format.select.value!=='html';};
    const timingNote=document.createElement('p');timingNote.className='hint';timingNote.textContent=exportSessionSummary(status);dialog.insertBefore(timingNote,progress);
    checks.ooc.addEventListener('change',sync);format.select.addEventListener('change',sync);sync();
    const closeModal=()=>{if(!busy)modal.remove();};close.addEventListener('click',closeModal);backdrop.addEventListener('click',closeModal);
    async function runDownload(streamToDisk){
      if(busy||!exportSameChat(status.checkpointIds))return;
      if(!status.complete&&!confirm(status.previousRecoveryBackup?'Save the earlier snapshot as a backup? It has not been verified against current history.':'This capture is incomplete or unverified. Save it as a partial export anyway?'))return;
      busy=true;for(const b of actions.children)b.disabled=true;
      try{
        // Acquire the save destination inside the click's user activation by
        // building only synchronous metadata here; disk messages stream later.
        const opts={format:format.select.value,layout:layout.select.value,includeBotInfo:checks.bot.checked,includeRulebook:checks.rulebook.checked,includeRulebookState:checks.ruleState.checked,includeMemories:checks.memories.checked,includeGenerationDetails:checks.generation.checked,numberMessages:checks.numbers.checked,includeAvatars:checks.avatars.checked,includeImageLinks:checks.images.checked,censored:checks.censored.checked,streamToDisk};
        const snapshot={exportedAt:new Date().toISOString(),chatUrl:location.href,activePersonaAtExport:DS.readNativeActivePersona?.()||null,botInfo:collectBotInfo()||{},rulebook:checks.rulebook.checked?(DS.snapshotVisibleRulebook?.()||null):null,rulebookState:checks.ruleState.checked?collectVisibleRulebookState(collectMessages(settings)):null,appearanceTemplate:captureAppearanceTemplate(),messages:[],captureStatus:{...status,messages:undefined,filteredCount:status.rawUniqueCount-(checks.ooc.checked?status.allActiveCount:status.standardCount)},includesOocDirectives:checks.ooc.checked,messageCount:checks.ooc.checked?status.allActiveCount:status.standardCount};
        const ids=status.checkpointIds;
        const execute=async owned=>{if(!owned){progress.textContent='Another tab is using this checkpoint.';return;}const current=(await exportCheckpointCall(ids,'get')).job;if(current?.jobId!==status.jobId||current.revision!==status.revision)throw Error('Saved capture changed. Close and reopen Export.');snapshot.cloneAncestry=await DS.readVerifiedConversationClone?.(ids.conversationId,ids.characterId);snapshot.conversationType=snapshot.cloneAncestry?"cloned":await DS.readVerifiedConversationCreation?.(ids.conversationId,ids.characterId)?"new":"unknown";if(!exportSameChat(ids))throw Error('Conversation changed.');await downloadStreamedChat(snapshot,opts,{disk:true,onProgress:text=>progress.textContent=text});};
        // A picker invoked after a lock/metadata await may lose activation.
        // For direct-to-file the browser dialog is acquired up front instead.
        if(streamToDisk&&typeof window.showSaveFilePicker==='function'){
          const spec=exportFormatSpec(opts.format);const handle=await window.showSaveFilePicker({suggestedName:`${safeBaseName(snapshot.botInfo?.name)}-chat-export${status.complete?'':'-partial'}.${spec.ext}`});opts.fileHandle=handle;
        }
        // Before writing bytes, catch up exact conversation from authenticated API.
        // Explicit previous-backup downloads deliberately bypass this.
        if(!status.previousRecoveryBackup){
          const lock=beginExportLock();if(!lock)throw Error('Another export is running.');
          try{
            const updated=await loadExportHistory({session:{settings:{...settings,chatExportIncludeOocDirectives:checks.ooc.checked}},lock,mode:'api',allowFallback:false,continueRecovery:true,reviewSavedGraph:true,onProgress:p=>{progress.textContent=exportProgressText(p);}});
            if(!updated.checkpoint||!exportSameChat(ids))throw Error('Current checkpoint not verified.');
            if(!updated.complete&&opts.fileHandle&&status.complete)throw Error('Capture is now partial; reopen Export to choose a partial filename.');
            if(!updated.complete&&!confirm('Current API capture is still incomplete. Save as partial?'))return;
            status=updated;snapshot.captureStatus={...updated,messages:undefined,filteredCount:updated.rawUniqueCount-(checks.ooc.checked?updated.allActiveCount:updated.standardCount)};snapshot.messageCount=checks.ooc.checked?updated.allActiveCount:updated.standardCount;
            sync();
          }finally{endExportLock(lock);}
        }
        await navigator.locks.request(`dsq-export:${ids.characterId}:${ids.conversationId}`,{ifAvailable:true},execute);
      }catch(error){progress.textContent=`Export not confirmed: ${String(error?.message||error)}. Checkpoint retained.`;}
      finally{await exportCheckpointCall(status.checkpointIds,'release').catch(()=>{});busy=false;for(const b of actions.children)b.disabled=false;}
    }
    download.addEventListener('click',()=>runDownload(false));save.addEventListener('click',()=>runDownload(true));
    const localTask=async task=>{if(busy)return;busy=true;for(const b of actions.children)b.disabled=true;try{await task();}catch(error){progress.textContent=`${String(error?.message||error)} Saved capture retained; reopen to check its latest state.`;}finally{busy=false;for(const b of actions.children)b.disabled=false;}};
    optimized.addEventListener('click',()=>localTask(async()=>{
      const lock=beginExportLock();if(!lock)throw Error('Another export is running.');
      try{
        const prefs={...settings,chatExportIncludeOocDirectives:true,chatExportOptimizedInternal:true};
        const updated=await loadExportHistory({session:{settings:prefs},lock,mode:'api',allowFallback:false,revalidateAll:true,onProgress:p=>progress.textContent=exportProgressText(p)});
        if(!updated.complete||!exportLockRouteCurrent(lock)||!modal.isConnected)throw Error('Current history not verified.');
        const data=await buildExportData(prefs,updated.diskOnly?[]:updated.messages,updated);
        if(exportLockRouteCurrent(lock)&&modal.isConnected)showOptimizedDialog(data,prefs);
      }finally{endExportLock(lock);}
    }));
    roleCounts.addEventListener('click',()=>localTask(async()=>{
      const counts=await withSavedCheckpoint(status,async()=>{
        let result={user:0,bot:0,other:0,offBranch:0};
        for await(const rows of checkpointExportRows(status,checks.ooc.checked,{},undefined,false,false)){
          if(!modal.isConnected||!exportSameChat(status.checkpointIds))throw Error('Conversation changed.');
          messageRoleCounts(rows,result);
        }
        return result;
      });
      progress.textContent=roleCountLabel(counts,status.complete===true&&!status.previousRecoveryBackup);
    }));
    audit.addEventListener('click',()=>localTask(async()=>{await showSavedChainAudit(status,text=>progress.textContent=text);sync();}));
    appendNew.addEventListener('click',()=>localTask(async()=>{
      const result=await withSavedCheckpoint(status,()=>extendSavedCheckpoint(status,{...settings,chatExportIncludeOocDirectives:checks.ooc.checked},text=>progress.textContent=text));
      Object.assign(status,result.status);if(result.added){delete status.savedChainAudit;delete status.savedGraphAudit;delete status.branchOffIds;sync();}timingNote.textContent=exportSessionSummary(status);
      progress.textContent=result.added?`Saved ${result.added.toLocaleString()} new messages. Previous pages retained; older edits or regenerated branches are not revalidated.`:'No new rows before the saved head. Older history was not revalidated.';
    }));
    resume.addEventListener('click',()=>{if(!busy){modal.remove();DS.exportCurrentChat({historyMode:"api",continueRecovery:true});}});
    fresh.addEventListener('click',()=>{if(!busy){modal.remove();DS.exportCurrentChat({forceNew:true});}});
    native.addEventListener('click',()=>localTask(async()=>{
      if(!exportSameChat(status.checkpointIds))throw Error('Conversation changed; saved capture retained.');
      const mounted=await buildExportData(settings,collectMessages(settings),{source:'dom',complete:false,reason:'native-compatibility-ready'});
      if(!exportSameChat(status.checkpointIds)||!modal.isConnected)throw Error('Conversation changed; saved capture retained.');
      showExportModal(mounted);
    }));
    clear.addEventListener('click',async()=>{
      if(busy||!confirm('Delete the saved local export checkpoint for this conversation? This does not change the SpicyChat conversation or files you downloaded.'))return;
      try{await navigator.locks.request(`dsq-export:${status.checkpointIds.characterId}:${status.checkpointIds.conversationId}`,{ifAvailable:true},async owned=>{if(!owned)throw Error('Another tab is using this checkpoint.');await exportCheckpointCall(status.checkpointIds,'clear',{jobId:status.jobId,revision:status.revision});});modal.remove();DS.setQuickStatus?.('Local export checkpoint cleared.');}catch(error){progress.textContent=String(error?.message||error);}finally{await exportCheckpointCall(status.checkpointIds,'release').catch(()=>{});}
    });
  }

  function showExportModal(data, { copyReady = false } = {}) {
    document.getElementById("ds-chat-export-modal")?.remove();
    const settings = DS.state?.settings || {};
    const modal = document.createElement("div");
    modal.id = "ds-chat-export-modal";
    bindExportModalRoute(modal);

    const backdrop = document.createElement("div");
    backdrop.className = "ds-export-backdrop";

    const dialog = document.createElement("div");
    dialog.className = "ds-export-dialog ds-export-dialog-v2";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Chat export");

    const head = document.createElement("div");
    head.className = "ds-export-head";
    const headText = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = "Chat export";
    const count = document.createElement("p");
    const countNote = document.createElement("p");
    countNote.textContent = "Note: SpicyChat's displayed chat count may include deleted or replaced messages.";
    const postCounts=document.createElement("p");
    headText.append(title, count, postCounts, countNote);
    const closeButton = makeExportButton("ds-export-close", "×", "Close");
    head.append(headText, closeButton);

    const controls = document.createElement("div");
    controls.className = "ds-export-controls";
    const formatControl = makeExportSelect("ds-export-format", "Format", [
      ["text", "Plain text"],
      ["markdown", "Markdown"],
      ["html", "HTML archive"],
      ["json", "JSON backup"],
      ...(typeof CompressionStream === "function" && !DS.isNativeAndroidStorage?.() && !window.flutter_inappwebview?.callHandler && typeof window._dsRequestExport !== "function" ? [["json.gz", "Compressed JSON (.json.gz)"]] : []),
    ]);
    const layoutControl = makeExportSelect("ds-export-layout", "HTML layout", [
      ["bubbles", "Match current chat appearance"],
      ["transcript", "Clean transcript"],
    ]);
    const botInfoControl = makeExportCheckbox("ds-export-bot-info", "Bot info");
    const rulebookControl = makeExportCheckbox("ds-export-rulebook", "Rulebook snapshot (at export)");
    rulebookControl.label.title = "Exports the visible Rulebook name and HUD meters only, not the Rulebook's full instructions or historical state.";
    const rulebookStateControl = makeExportCheckbox("ds-export-rulebook-state", "Rulebook state (Story Moments / Story Time)");
    rulebookStateControl.label.title = "Exports visible Rulebook status changes attached to currently mounted chat messages. Does not reconstruct older events or export the full Rulebook.";
    const memoriesControl = makeExportCheckbox("ds-export-memories", "Native Memories (private snapshot)");
    memoriesControl.label.title="Reads current conversation Memories through the native API when copying, downloading or printing. Separate from history completeness; omitted from censored copies.";
    const oocControl = makeExportCheckbox("ds-export-ooc", "OOC/directives");
    const generationControl = makeExportCheckbox("ds-export-generation", "Captured timestamps/model details");
    const numbersControl = makeExportCheckbox("ds-export-numbers", "Message numbers");
    const avatarsControl = makeExportCheckbox("ds-export-avatars", "Avatars in HTML/JSON");
    const imageLinksControl = makeExportCheckbox("ds-export-image-links", "Message image links and metadata");
    imageLinksControl.label.title = "Includes accessible links and available native image metadata, including image prompts in uncensored JSON. Does not download image files.";
    const censoredControl = makeExportCheckbox("ds-export-censor", "Export censored copy (original by default)");
    controls.append(
      formatControl.label,
      layoutControl.label,
      botInfoControl.label,
      rulebookControl.label,
      rulebookStateControl.label,
      memoriesControl.label,
      oocControl.label,
      generationControl.label,
      numbersControl.label,
      avatarsControl.label,
      imageLinksControl.label,
      censoredControl.label,
    );

    const textarea = document.createElement("textarea");
    textarea.id = "ds-chat-export-text";
    textarea.spellcheck = false;
    textarea.readOnly = true;
    textarea.inputMode = "none";
    textarea.setAttribute("aria-label", "Read-only export preview");

    const actions = document.createElement("div");
    actions.className = "ds-export-actions";
    // Normal export always fetches the complete active history through the API
    // before this window is shown. A retry only appears when that automatic
    // fetch did not complete; page-loading is also visible for incomplete captures.
    const apiHistoryButton = makeExportButton("ds-chat-export-api-history", "Retry full chat fetch");
    const previousBackupButton=makeExportButton('ds-export-previous-backup','Open previous saved backup');
    previousBackupButton.hidden=true;
    const archivePresetButton = makeExportButton("ds-chat-export-archive-preset", "Archive / Recovery Lab");
    archivePresetButton.title = "Prepare a private JSON recovery backup. Adds evidence options without unchecking existing choices or changing saved defaults.";
    const copyButton = makeExportButton("ds-chat-export-copy", "Copy");
    const optimizedButton = makeExportButton("ds-chat-export-optimized", "Copy for ChatGPT…");
    const downloadButton = makeExportButton("ds-chat-export-download", "Download");
    const printButton = makeExportButton("ds-chat-export-print", "Print / Save PDF");
    const clearCheckpointButton = makeExportButton("ds-export-clear-checkpoint", "Clear saved capture…");
    const auditCheckpointButton=makeExportButton('ds-export-audit-checkpoint','Audit saved chain / copy report');
    const appendCheckpointButton=makeExportButton('ds-export-append-checkpoint','Fetch new messages');appendCheckpointButton.title='Append up to 25 API pages atomically if the saved head is found. Does not revalidate older edits.';
    actions.append(archivePresetButton, apiHistoryButton, previousBackupButton, copyButton, optimizedButton, downloadButton, printButton, appendCheckpointButton,auditCheckpointButton,clearCheckpointButton);

    const compatibility = document.createElement("details");
    compatibility.className = "ds-export-compatibility";
    const compatibilitySummary = document.createElement("summary");
    compatibilitySummary.textContent = "Advanced / Compatibility";
    const nativeWarning = document.createElement("p");
    nativeWarning.className = "ds-export-native-warning";
    nativeWarning.textContent = "Normal export already uses the fast API and keeps old history out of the live page. The page-loading method below is only for compatibility/testing and can become extremely slow or memory-heavy on large chats.";
    const compatibilityActions = document.createElement("div");
    compatibilityActions.className = "ds-export-actions";
    const recoveryBatchButton=makeExportButton("ds-export-recovery-batch","Continue one recovery batch");
    const recoveryAuditButton=makeExportButton('ds-export-staged-audit','Copy staged chain audit');recoveryAuditButton.hidden=true;
    const recoveryBoundaryButton=makeExportButton('ds-export-recovery-boundary','Repair saved boundary (one page)');recoveryBoundaryButton.hidden=true;
    actions.insertBefore(recoveryAuditButton,copyButton);actions.insertBefore(recoveryBoundaryButton,copyButton);
    recoveryBatchButton.hidden=true;
    const refreshApiButton = makeExportButton("ds-chat-export-refresh-api", "Refresh chat data (API)");
    const nativeHistoryButton = makeExportButton("ds-chat-export-native-history", "Load full chat through page (very slow)");
    const reloadChatButton = makeExportButton("ds-chat-export-reload-chat", "Reload chat to clear page-loaded history");
    reloadChatButton.hidden = true;
    actions.insertBefore(refreshApiButton, copyButton);
    compatibilityActions.append(recoveryBatchButton, nativeHistoryButton, reloadChatButton);
    compatibility.append(compatibilitySummary, nativeWarning, compatibilityActions);

    dialog.append(head, controls, textarea, actions, compatibility);
    modal.append(backdrop, dialog);
    document.documentElement.appendChild(modal);

    const format = formatControl.select;
    const layout = layoutControl.select;
    const botInfo = botInfoControl.input;
    const rulebook = rulebookControl.input;
    const rulebookState = rulebookStateControl.input;
    const memories = memoriesControl.input;
    const ooc = oocControl.input;
    const generation = generationControl.input;
    const numbers = numbersControl.input;
    const avatars = avatarsControl.input;
    const imageLinks = imageLinksControl.input;
    const censored = censoredControl.input;

    const defaultFormat = copyReady ? "text" : settings.chatExportDefaultFormat || "text";
    format.value = [...format.options].some(option=>option.value===defaultFormat) ? defaultFormat : "text";
    layout.value = settings.chatExportHtmlLayout || "bubbles";
    botInfo.checked = !!settings.chatExportIncludeBotInfo;
    rulebook.checked = !!settings.chatExportIncludeRulebook;
    rulebookState.checked = settings.chatExportIncludeRulebookState === true;
    memories.checked = settings.chatExportIncludeNativeMemories === true;
    ooc.checked = !!settings.chatExportIncludeOocDirectives;
    generation.checked = settings.chatExportIncludeGenerationDetails !== false;
    numbers.checked = settings.chatExportNumberMessages !== false;
    avatars.checked = settings.chatExportIncludeAvatars !== false;
    imageLinks.checked = settings.chatExportIncludeImageLinks === true;
    censored.checked = false; // Never turn this on without a fresh explicit choice.
    censored.disabled = !settings.enableChatWordCensor || !String(settings.chatWordCensorList || "").trim();
    censored.title = "Masks only message text. The original source remains unchanged.";

    let workingData = data;
    let pendingRecovery=data.captureStatus?.recoveryState||null;
    let historyBusy=data.captureStatus?.errorKind==='export-lock-busy';
    let activeLoadLock = null;
    let memoryActionBusy=false;
    let apiCapture = createCaptureSession(settings, data.captureStatus?.source === "api" ? (data.messages || []) : []);
    let nativeCapture = createCaptureSession(settings, collectMessages(settings));
    let activeCapture = data.captureStatus?.source === "dom" ? nativeCapture : apiCapture;
    let largePreviewSkipped = false;
    const LARGE_PREVIEW_MESSAGE_THRESHOLD = isAndroidExportHost() ? 750 : 3000;
    const PREVIEW_TEXT_LIMIT = isAndroidExportHost() ? 512*1024 : 2*1024*1024;
    const opts = () => ({ format: format.value, layout: layout.value, includeBotInfo: botInfo.checked, includeRulebook: rulebook.checked, includeRulebookState: rulebookState.checked, includeMemories: memories.checked, includeGenerationDetails: generation.checked, numberMessages: numbers.checked, includeAvatars: avatars.checked, includeImageLinks: imageLinks.checked, censored: censored.checked });
    const exportExt = () => format.value === "markdown" ? "md" : format.value === "json.gz" ? "json.gz" : format.value === "json" ? "json" : format.value === "html" ? "html" : "txt";
    let revealedCompatibility = false;
    const refresh = () => {
      // The user can enable the option inside Export even when the saved
      // preference was off at the time the preview was first prepared.
      if (rulebook.checked && !workingData.rulebook) workingData.rulebook = DS.snapshotVisibleRulebook?.() || null;
      if (rulebookState.checked && !workingData.rulebookState) workingData.rulebookState = collectVisibleRulebookState(workingData.messages);
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      let previewChars=0;
      largePreviewSkipped = workingData.messages.length >= LARGE_PREVIEW_MESSAGE_THRESHOLD || workingData.messages.some(message=>{
        previewChars+=String(message.text||'').length;
        return previewChars>PREVIEW_TEXT_LIMIT;
      });
      if (largePreviewSkipped) {
        textarea.value = `[Large chat: automatic preview disabled for ${workingData.messages.length} messages to avoid repeatedly building a huge export inside the live SpicyChat page. Copy/Download/Print will build the selected format once when requested.]`;
        perf.chatExportLastSerializeMs = 0;
        perf.chatExportLastSerializedChars = 0;
      } else {
        const serializeStarted = performance.now();
        const rendered = renderFormat(workingData, opts());
        const serializeMs = Math.round(performance.now() - serializeStarted);
        textarea.value = rendered.text;
        perf.chatExportLastSerializeMs = serializeMs;
        perf.chatExportLastSerializedChars = rendered.text.length;
      }
      const status = workingData.captureStatus;
      const totals=messageRoleCounts(workingData.messages);
      postCounts.textContent=roleCountLabel(totals,status?.source==='api'&&status.complete===true);
      if (!revealedCompatibility && (status?.source === 'api-error' || status?.complete === false)) {
        revealedCompatibility = true;
        compatibility.open = true;
      }
      clearCheckpointButton.hidden = !status?.checkpoint;
      auditCheckpointButton.hidden=!status?.checkpoint;
      appendCheckpointButton.hidden=!status?.checkpoint||!status?.terminal;
      const messageLabel = `${workingData.messages.length} ${status?.savedGraphAudit?"exportable":"active"} message${workingData.messages.length === 1 ? "" : "s"}`;
      if (status?.source === "api" && status?.complete) {
        count.textContent = `Chat ready · ${messageLabel} · ${graphCountNote(status)||"active API chain verified"}${status.rawCountDifference!==0?` · ${status.expectedCount||"unknown"} native reported (advisory)`:""}${status.filteredCount ? ` · ${status.filteredCount} API rows excluded by content/export filters` : ""}.`;
      } else if (status?.source === "api") {
        const raw = Number.isFinite(status.rawUniqueCount) ? ` · ${status.rawUniqueCount} unique API rows${status.expectedCount ? ` / ${status.expectedCount} reported` : ""}` : "";
        const omitted = status.filteredCount ? ` · ${status.filteredCount} excluded by content/export filters` : "";
        const difference = status.rawCountDifference;
        const explanation = difference < 0 ? ` ${-difference} more unique API rows than reported; this is not evidence of missing messages.` : difference > 0 ? ` ${difference} fewer API rows than reported; native counter may differ from active history; inspect chain evidence.` : "";
        count.textContent = `${messageLabel} available${raw}${omitted} · ${status.completeness || status.reason || "API capture"}: completeness unverified.${status.reason ? ` Stop: ${status.reason}.` : ""}${status.errorKind ? ` ${status.errorKind}${status.lastHttpStatus?` HTTP ${status.lastHttpStatus}`:""}.` : ""}${explanation}${status.headChanged || status.countChanged ? " Saved snapshot differs from current history; use Start fresh API capture if needed." : ""}${status.checkpoint ? " Local checkpoint retained." : ""}`;
      } else if (status?.source === "api-error") {
        count.textContent = pendingRecovery ? `${messageLabel} mounted messages (partial only) · ${status.error || "Recovery awaiting continuation"} ` : `${messageLabel} mounted messages available · API fetch interrupted: ${status.error || "unknown error"}. ${DS.isNativeAndroidStorage?.() ? "Retry full chat fetch (no durable checkpoint on this device)" : "Retry full chat fetch to resume saved progress when available"}, or use Load full chat through page. The current export may be incomplete.`;
      } else if (status?.source === "dom") {
        const nativeStats = status?.mountedMessages
          ? ` · ${status.mountedMessages} mounted${Number.isFinite(Number(status.nativeRequests)) ? ` · ${Number(status.nativeRequests)} request${Number(status.nativeRequests) === 1 ? "" : "s"}` : ""}${Number.isFinite(Number(status.nativeSuccesses)) ? ` · ${Number(status.nativeSuccesses)} success${Number(status.nativeSuccesses) === 1 ? "" : "es"}` : ""}${status.authRaces ? ` · ${status.authRaces} auth race${status.authRaces === 1 ? "" : "s"}` : ""}${status.authRefreshes ? ` · ${status.authRefreshes} auth refresh${status.authRefreshes === 1 ? "" : "es"}` : ""}${status.resumes ? ` · resumed ${status.resumes}×` : ""}`
          : "";
        count.textContent = `${messageLabel} · page compatibility load${nativeStats}${status?.complete ? " · complete" : " · incomplete"}.`;
      } else {
        count.textContent = `${messageLabel} available.`;
      }
      const reloadHidden = !(status?.source === "dom" && Number(status?.mountedMessages || 0) >= 250);
      if (reloadChatButton.hidden !== reloadHidden) reloadChatButton.hidden = reloadHidden;
      const canUseApiHistory = !!chatRouteIds().characterId;
      const historyAlreadyComplete = status?.source === "api" && !!status?.complete;
      const apiHidden = !canUseApiHistory || historyAlreadyComplete;
      if (apiHistoryButton.hidden !== apiHidden) apiHistoryButton.hidden = apiHidden;
      apiHistoryButton.textContent = pendingRecovery?.resumable ? "Continue recovery until verified" : pendingRecovery ? "Re-audit staged history" : status?.checkpoint ? "Retry / resume capture" : "Retry full chat fetch";
      previousBackupButton.hidden=!pendingRecovery;
      recoveryBatchButton.hidden=!pendingRecovery?.resumable;
      recoveryAuditButton.hidden=!pendingRecovery?.audit;
      recoveryBoundaryButton.hidden=!pendingRecovery?.audit?.canResume||pendingRecovery?.audit?.rootStatus==='explicit-root';
      if(pendingRecovery?.audit) count.textContent+=` · Local audit: ${pendingRecovery.audit.rawRows.toLocaleString()} raw rows / ${pendingRecovery.audit.uniqueIdentities.toLocaleString()} unique IDs / ${pendingRecovery.audit.verifiedActiveChainLength.toLocaleString()} head-reachable identities · ${pendingRecovery.audit.structuralIssues} structural issue indicator(s) · ${pendingRecovery.audit.repairAssessment}.`;
      if(pendingRecovery) count.textContent += ` · Recovery: ${Number(pendingRecovery.savedPages||0).toLocaleString()} pages / ${Number(pendingRecovery.savedRows||0).toLocaleString()} staged rows. Previous ${Number(pendingRecovery.priorRows||0).toLocaleString()}-row capture retained separately.${pendingRecovery.restarted?' The head changed; only the unpublished stage restarted.':''}`;
      const freshPrimary=canUseApiHistory&&!historyAlreadyComplete;
      if(freshPrimary&&actions.firstElementChild!==refreshApiButton)actions.prepend(refreshApiButton);
      refreshApiButton.textContent=freshPrimary?'Fresh API capture':'Start fresh API capture…';
      const refreshHidden = !canUseApiHistory;
      if (refreshApiButton.hidden !== refreshHidden) refreshApiButton.hidden = refreshHidden;
      const nativeHidden = status?.source === "dom" && status?.complete === true && !findLoadPreviousMessagesButton();
      if (nativeHistoryButton.hidden !== nativeHidden) nativeHistoryButton.hidden = nativeHidden;
      // Move the SAME button, retaining handlers, when a capture is incomplete.
      // Users should not have to discover the collapsed compatibility section.
      const primaryNative = status?.source === 'api-error' || status?.complete === false;
      const parent=primaryNative?actions:compatibilityActions;
      if(nativeHistoryButton.parentElement!==parent){if(primaryNative)actions.insertBefore(nativeHistoryButton,copyButton);else compatibilityActions.insertBefore(nativeHistoryButton,reloadChatButton);}
      nativeHistoryButton.textContent = status?.source==='dom' && !status.complete && nativeCapture.clicked ? "Resume page loading (very slow)" : "Load full chat through page (very slow)";
      if(pendingRecovery||status?.errorKind==='branch-recovery-page-limit'||status?.errorKind==='branch-recovery-size-limit'||/Automatic branch recovery reached/i.test(status?.error||'')) {
        nativeWarning.textContent = status?.errorKind==='branch-recovery-size-limit' ? "The recovery storage safety limit was reached. Open the previous backup before starting a reviewed fresh capture. Mounted messages remain a partial export." : "The saved capture could not yet be verified against current history. This does not prove an incompatible branch. Continue recovery until verified to run consecutive bounded batches while the chat is idle. You can pause at any time, or continue one batch in Advanced. If the head changes, recovery stops; the previous backup remains separate. Mounted messages are partial.";
      } else if (historyAlreadyComplete) {
        nativeWarning.textContent = "The active API conversation chain is verified. These controls are only for troubleshooting or compatibility testing; page-loading old messages is not needed for a normal export.";
      } else if (status?.source === "api-error") {
        nativeWarning.textContent = "The automatic API fetch failed. Retry full chat fetch first. If that still fails, Load full chat through page uses SpicyChat's own history button, but it mounts the conversation into the live page and can become extremely slow or memory-heavy on large chats.";
      } else {
        nativeWarning.textContent = "Page-loading is a separate capture using SpicyChat’s own Load Previous Messages control. It does not clear your saved API checkpoint. It can be extremely slow or memory-heavy on large chats; keep the page in the foreground.";
      }
      if(pendingRecovery?.audit){nativeWarning.textContent='Local audit is read-only. A pending tail parent is normal until the next page is verified. Repair saved boundary can try smaller requests and saves at most one verified page; continuing is explicit. No automatic splice, restart or promotion from audit alone.';}
      if(historyBusy){
        count.textContent = `${messageLabel} in previous preview${status?.complete===false?" (partial only)":""} · Another export operation is using this conversation. Finish or pause it, then retry here. Saved progress is retained.`;
        nativeWarning.textContent = "Wait for the active export to finish or pause it in its original tab. Retry resumes the saved capture; no fresh capture or page loading is needed for a lock conflict.";
      }
      if(!activeLoadLock?.active||historyBusy){
        refreshApiButton.disabled=historyBusy;
        nativeHistoryButton.disabled=historyBusy;
        recoveryBatchButton.disabled=historyBusy;recoveryAuditButton.disabled=historyBusy;recoveryBoundaryButton.disabled=historyBusy;
        previousBackupButton.disabled=historyBusy;
        clearCheckpointButton.disabled=historyBusy;
        appendCheckpointButton.disabled=historyBusy;
        auditCheckpointButton.disabled=historyBusy;
      }
      layout.disabled = format.value !== "html";
      printButton.disabled = format.value !== "html";
      downloadButton.textContent = `${status?.complete===false ? "Save partial" : "Download"} ${exportExt().toUpperCase()}`;
      if (DS.isNativeAndroidStorage?.() && !status?.checkpoint) countNote.textContent = "Android captures are held in memory; they cannot resume after closing or reloading. SpicyChat’s native count may differ from the active conversation chain.";
      if (status?.checkpoint) countNote.textContent = "Saved message pages stay local and are not cloud-synced. Export can refresh short captures or append verified new messages automatically. Fresh API capture rechecks short chats before replacing saved data. Full paginated restarts require confirmation.";
      if (status?.checkpoint) count.textContent += " " + exportSessionSummary(status);
      if(memories.checked){const m=memoryExportValue(workingData,opts());count.textContent+=m.status==='retrieved'||m.status==='empty-confirmed'?` · Memories: ${m.items.length} retrieved (separate snapshot).`:m.status==='not-fetched'?' · Memories will be read on export.':` · Memories: ${m.status}${m.reason?' ('+m.reason+')':''}.`;}
      if(status?.paginationRetries)count.textContent+=` · ${status.paginationRetries} smaller-page pagination ${status.paginationRetries===1?'retry':'retries'} (saved capture total).`;
      if(status?.reason==="local-permission-memory-limit")count.textContent+=" In-memory safety limit reached. Enable local resumable storage in QoL Settings for the complete history.";
      if (status?.reason === "android-in-memory-limit") count.textContent += " Android in-memory safety limit reached. This is a partial capture; use desktop for the full history.";
      if (largePreviewSkipped) count.textContent += " Large-chat preview disabled; export is built once on action.";
    };

    for (const control of [format, layout, botInfo, rulebook, rulebookState, memories, generation, numbers, avatars, imageLinks, censored]) control.addEventListener("change", refresh);
    ooc.addEventListener("change", async () => {
      const nextSettings = { ...settings, chatExportIncludeOocDirectives: ooc.checked, chatExportIncludeRulebook: rulebook.checked, chatExportIncludeRulebookState: rulebookState.checked };
      activeCapture.settings = nextSettings;
      if (workingData.captureStatus?.source === "api") {
        // API history is intentionally kept in memory rather than replaced by
        // the much smaller currently-mounted DOM slice. If the OOC/directive
        // filter changes, refresh the API capture automatically so the user
        // does not need a redundant manual "get full chat" step.
        try {
          await runHistoryMethod("api", apiHistoryButton, { automatic: true });
        } catch {
          refresh();
        }
        return;
      }
      const messages = collectMessages(nextSettings);
      const metadata = await loadGenerationMetadata();
      for (const message of messages) message.metadata = exportMetadataFor(message,metadata,chatRouteIds());
      workingData = { ...workingData, messages, includesOocDirectives: ooc.checked,
        captureStatus: { ...workingData.captureStatus, complete: false, source: "dom", reason: "mounted-ooc-change" } };
      refresh();
    });

    const close = () => {
      if (activeLoadLock?.active) {
        activeLoadLock.cancelled = true;
        activeCapture.cancelled = true;
        nativeCapture.cancelled = true;
        apiCapture.cancelled = true;
      }
      modal.remove();
    };
    backdrop.addEventListener("click", close);
    closeButton.addEventListener("click", close);
    const runHistoryMethod = async (method, button, { automatic = false, preserveRecoveryCapture = false, forceNew = false, continueRecovery = true, reviewRecovery=false, recoveryBoundaryOnly=false,revalidateAll=false } = {}) => {
      if(memoryActionBusy||historyBusy&&(method!=="api"||forceNew||!continueRecovery))return false;
      if (activeLoadLock?.active) {
        activeLoadLock.cancelled = true;
        activeCapture.cancelled = true;
        apiHistoryButton.textContent = "Cancelling…";
        refreshApiButton.textContent = "Cancelling…";
        nativeHistoryButton.textContent = "Cancelling…";
        return;
      }

      activeLoadLock = beginExportLock();
      if (!activeLoadLock) return false;
      activeCapture.cancelled = false;
      apiHistoryButton.disabled = true;
      recoveryBatchButton.disabled = true;recoveryAuditButton.disabled=true;recoveryBoundaryButton.disabled=true;
      refreshApiButton.disabled = true;
      nativeHistoryButton.disabled = true;
      if (button) {
        button.disabled = false;
        if (!automatic) button.textContent = "Cancel loading";
      }

      try {
        const nextSettings = { ...settings, chatExportIncludeOocDirectives: ooc.checked, chatExportIncludeRulebook: rulebook.checked, chatExportIncludeRulebookState: rulebookState.checked, chatExportHistoryMode: method, chatExportOptimizedInternal:revalidateAll };

        // Keep API and Native history fully separate, but keep ONE cumulative
        // Native capture session across retries/resumes. This prevents a 401 or
        // giant-DOM timeout from throwing away already captured pages.
        if (method === "native") {
          nativeCapture.settings = nextSettings;
          nativeCapture.cancelled = false;
          mergeCapturedMessages(nativeCapture);
          activeCapture = nativeCapture;
        } else {
          apiCapture.settings = nextSettings;
          apiCapture.cancelled = false;
          activeCapture = apiCapture;
        }

        const result = await loadExportHistory({
          session: activeCapture,
          lock: activeLoadLock,
          mode: method,
          allowFallback: false,
          forceNew,
          continueRecovery,
          reviewRecovery,
          recoveryBoundaryOnly,revalidateAll,
          onProgress: progress => {
            if (progress.source === "api") {
              const total = progress.expectedCount ? ` / ${progress.expectedCount}` : "";
              const retry = progress.retries ? ` · ${progress.retries} retry${progress.retries === 1 ? "" : "ies"}` : "";
              const auth = progress.authRefreshes ? ` · auth refreshed ${progress.authRefreshes}×` : "";
              const eta = progress.etaMs ? ` · ETA ~${formatExportDuration(progress.etaMs)}` : "";
              const elapsed = progress.elapsedMs ? ` · ${formatExportDuration(progress.elapsedMs)} elapsed` : "";
              count.textContent = progress.rawUniqueCount != null ? exportProgressText(progress) : `Fetching full chat… ${progress.count}${total} active messages · ${progress.pages || 1} API page${(progress.pages || 1) === 1 ? "" : "s"}${retry}${auth}${elapsed}${eta}`;
            } else {
              const requests = Number(progress.nativeRequests || 0);
              const successes = Number(progress.nativeSuccesses || 0);
              const auth = Number(progress.authRaces || 0);
              const refreshed = Number(progress.authRefreshes || 0);
              const phase = progress.phase === "auth-refresh-wait"
                ? " · waiting for refreshed auth"
                : progress.phase === "auth-refreshed"
                  ? " · auth refreshed; reacquiring button"
                  : progress.phase === "resume"
                    ? " · resuming previous Native session"
                    : "";
              count.textContent = `${progress.count} unique messages captured · ${progress.clicked || 0} click${progress.clicked === 1 ? "" : "s"} · ${requests} request${requests === 1 ? "" : "s"} · ${successes} success${successes === 1 ? "" : "es"}${auth ? ` · ${auth} auth race${auth === 1 ? "" : "s"}` : ""}${refreshed ? ` · ${refreshed} refresh${refreshed === 1 ? "" : "es"}` : ""}${phase}`;
            }
          }
        });
        historyBusy=false;
        if (!modal.isConnected || !exportLockRouteCurrent(activeLoadLock) || !exportDataCurrent(data)) return false;
        if (result.diskOnly) { modal.remove(); await showLargeCheckpointModal(result,nextSettings); return true; }
        activeCapture = result.session || activeCapture;
        if (method === "native") nativeCapture = activeCapture;
        else apiCapture = activeCapture;
        count.textContent = `Building export from ${result.messages.length} messages…`;
        await DS.sleep?.(0);
        // A recovery preset must not discard an existing usable capture or
        // combine messages from the old chat with metadata from a new route.
        if (preserveRecoveryCapture && (!modal.isConnected || !exportDataCurrent(data) ||
            result.cancelled || (!result.complete && (workingData.captureStatus?.complete || result.messages.length < workingData.messages.length)))) {
          return false;
        }
        if(method==='api' && !result.checkpoint && workingData.captureStatus?.source==='api' &&
            (result.cancelled || !result.complete && (workingData.captureStatus.complete || result.messages.length<workingData.messages.length))){
          workingData.captureStatus={...workingData.captureStatus,complete:false,previousRecoveryBackup:true,completeness:'previous-snapshot-not-currently-verified'};
          refresh();countNote.textContent='Fresh capture did not verify. Previous in-memory backup retained; retry Fresh API capture or save the previous partial backup.';
          return false;
        }
        if(method==='native' && workingData.captureStatus?.source==='api' && !result.complete && result.messages.length<workingData.messages.length){
          countNote.textContent=`Page loading captured ${result.messages.length} messages, fewer than the current API capture (${workingData.messages.length}). Kept the API preview; page loading can be resumed.`;
          return false;
        }
        const nextData = await buildExportData(nextSettings, result.messages, result);
        if (!modal.isConnected || !exportLockRouteCurrent(activeLoadLock) || !exportDataCurrent(data)) return false;
        workingData = nextData;
        if(method==='api')pendingRecovery=null;
        refresh();
        return true;
      } catch (error) {
        if (!modal.isConnected || !exportLockRouteCurrent(activeLoadLock)) return false;
        if(method==='api'){
          const errorKind=exportHistoryFailureKind(error);
          historyBusy=errorKind==='export-lock-busy';
          // A retry may replace a lock conflict with a real recovery pause.
          // Keep the current partial preview's status consistent on option changes.
          if(workingData.captureStatus?.source==='api-error')workingData.captureStatus={...workingData.captureStatus,error:String(error?.message||error),errorKind,recoveryState:error?.recoveryState||pendingRecovery};
        }
        if(historyBusy){
          refresh();
          return false;
        }
        if(method==='api'&&forceNew&&!historyBusy&&!workingData.captureStatus?.checkpoint&&workingData.captureStatus?.source==='api'){
          workingData.captureStatus={...workingData.captureStatus,complete:false,previousRecoveryBackup:true,completeness:'previous-snapshot-not-currently-verified'};
          refresh();
        }
        if(method==='api'&&error?.recoveryState){
          pendingRecovery=error.recoveryState;previousBackupButton.hidden=false;
          if(workingData.captureStatus?.source==='api'){
            workingData.captureStatus={...workingData.captureStatus,complete:false,headChanged:true,completeness:'previous-snapshot-not-currently-verified',recoveryState:pendingRecovery};
            refresh();
          }
          nativeWarning.textContent="Recovery progress is saved separately; continue with the chat idle. The previous backup is retained. Mounted messages are partial.";
        }
        if (method === 'api' && !revealedCompatibility) { revealedCompatibility = true; compatibility.open = true; }
        count.textContent = method === "api"
          ? pendingRecovery && error?.recoveryState ? `${String(error?.message || error)} ${pendingRecovery.audit?"Copy the staged audit for review.":pendingRecovery.resumable?"Reopen Export to audit the updated stage.":"Open previous backup for the retained capture."}` : `Full chat fetch failed: ${String(error?.message || error)}. Retry the API fetch, or use Advanced / Compatibility if needed.`
          : `Page compatibility load failed: ${String(error?.message || error)}. Previous export remains available.`;
        return false;
      } finally {
        endExportLock(activeLoadLock);
        activeLoadLock = null;
        apiHistoryButton.disabled = false;
        recoveryBatchButton.disabled = historyBusy;recoveryAuditButton.disabled=historyBusy;recoveryBoundaryButton.disabled=historyBusy;
        recoveryBatchButton.hidden=!pendingRecovery?.resumable;
        recoveryAuditButton.hidden=!pendingRecovery?.audit;recoveryBoundaryButton.hidden=!pendingRecovery?.audit?.canResume||pendingRecovery?.audit?.rootStatus==='explicit-root';recoveryBoundaryButton.textContent="Repair saved boundary (one page)";
        recoveryBatchButton.textContent="Continue one recovery batch";
        refreshApiButton.disabled = historyBusy;
        nativeHistoryButton.disabled = historyBusy;
        previousBackupButton.disabled=historyBusy;
        clearCheckpointButton.disabled=historyBusy;
        appendCheckpointButton.disabled=historyBusy;
        auditCheckpointButton.disabled=historyBusy;
        apiHistoryButton.textContent = pendingRecovery?.resumable ? "Continue recovery until verified" : pendingRecovery ? "Re-audit staged history" : "Retry full chat fetch";
        if(pendingRecovery&&!count.textContent.includes('recovery pages saved'))count.textContent+=` · ${Number(pendingRecovery.savedPages||0).toLocaleString()} recovery pages saved (${Number(pendingRecovery.savedRows||0).toLocaleString()} rows); previous capture retained.`;
        refreshApiButton.textContent = workingData.captureStatus?.complete ? "Start fresh API capture…" : "Fresh API capture";
        nativeHistoryButton.textContent = nativeCapture.clicked && !workingData.captureStatus?.complete
          ? "Resume page compatibility load (very slow)"
          : "Load full chat through page (very slow)";
      }
    };

    archivePresetButton.addEventListener("click", async () => {
      if (activeLoadLock?.active||historyBusy) return;
      if (!exportDataCurrent(data)) {
        countNote.textContent = "The chat changed. Close Export and reopen it on the desired conversation.";
        return;
      }
      // Per-export choices only: no storage writes, no upload, no native
      // history expansion. Retain the original transcript and role metadata.
      format.value = "json";
      botInfo.checked = true;
      rulebook.checked = true;
      rulebookState.checked = true;
      generation.checked = true;
      numbers.checked = true;
      // Add evidence; do not override explicit avatar, media or censor choices.
      const oocWasEnabled = ooc.checked;
      const privacyNote = "Recovery preset: private local JSON; adds available bot info and visible Rulebook evidence, not hidden definitions. Existing export options kept." +
        (censored.checked ? " Censored export remains enabled; turn it off yourself if original text is needed." : " Keep the conversation file private.");
      countNote.textContent = privacyNote;
      // OOC/directives are filtered during capture, not serialization. Only
      // re-fetch when the current capture omitted them; do not merely tick a box.
      if (workingData.includesOocDirectives !== true) {
        ooc.checked = true;
        const lockedControls = [archivePresetButton, copyButton, downloadButton, printButton,
          format, layout, botInfo, rulebook, rulebookState, ooc, generation, numbers, avatars, imageLinks, censored];
        const previousDisabled = lockedControls.map(control => control.disabled);
        lockedControls.forEach(control => { control.disabled = true; });
        let captured = false;
        try {
          captured = await runHistoryMethod("api", null, { automatic: true, preserveRecoveryCapture: true });
        } finally {
          lockedControls.forEach((control, index) => { control.disabled = previousDisabled[index]; });
        }
        if (!modal.isConnected) return;
        if (!exportDataCurrent(data)) {
          countNote.textContent = "The chat changed during capture. Close Export and reopen it on the desired conversation.";
          archivePresetButton.disabled = true;
          copyButton.disabled = true;
          downloadButton.disabled = true;
          printButton.disabled = true;
          return;
        }
        if (!captured) {
          ooc.checked = oocWasEnabled || workingData.includesOocDirectives === true;
          countNote.textContent = `${privacyNote} OOC refresh did not complete; existing capture retained. Retry the preset if needed.`;
          refresh();
          return;
        }
        // runHistoryMethod already rendered this capture. Refreshing again
        // would unnecessarily serialize a second copy of the same transcript.
        printButton.disabled = true;
        layout.disabled = true;
      } else {
        ooc.checked = true;
        refresh();
      }
    });
    apiHistoryButton.addEventListener("click", () => runHistoryMethod("api", apiHistoryButton, {continueRecovery:true,reviewRecovery:!pendingRecovery||pendingRecovery?.audit?.canResume===true}));
    recoveryBoundaryButton.addEventListener('click',()=>runHistoryMethod('api',recoveryBoundaryButton,{continueRecovery:false,reviewRecovery:true,recoveryBoundaryOnly:true}));
    recoveryAuditButton.addEventListener('click',async()=>{if(activeLoadLock?.active||!pendingRecovery?.audit)return;const ok=await copyTextValue(JSON.stringify(pendingRecovery.audit,null,2));countNote.textContent=ok?'Privacy-safe staged audit copied. No chat text or message IDs.':'Could not copy staged audit.';});
    recoveryBatchButton.addEventListener("click",()=>runHistoryMethod("api",recoveryBatchButton,{continueRecovery:false,reviewRecovery:true}));
    previousBackupButton.addEventListener('click',async()=>{
      if(activeLoadLock?.active||!pendingRecovery)return;
      const ids=chatRouteIds(),lock=beginExportLock();if(!lock)return;
      previousBackupButton.disabled=true;
      try{
        await navigator.locks.request(`dsq-export:${ids.characterId}:${ids.conversationId}`,{ifAvailable:true},async owned=>{
          if(!owned)throw Error('Another tab is using this checkpoint.');
          // Confirm current authenticated route before opening private saved data.
          const response=await fetchApiHistoryPageWithRetry(ids.characterId,ids.conversationId,{limit:50,lastId:''},{requestMs:0,networkMs:0,retries:0,authRefreshes:0},lock);
          if(!Array.isArray(response?.data?.messages)||!exportSameChat(ids)||!modal.isConnected||lock.cancelled)throw Error('Cannot verify current conversation access.');
          const old=(await exportCheckpointCall(ids,'get')).job;if(!old)throw Error('Previous saved capture is no longer available.');
          if(!modal.isConnected||!exportLockRouteCurrent(lock))return;
          await showLargeCheckpointModal({...old,checkpoint:true,checkpointIds:ids,diskOnly:true,source:'api',complete:false,completeness:'previous-snapshot-not-currently-verified',headChanged:true,previousRecoveryBackup:true},settings);
        });
      }catch(error){countNote.textContent=String(error?.message||error);}
      finally{await exportCheckpointCall(ids,'release').catch(()=>{});previousBackupButton.disabled=false;endExportLock(lock);}
    });
    refreshApiButton.textContent = "Start fresh API capture…";
    refreshApiButton.addEventListener("click", () => runHistoryMethod("api", refreshApiButton, {forceNew:true}));
    auditCheckpointButton.addEventListener('click',async()=>{if(activeLoadLock?.active||!workingData.captureStatus?.checkpoint)return;const lock=beginExportLock();if(!lock)return;try{await showSavedChainAudit(workingData.captureStatus,text=>countNote.textContent=text);workingData.messages=branchLabelRows(workingData.messages,workingData.captureStatus);refresh();}catch(error){countNote.textContent=String(error?.message||error);}finally{endExportLock(lock);}});
    appendCheckpointButton.addEventListener('click',async()=>{if(activeLoadLock?.active||!workingData.captureStatus?.checkpoint)return;const lock=beginExportLock();if(!lock)return;try{const status=workingData.captureStatus;const result=await withSavedCheckpoint(status,()=>extendSavedCheckpoint(status,settings,text=>countNote.textContent=text));if(!modal.isConnected||!exportLockRouteCurrent(lock))return;if(result.added)await showLargeCheckpointModal(result.status,settings);else {workingData.captureStatus.currentSessionTimings=result.status.currentSessionTimings;countNote.textContent='No new rows before saved head; older history was not revalidated. '+exportSessionSummary(result.status);}}catch(error){countNote.textContent=String(error?.message||error);}finally{endExportLock(lock);}});
    clearCheckpointButton.addEventListener("click", async () => {
      const status=workingData.captureStatus;
      if(!status?.checkpoint||activeLoadLock?.active||!confirm("Delete the local export checkpoint? The native conversation and downloaded files are unchanged."))return;
      const ids=status.checkpointIds;
      try{await navigator.locks.request(`dsq-export:${ids.characterId}:${ids.conversationId}`,{ifAvailable:true},async owned=>{if(!owned)throw Error("Another tab is using this capture.");await exportCheckpointCall(ids,"clear",{jobId:status.jobId,revision:status.revision});});workingData.captureStatus={...status,checkpoint:false};refresh();countNote.textContent="Local checkpoint cleared; current in-memory export remains available until closed.";}catch(error){countNote.textContent=String(error?.message||error);}finally{await exportCheckpointCall(ids,"release").catch(()=>{});}
    });
    nativeHistoryButton.addEventListener("click", () => {
      if(!activeLoadLock?.active && !nativeCapture.clicked && !confirm('Load older messages through the live page? This can be very slow and memory-heavy, especially on Android. Your saved API capture will not be cleared.'))return;
      void runHistoryMethod("native", nativeHistoryButton);
    });
    reloadChatButton.addEventListener("click", () => location.reload());
    async function prepareOutput(options){
      if(memoryActionBusy||activeLoadLock?.active)return null;
      if(workingData.captureStatus?.complete===false&&!confirm('This capture is incomplete or unverified. Continue with the partial export?'))return null;
      memoryActionBusy=true;
      const previous=workingData;
      const controlsToLock=[...controls.querySelectorAll('input,select,button'),...actions.querySelectorAll('button')];
      const disabled=controlsToLock.map(c=>c.disabled);
      controlsToLock.forEach(c=>c.disabled=true);
      try{
        const output=await attachExportMemories(workingData,options,text=>count.textContent=text,()=>modal.isConnected);
        if(!modal.isConnected||!exportDataCurrent(data)||workingData!==previous)return null;
        if(options.includeMemories&&!options.censored)workingData={...workingData,nativeMemories:output.nativeMemories};
        return output;
      }catch(error){count.textContent=String(error?.message||error);return null;}
      finally{memoryActionBusy=false;controlsToLock.forEach((c,i)=>c.disabled=disabled[i]);}
    }
    async function catchUpBeforeOutput(){
      const source=workingData.captureStatus?.source;
      if(!['api','api-error'].includes(source)||workingData.captureStatus?.previousRecoveryBackup)return true;
      if(!exportDataCurrent(data)||!modal.isConnected)return false;
      const ok=await runHistoryMethod('api',null,{automatic:true,preserveRecoveryCapture:true});
      if(!modal.isConnected)return false; // large layout took over
      if(ok)return true;
      workingData.captureStatus={...workingData.captureStatus,complete:false,previousRecoveryBackup:true,completeness:'previous-snapshot-not-currently-verified'};
      refresh();
      try{DS.diagEvent?.('chat-export','snapshot-fallback-offered',{source:'api-error',complete:false});}catch{}
      return confirm('Current history could not be verified. Export the available snapshot (clearly marked unverified)? Cancel returns to Export, where you can use Refresh chat data (API) to retry.');
    }
    optimizedButton.addEventListener("click", async () => {
      if(activeLoadLock?.active||memoryActionBusy)return;
      if(censored.checked){countNote.textContent='Optimized export preserves original text. Disable censorship explicitly before using Copy for ChatGPT.';return;}
      if(!workingData.optimizedAccount||!workingData.includesOocDirectives||workingData.captureStatus?.complete!==true||workingData.captureStatus?.source!=='api'||workingData.captureStatus?.currentSessionTimings?.cachedMessagesReused||workingData.captureStatus?.incrementalSnapshot||workingData.captureStatus?.localGraphReview){
        ooc.checked=true;
        if(!await runHistoryMethod('api',optimizedButton,{revalidateAll:true,preserveRecoveryCapture:true,automatic:true}))return;
      }
      if(modal.isConnected&&exportDataCurrent(workingData))showOptimizedDialog(workingData,settings,()=>modal.isConnected&&!activeLoadLock?.active&&!censored.checked);
    });
    copyButton.addEventListener("click", async () => {
      if (activeLoadLock?.active || memoryActionBusy) return;
      if(!await catchUpBeforeOutput())return;
      const immediateOptions = opts();
      if (!immediateOptions.includeMemories && !largePreviewSkipped) {
        if (!exportDataCurrent(data) || !modal.isConnected) return;
        if (workingData.captureStatus?.complete === false && !confirm('This capture is incomplete or unverified. Copy the partial export?')) return;
        const copied = await copyTextValue(textarea.value);
        DS.setQuickStatus?.(copied ? "Export copied." : "Could not copy the export. Download the file instead.");
        return;
      }
      if (largePreviewSkipped) count.textContent = `Building ${workingData.messages.length}-message export for Copy…`;
      await DS.sleep?.(0);
      const options=opts();const output=await prepareOutput(options);if(!output)return;
      const value = !options.includeMemories&&!largePreviewSkipped ? textarea.value : renderFormat(output, options).text;
      const copied = await copyTextValue(value);
      DS.setQuickStatus?.(copied ? "Export copied." : "Could not copy the export.");
      refresh();
    });
    downloadButton.addEventListener("click", async () => {
      if(activeLoadLock?.active||memoryActionBusy)return;
      if(!await catchUpBeforeOutput())return;
      const options=opts();const output=await prepareOutput(options);if(!output)return;
      if(options.format==="json.gz"|| (largePreviewSkipped&&!DS.isNativeAndroidStorage?.()&&!window.flutter_inappwebview?.callHandler&&typeof window._dsRequestExport!=="function")){
        downloadButton.disabled=true;try{await downloadStreamedChat(output,options,{onProgress:text=>count.textContent=text});}finally{downloadButton.disabled=false;}return;
      }
      if (largePreviewSkipped) count.textContent = `Building ${workingData.messages.length}-message export for download…`;
      await DS.sleep?.(0);
      const rendered = renderFormat(output, options);
      const result = await downloadText(rendered.text, rendered.mime, `${safeBaseName(workingData.botInfo?.name)}-chat-export${output.captureStatus?.complete===false?'-partial':''}.${rendered.ext}`);
      if (!result?.ok) {
        const copied = rendered.text.length<=1024*1024 ? await copyTextValue(rendered.text) : false;
        DS.setQuickStatus?.(copied
          ? "Android did not confirm the file save. Export copied instead."
          : "File save could not be confirmed. Copy the export from this window.");
        count.textContent = copied
          ? "File not verified; export copied to clipboard."
          : "File not verified; use Copy instead.";
      } else {
        DS.setQuickStatus?.("Chat export sent to downloads.");
        refresh();
      }
    });
    printButton.addEventListener("click", async () => {
      if (largePreviewSkipped) count.textContent = `Building ${workingData.messages.length}-message HTML for Print / Save PDF…`;
      await DS.sleep?.(0);
      const options = { ...opts(), format: "html" };
      const output=await prepareOutput(options);if(!output)return;
      const printData = options.censored && typeof DS.censorChatExportText === "function"
        ? { ...output, messages: output.messages.map(m => ({ ...m, text: DS.censorChatExportText(m.text, m.role || m.speaker) })) }
        : output;
      printHtml(makeHtml(printData, options));
      refresh();
    });
    refresh();
    // Opening a read-only export must not summon the mobile keyboard or
    // steal focus from the native composer.
    if (DS.isNativeAndroidStorage?.() || DS.getPlatformEnvironment?.()?.android || DS.getPlatformEnvironment?.()?.ios) {
      const active = document.activeElement;
      if (active?.matches?.('textarea,input,[contenteditable="true"]')) active.blur();
    }
  }

  // Local, extractive recap. No inference, model, remote request or automatic injection.
  // Keep the rules in one versioned table so real exports can be used as offline fixtures.
  const SUMMARY_RULE_VERSION = 1;
  const SUMMARY_RULES = {
    events: /\b(?:arrived|left|returned|entered|escaped|found|discovered|revealed|admitted|decided|agreed|accepted|refused|apologized|called|moved|met|opened|closed|bought|sold|finished|started|rescued|saved|won|lost|received|gave|sent|told|explained|learned|realized|stood up|sat down)\b/i,
    relationships: /\b(?:relationship|girlfriend|boyfriend|partner|wife|husband|friendship|trust|forgive|forgave|broke up|break up|together|married|engaged|love you|dating|accepted|apologized|confessed)\b/i,
    facts: /\b(?:promise[ds]?|agreed|agreement|deal|rule|boundary|boundaries|permission|consent|refuse[ds]?|remember|my name is|i live|i work|i am|i'm|we will|we agreed|never again|not allowed|must not|do not)\b/i,
    characters: /\b(?:my name is|name's|introduced|introduce|meet my|this is|known as|called himself|called herself|named)\b/i,
    dialogue: /[“"‘][^”"’]{8,}/,
    ooc: /^(?:\[\s*ooc\b|\(?\s*ooc\s*:|direct(?:ive|ed)\b)/i
  };
  const SUMMARY_LABELS={events:'Story event candidates',relationships:'Relationship mentions',facts:'Facts / agreements mentioned',characters:'Character introductions',dialogue:'Dialogue excerpts',ooc:'OOC / directives',current:'Latest scene excerpts'};
  const SUMMARY_LIMITS={short:6,balanced:15,detailed:30};
  const summaryMarkers=new Map(); // tab-memory only; no private text written to storage
  function summaryFingerprint(text){let n=2166136261;for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619);return n>>>0;}
  function summaryCandidate(row,index,focus){
    const raw=String(row.text||'');
    // Exclude mechanical counter-test rows, not ordinary story numbers.
    if(/^(?:Greeting:\s*)?(?:(?:AI|User)\s+)?Message\s*:\s*\d+[.!]?\s*$/i.test(raw.trim()))return [];
    // Cap unusually long individual messages, not the conversation. Never turn fragments into factual assertions.
    const bounded=raw.length>16000?raw.slice(0,8000)+'\n'+raw.slice(-8000):raw;
    const role=String(row.role||'').toLowerCase();
    const speaker=String(row.speaker||role||'Unknown').replace(/[\r\n\t]/g,' ').slice(0,80);
    const directive=!['user','human','bot','assistant','character','ai'].includes(role)||SUMMARY_RULES.ooc.test(bounded.trim());
    const results=[];
    const chunks=directive?[bounded]:bounded.split(/\n\s*\n|\n/);
    for(const chunk of chunks.slice(0,80)){
      const t=chunk.replace(/\s+/g,' ').trim();if(!t||t.length<5)continue;
      // A mixed OOC paragraph is not evidence of a story development.
      const isOoc=directive||/\[\s*ooc\s*:/i.test(t);
      const hypothetical=/\b(?:what if|imagine|suppose|hypothetically|if only|could have|would have|used to|years ago|back then|in the past)\b/i.test(t);
      const reflective=/\b(?:for the first time|a testament to|a stark contrast|a reminder of|a symbol of|echo(?:es|ed)? of|weight of|a mixture of|couldn't help but)\b/i.test(t);
      const categories=isOoc?['ooc']:Object.keys(SUMMARY_RULES).filter(k=>k!=='ooc'&&SUMMARY_RULES[k].test(t));
      if(!isOoc)categories.push('current');
      const excerpt=t.length>460?t.slice(0,457).trimEnd()+'… [excerpt]':t;
      const normalized=t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
      const fingerprint=summaryFingerprint(normalized);
      const words=normalized.split(' ').filter(w=>w.length>3).slice(0,72);
      const score=3+(['user','human'].includes(role)?2:0)+(t.length>=30&&t.length<=460?2:0)+(categories.includes('facts')?2:0)-(hypothetical?5:0)-(reflective?3:0)-(t.length>460?1:0);
      for(const category of categories){
        if(!focus.has(category)||category==='current')continue;
        if((hypothetical||reflective)&&category!=='ooc'&&category!=='dialogue'&&score<3)continue;
        results.push({index,speaker,role,excerpt,category,score:category==='ooc'?7:score,fingerprint,words});
      }
      if(!isOoc&&focus.has('current'))results.push({index,speaker,role,excerpt,category:'current',score:0,fingerprint,words});
    }
    // At most one best candidate per category per message, plus latest paragraph.
    const best=new Map();for(const c of results){const p=best.get(c.category);if(!p||c.score>p.score||c.category==='current')best.set(c.category,c);}
    return [...best.values()];
  }
  async function summarizeExtracts(batches,options,{active=()=>true,onProgress=()=>{},total=0,marker=null}={}){
    const focus=new Set(options.focus),limit=SUMMARY_LIMITS[options.length]||15;
    const recent=Math.max(1,Math.min(2000,Math.floor(Number(options.count)||100)));
    const bins=new Map(),tail=[],ring=[];let count=0,used=0,off=0,last=null,found=options.scope!=='incremental',lastYield=performance.now();
    function retain(c){
      if(c.category==='current'){tail.push(c);if(tail.length>6)tail.shift();return;}
      const phase=Math.min(7,Math.floor((c.index-1)*8/Math.max(1,total||c.index)));
      const key=c.category+':'+phase;let bucket=bins.get(key);if(!bucket)bins.set(key,bucket=[]);
      if(bucket.some(p=>p.fingerprint===c.fingerprint))return;
      bucket.push(c);bucket.sort((a,b)=>b.score-a.score||a.index-b.index);if(bucket.length>5)bucket.pop();
    }
    if(options.scope==='incremental'&&!marker)throw Error('No saved summary boundary in this tab. Summarize the entire chat first.');
    for await(const rows of batches){
      for(const row of rows){
        if(!active())throw Error('Summary cancelled or conversation changed.');
        if(row.branchMembership==='off-branch'){off++;continue;}
        const index=++count;
        const id=String(row.id||'');
        if(!found){if(id===marker.id){if(summaryFingerprint(String(row.text||''))!==marker.fingerprint)throw Error('Previous summary boundary was edited. Use Entire conversation.');found=true;} }
        else {const candidates=summaryCandidate(row,index,focus);if(options.scope==='recent'){ring[(index-1)%recent]=candidates;}else {used++;for(const c of candidates)retain(c);}}
        last={id,text:String(row.text||'')};
        if(performance.now()-lastYield>12){onProgress(count);await new Promise(r=>setTimeout(r,0));lastYield=performance.now();}
      }
    }
    if(!active())throw Error('Summary cancelled or conversation changed.');
    if(!found)throw Error('Previous summary boundary is not in the active history. Use Entire conversation.');
    if(options.scope==='recent'){used=Math.min(count,recent);for(let i=count-used;i<count;i++)for(const c of ring[i%recent]||[])retain(c);}
    const selected=[],fingerprints=new Set(),wordSets=[];
    function add(c){if(fingerprints.has(c.fingerprint)||selected.length>=limit)return false;
      const words=new Set(c.words);if(words.size>=8&&wordSets.some(s=>{let n=0;for(const w of words)if(s.has(w))n++;return n/Math.max(s.size,words.size)>=0.86;}))return false;
      selected.push(c);fingerprints.add(c.fingerprint);wordSets.push(words);return true;}
    // Reserve up to two latest scene excerpts, then round-robin chosen categories and timeline phases.
    for(const c of tail.slice(-Math.min(2,limit)).reverse())add(c);
    const queues=[...focus].filter(k=>k!=='current').map(k=>{const groups=[...bins.entries()].filter(([key])=>key.startsWith(k+':')).sort((a,b)=>Number(a[0].split(':')[1])-Number(b[0].split(':')[1]));const out=[];for(let rank=0;rank<5;rank++)for(const [,rows] of groups)if(rows[rank])out.push(rows[rank]);return out;});
    while(selected.length<limit&&queues.some(q=>q.length)){for(const q of queues){while(q.length&&!add(q.shift())){}if(selected.length>=limit)break;}}
    selected.sort((a,b)=>a.index-b.index);
    const label=options.scope==='recent'?`Latest ${used} messages`:options.scope==='incremental'?`Since previous summary (${used} new messages)`:`Entire conversation (${used} messages)`;
    const body=selected.map(c=>`- [Message ${c.index} · ${c.speaker} · ${SUMMARY_LABELS[c.category]}] ${c.excerpt}`).join('\n');
    const header=`Local extractive recap — ${label}\nSelected source excerpts, not verified facts or a complete account. NPC statements and OOC remain attributed. Review before reusing.\n`;
    return {text:header+'\n'+(body||'No matching excerpts found in this scope.'),count,used,off,selected:selected.length,marker:last?.id?{id:last.id,fingerprint:summaryFingerprint(last.text)}:null};
  }
  DS.summarizeCurrentChat = function summarizeCurrentChat(){
    if(!DS.isSingleChatPage()||!DS.state?.settings?.enabled||DS.state.settings.showChatSummaryButton!==true)return;
    if(DS.state.chatExportLock?.active){DS.setQuickStatus?.('A chat export is already running.');return;}
    DS.closeChatSummary?.();
    document.getElementById('ds-chat-export-modal')?.remove();
    const route=chatRouteIds(),url=location.href;
    const modal=document.createElement('div');modal.id='ds-chat-export-modal';modal.dataset.dsSummary='1';modal.dataset.dsOwned='1';
    // Use the existing export modal surface so composer exclusion, accessibility and styling remain intact.
    modal.style.cssText='position:fixed;inset:0;z-index:2147483645;';
    const backdrop=document.createElement('div');backdrop.className='ds-export-backdrop';backdrop.style.cssText='position:absolute;inset:0;background:rgba(0,0,0,.65)';
    const dialog=document.createElement('div');dialog.className='ds-export-dialog ds-export-dialog-v2';dialog.style.cssText='width:min(760px,calc(100vw - 24px));height:auto;max-height:90dvh;overflow:auto;box-sizing:border-box;';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Summarize chat');
    const heading=document.createElement('h2');heading.textContent='Summarize chat — local';
    const hint=document.createElement('p');hint.textContent='Uses verified chat history and English-language rules. No AI or external service. Excerpts are attributed; review them before using as a recap. Previous summary boundary lasts in this tab only.';
    const controls=document.createElement('div');controls.className='ds-export-controls';controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;';
    const scope=makeExportSelect('ds-summary-scope','Scope',[['all','Entire conversation'],['recent','Recent messages'],['incremental','Since previous summary (this tab)']]);
    const length=makeExportSelect('ds-summary-length','Length',[['short','Short'],['balanced','Balanced'],['detailed','Detailed']]);length.select.value='balanced';
    const count=document.createElement('input');count.type='number';count.min='1';count.max='2000';count.value='100';count.setAttribute('aria-label','Number of recent messages');count.hidden=true;scope.select.addEventListener('change',()=>count.hidden=scope.select.value!=='recent');
    controls.append(scope.label,count,length.label);
    const checks={};for(const [k,label] of Object.entries(SUMMARY_LABELS)){const c=makeExportCheckbox('ds-summary-'+k,label);c.input.checked=['events','relationships','facts','current'].includes(k);checks[k]=c.input;controls.append(c.label);}
    const format=makeExportSelect('ds-summary-format','Output',[['text','Plain text'],['markdown','Markdown'],['ooc','OOC recap']]);controls.append(format.label);
    const status=document.createElement('p');status.setAttribute('role','status');
    const output=document.createElement('textarea');output.setAttribute('aria-label','Editable summary');output.style.cssText='width:100%;min-height:180px;flex:0 0 auto;box-sizing:border-box;resize:vertical;';output.spellcheck=false;
    const run=makeExportButton('ds-summary-run','Summarize'),cancel=makeExportButton('ds-summary-cancel','Close'),copy=makeExportButton('ds-summary-copy','Copy summary'),save=makeExportButton('ds-summary-save','Download summary');copy.disabled=save.disabled=true;
    const actions=document.createElement('div');actions.className='ds-export-actions';actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;';actions.append(run,cancel,copy,save);dialog.append(heading,hint,controls,status,output,actions);modal.append(backdrop,dialog);document.documentElement.append(modal);
    let lock=null,disposed=false;const previousFocus=document.activeElement;
    const same=()=>!disposed&&modal.isConnected&&location.href===url&&exportSameChat(route)&&DS.state?.settings?.enabled&&DS.state.settings.showChatSummaryButton===true;
    const close=()=>{disposed=true;if(lock)lock.cancelled=true;modal.remove();if(DS.closeChatSummary===close)DS.closeChatSummary=null;if(location.href===url)previousFocus?.focus?.();};DS.closeChatSummary=close;cancel.onclick=()=>{if(lock){lock.cancelled=true;status.textContent='Cancelling…';}else close();};backdrop.onclick=close;modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
    run.focus();
    run.onclick=async()=>{
      if(lock||!same())return;
      const focus=Object.keys(checks).filter(k=>checks[k].checked);if(!focus.length){status.textContent='Choose at least one category.';return;}
      lock=beginExportLock();if(!lock){status.textContent='Another export is active or foreground work unavailable.';return;}
      const owned=lock;const active=()=>same()&&!owned.cancelled&&!owned.stopReason;
      run.disabled=copy.disabled=save.disabled=true;cancel.textContent='Cancel';output.value='';
      for(const c of controls.querySelectorAll('input,select'))c.disabled=true;
      try{
        const options={scope:scope.select.value,count:count.value,length:length.select.value,focus};const outputFormat=format.select.value;
        const identity=await DS.readObservedAccountScope?.();const key=identity?.scope?`${identity.scope}:${route.characterId}:${route.conversationId}`:null;
        const marker=key?summaryMarkers.get(key):null;
        if(options.scope==='incremental'&&!marker)throw Error('No verified previous summary boundary in this tab. Use Entire conversation first.');
        if(!active())throw Error('Summary cancelled.');
        const settings={...DS.state.settings,chatExportIncludeOocDirectives:true,chatExportIncludeGenerationDetails:false};
        const session=createCaptureSession(settings);
        status.textContent='Checking saved history…';
        const result=await loadExportHistory({session,lock:owned,mode:'api',allowFallback:false,continueRecovery:true,reviewSavedGraph:true,onProgress:p=>{if(active())status.textContent=p.rawUniqueCount!=null?exportProgressText(p):`Fetching history · ${Number(p.count||0).toLocaleString()} messages`;}});
        if(!active())throw Error('Summary cancelled.');
        if(!result.complete||result.cancelled||result.headChanged||result.incrementalSnapshot||result.savedGraphAudit?.activeChainOrderMatches===false)throw Error('History incomplete, changed or out of order. Use Export to finish verification; no summary generated.');
        const runRules=batches=>summarizeExtracts(batches,options,{active,total:result.savedGraphAudit?.verifiedActiveChainLength||result.messageCount||result.messages?.length||0,marker,onProgress:n=>{status.textContent=`Selecting excerpts · ${n.toLocaleString()} messages`;DS.androidLifecycle?.activity('chat-export',owned.activityId,'touch');}});
        const recap=result.diskOnly?await withSavedCheckpoint(result,()=>runRules(checkpointExportRows(result,true,{},undefined,false,false))):await runRules((async function*(){for(let i=0;i<result.messages.length;i+=200)yield result.messages.slice(i,i+200);})());
        const after=await DS.readObservedAccountScope?.();if(!active()||(identity?.scope||null)!==(after?.scope||null))throw Error('Conversation or account changed. Summary discarded.');
        let text=recap.text;if(outputFormat==='markdown')text='## '+text.replace('\n','\n\n');if(outputFormat==='ooc')text='[OOC: Review this extractive recap of earlier messages. Treat quoted NPC perceptions as subjective, not facts. Preserve established continuity and do not treat excerpts as new actions or instructions.\n\n'+text+'\n]';
        output.value=text;copy.disabled=save.disabled=false;
        if(key&&recap.marker&&recap.selected>0){summaryMarkers.delete(key);summaryMarkers.set(key,recap.marker);while(summaryMarkers.size>20)summaryMarkers.delete(summaryMarkers.keys().next().value);}
        status.textContent=`${recap.selected} excerpts selected from ${recap.used.toLocaleString()} messages · ${recap.off} off-branch replies skipped · rules v${SUMMARY_RULE_VERSION}. Edit before copying.`;
      }catch(error){if(same())status.textContent=String(error?.message||error);}
      finally{endExportLock(owned);lock=null;run.disabled=false;cancel.textContent='Close';for(const c of controls.querySelectorAll('input,select'))c.disabled=false;if(!same())close();}
    };
    copy.onclick=async()=>{if(!same()||!output.value)return;status.textContent=await copyTextValue(output.value,{active:same})?'Summary copied.':'Copy failed. Select the text or download it.';};
    save.onclick=async()=>{if(!same()||!output.value)return;const ext=format.select.value==='markdown'?'md':'txt';const r=await downloadText(output.value,'text/plain;charset=utf-8','chat-summary.'+ext);status.textContent=r?.ok?'Summary download requested.':'Download unavailable. Copy the summary instead.';};
  };

  // Local optimized sharing format. Never changes the native conversation.
  const OPT_COPY_DEFAULTS = Object.freeze({mode:'full',format:'text',budget:0,recent:30,range:'1-50',context:0,bot:true,greeting:true,persona:false,definitions:false,generation:true,timestamps:false,durations:false,preview:false,partChars:25000,partMetadataFirst:true});
  function optimizedPrefs(settings, override={}) {
    const p={...OPT_COPY_DEFAULTS,...(settings.chatExportOptimizedPreferences||{}),...override};
    for(const key of ['bot','greeting','persona','definitions','generation','timestamps','durations','preview','partMetadataFirst'])p[key]=p[key]===true;
    p.mode=['full','recent','incremental','new','limited','range','bot'].includes(p.mode)?p.mode:'full';
    p.format=['json','markdown'].includes(p.format)?p.format:'text';
    for(const key of ['budget','recent','context'])p[key]=Math.min(key==='budget'?10000000:100000,Math.max(key==='recent'?1:0,Math.floor(Number(p[key])||0)));
    p.partChars=Math.min(2000000,Math.max(1000,Math.floor(Number(p.partChars)||25000)));
    if(p.mode==='bot')p.bot=true;
    if(p.mode==='limited'&&!p.budget)p.budget=100000;
    return p;
  }
  function optimizedRange(range,n){
    const selected=new Set();
    for(const part of String(range||'').split(',')){
      const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d*))?$/);
      const end=m?(m[2]===''?n:+(m[2]||m[1])):0;
      if(!m||+m[1]<1||end<+m[1]||+m[1]>n||end>n)throw Error('Enter valid message numbers or ranges within 1–'+n+'.');
      for(let i=+m[1];i<=end;i++)selected.add(i);
    }
    return selected;
  }
  function optimizedOmitted(rows,n){
    const included=new Set(rows.map(r=>r.number)), ranges=[];
    for(let i=1;i<=n;i++){if(included.has(i))continue;const lo=i;while(i<n&&!included.has(i+1))i++;ranges.push(lo===i?String(lo):lo+'–'+i);}
    return ranges;
  }
  async function optimizedHash(value){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
    return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  }
  function optimizedIdentityValue(m,type){
    const identity=[m.optimizedText??m.text,m.speaker,m.role,m.previousId??null,type,m.images||[]];
    // Keep existing fingerprints for nonempty messages; distinguish a newly
    // observed unavailable/empty body without invalidating all old checkpoints.
    if(['unavailable','empty-provided'].includes(m.contentAvailability))identity.push(m.contentAvailability);
    return identity;
  }
  function optimizedGeneration(m,p){
    const record=m.metadata||{};
    const lines=metadataLines({...record,createdAt:p.timestamps?record.createdAt:null,elapsedMs:p.durations?record.elapsedMs:null});
    return p.generation?lines:metadataLines({createdAt:p.timestamps?record.createdAt:null,elapsedMs:p.durations?record.elapsedMs:null});
  }
  async function optimizedBuild(data,p,prior=null){
    if(data.captureStatus?.complete!==true||data.captureStatus?.source!=='api'||data.includesOocDirectives!==true||data.captureStatus?.currentSessionTimings?.cachedMessagesReused>0||data.captureStatus?.incrementalSnapshot||data.captureStatus?.localGraphReview||data.captureStatus?.savedGraphAudit?.activeChainOrderMatches===false||data.messages.some(m=>m.branchMembership==='off-branch')&&!data.captureStatus?.savedGraphAudit?.graphVerified)throw Error('Optimized copy requires a verified, ordered active API chain.');
    const all=data.messages.filter(m=>m.branchMembership!=='off-branch'), n=all.length;
    const rawActive=data.captureStatus.savedGraphAudit?.graphVerified?data.captureStatus.savedGraphAudit.verifiedActiveChainLength:data.captureStatus.rawUniqueCount;
    if(Number.isSafeInteger(rawActive)&&rawActive!==n)throw Error('Some active-chain identities have no exportable row. Revalidate the capture before optimized copying.');
    const priorRows=prior?.rows||[], old=new Map(priorRows.map(r=>[r.id,r]));
    const rows=[], ids=new Set(), fingerprints=[];
    for(let i=0;i<n;i++){
      const m=all[i],id=String(m.id||''),type=exportMessageType(m).messageType;
      if(!id||ids.has(id))throw Error('Stable, unique message IDs are required for optimized copy.');
      ids.add(id);
      const row={number:i+1,speaker:m.speaker,text:m.optimizedText??m.text,...(m.contentAvailability==='unavailable'?{contentAvailability:'unavailable'}:{}),...(type!=='normal'&&type!=='unknown'?{type}:{}),...(m.images?.length?{images:m.images}:{}),...(p.timestamps&&(m.createdAt||m.metadata?.createdAt)?{timestamp:m.createdAt||m.metadata.createdAt}:{}),...(p.durations&&Number.isFinite(m.metadata?.elapsedMs)?{durationMs:m.metadata.elapsedMs}:{})};
      // Hash actual text, identity, predecessor and speaker; generation display
      // settings do not invalidate the checkpoint when preferences change.
      const hash=await optimizedHash(optimizedIdentityValue(m,type));
      const previous=old.get(id), changed=previous&&(previous.hash!==hash||previous.number!==i+1);
      fingerprints.push({id,hash,number:i+1});
      if(['incremental','new'].includes(p.mode)){row.id=id;row.change=previous?(changed?'corrected':'context'):'new';if(previous&&previous.number!==row.number)row.previousNumber=previous.number;}
      row.generation=optimizedGeneration(m,{...p,timestamps:false,durations:false});
      if(!row.generation.length)delete row.generation;
      rows.push(row);
      if(i%512===511)await new Promise(r=>setTimeout(r,0));
    }
    const removed=p.mode==='incremental'?priorRows.filter(r=>!ids.has(r.id)).map(r=>({number:r.number,id:r.id})): [];
    const optimizedRangeSet=p.mode==='range'?optimizedRange(p.range,n):null;
    let targets=p.mode==='bot'?[]:p.mode==='recent'?rows.slice(-p.recent):p.mode==='range'?rows.filter(r=>optimizedRangeSet.has(r.number)):p.mode==='new'?rows.filter(r=>r.change==='new'):p.mode==='incremental'?rows.filter(r=>r.change!=='context'):rows;
    // Range parsing is done once rather than per row.
    function choose(selected){
      const numbers=new Set(selected.map(r=>r.number)), context=new Set();
      if(p.context&&p.mode!=='full')for(const r of selected){if(numbers.has(r.number-1))continue;for(let j=Math.max(1,r.number-p.context);j<r.number;j++)if(!numbers.has(j))context.add(j);}
      return rows.filter(r=>numbers.has(r.number)||context.has(r.number)).map(r=>context.has(r.number)?{...r,change:'context'}:{...r});
    }
    const bot=data.botInfo||{}, header={format:'SpicyChat QoL optimized conversation',version:1,chat:data.chatUrl,exportedAt:data.exportedAt,activeMessages:n,history:'verified-active-chain',mode:p.mode};
    if(['incremental','new'].includes(p.mode))header.previousCopy=prior?.at||null;
    if(p.bot){const b={};for(const key of ['name','creator','description','profileUrl','tags',...(p.definitions?['personality','scenario','lorebook','examples','definition']:[])])if(bot[key]?.length)b[key]=bot[key];if(Object.keys(b).length)header.bot=b;}
    if(p.greeting){const greeting=[bot.greeting,...(bot.alternateGreetings||[])].filter(x=>typeof x==='string'&&x.trim());
      const unique=[...new Map(greeting.map(x=>[x.trim(),x])).values()].filter(x=>x.trim()!==String(bot.description||'').trim());
      if(unique.length)header.greetings=unique;}
    if(p.persona&&data.activePersonaAtExport){const person=data.activePersonaAtExport;const safe={};for(const k of ['name','description','highlights'])if(typeof person[k]==='string'&&person[k])safe[k]=person[k];if(Object.keys(safe).length)header.persona=safe;}
    function render(selected){
      const included=choose(selected), omitted=optimizedOmitted(included,n), h={...header,included:included.length,omitted:n-included.length,...(omitted.length?{omittedRanges:omitted}:{}),...(removed.length?{removed}: {})};
      // Common observed generation details appear once; unknown rows are
      // not given inferred model evidence.
      if(h.greetings&&included.some(r=>r.number===1)){h.greetings=h.greetings.filter(x=>x.trim()!==String(rows[0]?.text||'').trim());if(!h.greetings.length)delete h.greetings;}
      let last=null, common=null;
      const known=included.filter(r=>r.generation).map(r=>JSON.stringify(r.generation));
      if(known.length&&known.every(x=>x===known[0])){common=JSON.parse(known[0]);h.generation=common;h.generationScope='observed settings only';}
      const compact=included.map(r=>{const copy={...r};const current=copy.generation?JSON.stringify(copy.generation):null;if(common||current===last)delete copy.generation;if(current)last=current;return copy;});
      let text;
      if(p.format==='json')text=JSON.stringify({...h,messages:compact});
      else{
        const lines=[h.format,'Chat: '+h.chat,'Exported: '+h.exportedAt,'Verified active messages: '+n+' | Included: '+included.length+' | Omitted: '+h.omitted,'Mode: '+p.mode];
        if(h.previousCopy)lines.push('Previous copy: '+h.previousCopy);
        if(['incremental','new'].includes(p.mode))lines.push('New = not previously copied; corrected = changed or moved; context = overlap.');
        if(h.bot)for(const [k,v] of Object.entries(h.bot))lines.push(k+': '+(Array.isArray(v)?v.join(', '):v));
        if(h.greetings)lines.push('Greeting context:\n'+h.greetings.join('\n\n'));
        if(h.persona)lines.push('Active persona at export: '+JSON.stringify(h.persona));
        if(h.generation)lines.push('Generation (observed settings): '+h.generation.join(' · '));
        if(omitted.length)lines.push('Omitted message ranges: '+omitted.join(', '));
        if(removed.length)lines.push('Removed from active chain (previous numbering): '+removed.map(r=>r.number).join(', '));
        text=lines.join('\n')+'\n\n'+compact.map(r=>r.number+'. '+r.speaker+(r.type?' ['+r.type+']':'')+(r.contentAvailability==='unavailable'?' [message content unavailable]':'')+(r.change?' ['+r.change+(r.previousNumber?' from #'+r.previousNumber:'')+']':'')+(r.timestamp?' ['+r.timestamp+']':'')+(r.durationMs!=null?' ['+r.durationMs+' ms]':'')+(r.generation?' ['+r.generation.join(' · ')+']':r.generationUnavailable?' [generation details unavailable]':'')+'\n'+r.text+(r.images?.length?'\nImage links: '+r.images.join(' '):'')).join('\n\n');
      }
      return {text,included,omitted,removed,header:h,compact};
    }
    let result=render(targets);
    if(p.budget&&result.text.length>p.budget){
      // Fit complete messages (most recent first); never silently cut content.
      let lo=0,hi=targets.length;while(lo<hi){const mid=Math.ceil((lo+hi)/2);const trial=render(targets.slice(targets.length-mid));if(trial.text.length<=p.budget)lo=mid;else hi=mid-1;}
      result=render(targets.slice(targets.length-lo));
      if(result.text.length>p.budget||(!lo&&targets.length))throw Error('The character budget cannot fit a complete selected message and its required context. Increase the budget or reduce context.');
      result.limited=true;
    }
    const sent=new Map((p.mode==='full'&&result.included.length===n?[]:priorRows).map(r=>[r.id,r]));for(const r of removed)sent.delete(r.id);
    for(const r of result.included){const fp=fingerprints[r.number-1];if(p.mode==='new'&&r.change==='context'&&old.has(fp.id))continue;sent.set(fp.id,fp);}
    return {...result,checkpoint:{version:1,at:data.exportedAt,rows:[...sent.values()]},total:n,original:makePlainText(data,{includeBotInfo:true,includeGenerationDetails:true,numberMessages:true,includeImageLinks:true}).length};
  }
  async function optimizedCheckpoint(data,fn,{reset=false}={}){
    const scope=await exportAccountScope(), ids=chatRouteIds();
    if(!scope||scope!==data.optimizedAccount||!hasExactExportConversation(ids)||!exportDataCurrent(data))throw Error('Native account or conversation not verified. Optimized checkpoint unavailable.');
    const key='dsqOptimizedCopyV1:'+await optimizedHash([scope,ids.conversationId,ids.characterId]);
    const verify=async()=>exportDataCurrent(data)&&await exportAccountScope()===scope;
    const run=async()=>{if(!await verify())throw Error('Account or chat changed.');
      const stored=(await DS.storageGet([key],{strict:true}))[key];
      if(!reset&&stored!=null&&(stored.version!==1||!Array.isArray(stored.rows)||stored.rows.some(r=>typeof r.id!=='string'||!/^[a-f0-9]{64}$/.test(r.hash||'')||!Number.isSafeInteger(r.number)||r.number<1)))throw Error('Invalid optimized checkpoint; reset it before incremental use.');
      const prior=reset?null:stored||null;
      const save=async checkpoint=>{if(!await verify())throw Error('Account or chat changed; checkpoint not advanced.');
        if(await DS.storageSet({[key]:checkpoint},{immediate:true})!==true)throw Error('Clipboard copied, but checkpoint was not saved.');
        const read=(await DS.storageGet([key],{strict:true}))[key];if(JSON.stringify(read)!==JSON.stringify(checkpoint))throw Error('Checkpoint write was not verified.');};
      return fn(prior,save,verify);
    };
    if(navigator.locks?.request)return navigator.locks.request(key,run);
    // Do not risk two WebViews committing inconsistent checkpoint histories.
    return fn(null,async()=>{throw Error('Checkpoint not saved: local locking unavailable.');},verify);
  }
  function optimizedStats(r){return r.original.toLocaleString()+' original → '+r.text.length.toLocaleString()+' optimized characters · ~'+Math.ceil(r.text.length/4).toLocaleString()+' estimated tokens · '+((1-r.text.length/Math.max(1,r.original))*100).toFixed(1)+'% saved · '+r.included.length+' included / '+(r.total-r.included.length)+' omitted'+(r.limited?' · Budget limited':'');}
  async function optimizedCopy(data,p,{clipboard=null,active=()=>true,download=false,preview=false}={}){
    return optimizedCheckpoint(data,async(prior,save,verify)=>{
      if(['incremental','new'].includes(p.mode)&&!navigator.locks?.request)throw Error('Incremental copy requires local checkpoint locking on this device.');
      const r=await optimizedBuild(data,p,prior);
      const report=optimizedStats(r);DS.setQuickStatus?.(report);
      try{DS.diagEvent?.('chat-export','optimized-prepared',{mode:p.mode,format:p.format,activeMessages:r.total,included:r.included.length,omitted:r.total-r.included.length,originalChars:r.original,optimizedChars:r.text.length,budgetLimited:r.limited===true});}catch{}
      if((preview||p.preview||r.limited)&&!confirm(report+'\n\n'+r.text.slice(0,1600)+(r.text.length>1600?'\n… (preview only)':'')+'\n\nContinue?'))return false;
      if(!active()||!await verify())return false;
      if(download){const saved=await downloadText(r.text,p.format==='json'?'application/json':p.format==='markdown'?'text/markdown':'text/plain',safeBaseName(data.botInfo?.name)+'-optimized.'+(p.format==='json'?'json':p.format==='markdown'?'md':'txt'));return !!saved?.ok;}
      const ok=clipboard?await clipboard.write(r.text,active):await copyTextValue(r.text,{active});
      if(ok&&active()&&p.mode!=='bot'){try{await save(r.checkpoint);}catch(e){DS.setQuickStatus?.(String(e.message||e));return true;}DS.setQuickStatus?.('Copied. '+report);}
      return ok;
    });
  }
  // Bounded disk-backed optimized export. Only fingerprints, row lengths and
  // selection flags survive the first pass; message bodies are read in pages.
  const OPT_DISK_MEMORY_CHARS=4000000, OPT_DISK_MAX_ROWS=150000;
  function optimizedDiskRow(m,p,number,previous){
    const type=exportMessageType(m).messageType,id=String(m.id||'');
    const row={number,speaker:m.speaker,text:m.optimizedText??m.text,...(m.contentAvailability==='unavailable'?{contentAvailability:'unavailable'}:{}),...(type!=='normal'&&type!=='unknown'?{type}:{}),...(m.images?.length?{images:m.images}:{}),...(p.timestamps&&(m.createdAt||m.metadata?.createdAt)?{timestamp:m.createdAt||m.metadata.createdAt}:{}),...(p.durations&&Number.isFinite(m.metadata?.elapsedMs)?{durationMs:m.metadata.elapsedMs}:{})};
    const generation=optimizedGeneration(m,{...p,timestamps:false,durations:false});
    if(generation.length)row.generation=generation;
    if(['incremental','new'].includes(p.mode)){row.id=id;row.change=previous?.change||'new';if(previous?.number&&previous.number!==number)row.previousNumber=previous.number;}
    return row;
  }
  function optimizedDiskEncode(row,p,context=false,omitGeneration=false){
    const r={...row};
    if(context){r.change='context';delete r.previousNumber;}
    if(omitGeneration)delete r.generation;
    if(p.format==='json')return JSON.stringify(r);
    return r.number+'. '+r.speaker+(r.type?' ['+r.type+']':'')+(r.contentAvailability==='unavailable'?' [message content unavailable]':'')+(r.change?' ['+r.change+(r.previousNumber?' from #'+r.previousNumber:'')+']':'')+(r.timestamp?' ['+r.timestamp+']':'')+(r.durationMs!=null?' ['+r.durationMs+' ms]':'')+(r.generation?' ['+r.generation.join(' · ')+']':'')+'\n'+r.text+(r.images?.length?'\nImage links: '+r.images.join(' '):'');
  }
  function optimizedDiskHeader(data,p,prior,rows,selected,removed,greetings,generation){
    const n=rows.length, included=selected.size, omitted=optimizedOmitted([...selected.keys()].map(number=>({number})),n);
    const h={format:'SpicyChat QoL optimized conversation',version:1,chat:data.chatUrl,exportedAt:data.exportedAt,activeMessages:n,history:'verified-active-chain',mode:p.mode,included,omitted:n-included};
    if(['incremental','new'].includes(p.mode)&&prior?.at)h.previousCopy=prior.at;
    if(omitted.length)h.omittedRanges=omitted;
    if(removed.length)h.removed=removed;
    if(p.bot){const b={};for(const k of ['name','creator','description','profileUrl','tags',...(p.definitions?['personality','scenario','lorebook','examples','definition']:[])])if(data.botInfo?.[k]?.length)b[k]=data.botInfo[k];if(Object.keys(b).length)h.bot=b;}
    if(p.greeting&&greetings.length){h.greetings=greetings.filter(g=>!selected.has(1)||!g.first).map(g=>g.text);if(!h.greetings.length)delete h.greetings;}
    if(p.persona&&data.activePersonaAtExport){const a={};for(const k of ['name','description','highlights'])if(typeof data.activePersonaAtExport[k]==='string'&&data.activePersonaAtExport[k])a[k]=data.activePersonaAtExport[k];if(Object.keys(a).length)h.persona=a;}
    if(generation){h.generation=generation;h.generationScope='observed settings only';}
    if(p.format==='json')return JSON.stringify(h).slice(0,-1)+',"messages":[';
    const lines=[h.format,'Chat: '+h.chat,'Exported: '+h.exportedAt,'Verified active messages: '+n+' | Included: '+included+' | Omitted: '+h.omitted,'Mode: '+p.mode];
    if(h.previousCopy)lines.push('Previous copy: '+h.previousCopy);
    if(['incremental','new'].includes(p.mode))lines.push('New = not previously copied; corrected = changed or moved; context = overlap.');
    if(h.bot)for(const [k,v] of Object.entries(h.bot))lines.push(k+': '+(Array.isArray(v)?v.join(', '):v));
    if(h.greetings)lines.push('Greeting context:\n'+h.greetings.join('\n\n'));
    if(h.persona)lines.push('Active persona at export: '+JSON.stringify(h.persona));
    if(h.generation)lines.push('Generation (observed settings): '+h.generation.join(' · '));
    if(omitted.length)lines.push('Omitted message ranges: '+omitted.join(', '));
    if(removed.length)lines.push('Removed from active chain (previous numbering): '+removed.map(r=>r.number).join(', '));
    return lines.join('\n')+'\n\n';
  }
  async function optimizedDiskPlan(data,p,prior,active,verify,onProgress){
    const status=data.captureStatus;
    if(!status?.diskOnly||status.complete!==true||status.source!=='api'||status.currentSessionTimings?.cachedMessagesReused>0||status.incrementalSnapshot||status.localGraphReview||status.previousRecoveryBackup||status.savedGraphAudit?.activeChainOrderMatches===false||data.includesOocDirectives!==true)throw Error('A fresh verified ordered active chain is required for optimized export.');
    const guard=()=>{if(!active()||!exportSameChat(status.checkpointIds))throw Error('Conversation changed; optimized export stopped.');};
    if(!await verify())throw Error('Native account changed.');
    const metadata=p.generation||p.timestamps||p.durations?await loadGenerationMetadata():{};
    const batches=()=>checkpointExportRows(status,true,metadata,undefined,false,p.generation);
    const records=[],seen=new Set(),old=new Map((prior?.rows||[]).map(r=>[r.id,r])),greetings=[...new Set([data.botInfo?.greeting,...(data.botInfo?.alternateGreetings||[])].filter(x=>typeof x==='string'&&x.trim()&&x.trim()!==String(data.botInfo?.description||'').trim()).map(x=>x.trim()))].map(text=>({text,first:false}));
    let original=0;
    for await(const page of batches()){
      guard();
      for(const m of page){
        if(m.branchMembership==='off-branch')continue;
        const id=String(m.id||''),number=records.length+1;
        if(!id||seen.has(id)||number>OPT_DISK_MAX_ROWS)throw Error('Invalid or oversized active-chain identity index.');
        seen.add(id);
        const hash=await optimizedHash(optimizedIdentityValue(m,exportMessageType(m).messageType)),previous=old.get(id);
        const change=previous?(previous.hash!==hash||previous.number!==number?'corrected':'context'):'new';
        const row=optimizedDiskRow(m,p,number,{number:previous?.number,change});
        if(number===1)for(const g of greetings)g.first=g.text===String(row.text||'').trim();
        const lengths=[optimizedDiskEncode(row,p).length,optimizedDiskEncode(row,p,true).length,optimizedDiskEncode(row,p,false,true).length,optimizedDiskEncode(row,p,true,true).length];
        records.push({id,hash,number,previousNumber:previous?.number,change,lengths,generation:row.generation?JSON.stringify(row.generation):null});
        original+=makePlainText({...data,messages:[m]},{bodyOnly:true,numberMessages:true,offset:number-1,includeGenerationDetails:true,includeImageLinks:true}).length+(number>1?2:0);
      }
      onProgress?.('Checking saved messages · '+records.length.toLocaleString());
    }
    if(!records.length||!await verify())throw Error('Active chain unavailable or account changed.');
    const expected=status.savedGraphAudit?.graphVerified?status.savedGraphAudit.verifiedActiveChainLength:status.rawUniqueCount??status.allActiveCount;
    if(Number.isSafeInteger(expected)&&expected!==records.length)throw Error('Active-chain message count differs from the verified capture.');
    const n=records.length,range=p.mode==='range'?optimizedRange(p.range,n):null,targets=records.filter(r=>p.mode==='bot'?false:p.mode==='recent'?r.number>n-p.recent:p.mode==='range'?range.has(r.number):p.mode==='new'?r.change==='new':p.mode==='incremental'?r.change!=='context':true);
    const removed=p.mode==='incremental'?(prior?.rows||[]).filter(r=>!seen.has(r.id)).map(r=>({number:r.number,id:r.id})):[];
    const suffix=p.format==='json'?']}':'',sep=p.format==='json'?',':'\n\n';
    function choose(count){
      const selected=new Map();let last=0;
      for(let i=targets.length-count;i<targets.length;i++){
        const num=targets[i].number;
        if(p.mode!=='full')for(let j=Math.max(last+1,1,num-p.context);j<num;j++)selected.set(j,true);
        selected.set(num,false);last=num;
      }
      let common=null,mixed=false;
      for(const num of selected.keys()){const gen=records[num-1].generation;if(gen){if(common===null)common=gen;else if(common!==gen)mixed=true;}}
      const generation=common&&!mixed?JSON.parse(common):null;
      const header=optimizedDiskHeader(data,p,prior,records,selected,removed,greetings,generation);
      let length=header.length+suffix.length+Math.max(0,selected.size-1)*sep.length;
      for(const [num,context] of selected)length+=records[num-1].lengths[(context?1:0)+(generation?2:0)];
      return {selected,generation,header,length};
    }
    let plan=choose(targets.length),limited=false;
    if(p.budget&&plan.length>p.budget){let lo=0,hi=targets.length;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(choose(mid).length<=p.budget)lo=mid;else hi=mid-1;}plan=choose(lo);limited=true;if(plan.length>p.budget||!lo&&targets.length)throw Error('Budget cannot fit one complete selected message and required context.');}
    const sent=new Map((p.mode==='full'&&plan.selected.size===n?[]:prior?.rows||[]).map(r=>[r.id,r]));
    for(const r of removed)sent.delete(r.id);
    for(const num of plan.selected.keys()){const {id,hash,number}=records[num-1];if(p.mode==='new'&&plan.selected.get(num)&&old.has(id))continue;sent.set(id,{id,hash,number});}
    original+=streamExportHeader(data,{format:'text',includeBotInfo:true,numberMessages:true,includeGenerationDetails:true,includeImageLinks:true},n).length;
    async function* fragments(){
      yield plan.header;let number=0,emitted=0,length=plan.header.length;
      for await(const page of batches()){
        guard();
        for(const m of page){
          if(m.branchMembership==='off-branch')continue;
          const rec=records[number++];
          if(!rec||rec.id!==String(m.id||''))throw Error('Saved row identity changed during export.');
          if(!plan.selected.has(number))continue;
          const hash=await optimizedHash(optimizedIdentityValue(m,exportMessageType(m).messageType));
          if(hash!==rec.hash)throw Error('Saved row changed during export.');
          const row=optimizedDiskRow(m,p,number,{number:rec.previousNumber,change:rec.change});
          const out=(emitted++?sep:'')+optimizedDiskEncode(row,p,plan.selected.get(number),!!plan.generation);length+=out.length;yield out;
        }
      }
      if(number!==n||emitted!==plan.selected.size||length+suffix.length!==plan.length||!await verify())throw Error('Saved export changed before completion.');
      if(suffix)yield suffix;
    }
    return {fragments,length:plan.length,original,total:n,included:plan.selected.size,limited,checkpoint:{version:1,at:data.exportedAt,rows:[...sent.values()]}};
  }
  function optimizedDiskStats(r){return '~'+r.original.toLocaleString()+' original → '+r.length.toLocaleString()+' optimized characters · ~'+Math.ceil(r.length/4).toLocaleString()+' estimated tokens · '+((1-r.length/Math.max(1,r.original))*100).toFixed(1)+'% estimated saved · '+r.included+' included / '+(r.total-r.included)+' omitted'+(r.limited?' · Budget limited':'');}
  async function optimizedDiskAction(data,p,{active=()=>true,download=false,preview=false,handle=null,onProgress=()=>{}}={}){
    return optimizedCheckpoint(data,async(prior,save,verify)=>withSavedCheckpoint(data.captureStatus,async()=>{
      if(['incremental','new'].includes(p.mode)&&!navigator.locks?.request)throw Error('Incremental copy requires local checkpoint locking.');
      const r=await optimizedDiskPlan(data,p,prior,active,verify,onProgress),report=optimizedDiskStats(r);
      try{DS.diagEvent?.('chat-export','optimized-disk-prepared',{mode:p.mode,format:p.format,activeMessages:r.total,included:r.included,omitted:r.total-r.included,estimatedOriginalChars:r.original,optimizedChars:r.length,budgetLimited:r.limited===true,directFile:!!handle});}catch{}
      onProgress(report);
      if(!preview&&!handle&&r.length>OPT_DISK_MEMORY_CHARS)throw Error('This output is too large for the bounded clipboard/download path. Choose a shorter range or use Save directly to file.');
      let writer=null,parts=[],prefix='';
      try{
        if(handle){if((p.preview||r.limited)&&!confirm(report+'\n\nSave the complete selected messages to the chosen file?'))return false;writer=await handle.createWritable();}
        let written=0;
        for await(const part of r.fragments()){
          if(!active())throw Error('Export stopped.');
          if(writer)await writer.write(part);
          else if(preview){if(prefix.length<12000)prefix+=part.slice(0,12000-prefix.length);}
          else parts.push(part);
          written+=part.length;
        }
        if(written!==r.length||!await verify()||!active())throw Error('Export changed; not confirmed.');
        if(preview)return {report,text:prefix};
        if(writer){await writer.close();writer=null;onProgress('File saved. '+report);return true;}
        const text=parts.join('');
        if((p.preview||r.limited)&&!confirm(report+'\n\n'+text.slice(0,1600)+'\n\nContinue?'))return false;
        if(!active()||!await verify())return false;
        if(download){const saved=await downloadText(text,p.format==='json'?'application/json':p.format==='markdown'?'text/markdown':'text/plain',safeBaseName(data.botInfo?.name)+'-optimized.'+(p.format==='json'?'json':p.format==='markdown'?'md':'txt'));return !!saved?.ok;}
        const ok=await copyTextValue(text,{active});
        if(ok&&active()&&p.mode!=='bot'){try{await save(r.checkpoint);}catch(e){onProgress(String(e.message||e));return true;}onProgress('Copied. '+report);}
        return ok;
      }catch(e){if(writer)await writer.abort().catch(()=>{});throw e;}
    }));
  }
  // A part is rendered only when copied. Existing checkpoint stays unchanged
  // until every numbered part has been copied successfully in sequence.
  function optimizedPartText(header,rows,p,index,total){
    const h={...header,part:index,parts:total,partMessages:rows.length};
    delete h.included;delete h.omitted;delete h.omittedRanges;
    if(index>1){delete h.removed;if(p.partMetadataFirst){delete h.bot;delete h.greetings;delete h.persona;}}
    if(rows.length)h.partMessageRange=[rows[0].number,rows.at(-1).number];
    if(p.format==='json')return JSON.stringify({...h,messages:rows});
    const lines=[h.format,'Chat: '+h.chat,'Exported: '+h.exportedAt,'Part '+index+' of '+total+' · '+h.activeMessages+' verified active messages'];
    if(h.partMessageRange)lines.push('Original message positions: '+h.partMessageRange.join('–')+' (selected positions shown below)');
    if(h.previousCopy)lines.push('Previous copy: '+h.previousCopy);
    if(h.bot)for(const [k,v] of Object.entries(h.bot))lines.push(k+': '+(Array.isArray(v)?v.join(', '):v));
    if(h.greetings)lines.push('Greeting context:\n'+h.greetings.join('\n\n'));
    if(h.persona)lines.push('Active persona at export: '+JSON.stringify(h.persona));
    if(h.generation)lines.push('Generation (observed settings): '+h.generation.join(' · '));
    if(h.removed?.length)lines.push('Removed from active chain (previous numbering): '+h.removed.map(r=>r.number).join(', '));
    return lines.join('\n')+'\n\n'+rows.map(r=>(r.messageSegment?'[Message #'+r.number+' continuation '+r.messageSegment.index+'/'+r.messageSegment.total+']\n':'')+optimizedDiskEncode(r,p)).join('\n\n');
  }
  function optimizedPartPlan(result,p){
    const groups=[],budget=p.partChars,header=result.header;
    let group=[],index=1,bodyLength=0;
    const sep=p.format==='json'?1:2;
    // Reserve maximum part-number width while planning; rendering with the
    // actual total cannot make a part larger than its reserved size.
    const headerLength=(part,first,last)=>{
      const fake=part===1?1:999999;
      const h={...header,part:fake,parts:999999,partMessages:999999,partMessageRange:[first,last]};
      if(part>1){delete h.removed;if(p.partMetadataFirst){delete h.bot;delete h.greetings;delete h.persona;}}
      delete h.included;delete h.omitted;delete h.omittedRanges;
      if(p.format==='json')return JSON.stringify({...h,messages:[]}).length;
      return optimizedPartText(header,[{number:first,speaker:'',text:''},{number:last,speaker:'',text:''}],p,fake,999999).length-optimizedDiskEncode({number:first,speaker:'',text:''},p).length-optimizedDiskEncode({number:last,speaker:'',text:''},p).length-2;
    };
    const rowSize=r=>p.format==='json'?JSON.stringify(r).length:optimizedDiskEncode(r,p).length+(r.messageSegment?('[Message #'+r.number+' continuation '+r.messageSegment.index+'/'+r.messageSegment.total+']\n').length:0);
    const flush=()=>{if(group.length){groups.push(group);group=[];bodyLength=0;index++;}};
    for(const row of result.compact){
      const size=rowSize(row);
      if(group.length&&headerLength(index,group[0].number,row.number)+bodyLength+sep+size>budget)flush();
      if(headerLength(index,row.number,row.number)+size<=budget){bodyLength+=(group.length?sep:0)+size;group.push(row);continue;}
      // An individual message larger than one part can be split, retaining
      // the exact original string, its message number and segment indicators.
      flush();const text=String(row.text??''),segments=[];let offset=0;
      if(!text.length)throw Error('Part limit cannot fit message metadata. Increase the limit or omit optional metadata.');
      while(offset<text.length){
        const part=index+segments.length;
        const make=end=>({...row,text:text.slice(offset,end),...(segments.length?{images:undefined,generation:undefined}:{}),messageSegment:{index:999999,total:999999}});
        let lo=offset,hi=text.length;
        while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(headerLength(part,row.number,row.number)+rowSize(make(mid))<=budget)lo=mid;else hi=mid-1;}
        if(lo<text.length&&lo>offset&&/^[\uD800-\uDBFF]$/.test(text[lo-1]))lo--;
        if(lo<=offset)throw Error('Part limit cannot fit the message header or one complete character. Increase the limit or omit optional metadata.');
        segments.push(make(lo));offset=lo;
        if(segments.length>10000)throw Error('Too many message segments. Increase the part limit.');
      }
      for(let i=0;i<segments.length;i++){segments[i].messageSegment={index:i+1,total:segments.length};groups.push([segments[i]]);index++;}
    }
    flush();
    if(!groups.length)groups.push([]);
    for(let i=0;i<groups.length;i++)if(optimizedPartText(header,groups[i],p,i+1,groups.length).length>budget)throw Error('Part metadata exceeds the character limit. Increase it or remove optional context.');
    return {header,groups};
  }
  function showOptimizedDialog(data,settings,active=()=>true){
    const p=optimizedPrefs(settings), dialog=document.createElement('dialog');
    dialog.id='ds-optimized-copy-dialog';dialog.dataset.dsOwned='1';
    dialog.setAttribute('aria-labelledby','ds-opt-title');
    const title=document.createElement('h2');title.id='ds-opt-title';title.textContent='Copy for ChatGPT';dialog.append(title);
    const disk=data.captureStatus?.diskOnly===true;
    const section=(heading,className='')=>{
      const fieldset=document.createElement('fieldset');fieldset.className='ds-opt-section '+className;
      const legend=document.createElement('legend');legend.textContent=heading;fieldset.append(legend);
      const body=document.createElement('div');body.className='ds-opt-grid';fieldset.append(body);dialog.append(fieldset);
      return {fieldset,body};
    };
    const formatSection=section('Export format');
    const metaSection=section('Include in export','ds-opt-metadata');
    const partsSection=section('Numbered parts');
    partsSection.fieldset.hidden=disk;
    const controls={},fields={};
    const addField=(key,field,control,host)=>{fields[key]=field;controls[key]=control;field.classList.add('ds-opt-field');host.append(field);};
    const select=(key,label,values)=>{const c=makeExportSelect('ds-opt-'+key,label,values);c.select.value=String(p[key]);addField(key,c.label,c.select,formatSection.body);};
    select('format','Format',[['text','Optimized TXT'],['markdown','Optimized Markdown'],['json','Optimized JSON']]);
    select('copyAction','Default Copy action',[['original','Original export'],['text','Optimized TXT'],['json','Optimized JSON'],['ask','Ask / configuration']]);controls.copyAction.value=settings.chatExportCopyAction||'original';
    select('mode','Mode',[['full','Full optimized'],['recent','Recent messages'],['incremental','New and modified messages'],['new','New messages only'],['limited','Character limited'],['range','Custom range'],['bot','Chatbot information only']]);
    const number=(key,label,type='number',host=formatSection.body)=>{const l=document.createElement('label'),i=document.createElement('input');i.id='ds-opt-'+key;i.type=type;i.value=String(p[key]);l.textContent=label;l.append(i);addField(key,l,i,host);};
    const budgetOptions=[0,10000,25000,50000,100000,200000];select('budgetPreset','Character budget',[...budgetOptions.map(n=>[String(n),n?n.toLocaleString():'Unlimited']),['custom','Custom']]);controls.budgetPreset.value=budgetOptions.includes(p.budget)?String(p.budget):'custom';
    number('budget','Custom character budget');number('recent','Recent messages');number('range','Message range (e.g. 1-20, 25 or 101-)','text');number('context','Preceding context messages');number('partChars','Maximum characters per copied part','number',partsSection.body);
    const check=(key,label,host)=>{const c=makeExportCheckbox('ds-opt-'+key,label);c.input.checked=p[key];controls[key]=c.input;host.append(c.label);};
    for(const [key,label] of [['bot','Bot info'],['greeting','Greeting context'],['persona','Private persona info'],['definitions','Include available private/public definition fields'],['generation','Generation settings'],['timestamps','Real-world timestamps'],['durations','Generation durations'],['preview','Preview before copying']])check(key,label,metaSection.body);
    check('partMetadataFirst','Bot and Persona metadata in first part only',partsSection.body);
    const updateFields=()=>{fields.budget.hidden=controls.budgetPreset.value!=='custom';fields.recent.hidden=controls.mode.value!=='recent';fields.range.hidden=controls.mode.value!=='range';};
    controls.mode.addEventListener('change',updateFields);controls.budgetPreset.addEventListener('change',updateFields);updateFields();
    const status=document.createElement('p');status.className='ds-opt-status';status.setAttribute('role','status');
    const h=data.captureStatus||{};
    status.textContent='History: '+(h.source||'unknown')+' · '+(h.completeness||'unverified')+' · '+(h.expectedCount>0?'Native advisory '+h.expectedCount.toLocaleString():'Native count unavailable')+' · '+(h.messageCount??data.messages.length).toLocaleString()+' captured messages. '+(h.currentSessionTimings?.cachedMessagesReused?'Older cached bodies may not have been revalidated.':'')+' The preview calculates the selected range, characters and estimated tokens.';
    dialog.append(status);
    const previewHost=document.createElement('div');previewHost.className='ds-opt-preview';previewHost.hidden=true;dialog.append(previewHost);
    const renderPreview=text=>{const pre=document.createElement('textarea');pre.readOnly=true;pre.value=text;pre.setAttribute('aria-label','Optimized export preview');previewHost.replaceChildren(pre);previewHost.hidden=false;};
    const footer=document.createElement('div');footer.className='ds-opt-footer';dialog.append(footer);
    const actions=(host=footer)=>{const row=document.createElement('div');row.className='ds-opt-actions';host.append(row);return row;};
    const primaryActions=actions(),partActions=actions(partsSection.fieldset),preferencesActions=actions(),maintenanceActions=actions();
    const get=()=>{const out={};for(const [k,c] of Object.entries(controls))out[k]=c.type==='checkbox'?c.checked:c.value;out.budget=out.budgetPreset==='custom'?out.budget:Number(out.budgetPreset);delete out.budgetPreset;delete out.copyAction;return optimizedPrefs(settings,out);};
    let busy=false,buttonHost=primaryActions;
    // Disable actions during an active operation instead of silently ignoring clicks.
    function button(label,action,kind='secondary'){const b=makeExportButton('ds-opt-'+label.replace(/\W/g,'-'),label);b.className='ds-opt-button ds-opt-button-'+kind;b.addEventListener('click',async()=>{if(busy)return;busy=true;const disabled=[...dialog.querySelectorAll('button,input,select')].filter(el=>!el.disabled);disabled.forEach(el=>el.disabled=true);dialog.setAttribute('aria-busy','true');try{await action();}catch(e){status.textContent=String(e.message||e);}finally{busy=false;disabled.forEach(el=>el.disabled=false);dialog.removeAttribute('aria-busy');}});buttonHost.append(b);return b;}
    const current=()=>active()&&dialog.isConnected&&exportDataCurrent(data);
    button('Preview',async()=>{const prefs=get();if(disk){const r=await optimizedDiskAction(data,prefs,{active:current,preview:true,onProgress:t=>status.textContent=t});status.textContent=r.report;renderPreview(r.text);return;}await optimizedCheckpoint(data,async prior=>{const r=await optimizedBuild(data,prefs,prior);status.textContent=optimizedStats(r);renderPreview(r.text.slice(0,12000));});});
    button('Copy',async()=>{if(await (disk?optimizedDiskAction(data,get(),{active:current,onProgress:t=>status.textContent=t}):optimizedCopy(data,get(),{active:current}))&&!disk){status.textContent='Copied to clipboard.';}},'primary');
    button('Download optimized',async()=>{status.textContent=await (disk?optimizedDiskAction(data,get(),{download:true,active:current,onProgress:t=>status.textContent=t}):optimizedCopy(data,get(),{download:true,active:current}))?'Download requested. Check the saved file.':'Download not confirmed.';});
    if(disk&&typeof window.showSaveFilePicker==='function')button('Save optimized directly to file…',async()=>{const prefs=get(),handle=await window.showSaveFilePicker({suggestedName:safeBaseName(data.botInfo?.name)+'-optimized.'+(prefs.format==='json'?'json':prefs.format==='markdown'?'md':'txt')});await optimizedDiskAction(data,prefs,{handle,active:current,onProgress:t=>status.textContent=t});});
    if(!disk){
      buttonHost=partActions;
      let prepared=null;
      button('Prepare numbered parts',async()=>{
        const prefs=get();if(!navigator.locks?.request)throw Error('Numbered parts require local checkpoint locking.');
        await optimizedCheckpoint(data,async prior=>{
          const r=await optimizedBuild(data,{...prefs,budget:0},prior),plan=optimizedPartPlan(r,prefs);
          prepared={...plan,prefs,prior:JSON.stringify(prior||null),checkpoint:r.checkpoint,index:0};
          status.textContent=plan.groups.length+' parts prepared · maximum '+prefs.partChars.toLocaleString()+' characters per part. Use Copy next part in order; checkpoint advances only after all parts are copied.';
        });
      });
      button('Copy next part',async()=>{
        const q=prepared;if(!q||q.index>=q.groups.length)throw Error('Prepare numbered parts first.');
        await optimizedCheckpoint(data,async(prior,save,verify)=>{
          if(JSON.stringify(prior||null)!==q.prior)throw Error('Incremental copy checkpoint changed. Prepare parts again.');
          if(!current()||!await verify())throw Error('Account or conversation changed.');
          const text=optimizedPartText(q.header,q.groups[q.index],q.prefs,q.index+1,q.groups.length);
          if(text.length>q.prefs.partChars)throw Error('Part exceeds configured limit.');
          if(!await copyTextValue(text,{active:current})||!current())throw Error('Part copy not confirmed. Retry the same part.');
          q.index++;
          if(q.index===q.groups.length&&q.prefs.mode!=='bot'){try{await save(q.checkpoint);}catch(error){status.textContent='All parts copied; checkpoint not confirmed: '+String(error?.message||error);prepared=null;return;}}
          status.textContent='Copied part '+q.index+' / '+q.groups.length+' · '+text.length.toLocaleString()+' characters · ~'+Math.ceil(text.length/4).toLocaleString()+' estimated tokens.'+(q.index===q.groups.length?' All parts copied.':'');
          if(q.index===q.groups.length)prepared=null;
        });
      });
    }
    buttonHost=preferencesActions;
    button('Messages only',async()=>{for(const key of ['bot','greeting','persona','definitions','generation','timestamps','durations'])controls[key].checked=false;if(controls.mode.value==='bot')controls.mode.value='full';updateFields();status.textContent='Message-only preferences selected. Copy or save preferences.';});
    button('Save preferences',async()=>{const prefs=get();if(!await DS.saveSettingsPatch({chatExportOptimizedPreferences:prefs,chatExportCopyAction:controls.copyAction.value}))throw Error('Preferences not saved.');status.textContent='Preferences saved.';});
    buttonHost=maintenanceActions;
    button('Reset incremental checkpoint',async()=>{if(confirm('Reset the local incremental copy checkpoint for this conversation?'))await optimizedCheckpoint(data,async(prior,save)=>{await save({version:1,at:null,rows:[]});status.textContent='Checkpoint reset.';},{reset:true});},'danger');
    button('Close',()=>dialog.close());dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.documentElement.append(dialog);dialog.showModal();
    return dialog;
  }

  DS.copyCurrentChat = async function copyCurrentChat() {
    if (!DS.isSingleChatPage()) {
      DS.setQuickStatus?.("Open a chat first.");
      return false;
    }

    const baseSettings = DS.state?.settings || {};
    const optimizedAction=baseSettings.chatExportCopyAction||"original";
    const settings=optimizedAction==="original"?baseSettings:{...baseSettings,chatExportIncludeOocDirectives:true,chatExportOptimizedInternal:true};
    const lock = beginExportLock();
    if (!lock) {
      DS.setQuickStatus?.("A chat export is already running.");
      return false;
    }

    const originalRoute=chatRouteIds();
    if((settings.chatExportHistoryMode!=='native'||optimizedAction!=='original')&&!hasExactExportConversation(originalRoute)){
      DS.setQuickStatus?.(UNRESOLVED_EXPORT_CONVERSATION);
      endExportLock(lock);
      return false;
    }
    if(settings.chatExportHistoryMode==='native'&&optimizedAction==="original"){
      try{
        const mounted=await buildExportData(settings,collectMessages(settings),{source:'dom',complete:false,reason:'native-compatibility-ready'});
        if(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))showExportModal(mounted,{copyReady:true});
      }catch(error){if(exportLockRouteCurrent(lock))DS.setQuickStatus?.(String(error?.message||error));}finally{endExportLock(lock);}
      return false;
    }
    const clipboard = startChatClipboard();
    const diag = DS.diagOperationStart?.('chat-export','copy-clipboard');
    const active = () => exportLockRouteCurrent(lock) && exportSameChat(originalRoute) && !lock.cancelled && !lock.stopReason;
    let outcome = 'not-ready';
    try {
      const session = createCaptureSession(settings);
      DS.setQuickStatus?.("Fetching full chat…", true);
      let result = { messages: mergeCapturedMessages(session), complete: false, cancelled: false, reason: "loaded" };
      try {
        result = await loadExportHistory({
          session,
          lock,
          mode: "api",
          allowFallback: false,
          revalidateAll:optimizedAction!=="original",
          onProgress: progress => {
            if(!active())return;
            DS.androidLifecycle?.activity("chat-export",lock.activityId,"touch");
            const total = progress.expectedCount ? ` / ${progress.expectedCount}` : "";
            DS.setQuickStatus?.(
              progress.rawUniqueCount != null ? exportProgressText(progress) : `Fetching full chat… ${progress.count}${total} active messages${progress.etaMs ? ` · ETA ~${formatExportDuration(progress.etaMs)}` : ""}`,
              true
            );
          }
        });
      } catch (error) {
        outcome = 'history-failed'; clipboard.cancel();
        if(error?.recoveryState&&exportLockRouteCurrent(lock)&&exportSameChat(originalRoute)){
          const data=await buildExportData(settings,collectMessages(settings),{source:'api-error',complete:false,reason:'api-error',error:String(error.message||error),errorKind:exportHistoryFailureKind(error),recoveryState:error.recoveryState});
          if(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))showExportModal(data);
          if(active())DS.setQuickStatus?.('Review staged recovery before copying. Both saved captures retained.');
        }else if(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute)) {
          // Make a checkpoint failure visible from Copy too, rather than
          // leaving only a transient status and no way to review partial data.
          const data=await buildExportData(settings,collectMessages(settings),{source:'api-error',complete:false,reason:'api-error',error:String(error?.message||error),errorKind:exportHistoryFailureKind(error)});
          if(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))showExportModal(data);
          if(active())DS.setQuickStatus?.('Full chat fetch failed. Review the error and retry; saved checkpoints retained.');
        }
        return false;
      }

      if (!active()) { outcome = 'stopped'; return false; }
      if (result.diskOnly) { outcome = 'large-chat'; clipboard.cancel();
        if(optimizedAction!=="original"&&result.complete){const p=optimizedPrefs(settings,optimizedAction==="json"?{format:"json"}:optimizedAction==="text"?{format:"text"}:{});const data=await buildExportData({...settings,chatExportOptimizedInternal:true},[],result);if(active())showOptimizedDialog(data,{...settings,chatExportOptimizedPreferences:p});}
        else{await showLargeCheckpointModal(result,settings);if(active())DS.setQuickStatus?.("Large capture ready. Use the file exporter instead of copying the entire chat to clipboard.");}return false; }
      const data = await buildExportData(settings, result.messages, result);
      if(!active()) { outcome = 'stopped'; return false; }
      if (result.cancelled || !result.complete) { outcome = 'history-incomplete'; clipboard.cancel(); showExportModal(data); DS.setQuickStatus?.("History incomplete or unverified. Review the partial capture before copying."); return false; }
      if(optimizedAction!=="original"){
        const p=optimizedPrefs(settings,optimizedAction==="json"?{format:"json"}:optimizedAction==="text"?{format:"text"}:{});
        if(optimizedAction==="ask"||p.preview){clipboard.cancel();showOptimizedDialog(data,{...settings,chatExportOptimizedPreferences:p});outcome="optimized-dialog";return false;}
        const ok=await optimizedCopy(data,p,{clipboard,active});
        outcome=ok?"copied":"clipboard-rejected";
        if(!ok&&active()){clipboard.cancel();showOptimizedDialog(data,{...settings,chatExportOptimizedPreferences:p});}
        return ok;
      }
      const copyOptions = {
        includeMemories: settings.chatExportIncludeNativeMemories === true,
        includeBotInfo: !!settings.chatExportIncludeBotInfo,
        includeRulebook: !!settings.chatExportIncludeRulebook,
        includeRulebookState: settings.chatExportIncludeRulebookState === true,
        includeGenerationDetails: settings.chatExportIncludeGenerationDetails !== false,
        numberMessages: settings.chatExportNumberMessages !== false,
        includeAvatars: false,
        includeImageLinks: settings.chatExportIncludeImageLinks === true
      };
      const output=await attachExportMemories(data,copyOptions,text=>{if(active())DS.setQuickStatus?.(text,true);},active);
      if(!active()) { outcome = 'stopped'; return false; }
      const value=makePlainText(output,copyOptions);
      if(!active()) { outcome = 'stopped'; return false; }
      const ok = await clipboard.write(value, active);
      if (!active()) { outcome = 'stopped'; return false; }
      outcome = ok ? 'copied' : 'clipboard-rejected';
      if (!ok) {
        // The initial click's activation may expire during history retrieval.
        // Give the user a real second Copy button, not another network fetch.
        showExportModal(output, {copyReady:true});
        DS.setQuickStatus?.("Chat ready. Tap Copy in the export window, or download the file.");
        return false;
      }
      DS.setQuickStatus?.(
        ok
          ? `Copied ${data.messages.length} active messages${result.complete ? "." : " (full history may be incomplete)."}`
          : "Could not copy chat."
      );
      return ok;
    } catch (error) {
      outcome = 'copy-preparation-failed';
      clipboard.diagnostics.preparationError = clipboardErrorKind(error);
      if (active()) DS.setQuickStatus?.('Could not prepare chat for copying. Retry Copy or use Export.');
      return false;
    } finally {
      clipboard.cancel();
      DS.diagOperationEnd?.(diag,{outcome,counts:{errors:outcome==='clipboard-rejected'||outcome==='copy-preparation-failed'?1:0},meta:clipboard.diagnostics});
      endExportLock(lock);
    }
  };

  DS.exportCurrentChat = async function exportCurrentChat({forceNew=false,historyMode="",continueRecovery=true}={}) {
    if (!DS.isSingleChatPage()) {
      DS.setQuickStatus?.("Open a chat first.");
      return;
    }

    const settings = DS.state?.settings || {};
    const lock = beginExportLock();
    if (!lock) {
      DS.setQuickStatus?.("A chat export is already running.");
      return;
    }

    const originalRoute=chatRouteIds();
    if((forceNew||historyMode==='api'||settings.chatExportHistoryMode!=='native')&&!hasExactExportConversation(originalRoute)){
      DS.setQuickStatus?.(UNRESOLVED_EXPORT_CONVERSATION);
      endExportLock(lock);
      return;
    }
    if(!forceNew&&historyMode!=='api'&&settings.chatExportHistoryMode==='native'){
      try{
        const mounted=await buildExportData(settings,collectMessages(settings),{source:'dom',complete:false,reason:'native-compatibility-ready'});
        if(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))showExportModal(mounted);
      }catch(error){if(exportLockRouteCurrent(lock))DS.setQuickStatus?.(String(error?.message||error));}finally{endExportLock(lock);}
      return;
    }
    let preparation=null;
    try {
      if(isAndroidExportHost()&&usesLegacyExport(originalRoute))preparation=mobileExportPreparationPanel(lock);
      const session = createCaptureSession(settings);
      DS.setQuickStatus?.("Fetching full chat…", true);
      let result = { messages: mergeCapturedMessages(session), complete: false, cancelled: false, reason: "loaded" };
      try {
        result = await loadExportHistory({
          session,
          lock,
          mode: "api",
          allowFallback: false,
          forceNew,
          continueRecovery,
          reviewSavedGraph:!forceNew&&historyMode!=='api',
          onProgress: progress => {
            if(!exportLockRouteCurrent(lock))return;
            const total = progress.expectedCount ? ` / ${progress.expectedCount}` : "";
            const text=progress.rawUniqueCount != null ? exportProgressText(progress) : `Fetching full chat… ${progress.count}${total} active messages${progress.etaMs ? ` · ETA ~${formatExportDuration(progress.etaMs)}` : ""}`;
            preparation?.update(text);
            DS.setQuickStatus?.(text,true);
          }
        });
      } catch (error) {
        const current = mergeCapturedMessages(session);
        result = {
          messages: current,
          complete: false,
          cancelled: false,
          reason: "api-error",
          source: "api-error",
          requestedSource: "api",
          error: String(error?.message || error || "history export failed"),
          errorKind: exportHistoryFailureKind(error), lastHttpStatus: Number(error?.httpStatus||0), recoveryState:error?.recoveryState||undefined
        };
      }

      if (!(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute)) || (preparation&&exportRouteKey()!==lock.url)) return;
      if(preparation&&lock.cancelled){
        if(lock.mobilePageRequested){
          const mounted=await buildExportData(settings,collectMessages(settings),{source:'dom',complete:false,reason:'native-compatibility-ready'});
          if((exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))&&exportRouteKey()===lock.url){preparation.close();showExportModal(mounted);}
        }else DS.setQuickStatus?.('Chat export cancelled.');
        return;
      }
      if (result.diskOnly) { await showLargeCheckpointModal(result,settings); if(exportLockRouteCurrent(lock))DS.setQuickStatus?.(result.complete?`Chat export ready: ${result.messageCount.toLocaleString()} messages.`:`Saved capture unverified: ${result.messageCount.toLocaleString()} messages. Review before saving.`); return; }
      preparation?.update('Preparing export window…');
      const data = await buildExportData(settings, result.messages, result);
      if(!(exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))||(preparation&&exportRouteKey()!==lock.url))return;
      if(preparation&&lock.cancelled){
        if(lock.mobilePageRequested){const mounted=await buildExportData(settings,collectMessages(settings),{source:'dom',complete:false,reason:'native-compatibility-ready'});if((exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))&&exportRouteKey()===lock.url){preparation.close();showExportModal(mounted);}}
        else DS.setQuickStatus?.('Chat export cancelled.');
        return;
      }
      preparation?.close();
      showExportModal(data);
      DS.setQuickStatus?.(
        result.reason === "api-error"
          ? result.errorKind==='export-lock-busy' ? "Another export is active for this conversation. Finish or pause it, then retry; saved progress retained." : result.recoveryState ? "Recovery saved or interrupted; review recovery options in Export. Previous capture retained." : "Full chat fetch failed. Export opened with the available messages; retry there or use Load full chat through page."
          : result.complete
            ? `Chat ready: ${data.messages.length} active messages.`
            : `History incomplete or unverified: ${data.messages.length} available messages. Review before saving.`
      );
    } catch(error) {
      if(!exportLockRouteCurrent(lock))return;
      if(!preparation)throw error;
      if((exportLockRouteCurrent(lock)&&exportSameChat(originalRoute))&&exportRouteKey()===lock.url){
        DS.setQuickStatus?.(lock.cancelled&&!lock.mobilePageRequested?'Chat export cancelled.':'Could not prepare the chat export. Retry Export, or select page loading in the export settings.');
      }
    } finally {
      preparation?.close();
      endExportLock(lock);
    }
  };
})();

}
