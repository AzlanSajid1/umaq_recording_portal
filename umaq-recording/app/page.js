'use client';
import { useEffect, useRef, useState } from 'react';
import { draftStore } from '../lib/drafts';
const samples = [
  {id:'UR001',text:'السلام علیکم، آپ کیسے ہیں؟',category:'Everyday conversation'},
  {id:'UR002',text:'آج موسم بہت خوشگوار ہے۔',category:'Everyday conversation'},
  {id:'UR003',text:'کیا آپ مجھے راستہ بتا سکتے ہیں؟',category:'Questions'},
  {id:'UR004',text:'مجھے اردو میں بات کرنا پسند ہے۔',category:'Everyday conversation'},
  {id:'UR005',text:'براہ کرم تھوڑا آہستہ بولیں۔',category:'Requests'}
];
async function api(payload) {
  const r = await fetch('/api/portal', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) });
  const data = await r.json(); if (!r.ok) throw new Error(data.error || 'Request failed.'); return data;
}
function base64(blob) { return new Promise((resolve,reject)=>{const r=new FileReader(); r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(blob);}); }
export default function Page() {
  const [configured,setConfigured]=useState(null),[speaker,setSpeaker]=useState(null),[prompts,setPrompts]=useState(samples),[completed,setCompleted]=useState([]);
  const [name,setName]=useState(''),[invite,setInvite]=useState(''),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [draft,setDraft]=useState(null),[audioUrl,setAudioUrl]=useState(''),[recording,setRecording]=useState(false),[seconds,setSeconds]=useState(0),[selected,setSelected]=useState(0),[recovery,setRecovery]=useState('');
  const recorder=useRef(null),stream=useRef(null),timer=useRef(null),started=useRef(0),guard=useRef(false),draftRef=useRef(null);
  const prompt=prompts[selected] || prompts[0];
  async function sync(s) { const d=await api({action:'session',speakerId:s.speakerId,token:s.token});setPrompts(d.prompts);setCompleted(d.completed);setSelected(Math.max(0,d.prompts.findIndex(p=>!d.completed.includes(p.id)))); }
  useEffect(()=>{
    fetch('/api/portal').then(r=>r.json()).then(d=>setConfigured(d.configured)).catch(()=>setConfigured(false));
    try { const s=JSON.parse(localStorage.getItem('umaq-speaker') || 'null');if(s){setSpeaker(s);sync(s).catch(e=>setMessage(e.message));} } catch {}
    draftStore('get').then(d=>{if(d){setDraft(d);setMessage('Your previous take was restored. Review it before submitting.');}}).catch(()=>{});
    return ()=>{clearInterval(timer.current);if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());};
  },[]);
  useEffect(()=>{draftRef.current=draft;if(!draft){setAudioUrl('');return;}const u=URL.createObjectURL(draft.blob);setAudioUrl(u);return()=>URL.revokeObjectURL(u);},[draft]);
  useEffect(()=>{const f=e=>{if(recording||draftRef.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',f);return()=>window.removeEventListener('beforeunload',f);},[recording]);
  async function join(e) {
    e.preventDefault();setBusy(true);setMessage('');
    try {let key=localStorage.getItem('umaq-registration');if(!key){key=crypto.randomUUID();localStorage.setItem('umaq-registration',key);}
      const d=await api({action:'register',name,invite,consent,registrationKey:key});const s={speakerId:d.speakerId,token:d.token};localStorage.setItem('umaq-speaker',JSON.stringify(s));setSpeaker(s);setInvite('');await sync(s);setMessage('Welcome. Your speaker ID is ready.');
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  function stop() { if(recorder.current?.state==='recording') recorder.current.stop(); }
  async function start() {
    if(guard.current||recording||busy||draft)return;guard.current=true;setMessage('');
    try {
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('Recording needs a supported browser on HTTPS or localhost. Try Chrome or Safari.');
      stream.current=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(m=>MediaRecorder.isTypeSupported(m));
      const r=new MediaRecorder(stream.current,mime?{mimeType:mime,audioBitsPerSecond:128000}:{audioBitsPerSecond:128000});recorder.current=r;const chunks=[];const capturedPrompt=prompt;const owner=speaker?.speakerId || 'practice';
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onstop=async()=>{
        clearInterval(timer.current);stream.current?.getTracks().forEach(t=>t.stop());setRecording(false);guard.current=false;
        const duration=Math.min(30,(performance.now()-started.current)/1000);const blob=new Blob(chunks,{type:r.mimeType});
        if(duration<1||blob.size<100){setMessage('That take was too short. Record at least one second.');return;}
        const d={blob,duration,promptId:capturedPrompt.id,text:capturedPrompt.text,mime:r.mimeType.split(';')[0],recordingId:crypto.randomUUID(),speakerId:owner};setDraft(d);
        try{await draftStore('put',d);setMessage('Take saved on this device. Listen once, then submit.');}catch{setMessage('Browser storage is unavailable. Download this take before leaving the page.');}
      };
      r.onerror=()=>{stop();setMessage('Recording was interrupted. Check your microphone and retake.');};
      started.current=performance.now();setSeconds(0);setRecording(true);r.start(250);
      timer.current=setInterval(()=>{const s=(performance.now()-started.current)/1000;setSeconds(Math.min(30,s));if(s>=30)stop();},100);
    }catch(e){clearInterval(timer.current);setRecording(false);stream.current?.getTracks().forEach(t=>t.stop());guard.current=false;setMessage(e.name==='NotAllowedError'?'Microphone permission was denied. Allow microphone access in your browser settings, then try again.':e.message);}
  }
  async function discard(){try{await draftStore('delete');}catch{}setDraft(null);setSeconds(0);setMessage('Ready for another take.');}
  async function submit(){if(!speaker||!draft)return;setBusy(true);setMessage('Uploading your take…');try{
    if(draft.speakerId!==speaker.speakerId)throw new Error('This take belongs to another session. Download it, then retake under your current speaker ID.');
    if(draft.blob.size>2500000)throw new Error('This take is too large. Download it and record a shorter take.');
    const d=await api({action:'submit',...speaker,recordingId:draft.recordingId,promptId:draft.promptId,duration:draft.duration,mime:draft.mime,audio:await base64(draft.blob)});
    setCompleted(d.completed);try{await draftStore('delete');}catch{}setDraft(null);setSeconds(0);const next=prompts.findIndex(p=>!d.completed.includes(p.id));if(next>=0)setSelected(next);setMessage('Saved to UMAQ. Thank you for lending your voice.');
  }catch(e){setMessage(e.message);}finally{setBusy(false);}}
  function download(){if(!draft)return;const a=document.createElement('a');a.href=audioUrl;a.download=`${draft.speakerId}_${draft.promptId}_${draft.recordingId}.${draft.mime==='audio/mp4'?'m4a':draft.mime==='audio/ogg'?'ogg':'webm'}`;a.click();}
  async function restore(e){e.preventDefault();setBusy(true);try{const s=JSON.parse(recovery);await sync(s);localStorage.setItem('umaq-speaker',JSON.stringify({speakerId:s.speakerId,token:s.token}));setSpeaker(s);setMessage('Speaker session restored.');}catch(e){setMessage('Could not restore. Check your recovery code and connection.');}finally{setBusy(false);}}
  function backup(){const b=new Blob([JSON.stringify(speaker)],{type:'application/json'});const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=`${speaker.speakerId}-recovery.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
  const progress=prompts.length?Math.round(completed.length/prompts.length*100):0;
  return <>
    <header><a className="brand" href="/" aria-label="UMAQ home"><span className="brand-icon">◖</span> UMAQ<span className="brand-tag">VOICE COLLECTIVE</span></a><span className="header-note"><i/> Urdu, in your voice</span></header>
    <main><section className="intro"><div className="eyebrow">THE UMAQ RESEARCH PROJECT <span> / </span> اردو</div><h1>A little of your time.<br/><em>A voice for Urdu.</em></h1><p>Help us build natural Urdu speech technology.<br className="desktop"/> Read a few lines, speak like yourself, and make a difference.</p><div className="chips"><span>◷ 30 seconds per take</span><span>◎ Your natural voice</span><span>↗ Built together</span></div></section>
    <div className="workspace"><aside><div className="step-label">YOUR SESSION</div>{speaker?<><h2>You’re part of UMAQ.</h2><div className="speaker-id">{speaker.speakerId}</div><p>Your progress follows your speaker ID. Keep your recovery file private.</p><div className="progress-caption"><span>Prompts completed</span><strong>{completed.length} / {prompts.length}</strong></div><progress value={progress} max="100"/><button className="text-button" onClick={backup}>↓ Save recovery file</button><button className="text-button" disabled={busy||recording||!!draft} onClick={async()=>{setBusy(true);try{await sync(speaker);setMessage('Progress refreshed.');}catch(e){setMessage(e.message);}finally{setBusy(false);}}}>↻ Refresh progress</button></>:<><h2>Make yourself heard.</h2><p>Use the access code shared by the UMAQ team to start your recording session.</p><form onSubmit={join}><label>Your name or alias<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} autoComplete="nickname" required placeholder="How should we call you?"/></label><label>Team access code<input type="password" value={invite} onChange={e=>setInvite(e.target.value)} required minLength={8} placeholder="Enter your invitation code"/></label><label className="check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>I am 18 or older and voluntarily allow the UMAQ team to store my voice and use it to train and evaluate Urdu speech models. <a href="#privacy">Read the details.</a></span></label><button className="primary" disabled={busy||recording||!configured}>{busy?'Connecting…':'Start my session ↗'}</button></form><details><summary>Returning on another device?</summary><form onSubmit={restore}><label>Paste the contents of your recovery file<textarea value={recovery} onChange={e=>setRecovery(e.target.value)} required/></label><button className="secondary" disabled={busy}>Restore session</button></form></details></>}
      <div className="quiet-note">✳ Find a quiet spot. Keep your phone or microphone a comfortable distance away.</div></aside>
    <section className="studio" aria-label="Recording studio"><div className="studio-top"><span className="step-label">{speaker?'RECORD YOUR VOICE':'TRY THE RECORDING STUDIO'}</span><span className="pill">{recording?'● Recording':draft?'Ready to review':'Microphone ready when you are'}</span></div>
    {configured===false&&<div className="notice">Preview mode · Google storage is not connected yet. You can record, listen, and download a practice take.</div>}
    <div className="prompt-meta"><span>{draft?'Your recorded prompt':prompt?.category || 'Urdu prompt'}</span><span>{draft?.promptId || prompt?.id}</span></div><div className="urdu" lang="ur" dir="rtl">{draft?.text || prompt?.text || 'No prompts available.'}</div><p className="reading-hint">Read this line naturally, as if you’re speaking to a friend.</p>
    <div className={`wave ${recording?'active':''}`} aria-hidden="true">{Array.from({length:45},(_,i)=><span key={i} style={{height:`${8+Math.abs(Math.sin(i*1.7))*32}px`,animationDelay:`${i*.035}s`}}/>)}</div>
    <div className="recording-time">00:{String(Math.floor(draft?.duration || seconds)).padStart(2,'0')} <span>/ 00:30</span></div>
    {draft?<div className="review"><audio aria-label="Listen to your recording" controls src={audioUrl}/><div className="actions"><button className="secondary" disabled={busy} onClick={discard}>Retake</button><button className="primary" disabled={busy||!speaker||!configured} onClick={submit}>{busy?'Saving…':'Submit & continue ↗'}</button></div><button className="text-button" onClick={download}>↓ Download this take</button></div>:<div className="record-actions"><button className={`record-button ${recording?'stop':''}`} onClick={recording?stop:start} disabled={busy||!prompt} aria-label={recording?'Stop recording':'Start recording'}>{recording?'■':<svg width="26" height="30" viewBox="0 0 24 28" fill="none" aria-hidden="true"><rect x="8" y="1" width="8" height="16" rx="4" stroke="currentColor" strokeWidth="2"/><path d="M4 12v2a8 8 0 0 0 16 0v-2M12 22v5M8 27h8" stroke="currentColor" strokeWidth="2"/></svg>}</button><strong>{recording?'Tap to stop':'Tap to start recording'}</strong><span>{speaker?'Your take is only uploaded after you submit.':'Try a practice take before joining.'}</span></div>}
    <div className="status" role="status" aria-live="polite">{message || 'Take your time. A clear, comfortable voice is all you need.'}</div>
    <div className="prompt-nav"><button disabled={recording||busy||!!draft||selected===0} onClick={()=>setSelected(i=>i-1)}>← Previous</button><span>Prompt {selected+1} of {prompts.length}{completed.includes(prompt?.id)?' · Completed':''}</span><button disabled={recording||busy||!!draft||selected>=prompts.length-1} onClick={()=>setSelected(i=>i+1)}>Next →</button></div>
    {speaker&&completed.length===prompts.length&&prompts.length>0&&<div className="notice">You’ve completed every prompt. Thank you! You can return when the team adds more.</div>}</section></div>
    <section className="guide"><div><span>01 / SETTLE IN</span><h3>A quiet corner is perfect.</h3><p>Avoid fans, music, and other voices. Use the same microphone throughout your session.</p></div><div><span>02 / BE YOURSELF</span><h3>Natural beats perfect.</h3><p>Use your everyday Urdu voice. If you stumble or miss a word, simply retake the line.</p></div><div><span>03 / LISTEN ONCE</span><h3>Give it a quick check.</h3><p>Make sure every word is audible before submitting. Wait for the saved confirmation.</p></div></section>
    <details id="privacy" className="privacy"><summary>Your voice, with your permission</summary><p>This pilot collects your chosen name or alias, a random speaker ID, recording time, prompt text, audio format, and voice recording. The UMAQ research team stores submissions in its Google Drive and Google Sheet for Urdu speech model training and evaluation. Voice can identify a person; do not record personal or sensitive information.</p><p>Participation is optional and limited to adults. Recordings are accessible to the team’s Google account holders with permission. The app does not publish your audio. To ask about retention, deletion, or future dataset sharing, contact the team member who invited you and provide your speaker ID. Public dataset release requires a separate agreement. Deleting a recording cannot undo its influence on an already trained model.</p><p>Your recovery credentials and one unsubmitted take may be stored in this browser. Keep your recovery file private. Browser storage may be cleared; download any important unsubmitted take.</p></details>
    </main><footer><span className="brand">UMAQ <small>اردو کی اپنی آواز</small></span><span>Made for Urdu. Made possible by you.</span></footer>
  </>;
}
