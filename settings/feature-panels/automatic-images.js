// Settings markup for automatic-images; safe to omit from a Custom Lite package.
(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes("auto-images")) return;
  const target = document.getElementById("ds-native-auto-image-feature-settings");
  if (!target) return;
  const heading=document.createElement('h3');heading.textContent='Auto Image Generation';target.append(heading);
  const label = document.createElement('label');
  label.className = 'row';
  const checkbox = document.createElement('input');
  checkbox.id = "showAutoImageInlineButton";
  checkbox.type = 'checkbox';
  const description = document.createElement('span');
  description.textContent = "Show Auto Image Generation controls above the message composer (Auto IMG / image queue)";
  label.append(checkbox, description);
  target.appendChild(label);
  const autoLabel=document.createElement('label');autoLabel.className='row';
  const auto=document.createElement('input');auto.id='autoImageEveryReply';auto.type='checkbox';
  const text=document.createElement('span');text.textContent='Automatically generate an image after every new AI reply (default for chats without a saved override; off by default)';
  autoLabel.append(auto,text);target.append(autoLabel);
  const hint=document.createElement('p');hint.className='hint';hint.textContent='Open a saved chat to use Start IMG, Every reply / Every N replies, IMG now, or the experimental 1–10 image queue. The queue waits for a new native image and stops if completion is uncertain, the chat changes, or an error appears. Uses normal image allowance even if QoL hides the image button. Group chats require native participant selection; use IMG now. Continue Queue and image automation cannot run together.';target.append(hint);
  (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null)).autoImageEveryReply=()=>checked('autoImageEveryReply');
  (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null)).autoImageEveryReply=s=>setChecked('autoImageEveryReply',s.autoImageEveryReply===true);
})();
