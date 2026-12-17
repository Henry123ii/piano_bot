/* Dedicated booking-window controller. Runs independently of the companion UI.
 * All UI and session state are extension-local; HKU receives only the normal form.
 * Each run is claimed once in the background worker, never restarted after a crash.
 */
'use strict';
const $=id=>document.getElementById(id);
// A dedicated worker schedules ordinary waits without relying on the hidden
// extension document's timer queue. No busy-spin, extra server request, or
// promise that a browser cannot throttle the worker too.
let timerWorker=null,timerId=0,timerFallback=false;
const timerPending=new Map();
function fallBackTimer(){
  timerFallback=true;try{timerWorker?.terminate();}catch{}timerWorker=null;
  for(const [id,p] of timerPending){timerPending.delete(id);setTimeout(p.resolve,Math.max(0,p.due-performance.now()));}
}
try{
  timerWorker=new Worker('typing-clock.js');
  timerWorker.onmessage=({data})=>{const p=timerPending.get(data?.id);if(p){timerPending.delete(data.id);p.resolve();}};
  timerWorker.onerror=()=>fallBackTimer();
}catch{timerFallback=true;}
function delay(ms){
  ms=Math.max(0,Math.min(10000,Number(ms)||0));
  if(!timerWorker)return new Promise(resolve=>setTimeout(resolve,ms));
  return new Promise(resolve=>{
    const id=++timerId;timerPending.set(id,{resolve,due:performance.now()+ms});
    try{timerWorker.postMessage({id,ms});}catch{fallBackTimer();}
  });
}
const getParam=new URL(location.href).searchParams;
const runId=getParam.get('run');
let config=null,auto=false,run=null,windowId=null,portalTabId=null,bookingTabId=null,logs=[],lastResult=null,lastPrecision=null,logWrite=Promise.resolve(),resultHistory=[],precisionHistory=[];
const visible=(id,yes=true)=>{$(id).hidden=!yes;};
function log(message){
  const line=`[${HKU.hkStamp()}] ${message}`;
  logs.push(line);logs=logs.slice(-350);$('log').textContent=logs.join('\n');$('log').scrollTop=$('log').scrollHeight;
  const snapshot=[...logs];logWrite=logWrite.catch(()=>{}).then(()=>chrome.storage.local.set({progressLog:snapshot}));
}
function stage(title,description,percent){$('stage').textContent=title;$('stageDetail').textContent=description;$('progressBar').style.width=`${percent}%`;}
function warning(message){$('runnerFlash').textContent=message;visible('runnerFlash',true);}
function checkAbort(){if(run?.cancelled)throw Error('Pending booking preparation cancelled. No further Create click will be sent.');}
async function worker(type,data={}){
  const response=await chrome.runtime.sendMessage({type,runId,...data});
  if(!response?.ok)throw Error(response?.error||`Background service did not complete ${type}.`);
  return response;
}
async function openInBookingWindow(url){
  if(!Number.isInteger(windowId))throw Error('Booking window is missing.');
  // Keep HKU active *within its own* booking window. Hidden tabs have heavily
  // throttled timers, making subsecond submission targets unreliable.
  const tab=await chrome.tabs.create({windowId,url,active:true});
  return tab.id;
}
async function focusTab(id=bookingTabId||portalTabId){
  if(!id)throw Error('The HKU booking page is not open yet.');
  const tab=await chrome.tabs.update(id,{active:true});
  const w=await chrome.windows.get(tab.windowId);
  await chrome.windows.update(tab.windowId,{focused:true,drawAttention:true,...(w.state==='minimized'?{state:'normal'}:{})});
}
async function message(tabId,type,data={}){
  const result=await chrome.tabs.sendMessage(tabId,{type,...data},{frameId:0});
  if(!result)throw Error('The HKU page helper is not available yet.');
  if(!result.ok)throw Error(result.error||'The HKU page rejected the operation.');
  return result;
}
async function boundedMessage(tabId,type,data={},ms=1800){
  return await Promise.race([message(tabId,type,data),delay(ms).then(()=>{throw Error('HKU page helper did not respond yet.');})]);
}
async function probe(tabId){
  const tab=await chrome.tabs.get(tabId);
  if(tab.status!=='complete')return null;
  if(!tab.url?.startsWith(HKU.BASE))return {login:true,authenticated:false,external:true};
  try{return await message(tabId,'HKU_PROBE');}catch{return null;}
}
async function notifyUser(kind,title,text,focus=false){
  const id='hku-run-'+kind+':'+runId;
  try{await chrome.notifications.create(id,{type:'basic',iconUrl:'icons/icon128.png',title,message:text,priority:2,requireInteraction:true});}
  catch{log('System notification could not be displayed. Please check the booking window.');}
  if(focus){try{await focusTab();}catch{}}
}
async function waitUntil(at){
  while(Date.now()<at){checkAbort();const sec=Math.max(0,Math.ceil((at-Date.now())/1000));$('countdown').textContent=sec>=3600?`${Math.floor(sec/3600)}h ${Math.floor(sec%3600/60)}m`:`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;await delay(Math.min(220,Math.max(1,at-Date.now())));}
  checkAbort();
}
async function ensureLogin(){
  stage('Checking the HKU session','Validating the authenticated HKUFBS dashboard.',8);
  log('Checking HKUFBS login again before this booking.');
  portalTabId=await openInBookingWindow(HKU.BASE+'dashboard.php');
  const deadline=Date.now()+180000;let prompted=false;
  while(Date.now()<deadline){
    checkAbort();const p=await probe(portalTabId);
    if(p?.authenticated){log('HKUFBS session is authenticated.');return;}
    if((p?.login||p?.external)&&!prompted){
      prompted=true;stage('HKU login required','Finish HKU SSO and 2FA in the dedicated booking window.',12);
      log('Session expired or HKU SSO is required. User must log in.');
      await notifyUser('login','HKU login needed','Complete HKU SSO and 2FA in the booking window. The attempt will continue once authenticated.',true);
      await focusTab(portalTabId);
    }
    await delay(550);
  }
  throw Error('HKU login could not be verified within three minutes. No Create click was sent.');
}
async function waitForForm(){
  let prompted=false,returned=false;const deadline=Date.now()+180000;
  while(Date.now()<deadline){
    checkAbort();const p=await probe(bookingTabId);
    if(p?.form)return;
    if((p?.login||p?.external)&&!prompted){
      prompted=true;stage('Login required on reservation page','Sign in on the dedicated booking tab.',35);
      await notifyUser('login','HKU login needs renewal','Please complete HKU login on the reservation tab.',true);
    }
    if(prompted&&p?.authenticated&&!p.form&&!returned){returned=true;await chrome.tabs.update(bookingTabId,{url:HKU.reservationURL(config)});}
    await delay(280);
  }
  throw Error('The reservation form was not available within three minutes. Check the open HKU tab; no Create click was sent.');
}
async function requestCaptcha(){
  try{
    const reply=await chrome.tabs.sendMessage(bookingTabId,{type:'HKU_CAPTCHA_CLICK'});
    log(reply?.clicked?'Requested the reCAPTCHA checkbox click.':reply?.alreadyChecked?'CAPTCHA checkbox already checked.':'Checkbox could not be clicked automatically; manual action may be needed.');
  }catch{log('Checkbox helper did not respond. Manual CAPTCHA may be needed.');}
}
async function alertCaptcha(){
  const text='Google requires a manual CAPTCHA check. Open the booking tab and solve the challenge; no submission occurs without verification.';
  visible('captchaBanner');$('captchaText').textContent=text;
  log(text);stage('Your CAPTCHA action is needed',text,60);
  await notifyUser('captcha','HKU booking: solve CAPTCHA',text,true);
}
async function awaitReady(plan,immediate=false){
  let requested=false,requestAt=0,prompted=false,previousVerified=false;
  if(config.mode==='now'||immediate){
    plan.release=Date.now();plan.captchaAt=plan.release;plan.clickAt=plan.release+Math.round((immediate?0:config.offset)*1000);
  }
  const expiresAt=Math.max(plan.clickAt,Date.now())+Math.max(5,config.late)*1000;
  if(Date.now()>plan.captchaAt && config.mode==='scheduled')log('CAPTCHA target passed while preparing. Completing typing first; requesting CAPTCHA now.');
  if(Date.now()<plan.captchaAt){
    stage('Waiting for CAPTCHA time',`Typing completed. Scheduled checkbox request: ${HKU.hkStamp(plan.captchaAt)}.`,53);
    await waitUntil(plan.captchaAt);
  }
  checkAbort();if(!run.typingFinishedAt)throw Error('Typing has not completed. CAPTCHA cannot be requested.');
  requested=true;requestAt=Date.now();
  log(`CAPTCHA request at ${HKU.hkStamp(requestAt)}; all typing completed at ${HKU.hkStamp(run.typingFinishedAt)}.`);
  await requestCaptcha();
  while(true){
    checkAbort();const s=await message(bookingTabId,'HKU_STATUS');
    if(s.login)throw Error('The HKU session expired while preparing. No Create click was sent.');
    if(!s.form)throw Error('The reservation form disappeared. No Create click was sent.');
    if(!s.typing?.complete||s.typing.runId!==config.runId)throw Error('Fresh typing receipt was lost or the page reloaded. No Create click was sent.');
    const cap=s.captcha,verified=!cap.present||(cap.verified&&!cap.challenge);
    if(verified){
      visible('captchaBanner',false);previousVerified=cap.verified;
      if(!run.readyLogged){log(cap.present?'A nonempty CAPTCHA response is present; HKU will verify it on submission.':'No CAPTCHA widget was detected.');run.readyLogged=true;}
      if(config.dryRun)return {rehearsal:true};
      if(s.createEnabled){if(immediate)plan.clickAt=Date.now();stage('Ready for Create',`Target: ${HKU.hkStamp(plan.clickAt)}.`,74);return {rehearsal:false};}
      stage('Waiting for HKU Create button','Form is prepared, but Create is still disabled.',72);
    }else{
      if(previousVerified){previousVerified=false;prompted=false;run.readyLogged=false;log('CAPTCHA verification expired or disappeared.');}
      if((cap.challenge||cap.expired||(requested&&Date.now()-requestAt>2500))&&!prompted){prompted=true;await alertCaptcha();}
    }
    if(Date.now()>expiresAt)throw Error('CAPTCHA or Create was not ready within the allowed window. No Create click was sent.');
    await delay(140);
  }
}
function displayPrecision(info){
  if(!info)return;
  lastPrecision=info;precisionHistory.push({...info,attempt:run?.number||1});
  chrome.storage.local.set({lastPrecisionReport:{runId,at:Date.now(),status:info.status,clickAt:info.clickAt,clickEpoch:info.clickEpoch,clickErrorMs:info.clickErrorMs,wasHidden:info.wasHidden,wakeSummary:info.wakeSummary}}).catch(()=>{});
  visible('precisionSection',true);
  const target=Number(info.clickAt),actual=Number(info.clickEpoch),error=Number(info.clickErrorMs);
  const didClick=info.status==='clicked'&&Number.isFinite(actual)&&actual>0;
  $('precisionSummary').textContent=didClick
    ?`Local click ${HKU.hkStamp(actual)} · target ${HKU.hkStamp(target)} · error ${error>=0?'+':''}${error.toFixed(1)} ms.`
    :`Status: ${info.status||'unknown'}. ${info.error||'A local click was not confirmed.'}`;
  $('precisionDetails').textContent=JSON.stringify({
    attempt:run?.number||1,
    targetHKT:Number.isFinite(target)?HKU.hkStamp(target):'unknown',
    observedClickHKT:didClick?HKU.hkStamp(actual):null,
    observedClickErrorMs:didClick?+error.toFixed(2):null,
    callbackWakeupJitterMs:info.wakeSummary||null,
    clockFitSpreadMs:info.calibration?.spreadMs,
    bookingTabWasBackground:info.wasHidden,
    note:'Local click event only, not the time HKU received the request.'
  },null,2);
}
async function showResult(result,heading,number){
  const item={...result,attempt:number,at:Date.now(),heading};
  resultHistory=resultHistory.filter(x=>x.attempt!==number);resultHistory.push(item);
  const text=resultHistory.map(r=>`ATTEMPT ${r.attempt} — ${r.heading}\n${r.text||'No definitive site response was captured.'}`).join('\n\n');
  lastResult={text,source:resultHistory.map(r=>r.source).filter(Boolean).join(' | '),at:Date.now(),attempts:resultHistory.map(r=>({attempt:r.attempt,heading:r.heading,text:r.text,source:r.source}))};
  $('resultText').textContent=text;
  $('resultMeta').textContent=[heading,`Attempt ${number} of at most 2`,result.source,result.status!=null?`HTTP ${result.status} (not booking proof)`:null].filter(Boolean).join(' | ');
  const raw=resultHistory.filter(r=>r.raw).map(r=>`ATTEMPT ${r.attempt}\n${r.raw}`).join('\n\n');
  $('rawResponse').textContent=raw;visible('rawDetails',!!raw);visible('resultSection');
  await chrome.storage.local.set({lastResult:{...lastResult,raw:''}});
}
function addRecords(records,items){
  for(const item of items||[]){if(item?.text?.trim()&&!records.some(r=>r.text===item.text&&r.source===item.source))records.push(item);}
}
async function collectResult(number,confirmedClick){
  stage('Create dispatched — awaiting HKU','Reading the actual portal messages, including dialogs and observed responses.',88);
  const deadline=Date.now()+25000,records=[];let latest=null,settledAt=0,lastLength=0,responsive=false;
  while(Date.now()<deadline){
    try{
      const s=await boundedMessage(bookingTabId,'HKU_STATUS');responsive=true;
      if(s.result?.submitted){latest=s.result;addRecords(records,latest.records||[]);}
    }catch{responsive=false;}
    try{const d=await chrome.storage.session.get('responseEvidence');if(d.responseEvidence?.runId===runId&&d.responseEvidence?.tabId===bookingTabId)addRecords(records,d.responseEvidence.records);}catch{}
    const assessment=HKU.assessBookingEvidence(records);
    if(records.length!==lastLength){
      lastLength=records.length;settledAt=Date.now();
      $('resultMeta').textContent=`Attempt ${number} — HKU message observed; checking final status`;
      $('resultText').textContent=[...resultHistory.map(r=>`ATTEMPT ${r.attempt} — ${r.heading}\n${r.text}`),`ATTEMPT ${number} — observed messages\n${[...new Set(records.map(r=>r.text))].join('\n\n')}`].join('\n\n');visible('resultSection');
    }
    // A confirmation-only popup is not a success or a rejection. Continue
    // collecting until the response settles or the bounded observation ends.
    if(assessment.outcome!=='unknown'&&settledAt&&Date.now()-settledAt>=1000)break;
    await delay(200);
  }
  const assessment=HKU.assessBookingEvidence(records);
  const resultText=[...new Set(records.map(r=>r.text))].join('\n\n')||latest?.text||'No recognizable HKU response was captured within 25 seconds. The request may have succeeded. Inspect the booking tab and My Reservations.';
  const outcome=assessment.outcome;
  const titles={success:'HKU reports success',rejected:'HKU reports rejection',pending:'Awaiting approval / confirmation',unknown:'Outcome unconfirmed — inspect HKU'};
  const title=titles[outcome];
  const raw=records.filter(r=>r.raw).map(r=>`${r.source}${r.status!=null?' · HTTP '+r.status:''}\n${r.raw}`).join('\n\n')||latest?.network?.body||'';
  const source=[...new Set(records.map(r=>r.source))].join(' + ')||latest?.source||'Companion diagnostic';
  stage(title,number===2?'Reattempt finished. Read both HKU responses below.':'Read the actual HKU messages below.',100);
  await showResult({text:resultText,source,status:latest?.network?.status,raw},title,number);
  log(`Attempt ${number}: ${title}.`);
  // Do not retry a blocked native dialog, missing click acknowledgement,
  // contradictory response, or rejection caused by a terminal restriction.
  return {outcome,records,retry:number===1&&confirmedClick&&responsive&&assessment.retry};
}
async function finish(outcome,reason=''){
  const final=outcome||'needsAttention';
  try{await worker('HKU_RUN_FINISHED',{outcome:final,reason,attempted:!!run?.attempted,attempts:run?.attempts||0});}
  catch(e){log(`Could not finalize background status: ${e.message}. Check the booking history before retrying.`);}
  $('cancelRun').disabled=true;
  if(auto)log('Automatic attempt complete. A result notification was requested.');
  try{if(bookingTabId)await chrome.tabs.update(bookingTabId,{autoDiscardable:true});}catch{}
}
async function prepareForm(plan,number){
  stage('Loading reservation form',`Attempt ${number}: opening a fresh HKU tab in the dedicated window.`,35);
  bookingTabId=await openInBookingWindow(HKU.reservationURL(config));
  await chrome.storage.session.set({bookingTabId});
  try{await chrome.tabs.update(bookingTabId,{autoDiscardable:false});}catch{}
  await waitForForm();checkAbort();
  try{await chrome.scripting.executeScript({target:{tabId:bookingTabId},world:'MAIN',files:['response-bridge.js']});}
  catch{log('Network response capture unavailable; visible HKU messages will still be read.');}
  const begin=Date.now();let requestedDelay=0,actualDelay=0,worstDelay=0;
  if(timerFallback)log('Local timer worker is unavailable; browser document timers may be slower.');
  stage('Freshly typing booking details','Work in your other Edge window. Mouse actions in this booking tab are paused during typing.',43);
  const type=fast=>HKUTyping.fill(config,{tabId:bookingTabId,guard:checkAbort,typingTarget:plan.typingTarget,fast,cleanupMessage:message,
    message:async(...args)=>{checkAbort();const res=await message(...args);checkAbort();return res;},
    sleep:async(ms)=>{checkAbort();const started=performance.now();await delay(ms);const elapsed=performance.now()-started;requestedDelay+=ms;actualDelay+=elapsed;worstDelay=Math.max(worstDelay,elapsed-ms);checkAbort();},progress:log});
  try{await type(number===2);}
  catch(e){
    checkAbort();
    // Only known input/focus/commit failures are safe to recover before Create.
    // Navigation, cancellation, missing permission and unexpected forms stop.
    if(!/interrupted|keyboard focus|regain focus|expected typed text|cleared booking field changed|fresh keyboard input|typed field changed|page changed after typing/i.test(e.message))throw e;
    log(`Input interruption detected: ${e.message} Re-entering all fields once; no Create or CAPTCHA has occurred.`);
    await type(true);
  }
  checkAbort();run.typingFinishedAt=Date.now();
  log(`Attempt ${number}: fresh typing completed at ${HKU.hkStamp(run.typingFinishedAt)} (${((run.typingFinishedAt-begin)/1000).toFixed(2)}s after typing started). Fields and agreement verified; keyboard detached.`);
  log(`Typing waits: planned ${Math.round(requestedDelay)}ms; observed ${Math.round(actualDelay)}ms; longest wake-up overshoot ${Math.round(worstDelay)}ms.`);
  if(number===1&&config.mode==='scheduled'&&run.typingFinishedAt>plan.typingTarget)log('Typing missed its preferred pre-CAPTCHA buffer. Continuing without skipping characters.');
  stage('Form prepared','Waiting for CAPTCHA and Create.',53);
  return await awaitReady(plan,number===2);
}
async function armAndSubmit(plan,number){
  checkAbort();if(Date.now()>=HKU.hkEpoch(config.date,config.start))throw Error('Room session already started. No Create click sent.');
  stage('Pre-arming high-precision Create',`Attempt ${number}: authorizing a single click.`,79);
  await worker('HKU_RUN_ARM');run.armed=true;
  checkAbort();
  // For a retry, and for a genuinely late first preparation, choose the next
  // immediate opportunity rather than passing an expired timestamp to the timer.
  // The normal scheduled first attempt retains the exact original target.
  if(number===2||plan.clickAt<Date.now()-1500){log('Preparation completed after the target; dispatching as soon as verified.');plan.clickAt=Date.now()+50;}
  const ack=await message(bookingTabId,'HKU_PRECISION_ARM',{config,clickAt:plan.clickAt});
  if(ack.precision?.status!=='armed'&&ack.precision?.status!=='clicked')throw Error('The HKU tab did not arm its one-shot Create timer.');
  run.tabArmed=true;
  log(`Attempt ${number}: one-shot Create timer armed inside HKU page for ${HKU.hkStamp(plan.clickAt)}.`);
  if(Date.now()<plan.clickAt-5000)await waitUntil(plan.clickAt-5000);
  if(!run.cancelled){try{await focusTab();log('Focused the dedicated booking window near submission.');}catch(e){log(`Unable to focus booking window: ${e.message}`);}}
  stage('Precision Create armed',`Attempt ${number}: waiting for the in-tab timer at ${HKU.hkStamp(plan.clickAt)}.`,85);
  let precision=null;
  const monitorDeadline=Math.max(Date.now()+4500,plan.clickAt+4500);
  while(Date.now()<monitorDeadline){
    checkAbort();
    try{const status=await boundedMessage(bookingTabId,'HKU_PRECISION_STATUS');precision=status.precision;if(['clicked','blocked','manual','disarmed'].includes(precision?.status))break;}
    catch(e){log(`Waiting for precision acknowledgement: ${e.message}`);}
    await delay(70);
  }
  if(precision?.status==='clicked'&&precision.runId===runId){
    run.attempted=true;run.currentAttempted=true;run.attempts++;$('cancelRun').disabled=true;
    displayPrecision(precision);
    log(`Attempt ${number}: Create clicked at ${HKU.hkStamp(precision.clickEpoch)}. Local firing error ${Number(precision.clickErrorMs).toFixed(2)}ms (NOT server receipt).`);
    let acknowledged=true;
    try{await worker('HKU_RUN_ATTEMPT');}catch(e){acknowledged=false;log(`Click occurred but background acknowledgement failed: ${e.message}. Retry blocked.`);}
    $('countdown').textContent='SENT';
    return await collectResult(number,acknowledged);
  }
  if(precision)displayPrecision(precision);
  const why=precision?.error||'No trustworthy click acknowledgement arrived from the HKU tab.';
  log(`Attempt ${number}: ${why} Inspecting response without re-clicking.`);
  // The click may have navigated to another document or opened a blocking
  // portal dialog. Read evidence even if the timer status is unavailable.
  if(['blocked','disarmed'].includes(precision?.status)){
    const text=`Create was not confirmed: ${why}`;
    await showResult({text,source:'Companion diagnostic'},'Submission blocked',number);
    return {outcome:'unknown',records:[],retry:false};
  }
  $('cancelRun').disabled=true;
  const observed=await collectResult(number,false);
  if(observed.outcome!=='unknown')log('An HKU response was observed, but the click acknowledgement is missing. No retry will occur.');
  return {...observed,retry:false};
}
async function execute(){
  if(!config)throw Error('Booking details were not loaded.');
  HKU.validate(config);
  const response=await worker('HKU_CLAIM_RUN');
  if(response.alreadyClaimed)throw Error('This run was already started. No automatic restart after reload.');
  run={id:runId,armed:false,tabArmed:false,attempted:false,currentAttempted:false,attempts:0,cancelled:false,readyLogged:false,number:1};
  const plan=HKUTyping.plan(config);
  log(`${auto?'AUTOMATIC WEEKLY':'CONFIRMED MANUAL'} ${config.dryRun?'TEST':'LIVE'} booking: ${HKU.ROOMS.find(r=>r.id===config.roomId).name}, ${config.date} ${config.start}-${config.end} HKT.`);
  let finalOutcome='needsAttention',reason='';
  try{
    await ensureLogin();checkAbort();
    if(Date.now()>=HKU.hkEpoch(config.date,config.start))throw Error('The room session has already begun; no booking attempted.');
    log(`Form opens ${HKU.hkStamp(plan.openAt)}. CAPTCHA ${HKU.hkStamp(plan.captchaAt)}. Create ${HKU.hkStamp(plan.clickAt)}.`);
    stage('Waiting for form opening',`Form opening: ${HKU.hkStamp(plan.openAt)}.`,27);
    await waitUntil(plan.openAt);
    const ready=await prepareForm(plan,1);
    if(ready.rehearsal){finalOutcome='tested';stage('Test complete','No Create click was sent.',100);log('TEST ONLY: no booking request was made.');return;}
    let result=await armAndSubmit(plan,1);finalOutcome=result.outcome;
    if(result.retry){
      // Background owns the single retry budget; a refreshed/crashed runner
      // cannot obtain another allowance. Reopen the exact same confirmed slot.
      try{await worker('HKU_RUN_RETRY',{records:result.records});}catch(e){log(`Retry was not authorized: ${e.message}`);warning(e.message);return;}
      run.number=2;run.armed=false;run.tabArmed=false;run.currentAttempted=false;run.readyLogged=false;run.typingFinishedAt=0;
      $('cancelRun').disabled=false;visible('captchaBanner',false);
      log('HKU explicitly rejected attempt 1. Preparing one immediate retry on a fresh form, with faster bounded input; previous response remains visible.');
      try{await chrome.tabs.update(bookingTabId,{autoDiscardable:true});}catch{}
      const retryPlan={...plan,typingTarget:null};
      await prepareForm(retryPlan,2);
      result=await armAndSubmit(retryPlan,2);finalOutcome=result.outcome;
      log(`Reattempt finished: ${finalOutcome}. No third attempt is allowed.`);
    }else if(finalOutcome==='unknown')log('Uncertain result: check My Reservations; no retry.');
    else if(finalOutcome==='rejected')log('Rejection was not eligible for a safe retry (terminal restriction or uncertain acknowledgement).');
  }catch(e){
    reason=e.message;
    let confirmedDisarm=false;
    if(run.cancelled&&run.tabArmed&&!run.currentAttempted&&bookingTabId){
      try{const d=await boundedMessage(bookingTabId,'HKU_PRECISION_DISARM',{config});confirmedDisarm=d.disarmed||d.status==='disarmed';}catch{}
    }
    finalOutcome=run.currentAttempted||(run.armed&&!confirmedDisarm)?'unknown':run.number===2?'rejected':run.cancelled?'cancelled':'needsAttention';
    if(run.cancelled&&finalOutcome==='unknown')reason+=' The click could already have fired; inspect HKU.';
    const heading=run.number===2?'Reattempt stopped':run.cancelled?'Attempt cancelled':'Stopped before submission';
    stage(heading,reason,100);warning(reason);log(reason);$('countdown').textContent='STOP';
    if(run.number===2||!resultHistory.length)await showResult({text:reason,source:'Companion diagnostic'},heading,run.number);
  }finally{
    visible('captchaBanner',false);
    if(run.tabArmed&&!run.currentAttempted&&bookingTabId){try{await boundedMessage(bookingTabId,'HKU_PRECISION_DISARM',{config});}catch{}}
    await finish(finalOutcome,reason);
  }
}
$('showBooking').addEventListener('click',()=>focusTab().catch(e=>warning(e.message)));
$('solveCaptcha').addEventListener('click',()=>focusTab().catch(e=>warning(e.message)));
$('cancelRun').addEventListener('click',()=>{
  if(run&&!run.currentAttempted){
    run.cancelled=true;$('cancelRun').disabled=true;
    log('Cancellation requested. Disarming any pending in-page Create timer.');
    if(run.tabArmed&&bookingTabId&&config){
      message(bookingTabId,'HKU_PRECISION_DISARM',{config})
        .then(r=>log(r.disarmed?'In-page Create timer cancelled.':'The timer already fired or could not be cancelled; inspect HKU.'))
        .catch(e=>log(`Could not confirm timer disarm: ${e.message}. Inspect HKU.`));
    }
  }
});
$('exportLog').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([logs.join('\n')+(lastPrecision?'\n\nLOCAL CLICK TIMING (NOT SERVER RECEIPT):\n'+JSON.stringify(precisionHistory,null,2):'')+(lastResult?'\n\nHKU RESPONSE:\n'+lastResult.text:'')],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='HKU-booking-'+(config?.date||'log')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
});
(async()=>{
  try{
    if(!runId||!/^[a-f0-9-]{30,40}$/i.test(runId))throw Error('No valid run ID was provided to the booking window.');
    const state=await chrome.storage.session.get(['runPayload','activeRun']);
    if(state.runPayload?.config?.runId!==runId||state.activeRun?.id!==runId)throw Error('This booking is no longer armed. A stale or reloaded window cannot restart an attempt.');
    config=state.runPayload.config;auto=state.runPayload.auto===true;
    const room=HKU.ROOMS.find(r=>r.id===config.roomId)?.name||'Room';
    $('modeBadge').textContent=auto?'AUTOMATIC WEEKLY':'CONFIRMED MANUAL';
    $('runnerHeading').textContent=config.dryRun?'Test run — no Create click':'Booking in progress';
    $('runnerSummary').textContent=`${room} · ${config.date} · ${config.start}-${config.end} HKT · ${auto?'automatic weekly':'confirmed one-off'}.`;
    const here=await chrome.tabs.getCurrent();windowId=here.windowId;
    await execute();
  }catch(e){
    stage('Booking not started',e.message,100);warning(e.message);$('cancelRun').disabled=true;
    log(e.message);
    // If startup failed before the one-time claim, release the lock.
    // Never clear a running/attempted claim from a reloaded page.
    try{
      const d=await chrome.storage.session.get('activeRun');
      if(d.activeRun?.id===runId&&d.activeRun.status==='reserved')
        await worker('HKU_RUN_FINISHED',{outcome:'needsAttention',reason:e.message,attempted:false});
    }catch{}
  }
})();
