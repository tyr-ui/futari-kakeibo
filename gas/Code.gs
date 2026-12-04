// 家計専用 Gmail の所有者のみ実行。銀行の認証情報・メール本文は保存しない。
// スクリプト プロパティ: PROJECT_ID, MAIL_QUERY, ALLOWED_SENDERS, SUBJECT_TEXT, CARD_TEXT, START_DATE
const KEYS=['housing','food','daily','utilities','communication','dining','furniture','moving','transport','leisure','other','unknown'];
function norm(s){return String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')}
function hash(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>('0'+(x&255).toString(16)).slice(-2)).join('')}
function header(m,k){return ((m.payload.headers||[]).find(h=>h.name.toLowerCase()===k.toLowerCase())||{}).value||''}
function address(s){const m=s.match(/<([^<>]+)>\s*$/);return (m?m[1]:s).trim().toLowerCase()}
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
function config(){const p=PropertiesService.getScriptProperties(),c={project:p.getProperty('PROJECT_ID'),query:p.getProperty('MAIL_QUERY'),senders:(p.getProperty('ALLOWED_SENDERS')||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean),subject:p.getProperty('SUBJECT_TEXT'),card:p.getProperty('CARD_TEXT'),start:p.getProperty('START_DATE')};const dedicated=p.getProperty('SHARED_RECIPIENT');if(dedicated){c.sharedAlias=mailbox(dedicated);if(!c.sharedAlias||mailbox(Gmail.Users.getProfile('me').emailAddress)!==c.sharedAlias)throw Error('共用専用Gmailを確認してください');c.project='futarikakeibo-f281b';c.query='{from:vpass.ne.jp from:smbc_kakunin@dn.smbc.co.jp}';c.senders=['dedicated'];c.subject='dedicated';c.card='dedicated'}if(!c.project||!/^[-a-z0-9]+$/.test(c.project)||!c.query||!c.senders.length||!c.subject||!c.card||!/^20\d{2}-\d{2}-\d{2}$/.test(c.start||''))throw Error('必須スクリプト プロパティを設定してください');const day=new Date(c.start+'T00:00:00Z');if(isNaN(day)||day.toISOString().slice(0,10)!==c.start)throw Error('開始日を確認してください');return c}
function firestore(c,path,method,body,ok){const url='https://firestore.googleapis.com/v1/projects/'+c.project+'/databases/(default)/documents/'+path;const opt={method,headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opt.contentType='application/json';opt.payload=JSON.stringify(body)}const res=UrlFetchApp.fetch(url,opt),code=res.getResponseCode();if(!ok.includes(code))throw Error('Firestore HTTP '+code+'（IAM/API/無料枠を確認）');return {code,data:code===200?JSON.parse(res.getContentText()):null}}
function val(v){if(typeof v==='number')return {integerValue:String(v)};if(typeof v==='string')return {stringValue:v};if(v instanceof Date)return {timestampValue:v.toISOString()};return {mapValue:{fields:fields(v)}}}
function fields(o){return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,val(v)]))}
function lookup(c,store){const r=firestore(c,'merchantRules/'+hash(norm(store)),'get',undefined,[200,404]);const k=r.data?.fields?.category?.stringValue;if(KEYS.includes(k))return k;const s=norm(store);if(/家賃|賃貸管理/.test(s))return 'housing';if(/電力|東京ガス|水道局/.test(s))return 'utilities';if(/ニトリ|ikea/.test(s))return 'furniture';if(/マクドナルド|すき家|松屋|吉野家|サイゼリヤ/.test(s))return 'dining';return 'unknown'}
function status(c,msg,success){const now=new Date().toISOString();const data={message:msg,lastRun:now};if(success)data.lastSuccess=now;const mask=Object.keys(data).map(k=>'updateMask.fieldPaths='+k).join('&');firestore(c,'sync/status?'+mask,'patch',{fields:fields(data)},[200]);}
function sharedNoticeType(m,c){if(c.sharedAlias)return sharedDedicatedNoticeType(m.payload?.headers||[],c);return c.senders.includes(address(header(m,'From')))&&norm(header(m,'Subject')).includes(norm(c.subject))?'card':'excluded'}
function sharedCardCursor(c){return c.sharedAlias?'SHARED_LAST_'+hash(JSON.stringify([c.sharedAlias,c.start,'dedicated-v1'])):'LAST_SUCCESS_MS'}
function runImport(dryRun){const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;let c;try{c=config();const p=PropertiesService.getScriptProperties(),now=Date.now(),start=Date.parse(c.start+'T00:00:00+09:00'),cursor=sharedCardCursor(c),last=Number(p.getProperty(cursor)||0),after=Math.floor(Math.max(start,last?last-24*3600000:start)/1000);if(!Number.isFinite(last)||last<0||last>now||start>now)throw Error('開始日または同期時刻を確認してください');let token,added=0,skip=0,unknown=0,bankReview=0;const messages=[];do{const page=Gmail.Users.Messages.list('me',{q:'('+c.query+') after:'+after,maxResults:100,pageToken:token});for(const x of page.messages||[]){if(messages.length>=500)throw Error('対象が500件超。開始日を絞って再実行してください');messages.push(x)}token=page.nextPageToken}while(token);for(const x of messages){const meta=Gmail.Users.Messages.get('me',x.id,{format:'metadata',metadataHeaders:['From','Subject','To']});const type=sharedNoticeType(meta,c);if(type==='bank-review'){bankReview++;continue}if(type!=='card'){skip++;continue}const m=Gmail.Users.Messages.get('me',x.id,{format:'full'});if(sharedNoticeType(m,c)!=='card'){skip++;continue}const id='mail_'+hash(header(m,'Message-ID').trim()||m.id);if(!dryRun&&firestore(c,'transactions/'+id,'get',undefined,[200,404]).code===200){skip++;continue}let t;try{t=c.sharedAlias?sharedNoticeDraft(plain(m.payload)):parseNotice(plain(m.payload),c.card)}catch(_){t=null}if(!t||t.date<c.start){unknown++;continue}if(dryRun){added++;continue}const cat=lookup(c,t.store),parts=Object.fromEntries(KEYS.map(k=>[k,k===cat?t.amount:0])),stamp=new Date();const doc={...t,parts,source:'mail',status:'pending',note:'利用通知（正式明細で要確認）',createdBy:'importer',updatedBy:'importer',createdAt:stamp,updatedAt:stamp};const result=firestore(c,'transactions?documentId='+id,'post',{fields:fields(doc)},[200,409]);if(result.code===200)added++;else skip++}const msg=(dryRun?'テスト: 登録候補 ':'新規 ')+added+'件／スキップ '+skip+'件／解析対象外 '+unknown+'件'+(c.sharedAlias?'／銀行確認候補 '+bankReview+'件':'');console.log(msg);if(!dryRun){status(c,msg,true);p.setProperty(cursor,String(now))}return msg}catch(e){if(c&&!dryRun)try{status(c,'同期失敗（Apps Scriptの実行履歴を確認）',false)}catch(_){}throw e}finally{lock.releaseLock()}}
function previewImport(){return runImport(true)}
function syncMail(){return runImport(false)}
function installTrigger(){const c=config();if(c.sharedAlias)throw Error('専用Gmail方式ではinstallCombinedTriggerを使ってください。');syncMail();for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='syncMail')ScriptApp.deleteTrigger(t);ScriptApp.newTrigger('syncMail').timeBased().everyMinutes(30).create()}
function stopTrigger(){stopCombinedMailTrigger('syncMail')}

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
function sharedDedicatedNoticeType(headers,c){
 if(!Array.isArray(headers)||mailbox(singleHeader(headers,'to'))!==c.sharedAlias)return 'excluded';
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
function sharedNoticeDraft(body){
 if(typeof body!=='string'||body.length>20000)throw Error('利用通知の文字を確認してください。');
 const lines=body.normalize('NFKC').split(/\r?\n/).map(l=>l.trim().replace(/^[◇◆■●・*]+\s*/,''));
 const values=re=>lines.flatMap(l=>{const m=l.match(re);return m?[m[1].trim()]:[]});
 const cards=values(/^(?:ご?利用カード|カード名)\s*:\s*(.+)$/),kinds=values(/^(?:ご?利用取引|取引区分)\s*:\s*(.*)$/);
 if(cards.length!==1||kinds.length!==1||!['買物','買い物','ショッピング'].includes(kinds[0])||lines.some(l=>/本人確認|認証コード|ワンタイムパスワード|利用取消|取引取消/.test(l)))throw Error('買物の利用通知を一意に確認できません。');
 const p=parseNotice(body,cards[0]);
 if(!p)throw Error('日付・店舗・利用金額を一意に確認できません。');
 return {date:p.date,store:p.store,amount:p.amount};
}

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

function previewBankNotices(){const c=config();if(!c.sharedAlias)throw Error('共用専用Gmailを設定してください。');return previewBankNoticesForMailbox(c.sharedAlias,c.start)}

function syncBankCandidates(){const c=config();if(!c.sharedAlias)throw Error('共用専用Gmailを設定してください。');return syncBankCandidatesForMailbox(c,'shared',c.sharedAlias)}

function syncAllMail(){const c=config();if(!c.sharedAlias)throw Error('共用専用Gmailを設定してください。');return runCombinedMail(syncMail,syncBankCandidates)}
function installCombinedTrigger(){const c=config();if(!c.sharedAlias)throw Error('共用専用Gmailを設定してください。');return installCombinedMailTrigger(sharedCardCursor(c),bankCursorKey(c,'shared',c.sharedAlias),'syncMail')}
function stopCombinedTrigger(){stopCombinedMailTrigger('syncMail')}
