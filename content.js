(() => {
  "use strict";
  if (window.__hkuPianoContentLoaded) return;
  window.__hkuPianoContentLoaded=true;
  const responseSelector="#reservationResponse,#reservationResult,#reservationCreated,#reservationFailed,#reservationErrors,#reservation-errors,#reservation-response,#reservation-response-text,#reservation-result,#reservation-feedback,#reservation-error,#reservationStatus,#result,.alert,[role='alert'],[role='dialog'],.modal,.ui-dialog-content,.toast-message,.swal2-popup,.validation-summary-errors,.field-validation-error";
  let submitted=false, runId=null, responseBaseline=new Map(), network=[];
  let submittedAt=0, preparation=null, lastToken="", tokenSeenAt=0;
  let precisionState=null, responseObserver=null, evidence=[], protectTimer=null, protectionNote=null;
  const evidenceKey="hkuPianoResponseEvidence";
  const directSelector="#reservationResponse,#reservationResult,#reservationCreated,#reservationFailed,#reservationErrors,#reservation-errors,#reservation-response,#reservation-response-text,#reservation-result,#reservation-feedback,#reservation-error,#reservationStatus,.field-validation-error,.validation-summary-errors";
  const responseLifetime=120000;
  const precisionHistoryKey='hkuPianoPrecision';
  let historicalPrecision=null;
  try{historicalPrecision=JSON.parse(sessionStorage.getItem(precisionHistoryKey)||'null');}catch{}
  function rememberPrecision(data){
    try{sessionStorage.setItem(precisionHistoryKey,JSON.stringify(data));}catch{}
  }
  const fieldSpecs=[
    {label:"Student UID No.",key:"uid"},
    {label:"Contact No.",key:"phone"},
    {label:"Total Number of People Using the Room",key:"people"}
  ];
  try {
    const old=JSON.parse(sessionStorage.getItem("hkuPianoPending")||"null");
    if(old && Date.now()-old.at<responseLifetime){submitted=!!old.clicked||!old.armed;runId=old.runId;submittedAt=old.at;
      const saved=JSON.parse(sessionStorage.getItem(evidenceKey)||"null");
      if(saved?.runId===runId&&Array.isArray(saved.records))evidence=saved.records;
    }
  } catch {}
  const visible=el=>!!el && el.getClientRects().length>0 && getComputedStyle(el).visibility!=="hidden" && getComputedStyle(el).display!=="none";
  const norm=t=>String(t||"").toLowerCase().replace(/[^a-z0-9]/g,"");
  function field(labelText) {
    const matches=[];
    for (const label of document.querySelectorAll("label")) {
      if(norm(label.textContent)!==norm(labelText))continue;
      const el=label.control || (label.htmlFor?document.getElementById(label.htmlFor):label.querySelector("input,select,textarea"));
      if(el && visible(el)) matches.push(el);
    }
    if(matches.length===0) for(const el of document.querySelectorAll("input,textarea,select")) {
      if(visible(el) && norm(el.getAttribute("aria-label"))===norm(labelText))matches.push(el);
    }
    const unique=[...new Set(matches)];
    if(unique.length!==1)throw Error(`Expected one visible field labelled '${labelText}', found ${unique.length}. No submission was made.`);
    return unique[0];
  }
  function hasFields(){try{field("Student UID No.");field("Contact No.");field("Total Number of People Using the Room");return true;}catch{return false;}}
  function createButton() {
    const candidates=[...document.querySelectorAll("button,input[type=submit],input[type=button],[role=button]")]
      .filter(el=>visible(el) && /^create$/i.test((el.getAttribute("aria-label")||el.value||el.innerText||el.textContent||"").trim()));
    if(candidates.length!==1)throw Error(`Expected one visible Create button, found ${candidates.length}. Check the booking tab.`);
    return candidates[0];
  }
  function probe(){
    const login=!!document.querySelector("input[type=password]") || /(?:\bLog In\b|\bSign In\b)/i.test(document.title) || [...document.querySelectorAll("a,button")].some(el=>visible(el)&&/log in with hku sso/i.test(el.textContent));
    const logout=!!document.querySelector("a[href*='logout'],a[href*='signout'],form[action*='logout']");
    const form=hasFields();
    const schedule=!!document.querySelector("a[href*='schedule.php']") && /dashboard\.php|schedule\.php/.test(location.pathname);
    return {url:location.href,title:document.title,login,authenticated:!login&&(logout||form||schedule),form,
      labels:[...document.querySelectorAll("label")].slice(0,25).map(x=>x.textContent.trim())};
  }
  function assertTarget(c){
    const actual=HKU.parseReservationURL(location.href);
    if(!actual || actual.roomId!==c.roomId || actual.date!==c.date || actual.start!==HKU.timeValue(c.start) || actual.end!==HKU.timeValue(c.end) || HKU.endDate(actual)!==HKU.endDate(c))throw Error("The open reservation URL no longer matches the confirmed room/date/time. Stopped.");
  }
  // A per-run typing receipt is required. Matching prefilled values are NOT enough.
  // Only browser-generated keyboard/input events count, not dispatchEvent().
  // Ignore accidental pointer actions only in the dedicated HKU tab while
  // native keyboard entry is in progress. Never block the OS or other tabs.
  // CDP and physical key events cannot reliably be distinguished; exact value
  // and focus verification plus one bounded recovery handle keyboard drift.
  const blockPointer=e=>{if(preparation&&!preparation.complete){e.preventDefault();e.stopImmediatePropagation();}};
  const blockSubmit=e=>{if(preparation&&!preparation.complete){e.preventDefault();e.stopImmediatePropagation();}};
  const pointerEvents=['pointerdown','pointerup','mousedown','mouseup','click','dblclick','touchstart','touchend','contextmenu'];
  function releaseProtection(){
    for(const type of pointerEvents)document.removeEventListener(type,blockPointer,true);
    document.removeEventListener('submit',blockSubmit,true);
    clearTimeout(protectTimer);protectTimer=null;protectionNote?.remove();protectionNote=null;
  }
  function protectTyping(){
    releaseProtection();
    for(const type of pointerEvents)document.addEventListener(type,blockPointer,{capture:true,passive:false});
    document.addEventListener('submit',blockSubmit,true);
    protectionNote=document.createElement('div');protectionNote.id='hku-piano-note';
    protectionNote.setAttribute('role','status');protectionNote.textContent='Piano Companion is entering booking details. Use your other Edge window; mouse actions in this tab are temporarily paused.';
    Object.assign(protectionNote.style,{position:'fixed',top:'8px',left:'50%',transform:'translateX(-50%)',padding:'10px 16px',background:'#17365d',color:'#fff',zIndex:'2147483647',borderRadius:'6px',pointerEvents:'none',maxWidth:'90vw',font:'14px sans-serif'});
    document.body.append(protectionNote);
    // Fail open for interaction if the runner crashes, but never grant a typing receipt.
    protectTimer=setTimeout(()=>{if(preparation&&!preparation.complete){for(const t of preparation.targets)for(const [name,fn]of t.listeners)t.el.removeEventListener(name,fn,true);preparation=null;}releaseProtection();},55000);
  }
  function abortTyping(c){
    if(preparation?.id===c.runId&&!preparation.complete){for(const t of preparation.targets)for(const [name,fn]of t.listeners)t.el.removeEventListener(name,fn,true);preparation=null;releaseProtection();}
    return {aborted:true};
  }
  function beginTyping(c){
    assertTarget(c);
    if(submitted||precisionState?.status==='armed')throw Error("This form already armed or attempted a booking. Check My Reservations; no second click is allowed.");
    if(!c.runId)throw Error("Missing booking attempt identifier. No Create click was sent.");
    const targets=fieldSpecs.map(spec=>{
      const el=field(spec.label), value=String(c[spec.key]);
      if(el.disabled||el.readOnly)throw Error(`${spec.label} is disabled or read-only. No Create click was sent.`);
      if(!["INPUT","TEXTAREA"].includes(el.tagName) ||
         (el.tagName==="INPUT" && !["text","tel","number","search","email","url"].includes(el.type))) {
        throw Error(`${spec.label} is not a supported text field. Inspect the HKU form; no Create click was sent.`);
      }
      if(!value || /[\r\n\t]/.test(value))throw Error("Booking fields must contain a single line of text.");
      return {el,label:spec.label,value,sawEmpty:el.value==="",keys:0,inputs:0,changes:0,blurred:false,committed:false,listeners:[]};
    });
    const rules=document.querySelector("#attribute-65");
    if(!rules || rules.type!=="checkbox")throw Error("Agreement checkbox #attribute-65 was not found. No Create click was sent.");
    createButton();
    if(preparation)for(const t of preparation.targets)for(const [name,fn]of t.listeners)t.el.removeEventListener(name,fn,true);
    preparation={id:c.runId,targets,complete:false,completedAt:0,index:-1};
    for(const t of targets){
      const handlers={
        keydown:e=>{if(e.isTrusted && e.key.length===1 && !e.ctrlKey && !e.metaKey)t.keys++;},
        input:e=>{if(e.isTrusted){t.inputs++;if(t.el.value==="")t.sawEmpty=true;}},
        change:e=>{if(e.isTrusted)t.changes++;},
        blur:()=>{t.blurred=true;}
      };
      for(const [name,fn]of Object.entries(handlers)){t.el.addEventListener(name,fn,true);t.listeners.push([name,fn]);}
    }
    runId=c.runId;submittedAt=0;network=[];evidence=[];responseBaseline=new Map();
    sessionStorage.removeItem(evidenceKey);protectTyping();
    sessionStorage.removeItem("hkuPianoPending");
    return {started:true,fieldCount:targets.length};
  }
  function typingTarget(c,index){
    assertTarget(c);
    if(!preparation || preparation.id!==c.runId || submitted)throw Error("Fresh typing for this booking attempt is missing. No Create click was sent.");
    const t=preparation.targets[index];
    if(!t || !t.el.isConnected || field(t.label)!==t.el || t.el.disabled || t.el.readOnly)throw Error("A booking field changed or became unavailable during typing. No Create click was sent.");
    if(t.value!==String(c[fieldSpecs[index].key]))throw Error("Booking details changed during preparation. No Create click was sent.");
    return t;
  }
  function focusTyping(c,index){
    const t=typingTarget(c,index);
    if(preparation.complete)throw Error("Typing for this run has already finished. No automatic retyping loop is allowed.");
    if(preparation.index!==index-1)throw Error("Booking fields must be freshly typed once in order.");
    preparation.index=index;
    t.el.scrollIntoView({block:"center"});t.el.focus();
    if(document.activeElement!==t.el)throw Error("The booking field could not receive keyboard focus. No Create click was sent.");
    return {focused:true};
  }
  function refocusTyping(c,index){
    const t=typingTarget(c,index);
    if(preparation.complete || preparation.index!==index || t.committed || t.el.value!=="")throw Error("The cleared booking field changed before typing. No Create click was sent.");
    t.blurred=false;t.el.focus();
    if(document.activeElement!==t.el)throw Error("The cleared booking field could not regain focus. No Create click was sent.");
    return {focused:true};
  }
  function checkTyping(c,index,expected){
    const t=typingTarget(c,index);
    if(document.activeElement!==t.el)throw Error("Typing was interrupted: focus left the booking field. Leave the booking tab untouched while typing. No Create click was sent.");
    if(t.el.value!==String(expected))throw Error(`The ${t.label} field did not retain the expected typed text. No Create click was sent.`);
    return {matches:true};
  }
  function commitTyping(c,index){
    const t=typingTarget(c,index);
    const length=Array.from(t.value).length;
    if(t.el.value!==t.value || !t.sawEmpty || t.keys<length || t.inputs<length || !t.blurred || t.changes<1){
      throw Error(`Fresh keyboard input for ${t.label} was not confirmed. No Create click was sent.`);
    }
    t.committed=true;
    return {committed:true};
  }
  function prepared(c){
    if(!preparation || !preparation.complete || preparation.id!==c.runId)return false;
    try{return preparation.targets.every((t,index)=>typingTarget(c,index).committed && t.el.value===t.value);}
    catch{return false;}
  }
  function finishTyping(c){
    assertTarget(c);
    if(c.agreementAccepted!==true)throw Error("Booking agreement has not been authorized. No Create click was sent.");
    if(!preparation || preparation.id!==c.runId || !preparation.targets.every(t=>t.committed))throw Error("Typing has not completed for every booking field. No Create click was sent.");
    for(let i=0;i<fieldSpecs.length;i++){const t=typingTarget(c,i);if(t.el.value!==t.value)throw Error("A typed field changed before preparation finished. No Create click was sent.");}
    const bad=preparation.targets.filter(t=>t.el.willValidate&&!t.el.validity.valid);
    if(bad.length)throw Error('Fresh keyboard input failed field validation: '+bad.map(t=>`${t.label}: ${t.el.validationMessage}`).join('; '));
    const rules=document.querySelector("#attribute-65");
    if(!rules || rules.disabled)throw Error("The agreement checkbox is missing or disabled. No Create click was sent.");
    releaseProtection();rules.scrollIntoView({block:"center"});if(!rules.checked)rules.click();
    if(!rules.checked)throw Error("The agreement checkbox could not be checked. No Create click was sent.");
    const button=createButton();button.scrollIntoView({block:"center"});
    // Do not leave a form control focused when the separate booking window is
    // later brought forward. Ordinary typing in another window stays there.
    if(document.activeElement?.matches("input,textarea,select,button,[contenteditable=true]"))document.activeElement.blur();
    preparation.complete=true;preparation.completedAt=Date.now();
    if(!prepared(c))throw Error("The page changed after typing. No Create click was sent.");
    return {filled:true,freshlyTyped:true,completedAt:preparation.completedAt,createEnabled:!button.disabled};
  }
  function captcha(){
    const responses=[...document.querySelectorAll("textarea[name='g-recaptcha-response'],input[name='g-recaptcha-response'],textarea[id^='g-recaptcha-response']")];
    const frame=document.querySelector("iframe[src*='/recaptcha/'][src*='/anchor'],iframe[title='reCAPTCHA']");
    const challenge=[...document.querySelectorAll("iframe[src*='/recaptcha/'][src*='/bframe'],iframe[title*='recaptcha challenge']")].some(visible);
    const present=!!frame || !!document.querySelector(".g-recaptcha,[data-sitekey]") || responses.length>0;
    const token=responses.map(x=>String(x.value||"").trim()).find(Boolean)||"";
    if(token!==lastToken){lastToken=token;tokenSeenAt=token?Date.now():0;}
    // Conservative local freshness guard; only the server can validate a token.
    const expired=!!token && Date.now()-tokenSeenAt>=110000;
    return {present,verified:!!token&&!expired,challenge,expired};
  }
  function rawToText(raw){
    if(!raw)return "";
    try {
      const data=JSON.parse(raw);
      if(typeof data==="string")return data;
      const messages=[];
      for(const k of ["message","Message","error","errors","Errors","statusMessage","confirmation"]) {
        const v=data[k];if(v)messages.push(typeof v==="string"?v:JSON.stringify(v,null,2));
      }
      if(messages.length)return messages.join("\n");
      return JSON.stringify(data,null,2);
    } catch {}
    if(/<[a-z][\s\S]*>/i.test(raw)){
      const d=new DOMParser().parseFromString(raw,"text/html");
      for(const el of d.querySelectorAll("script,style,noscript"))el.remove();
      return d.body.textContent.trim();
    }
    return raw;
  }
  function keepEvidence(record){
    if(!record?.text?.trim())return;
    const item={...record,text:String(record.text).slice(0,24000),at:record.at||Date.now()};
    if(evidence.some(e=>e.text===item.text&&e.source===item.source))return;
    evidence.push(item);evidence=evidence.slice(-16);
    try{sessionStorage.setItem(evidenceKey,JSON.stringify({runId,records:evidence}));}catch{}
    // A copy of the visible response survives a blocked dialog or navigation.
    try{chrome.runtime.sendMessage({type:'HKU_RESPONSE_OBSERVED',runId,record:item}).catch(()=>{});}catch{}
  }
  function bookingWords(text){return /\b(?:reservation|booking|student uid|student id|uid|contact (?:number|no\.?|phone)|phone number|room users|slot)\b/i.test(text);}
  function captureVisible(){
    if(!submitted)return;
    for(const el of document.querySelectorAll(responseSelector)){
      if(!visible(el)||el.closest('#hku-piano-note'))continue;
      const text=el.innerText?.trim();if(!text||responseBaseline.get(el)===text)continue;
      const direct=el.matches(directSelector)||((el.matches('[role=dialog],.modal,.ui-dialog-content,[role=alert],.alert,.toast-message,.swal2-popup'))&&bookingWords(text));
      keepEvidence({text,source:'Visible HKUFBS '+(direct?'booking message':'page message'),direct,kind:'dom'});
    }
    // Some HKU responses navigate to a standalone confirmation/error page.
    // Capture targeted text for inspection; only explicit booking-result nodes
    // can authorize a retry, never general body content.
    if(!hasFields()){
      const main=document.querySelector('main,[role=main],#content,#main')||document.body;
      const text=main?.innerText?.trim();
      if(text&&bookingWords(text))keepEvidence({text:text.slice(0,12000),source:'HKUFBS page after Create',direct:false,kind:'page'});
    }
  }
  function startResponseCapture(){
    responseBaseline=new Map([...document.querySelectorAll(responseSelector)].filter(visible).map(el=>[el,el.innerText?.trim()]));
    evidence=[];network=[];
    try{sessionStorage.removeItem(evidenceKey);}catch{}
    responseObserver?.disconnect();
    responseObserver=new MutationObserver(()=>{if(submitted)captureVisible();else responseBaseline=new Map([...document.querySelectorAll(responseSelector)].filter(visible).map(el=>[el,el.innerText?.trim()]));});
    responseObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','hidden','aria-hidden']});
    setTimeout(()=>responseObserver?.disconnect(),45000);
  }
  function result(){
    if(!submitted)return {submitted:false};
    captureVisible();
    const latest=network.at(-1)||null;
    const ordered=[...evidence].sort((a,b)=>Number(b.direct)-Number(a.direct));
    const text=[...new Set(ordered.map(e=>e.text))].join('\n\n').slice(0,48000);
    return {submitted:true,submittedAt,text,source:ordered.map(x=>x.source).filter((x,i,a)=>a.indexOf(x)===i).join(' + '),network:latest,records:evidence,url:location.href};
  }
  document.addEventListener("hku-piano-response",e=>{
    if(!submitted)return;
    try {
      const d=JSON.parse(e.detail);
      if(d && typeof d.body==='string'){
        network.push(d);network=network.slice(-6);
        const text=rawToText(d.body).trim();
        const isBookingPost=!d.source.startsWith('Browser ')&&/\/reservation(?:\/|\.php|$)/i.test(new URL(d.url,location.href).pathname);
        keepEvidence({text,source:d.source,kind:d.source==='Browser alert'?'alert':'network',direct:(isBookingPost||d.source==='Browser alert')&&bookingWords(text),at:d.at,raw:d.body.slice(0,16000),status:d.status,url:d.url});
      }
    }catch{}
  });
  if(submitted){try{captureVisible();}catch{}}
  function validationText(form){return [...form.elements].filter(e=>e.willValidate&&!e.validity.valid).map(e=>`${e.labels?.[0]?.textContent?.trim()||e.name||"Field"}: ${e.validationMessage}`).join("; ")||"unknown validation error";}
  function submit(c){
    if(precisionState?.status==='armed')throw Error('A precise Create click is already armed. No additional click is allowed.');
    if(submitted && runId===c.runId)return {alreadySubmitted:true,at:submittedAt};
    assertTarget(c);
    if(!prepared(c))throw Error("Fresh typing for this booking attempt is incomplete or the form changed. No Create click was sent.");
    for(const [label,value]of [["Student UID No.",c.uid],["Contact No.",c.phone],["Total Number of People Using the Room",c.people]]) {
      if(field(label).value!==String(value))throw Error(`The ${label} field changed after preparation. Review the form; no automated submission was made.`);
    }
    const cap=captcha();
    if(cap.present&&(!cap.verified||cap.challenge))throw Error("reCAPTCHA is not verified. No Create click was sent.");
    const rules=document.querySelector("#attribute-65");
    if(!rules?.checked)throw Error("The agreement is no longer checked.");
    const button=createButton();
    if(button.disabled || button.getAttribute("aria-disabled")==="true")throw Error("Create is disabled on the live page. No click was sent.");
    if(button.form&&!button.form.checkValidity()){
      const invalid=[...button.form.elements].filter(e=>e.willValidate&&!e.checkValidity()).map(e=>e.validationMessage);
      button.form.reportValidity();throw Error(`Browser form validation: ${[...new Set(invalid)].join(" ")}`);
    }
    startResponseCapture();
    submitted=true;runId=c.runId;submittedAt=Date.now();network=[];
    sessionStorage.setItem("hkuPianoPending",JSON.stringify({runId,at:submittedAt}));
    document.dispatchEvent(new Event("hku-piano-arm-response"));
    button.click();
    return {clicked:true,at:submittedAt};
  }
  // The booking window authorizes a single attempt BEFORE this timer is armed.
  // No service worker, extension messaging, or UI work occurs in the final click path.
  function precisionStatus(){
    if(!precisionState)return historicalPrecision||{status:'idle'};
    const {controller,button,fields,rules,...data}=precisionState;
    return {...data,calibration:{...data.calibration}};
  }
  function precisionArm(c,clickAt){
    if(precisionState?.runId===c.runId)return precisionStatus();
    if(precisionState||submitted||historicalPrecision?.runId===c.runId)throw Error('A booking was already armed or submitted on this form. No duplicate click.');
    if(!Number.isFinite(clickAt)||clickAt<Date.now()-2000||clickAt>Date.now()+3600000)
      throw Error('Create target is not near the current time. Booking not armed.');
    assertTarget(c);
    if(!prepared(c))throw Error('Fresh typing is incomplete or the fields changed. Create not armed.');
    const fields=fieldSpecs.map((spec)=>({el:field(spec.label),expected:String(c[spec.key])}));
    const rules=document.querySelector('#attribute-65');
    const button=createButton(),cap=captcha();
    if(!rules?.checked||button.disabled||button.getAttribute('aria-disabled')==='true')throw Error('Create or agreement is not ready; timing not armed.');
    if(cap.present&&(!cap.verified||cap.challenge))throw Error('CAPTCHA is not verified. Timing not armed.');
    if(button.form&&!button.form.checkValidity())throw Error('HKU form is invalid: '+validationText(button.form)+'. Timing not armed.');
    startResponseCapture();
    const calibrated=HKUPrecision.calibrate();
    const targetMono=clickAt-calibrated.offsetMs;
    const wakeSamples=[];
    const state={runId:c.runId,status:'armed',clickAt,targetMono,armedAt:Date.now(),
      calibration:calibrated,wasHidden:document.visibilityState!=='visible',
      clickEpoch:null,clickErrorMs:null,dispatchStartedAt:null,error:null,wakeSummary:null,
      button,rules,fields,controller:null};
    precisionState=state;
    rememberPrecision(precisionStatus());
    // Preserve an armed marker across an HKU navigation so no page refresh retries it.
    sessionStorage.setItem('hkuPianoPending',JSON.stringify({runId:c.runId,at:Date.now(),armed:true}));
    button.addEventListener('click',event=>{
      if(precisionState!==state)return;
      if(event.isTrusted&&state.status==='armed'){
        state.status='manual';state.error='The button was clicked manually. Automatic Create was disarmed to avoid a duplicate.';
        state.controller?.cancel();
      }
      if(state.status==='firing'){
        state.clickEpoch=calibrated.offsetMs+performance.now();
        state.clickErrorMs=state.clickEpoch-clickAt;
        state.status='clicked';
        // Record the observed click synchronously so navigation or a blocking
        // portal dialog cannot erase the acknowledgement.
        rememberPrecision(precisionStatus());
        try{sessionStorage.setItem('hkuPianoPending',JSON.stringify({runId:c.runId,at:submittedAt,clicked:true,clickEpoch:state.clickEpoch}));}catch{}
      }
    },{capture:true});
    const fire=()=>{
      if(precisionState!==state||state.status!=='armed')return;
      state.wakeSummary=HKUPrecision.summarize(wakeSamples);
      try{
        // Recheck the essential booking state synchronously at firing time.
        if(!button.isConnected||button.disabled||button.getAttribute('aria-disabled')==='true')throw Error('Create became unavailable.');
        if(!rules.isConnected||!rules.checked||!fields.every(f=>f.el.isConnected&&f.el.value===f.expected))throw Error('A booking field or agreement changed.');
        const finalCaptcha=captcha();
        if(finalCaptcha.present&&(!finalCaptcha.verified||finalCaptcha.challenge))throw Error('CAPTCHA was no longer valid at firing time.');
        if(button.form&&!button.form.checkValidity())throw Error('HKU form validation failed at firing time: '+validationText(button.form));
        if(!prepared(c))throw Error('Fresh typing receipt is no longer valid.');
        state.status='firing';
        submitted=true;runId=c.runId;submittedAt=Date.now();
        state.dispatchStartedAt=calibrated.offsetMs+performance.now();
        document.dispatchEvent(new Event('hku-piano-arm-response'));
        button.click();
        if(state.status==='firing')throw Error('No Create click event was observed on the original button.');
      }catch(err){state.status=state.status==='clicked'?'clicked':'blocked';state.error=String(err.message||err);}
      state.wasHidden=state.wasHidden||document.visibilityState!=='visible';
      const snapshot=precisionStatus();
      rememberPrecision(snapshot);
      if(state.status==='clicked'){
        sessionStorage.setItem('hkuPianoPending',JSON.stringify({runId:c.runId,at:submittedAt,clicked:true,clickEpoch:state.clickEpoch}));
      }
      try{chrome.runtime.sendMessage({type:'HKU_PRECISION_EVENT',runId:c.runId,precision:snapshot}).catch(()=>{});}catch{}
    };
    state.controller=HKUPrecision.schedule(targetMono,fire,{onWake:late=>{
      if(Number.isFinite(late)&&late>=0){wakeSamples.push(late);if(wakeSamples.length>25)wakeSamples.shift();}
    }});
    return precisionStatus();
  }
  function precisionDisarm(c){
    if(!precisionState||precisionState.runId!==c.runId)return {disarmed:false};
    if(precisionState.status!=='armed')return {disarmed:false,status:precisionState.status};
    precisionState.controller?.cancel();precisionState.status='disarmed';
    precisionState.error='Cancelled before the scheduled click.';
    rememberPrecision(precisionStatus());
    return {disarmed:true};
  }
  function slots(c){
    const found=[];
    for(const a of document.querySelectorAll("a[href],[data-href],[data-url]")){
      if(!visible(a)||a.closest(".unreservable,.reserved,.pasttime,.disabled,[aria-disabled=true]"))continue;
      const url=a.getAttribute("href")||a.getAttribute("data-href")||a.getAttribute("data-url");
      const slot=HKU.parseReservationURL(url);
      if(slot && slot.roomId===c.roomId && slot.date===c.date)found.push({...slot,url:new URL(url,location.href).href});
    }
    const map=new Map(found.map(s=>[s.start+"|"+s.end,s]));
    return {slots:[...map.values()].sort((a,b)=>a.start.localeCompare(b.start)),checkedAt:Date.now(),pageURL:location.href};
  }
  function status(){
    let enabled=false,buttonError="";
    try{const b=createButton();enabled=!b.disabled&&b.getAttribute("aria-disabled")!=="true";}catch(e){buttonError=e.message;}
    return {...probe(),captcha:captcha(),createEnabled:enabled,buttonError,typing:{complete:!!preparation?.complete,runId:preparation?.id||null,completedAt:preparation?.completedAt||0},result:result(),precision:precisionStatus()};
  }
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(!m || !String(m.type).startsWith("HKU_"))return;
    try {
      let data;
      switch(m.type){
        case "HKU_PROBE":data=probe();break;
        case "HKU_TYPE_BEGIN":data=beginTyping(m.config);break;
        case "HKU_TYPE_FOCUS":data=focusTyping(m.config,m.index);break;
        case "HKU_TYPE_CHECK":data=checkTyping(m.config,m.index,m.expected);break;
        case "HKU_TYPE_REFOCUS":data=refocusTyping(m.config,m.index);break;
        case "HKU_TYPE_COMMIT":data=commitTyping(m.config,m.index);break;
        case "HKU_TYPE_FINISH":data=finishTyping(m.config);break;
        case "HKU_TYPE_ABORT":data=abortTyping(m.config);break;
        case "HKU_STATUS":data=status();break;
        case "HKU_SUBMIT":data=submit(m.config);break;
        case "HKU_PRECISION_ARM":data={precision:precisionArm(m.config,m.clickAt)};break;
        case "HKU_PRECISION_STATUS":data={precision:precisionStatus()};break;
        case "HKU_PRECISION_DISARM":data=precisionDisarm(m.config);break;
        case "HKU_READ_SLOTS":data=slots(m.config);break;
        case "HKU_IMPORT_SLOT":data={slot:HKU.parseReservationURL(location.href)};break;
        default:return;
      }
      reply({ok:true,...data});
    }catch(e){reply({ok:false,error:e.message});}
  });
})();
