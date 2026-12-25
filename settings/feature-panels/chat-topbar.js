(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes("chat-topbar")) return;
  const host = document.getElementById("ds-feature-panel-chat-topbar");
  if (!host) return;
  const make = (entry) => {
    if (typeof entry === 'string') return document.createTextNode(entry);
    const [tag, attributes, ...children] = entry;
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (value === null || value === undefined) continue;
      node.setAttribute(key, value);
    }
    for (const child of children) node.appendChild(make(child));
    return node;
  };
  host.replaceWith(make(["section",{"class":"card","id":"chatTopBarCard"},"\n",["h2",{},"Chat top bar"],"\n",["p",{"class":"hint"},"Small cleanup tools for the bot title area on chat pages."],"\n",["label",{"class":"row"},["input",{"id":"showChatTopBarTools","type":"checkbox"}],["span",{},"Enable chat top bar tools"]],"\n",["label",{"class":"row"},["input",{"id":"keepChatHeaderVisibleWhileTyping","type":"checkbox"}],["span",{},"Keep native chat header visible while typing (on by default)"]],"\n",["p",{"class":"hint"},"Prevents SpicyChat from hiding the bot title and chat header while writing. Works independently of chat top bar tools."],"\n",["label",{"class":"row"},["input",{"id":"chatTopBarInlineCreator","type":"checkbox"}],["span",{},"Keep the creator star on the creator line"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatPlayingAsPersona","type":"checkbox"}],["span",{},"Hide the Playing as Persona section"]],"\n",["p",{"class":"hint"},"Hides the native Persona pill in chats without changing the active Persona."],"\n",["label",{"class":"row"},["input",{"id":"hideChatTopBarRatingButton","type":"checkbox"}],["span",{},"Hide the rating button in the chat header"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatReplyRatingButton","type":"checkbox"}],["span",{},"Hide the rating star under AI replies"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatReplyVoiceButton","type":"checkbox"}],["span",{},"Hide Listen / text-to-speech button under chatbot replies"]],"\n",["p",{"class":"hint"},"Hides reply rating only, independently of chat top bar tools. Does not change existing ratings."],"\n",["label",{"class":"row"},["input",{"id":"hideChatTopBarModelButton","type":"checkbox"}],["span",{},"Hide the model button in the chat header"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatTopBarContextDot","type":"checkbox"}],["span",{},"Hide the memory/context dot"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatDropdownVoiceUpsell","type":"checkbox"}],["span",{},"Hide Unlock Custom Voices in the chat menu"]],"\n",["label",{"class":"row"},["input",{"id":"hideChatDropdownMemoryItem","type":"checkbox"}],["span",{},"Hide Enable/Disable Memory in the chat menu"]],"\n"]));
  // Only an installed panel registers its read/load handlers.
  const readers = window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null);
  const loaders = window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null);
  readers["keepChatHeaderVisibleWhileTyping"] = () => (checked("keepChatHeaderVisibleWhileTyping"));
  loaders["keepChatHeaderVisibleWhileTyping"] = (settings) => { setChecked("keepChatHeaderVisibleWhileTyping", !!settings.keepChatHeaderVisibleWhileTyping); };
  readers["showChatTopBarTools"] = () => (checked("showChatTopBarTools"));
  loaders["showChatTopBarTools"] = (settings) => { setChecked("showChatTopBarTools", !!settings.showChatTopBarTools); };
  readers["chatTopBarInlineCreator"] = () => (checked("chatTopBarInlineCreator"));
  loaders["chatTopBarInlineCreator"] = (settings) => { setChecked("chatTopBarInlineCreator", !!settings.chatTopBarInlineCreator); };
  readers["hideChatPlayingAsPersona"] = () => checked("hideChatPlayingAsPersona");
  loaders["hideChatPlayingAsPersona"] = settings => { setChecked("hideChatPlayingAsPersona", !!settings.hideChatPlayingAsPersona); };
  readers["hideChatTopBarRatingButton"] = () => (checked("hideChatTopBarRatingButton"));
  loaders["hideChatTopBarRatingButton"] = (settings) => { setChecked("hideChatTopBarRatingButton", !!settings.hideChatTopBarRatingButton); };
  readers["hideChatReplyRatingButton"] = () => checked("hideChatReplyRatingButton");
  loaders["hideChatReplyRatingButton"] = settings => { setChecked("hideChatReplyRatingButton", !!settings.hideChatReplyRatingButton); };
  readers["hideChatReplyVoiceButton"] = () => checked("hideChatReplyVoiceButton");
  loaders["hideChatReplyVoiceButton"] = settings => { setChecked("hideChatReplyVoiceButton", !!settings.hideChatReplyVoiceButton); };
  readers["hideChatTopBarModelButton"] = () => (checked("hideChatTopBarModelButton"));
  loaders["hideChatTopBarModelButton"] = (settings) => { setChecked("hideChatTopBarModelButton", !!settings.hideChatTopBarModelButton); };
  readers["hideChatTopBarContextDot"] = () => (checked("hideChatTopBarContextDot"));
  loaders["hideChatTopBarContextDot"] = (settings) => { setChecked("hideChatTopBarContextDot", !!settings.hideChatTopBarContextDot); };
  readers["hideChatDropdownVoiceUpsell"] = () => (checked("hideChatDropdownVoiceUpsell"));
  loaders["hideChatDropdownVoiceUpsell"] = (settings) => { setChecked("hideChatDropdownVoiceUpsell", !!settings.hideChatDropdownVoiceUpsell); };
  readers["hideChatDropdownMemoryItem"] = () => (checked("hideChatDropdownMemoryItem"));
  loaders["hideChatDropdownMemoryItem"] = (settings) => { setChecked("hideChatDropdownMemoryItem", !!settings.hideChatDropdownMemoryItem); };

})();
