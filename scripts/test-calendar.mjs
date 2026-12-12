import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root=resolve(import.meta.dirname,'..'), dir=mkdtempSync(join(tmpdir(),'open-dialer-calendar-'));
copyFileSync(join(root,'server.mjs'),join(dir,'server.mjs'));
symlinkSync(join(root,'node_modules'),join(dir,'node_modules'),process.platform==='win32'?'junction':'dir');
mkdirSync(join(dir,'data'));
writeFileSync(join(dir,'mock.mjs'), `const original=globalThis.fetch; globalThis.fetch=async (input,opts={})=>{const u=String(input); if(u==='https://oauth2.googleapis.com/token') return Response.json({access_token:'fake-access',refresh_token:'fake-refresh',scope:'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'}); if(u.includes('/users/me/calendarList/')) return Response.json({accessRole:'owner'}); if(u.includes('/users/me/calendarList?')) return Response.json({items:[{id:'primary@example.test',summary:'My calendar',primary:true,accessRole:'owner'}]}); if(u.includes('/events?') && opts.method==='POST'){const body=JSON.parse(opts.body); if(body.attendees || !u.includes('sendUpdates=none')) throw Error('Must not invite guests'); return Response.json({id:'created'}); } if(u.includes('/events?')) return Response.json({items:[{id:'one',summary:'Meeting',start:{dateTime:'2026-12-12T10:00:00Z'},end:{dateTime:'2026-12-12T11:00:00Z'}}]}); return original(input,opts);};`);
const probe=createServer(); await new Promise((ok)=>probe.listen(0,'127.0.0.1',ok)); const port=probe.address().port; await new Promise((ok)=>probe.close(ok));
const base=`http://localhost:${port}`, server=spawn(process.execPath,['--import',pathToFileURL(join(dir,'mock.mjs')).href,'server.mjs'],{cwd:dir,env:{...process.env,PORT:String(port),DATABASE_URL:'',OPEN_DIALER_ENCRYPTION_KEY:'calendar-test-secret-long-enough-for-test',GMAIL_CLIENT_ID:'test-client',GMAIL_CLIENT_SECRET:'test-secret',RESEND_API_KEY:'',RESEND_FROM_EMAIL:'',GMAIL_REDIRECT_URI:`${base}/api/gmail/callback`,NODE_ENV:'development'},stdio:'pipe'});
let cookie=''; async function api(path,method='GET',body,override=cookie){const response=await fetch(base+path,{method,redirect:'manual',headers:{cookie:override,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,cookie:response.headers.get('set-cookie')||'',data:await response.json().catch(()=>null)}}
try{
for(let i=0;i<50;i++){try{await api('/api/session');break}catch(e){if(i===49)throw e;await new Promise(ok=>setTimeout(ok,100))}}
const setup=await api('/api/setup','POST',{name:'Owner',email:'owner@example.test',company:'Test',password:'test-password-123'}); assert.equal(setup.status,204);cookie=setup.cookie.split(';')[0];
assert.equal((await api('/api/calendar','GET',null,'')).status,401);assert.equal((await api('/api/calendar')).data.connected,false);
let begin=await api('/api/calendar/start','POST');const auth=new URL(begin.data.url);assert(auth.searchParams.get('code_challenge'));assert(auth.searchParams.get('scope').includes('calendar.events'));
let state=auth.searchParams.get('state');assert.equal((await api(`/api/calendar/callback?state=${state}&code=fake`,'GET',null,cookie)).status,400);
begin=await api('/api/calendar/start','POST');state=new URL(begin.data.url).searchParams.get('state');const oauth=begin.cookie.split(';')[0];assert.equal((await api(`/api/calendar/callback?state=${state}&code=fake`,'GET',null,oauth)).status,303);
const query='?from=2026-12-01T00%3A00%3A00.000Z&to=2027-01-01T00%3A00%3A00.000Z';const result=await api('/api/calendar'+query);assert.equal(result.status,200);assert.equal(result.data.events[0].title,'Meeting');assert(!JSON.stringify(result).includes('fake-refresh'));
assert.equal((await api('/api/calendar?from=2026-01-01&to=2027-01-01')).status,400);
const event={title:'Follow up',calendarId:'primary@example.test',start:'2026-12-12T10:00:00Z',end:'2026-12-12T11:00:00Z'};assert.equal((await api('/api/calendar/events','POST',event)).status,201);assert.equal((await api('/api/calendar/events','POST',{...event,end:'2026-12-12T09:00:00Z'})).status,400);
const invite=await api('/api/team','POST',{name:'Caller',email:'caller@example.test',role:'caller'});assert.equal(invite.status,201);const inviteToken=invite.data.link.split('#welcome/')[1];const joined=await api('/api/welcome','POST',{token:inviteToken,password:'test-password-456'},'');assert.equal(joined.status,204);const caller=joined.cookie.split(';')[0];assert.equal((await api('/api/calendar','GET',null,caller)).data.connected,false,'another user must not see the owner calendar');assert.equal((await api('/api/calendar/events','POST',event,caller)).status,409);
assert.equal((await api('/api/calendar/connection','DELETE')).status,200);assert.equal((await api('/api/calendar')).data.connected,false);
console.log('Calendar OAuth state, private token, event listing, creation without invitations and disconnect passed with a mocked provider.');
}finally{server.kill()}
