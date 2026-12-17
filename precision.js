/* One-shot, in-tab scheduling and timing telemetry. No network or CAPTCHA logic.
 * This is best-effort browser timing, never a real-time or server receipt guarantee.
 */
(function(root){
  'use strict';
  function median(values){
    const s=[...values].sort((a,b)=>a-b);
    return s.length?s[Math.floor(s.length/2)]/2+s[Math.ceil(s.length/2)-1]/2:0;
  }
  function calibrate(clock=()=>Date.now(),mono=()=>performance.now(),count=13){
    const offsets=[];
    for(let i=0;i<count;i++){
      const a=clock(),m=mono(),b=clock();
      offsets.push((a+b)/2-m);
    }
    const offsetMs=median(offsets);
    return {offsetMs,spreadMs:Math.max(...offsets)-Math.min(...offsets),sampleCount:offsets.length};
  }
  // Long waits use timers; only the final <=8 ms uses a bounded busy wait.
  // This limits long event-loop blocking while reducing the final timer wakeup error.
  function schedule(targetMono,fire,{now=()=>performance.now(),timer=setTimeout,clear=clearTimeout,
      spin=(end,clock)=>{while(clock()<end){}},onWake=()=>{}}={}){
    let cancelled=false,handle=null,wakes=0;
    function tick(){
      if(cancelled)return;
      const remaining=targetMono-now();
      if(remaining>50){
        const due=Math.min(500,Math.max(1,remaining-25));
        const expected=now()+due;
        handle=timer(()=>{onWake(now()-expected);wakes++;tick();},due);
      }else if(remaining>10){
        const due=Math.max(1,remaining-8);
        const expected=now()+due;
        handle=timer(()=>{onWake(now()-expected);wakes++;tick();},due);
      }else{
        if(remaining>0)spin(targetMono,now);
        if(!cancelled)fire({firedMono:now(),targetMono,wakes});
      }
    }
    tick();
    return {cancel(){cancelled=true;if(handle!==null)clear(handle);},get cancelled(){return cancelled;}};
  }
  function summarize(samples){
    if(!samples.length)return {count:0,medianMs:null,p95Ms:null,maxMs:null};
    const sorted=[...samples].sort((a,b)=>a-b);
    return {count:samples.length,medianMs:median(sorted),
      p95Ms:sorted[Math.ceil(.95*sorted.length)-1],maxMs:sorted.at(-1)};
  }
  root.HKUPrecision={calibrate,schedule,summarize,median};
  if(typeof module!=='undefined')module.exports=root.HKUPrecision;
})(typeof globalThis!=='undefined'?globalThis:this);
