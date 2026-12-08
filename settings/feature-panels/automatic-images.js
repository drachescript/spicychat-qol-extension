// Settings markup for automatic-images; safe to omit from a Custom Lite package.
(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes("auto-images")) return;
  const target = document.getElementById("ds-native-auto-image-feature-settings");
  if (!target) return;
  const label = document.createElement('label');
  label.className = 'row';
  const checkbox = document.createElement('input');
  checkbox.id = "showAutoImageInlineButton";
  checkbox.type = 'checkbox';
  const description = document.createElement('span');
  description.textContent = "Show compact Auto IMG controls above the message composer (off by default)";
  label.append(checkbox, description);
  target.appendChild(label);
  const autoLabel=document.createElement('label');autoLabel.className='row';
  const auto=document.createElement('input');auto.id='autoImageEveryReply';auto.type='checkbox';
  const text=document.createElement('span');text.textContent='Automatically click the native Generate Image button after every new AI reply (off by default)';
  autoLabel.append(auto,text);target.append(autoLabel);
  const hint=document.createElement('p');hint.className='hint';hint.textContent='Uses the actual SpicyChat image-generation button in the current foreground chat, not custom portraits or backgrounds. Works when QoL hides the native image icon; native restrictions still apply. Default for chats without a saved override. Start/Stop and reply interval are available in chat. Busy/unavailable requests are skipped; normal image allowances apply. Automatic images pause during Continue Queue.';target.append(hint);
  (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null)).autoImageEveryReply=()=>checked('autoImageEveryReply');
  (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null)).autoImageEveryReply=s=>setChecked('autoImageEveryReply',s.autoImageEveryReply===true);
})();
