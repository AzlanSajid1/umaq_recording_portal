/* UMAQ pilot backend. Set Script Properties before running setup(). */
const HEADERS = {
  Speakers: ['speaker_id','token_hash','name_or_alias','created_at','consent_version','registration_key'],
  Prompts: ['prompt_id','text','category','active'],
  Recordings: ['recording_id','speaker_id','prompt_id','transcript','duration_seconds','mime_type','drive_file_id','bytes','created_at']
};
function props_() { return PropertiesService.getScriptProperties().getProperties(); }
function spreadsheet_() { return SpreadsheetApp.openById(props_().SHEET_ID); }
function rows_(name) { const s=spreadsheet_().getSheetByName(name); if(!s) throw new Error('SETUP');return s.getDataRange().getValues().slice(1); }
function hash_(text) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join(''); }
function safeCell_(s) { s=String(s);return /^[=+\-@\t\r]/.test(s)?"'"+s:s; }
function prompts_() { return rows_('Prompts').filter(r=>r[3]===true||String(r[3]).toLowerCase()==='true').map(r=>({id:String(r[0]),text:String(r[1]),category:String(r[2])})); }
function completed_(id) { return [...new Set(rows_('Recordings').filter(r=>r[1]===id).map(r=>String(r[2])))]; }
function reply_(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
function setup() {
  const p=props_();if(!p.SHEET_ID||!p.DRIVE_FOLDER_ID||!p.PORTAL_SECRET||!p.INVITE_CODE)throw new Error('Set SHEET_ID, DRIVE_FOLDER_ID, PORTAL_SECRET and INVITE_CODE in Script Properties.');
  if(p.PORTAL_SECRET.length<32||p.INVITE_CODE.length<8)throw new Error('Use a secret of at least 32 characters and invite code of at least 8.');
  DriveApp.getFolderById(p.DRIVE_FOLDER_ID).getName();
  const ss=spreadsheet_();Object.keys(HEADERS).forEach(name=>{let s=ss.getSheetByName(name);if(!s)s=ss.insertSheet(name);if(!s.getLastRow()){s.appendRow(HEADERS[name]);s.setFrozenRows(1);}else if(JSON.stringify(s.getRange(1,1,1,HEADERS[name].length).getValues()[0])!==JSON.stringify(HEADERS[name]))throw new Error('Unexpected headers in '+name);});
  const sheet=ss.getSheetByName('Prompts');if(sheet.getLastRow()===1)sheet.getRange(2,1,5,4).setValues([
    ['UR001','السلام علیکم، آپ کیسے ہیں؟','Everyday conversation',true],
    ['UR002','آج موسم بہت خوشگوار ہے۔','Everyday conversation',true],
    ['UR003','کیا آپ مجھے راستہ بتا سکتے ہیں؟','Questions',true],
    ['UR004','مجھے اردو میں بات کرنا پسند ہے۔','Everyday conversation',true],
    ['UR005','براہ کرم تھوڑا آہستہ بولیں۔','Requests',true]
  ]);
}
function doPost(e) {
  let lock;
  try {
    if(!e||!e.postData||e.postData.contents.length>3500000)return reply_({ok:false,error:'Request too large or missing.'});
    const d=JSON.parse(e.postData.contents), p=props_();
    if(!p.PORTAL_SECRET||d.secret!==p.PORTAL_SECRET)return reply_({ok:false,error:'Backend access denied.'});
    if(!['register','session','submit'].includes(d.action))return reply_({ok:false,error:'Unknown action.'});
    lock=LockService.getScriptLock();if(!lock.tryLock(15000))return reply_({ok:false,error:'Another recording is saving. Please retry shortly.'});
    const ss=spreadsheet_();
    if(d.action==='register') {
      if(d.invite!==p.INVITE_CODE)return reply_({ok:false,error:'The team access code is incorrect.'});
      if(d.consent!==true||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||!/^[a-f0-9-]{36}$/.test(d.registrationKey||''))return reply_({ok:false,error:'Invalid registration.'});
      // Deterministic credentials make retry after a lost response safe; the key is random on the client.
      const token=hash_(p.PORTAL_SECRET+':registration:'+d.registrationKey);
      let row=rows_('Speakers').find(r=>r[5]===d.registrationKey);
      if(!row){
        const limit=Number(p.MAX_SPEAKERS||100);if(rows_('Speakers').length>=limit)return reply_({ok:false,error:'This pilot is full. Contact the UMAQ team.'});
        row=['SPK-'+Utilities.getUuid().replace(/-/g,'').slice(0,12),hash_(token),safeCell_(d.name.trim()),new Date().toISOString(),'UMAQ-voice-consent-v1',d.registrationKey];
        ss.getSheetByName('Speakers').appendRow(row);SpreadsheetApp.flush();
      }
      if(row[1]!==hash_(token))return reply_({ok:false,error:'Contact the team to recover this registration.'});
      return reply_({ok:true,speakerId:row[0],token:token});
    }
    if(!/^SPK-[a-f0-9]{12}$/.test(d.speakerId||'')||!/^[a-f0-9]{64}$/.test(d.token||''))return reply_({ok:false,error:'Invalid speaker credentials.'});
    const speaker=rows_('Speakers').find(r=>r[0]===d.speakerId&&r[1]===hash_(d.token));
    if(!speaker)return reply_({ok:false,error:'Speaker session not found. Restore your recovery file or contact the team.'});
    if(d.action==='session')return reply_({ok:true,prompts:prompts_(),completed:completed_(d.speakerId)});
    if(!/^[a-f0-9-]{36}$/.test(d.recordingId||''))return reply_({ok:false,error:'Invalid recording ID.'});
    const recordings=rows_('Recordings');
    const old=recordings.find(r=>r[0]===d.recordingId);
    if(old){if(old[1]!==d.speakerId||old[2]!==d.promptId)return reply_({ok:false,error:'Recording ID conflict.'});return reply_({ok:true,completed:completed_(d.speakerId),duplicate:true});}
    if(recordings.some(r=>r[1]===d.speakerId&&r[2]===d.promptId))return reply_({ok:true,completed:completed_(d.speakerId),duplicate:true});
    const prompt=prompts_().find(r=>r.id===d.promptId);
    if(!prompt||!/^[A-Za-z0-9_-]{1,60}$/.test(d.promptId))return reply_({ok:false,error:'Prompt is no longer active. Download your take and refresh progress.'});
    if(!Number.isFinite(d.duration)||d.duration<1||d.duration>31)return reply_({ok:false,error:'Take must be between 1 and 30 seconds.'});
    const ext={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a'}[d.mime];
    if(!ext||typeof d.audio!=='string'||d.audio.length>3333336||d.audio.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(d.audio))return reply_({ok:false,error:'Unsupported audio.'});
    const bytes=Utilities.base64Decode(d.audio);if(bytes.length<100||bytes.length>2500000)return reply_({ok:false,error:'Take is too large or empty.'});
    const b=bytes.map(n=>(n+256)%256);
    const valid=d.mime==='audio/webm'?b[0]===26&&b[1]===69&&b[2]===223&&b[3]===163:d.mime==='audio/ogg'?b[0]===79&&b[1]===103&&b[2]===103&&b[3]===83:b[4]===102&&b[5]===116&&b[6]===121&&b[7]===112;
    if(!valid)return reply_({ok:false,error:'Audio container does not match its format. Retake in a supported browser.'});
    const folder=DriveApp.getFolderById(p.DRIVE_FOLDER_ID), filename=d.speakerId+'_'+d.promptId+'_'+d.recordingId+'.'+ext;
    // Reuse an orphaned upload when Drive succeeded but the Sheet write failed.
    const existing=folder.getFilesByName(filename);const file=existing.hasNext()?existing.next():folder.createFile(Utilities.newBlob(bytes,d.mime,filename));
    ss.getSheetByName('Recordings').appendRow([d.recordingId,d.speakerId,d.promptId,safeCell_(prompt.text),d.duration,d.mime,file.getId(),bytes.length,new Date().toISOString()]);
    SpreadsheetApp.flush();return reply_({ok:true,completed:completed_(d.speakerId)});
  } catch(error) {
    // No tokens, transcripts, or payloads are logged or returned.
    return reply_({ok:false,error:'Google could not finish saving. The team should check setup, permissions, and storage. Keep your draft and retry.'});
  } finally { if(lock&&lock.hasLock())lock.releaseLock(); }
}
