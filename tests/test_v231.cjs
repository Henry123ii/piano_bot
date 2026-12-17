'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../shared.js'),W=require('../schedule.js'),A=require('../auto.js');
test('armed weekly occurrence remains locked and is not a reminder or automatic job',()=>{
 const now=H.hkEpoch('2026-12-10','12:00');
 const entry={id:'saved',weekday:3,start:'14:00',roomId:'2871',enabled:true};
 const occ=W.occurrences([entry],now)[0];
 const history={[occ.key]:{status:'armed',at:now}};
 assert.equal(W.status(occ,history,now),'armed');
 assert(!W.reminderJobs([entry],history,{},now).some(o=>o.key===occ.key));
 assert(!A.jobs([entry],history,0,now).some(o=>o.key===occ.key));
});
