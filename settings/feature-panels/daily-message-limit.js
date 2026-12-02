// Daily Message Limit owns its Settings panel and setting handlers.
(() => {
  'use strict';
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) &&
      !profile.features.includes('daily-message-limit')) return;
  const host = document.getElementById('ds-feature-panel-daily-message-limit');
  if (!host) return;
  const section = document.createElement('section');
  section.className = 'card';
  section.id = 'dailyMessageLimitSettingsCard';
  const heading = document.createElement('h2');
  heading.textContent = 'Generation usage tracker';
  const label = document.createElement('label');
  label.className = 'row';
  const checkbox = document.createElement('input');
  checkbox.id = 'dailyMessageLimitTrackerEnabled';
  checkbox.type = 'checkbox';
  const caption = document.createElement('span');
  caption.textContent = 'Track generation usage and observed restrictions in chat';
  label.append(checkbox, caption);
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = 'Counts locally observed successful generations, including regenerations and continuations, using the account scope of each native request. The rolling 24-hour count is separate from estimated cycle usage and retained history; coverage may be incomplete. Remembers restrictions and recovery across reloads and restarts. Shows a Support-based 24-hour estimate only when quota exhaustion is suspected; partial recovery does not restart it. The observed cycle counter and timestamped history are separate. No authoritative server reset time or remaining quota is available. Use the in-chat tracker details to reset the estimated usage or separately clear history. No test generations are sent.';
  const detailedLabel = document.createElement('label');
  detailedLabel.className = 'row';
  const detailed = document.createElement('input');
  detailed.id = 'dailyMessageLimitShowDetailed';
  detailed.type = 'checkbox';
  const detailedCaption = document.createElement('span');
  detailedCaption.textContent = 'Always show detailed generation counter in chat';
  detailedLabel.append(detailed, detailedCaption);
  const visibilityHint = document.createElement('p');
  visibilityHint.className = 'hint';
  visibilityHint.textContent = 'By default the counter is hidden until locally observed rolling 24-hour usage reaches 90% of the known plan limit, or a restriction is observed. Tracking continues while hidden. Enable the detailed counter to view counts and access its history controls at any time.';
  section.append(heading, label, detailedLabel, visibilityHint, hint);
  host.replaceWith(section);
  (window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null)).dailyMessageLimitTrackerEnabled =
    () => checkbox.checked;
  (window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null)).dailyMessageLimitTrackerEnabled =
    settings => { checkbox.checked = settings.dailyMessageLimitTrackerEnabled === true; };
  window.__DSQ_FEATURE_SETTINGS_READERS__.dailyMessageLimitShowDetailed = () => detailed.checked;
  window.__DSQ_FEATURE_SETTINGS_LOADERS__.dailyMessageLimitShowDetailed = settings => { detailed.checked = settings.dailyMessageLimitShowDetailed === true; };
})();
