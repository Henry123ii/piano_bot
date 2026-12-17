/* Weekly planner UI. Records are local preferences, not authorizations to book. */
(function(){
  'use strict';
  const W=HKUWeekly;
  let entries=[],history={},editing=null,reminders=true,autoEnabled=false,selectedKey=null,autoBusy=false,autoSyncError="",activeRun=null,autoRead=0;
  const labels={upcoming:'Not due yet',due:'Release within 30 min',released:'Already released',running:'Attempt running',armed:'Create armed',attempted:'Sent - check HKU',unknown:'Outcome unknown',success:'HKU reported success',pending:'Awaiting approval',handled:'Marked handled',skipped:'Skipped this week',rejected:'Rejected',needsAttention:'Needs attention',cancelled:'Cancelled',tested:'Tested only',manualOnly:'Manual review only (missed auto)'};
  const locked=new Set(['running','armed','attempted','unknown','success','pending','handled','skipped','needsAttention','rejected','cancelled']);
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  function action(text,fn,cls='text-button'){
    const b=el('button',text,cls);b.type='button';b.disabled=!!currentRun;b.addEventListener('click',safe(fn));return b;
  }
  async function syncReminders(){
    try{
      const r=await chrome.runtime.sendMessage({type:'HKU_SYNC_REMINDERS'});
      if(!r?.ok)throw Error(r?.error||'No response from the reminder service.');
      await displayReminderStatus();
    }catch(e){$('reminderStatus').textContent='Reminder service not confirmed: '+e.message+'. Your saved timetable is still available.';}
  }
  async function displayReminderStatus(){
    const d=await chrome.storage.local.get(['reminderStatus','autoScheduleStatus']),s=d.reminderStatus;
    $('weeklyReminders').checked=reminders;
    $('reminderStatus').textContent=!reminders?'Reminders are off. Your timetable is still saved.':s?.error?'Reminders need attention: '+s.error:s?.permission==='denied'?'Notifications are blocked in Edge. Enable extension notifications and check system notification settings.':s?`Reminders enabled. ${s.count||0} upcoming alerts scheduled. Last checked ${HKUWeekly.stamp(s.updatedAt)} HKT. Delivery can still be muted by system settings.`:'Reminders requested. Use Test notification to check this computer.';
  }
  function autoError(text=''){
    $('autoWeeklyError').textContent=text;show('autoWeeklyError',!!text);
  }
  function autoDialogError(text=''){
    $('autoDialogError').textContent=text;show('autoDialogError',!!text);
  }
  function runError(text=''){
    $('weeklyRunError').textContent=text;show('weeklyRunError',!!text);if(text&&!$('weeklySection').hidden)$('weeklyRunError').scrollIntoView({block:'nearest'});
  }
  function setAutoBusy(yes){
    autoBusy=yes;$('autoWeeklyToggle').disabled=yes;
    $('autoWeeklyConfirm').disabled=yes;$('autoWeeklyCancel').disabled=yes;
    $('autoWeeklyConfirm').textContent=yes?'Checking saved details…':'Enable automatic booking';
  }
  async function displayAuto(){
    const read=++autoRead;
    const d=await chrome.storage.local.get(['autoWeeklyEnabled','autoScheduleStatus','lastAutoRunSummary']);
    if(read!==autoRead)return;
    autoEnabled=d.autoWeeklyEnabled===true;
    if(!autoBusy)$('autoWeeklyToggle').checked=autoEnabled;
    const next=HKUWeekly.occurrences(entries).filter(o=>o.releaseAt>Date.now());
    const status=d.autoScheduleStatus;
    $('autoWeeklyStatus').textContent=autoEnabled
      ?`ON — ${next.length} future dated occurrence(s) visible in the next two weeks. ${autoSyncError?'Scheduling not confirmed; see the warning above. ':status?.enabled===true?`Scheduler reports ${status.upcoming||0} upcoming automatic start(s). `:'Waiting for scheduler confirmation. '}Edge must be running and awake. Login is checked 30 minutes before release; a separate booking window starts 90 seconds before release. Manual CAPTCHA challenges require you.`
      :'OFF — weekly sessions are reminders and planning entries only. Nothing will submit without your separate manual confirmation.';
    $('autoWeeklyLast').textContent=d.lastAutoRunSummary?.auto?`Last automatic result: ${d.lastAutoRunSummary.outcome}${d.lastAutoRunSummary.attempts?` · ${d.lastAutoRunSummary.attempts} Create attempt(s)`:''} · ${HKU.hkStamp(d.lastAutoRunSummary.at)}`:'';
  }
  async function syncAuto(){
    try{
      let timer;
      const r=await Promise.race([chrome.runtime.sendMessage({type:'HKU_AUTO_SYNC'}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Scheduler confirmation timed out.')),15000);})]).finally(()=>clearTimeout(timer));
      if(!r?.ok)throw Error(r?.error||'The background scheduler did not respond.');
      autoSyncError='';autoError();
    }catch(e){
      autoSyncError=e.message;
      autoError(`Automatic setting saved, but the scheduler could not confirm the update: ${e.message}. Use Refresh timetable to retry, or turn automatic booking off.`);
    }
  }
  async function setAuto(turnOn){
    if(autoBusy)return;
    setAutoBusy(true);autoDialogError();autoError();
    try{
      if(turnOn){
        clearTimeout(prefsTimer);
        await savePrefs();await consentWrite;
        const fresh=await chrome.storage.local.get(['preferences','agreementConsent','weeklyEntries']);
        const p=fresh.preferences||{};
        if(!String(p.uid||'').trim()||!String(p.phone||'').trim()||p.remember!==true||fresh.agreementConsent?.accepted!==true)
          throw Error('Open Reservation, enter your UID and contact number, tick Remember, and accept the agreement. Return here and enable automatic booking again.');
        const valid=(fresh.weeklyEntries||[]).filter(e=>{try{return e.enabled!==false&&W.validateEntry(e);}catch{return false;}});
        if(!valid.length)throw Error('Add at least one valid weekly session before enabling automatic booking.');
        if(!await chrome.permissions.contains({permissions:['debugger']}))throw Error('Keyboard-input permission is missing. Re-enable the extension in edge://extensions and approve its required permissions.');
        const perm=await chrome.notifications.getPermissionLevel();
        if(perm!=='granted')throw Error('Notifications are blocked. Allow Edge extension notifications and check system settings, then try again. Login and CAPTCHA warnings must be available.');
        // The explicit in-page confirmation is the only enable path. It does
        // not depend on native window.confirm after an asynchronous operation.
        await chrome.storage.local.set({autoWeeklyEnabled:true,autoWeeklyEnabledAt:Date.now()});
        if($('autoWeeklyDialog').open)$('autoWeeklyDialog').close();
      }else{
        await chrome.storage.local.set({autoWeeklyEnabled:false});
        flash('Automatic weekly booking turned OFF. A run already in progress is not cancelled; use its booking window to cancel if needed.');
      }
      await syncAuto();
    }catch(e){
      autoError(e.message);
      if($('autoWeeklyDialog').open)autoDialogError(e.message);
    }finally{
      setAutoBusy(false);
      try{await displayAuto();render();}catch(e){autoError('Cannot read the saved automatic booking state: '+e.message);}
    }
  }
  function switchAuto(){
    if(autoBusy)return;
    const requested=$('autoWeeklyToggle').checked;
    // Show the persisted authorization, not an optimistic state that can be
    // overwritten by background storage updates while confirmation is open.
    $('autoWeeklyToggle').checked=autoEnabled;
    autoError();autoDialogError();
    if(requested&&!autoEnabled){$('autoWeeklyDialog').showModal();}
    else if(!requested&&autoEnabled)setAuto(false);
  }
  function weeklyError(text=''){ $('weeklySaveError').textContent=text;show('weeklySaveError',!!text);if(text)$('weeklySaveError').scrollIntoView({block:'center',behavior:'smooth'}); }
  function resetEditor(){editing=null;$('weeklyFormTitle').textContent='Add a weekly session';$('weeklySave').textContent='Add to weekly plan';show('weeklyEditCancel',false);weeklyError();}
  function editEntry(e){
    if(currentRun)throw Error('Finish or cancel the active attempt before editing your plan.');
    editing=e.id;$('weeklyDay').value=e.weekday;$('weeklyStart').value=e.start;$('weeklyRoom').value=e.roomId;
    $('weeklyFormTitle').textContent='Edit this weekly session';$('weeklySave').textContent='Save changes';show('weeklyEditCancel');updateEndHint();$('weeklyForm').scrollIntoView({behavior:'smooth'});
  }
  async function removeEntry(e){
    if(currentRun)return;
    if(!confirm(`Remove ${W.DAYS[e.weekday]} ${e.start} from your recurring plan? This does not cancel any existing HKU reservation.`))return;
    entries=entries.filter(x=>x.id!==e.id);await chrome.storage.local.set({weeklyEntries:entries});if(editing===e.id)resetEditor();render();await syncReminders();
  }
  async function rowStatus(o,status){
    if(currentRun)throw Error('Finish or cancel the active attempt first.');
    const session=await chrome.storage.session.get('activeRun');
    if(session.activeRun?.slotKey===o.key||session.activeRun?.weeklyKey===o.key)throw Error('This slot is active in its dedicated booking window. Finish or cancel it there first.');
    if(status==='reset'&&!confirm('First check My Reservations and the original booking tab. Reset permits another attempt and could otherwise duplicate a booking. Have you verified it is safe to try again?'))return;
    const data=await chrome.storage.local.get('weeklyHistory');history=data.weeklyHistory||{};
    if(status==='reset'){
      if(autoEnabled&&o.releaseAt<=Date.now())history[o.key]={status:'manualOnly',at:Date.now()};
      else delete history[o.key];
      // Reset is an explicit user decision after checking HKU. Clear the
      // matching one-shot attempt marker as well, or the Review button would
      // appear enabled but the worker would still reject it.
      const d=await chrome.storage.local.get(['bookingAttempts','autoRunStarted']);
      const attempts=d.bookingAttempts||{},started=d.autoRunStarted||{};
      delete attempts[o.key];delete started[o.key];
      await chrome.storage.local.set({bookingAttempts:attempts,autoRunStarted:started});
    }else history[o.key]={status,at:Date.now()};
    await chrome.storage.local.set({weeklyHistory:history});render();await syncReminders();
  }
  function render(){
    $('weeklyGrid').replaceChildren();
    for(const day of [1,2,3,4,5,6,0]){
      const col=el('section',null,'day-column');col.append(el('div',W.DAYS[day].slice(0,3).toUpperCase(),'day-title'));
      const list=entries.filter(e=>+e.weekday===day).sort((a,b)=>a.start.localeCompare(b.start));
      if(!list.length)col.append(el('p','No session','day-empty'));
      for(const e of list){
        const o=W.occurrence(e,'2026-11-16'),card=el('div',null,'weekly-slot');
        card.append(el('strong',`${e.start} - ${o.end}${o.endDate!==o.date?' +1 day':''}`),el('small',HKU.ROOMS.find(r=>r.id===e.roomId)?.name||'Unknown room'));
        const controls=el('div',null,'slot-actions');controls.append(action('Edit',()=>editEntry(e)),action('Delete',()=>removeEntry(e),'delete'));card.append(controls);col.append(card);
      }
      $('weeklyGrid').append(col);
    }
    const all=W.occurrences(entries);$('weeklyRuns').replaceChildren();show('weeklyEmpty',!all.length);
    for(const o of all){
      const isActive=!!activeRun&&(activeRun.slotKey===o.key||activeRun.weeklyKey===o.key);
      const storedStatus=W.status(o,history);
      // A closed/restarted runner can leave an old running or armed row.
      // Keep it locked, but make the explicit, user-verified Reset accessible.
      const status=isActive?(activeRun.status==='armed'?'armed':'running'):storedStatus==='running'?'needsAttention':storedStatus==='armed'?'unknown':storedStatus,saved=history[o.key],tr=el('tr');
      if(status==='due')tr.classList.add('due-row');if(o.key===selectedKey)tr.classList.add('selected-row');
      const session=el('td');session.append(el('strong',`${W.DAYS[o.weekday].slice(0,3)} ${o.date}`),el('div',`${o.start} - ${o.end}${o.endDate!==o.date?' (+1 day)':''}`),el('small',HKU.ROOMS.find(r=>r.id===o.roomId).name));
      const release=el('td');release.append(el('strong',W.stamp(o.releaseAt)),el('small',`${HKU.hkParts(o.releaseAt).date} HKT`));
      const run=el('td'),button=action(W.stamp(o.runAt),()=>{runError();return select(o).catch(e=>runError(e.message));},'run-time');
      button.append(el('small',o.releaseAt<=Date.now()?'Review & try now':'Review & confirm'));button.disabled=!!currentRun||locked.has(status);
      button.title=currentRun?'A booking attempt is currently running.':locked.has(status)?'This occurrence needs review or was already attempted. Check HKU and use Reset after checking HKU to permit a new attempt.':'Review this dated slot; no reservation is sent by opening the review.';
      run.append(button,el('small',autoEnabled&&o.releaseAt>Date.now()?'AUTO ON: starts 90s before release · manual review still available':'Manual: review about 5 min before release')); 
      const state=el('td');state.append(el('span',labels[status]||status,`status-pill ${status}`));
      if(saved&&['needsAttention','cancelled','tested','rejected'].includes(saved.status))state.append(el('small',`Last run: ${labels[saved.status]}. ${saved.attempts===2?"Reattempt completed.":"No further automatic retry."}`));
      const controls=el('div',null,'row-controls');
      if(locked.has(status)&&!['running','armed'].includes(status))controls.append(action('Reset after checking HKU',()=>rowStatus(o,'reset').catch(e=>runError(e.message))));
      else if(!['running','armed'].includes(status))controls.append(action('Skip this week',()=>rowStatus(o,'skipped').catch(e=>runError(e.message))),action('Already booked',()=>rowStatus(o,'handled').catch(e=>runError(e.message))));
      if(saved?.detail)state.append(el('small',saved.detail));
      state.append(controls);tr.append(session,release,run,state);$('weeklyRuns').append(tr);
    }
  }
  function updateEndHint(){
    try{const o=W.occurrence({roomId:$('weeklyRoom').value,weekday:+$('weeklyDay').value,id:'preview',start:$('weeklyStart').value},'2026-11-16');$('weeklyEndHint').textContent=`${W.DAYS[+$('weeklyDay').value]} ${o.start} - ${o.end}${o.endDate!==o.date?' the next day':''}. Exactly one hour. Your first dated occurrence and release will appear below.`;}
    catch{$('weeklyEndHint').textContent='Choose a start time; the end is calculated automatically.';}
  }
  async function select(o){
    if(currentRun)throw Error('A booking is already running. Finish or cancel it before selecting another slot.');
    const fresh=W.occurrences(entries).find(x=>x.key===o.key);
    if(!fresh)throw Error('This occurrence has started or the weekly row changed. Refresh the timetable and choose another slot.');
    const data=await chrome.storage.local.get('weeklyHistory');history=data.weeklyHistory||{};
    const session=await chrome.storage.session.get('activeRun');
    if(session.activeRun)throw Error('A booking is already active in its dedicated Edge window. Finish or cancel it there before starting another.');
    if(locked.has(W.status(fresh,history)))throw Error('This slot has already been handled or attempted. Check HKU before using Reset.');
    o=fresh;weeklySelection=o;selectedKey=o.key;
    const c=W.config(o);
    for(const k of ['date','start','end','releaseDate','releaseTime','mode'])$(k).value=c[k];$('room').value=o.roomId;
    $('autoRelease').checked=true;updateRelease();normalizeTimingInputs();
    $('availabilityNote').textContent='Loaded from your weekly preferences, not a live availability check. HKU decides whether this slot is available.';
    $('slots').replaceChildren();show('weeklySection',false);show('reservationSection');
    $('weeklySelectionNote').textContent=`Weekly selection: ${W.DAYS[o.weekday]}, ${o.date}, ${o.start}-${o.end}${o.endDate!==o.date?' (ends next day)':''}. Release: ${W.stamp(o.releaseAt)} HKT. ${o.releaseAt<=Date.now()?'Already released: this review will prepare immediately.':'Review and confirm only this occurrence.'}`;
    show('weeklySelectionNote');$('reservationSection').scrollIntoView({behavior:'smooth'});
    // The unified review handler validates the selected slot and saved
    // details and explains missing fields beside Review reservation.
    $('bookingForm').requestSubmit();
  }
  async function assertAvailable(c){
    if(!c.weeklyKey)return;
    const d=await chrome.storage.local.get(['weeklyEntries','weeklyHistory']);
    if(!W.occurrences(d.weeklyEntries||[]).some(o=>o.entryId===c.weeklyEntryId&&o.key===c.weeklyKey))throw Error('This weekly row changed or the session has started. Select a current row before confirming.');
    const h=d.weeklyHistory?.[c.weeklyKey];
    if(h&&locked.has(h.status))throw Error('This weekly slot has already been attempted or handled. Check HKU, then use Reset in Scheduled booking only if safe.');
  }
  async function mark(c,status,runId){
    if(!c.weeklyKey)return;
    const d=await chrome.storage.local.get('weeklyHistory');history=d.weeklyHistory||{};
    history[c.weeklyKey]={status,runId,at:Date.now()};
    // Keep recent history only; an occurrence key includes the actual date.
    for(const [k,v]of Object.entries(history))if(v.at<Date.now()-60*W.DAY)delete history[k];
    await chrome.storage.local.set({weeklyHistory:history});render();
  }
  function open(selected){
    selectedKey=selected||null;show('reservationSection',false);show('weeklySection');render();$('weeklySection').scrollIntoView({behavior:'smooth'});load().catch(e=>runError('Could not refresh saved schedule: '+e.message));
  }
  async function load(){
    const d=await chrome.storage.local.get(['weeklyEntries','weeklyHistory','weeklyReminders']);
    entries=[];
    for(const e of d.weeklyEntries||[]){try{W.validateEntry(e);entries.push(e);}catch{flash('One invalid saved weekly record was ignored. Review your timetable.');}}
    history=d.weeklyHistory||{};reminders=d.weeklyReminders!==false;
    activeRun=(await chrome.storage.session.get('activeRun')).activeRun||null;
    await displayAuto();render();await displayReminderStatus();
  }
  async function initPlanner(){
    for(const r of HKU.ROOMS){const opt=el('option',r.name);opt.value=r.id;$('weeklyRoom').append(opt);}
    $('weeklyBtn').addEventListener('click',()=>open());
    $('weeklyForm').addEventListener('submit',e=>{e.preventDefault();weeklyError();Promise.resolve().then(async()=>{
      if(currentRun)throw Error('A booking is running. Finish or cancel it before changing the weekly plan.');
      const old=entries.find(e=>e.id===editing);
      const entry={id:editing||crypto.randomUUID(),weekday:+$('weeklyDay').value,start:$('weeklyStart').value,roomId:$('weeklyRoom').value,enabled:true,createdAt:old?.createdAt||Date.now(),updatedAt:Date.now()};
      W.validateEntry(entry,entries);if(!editing&&entries.length>=100)throw Error('Keep at most 100 weekly records. Remove old rows first.');
      entries=entries.filter(x=>x.id!==entry.id);entries.push(entry);
      await chrome.storage.local.set({weeklyEntries:entries,weeklyReminders:reminders});resetEditor();render();flash('Weekly session saved. The run timetable below shows its release dates. Nothing has been booked.');await syncReminders();
    }).catch(e=>{weeklyError(e.message);flash(e.message);});});
    $('weeklyEditCancel').addEventListener('click',resetEditor);
    for(const id of ['weeklyStart','weeklyDay'])$(id).addEventListener('change',updateEndHint);
    $('autoWeeklyToggle').addEventListener('change',()=>{try{switchAuto();}catch(e){autoError(e.message);}});
    $('autoWeeklyConfirm').addEventListener('click',()=>setAuto(true));
    $('autoWeeklyCancel').addEventListener('click',()=>{if(!autoBusy)$('autoWeeklyDialog').close();});
    $('autoWeeklyDialog').addEventListener('cancel',e=>{if(autoBusy)e.preventDefault();});
    $('weeklyReminders').addEventListener('change',safe(async()=>{reminders=$('weeklyReminders').checked;await chrome.storage.local.set({weeklyReminders:reminders});await syncReminders();}));
    $('refreshWeeklyBtn').addEventListener('click',async()=>{runError();try{await load();await syncReminders();if(!autoBusy){await syncAuto();await displayAuto();}}catch(e){runError('Could not refresh timetable: '+e.message);}});
    $('testReminderBtn').addEventListener('click',safe(async()=>{
      const r=await chrome.runtime.sendMessage({type:'HKU_TEST_REMINDER'});if(!r?.ok)throw Error(r?.error||'Notification service did not respond. Reload the extension.');
      flash('A test notification was requested. If it is not visible, check Edge and your computer notification settings.');
    }));
    chrome.storage.onChanged?.addListener((changes,area)=>{
      if(area==='session'&&changes.activeRun){activeRun=changes.activeRun.newValue||null;render();return;}
      if(area!=='local')return;
      if(changes.weeklyEntries||changes.weeklyHistory||changes.weeklyReminders||changes.autoWeeklyEnabled)load().catch(e=>runError(e.message));
      else if(changes.autoScheduleStatus||changes.lastAutoRunSummary)displayAuto().catch(e=>autoError(e.message));
      if(changes.reminderStatus)displayReminderStatus().catch(()=>{});
    });
    chrome.runtime.onMessage?.addListener((m,s,reply)=>{
      if(m?.type!=='HKU_OPEN_WEEKLY')return;
      open(m.key);reply({ok:true});
    });
    // Attach controls before reading saved state; a recoverable storage or
    // reminder error must not leave the weekly page without event handlers.
    try{await load();updateEndHint();}catch(e){runError('Could not load the saved timetable: '+e.message+'. Try Refresh timetable.');}
    const pending=await chrome.storage.session.get('openWeeklyKey');
    if(pending.openWeeklyKey!==undefined){open(pending.openWeeklyKey);await chrome.storage.session.remove('openWeeklyKey');}
    if(location.hash==='#weekly')open();
    setInterval(()=>{if(!$('weeklySection').hidden)render();},30000);
    await syncReminders();
  }
  window.HKUPlanner={render,mark,assertAvailable,open,select,load,clearSelection(){selectedKey=null;render();}};
  init().then(initPlanner).catch(e=>flash(e.message));
})();
