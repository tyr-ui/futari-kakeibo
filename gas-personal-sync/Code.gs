// GENERATED: node scripts/build-personal-mail-preview.mjs
function norm(s){return String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')}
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

function personalNoticeDraft(body){
 if(typeof body!=='string'||body.length>20000)throw Error('利用通知の文字を確認してください。');
 const lines=body.normalize('NFKC').split(/\r?\n/).map(l=>l.trim().replace(/^[◇◆■●・*]+\s*/,''));
 const values=re=>lines.flatMap(l=>{const m=l.match(re);return m?[m[1].trim()]:[]});
 const cards=values(/^(?:ご?利用カード|カード名)\s*:\s*(.+)$/),kinds=values(/^(?:ご?利用取引|取引区分)\s*:\s*(.*)$/);
 if(cards.length!==1||kinds.length!==1||!['買物','買い物','ショッピング'].includes(kinds[0])||lines.some(l=>/本人確認|認証コード|ワンタイムパスワード|利用取消|取引取消/.test(l)))throw Error('買物の利用通知を一意に確認できません。');
 const p=parseNotice(body,cards[0]);
 if(!p)throw Error('日付・店舗・利用金額を一意に確認できません。');
 return {date:p.date,store:p.store,amount:p.amount};
}
function plain(p){if(!p)return '';if(p.mimeType==='text/plain'&&p.body&&p.body.data)return Utilities.newBlob(Utilities.base64DecodeWebSafe(p.body.data)).getDataAsString('UTF-8');for(const child of p.parts||[]){const t=plain(child);if(t)return t}return ''}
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
const KEYS=['housing','food','daily','utilities','communication','dining','furniture','moving','transport','leisure','other','unknown'];
function hash(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>('0'+(x&255).toString(16)).slice(-2)).join('')}
function firestore(c,path,method,body,ok){const url='https://firestore.googleapis.com/v1/projects/'+c.project+'/databases/(default)/documents/'+path;const opt={method,headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opt.contentType='application/json';opt.payload=JSON.stringify(body)}const res=UrlFetchApp.fetch(url,opt),code=res.getResponseCode();if(!ok.includes(code))throw Error('Firestore HTTP '+code+'（IAM/API/無料枠を確認）');return {code,data:code===200?JSON.parse(res.getContentText()):null}}
function val(v){if(typeof v==='number')return {integerValue:String(v)};if(typeof v==='string')return {stringValue:v};if(v instanceof Date)return {timestampValue:v.toISOString()};return {mapValue:{fields:fields(v)}}}
function fields(o){return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,val(v)]))}

function personalSyncConfig(){
 const p=PropertiesService.getScriptProperties(),c={project:'futarikakeibo-f281b',personalAlias:mailbox(p.getProperty('PERSONAL_RECIPIENT')),uid:String(p.getProperty('OWNER_UID')||''),start:String(p.getProperty('START_DATE')||'')};
 if(!c.personalAlias||!(/^[A-Za-z0-9_-]{1,128}$/).test(c.uid)||!(/^20\d{2}-\d{2}-\d{2}$/).test(c.start))throw Error('個人用設定を確認してください。');
 const day=new Date(c.start+'T00:00:00Z');if(isNaN(day)||day.toISOString().slice(0,10)!==c.start)throw Error('開始日を確認してください。');
 if(mailbox(Gmail.Users.getProfile('me').emailAddress)!==c.personalAlias)throw Error('個人専用Gmailと実行アカウントが一致しません。');
 return c;
}
function dedicatedNoticeType(headers,c){
 if(!Array.isArray(headers)||mailbox(singleHeader(headers,'to'))!==c.personalAlias)return 'excluded';
 const from=mailbox(singleHeader(headers,'from')),subject=singleHeader(headers,'subject');
 if(!from||typeof subject!=='string'||/[\r\n]/.test(subject))return 'excluded';
 const s=subject.normalize('NFKC');
 if(/本人確認|認証|ワンタイム|パスワード|不正|利用確認|利用でき|取消|キャンセル|残高不足|利用制限/.test(s))return 'excluded';
 if(from==='smbc_kakunin@dn.smbc.co.jp')return 'bank-review';
 const domain=from.split('@')[1];
 if(!['vpass.ne.jp','contact.vpass.ne.jp'].includes(domain))return 'excluded';
 if(!/(?:ご?利用通知|ご?利用のお知らせ|ご?利用内容のお知らせ|ご?利用内容の通知)/.test(s))return 'excluded';
 return 'card';
}
function personalCursor(c){return 'PERSONAL_LAST_'+hash(JSON.stringify([c.uid,c.personalAlias,'dedicated-v2',c.start]))}
function personalMessageIds(c,last,limit){
 const now=Date.now(),start=Date.parse(c.start+'T00:00:00+09:00');
 if(!Number.isFinite(last)||last<0||last>now||start>now)throw Error('開始日または同期時刻を確認してください。');
 const after=Math.floor(Math.max(start,last?last-86400000:start)/1000),ids=[];let token;
 do{
  const page=Gmail.Users.Messages.list('me',{q:'after:'+after+' {from:vpass.ne.jp from:smbc_kakunin@dn.smbc.co.jp}',maxResults:100,pageToken:token});
  for(const m of page.messages||[]){if(ids.length===limit)return {ids,truncated:true};ids.push(m.id)}
  token=page.nextPageToken;
 }while(token);
 return {ids,truncated:false};
}
function personalCandidate(c,id){
 const meta=Gmail.Users.Messages.get('me',id,{format:'metadata',metadataHeaders:['To','From','Subject','Message-ID']});
 const type=dedicatedNoticeType(meta.payload?.headers||[],c);
 if(type!=='card')return {type};
 const full=Gmail.Users.Messages.get('me',id,{format:'full'}),headers=full.payload?.headers||[];
 if(dedicatedNoticeType(headers,c)!=='card')return {type:'excluded'};
 let candidate;try{candidate=personalNoticeDraft(plain(full.payload))}catch(_){return {type:'unsupported'}}
 if(candidate.date<c.start)return {type:'excluded'};
 const msgId=singleHeader(headers,'message-id');
 const key='personal_mail_'+hash(JSON.stringify([c.uid,c.personalAlias,typeof msgId==='string'&&msgId.trim()?msgId.trim():id]));
 return {type:'card',candidate,key};
}
function previewPersonalImport(){
 const c=personalSyncConfig(),page=personalMessageIds(c,0,100);
 const counts={checked:page.ids.length,candidates:0,bankReview:0,excluded:0,unsupported:0,truncated:page.truncated};
 for(const id of page.ids){const result=personalCandidate(c,id);if(result.type==='card')counts.candidates++;else if(result.type==='bank-review')counts.bankReview++;else if(result.type==='unsupported')counts.unsupported++;else counts.excluded++}
 console.log(JSON.stringify(counts));return counts;
}
function syncPersonalMail(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
  const c=personalSyncConfig(),p=PropertiesService.getScriptProperties();
  if(p.getProperty('ENABLE_PERSONAL_SYNC')!=='YES')throw Error('自動登録は無効です。');
  const member=firestore(c,'members/'+c.uid,'get',undefined,[200,404]);
  if(member.code!==200||member.data?.fields?.enabled?.booleanValue!==true)throw Error('本人UIDは有効なメンバーではありません。');
  const cursor=personalCursor(c),now=Date.now(),page=personalMessageIds(c,Number(p.getProperty(cursor)||0),500);
  if(page.truncated)throw Error('対象が500件超。開始日を確認してください。');
  const counts={checked:page.ids.length,added:0,duplicate:0,excluded:0,bankReview:0,unsupported:0};
  for(const id of page.ids){
   const result=personalCandidate(c,id);
   if(result.type==='bank-review'){counts.bankReview++;continue}
   if(result.type==='unsupported'){counts.unsupported++;continue}
   if(result.type!=='card'){counts.excluded++;continue}
   const stamp=new Date(),v=result.candidate;
   const parts=Object.fromEntries(KEYS.map(k=>[k,k==='unknown'?v.amount:0]));
   const entry={...v,parts,source:'mail',status:'pending',note:'個人カード利用通知（正式明細で要確認）',kind:'expense',paymentMethod:'card',ownerUid:c.uid,visibility:'private',createdBy:'importer',updatedBy:'importer',createdAt:stamp,updatedAt:stamp};
   const saved=firestore(c,'personalTransactions?documentId='+result.key,'post',{fields:fields(entry)},[200,409]);
   if(saved.code===200)counts.added++;else counts.duplicate++;
  }
  p.setProperty(cursor,String(now));console.log(JSON.stringify(counts));return counts;
 }finally{lock.releaseLock()}
}
function installPersonalTrigger(){
 const c=personalSyncConfig(),p=PropertiesService.getScriptProperties();
 if(p.getProperty('ENABLE_PERSONAL_SYNC')!=='YES'||!p.getProperty(personalCursor(c)))throw Error('先に手動同期を確認してください。');
 stopPersonalTrigger();ScriptApp.newTrigger('syncPersonalMail').timeBased().everyMinutes(30).create();
}
function stopPersonalTrigger(){stopCombinedMailTrigger('syncPersonalMail')}

// Bank notifications are evidence of a notice, not ledger transactions.
function bankNoticeKind(headers,alias){
 if(!Array.isArray(headers)||mailbox(singleHeader(headers,'to'))!==alias)return 'excluded';
 const from=mailbox(singleHeader(headers,'from')),subject=singleHeader(headers,'subject');
 if(typeof subject!=='string'||/[\r\n]/.test(subject))return 'excluded';
 const s=subject.normalize('NFKC').trim().replace(/^(?:【三井住友銀行】|〖三井住友銀行〗|\[三井住友銀行\])\s*/,'');
 if(from==='smbc_service@dn.smbc.co.jp')return s==='振込受付完了のお知らせ'?'transferReceipt':'excluded';
 if(from!=='smbc_kakunin@dn.smbc.co.jp')return 'excluded';
 if(/認証|ワンタイム|パスワード|本人確認|不正/.test(s))return 'excluded';
 const types={'振込入金のお知らせ':'incoming','口座出金通知のお知らせ':'outgoing','口座引き落としの事前お知らせ':'debitPlanned','口座引き落とし未済のお知らせ':'debitFailed'};
 return Object.prototype.hasOwnProperty.call(types,s)?types[s]:'unknown';
}
function bankNoticeDetails(kind,body){
 if(!['incoming','outgoing','debitPlanned','debitFailed'].includes(kind)||typeof body!=='string'||body.length>20000)return null;
 const lines=body.normalize('NFKC').split(/\r?\n/).map(s=>s.trim());
 if(lines.some(s=>/認証コード|ワンタイムパスワード|本人確認コード/.test(s)))return null;
 const values=key=>lines.flatMap(line=>{const m=line.match(new RegExp('^'+key+'\\s*:\\s*(.+)$'));return m?[m[1].trim()]:[]});
 const keys={incoming:['入金日','金額'],outgoing:['出金日','出金額'],debitPlanned:['口座引落予定日','引落金額'],debitFailed:['口座引落日','引落金額']}[kind];
 const dates=values(keys[0]),amounts=values(keys[1]);
 if(dates.length!==1||!amounts.length||amounts.length>100||(['incoming','outgoing'].includes(kind)&&amounts.length!==1))return null;
 const m=dates[0].match(/^(20\d{2})年(\d{1,2})月(\d{1,2})日$/);
 if(!m)return null;
 const date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),dt=new Date(date+'T00:00:00Z');
 if(isNaN(dt)||dt.toISOString().slice(0,10)!==date)return null;
 const parsed=amounts.map(s=>{const a=s.match(/^(\d{1,3}(?:,\d{3})+|\d+)\s*円$/);return a?Number(a[1].replace(/,/g,'')):NaN});
 if(parsed.some(n=>!Number.isSafeInteger(n)||n<=0||n>100000000))return null;
 // Never return account numbers, names, message text, or a suggested ledger kind.
 return {kind,date,amounts:parsed};
}
function previewBankNoticesForMailbox(alias,start){
 if(!alias||mailbox(Gmail.Users.getProfile('me').emailAddress)!==alias)throw Error('専用Gmailを確認してください。');
 const ms=Date.parse(start+'T00:00:00+09:00');
 if(!Number.isFinite(ms)||ms>Date.now())throw Error('開始日を確認してください。');
 const counts={checked:0,incoming:0,outgoing:0,debitPlanned:0,debitFailed:0,transferReceipt:0,unknown:0,excluded:0,detailsAvailable:0,detailsMissing:0,truncated:false};
 let token;
 do{
  const page=Gmail.Users.Messages.list('me',{q:'after:'+Math.floor(ms/1000)+' {from:smbc_kakunin@dn.smbc.co.jp from:smbc_service@dn.smbc.co.jp}',maxResults:100,pageToken:token});
  for(const item of page.messages||[]){
   if(counts.checked>=100){counts.truncated=true;break}
   counts.checked++;
   const meta=Gmail.Users.Messages.get('me',item.id,{format:'metadata',metadataHeaders:['To','From','Subject']});
   const kind=bankNoticeKind(meta.payload?.headers||[],alias);
   if(kind==='excluded'||kind==='unknown'||kind==='transferReceipt'){counts[kind]++;continue}
   const full=Gmail.Users.Messages.get('me',item.id,{format:'full'});
   if(bankNoticeKind(full.payload?.headers||[],alias)!==kind){counts.excluded++;continue}
   counts[kind]++;
   const detail=bankNoticeDetails(kind,plain(full.payload));
   if(detail&&detail.date>=start)counts.detailsAvailable++;else counts.detailsMissing++;
  }
  token=page.nextPageToken;
  if(counts.checked>=100&&token)counts.truncated=true;
 }while(token&&!counts.truncated);
 // Count only, never log individual dates, amounts or bank account details.
 console.log(JSON.stringify(counts));return counts;
}

/** Separate bank queue; never writes transactions or advances a card cursor. */
function syncBankCandidatesForMailbox(c,scope,alias){
 if(c.project!=='futarikakeibo-f281b'||!['shared','personal'].includes(scope)||!alias||mailbox(Gmail.Users.getProfile('me').emailAddress)!==alias)throw Error('専用Gmailを確認してください。');
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('同期中です。');
 try{
  const p=PropertiesService.getScriptProperties();
  if(scope==='personal'){
   if(p.getProperty('ENABLE_PERSONAL_SYNC')!=='YES'||!/^[A-Za-z0-9_-]{1,128}$/.test(c.uid||''))throw Error('個人同期は無効です。');
   const member=firestore(c,'members/'+c.uid,'get',undefined,[200,404]);
   if(member.code!==200||member.data?.fields?.enabled?.booleanValue!==true)throw Error('本人UIDは有効なメンバーではありません。');
  }
  const start=Date.parse(c.start+'T00:00:00+09:00'),now=Date.now();
  const cursor=bankCursorKey(c,scope,alias);
  const last=Number(p.getProperty(cursor)||0);
  if(!Number.isFinite(start)||start>now||!Number.isFinite(last)||last<0||last>now)throw Error('開始日または同期時刻を確認してください。');
  const after=Math.floor(Math.max(start,last?last-86400000:start)/1000),ids=[];
  let token;
  do{
   const page=Gmail.Users.Messages.list('me',{q:'after:'+after+' {from:smbc_kakunin@dn.smbc.co.jp from:smbc_service@dn.smbc.co.jp}',maxResults:100,pageToken:token});
   for(const item of page.messages||[]){if(ids.length>=500)throw Error('銀行通知が500件超。開始日を確認してください。');ids.push(item.id)}
   token=page.nextPageToken;
  }while(token);
  const counts={checked:ids.length,added:0,duplicate:0,excluded:0,missingDetails:0,receipt:0},pending=[];
  for(const id of ids){
   const meta=Gmail.Users.Messages.get('me',id,{format:'metadata',metadataHeaders:['To','From','Subject','Message-ID']});
   const kind=bankNoticeKind(meta.payload?.headers||[],alias);
   if(kind==='transferReceipt'){counts.receipt++;continue}
   if(!['incoming','outgoing','debitPlanned','debitFailed'].includes(kind)){counts.excluded++;continue}
   const full=Gmail.Users.Messages.get('me',id,{format:'full'}),headers=full.payload?.headers||[];
   if(bankNoticeKind(headers,alias)!==kind){counts.excluded++;continue}
   const detail=bankNoticeDetails(kind,plain(full.payload));
   if(!detail){counts.missingDetails++;continue}
   if(detail.date<c.start){counts.excluded++;continue}
   const msgId=singleHeader(headers,'message-id'),identity=typeof msgId==='string'&&msgId.trim()?msgId.trim():id;
   for(let i=0;i<detail.amounts.length;i++){
    if(pending.length>=500)throw Error('銀行確認候補が500件超。開始日を確認してください。');
    const key='bank_'+hash(JSON.stringify([scope,alias,scope==='personal'?c.uid:'',identity,i]));
    const data={kind,date:detail.date,amount:detail.amounts[i],scope,review:'unreviewed',createdAt:new Date(),...(scope==='personal'?{ownerUid:c.uid}:{})};
    pending.push({key,data});
   }
  }
  const path=scope==='personal'?'personalSettings/'+c.uid+'/bankCandidates':'bankCandidates';
  for(const item of pending){
   const result=firestore(c,path+'?documentId='+item.key,'post',{fields:fields(item.data)},[200,409]);
   if(result.code===200)counts.added++;else counts.duplicate++;
  }
  p.setProperty(cursor,String(now));console.log(JSON.stringify(counts));return counts;
 }finally{lock.releaseLock()}
}

function bankCursorKey(c,scope,alias){return 'BANK_LAST_'+hash(JSON.stringify([scope,alias,scope==='personal'?c.uid:'',c.start,'v1']))}
function runCombinedMail(card,bank){
 const result={card:'failed',bank:'failed'};
 try{if(card()!==undefined)result.card='ok'}catch(_){}
 try{if(bank()!==undefined)result.bank='ok'}catch(_){}
 console.log(JSON.stringify(result));
 if(result.card!=='ok'||result.bank!=='ok')throw Error('メール同期の一部に失敗しました。カード・銀行の各手動同期で原因を確認してください。');
 return result;
}
function installCombinedMailTrigger(cardKey,bankKey,legacy){
 const p=PropertiesService.getScriptProperties(),now=Date.now();
 for(const key of [cardKey,bankKey]){
  const value=Number(p.getProperty(key)||0);
  if(!Number.isFinite(value)||value<=0||value>now)throw Error('先にカード・銀行の両方の手動同期と結果を確認してください。');
 }
 const triggers=ScriptApp.getProjectTriggers().filter(t=>['syncAllMail',legacy].includes(t.getHandlerFunction()));
 if(triggers.length===1&&triggers[0].getHandlerFunction()==='syncAllMail')return 'already-installed';
 if(triggers.length)throw Error('先に旧同期トリガーを停止してください。');
 ScriptApp.newTrigger('syncAllMail').timeBased().everyMinutes(30).create();
 return 'installed';
}
function stopCombinedMailTrigger(legacy){
 for(const t of ScriptApp.getProjectTriggers())if(['syncAllMail',legacy].includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);
}

function previewBankNotices(){const c=personalSyncConfig();return previewBankNoticesForMailbox(c.personalAlias,c.start)}

function syncBankCandidates(){const c=personalSyncConfig();return syncBankCandidatesForMailbox(c,'personal',c.personalAlias)}

function syncAllMail(){const c=personalSyncConfig();if(PropertiesService.getScriptProperties().getProperty('ENABLE_PERSONAL_SYNC')!=='YES')throw Error('個人同期は無効です。');return runCombinedMail(syncPersonalMail,syncBankCandidates)}
function installCombinedTrigger(){const c=personalSyncConfig();if(PropertiesService.getScriptProperties().getProperty('ENABLE_PERSONAL_SYNC')!=='YES')throw Error('個人同期は無効です。');return installCombinedMailTrigger(personalCursor(c),bankCursorKey(c,'personal',c.personalAlias),'syncPersonalMail')}
function stopCombinedTrigger(){stopCombinedMailTrigger('syncPersonalMail')}
