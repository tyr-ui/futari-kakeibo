// GENERATED: node scripts/build-personal-mail-preview.mjs
function norm(s){return String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')}
function plain(p){if(!p)return '';if(p.mimeType==='text/plain'&&p.body&&p.body.data)return Utilities.newBlob(Utilities.base64DecodeWebSafe(p.body.data)).getDataAsString('UTF-8');for(const child of p.parts||[]){const t=plain(child);if(t)return t}return ''}
function parseNotice(text,cardText){
 const lines=String(text||'').normalize('NFKC').split(/\r?\n/).map(l=>l.trim().replace(/^[◇◆■●・*]+\s*/,''));
 function get(re){const a=lines.map(l=>l.match(re)).filter(Boolean).map(m=>m[1].trim());return a.length===1?a[0]:null}
 const card=get(/^(?:ご?利用カード|カード名)\s*:\s*(.+)$/);if(!card||!norm(card).includes(norm(cardText)))return null;
 const date=get(/^(?:ご?利用日(?:時)?|ご?利用年月日)\s*:\s*(.+)$/),store=get(/^(?:ご?利用先(?:店名)?|ご?利用店名|加盟店名)\s*:\s*(.+)$/),amount=get(/^(?:ご?利用金額|お?支払[い]?金額)\s*:\s*(.+)$/),kind=get(/^(?:ご?利用取引|取引区分)\s*:\s*(.+)$/);
 if(kind&&!/^(買物|買い物|ショッピング)$/.test(kind))return null;
 if(!date||!store||store.length>120||!amount)return null;
 const d=date.match(/^(20\d{2})[\/年.\-](\d{1,2})[\/月.\-](\d{1,2})(?:日)?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/),a=amount.match(/^(?:¥\s*)?(\d{1,3}(?:,\d{3})+|\d+)\s*円?$/);if(!d||!a)return null;
 const day=d[1]+'-'+d[2].padStart(2,'0')+'-'+d[3].padStart(2,'0'),dt=new Date(day+'T00:00:00Z'),n=Number(a[1].replace(/,/g,''));if(isNaN(dt)||dt.toISOString().slice(0,10)!==day||!Number.isInteger(n)||n<=0||n>100000000)return null;
 return {date:day,store,amount:n};
}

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
function classifyPersonalMail(headers,{personalAlias,sharedAliases=[],allowedSenders=[],subjectText,expectedCard}={},parsedCard){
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
function previewPersonalNotice(headers,body,config,parseNotice){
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


// Read-only preview in the owner's dedicated Gmail. No database or trigger.
function personalPreviewConfig(){
 const p=PropertiesService.getScriptProperties();
 const get=k=>String(p.getProperty(k)||'').trim();
 return {personalAlias:get('PERSONAL_RECIPIENT'),sharedAliases:get('SHARED_RECIPIENTS').split(',').map(s=>s.trim()).filter(Boolean),
  allowedSenders:get('ALLOWED_SENDERS').split(',').map(s=>s.trim()).filter(Boolean),subjectText:get('SUBJECT_TEXT'),expectedCard:get('CARD_TEXT')};
}
function previewPersonalImport(){
 const config=personalPreviewConfig();
 if(classifyPersonalMail([],config,null)==='invalid-config')throw Error('個人用の必須プロパティを確認してください。');
 const counts={checked:0,candidates:0,excluded:0,unsupported:0,truncated:false};
 try{
  const page=Gmail.Users.Messages.list('me',{q:'label:personal-card newer_than:30d',maxResults:30});
  counts.truncated=Boolean(page.nextPageToken);
  for(const item of (page.messages||[]).slice(0,30)){
   counts.checked++;
   // Check envelope before asking for the body. Parsed card is validated again below.
   const meta=Gmail.Users.Messages.get('me',item.id,{format:'metadata',metadataHeaders:['To','From','Subject']});
   const check=classifyPersonalMail(meta.payload?.headers||[],config,config.expectedCard);
   if(check!=='personal-preview'){counts.excluded++;continue}
   const message=Gmail.Users.Messages.get('me',item.id,{format:'full'});
   const result=previewPersonalNotice(message.payload?.headers||[],plain(message.payload),config,parseNotice);
   if(result.status==='personal-preview')counts.candidates++;
   else if(result.status==='unsupported-notice'||result.status==='card-mismatch')counts.unsupported++;
   else counts.excluded++;
  }
 }catch(_){throw Error('個人メールの確認に失敗しました。Gmailの認可・ラベル・設定を確認してください。')}
 // No email addresses, subject, raw mail, amounts, or message IDs in logs.
 console.log(JSON.stringify(counts));
 return counts;
}
const KEYS=['housing','food','daily','utilities','communication','dining','furniture','moving','transport','leisure','other','unknown'];
function hash(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>('0'+(x&255).toString(16)).slice(-2)).join('')}
function firestore(c,path,method,body,ok){const url='https://firestore.googleapis.com/v1/projects/'+c.project+'/databases/(default)/documents/'+path;const opt={method,headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opt.contentType='application/json';opt.payload=JSON.stringify(body)}const res=UrlFetchApp.fetch(url,opt),code=res.getResponseCode();if(!ok.includes(code))throw Error('Firestore HTTP '+code+'（IAM/API/無料枠を確認）');return {code,data:code===200?JSON.parse(res.getContentText()):null}}
function val(v){if(typeof v==='number')return {integerValue:String(v)};if(typeof v==='string')return {stringValue:v};if(v instanceof Date)return {timestampValue:v.toISOString()};return {mapValue:{fields:fields(v)}}}
function fields(o){return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,val(v)]))}

function personalSyncConfig(){
 const p=PropertiesService.getScriptProperties(),c={...personalPreviewConfig(),project:'futarikakeibo-f281b',uid:String(p.getProperty('OWNER_UID')||''),start:String(p.getProperty('START_DATE')||'')};
 if(classifyPersonalMail([],c,null)==='invalid-config'||!(/^[A-Za-z0-9_-]{1,128}$/).test(c.uid)||!(/^20\d{2}-\d{2}-\d{2}$/).test(c.start))throw Error('個人用設定を確認してください。');
 const day=new Date(c.start+'T00:00:00Z');if(isNaN(day)||day.toISOString().slice(0,10)!==c.start)throw Error('開始日を確認してください。');
 if(mailbox(Gmail.Users.getProfile('me').emailAddress)!==mailbox(c.personalAlias))throw Error('個人専用Gmailと実行アカウントが一致しません。');
 return c;
}
function syncPersonalMail(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
  const c=personalSyncConfig(),p=PropertiesService.getScriptProperties();
  if(p.getProperty('ENABLE_PERSONAL_SYNC')!=='YES')throw Error('自動登録は無効です。');
  const member=firestore(c,'members/'+c.uid,'get',undefined,[200,404]);
  if(member.code!==200||member.data?.fields?.enabled?.booleanValue!==true)throw Error('本人UIDは有効なメンバーではありません。');
  const identity=hash(JSON.stringify([c.uid,mailbox(c.personalAlias),c.sharedAliases,c.allowedSenders,c.subjectText,c.expectedCard,c.start]));
  const cursor='PERSONAL_LAST_'+identity,now=Date.now(),start=Date.parse(c.start+'T00:00:00+09:00'),last=Number(p.getProperty(cursor)||0);
  if(!Number.isFinite(last)||last<0||last>now||start>now)throw Error('開始日または同期時刻を確認してください。');
  const after=Math.floor(Math.max(start,last?last-86400000:start)/1000);
  const ids=[];let token;
  do{
   const page=Gmail.Users.Messages.list('me',{q:'label:personal-card after:'+after,maxResults:100,pageToken:token});
   for(const m of page.messages||[]){ids.push(m.id);if(ids.length>500)throw Error('対象が500件超。開始日を確認してください。')}
   token=page.nextPageToken;
  }while(token);
  const counts={checked:ids.length,added:0,duplicate:0,excluded:0};
  for(const id of ids){
   const meta=Gmail.Users.Messages.get('me',id,{format:'metadata',metadataHeaders:['To','From','Subject','Message-ID']});
   if(classifyPersonalMail(meta.payload?.headers||[],c,c.expectedCard)!=='personal-preview'){counts.excluded++;continue}
   const full=Gmail.Users.Messages.get('me',id,{format:'full'});
   const result=previewPersonalNotice(full.payload?.headers||[],plain(full.payload),c,parseNotice);
   if(result.status!=='personal-preview'||result.candidate.date<c.start){counts.excluded++;continue}
   const msgId=singleHeader(full.payload.headers,'message-id');
   const key='personal_mail_'+hash(JSON.stringify([c.uid,mailbox(c.personalAlias),typeof msgId==='string'&&msgId.trim()?msgId.trim():id]));
   const stamp=new Date(),v=result.candidate;
   const parts=Object.fromEntries(KEYS.map(k=>[k,k==='unknown'?v.amount:0]));
   const entry={...v,parts,source:'mail',status:'pending',note:'個人カード利用通知（正式明細で要確認）',kind:'expense',paymentMethod:'card',ownerUid:c.uid,visibility:'private',createdBy:'importer',updatedBy:'importer',createdAt:stamp,updatedAt:stamp};
   const saved=firestore(c,'personalTransactions?documentId='+key,'post',{fields:fields(entry)},[200,409]);
   if(saved.code===200)counts.added++;else counts.duplicate++;
  }
  p.setProperty(cursor,String(now));console.log(JSON.stringify(counts));return counts;
 }finally{lock.releaseLock()}
}
function installPersonalTrigger(){
 const c=personalSyncConfig(),p=PropertiesService.getScriptProperties();
 const identity=hash(JSON.stringify([c.uid,mailbox(c.personalAlias),c.sharedAliases,c.allowedSenders,c.subjectText,c.expectedCard,c.start]));
 if(p.getProperty('ENABLE_PERSONAL_SYNC')!=='YES'||!p.getProperty('PERSONAL_LAST_'+identity))throw Error('先に手動同期を確認してください。');
 stopPersonalTrigger();ScriptApp.newTrigger('syncPersonalMail').timeBased().everyMinutes(30).create();
}
function stopPersonalTrigger(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='syncPersonalMail')ScriptApp.deleteTrigger(t)}
