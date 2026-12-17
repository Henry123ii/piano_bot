/* Local timer worker. No network access, input, account details, or booking actions.
 * Keeps ordinary short delays independent of the hidden controller document's
 * timer queue. Browser/OS scheduling can still delay wake-ups.
 */
'use strict';
self.onmessage=({data})=>{
  if(!Number.isSafeInteger(data?.id)||!Number.isFinite(data?.ms)||data.ms<0||data.ms>10000)return;
  setTimeout(()=>self.postMessage({id:data.id}),data.ms);
};
