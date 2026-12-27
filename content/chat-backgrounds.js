// Custom chat backgrounds and scenes. No character/persona/library code.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  const kit = DS?.customPictureKit;
  if (!kit) return;
  const { chatKey, safeBackgroundUrl, fileToDataUrl } = kit;
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
  const MAX_SCENE_BYTES = 1.5 * 1024 * 1024;
  const MAX_SCENES_PER_CHAT = 6;
  const MAX_GALLERY_DATA_CHARS = 24 * 1024 * 1024;
  const DEFAULT_AVATAR_SIZE = 100;
  const avatarImageChecks = new Map();
  let stillAvatar = null;
  function clearStillAvatar() {
    if (!stillAvatar) return;
    stillAvatar.image.onload = stillAvatar.image.onerror = null;
    stillAvatar.image.removeAttribute("src");
    stillAvatar.canvas.remove();
    stillAvatar.canvas.width = stillAvatar.canvas.height = 0;
    stillAvatar = null;
  }
  function possiblyAnimatedAvatar(url) {
    return /\.(?:gif|webp|apng|png)(?:$|[?#])/i.test(url) || /(?:format|fm)=gif|(?:animated|animation)=true/i.test(url);
  }
  function avatarStillWanted(item, settings) {
    return !!item.avatar && (!settings.chatBackgroundAnimateAvatar ||
      (settings.reduceAnimatedBotImages && settings.animatedImagesChats)) && possiblyAnimatedAvatar(item.url || "");
  }
  function getStillAvatar(url) {
    if (stillAvatar?.url === url) return stillAvatar;
    clearStillAvatar();
    const image = new Image(), canvas = document.createElement("canvas");
    canvas.className = "ds-background-still-avatar";
    canvas.setAttribute("aria-hidden", "true");
    const state = stillAvatar = {url,image,canvas,ready:false};
    image.onload = () => {
      if (stillAvatar !== state || !image.naturalWidth || !image.naturalHeight) return;
      const cap = DS.isNativeAndroidStorage?.() ? 768 : 1200;
      const scale = Math.min(1,cap/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
      try { canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height); state.ready = true; }
      catch { state.ready = false; }
      image.onload = image.onerror = null; image.removeAttribute("src");
      if (DS.isSingleChatPage?.()) DS.queueChatBackgroundRefresh?.();
    };
    image.onerror = () => { if (stillAvatar===state) state.failed = true; };
    image.src = url;
    return state;
  }
  function paintStillAvatar(layer,state,position,size,dim,sideCopies) {
    layer.style.backgroundImage = "none";
    layer.style.backgroundColor = "#111318";
    if (!state.ready) { layer.replaceChildren(); return; }
    const canvas=state.canvas, x=position.includes("left")?"0%":position.includes("right")?"100%":"50%",
      y=position.includes("top")?"0%":position.includes("bottom")?"100%":"50%";
    canvas.style.cssText = `position:absolute;left:${x};top:${y};transform:translate(-${x},-${y});height:${size}%;width:auto;max-width:none;filter:brightness(${1-Math.min(.9,Math.max(0,Number(dim)||0)/100)});pointer-events:none;`;
    // Reuse the same frozen pixels for side copies; never decode more images.
    if (sideCopies) {
      const copies = [-1,1].map(direction => {
        const copy=document.createElement("canvas");copy.width=canvas.width;copy.height=canvas.height;
        try {copy.getContext("2d").drawImage(canvas,0,0);} catch {}
        copy.style.cssText=canvas.style.cssText;
        copy.style.transform=`translate(calc(-${x} + ${direction*100}%),-${y})`;
        copy.style.opacity=".55";return copy;
      });
      layer.replaceChildren(...copies,canvas);
    } else if (canvas.parentElement!==layer || layer.childElementCount!==1) layer.replaceChildren(canvas);
  }
  let mediaStore = kit.getStore();
  // Avoid rebuilding multi-megabyte CSS image strings on every chat pass.
  let lastLayerElement = null;
  let lastLayerItem = null;
  let lastLayerKey = '';
  let lastLayerSignature = '';
  function invalidateLayer() {
    lastLayerElement = null;
    lastLayerItem = null;
    lastLayerKey = '';
    lastLayerSignature = '';
  }
  async function loadStore(force = false) { mediaStore = await kit.loadStore(force); return mediaStore; }
  async function saveStore(next) { mediaStore = await kit.saveStore(next,mediaStore); return mediaStore; }
  function avatarFromChatHeader() {
    const header = document.querySelector('[data-testid="ChatPageHeaderRow"]');
    const profile = (header || document).querySelector("a[aria-label='chatbot-profile'][href*='/chatbot/']");
    // React may still display the previous bot during SPA navigation.
    const expected = DS.getPageState?.()?.chatId;
    if (expected && profile) {
      try { if (!new URL(profile.href, location.href).pathname.split('/').includes(expected)) return null; }
      catch { return null; }
    }
    // SpicyChat 4.6 places the avatar beside the name-link column. Search
    // only the header row so a message or the user's avatar cannot be chosen.
    const headerRow = profile?.closest(".ds-chat-topbar-creator-line")?.parentElement
      || profile?.parentElement?.parentElement;
    const image = profile?.querySelector("img") || headerRow?.querySelector("img") ||
      (profile && header?.querySelector('[data-testid="Avatar-Button"] img')) || null;
    const source = image?.currentSrc || image?.src || "";
    if (!source) return null;
    try {
      const url = new URL(source, location.href);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      // Animated avatars can now be rendered as local still frames instead of hiding them.

      let fallbackUrl = "";
      if (url.hostname === "cdn.nd-api.com" && url.pathname.startsWith("/avatars/")) {
        // Chat header images use ?class=avatar48x48. Enlarging that thumbnail
        // produces severe pixelation. Ask the CDN for the original instead.
        url.searchParams.delete("class");
        // This derivative is only used if the original really cannot load.
        const fallback = new URL(url.href);
        fallback.searchParams.set("class", "image500x650");
        fallbackUrl = fallback.href;
      }
      return { url: url.href, fallbackUrl, name: "Character avatar", avatar: true };
    } catch { return null; }
  }

  function usableAvatarUrl(item) {
    if (!item.avatar || !item.fallbackUrl) return item.dataUrl || item.url;
    const status = avatarImageChecks.get(item.url);
    if (status === "failed") return item.fallbackUrl;
    if (!status) {
      // Image requests share browser cache with the CSS background. Check
      // once per URL so a broken original can fall back without looping.
      avatarImageChecks.set(item.url, "loading");
      const probe = new Image();
      probe.onload = () => avatarImageChecks.set(item.url, "loaded");
      probe.onerror = () => {
        avatarImageChecks.set(item.url, "failed");
        if (DS.isSingleChatPage?.() && DS.state?.settings?.enableChatBackgrounds) {
          if (DS.queueChatBackgroundRefresh) DS.queueChatBackgroundRefresh();
          else DS.applyChatBackgrounds?.();
        }
      };
      probe.src = item.url;
      // Bound the transient cache on long-lived tabs navigating many chats.
      if (avatarImageChecks.size > 48) avatarImageChecks.delete(avatarImageChecks.keys().next().value);
    }
    return item.url;
  }

  function currentItem() {
    const key = chatKey();
    if (key && mediaStore.suppressedChats?.[key]) return null;
    const gallery = key && DS.state?.settings?.chatSceneGalleriesEnabled ? mediaStore.galleries?.[key] : null;
    const activeScene = gallery?.items?.find(item => item.id === gallery.activeId) || null;
    const custom = (key && mediaStore.chats?.[key]) || activeScene || mediaStore.global || null;
    if (custom) return custom;
    return DS.state?.settings?.chatBackgroundUseAvatar ? avatarFromChatHeader() : null;
  }

  let backgroundSurfaces = new Set();
  function syncBackgroundSurfaces(enabled) {
    if (!enabled && backgroundSurfaces.size === 0) return;
    let next;
    if (enabled) {
      const page = document.querySelector('[data-testid="ChatPage"]');
      const scroll = page?.querySelector('[data-chat-scroll-area="chat"]');
      // The latest native theme can paint an opaque wrapper at any level
      // between the scroller and the app root. Clear only that ancestor path.
      // Never touch bubbles, composer, navigation, dialogs or sibling panels.
      if (page && scroll && page.contains(scroll)) {
        // Stable native ancestor paths need no replacement Set or DOM writes.
        let count = 0, unchanged = true;
        for (let node = scroll; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
          count++;
          if (!backgroundSurfaces.has(node) || !node.hasAttribute('data-ds-chat-background-surface')) { unchanged = false; break; }
          if (node.id === 'root') break;
        }
        if (unchanged && count === backgroundSurfaces.size) {
          const p = DS.state.runtimePerformance ||= {};
          p.pictureSurfaceUnchangedSkips = Number(p.pictureSurfaceUnchangedSkips || 0) + 1;
          return;
        }
        next = new Set();
        for (let node = scroll; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
          next.add(node); if (node.id === 'root') break;
        }
      }
    }
    next ||= new Set();
    for (const node of backgroundSurfaces) if (!next.has(node)) node.removeAttribute('data-ds-chat-background-surface');
    for (const node of next) if (!node.hasAttribute('data-ds-chat-background-surface')) node.setAttribute('data-ds-chat-background-surface','1');
    backgroundSurfaces = next;
  }
  function removeLayer() {
    clearStillAvatar();
    syncBackgroundSurfaces(false);
    invalidateLayer();
    document.getElementById("ds-chat-background-layer")?.remove();
    const root = document.documentElement;
    if (root.classList.contains("ds-chat-custom-background") || root.classList.contains("ds-chat-bubble-alpha")) {
      root.classList.remove("ds-chat-custom-background", "ds-chat-bubble-alpha");
    }
    root.removeAttribute("data-ds-background-alpha-sides");
    for (const property of ["--ds-chat-background-bubble-opacity", "--ds-chat-background-user-native-color", "--ds-chat-background-opacity-percent"]) {
      if (root.style.getPropertyValue(property)) root.style.removeProperty(property);
    }
  }

  function removeControl() {
    document.getElementById("ds-chat-background-control")?.remove();
    document.getElementById("ds-chat-background-dialog")?.remove();
  }

  function rgbaDim(percent) {
    const amount = Math.min(0.9, Math.max(0, Number(percent) || 0) / 100);
    return `rgba(0, 0, 0, ${amount.toFixed(3)})`;
  }

  function applyLayer(item) {
    if (!item?.dataUrl && !item?.url) {
      removeLayer();
      return;
    }
    let layer = document.getElementById("ds-chat-background-layer");
    if (!layer) {
      if (!document.body) return;
      layer = document.createElement("div");
      layer.id = "ds-chat-background-layer";
      layer.setAttribute("aria-hidden", "true");
      layer.setAttribute("data-ds-owned", "1");
      document.body?.prepend(layer);
    }
    syncBackgroundSurfaces(true);
    const settings = DS.state?.settings || {};
    const key = chatKey();
    const avatarUrl = usableAvatarUrl(item);
    const still = avatarStillWanted(item,settings) ? getStillAvatar(avatarUrl) : null;
    if (!still) clearStillAvatar();
    // Normalizing an unrelated saved picture creates fresh item objects.
    // Compare the actual displayed source, not the storage object's identity.
    const isSameImage = item === lastLayerItem || (lastLayerItem &&
      !!item.avatar === !!lastLayerItem.avatar &&
      item.dataUrl === lastLayerItem.dataUrl && item.url === lastLayerItem.url &&
      item.fallbackUrl === lastLayerItem.fallbackUrl);
    const signature = JSON.stringify([
      settings.chatBackgroundBlur, settings.chatBackgroundDim,
      settings.chatBackgroundFit, settings.chatBackgroundPosition,
      settings.chatBackgroundBubbleOpacity, DS.shouldDeferToSaiToolkit?.("botMessageColors"), DS.shouldDeferToSaiToolkit?.("userMessageColors"), settings.chatBackgroundAnimateAvatar,
      mediaStore.viewModes?.[key], mediaStore.avatarSizes?.[key],
      mediaStore.avatarSideCopies?.[key], avatarImageChecks.get(item?.url) || '', !!still, !!still?.ready, settings.reduceAnimatedBotImages, settings.animatedImagesChats
    ]);
    if (lastLayerElement === layer && isSameImage && lastLayerKey === key &&
        lastLayerSignature === signature && layer.isConnected &&
        document.documentElement.classList.contains('ds-chat-custom-background')) {
      // Surface repair above still runs. Do not serialize or write large CSS
      // image values again just because another saved picture changed.
      lastLayerItem = item;
      const p = DS.state.runtimePerformance ||= {};
      p.pictureLayerUnchangedSkips = Number(p.pictureLayerUnchangedSkips || 0) + 1;
      return;
    }
    const blur = Math.min(30, Math.max(0, Number(settings.chatBackgroundBlur) || 0));
    const dim = rgbaDim(settings.chatBackgroundDim ?? 45);
    const safeUrl = String(avatarUrl).replace(/"/g, "%22");
    const view = mediaStore.viewModes?.[chatKey()] || {};
    const fit = ["cover", "contain", "tile"].includes(view.fit) ? view.fit
      : (["cover", "contain", "tile"].includes(settings.chatBackgroundFit) ? settings.chatBackgroundFit : "cover");
    const position = ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"].includes(view.position) ? view.position
      : (["center", "top", "bottom", "left", "right"].includes(settings.chatBackgroundPosition) ? settings.chatBackgroundPosition : "center");
    if (still) {
      paintStillAvatar(layer,still,position,mediaStore.avatarSizes?.[key] ?? DEFAULT_AVATAR_SIZE,settings.chatBackgroundDim ?? 45,mediaStore.avatarSideCopies?.[key]);
    } else if (item.avatar) {
      layer.replaceChildren();
      // Portrait avatar + viewport-wide `cover` scales/crops the face heavily.
      // Keep the dimming gradient full-screen, but size the image separately.
      const key = chatKey();
      const size = mediaStore.avatarSizes?.[key] ?? DEFAULT_AVATAR_SIZE;
      if (mediaStore.avatarSideCopies?.[key]) {
        // Paint the full-size portrait in the middle, then repeat the *same*
        // image horizontally behind it. A gradient dims only the side copies;
        // the full-screen top gradient preserves the user's normal dim value.
        // CSS repeats the cached image without cloning DOM nodes or requests.
        layer.style.backgroundImage = `linear-gradient(${dim}, ${dim}), url("${safeUrl}"), linear-gradient(90deg, rgba(0,0,0,.55), rgba(0,0,0,.26) 28%, rgba(0,0,0,.26) 72%, rgba(0,0,0,.55)), url("${safeUrl}")`;
        layer.style.backgroundSize = `100% 100%, auto ${size}%, 100% 100%, auto ${size}%`;
        layer.style.backgroundPosition = `center, ${position}, center, ${position}`;
        layer.style.backgroundRepeat = "no-repeat, no-repeat, no-repeat, repeat-x";
      } else {
        layer.style.backgroundImage = `linear-gradient(${dim}, ${dim}), url("${safeUrl}")`;
        layer.style.backgroundSize = `100% 100%, auto ${size}%`;
        layer.style.backgroundPosition = `center, ${position}`;
        layer.style.backgroundRepeat = "no-repeat, no-repeat";
      }
      layer.style.backgroundColor = "#111318";
    } else {
      layer.replaceChildren();
      layer.style.backgroundImage = `linear-gradient(${dim}, ${dim}), url("${safeUrl}")`;
      // Two backgrounds: a full-size dimming gradient, then the chosen image.
      // Retain the existing Fit setting for uploaded/global image backgrounds.
      layer.style.backgroundSize = `100% 100%, ${fit === "tile" ? "auto" : fit}`;
      layer.style.backgroundPosition = `center, ${position}`;
      layer.style.backgroundRepeat = fit === "tile" ? "no-repeat, repeat" : "no-repeat, no-repeat";
      layer.style.backgroundColor = "transparent";
    }
    layer.style.filter = blur ? `blur(${blur}px)` : "none";
    layer.style.transform = blur ? `scale(${1 + Math.min(0.08, blur / 250)})` : "none";
    document.documentElement.classList.add("ds-chat-custom-background");
    applyBubbleOpacity(settings);
    lastLayerElement = layer;
    lastLayerItem = item;
    lastLayerKey = key;
    lastLayerSignature = signature;
  }

  function applyBubbleOpacity(settings) {
    const root = document.documentElement;
    const opacity = Math.max(.25, Math.min(1, Number(settings.chatBackgroundBubbleOpacity ?? 100) / 100));
    const sides = opacity < 1 ? ["ai", "user"].filter(side => !DS.shouldDeferToSaiToolkit?.(side === "ai" ? "botMessageColors" : "userMessageColors")) : [];
    const signature = sides.join(" ");
    // Sample only when the displayed ownership/opacity changes or no sample is available.
    if (sides.includes("user") && (root.getAttribute("data-ds-background-alpha-sides") !== signature ||
        root.style.getPropertyValue("--ds-chat-background-opacity-percent") !== `${Math.round(opacity * 100)}%` ||
        !root.style.getPropertyValue("--ds-chat-background-user-native-color"))) captureUserBubbleColor();
    if (root.getAttribute("data-ds-background-alpha-sides") !== signature) root.setAttribute("data-ds-background-alpha-sides", signature);
    root.classList.toggle("ds-chat-bubble-alpha", !!sides.length);
    const percent = `${Math.round(opacity * 100)}%`;
    if (root.style.getPropertyValue("--ds-chat-background-bubble-opacity") !== String(opacity)) root.style.setProperty("--ds-chat-background-bubble-opacity", String(opacity));
    if (root.style.getPropertyValue("--ds-chat-background-opacity-percent") !== percent) root.style.setProperty("--ds-chat-background-opacity-percent", percent);
  }

  // Capture the actual user-bubble color (including native appearance and
  // optional QoL bubble themes). SpicyChat uses a blue bubble for user messages,
  // not the gray classes covered by the older background-opacity stylesheet.
  // A single computed-style read when the background is applied avoids walking
  // every message or putting opacity on the text/avatars themselves.
  function captureUserBubbleColor() {
    const root = document.documentElement;
    const bubble = document.querySelector('[id^="message-"] [data-testid="ChatBubble-Column"][data-chat-bubble-side="user"]');
    if (!bubble) {
      root.style.removeProperty("--ds-chat-background-user-native-color");
      return;
    }
    // Read the unmodified color, not our own previously translucent override.
    // This class toggle is synchronous; there is no frame with faded content.
    const hadAlpha = root.classList.contains("ds-chat-bubble-alpha");
    if (hadAlpha) root.classList.remove("ds-chat-bubble-alpha");
    let nativeColor = "";
    try { nativeColor = getComputedStyle(bubble).backgroundColor; }
    finally { if (hadAlpha) root.classList.add("ds-chat-bubble-alpha"); }
    if (nativeColor && nativeColor !== "transparent" && !/^rgba?\(0,\s*0,\s*0,\s*0\)$/.test(nativeColor)) {
      root.style.setProperty("--ds-chat-background-user-native-color", nativeColor);
    } else {
      root.style.removeProperty("--ds-chat-background-user-native-color");
    }
  }

  function fetchBackgroundUrlImage(url) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "DS_BG_FETCH_IMAGE_URL", url }, response => {
          const lastError = chrome.runtime.lastError?.message;
          if (lastError || (!response?.ok && !response?.requiresPermission)) reject(new Error(lastError || response?.error || "Couldn't download this image."));
          else resolve(response);
        });
      } catch (error) { reject(error); }
    });
  }

  function requestBackgroundHost(url) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "DS_BG_REQUEST_IMAGE_PERMISSION", url }, response => {
          const lastError = chrome.runtime.lastError?.message;
          if (lastError || !response?.ok) reject(new Error(lastError || response?.error || "Site access wasn't granted."));
          else resolve(true);
        });
      } catch (error) { reject(error); }
    });
  }

  async function saveChatImageUrl(rawUrl, mode, { refresh = false } = {}) {
    const url = safeBackgroundUrl(rawUrl);
    if (!url) throw new Error("Enter an HTTPS image URL (public websites only).");
    const key = chatKey();
    if (!key) throw new Error("Open a chat first.");
    const selectedMode = mode === "link" ? "link" : "local";
    let savedItem;
    if (selectedMode === "local") {
      let result = await fetchBackgroundUrlImage(url);
      if (result?.requiresPermission) {
        await requestBackgroundHost(url);
        result = await fetchBackgroundUrlImage(url);
      }
      if (!result?.dataUrl?.startsWith("data:image/")) throw new Error("The URL didn't return a usable image.");
      savedItem = { dataUrl: result.dataUrl, sourceUrl: url, sourceMode: "local", name: result.name || "Image from URL", updatedAt: Date.now() };
    } else {
      savedItem = { url, sourceUrl: url, sourceMode: "link", name: "Linked image", updatedAt: Date.now() };
    }
    await loadStore();
    const chats = { ...mediaStore.chats, [key]: savedItem };
    const suppressedChats = { ...mediaStore.suppressedChats };
    delete suppressedChats[key];
    const galleries = { ...mediaStore.galleries };
    if (galleries[key]) galleries[key] = { ...galleries[key], activeId: "" };
    await saveStore({ ...mediaStore, chats, suppressedChats, galleries });
    await DS.applyChatBackgrounds?.();
    return savedItem;
  }

  async function chooseChatImage() {
    const key = chatKey();
    if (!key) return false;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    document.body.appendChild(input);
    const file = await new Promise(resolve => {
      input.addEventListener("change", () => resolve(input.files?.[0] || null), { once: true });
      input.addEventListener("cancel", () => resolve(null), { once: true });
      input.click();
    });
    input.remove();
    if (!file) return false;
    if (file.size > MAX_IMAGE_BYTES) {
      DS.setQuickStatus?.("Chat background image is too large. Use an image under 8 MB.");
      return false;
    }
    const dataUrl = await fileToDataUrl(file);
    if (!dataUrl.startsWith("data:image/")) return false;
    if (chatKey() !== key) { DS.setQuickStatus?.('Chat changed; reopen Custom Pictures to save the image.'); return false; }
    try {
      await loadStore();
      await saveStore({
        ...mediaStore,
        chats: {
          ...(mediaStore.chats || {}),
          [key]: { dataUrl, name: file.name || "Chat background", updatedAt: Date.now() }
        },
        suppressedChats: { ...(mediaStore.suppressedChats || {}), [key]: false }
      });
      await DS.applyChatBackgrounds?.();
      return true;
    } catch (error) {
      DS.setQuickStatus?.(error?.message || 'Could not save that chat background.');
      return false;
    }
  }

  async function resetChatBackground({ suppress = false } = {}) {
    const key = chatKey();
    if (!key) return;
    await loadStore();
    const chats = { ...(mediaStore.chats || {}) };
    delete chats[key];
    const galleries = { ...(mediaStore.galleries || {}) };
    if (galleries[key]) {
      // Keep saved scenes; only stop displaying the currently chosen scene.
      galleries[key] = { ...galleries[key], activeId: "" };
    }
    const suppressedChats = { ...(mediaStore.suppressedChats || {}) };
    if (suppress) suppressedChats[key] = true;
    else delete suppressedChats[key];
    await saveStore({ ...mediaStore, chats, galleries, suppressedChats });
    await DS.applyChatBackgrounds?.();
  }

  async function saveChatViewMode(part, choice) {
    const key = chatKey();
    if (!key || !["fit", "position"].includes(part)) return;
    await loadStore();
    const allowed = part === "fit" ? ["cover", "contain", "tile"]
      : ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"];
    const current = { ...(mediaStore.viewModes?.[key] || {}) };
    if (allowed.includes(choice)) current[part] = choice;
    else delete current[part]; // Use the global setting for this one control.
    const viewModes = { ...(mediaStore.viewModes || {}) };
    if (Object.keys(current).length) viewModes[key] = current;
    else delete viewModes[key];
    await saveStore({ ...mediaStore, viewModes });
    await DS.applyChatBackgrounds?.();
  }

  async function saveAvatarSize(percent) {
    const key = chatKey();
    if (!key) return;
    await loadStore();
    const avatarSizes = { ...(mediaStore.avatarSizes || {}),
      [key]: Math.max(30, Math.min(150, Math.round(Number(percent) || DEFAULT_AVATAR_SIZE))) };
    await saveStore({ ...mediaStore, avatarSizes });
    await DS.applyChatBackgrounds?.();
  }

  async function saveAvatarSideCopies(enabled) {
    const key = chatKey();
    if (!key) return;
    await loadStore();
    const avatarSideCopies = { ...(mediaStore.avatarSideCopies || {}) };
    if (enabled) avatarSideCopies[key] = true;
    else delete avatarSideCopies[key];
    await saveStore({ ...mediaStore, avatarSideCopies });
    await DS.applyChatBackgrounds?.();
  }

  function sceneGalleryStatus() {
    const gallery = mediaStore.galleries?.[chatKey()];
    return gallery?.items?.length || 0;
  }
  async function uploadSceneFiles() {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*"; input.multiple = true;
    const files = await new Promise(resolve => {
      input.addEventListener("change", () => resolve([...input.files || []]), { once: true });
      input.click();
    });
    if (!files.length) return;
    const key = chatKey(); if (!key) return;
    await loadStore();
    const current = mediaStore.galleries?.[key] || { items: [], activeId: "" };
    if (files.length + current.items.length > MAX_SCENES_PER_CHAT) {
      DS.setQuickStatus?.(`Up to ${MAX_SCENES_PER_CHAT} scenes per chat. Delete an old scene first.`); return;
    }
    let activeId = current.activeId;
    const items = [...current.items];
    for (const file of files) {
      if (!file.type.startsWith("image/") || file.size > MAX_SCENE_BYTES) {
        DS.setQuickStatus?.(`Scene image must be under 1.5 MB: ${file.name}`); return;
      }
      const dataUrl = await fileToDataUrl(file);
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
      items.push({ id, name: file.name.slice(0, 180), dataUrl, updatedAt: Date.now() });
      activeId = id;
    }
    const galleries = { ...mediaStore.galleries, [key]: { items, activeId } };
    const totalChars = Object.values(galleries).flatMap(g => g.items || []).reduce((sum, item) => sum + (item.dataUrl?.length || 0), 0);
    if (totalChars > MAX_GALLERY_DATA_CHARS) { DS.setQuickStatus?.("Scene gallery storage budget reached (24 MB). Remove scenes before adding new ones."); return; }
    try {
      const suppressedChats = { ...(mediaStore.suppressedChats || {}) };
      delete suppressedChats[key];
      const chats = { ...(mediaStore.chats || {}) };
      delete chats[key];
      await saveStore({ ...mediaStore, galleries, chats, suppressedChats });
      await DS.applyChatBackgrounds?.();
      DS.openCustomPicturesMenu?.("backgrounds");
    }
    catch { DS.setQuickStatus?.("Could not store scene gallery. Remove images or use smaller files."); }
  }
  async function changeScene(id, { remove = false } = {}) {
    const key = chatKey(); if (!key) return;
    await loadStore();
    const galleries = { ...(mediaStore.galleries || {}) };
    const existing = galleries[key]; if (!existing) return;
    const items = remove ? existing.items.filter(item => item.id !== id) : existing.items;
    galleries[key] = { items, activeId: remove ? (existing.activeId === id ? "" : existing.activeId) : id };
    if (!items.length) delete galleries[key];
    // Choosing a scene takes priority over any older single-image override.
    const chats = { ...mediaStore.chats };
    const suppressedChats = { ...(mediaStore.suppressedChats || {}) };
    if (!remove) {
      delete chats[key];
      delete suppressedChats[key];
    }
    await saveStore({ ...mediaStore, galleries, chats, suppressedChats });
    await DS.applyChatBackgrounds?.();
    DS.openCustomPicturesMenu?.("backgrounds");
  }

  function buildBackgroundSection(panel) {
    mediaStore = kit.getStore();
    const key = chatKey();
    const override = key ? mediaStore.chats?.[key] : null;
    const globalItem = mediaStore.global;
    const sceneGallery = mediaStore.galleries?.[key];

    const title = document.createElement("h3");
    title.textContent = "Custom Pictures · Backgrounds";
    const status = document.createElement("p");
    status.className = "ds-chat-background-status";
    const activeScene = sceneGallery?.items?.find(item => item.id === sceneGallery.activeId);
    const suppressed = !!mediaStore.suppressedChats?.[key];
    const displayedItem = currentItem();
    status.textContent = suppressed ? "Background cleared for this chat." : override
      ? `This chat uses: ${override.name || "local image"}`
      : (DS.state?.settings?.chatSceneGalleriesEnabled && activeScene ? `Using scene: ${activeScene.name}` :
        (globalItem ? `Using global background: ${globalItem.name || "local image"}` :
        (displayedItem?.avatar ? "Using the chat character avatar." : "No background image is set.")));

    if (!suppressed && DS.shouldDeferToSaiToolkit?.("backgroundImage")) {
      status.textContent += " QoL background rendering is paused while SAI Toolkit owns the background.";
    } else if (!suppressed && !displayedItem && DS.state?.settings?.chatBackgroundUseAvatar) {
      status.textContent = "Automatic avatar background enabled; waiting for an eligible character avatar.";
    }

    const choose = document.createElement("button");
    choose.type = "button";
    choose.textContent = "Choose image for this chat";
    choose.addEventListener("click", async () => {
      choose.disabled = true;
      try {
        const ok = await chooseChatImage();
        if (ok) kit.close();
      } finally { choose.disabled = false; }
    });

    const urlBox = document.createElement("div");
    urlBox.className = "ds-chat-background-url-controls";
    urlBox.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0";
    const urlInput = document.createElement("input");
    urlInput.type = "url"; urlInput.placeholder = "https://example.com/background.png";
    urlInput.setAttribute("aria-label", "Background image URL");
    urlInput.style.cssText = "flex:1 1 230px;min-width:160px";
    urlInput.value = override?.sourceUrl || override?.url || "";
    const modeSelect = document.createElement("select");
    modeSelect.setAttribute("aria-label", "How to use the image URL");
    for (const [value, label] of [["local", "Save local copy (default)"], ["link", "Use URL only"]]) {
      const opt = document.createElement("option"); opt.value = value; opt.textContent = label; modeSelect.appendChild(opt);
    }
    modeSelect.value = override?.sourceMode || "local";
    const useUrlButton = document.createElement("button");
    useUrlButton.type = "button"; useUrlButton.textContent = "Use image URL";
    const urlStatus = document.createElement("p");
    urlStatus.style.cssText = "width:100%;margin:0;font-size:12px";
    urlStatus.setAttribute("role", "status");
    urlStatus.textContent = "Local copies keep the original URL for later refresh. URL-only images require the host to stay available.";
    useUrlButton.addEventListener("click", async () => {
      useUrlButton.disabled = true; urlStatus.textContent = "Checking image…";
      try { await saveChatImageUrl(urlInput.value, modeSelect.value); DS.openCustomPicturesMenu?.("backgrounds"); }
      catch (error) { urlStatus.textContent = error?.message || "Unable to use that image URL."; }
      finally { useUrlButton.disabled = false; }
    });
    urlInput.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); useUrlButton.click(); } });
    urlBox.append(urlInput, modeSelect, useUrlButton, urlStatus);
    if (override?.sourceUrl) {
      const refresh = document.createElement("button");
      refresh.type = "button"; refresh.textContent = "Refresh from original URL";
      refresh.title = "Re-download the linked source while keeping this chat's current settings.";
      refresh.addEventListener("click", async () => {
        refresh.disabled = true;
        try { await saveChatImageUrl(override.sourceUrl, "local", { refresh: true }); DS.openCustomPicturesMenu?.("backgrounds"); }
        catch (error) { urlStatus.textContent = error?.message || "Could not refresh the image."; refresh.disabled = false; }
      });
      urlBox.appendChild(refresh);
    }

    const clear = document.createElement("button");
    clear.type = "button";
    clear.textContent = "Clear background for this chat";
    clear.disabled = suppressed;
    clear.title = "Hide the picture on this chat, including automatic avatar and global backgrounds. Saved gallery/global images are kept.";
    clear.addEventListener("click", async () => {
      clear.disabled = true;
      try { await resetChatBackground({ suppress: true }); DS.openCustomPicturesMenu?.("backgrounds"); }
      catch { DS.setQuickStatus?.("Could not clear the background. Try again."); clear.disabled = false; }
    });

    const restore = document.createElement("button");
    restore.type = "button";
    restore.textContent = "Use default background";
    restore.disabled = !suppressed && !override && !activeScene;
    restore.title = "Remove this chat's background override and use the global image or automatic avatar if enabled.";
    restore.addEventListener("click", async () => {
      restore.disabled = true;
      try { await resetChatBackground(); DS.openCustomPicturesMenu?.("backgrounds"); }
      catch { DS.setQuickStatus?.("Could not reset the background. Try again."); restore.disabled = false; }
    });

    const settingsButton = document.createElement("button");
    settingsButton.type = "button";
    settingsButton.textContent = "Open Custom Pictures settings";
    settingsButton.addEventListener("click", () => {
      try { chrome.runtime?.openOptionsPage?.(); } catch {}
    });

    const done = document.createElement("button");
    done.type = "button";
    done.textContent = "Close";
    done.addEventListener("click", kit.close);

    const actions = document.createElement("div");
    actions.className = "ds-chat-background-actions";
    actions.append(choose, clear, restore, settingsButton, done);
    panel.append(title, status, urlBox);
    // Per-chat positioning is useful for scenes and linked backgrounds where
    // the subject is not centered. Unset choices follow the existing global
    // Settings, so older images keep their appearance unchanged.
    const viewBox = document.createElement("div");
    viewBox.className = "ds-chat-background-view-controls";
    viewBox.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin:10px 0";
    for (const [part, title, entries] of [
      ["fit", "Image fit", [["cover", "Cover"], ["contain", "Contain"], ["tile", "Tile"]]],
      ["position", "Image position", [["center", "Center"], ["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"], ["top left", "Top left"], ["top right", "Top right"], ["bottom left", "Bottom left"], ["bottom right", "Bottom right"]]]
    ]) {
      const label = document.createElement("label");
      label.textContent = `${title} (this chat)`;
      label.style.cssText = "display:flex;flex:1 1 145px;flex-direction:column;gap:4px;min-width:0;font-size:12px";
      const select = document.createElement("select");
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "Use global setting";
      select.appendChild(defaultOption);
      for (const [value, text] of entries) {
        const opt = document.createElement("option"); opt.value = value; opt.textContent = text; select.append(opt);
      }
      select.value = mediaStore.viewModes?.[key]?.[part] || "";
      select.addEventListener("change", async () => {
        select.disabled = true;
        try { await saveChatViewMode(part, select.value); }
        catch { DS.setQuickStatus?.("Could not save chat background position. Try again."); }
        finally { select.disabled = false; }
      });
      label.append(select); viewBox.append(label);
    }
    panel.append(viewBox);
    if (displayedItem?.avatar) {
      const zoom = document.createElement("label");
      zoom.textContent = "Avatar picture size";
      zoom.style.display = "flex";
      zoom.style.alignItems = "center";
      zoom.style.gap = "10px";
      zoom.style.margin = "10px 0";
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "30";
      slider.max = "150";
      slider.step = "5";
      slider.value = String(mediaStore.avatarSizes?.[key] ?? DEFAULT_AVATAR_SIZE);
      slider.style.flex = "1";
      const value = document.createElement("span");
      value.textContent = `${slider.value}%`;
      slider.addEventListener("input", () => {
        value.textContent = `${slider.value}%`;
        const layer = document.getElementById("ds-chat-background-layer");
        if (layer) {
          layer.style.backgroundSize = mediaStore.avatarSideCopies?.[key]
            ? `100% 100%, auto ${slider.value}%, 100% 100%, auto ${slider.value}%`
            : `100% 100%, auto ${slider.value}%`;
        }
      });
      slider.addEventListener("change", async () => {
        slider.disabled = true;
        try { await saveAvatarSize(slider.value); }
        catch { DS.setQuickStatus?.("Could not save avatar size. Try again."); }
        finally { slider.disabled = false; }
      });
      zoom.append(slider, value);
      panel.appendChild(zoom);

      const sides = document.createElement("label");
      sides.style.display = "flex";
      sides.style.alignItems = "center";
      sides.style.gap = "8px";
      sides.style.margin = "8px 0 12px";
      const sidesCheckbox = document.createElement("input");
      sidesCheckbox.type = "checkbox";
      sidesCheckbox.checked = !!mediaStore.avatarSideCopies?.[key];
      sidesCheckbox.addEventListener("change", async () => {
        sidesCheckbox.disabled = true;
        try { await saveAvatarSideCopies(sidesCheckbox.checked); }
        catch {
          sidesCheckbox.checked = !sidesCheckbox.checked;
          DS.setQuickStatus?.("Could not save avatar side copies. Try again.");
        } finally { sidesCheckbox.disabled = false; }
      });
      sides.append(sidesCheckbox, document.createTextNode("Repeat avatar picture toward both screen edges (experimental)"));
      panel.appendChild(sides);
    }
    if (DS.state?.settings?.chatSceneGalleriesEnabled && key) {
      const sceneSection = document.createElement("section"); sceneSection.className = "ds-chat-scenes";
      const heading = document.createElement("h4"); heading.textContent = `Saved scenes (${sceneGalleryStatus()}/${MAX_SCENES_PER_CHAT})`;
      const grid = document.createElement("div"); grid.className = "ds-chat-scene-grid";
      for (const item of sceneGallery?.items || []) {
        const row = document.createElement("div"); row.className = "ds-chat-scene-item";
        const thumb = document.createElement("img"); thumb.src = item.dataUrl; thumb.alt = item.name; thumb.loading = "lazy";
        const chooseScene = document.createElement("button"); chooseScene.type = "button";
        chooseScene.textContent = item.id === sceneGallery.activeId ? `✓ ${item.name}` : item.name;
        chooseScene.title = "Use this scene"; chooseScene.addEventListener("click", () => changeScene(item.id));
        const removeScene = document.createElement("button"); removeScene.type = "button";
        removeScene.textContent = "Delete"; removeScene.title = `Delete ${item.name}`;
        removeScene.addEventListener("click", () => changeScene(item.id, { remove: true }));
        row.append(thumb, chooseScene, removeScene); grid.appendChild(row);
      }
      const upload = document.createElement("button"); upload.type = "button";
      upload.textContent = "Add scene images (including saved generated images)";
      upload.disabled = sceneGalleryStatus() >= MAX_SCENES_PER_CHAT;
      upload.addEventListener("click", uploadSceneFiles);
      const unselect = document.createElement("button"); unselect.type = "button";
      unselect.textContent = "Stop using scene";
      unselect.disabled = !sceneGallery?.activeId;
      unselect.addEventListener("click", () => changeScene(""));
      sceneSection.append(heading, grid, upload, unselect);
      panel.appendChild(sceneSection);
    }
    panel.append(actions);
  }
  kit.registerTab("backgrounds", "Backgrounds", "chat-backgrounds", "enableChatBackgrounds", buildBackgroundSection);
  DS.applyBackgroundLayer = async function applyBackgroundLayer(enabled) {
    mediaStore = kit.getStore();
    // Explicit scene galleries remain stored and available; only defer the
    // overlapping background layer while Toolkit owns the background.
    let status = "disabled";
    if (enabled && DS.isSingleChatPage?.()) {
      if (DS.shouldDeferToSaiToolkit?.("backgroundImage")) {
        if (document.getElementById("ds-chat-background-layer") || document.documentElement.classList.contains("ds-chat-custom-background")) removeLayer();
        // Toolkit owns the image, not the unrelated bubble opacity settings.
        applyBubbleOpacity(DS.state?.settings || {});
        status = "toolkit-owns-background";
      }
      else {
        const key = chatKey();
        const item = currentItem();
        if (item) {
          applyLayer(item);
          status = document.getElementById("ds-chat-background-layer")?.isConnected ? "applied" : "waiting-for-body";
        } else {
          const auto = !mediaStore.suppressedChats?.[key] && DS.state?.settings?.chatBackgroundUseAvatar;
          const header = document.querySelector('[data-testid="ChatPageHeaderRow"]');
          const nativeAvatar = header?.querySelector("a[aria-label='chatbot-profile'] img, [data-testid='Avatar-Button'] img");
          const source = nativeAvatar?.currentSrc || nativeAvatar?.getAttribute('src') || '';
          const temporarilyUnavailable = !source || !/^https?:/i.test(source);
          // A transient header remount must not blank the last confirmed avatar
          // for this same chat. Explicit suppression, disabled avatars and
          // known newly ineligible images still remove the layer.
          if (auto && key && lastLayerKey === key && lastLayerItem?.avatar &&
              temporarilyUnavailable) {
            applyLayer(lastLayerItem);
            status = "avatar-unavailable";
          } else {
            removeLayer();
            status = mediaStore.suppressedChats?.[key] ? "cleared-for-chat" : auto ? "avatar-unavailable" : "no-image-selected";
          }
        }
      }
    } else removeLayer();
    document.getElementById("ds-chat-background-control")?.remove();
    return status;
  };
  DS.removeBackgroundLayer = () => { removeLayer(); removeControl(); };
})();
}
