/* Shared, dependency-free helpers. All displayed booking times are Hong Kong time. */
(function (root) {
  "use strict";
  const BASE = "https://hkufbs.hku.hk/fbs/centralbook/book/Web/";
  const ROOMS = [
    {id: "2871", sid: "421", name: "FSCAC Music Room 108"},
    {id: "2873", sid: "421", name: "FSCAC Music Room 109"},
    {id: "2889", sid: "432", name: "CYMAC Music Room"}
  ];
  function hkParts(ms = Date.now()) {
    const d = new Date(ms + 8 * 3600000);
    return {date: d.toISOString().slice(0,10), time: d.toISOString().slice(11,19)};
  }
  function hkStamp(ms = Date.now()) {
    const p = hkParts(ms);
    return `${p.date} ${p.time}.${String(new Date(ms).getUTCMilliseconds()).padStart(3,"0")} HKT`;
  }
  function timeValue(s) {
    const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s));
    if (!m || +m[1]>23 || +m[2]>59 || +(m[3]||0)>59) throw Error("Use a valid 24-hour time.");
    return `${m[1]}:${m[2]}:${m[3]||"00"}`;
  }
  function hkEpoch(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Choose a valid date.");
    const stamp = Date.parse(`${date}T${timeValue(time)}+08:00`);
    if (!Number.isFinite(stamp) || hkParts(stamp).date !== date) throw Error("Choose a real calendar date.");
    return stamp;
  }
  function addDays(date,days) {
    return hkParts(hkEpoch(date,"12:00")+days*86400000).date;
  }
  function endDate(c) {
    // Weekly 23:00-00:00 slots end on the following date, never one hour earlier.
    return c.endDate || (timeValue(c.end)<timeValue(c.start)?addDays(c.date,1):c.date);
  }
  const FORM_OPEN_LEAD_MS=60000;
  function timingSettings(c) {
    const v={offset:+c.offset,captchaLead:+c.captchaLead,late:+c.late}, corrections=[];
    const limit=(key,min,max,fallback)=>{
      const old=v[key];v[key]=Number.isFinite(old)?Math.min(max,Math.max(min,old)):fallback;
      if(old!==v[key])corrections.push(`${key}: ${old} -> ${v[key]}`);
    };
    // Preserve the requested offset to the nearest millisecond (not the old 50-ms grid).
    limit("offset",0,5,0.2);v.offset=Math.round(v.offset*1000)/1000;
    limit("captchaLead",2,Math.floor((20-v.offset)*10+0.000001)/10,10);v.captchaLead=Math.floor(v.captchaLead*10+0.000001)/10;
    limit("late",0,300,120);v.late=Math.ceil(v.late);
    return {values:v,corrections};
  }
  function reservationURL(c) {
    const room = ROOMS.find(r => r.id === c.roomId);
    if (!room) throw Error("Choose one of the configured rooms.");
    const u = new URL("reservation/", BASE);
    u.search = new URLSearchParams({rid:room.id, sid:room.sid, rd:c.date,
      sd:`${c.date} ${timeValue(c.start)}`, ed:`${endDate(c)} ${timeValue(c.end)}`}).toString();
    return u.href;
  }
  function parseReservationURL(value) {
    try {
      const u = new URL(value, BASE), p = u.searchParams;
      if (u.origin !== new URL(BASE).origin || !/\/reservation\/?$/.test(u.pathname)) return null;
      const room = ROOMS.find(r => r.id===p.get("rid") && r.sid===p.get("sid"));
      const sd = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(p.get("sd")||"");
      const ed = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(p.get("ed")||"");
      if (!room || !sd || !ed) return null;
      const duration=hkEpoch(ed[1],ed[2])-hkEpoch(sd[1],sd[2]);
      if(duration!==3600000 || !/^\d{2}:00:00$/.test(timeValue(sd[2])) || !/^\d{2}:00:00$/.test(timeValue(ed[2])))return null;
      return {roomId:room.id, date:sd[1], start:timeValue(sd[2]), end:timeValue(ed[2]),...(ed[1]!==sd[1]?{endDate:ed[1]}:{})};
    } catch { return null; }
  }
  function validate(c, now=Date.now()) {
    if (!ROOMS.some(r=>r.id===c.roomId)) throw Error("Select a room.");
    if (!String(c.uid||"").trim() || !String(c.phone||"").trim()) throw Error("Enter your student UID and contact number.");
    if(c.uid.length>64 || c.phone.length>40 || /[\r\n\t]/.test(c.uid+c.phone))throw Error("Check your UID and contact number; use one line of ordinary text.");
    if(c.agreementAccepted!==true)throw Error("Read and accept the booking agreement once. Your choice will be remembered on this device.");
    if (!Number.isInteger(+c.people) || +c.people<1 || +c.people>100) throw Error("Room users must be a whole number from 1 to 100.");
    const start=hkEpoch(c.date,c.start), end=hkEpoch(endDate(c),c.end);
    // HKU piano slots must be exactly one hour, beginning and ending on the hour.
    if (end-start!==3600000 || !/^\d{2}:00:00$/.test(timeValue(c.start)) || !/^\d{2}:00:00$/.test(timeValue(c.end)))
      throw Error("Choose exactly one full clock hour (for example, 14:00-15:00). Half-hour starts and multi-hour bookings are not supported.");
    if (start<=now) throw Error("The requested room session has already started. Choose a future session.");
    for (const [k,min,max] of [["offset",0,5],["captchaLead",2,20],["late",0,300]]) {
      if (!Number.isFinite(+c[k]) || +c[k]<min || +c[k]>max) throw Error(`Invalid ${k} setting (${min} to ${max} seconds).`);
    }
    if(+c.captchaLead + +c.offset > 20.000001)throw Error("CAPTCHA must be requested within 20 seconds before Create. Reduce its lead or the Create offset.");
    if (c.mode!=="scheduled" && c.mode!=="now") throw Error("Choose a run mode.");
    if (c.mode==="scheduled") {
      const release = hkEpoch(c.releaseDate,c.releaseTime);
      // A past release is handled explicitly at review, not silently rolled to tomorrow.
      if(release>now+366*86400000)throw Error("The release date is more than a year away. Check the year.");
      if (release + +c.offset*1000 >= start) throw Error("Submission must be before the room booking starts.");
    }
    return true;
  }
  function plan(c, now=Date.now()) {
    const release = c.mode==="now" ? now : hkEpoch(c.releaseDate,c.releaseTime);
    // All timestamps derive from the SAME slot-release instant. Adjusting Create
    // offset cannot change when the form opens or when CAPTCHA is requested.
    return {release, openAt:c.mode==="now"?now:release-FORM_OPEN_LEAD_MS,
      clickAt:release+Math.round(+c.offset*1000), captchaAt:c.mode==="now"?now:release-Math.round(+c.captchaLead*1000)};
  }
  function classify(text) {
    // Only classify the response text, never the entire booking page.
    const t=String(text||"");
    if (/\b(?:failed|failure|error|conflict|unavailable|already booked|could not be made|not permitted|not allowed|invalid|expired)\b/i.test(t)) return "rejected";
    if (/\b(?:pending approval|requires approval|awaiting approval)\b/i.test(t)) return "pending";
    if (/\breservation\s+(?:was\s+|has been\s+)?(?:successfully\s+)?(?:created|confirmed|saved)\b|\bbooking\s+(?:was\s+|has been\s+)?(?:successfully\s+)?confirmed\b|\b(?:reservation|booking)\s+(?:created|saved)\s+successfully\b/i.test(t)) return "success";
    return "response";
  }
  // Never infer a failed reservation from a timeout, HTTP code, generic error,
  // confirmation prompt, or missing acknowledgement. Retry only on a fresh,
  // booking-specific explicit rejection. Conflicting evidence is ambiguous.
  function assessBookingEvidence(records) {
    const usable=(Array.isArray(records)?records:[]).filter(x=>x&&typeof x.text==='string'&&x.text.trim()&&x.direct===true);
    const text=usable.map(x=>x.text).join('\n');
    const observed=(Array.isArray(records)?records:[]).filter(x=>typeof x?.text==='string').map(x=>x.text).join('\n');
    const success=/\b(?:reservation|booking)\s+(?:(?:was|has been|is)\s+)?(?:successfully\s+)?(?:created|confirmed|saved|completed)\b|\b(?:reservation|booking)\s+(?:created|saved|completed)\s+successfully\b/i;
    const pending=/\b(?:pending approval|requires approval|awaiting approval)\b/i;
    const failed=/\b(?:reservation|booking)\s+(?:(?:was|has been|is)\s+)?(?:not (?:created|confirmed|saved|made)|unsuccessful|failed|rejected|could not be (?:made|created|saved|completed)|cannot be (?:made|created|saved|completed))\b|\b(?:unable|failed) to (?:create|make|save|complete) (?:the |your |a )?(?:reservation|booking)\b|\b(?:could not|cannot) (?:create|make|save|complete) (?:the |your |a )?(?:reservation|booking)\b|\b(?:invalid|incorrect) (?:student (?:uid|id)|uid|contact (?:number|no\.?|phone)|phone number|number of (?:room )?users)\b|\b(?:reservation|booking)\s+(?:is\s+)?(?:unavailable|not allowed|not permitted)\b|\b(?:slot|room|time)\s+(?:is\s+)?(?:already booked|unavailable)\b|\b(?:reservation|booking)\s+conflict\b/i;
    const invalidFields=/\b(?:student (?:uid|id)(?: no\.?)?|uid|contact (?:number|no\.?|phone)|phone number|number of (?:room )?users)\s+(?:is |was )?(?:invalid|incorrect)\b|\b(?:please )?enter (?:a )?valid (?:student (?:uid|id)|uid|contact (?:number|no\.?|phone)|phone number)\b|\b(?:reservation|booking) (?:failed to (?:save|create|complete))\b/i;
    const terminal=/\b(?:already booked|already (?:have|made|created|reserved)|duplicate|conflict|unavailable|quota|limit exceeded|not allowed|not permitted|permission denied|too many|rate limit|blocked|forbidden)\b/i;
    const confirm=/\b(?:please confirm|requires? confirmation|pending confirmation|confirm (?:your|the) (?:reservation|booking)|check (?:your|the) (?:reservation|booking))\b/i;
    const ok=success.test(text),waiting=pending.test(text),no=failed.test(text)||invalidFields.test(text);
    if(no&&(success.test(observed)||pending.test(observed)||confirm.test(observed)))return {outcome:'unknown',retry:false};
    if(waiting)return {outcome:'pending',retry:false};
    if(ok)return {outcome:'success',retry:false};
    if(no)return {outcome:'rejected',retry:!terminal.test(observed)};
    return {outcome:'unknown',retry:false};
  }
  root.HKU = {BASE,ROOMS,FORM_OPEN_LEAD_MS,addDays,endDate,timingSettings,hkParts,hkStamp,timeValue,hkEpoch,reservationURL,parseReservationURL,validate,plan,classify,assessBookingEvidence};
  if (typeof module !== "undefined") module.exports = root.HKU;
})(typeof globalThis !== "undefined" ? globalThis : this);
