import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRequest,MAX_AUDIO_BYTES} from '../lib/validation.js';
const credentials={speakerId:'SPK-abcdef123456',token:'a'.repeat(64)};
const submit={action:'submit',...credentials,recordingId:'12345678-1234-1234-1234-123456789abc',promptId:'UR001',duration:5,mime:'audio/webm',audio:Buffer.alloc(200).toString('base64')};
test('accepts a short recording and speaker session',()=>{assert.equal(validateRequest(submit),submit);validateRequest({action:'session',...credentials});});
test('requires explicit consent and a valid invite shape',()=>{assert.throws(()=>validateRequest({action:'register',name:'Speaker',invite:'12345678',registrationKey:submit.recordingId,consent:false}),/Consent/);});
test('rejects oversized audio, unsupported formats, and invalid duration',()=>{for(const p of [{audio:Buffer.alloc(MAX_AUDIO_BYTES+1).toString('base64')},{duration:32},{duration:NaN},{mime:'text/html'},{audio:'!!!='}])assert.throws(()=>validateRequest({...submit,...p}));});
test('does not accept a speaker ID without a token',()=>{assert.throws(()=>validateRequest({action:'session',speakerId:credentials.speakerId}));});
