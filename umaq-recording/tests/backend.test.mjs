import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import crypto from 'node:crypto';
const source=fs.readFileSync(new URL('../google-apps-script/Code.gs',import.meta.url),'utf8');
function backend(){
  const tables={},files=[];let failWrite=false;
  const properties={SHEET_ID:'sheet',DRIVE_FOLDER_ID:'folder',PORTAL_SECRET:'s'.repeat(40),INVITE_CODE:'invitation-123'};
  function sheet(name){return {getLastRow:()=>tables[name].length,appendRow:r=>{if(name==='Recordings'&&failWrite){failWrite=false;throw new Error('write failure');}tables[name].push(r);},setFrozenRows:()=>{},getDataRange:()=>({getValues:()=>tables[name]}),getRange:(start,col,count,width)=>({setValues:rs=>rs.forEach((r,i)=>tables[name][start-1+i]=r),getValues:()=>tables[name].slice(start-1,start-1+count).map(r=>r.slice(col-1,col-1+width))})};}
  const ss={getSheetByName:n=>tables[n]?sheet(n):null,insertSheet:n=>{tables[n]=[];return sheet(n);}};
  const folder={getName:()=> 'folder',getFilesByName:name=>{const found=files.filter(f=>f.name===name);let i=0;return{hasNext:()=>i<found.length,next:()=>found[i++]};},createFile:blob=>{const file={...blob,getId:()=>String(files.indexOf(file))};files.push(file);return file;}};
  const c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperties:()=>properties})},SpreadsheetApp:{openById:()=>ss,flush:()=>{}},DriveApp:{getFolderById:()=>folder},Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),getUuid:()=>crypto.randomUUID(),base64Decode:s=>Array.from(Buffer.from(s,'base64')),newBlob:(bytes,mime,name)=>({bytes,mime,name})},ContentService:{MimeType:{JSON:1},createTextOutput:s=>({setMimeType:()=>s})},LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock:()=>{}})}});
  vm.runInContext(source,c);c.setup();
  return {tables,files,properties,call:p=>JSON.parse(c.doPost({postData:{contents:JSON.stringify({secret:properties.PORTAL_SECRET,...p})}})),failNextWrite:()=>{failWrite=true;}};
}
function register(b,overrides={}){return b.call({action:'register',name:'Test speaker',invite:'invitation-123',consent:true,registrationKey:'12345678-1234-1234-1234-123456789abc',...overrides});}
function audioRequest(s,overrides={}){const bytes=Buffer.alloc(200);bytes.set([26,69,223,163]);return{action:'submit',speakerId:s.speakerId,token:s.token,promptId:'UR001',duration:4,mime:'audio/webm',audio:bytes.toString('base64'),recordingId:'98765432-1234-1234-1234-123456789abc',...overrides};}
test('registration requires backend secret, invite and consent',()=>{const b=backend();assert.equal(register(b,{secret:'wrong'}).ok,false);assert.equal(register(b,{invite:'wrong'}).ok,false);assert.equal(register(b,{consent:false}).ok,false);assert.equal(b.tables.Speakers.length,1);});
test('registration response can be retried without a second speaker',()=>{const b=backend();const s=register(b);assert.equal(s.ok,true);assert.deepEqual(register(b),s);assert.equal(b.tables.Speakers.length,2);});
test('session authenticates, returns active prompts, and never exposes another speaker',()=>{const b=backend(),s=register(b);assert.equal(b.call({action:'session',speakerId:s.speakerId,token:'b'.repeat(64)}).ok,false);const session=b.call({action:'session',speakerId:s.speakerId,token:s.token});assert.equal(session.prompts.length,5);assert.deepEqual(session.completed,[]);assert.equal('token' in session,false);});
test('submission records authoritative transcript and retries do not duplicate',()=>{const b=backend(),s=register(b),req=audioRequest(s,{text:'forged transcript'});assert.equal(b.call(req).ok,true);assert.equal(b.call(req).duplicate,true);assert.equal(b.files.length,1);assert.equal(b.tables.Recordings.length,2);assert.equal(b.tables.Recordings[1][3],'السلام علیکم، آپ کیسے ہیں؟');assert.deepEqual(b.call({action:'session',speakerId:s.speakerId,token:s.token}).completed,['UR001']);});
test('a different take for a completed prompt also avoids duplicate accepted recordings',()=>{const b=backend(),s=register(b);b.call(audioRequest(s));assert.equal(b.call(audioRequest(s,{recordingId:'11111111-1234-1234-1234-123456789abc'})).duplicate,true);assert.equal(b.files.length,1);});
test('an orphaned Drive file is reused after a failed Sheet write',()=>{const b=backend(),s=register(b),req=audioRequest(s);b.failNextWrite();assert.equal(b.call(req).ok,false);assert.equal(b.files.length,1);assert.equal(b.tables.Recordings.length,1);assert.equal(b.call(req).ok,true);assert.equal(b.files.length,1);assert.equal(b.tables.Recordings.length,2);});
test('backend rejects unknown prompt, wrong audio header, and too-long takes',()=>{const b=backend(),s=register(b);for(const overrides of [{promptId:'NOPE'},{audio:Buffer.alloc(200).toString('base64')},{duration:50}])assert.equal(b.call(audioRequest(s,overrides)).ok,false);assert.equal(b.files.length,0);});
