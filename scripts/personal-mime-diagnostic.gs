// Optional read-only diagnostic for the existing personal importer (#122).
// Paste into the personal project only. Never logs message contents or IDs.
function diagnosePersonalMime(){
 const c=personalSyncConfig(),page=personalMessageIds(c,0,100);
 const counts={checked:page.ids.length,ambiguous:0,multiplePlain:0,multipleHtml:0,plainExternal:0,htmlExternal:0,plainOversize:0,htmlOversize:0,structureLimit:0,invalidData:0,plainDecodable:0,plainParsable:0,plainAgreement:0,truncated:page.truncated};
 for(const id of page.ids){
  const meta=Gmail.Users.Messages.get('me',id,{format:'metadata',metadataHeaders:['To','From','Subject']});
  if(dedicatedNoticeType(meta.payload?.headers||[],c)!=='card')continue;
  const full=Gmail.Users.Messages.get('me',id,{format:'full'}),headers=full.payload?.headers||[];
  if(dedicatedNoticeType(headers,c)!=='card')continue;
  let result;try{result=personalCardBody(full.payload,headers)}catch(_){continue}
  if(result.reason!=='ambiguous')continue;
  counts.ambiguous++;
  const flags=new Set(),plain=[],parsed=[];
  let seen=0,html=0;
  function visit(p,depth){
   if(!p||depth>12||++seen>100){flags.add('structureLimit');return}
   if(p.filename||p.mimeType==='message/rfc822')return;
   if(p.mimeType==='text/plain'||p.mimeType==='text/html'){
    const kind=p.mimeType==='text/plain'?'plain':'html';
    if(!p.body?.data){if(p.body?.attachmentId)flags.add(kind+'External');return}
    if(typeof p.body.data!=='string'){flags.add('invalidData');return}
    if(p.body.data.length>300000){flags.add(kind+'Oversize');return}
    let text;try{text=Utilities.newBlob(Utilities.base64DecodeWebSafe(p.body.data)).getDataAsString('UTF-8')}catch(_){flags.add('invalidData');return}
    if(!text.trim())return;
    if(kind==='html'){html++;return}
    plain.push(text);
    let candidate;try{candidate=personalNoticeDraft(text)}catch(_){
     if(mailbox(singleHeader(headers,'from'))==='statement@vpass.ne.jp')try{candidate=olivePurchaseDraft(text)}catch(_){}
    }
    if(candidate)parsed.push(JSON.stringify(candidate));
    return;
   }
   if(Array.isArray(p.parts))for(const child of p.parts)visit(child,depth+1);
  }
  visit(full.payload,0);
  if(plain.length>1)flags.add('multiplePlain');
  if(html>1)flags.add('multipleHtml');
  if(plain.length)flags.add('plainDecodable');
  if(parsed.length)flags.add('plainParsable');
  if(plain.length&&parsed.length===plain.length&&new Set(parsed).size===1)flags.add('plainAgreement');
  for(const flag of flags)counts[flag]++;
 }
 console.log(JSON.stringify(counts));return counts;
}
