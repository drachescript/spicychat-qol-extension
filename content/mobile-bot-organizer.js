// Compact mobile launcher for the existing optional Bot Organizer toolbar.
// Leaves all organizer controls intact and never changes native SpicyChat layout.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  'use strict';
  const ID = 'ds-bot-org-mobile-toggle';
  const STYLE_ID = 'ds-bot-org-mobile-compact-style';
  const QUERY = '(max-width: 700px)';
  const DS = window.DragonScriptQoL || {};
  const media = window.matchMedia?.(QUERY);
  if (!media) return;
  let expanded = false;
  let toolbarObserver = null;
  let observedToolbar = null;
  let observer = null, watching = false, pageHidden = false, listeners = false, watchedParent = null;
  const enabled=()=>!!DS.state?.settings?.enabled && !!DS.state?.settings?.enableBotOrganizer && DS.featureBuildProfile?.isInstalled?.('mobile-bot-organizer')!==false;
  function releaseToolbar(){
    toolbarObserver?.disconnect();toolbarObserver=null;
    if(observedToolbar){observedToolbar.removeAttribute('data-ds-mobile-collapsed');observedToolbar.querySelector(`#${ID}`)?.remove();observedToolbar=null;}
  }

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      @media (max-width:700px) {
        #ds-bot-organizer-toolbar[data-ds-mobile-collapsed="1"] {
          left: auto !important;
          right: max(8px, env(safe-area-inset-right)) !important;
          bottom: max(70px, calc(58px + env(safe-area-inset-bottom))) !important;
          width: auto !important;
          max-width: calc(100vw - 16px) !important;
          padding: 5px !important;
          display: flex !important;
          overflow: visible !important;
          grid-template-columns: none !important;
        }
        #ds-bot-organizer-toolbar[data-ds-mobile-collapsed="1"] > :not(#${ID}) {
          display: none !important;
        }
        #ds-bot-organizer-toolbar #${ID} {
          display: inline-flex !important;
          width: auto !important;
          min-width: 0 !important;
          align-items: center;
          justify-content: center;
          white-space: nowrap;
          padding: 6px 10px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        #ds-bot-organizer-toolbar[data-ds-mobile-collapsed="0"] #${ID} {
          grid-column: 1 / -1;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function updateToolbar(toolbar) {
    const button = toolbar.querySelector(`#${ID}`);
    if (!button) return;
    const collapsed = expanded ? '0' : '1';
    const text = expanded ? 'Close organizer' : 'Organize bots';
    const label = expanded ? 'Close bot organizer controls' : 'Open bot organizer controls';
    if (toolbar.dataset.dsMobileCollapsed !== collapsed) toolbar.dataset.dsMobileCollapsed = collapsed;
    if (button.textContent !== text) button.textContent = text;
    if (button.getAttribute('aria-expanded') !== String(expanded)) button.setAttribute('aria-expanded', String(expanded));
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  }

  function refresh() {
    const toolbar = document.getElementById('ds-bot-organizer-toolbar');
    if (!media.matches || !toolbar || !enabled() || pageHidden) {releaseToolbar();return;}
    installStyle();
    if (observedToolbar !== toolbar || !toolbarObserver) {
      releaseToolbar();
      observedToolbar = toolbar;
      toolbarObserver = new MutationObserver(() => {
        // The organizer occasionally replaces all controls after mode changes.
        // Observe only its immediate children, never the full page subtree.
        if (!toolbar.querySelector(`#${ID}`)) refresh();
      });
      toolbarObserver.observe(toolbar, { childList: true });
    }
    if (!toolbar.querySelector(`#${ID}`)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = ID;
      button.addEventListener('click', () => {
        expanded = !expanded;
        updateToolbar(toolbar);
      });
      toolbar.prepend(button);
    }
    updateToolbar(toolbar);
  }

  function onBodyMutation(records){
    if(records.some(record=>[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.id==='ds-bot-organizer-toolbar'||node.querySelector?.('#ds-bot-organizer-toolbar')))))refresh();
  }
  function onHide(){pageHidden=true;sync();}
  function onShow(){pageHidden=false;sync();}
  function sync(){
    const active=enabled();
    if(active!==listeners){
      const method=active?'addEventListener':'removeEventListener';
      media[method]?.('change',sync);window[method]('pagehide',onHide);window[method]('pageshow',onShow);listeners=active;
      if(!active)pageHidden=false;
    }
    const parent=document.body, wanted=!!(active&&media.matches&&!pageHidden&&parent);
    if(!wanted||watchedParent!==parent){observer?.disconnect();observer=null;watching=false;watchedParent=null;}
    if(wanted&&!watching){observer=new MutationObserver(onBodyMutation);observer.observe(parent,{childList:true});watching=true;watchedParent=parent;refresh();}
    else if(!wanted)releaseToolbar();
  }
  DS.syncMobileBotOrganizerResources=sync;
  DS.getMobileBotOrganizerRuntimeStatus=()=>({listeners,bodyObserver:watching,toolbarObserver:!!toolbarObserver});
  // Existing scheduler owns subsequent activation; no observer while disabled.
  if(document.body)sync();else document.addEventListener('DOMContentLoaded',sync,{once:true});
})();
}
