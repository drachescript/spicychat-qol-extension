// One-shot page-world handoff for an explicitly selected creator image.
// Uses the native uploader's own initialization, not its network API or form state.
(() => {
  'use strict';
  try { if (sessionStorage.getItem('ds-qol-tab-paused-v1') === '1') return; } catch {}
  const script = document.currentScript;
  const marker = 'data-dsq-cover-request';
  const result = 'data-dsq-cover-result';
  const nonce = script?.getAttribute(marker);
  if (!nonce || !/^[a-f0-9-]{16,64}$/i.test(nonce)) return;
  const path = location.pathname.replace(/^\/[a-z]{2}(?:-[a-z0-9]{2,8})?(?=\/)/i, '').replace(/\/+$/, '');
  if (!/^\/(?:chatbot\/(?:create|edit(?:\/[^/]+)?|[^/]+\/edit)|create(?:\/chatbot)?|lorebook\/(?:create|edit\/[^/]+|[^/]+\/edit))$/i.test(path)) return;
  const inputs = [...document.querySelectorAll('input[type="file"][data-testid="AvatarCreate-UploadInput"]')]
    .filter(node => node.getAttribute(marker) === nonce);
  const input = inputs.length === 1 ? inputs[0] : null;
  const widget = input?.closest('[data-testid="AvatarCreate"]');
  if (!input?.isConnected || input.disabled || !widget || !input.closest('form') || input.files?.length !== 1) return;
  const file = input.files[0];
  if (!file?.size || file.size > 2 * 1024 * 1024 || !['image/png','image/jpeg','image/webp'].includes(file.type) ||
      script.getAttribute('data-dsq-cover-file') !== [file.size,file.type,file.lastModified].join(':')) return;
  // Once claimed, the content script must not attempt a second upload.
  input.removeAttribute(marker);
  const report = state => input.setAttribute(result,nonce+':'+state);
  const buttons = [...widget.querySelectorAll('button[data-testid="AvatarCreate-UploadButton"]')];
  const button = buttons.length === 1 ? buttons[0] : null;
  if (!button?.isConnected || button.disabled || button.getAttribute('aria-disabled') === 'true' ||
      button.getAttribute('aria-busy') === 'true') { report('uploader-not-ready'); return; }

  // The observed native Upload action clears the input, installs an onchange
  // callback on that exact input, and then calls its click method. Preserve the
  // supplied File, let the site initialize normally, and suppress just this
  // one file-picker invocation. Do not replace any global browser API.
  const oldClick = Object.getOwnPropertyDescriptor(input,'click');
  if (oldClick && !oldClick.configurable) { report('initializer-unavailable'); return; }
  const previousHandler = input.onchange;
  let suppressed = 0;
  let installed = false;
  try {
    Object.defineProperty(input,'click',{configurable:true,writable:true,value:()=>{suppressed++;}});
    installed = true;
    button.click();
  } catch {
    report('initializer-error'); return;
  } finally {
    if (installed) {
      if (oldClick) Object.defineProperty(input,'click',oldClick);
      else delete input.click;
    }
  }
  if (suppressed !== 1 || !input.isConnected || input.closest('[data-testid="AvatarCreate"]') !== widget ||
      typeof input.onchange !== 'function' || input.onchange === previousHandler) {
    report('initializer-unconfirmed'); return;
  }
  try {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    const assigned = input.files?.[0];
    if (!assigned || assigned.size !== file.size || assigned.type !== file.type ||
        assigned.lastModified !== file.lastModified || assigned.name !== file.name) {
      report('selection-rejected'); return;
    }
    report('native-initialized');
    // This is the exact DOM event consumed by the newly installed native
    // handler. Never dispatch another event or call Save on a timeout.
    input.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
    report('native-dispatched');
  } catch {
    report('dispatch-error');
  }
})();
