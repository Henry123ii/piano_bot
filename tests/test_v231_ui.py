"""UI regression tests using simulated storage events and no live network."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[1]
STUB=r'''() => {
  const state=window.state={local:{preferences:{uid:'DEMO-UID',phone:'12345678',people:'1',remember:true},agreementConsent:{accepted:true},weeklyEntries:[{id:'saved',weekday:1,start:'11:00',roomId:'2871',enabled:true}],weeklyHistory:{},autoWeeklyEnabled:false},session:{}};
  window.flags={notifications:'granted',keyboard:true,syncFailure:false};window.calls=[];
  const listeners=[];const copy=x=>structuredClone(x);
  const notify=(area,changes)=>{for(const fn of listeners)queueMicrotask(()=>fn(copy(changes),area));};
  const store=area=>({get:async keys=>copy(Object.fromEntries((typeof keys==='string'?[keys]:keys||Object.keys(state[area])).filter(k=>k in state[area]).map(k=>[k,state[area][k]]))),set:async o=>{const ch={};for(const [k,v]of Object.entries(o)){ch[k]={oldValue:state[area][k],newValue:v};state[area][k]=copy(v);}notify(area,ch);},remove:async keys=>{const ch={};for(const k of typeof keys==='string'?[keys]:keys){ch[k]={oldValue:state[area][k]};delete state[area][k];}notify(area,ch);}});
  const local=store('local');window.chrome={storage:{local,session:store('session'),onChanged:{addListener:fn=>listeners.push(fn)}},runtime:{onMessage:{addListener:()=>{}},getURL:f=>'chrome-extension://test/'+f,sendMessage:async m=>{calls.push(m);if(m.type==='HKU_AUTO_SYNC'){if(flags.syncFailure)return {ok:false,error:'Simulated scheduler unavailable'};await local.set({autoScheduleStatus:{enabled:state.local.autoWeeklyEnabled,upcoming:2,updatedAt:Date.now()}});}if(m.type==='HKU_START_MANUAL')return {ok:false,error:'Simulated active booking lock'};return {ok:true};}},notifications:{getPermissionLevel:async()=>flags.notifications},permissions:{contains:async()=>flags.keyboard}};
  if(!crypto.randomUUID)Object.defineProperty(crypto,'randomUUID',{value:()=>('fixture-'+Math.random().toString(36).slice(2))});
}'''
async def main():
  async with async_playwright() as p:
    browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
    page=await browser.new_page(viewport={'width':1100,'height':850});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:asyncio.create_task(d.accept()))
    await page.route('**/*',lambda r:r.abort())
    html=(ROOT/'app.html').read_text().split('<script src="shared.js">')[0]+'</body></html>'
    await page.set_content(html);await page.add_style_tag(content=(ROOT/'app.css').read_text());await page.evaluate(STUB)
    for f in ['shared.js','typing.js','schedule.js','app.js','planner.js']:await page.add_script_tag(content=(ROOT/f).read_text())
    await page.wait_for_function("document.querySelectorAll('#weeklyRuns tr').length>=2")
    await page.locator('#weeklyBtn').click()
    async def check(cond,label):
      assert cond,label
      print('PASS:',label,flush=True)
    async def click(id):await page.locator('#'+id).click(timeout=5000)
    async def wait(expr):await page.wait_for_function(expr,timeout=5000)
    async def toggle_on():await click('autoWeeklyToggle');await page.locator('#autoWeeklyDialog').wait_for(state='visible')
    async def enabled(wanted):
      await wait(f"state.local.autoWeeklyEnabled==={str(wanted).lower()} && document.getElementById('autoWeeklyToggle').checked==={str(wanted).lower()} && !document.getElementById('autoWeeklyToggle').disabled")
    await check(not await page.locator('#autoWeeklyToggle').is_checked(),'saved weekly schedule initially OFF')
    await toggle_on();await check(not await page.evaluate('state.local.autoWeeklyEnabled'),'click only requests confirmation; not authorization')
    await click('autoWeeklyCancel');await enabled(False);await check(not await page.locator('#autoWeeklyDialog').is_visible(),'cancel leaves auto mode OFF')
    await toggle_on();await page.evaluate("chrome.storage.local.set({autoScheduleStatus:{enabled:false,upcoming:0,updatedAt:Date.now()}})")
    await check(await page.locator('#autoWeeklyDialog').is_visible(),'background refresh does not dismiss authorization dialog')
    await click('autoWeeklyConfirm');await enabled(True);await check(await page.locator('#autoWeeklyStatus').inner_text() and 'ON' in await page.locator('#autoWeeklyStatus').inner_text(),'saved details enable automatic mode with real storage events')
    await click('autoWeeklyToggle');await enabled(False);await check(True,'automatic mode turns OFF without a second confirmation')
    await page.evaluate("flags.notifications='denied'");await toggle_on();await click('autoWeeklyConfirm');await page.locator('#autoDialogError').wait_for(state='visible');await check('Notifications are blocked' in await page.locator('#autoDialogError').inner_text() and not await page.evaluate('state.local.autoWeeklyEnabled'),'blocked notifications explain failure inline and stay OFF');await click('autoWeeklyCancel')
    await page.evaluate("flags.notifications='granted';flags.keyboard=false");await toggle_on();await click('autoWeeklyConfirm');await page.locator('#autoDialogError').wait_for(state='visible');await check('permission is missing' in await page.locator('#autoDialogError').inner_text(),'missing keyboard permission explained inline');await click('autoWeeklyCancel')
    await page.evaluate("flags.keyboard=true;document.getElementById('uid').value=''");await toggle_on();await click('autoWeeklyConfirm');await page.locator('#autoDialogError').wait_for(state='visible');await check('enter your UID' in await page.locator('#autoDialogError').inner_text(),'missing personal details explained inline');await click('autoWeeklyCancel')
    await page.evaluate("document.getElementById('uid').value='DEMO-UID';flags.syncFailure=true");await toggle_on();await click('autoWeeklyConfirm');await enabled(True);await check('could not confirm' in await page.locator('#autoWeeklyError').inner_text(),'failed background sync does not misreport saved authorization')
    await page.evaluate('flags.syncFailure=false');await click('refreshWeeklyBtn');await page.locator('#autoWeeklyError').wait_for(state='hidden');await check(True,'Refresh timetable recovers scheduler confirmation')
    await click('autoWeeklyToggle');await enabled(False)
    key=await page.evaluate('HKUWeekly.occurrences(state.local.weeklyEntries)[0].key')
    await page.evaluate("async key=>{await chrome.storage.session.set({activeRun:{id:'active',slotKey:key,weeklyKey:key,status:'armed'}});await chrome.storage.local.set({weeklyHistory:{[key]:{status:'armed',runId:'active',at:Date.now()}}});}",key)
    await wait("document.querySelector('#weeklyRuns .status-pill').textContent==='Create armed'")
    await check(await page.locator('#weeklyRuns .run-time').first.is_disabled(),'armed slot cannot be reviewed a second time')
    await check(await page.locator('#weeklyRuns tr').first.get_by_text('Reset after checking HKU').count()==0,'no Reset on active armed slot')
    await page.evaluate("chrome.storage.session.remove('activeRun')");await wait("document.querySelector('#weeklyRuns .status-pill').textContent==='Outcome unknown'")
    await check(await page.locator('#weeklyRuns tr').first.get_by_text('Reset after checking HKU').is_visible(),'orphaned armed slot exposes deliberate Reset, not automatic resubmission')
    await page.locator('#weeklyRuns tr').first.get_by_text('Reset after checking HKU').click();await wait("!document.querySelector('#weeklyRuns .run-time').disabled")
    await page.locator('#weeklyRuns .run-time').first.click();await page.locator('#reviewDialog').wait_for(state='visible')
    await check(await page.locator('#reviewDialog').is_visible(),'confirmed Reset restores weekly Review')
    await click('reviewStart');await page.locator('#reviewDialogError').wait_for(state='visible');await check('active booking lock' in await page.locator('#reviewDialogError').inner_text(),'manual confirm failure remains visible in review dialog')
    await click('reviewBack');await check(not errors,'no unhandled page errors')
    await check(not await page.evaluate("calls.some(c=>c.type==='HKU_RUN_ARM'||c.type==='HKU_RUN_ATTEMPT')"),'no booking submission requests were sent in UI test')
    await browser.close()
asyncio.run(main())
