const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../precision.js');
test('calibration recovers local wall-to-monotonic offset',()=>{
  let m=100;const fit=P.calibrate(()=>100000+m,()=>m,13);
  assert.equal(fit.offsetMs,100000);assert.equal(fit.spreadMs,0);
});
test('timer uses local monotonic target, fires once and not early',()=>{
  let t=0;const queue=[];let fires=[];
  const timer=(cb,ms)=>{const token={when:t+ms,cb,dead:false};queue.push(token);return token;};
  const h=P.schedule(215,info=>fires.push(info),{now:()=>t,timer,
    clear:h=>{h.dead=true;},spin:(end)=>{t=end;}});
  while(queue.length){queue.sort((a,b)=>a.when-b.when);const next=queue.shift();if(next.dead)continue;t=next.when;next.cb();}
  assert.equal(fires.length,1);assert.ok(fires[0].firedMono>=215);assert.equal(h.cancelled,false);
});
test('cancelled timer never clicks',()=>{
 let t=0,called=0;const q=[];
 const handle=P.schedule(600,()=>called++,{now:()=>t,timer:(cb,ms)=>{const x={cb,ms,cancelled:false};q.push(x);return x;},clear:h=>{h.cancelled=true;},spin:end=>{t=end;}});
 handle.cancel();for(const task of q)if(!task.cancelled)task.cb();
 assert.equal(called,0);
});
test('wakeup summary reports percentile without inventing timing',()=>{
 const r=P.summarize([2,4,6,20]);assert.equal(r.medianMs,5);assert.equal(r.p95Ms,20);
 assert.equal(P.summarize([]).medianMs,null);
});
