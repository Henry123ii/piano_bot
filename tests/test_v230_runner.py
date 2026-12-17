"""Real Chromium keyboard/input smoke test of runner.js against inert mock HKU pages.
No live network requests or official extension installation occur.
"""
import asyncio, time, os, json
from pathlib import Path
from playwright.async_api import async_playwright
P=Path(__file__).resolve().parents[1]
BASE='https://hkufbs.hku.hk/fbs/centralbook/book/Web/'
ID='22222222-2222-4222-a222-222222222222'
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True,executable_path='/usr/bin/chromium')
  ctx=await browser.new_context(viewport={'width':1040,'height':820});pages={};urls={};cdps={};nextid=20
  hist={'local':{},'session':{}};hist['session']['activeRun']={'id':ID,'status':'reserved','auto':True,'runnerWindowId':5};
  now=int(time.time()*1000)
  # Past relative to release; prepare-now is the rehearsal of the same engine.
  booking_date=__import__('datetime').datetime.fromtimestamp(time.time()+9*86400,__import__('datetime').timezone.utc).date().isoformat()
  timed=os.environ.get('HKU_RUNNER_TIMED')=='1' or os.environ.get('HKU_RUNNER_CANCEL')=='1'
  cancelling=os.environ.get('HKU_RUNNER_CANCEL')=='1'
  scenario=os.environ.get('HKU_230_CASE','success')
  # All HTML is a fixture. Explicitly abort any actual external network request.
  await ctx.route('**/*',lambda route:route.abort())
  from datetime import datetime, timezone, timedelta
  release=datetime.now(timezone(timedelta(hours=8)))+timedelta(seconds=21)
  c={'roomId':'2871','date':booking_date,'start':'14:00','end':'15:00','people':'1','uid':'TEST-STUDENT','phone':'12345678','agreementAccepted':True,
     'mode':'scheduled' if timed else 'now','releaseDate':release.strftime('%Y-%m-%d'),'releaseTime':release.strftime('%H:%M:%S'),'offset':0.2 if timed else 0,'captchaLead':8 if timed else 10,'late':15,'dryRun':False,'runId':ID}
  hist['session']['runPayload']={'config':c,'auto':True}
  sent={'posts':0,'outcome':None,'attempts':0,'screenshots':0,'events':[],'retry':0,'forms':0,'interrupted':False,'shield':False,'worker':False}
  errors=[]
  def store(area):
   d=hist[area]
   return d
  async def bridge(source,op,args):
   nonlocal nextid
   if op.startswith('storage.'):
    _,area,method=op.split('.');d=store(area)
    if method=='get':
     keys=args[0];keys=[keys] if isinstance(keys,str) else keys
     return {k:d[k] for k in (keys or d) if k in d}
    if method=='set':d.update(args[0]);return None
    if method=='remove':
     keys=args[0];keys=[keys] if isinstance(keys,str) else keys
     for k in keys:d.pop(k,None)
     return None
   if op=='tabs.getCurrent':return {'id':1,'windowId':5}
   if op=='tabs.create':
    t=args[0];id=nextid;nextid+=1;url=t['url'];page=await ctx.new_page();pages[id]=page;urls[id]=url
    if 'dashboard.php' in url:
     body='<!doctype html><title>HKUFBS Dashboard</title><a href="logout.php">Log out</a><a href="schedule.php">Booking</a>'
    else:
     sent['forms']+=1
     body='''<!doctype html><title>HKUFBS reservation</title><a href="logout.php">Log out</a>
     <form id="booking"><label for="uid">Student UID No.</label><input id="uid" value="TEST-STUDENT">
     <label for="phone">Contact No.</label><input id="phone" value="12345678">
     <label for="people">Total Number of People Using the Room</label><input id="people" type="number" value="1">
     <input id="attribute-65" type="checkbox"><button type="submit">Create</button></form>
     <div id="reservation-response-text" role="alert" style="display:none"></div>
     <script>window.__mockPosts=0;document.querySelector('#booking').addEventListener('submit',e=>{e.preventDefault();window.__mockPosts++;const el=document.querySelector('#reservation-response-text');el.style.display='block';if(window.__fixtureNetwork){el.style.display='none';fetch(window.__fixtureNetwork,{method:'POST'});}else el.textContent=window.__fixtureReply;});</script>'''
    await page.set_content(body)
    if '/reservation/?' in url:
     message='Reservation created successfully. Reference number: TEST-0001'
     if scenario in ('retry','retry-fail') and (sent['forms']==1 or scenario=='retry-fail'):message='Reservation could not be made. Invalid contact number. Exact portal error TEST-FAIL'
     if scenario=='unknown':message='Please confirm your booking in the panel. Exact portal prompt TEST-UNKNOWN'
     await page.evaluate('(m)=>window.__fixtureReply=m',message)
     if scenario=='network':
      await page.evaluate('''url=>{window.__fixtureNetwork=url;window.fetch=async()=>new Response(JSON.stringify({message:'Reservation created successfully. Network reference TEST-0001'}),{status:200,headers:{'Content-Type':'application/json'}});}''',BASE+'reservation/save.php')
    await page.evaluate('''() => {
     window.__fixtureSession={values:{},getItem(k){return this.values[k]||null},setItem(k,v){this.values[k]=v},removeItem(k){delete this.values[k]}};
     window.__listeners=[];
     window.chrome={runtime:{onMessage:{addListener:f=>window.__listeners.push(f)}}};
     window.__dispatch=m=>{let r;for(const f of window.__listeners){f(m,{},v=>r=v);}return r;};
    }''')
    code=(P/'shared.js').read_text()+'\n'+(P/'precision.js').read_text()+'\n'+(P/'content.js').read_text()
    await page.evaluate('(a)=>new Function("location","sessionStorage",a.code)(new URL(a.url),window.__fixtureSession)',{'code':code,'url':url})
    return {'id':id,'url':url,'windowId':5,'status':'complete'}
   if op=='tabs.get':return {'id':args[0],'url':urls[args[0]],'status':'complete','windowId':5}
   if op=='tabs.update':return {'id':args[0],'url':urls[args[0]],'status':'complete','windowId':5}
   if op=='tabs.sendMessage':
    id,msg=args[0],args[1]
    if msg['type'] in ['HKU_CAPTCHA_CLICK','HKU_TYPE_FINISH','HKU_PRECISION_ARM']:
     sent['events'].append((msg['type'],time.time()*1000))
    if msg['type']=='HKU_CAPTCHA_CLICK':return {'ok':True,'clicked':False}
    return await pages[id].evaluate('m=>window.__dispatch(m)',msg)
   if op=='scripting.executeScript':
    if scenario=='network':
     id=args[0]['target']['tabId'];await pages[id].evaluate('(a)=>new Function("location",a.code)(new URL(a.url))',{'code':(P/'response-bridge.js').read_text(),'url':urls[id]})
    return []
   if op=='debugger.attach':cdps[args[0]['tabId']]=await ctx.new_cdp_session(pages[args[0]['tabId']]);return None
   if op=='debugger.sendCommand':
    id=args[0]['tabId'];r=await cdps[id].send(args[1],args[2]);key=args[2]
    if scenario=='interference' and not sent['interrupted'] and key.get('type')=='keyDown' and key.get('text'):
     page=pages[id];sent['interrupted']=True
     # A real pointer action during protected typing must not change focus.
     box=await page.locator('#phone').bounding_box();await page.mouse.click(box['x']+5,box['y']+5)
     sent['shield']=await page.evaluate("document.activeElement.id==='uid' && !!document.querySelector('#hku-piano-note')")
     # Simulate unavoidable focus drift or a physical key interfering with the field.
     await page.evaluate("document.querySelector('#phone').focus()")
    return r
   if op=='debugger.detach':
    id=args[0]['tabId'];await cdps.pop(id).detach();return None
   if op=='runtime.sendMessage':
    m=args[0]
    if m['type']=='HKU_CLAIM_RUN':
     if hist['session']['activeRun']['status']!='reserved':return {'ok':True,'alreadyClaimed':True}
     hist['session']['activeRun']['status']='running';return {'ok':True,'alreadyClaimed':False}
    if m['type']=='HKU_RUN_ARM':hist['session']['activeRun']['status']='armed';return {'ok':True}
    if m['type']=='HKU_RUN_ATTEMPT':hist['session']['activeRun']['status']='attempted';sent['attempts']+=1;return {'ok':True}
    if m['type']=='HKU_RUN_RETRY':
     assert hist['session']['activeRun']['status']=='attempted' and sent['retry']==0
     assert any('Invalid contact number' in r['text'] for r in m['records'])
     sent['retry']+=1;hist['session']['activeRun']['status']='running';return {'ok':True}
    if m['type']=='HKU_RUN_FINISHED':sent['outcome']=m['outcome'];hist['session'].pop('activeRun',None);return {'ok':True}
    raise RuntimeError('unexpected runtime '+m['type'])
   if op=='notifications.create':return args[0]
   if op=='windows.get':return {'id':5,'state':'normal'}
   if op=='windows.update':return {'id':5,'state':'normal'}
   raise RuntimeError('unhandled '+op)
  await ctx.expose_binding('__testChrome',bridge)
  runner=await ctx.new_page();runner.on('pageerror',lambda e:errors.append(str(e)))
  html=(P/'runner.html').read_text();import re
  html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+(P/m.group(1)).read_text()+'</style>',html)
  html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+(P/m.group(1)).read_text()+'</script>',html)
  stub='''window.chrome={
   runtime:{sendMessage:(...a)=>__testChrome('runtime.sendMessage',a)},
   storage:{local:{get:(...a)=>__testChrome('storage.local.get',a),set:(...a)=>__testChrome('storage.local.set',a)},session:{get:(...a)=>__testChrome('storage.session.get',a),set:(...a)=>__testChrome('storage.session.set',a),remove:(...a)=>__testChrome('storage.session.remove',a)}},
   tabs:{getCurrent:(...a)=>__testChrome('tabs.getCurrent',a),create:(...a)=>__testChrome('tabs.create',a),get:(...a)=>__testChrome('tabs.get',a),update:(...a)=>__testChrome('tabs.update',a),sendMessage:(...a)=>__testChrome('tabs.sendMessage',a)},
   debugger:{attach:(...a)=>__testChrome('debugger.attach',a),sendCommand:(...a)=>__testChrome('debugger.sendCommand',a),detach:(...a)=>__testChrome('debugger.detach',a)},
   scripting:{executeScript:(...a)=>__testChrome('scripting.executeScript',a)},
   notifications:{create:(...a)=>__testChrome('notifications.create',a)},
   windows:{get:(...a)=>__testChrome('windows.get',a),update:(...a)=>__testChrome('windows.update',a)}
   };
   if(!crypto.randomUUID)crypto.randomUUID=()=>"11111111-1111-4111-a111-111111111111";'''
  worker_source=json.dumps((P/'typing-clock.js').read_text())
  stub+='\nconst NativeWorker=window.Worker;window.Worker=function(){return new NativeWorker(URL.createObjectURL(new Blob(['+worker_source+'],{type:"text/javascript"})));};'
  html=html.replace('<script>', '<script>'+stub,1)
  # Chromium about:blank URL cannot have query; simulate through a wrapper URL API.
  html=html.replace("const getParam=new URL(location.href).searchParams;",f"const getParam=new URL('https://example.invalid/runner.html?run={ID}').searchParams;")
  await runner.set_content(html)
  if cancelling:
   await runner.wait_for_function("document.getElementById('stage').textContent.includes('Precision Create armed')",timeout=40000)
   await runner.locator('#cancelRun').click()
   await runner.wait_for_function("document.getElementById('stage').textContent.includes('cancelled')",timeout=10000)
   await asyncio.sleep(1)
   assert sent['outcome']=='cancelled', (sent['outcome'],await runner.locator('#log').inner_text())
   assert sent['attempts']==0 and sum([await b.evaluate('window.__mockPosts') for i,b in pages.items() if '/reservation/?' in urls[i]])==0
   print('PASS: pre-armed in-page timer disarmed on cancellation; no Create or duplicate submission')
   await browser.close();return
  deadline=time.monotonic()+65
  while sent['outcome'] is None and time.monotonic()<deadline:await asyncio.sleep(.1)
  expected='unknown' if scenario=='unknown' else 'rejected' if scenario=='retry-fail' else 'success'
  assert sent['outcome']==expected,(sent,await runner.locator('#log').inner_text(),await runner.locator('#resultText').inner_text())
  assert await runner.locator('#precisionSection').is_visible(), 'Missing local click timing report'
  assert 'Local click' in await runner.locator('#precisionSummary').inner_text()
  expected_attempts=2 if scenario in ('retry','retry-fail') else 1
  assert sent['attempts']==expected_attempts,sent
  posts=sum([await b.evaluate('window.__mockPosts') for i,b in pages.items() if '/reservation/?' in urls[i]])
  assert posts==expected_attempts,(posts,sent)
  assert not errors,errors
  text=await runner.locator('#resultText').inner_text();log=await runner.locator('#log').inner_text()
  assert 'Local timer worker is unavailable' not in log,log
  assert 'Typing waits: planned' in log,log
  if scenario in ('retry','retry-fail'):
   assert 'ATTEMPT 1' in text and 'ATTEMPT 2' in text and 'TEST-FAIL' in text,text
   assert sent['forms']==2 and sent['retry']==1,sent
   assert 'Reattempt finished' in log
  if scenario=='interference':
   assert sent['shield'] and sent['interrupted'] and 'Input interruption detected' in log,(sent,log)
   assert sent['forms']==1 and sent['attempts']==1,sent
  if scenario=='unknown':assert 'TEST-UNKNOWN' in text and sent['retry']==0,text
  if expected=='success':assert 'TEST-0001' in text,text
  if scenario=='network':
   assert 'Network reference TEST-0001' in text and 'fetch POST' in await runner.locator('#resultMeta').inner_text()
   assert await runner.locator('#rawDetails').is_visible()
   await runner.locator('#rawDetails summary').click()
   assert 'Network reference TEST-0001' in await runner.locator('#rawResponse').inner_text(), await runner.locator('#rawResponse').text_content()
  print('PASS',scenario, 'Create attempts:',sent['attempts'],'forms:',sent['forms'])
  for line in log.splitlines():
   if 'fresh typing completed' in line or 'Typing waits:' in line or 'Local firing error' in line:print(line)
  if timed:
   precision_log=await runner.locator('#precisionDetails').inner_text()
   telemetry=json.loads(precision_log)
   print('Precision telemetry', telemetry)
   assert abs(telemetry['observedClickErrorMs'])<300, telemetry
   seq={name:at for name,at in sent['events']}
   target=release.replace(microsecond=0).timestamp()*1000+200
   assert seq['HKU_TYPE_FINISH']<seq['HKU_CAPTCHA_CLICK']<seq['HKU_PRECISION_ARM'],seq
   assert telemetry['observedClickErrorMs']>=-2,(telemetry,target)
   assert abs(telemetry['observedClickErrorMs'])<100,(telemetry,target)
   print('PASS: scheduled runner: typing before CAPTCHA; pre-armed Create fired once close to target.')
  print('PASS: fixture only; no live HKU network.')
  await browser.close()
if __name__=='__main__':asyncio.run(main())
