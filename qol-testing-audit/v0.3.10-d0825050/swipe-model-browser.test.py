from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
root=Path(sys.argv[1]); n=0
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run'])
 ctx=b.new_context(offline=True);ctx.route('**/*',lambda route:route.abort());page=ctx.new_page()
 page.set_content('''<style>body{margin:0}#message-test{width:340px} .trailing{display:flex;justify-content:flex-end;max-width:100%}.versionSwitch{display:grid;grid-template-columns:56px 28px 56px;width:140px}.edge{display:flex;min-width:0;width:56px}button{box-sizing:border-box;width:auto;min-width:22px}p{margin:0}</style><div id="message-test"><div class="trailing" data-testid="ReplyActionRow-Trailing"><div class="versionSwitch" data-testid="VersionSwitch"><div class="edge" data-testid="VersionSwitch-StartEdge"><button data-testid="VersionSwitch-FirstVersionButton">«</button><button data-testid="VersionSwitch-PreviousVersionButton">‹</button></div><p data-testid="VersionSwitch-VersionCount">1245/1245</p><div class="edge" data-testid="VersionSwitch-EndEdge"><button data-testid="VersionSwitch-NextVersionButton">›</button><button data-testid="VersionSwitch-LastVersionButton">»</button></div></div></div></div>''')
 page.evaluate('''()=>{window.DragonScriptQoL={state:{settings:{enabled:true,showSwipeJumpButtons:true,showSwipeJumpToNumber:true}},qsa:(s,r=document)=>[...r.querySelectorAll(s)],normalize:s=>String(s||'').trim().toLowerCase(),isSingleChatPage:()=>true};}''')
 source=(root/'content/scroll-to-top.js').read_text(); marker='  DS.removeScrollToTopButton = removeButtons;';assert marker in source
 page.add_script_tag(content=source.replace(marker,marker+'\nwindow.fixtureSwipe={locateSwipeRow,updateSwipeButtons,updateSwipeNumberControl,removeSwipeButtons};'))
 page.add_style_tag(path=str(root/'content.css'))
 def check(expr):
  global n
  assert page.evaluate(expr),expr;n+=1
 page.evaluate('''()=>{let r=fixtureSwipe.locateSwipeRow(document.querySelector('#message-test'));fixtureSwipe.updateSwipeButtons(r,false);fixtureSwipe.updateSwipeNumberControl(r,false)}''')
 check('()=>document.querySelectorAll(".ds-qol-swipe-jump[data-ds-swipe-target=first],.ds-qol-swipe-jump[data-ds-swipe-target=last]").length===0')
 check('()=>document.querySelector("[data-ds-swipe-target=number]").parentElement.dataset.testid==="VersionSwitch"')
 check('()=>document.querySelector("[data-ds-swipe-target=number] input").max==="1245"')
 check('()=>document.querySelector("[data-testid=VersionSwitch-VersionCount]").scrollWidth<=document.querySelector("[data-testid=VersionSwitch-VersionCount]").clientWidth+1')
 check('()=>getComputedStyle(document.querySelector("[data-testid=VersionSwitch]")).display==="flex"')
 check('()=>document.querySelector("[data-testid=VersionSwitch]").getBoundingClientRect().right<=document.querySelector("#message-test").getBoundingClientRect().right+1')
 check('()=>{let c=document.querySelector("[data-testid=VersionSwitch-VersionCount]").getBoundingClientRect(),i=document.querySelector("[data-ds-swipe-target=number]").getBoundingClientRect();return c.right<=i.left||i.right<=c.left||c.bottom<=i.top||i.bottom<=c.top}')
 page.evaluate('''()=>{document.querySelector('#message-test').style.width='235px';document.querySelector('[data-testid=VersionSwitch-VersionCount]').textContent='10000/10000';let r=fixtureSwipe.locateSwipeRow(document.querySelector('#message-test'));fixtureSwipe.updateSwipeButtons(r,true);fixtureSwipe.updateSwipeNumberControl(r,true)}''')
 check('()=>!!document.querySelector("[data-ds-swipe-target=first]")')
 check('()=>!document.querySelector("[data-ds-swipe-target=last]")')
 check('()=>document.querySelector("[data-testid=VersionSwitch-VersionCount]").scrollWidth<=document.querySelector("[data-testid=VersionSwitch-VersionCount]").clientWidth+1')
 check('()=>document.querySelector("[data-testid=VersionSwitch]").getBoundingClientRect().right<=document.querySelector("#message-test").getBoundingClientRect().right+1')
 page.evaluate('()=>fixtureSwipe.removeSwipeButtons()')
 check('()=>document.querySelectorAll(".ds-qol-swipe-jump").length===0')
 check('()=>getComputedStyle(document.querySelector("[data-testid=VersionSwitch]")).display==="grid"')
 # Synthetic model menu using the native leaf row structure and current model names; no saved private chat HTML retained.
 names=['Qwen Plus Character','Default','Zeta G4 26b','Stheno','Lyra Spiced','Squelching Fantasies 8B','SpicedQ3 A3B','Lyra 12B V4','Magnum 12B','Magnum Diamond 24B','Codex 24B','Shimizu 24B','SpicyXL 132B','Qwen3 235B 2507','Qwen3 235B - Wildcard Mode','Glam 5.3 Flash','Skyli Seed','Glam Arcturus','Glam 4.6','Deepseek V3','Deepseek V3 - Wildcard Mode','Glam 5.1','Kimi K2 1024B','MiMo V2.6 Pro','Deepseek V4 Pro']
 import html
 page.set_content('<div class="fixed" id="models"><p>Select a model</p>'+''.join(f'<div class="cursor-pointer"><p>{html.escape(name)}</p><p>Model description for synthetic testing only.</p></div>' for name in names)+'<button>Set Model</button></div>')
 source=(root/'content/model-selector.js').read_text();marker='  DS.applyModelSelectorTools = function applyModelSelectorTools() {';assert marker in source
 page.add_script_tag(content=source.replace(marker,'  window.fixtureModels={findModelRows,findExploreModelRoots};\n'+marker))
 assert page.evaluate('()=>fixtureModels.findModelRows(document.querySelector("#models")).map(e=>e.name)')==names;n+=1
 check('()=>fixtureModels.findExploreModelRoots().some(e=>e.id==="models")')
 b.close();print(f'{n} isolated Chromium swipe/model assertions passed')
