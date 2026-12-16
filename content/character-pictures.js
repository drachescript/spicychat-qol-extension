// Current character look: independent per-chat visual override and editor registration.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  const kit = DS?.customPictureKit;
  const editor = DS?.pictureEditorCore;
  const overrides = DS?.pictureOverrideCore;
  if (!kit || !editor || !overrides) return;
  const painter = overrides.create("character", true, true);
  kit.registerTab("character", "Character pictures", "character-pictures", "enableCustomCharacterPictures", section => editor.buildEditor(section,"character","Current character look"));
  kit.registerApply("character", () => {
    const settings = DS.state?.settings || {};
    if (!settings.enabled || !settings.enableCustomCharacterPictures || !kit.isInstalled("character-pictures")) { painter.clear(); return; }
    const store=kit.getStore();
    // Explicit per-chat override takes precedence. Only inspect gallery
    // preferences if an override is absent and gallery fallback is enabled.
    let item=store.portraits?.[kit.chatKey()];
    if (!item && settings.enableCustomPictureLibrary && store.pictureLibrary?.length) {
      const botId=String(DS.getCurrentChatScope?.()?.botId || "").toLowerCase();
      if (botId) {
        const matches=store.pictureLibrary.filter(x=>x.characterId===botId&&x.defaultForCharacter===true);
        if (matches.length===1) item=matches[0];
      }
    }
    painter.apply(kit.pictureUrl(item));
  });
  DS.removeCharacterPictureOverride = painter.clear;
})();
}
