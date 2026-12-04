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
 if(typeof subject!=='string'||subject!==subjectText)return 'subject-mismatch';
 // Require an already parsed, unambiguous exact card identity; never route
 // based on an alias alone or a substring shared by both cards.
 if(typeof parsedCard!=='string'||parsedCard!==expectedCard)return 'card-mismatch';
 return 'personal-preview';
}

/** Use the existing notification parser, not a second amount/date parser.
 * The returned candidate is transient and is never a saved transaction. */
export function previewPersonalNotice(headers,body,config,parseNotice){
 if(typeof body!=='string'||body.length>20000||typeof parseNotice!=='function')return {status:'unverified'};
 const lines=body.normalize('NFKC').split(/\r?\n/).map(l=>l.trim().replace(/^[◇◆■●・*]+\s*/,''));
 const values=re=>lines.flatMap(l=>{const m=l.match(re);return m?[m[1].trim()]:[]});
 const cards=values(/^(?:ご?利用カード|カード名)\s*:\s*(.+)$/);
 const status=classifyPersonalMail(headers,config,cards.length===1?cards[0]:null);
 if(status!=='personal-preview')return {status};
 const kinds=values(/^(?:ご?利用取引|取引区分)\s*:\s*(.*)$/);
 if(kinds.length!==1||!['買物','買い物','ショッピング'].includes(kinds[0]))return {status:'unsupported-notice'};
 // Never interpret authentication, one-time-code or cancellation notices as purchases.
 if(lines.some(l=>/本人確認|認証コード|ワンタイムパスワード|利用取消|取引取消/.test(l)))return {status:'unsupported-notice'};
 const parsed=parseNotice(body,config.expectedCard);
 if(!parsed)return {status:'unsupported-notice'};
 return {status:'personal-preview',candidate:{date:parsed.date,store:parsed.store,amount:parsed.amount}};
}
