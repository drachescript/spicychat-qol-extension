// Settings markup for automatic-images; safe to omit from a Custom Lite package.
(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes("auto-images")) return;
  const target = document.getElementById("ds-custom-pictures-feature-settings");
  if (!target) return;
  const label = document.createElement('label');
  label.className = 'row';
  const checkbox = document.createElement('input');
  checkbox.id = "showAutoImageInlineButton";
  checkbox.type = 'checkbox';
  const description = document.createElement('span');
  description.textContent = "Show extra IMG settings button beside SpicyChat's image button (off by default)";
  label.append(checkbox, description);
  target.appendChild(label);
  const autoLabel=document.createElement('label');autoLabel.className='row';
  const auto=document.createElement('input');auto.id='autoImageEveryReply';auto.type='checkbox';
  const text=document.createElement('span');text.textContent='Automatically request a picture after every new AI reply (off by default)';
  autoLabel.append(auto,text);target.append(autoLabel);
  const hint=document.createElement('p');hint.className='hint';hint.textContent='Default for chats without a saved override. Uses native image generation when available; skipped if busy or unavailable. Uses your normal image allowance. IMG button visibility is independent.';target.append(hint);
  (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null)).autoImageEveryReply=()=>checked('autoImageEveryReply');
  (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null)).autoImageEveryReply=s=>setChecked('autoImageEveryReply',s.autoImageEveryReply===true);
})();
