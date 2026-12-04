// Offline experiment, not loaded by the application or deployed GAS.
// A visible original To header is a routing hint, never authentication.
const addr=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
function mailbox(value){
 if(typeof value!=='string'||/[\r\n]/.test(value))return null;
 const s=value.trim();
 const m=/^(?:[^<>,]*?)<([^<>,]+)>$/.exec(s);
 const email=(m?m[1]:s).trim().toLowerCase();
 return addr.test(email)?email:null;
}
function singleHeader(headers,name){
 const found=headers.filter(h=>typeof h?.name==='string'&&h.name.toLowerCase()===name);
 return found.length===1?found[0].value:null;
}
export function classifyPersonalMail(headers,{personalAlias,sharedAliases=[],allowedSenders=[],subjectText,expectedCard}={},parsedCard){
 const alias=mailbox(personalAlias),shared=sharedAliases.map(mailbox),senders=allowedSenders.map(mailbox);
 if(!alias||!shared.length||shared.some(a=>!a||a===alias)||!senders.length||senders.some(a=>!a)||!subjectText?.trim()||!expectedCard?.trim())return 'invalid-config';
 if(!Array.isArray(headers))return 'unverified';
 const to=mailbox(singleHeader(headers,'to')),from=mailbox(singleHeader(headers,'from'));
 if(!to||!from)return 'unverified';
 if(shared.includes(to))return 'shared-excluded';
 if(to!==alias)return 'recipient-mismatch';
 if(!senders.includes(from))return 'sender-mismatch';
 const subject=singleHeader(headers,'subject');
 if(typeof subject!=='string'||!subject.includes(subjectText))return 'subject-mismatch';
 // Require an already parsed, unambiguous exact card identity; never route
 // based on an alias alone or a substring shared by both cards.
 if(typeof parsedCard!=='string'||parsedCard!==expectedCard)return 'card-mismatch';
 return 'personal-preview';
}
