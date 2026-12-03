from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
r=Path(sys.argv[1]); n=0
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-background-networking'])
 c=b.new_context();c.route('**/*',lambda route: route.fulfill(status=200,content_type='text/html',body='<!doctype html><html><body><div id="header"><button aria-label="chat-dropdown">Chat</button></div><div id="alerts"></div></body></html>') if route.request.is_navigation_request() else route.abort())
 page=c.new_page();page.set_content('<div id="header"><button aria-label="chat-dropdown">Chat</button></div><div id="alerts"></div>')
 page.evaluate('''() => {
   if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());window.fixture={key:'a'.repeat(64),tier:'free',used:0,restrict:false,delay:0,calls:[],fail:false};
   window.DragonScriptQoL={state:{settings:{enabled:true,dailyMessageLimitTrackerEnabled:true,dailyMessageLimitShowDetailed:false}},isSingleChatPage:()=>true,nativeSubscriptionTier:()=>fixture.tier};
   window.chrome={runtime:{sendMessage(m,cb){fixture.calls.push(m.action);const summary={ok:!fixture.fail,success:fixture.used,failed:0,unconfirmed:0,retained:fixture.used,retainedSuccess:fixture.used,totalSuccess:fixture.used,observedUsage:fixture.used,tier:fixture.tier,scopeLinked:true,episode:fixture.restrict?{active:true,quotaEvidence:'native-notice',start:Date.now(),successes:0}:null};setTimeout(()=>cb(m.action==='summary'?summary:{ok:true}),m.action==='summary'?fixture.delay:0)}}};
   window.addEventListener('ds-qol-quota-profile-read-v1', e=>window.dispatchEvent(new CustomEvent('ds-qol-quota-profile-response-v1',{detail:{requestId:e.detail.requestId,scopeKey:fixture.key,scopeAt:Date.now(),tier:fixture.tier}})));
 }''')
 page.add_script_tag(path=str(r/'content/daily-message-limit.js'))
 def eq(actual,expected,label):
  global n
  assert actual==expected,(label,actual,expected);n+=1
 def refresh(**kw):
  page.evaluate('''v=>{Object.assign(fixture,v);document.dispatchEvent(new Event('visibilitychange'))}''',kw);page.wait_for_timeout(100)
 def visible():return page.locator('#ds-qol-generation-quota-button').count()==1
 def label():return page.locator('#ds-qol-generation-quota-button').text_content()
 page.wait_for_timeout(100);eq(visible(),False,'default hidden at zero')
 refresh(used=1799);eq(visible(),False,'free below threshold')
 refresh(used=1800);eq(visible(),True,'free 90%');eq(label(),'◔ 1,800 / 2,000','free count')
 refresh(used=1799);eq(visible(),False,'rolling usage below threshold')
 # change the scope/tier together, forcing the native account boundary.
 refresh(key='b'*64,tier='paid_basic',used=4499);eq(visible(),False,'supporter below threshold')
 refresh(used=4500);eq(visible(),True,'supporter 90%');eq(label(),'◔ 4,500 / 5,000','supporter count')
 refresh(used=1,restrict=True);eq(visible(),True,'restriction overrides threshold');eq(label().startswith('◷'),True,'restriction label')
 refresh(restrict=False);eq(visible(),False,'restriction resolved')
 page.evaluate('''()=>{DragonScriptQoL.state.settings.dailyMessageLimitShowDetailed=true;document.dispatchEvent(new Event('visibilitychange'))}''');page.wait_for_timeout(100);eq(visible(),True,'detailed opt-in');eq(label(),'◔ 1 / 5,000','detailed low usage')
 page.locator('#ds-qol-generation-quota-button').click();eq(page.locator('#ds-qol-daily-message-limit').count(),1,'detail panel')
 eq('Rolling 24h observed' in page.locator('#ds-qol-daily-message-limit').inner_text(),True,'details available')
 refresh(key='c'*64,tier='free',used=0,delay=300);eq(page.locator('#ds-qol-daily-message-limit').count(),0,'stale panel removed on switch');eq(visible(),False,'old account count removed during refresh')
 page.wait_for_timeout(350);eq(label(),'◔ 0 / 2,000','new account verified count')
 refresh(fail=True,delay=0);eq(label(),'◔ ?','read error not false zero')
 page.evaluate('''()=>{DragonScriptQoL.state.settings.dailyMessageLimitShowDetailed=false;document.dispatchEvent(new Event('visibilitychange'))}''');page.wait_for_timeout(100);eq(visible(),False,'unknown hidden in default mode')
 refresh(fail=False,used=1)
 page.evaluate('''()=>{document.querySelector('#alerts').innerHTML=`<div role="alert">You've hit your 2,000 daily message limit.</div>`;document.dispatchEvent(new Event('visibilitychange'))}''');page.wait_for_timeout(100);eq(visible(),True,'native notice overrides threshold');eq(label(),'◷ limit reached','native warning immediate')
 page.evaluate('''()=>{DragonScriptQoL.state.settings.dailyMessageLimitTrackerEnabled=false;document.dispatchEvent(new Event('visibilitychange'))}''');page.wait_for_timeout(100);eq(visible(),False,'tracker disabled')
 eq(page.evaluate("fixture.calls.filter(a=>a==='record').length"),0,'no synthetic generation requests')
 # Settings panel actual code/readers/loaders
 page.set_content('<div id="ds-feature-panel-daily-message-limit"></div>');page.add_script_tag(path=str(r/'settings/feature-panels/daily-message-limit.js'))
 eq(page.locator('#dailyMessageLimitShowDetailed').is_checked(),False,'new setting unchecked')
 page.evaluate('''()=>__DSQ_FEATURE_SETTINGS_LOADERS__.dailyMessageLimitShowDetailed({dailyMessageLimitShowDetailed:true})''');eq(page.locator('#dailyMessageLimitShowDetailed').is_checked(),True,'saved explicit true')
 eq(page.evaluate('''()=>__DSQ_FEATURE_SETTINGS_READERS__.dailyMessageLimitShowDetailed()'''),True,'reader true')
 page.evaluate('''()=>__DSQ_FEATURE_SETTINGS_LOADERS__.dailyMessageLimitShowDetailed({})''');eq(page.locator('#dailyMessageLimitShowDetailed').is_checked(),False,'unset defaults off')
 # New page with actual My Creations filters and mock card collection.
 page2=c.new_page();page2.set_content('''<div data-testid="BotListToolbarV2-Dropdowns"></div><div id="cards" style="display:flex"><article id="a" style="order:7"><h2>Z</h2><a href="/chat/a"></a></article><article id="b" style="order:9"><h2>A</h2><a href="/chat/b"></a></article></div>''')
 page2.evaluate('''()=>{window.fixture={reads:0,route:true,hideReads:0};window.DragonScriptQoL={state:{settings:{enabled:true,enableMyCreationsFilters:true,rememberMyCreationsView:true}},isMyCreationsChatbotsPage:()=>fixture.route,collectCards:()=>[...document.querySelectorAll('article')].map(card=>({card,anchor:card.querySelector('a')})),botIdFromHref:h=>h.split('/').at(-1),getBestHideTarget:card=>{fixture.hideReads++;return card},getRememberedMyCreationsFilters:()=>{fixture.reads++;return new Promise(r=>fixture.release=r)}}}''')
 page2.add_script_tag(path=str(r/'content/my-creations-filters.js'))
 page2.evaluate('''()=>{const DS=DragonScriptQoL;DS.applyMyCreationsFilters();DS.applyMyCreationsFilters();}''');page2.wait_for_timeout(50);eq(page2.evaluate('fixture.reads'),1,'coalesced hydration')
 page2.evaluate('''()=>fixture.release({sort:'native'})''');page2.wait_for_timeout(50);eq(page2.evaluate("document.querySelector('#a').style.order"),'7','native order preserved');eq(page2.evaluate('fixture.hideReads'),0,'default no hide target scan')
 eq(page2.locator('#ds-my-creations-filter-root').get_attribute('data-ds-owned'),'1','toolbar owned')
 page2.evaluate('''()=>{window.mutations=[];new MutationObserver(rs=>mutations.push(...rs)).observe(document.querySelector('#ds-my-creations-filter-root'),{subtree:true,childList:true,characterData:true});}''')
 page2.evaluate('''()=>DragonScriptQoL.applyMyCreationsFilters()''');page2.wait_for_timeout(50);eq(page2.evaluate('mutations.length'),0,'no unchanged text mutation')
 page2.evaluate('''()=>{DragonScriptQoL.state.myCreationsFilters.sort='name';return DragonScriptQoL.applyMyCreationsFilters()}''');eq(page2.evaluate("document.querySelector('#b').style.order"),'0','explicit sort')
 page2.evaluate('''()=>{DragonScriptQoL.state.myCreationsFilters.sort='native';return DragonScriptQoL.applyMyCreationsFilters()}''');eq(page2.evaluate("document.querySelector('#a').style.order"),'7','restore native a');eq(page2.evaluate("document.querySelector('#b').style.order"),'9','restore native b')
 page2.evaluate('''()=>{DragonScriptQoL.state.settings.enableMyCreationsFilters=false;return DragonScriptQoL.applyMyCreationsFilters()}''');eq(page2.locator('#ds-my-creations-filter-root').count(),0,'cleanup toolbar');eq(page2.evaluate("document.querySelector('#a').style.order"),'7','cleanup preserves native order')
 b.close()
print(f'{n} isolated Chromium fixture assertions passed; no production network requests.')
