'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../shared.js'),T=require('../typing.js');
const direct=text=>({text,direct:true,source:'Visible HKUFBS booking message'});
test('initial and retry typing ranges are bounded, with shorter retry pauses',()=>{
 for(const [range,min,max] of [[T.KEY_DELAY,50,110],[T.RETRY_KEY_DELAY,25,60]]){
  assert.equal(T.randomDelay(range,()=>0),min);assert.equal(T.randomDelay(range,()=>.999999),max);
  assert(Array.from({length:200},()=>T.randomDelay(range)).every(x=>x>=min&&x<=max));
 }
 const c={uid:'123',phone:'456',people:'1'};
 const initial=T.createPacer(c,null,{rng:()=>.5}),retry=T.createPacer(c,null,{rng:()=>.5,fast:true});
 initial.next();retry.next();assert(retry.next()<initial.next());
});
test('exact booking rejection allows one conditional retry',()=>{
 assert.deepEqual(H.assessBookingEvidence([direct('Reservation could not be made. Invalid contact number.')]),{outcome:'rejected',retry:true});
 assert.deepEqual(H.assessBookingEvidence([direct('Invalid Student UID No.')]),{outcome:'rejected',retry:true});
 assert.deepEqual(H.assessBookingEvidence([direct('Student UID No. is invalid.')]),{outcome:'rejected',retry:true});
 assert.deepEqual(H.assessBookingEvidence([direct('Reservation created successfully. Requires approval.')]),{outcome:'pending',retry:false});
});
test('success, pending, ambiguous, terminal and conflicting responses do not retry',()=>{
 for(const text of ['Reservation created successfully.','Reservation requires approval.','Please confirm your booking.','Error','HTTP 500','Reservation conflict. Slot already booked.','Reservation failed. Quota limit exceeded.','Reservation failed. Please confirm your booking.'])assert.equal(H.assessBookingEvidence([direct(text)]).retry,false,text);
 assert.equal(H.assessBookingEvidence([{text:'Reservation failed.',direct:false}]).retry,false);
 assert.equal(H.assessBookingEvidence([direct('Reservation failed.'),{text:'Reservation created successfully.',direct:false}]).retry,false);
 assert.equal(H.assessBookingEvidence([direct('Reservation failed.'),direct('Booking confirmed.')]).outcome,'unknown');
 assert.equal(H.assessBookingEvidence([]).outcome,'unknown');
});
test('normal precision targets remain anchored to release',()=>{
 const c={mode:'scheduled',releaseDate:'2027-01-05',releaseTime:'15:00',offset:.2,captchaLead:10,uid:'123',phone:'456',people:'1'};
 const p=T.plan(c);assert.equal(p.release-p.openAt,60000);assert.equal(p.clickAt-p.release,200);assert.equal(p.release-p.captchaAt,10000);
});
