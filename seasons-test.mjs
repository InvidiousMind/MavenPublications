import {yearFromNow} from './seasons.mjs';
import assert from 'node:assert/strict';
import {CaseVault} from './worker.mjs';
import {briefing,briefingForEdition,reactionFiles,transcript} from './seasons-content.mjs';

class Storage {
  values = new Map();
  queue = Promise.resolve();
  async get(key) { return structuredClone(this.values.get(key)); }
  async put(key,value) { this.values.set(key,structuredClone(value)); }
  async delete(key) { return this.values.delete(key); }
  async list({prefix='',limit=1000}={}) { return new Map([...this.values].filter(([key])=>key.startsWith(prefix)).slice(0,limit)); }
  async setAlarm() {}
  async transaction(run) {
    const next=this.queue.then(()=>run(this));
    this.queue=next.catch(()=>{});
    return next;
  }
}
class Bucket {
  files = new Map();
  async put(key,bytes,{httpMetadata}) { this.files.set(key,{bytes,httpMetadata,size:bytes.byteLength}); }
  async head(key) { return this.files.get(key); }
  async get(key,options) {
    const file=this.files.get(key);
    if (!file) return null;
    const range=options?.range;
    return {...file,body:range?file.bytes.slice(range.offset,range.offset+range.length):file.bytes};
  }
}
const db=new Storage(), bucket=new Bucket();
const vault=new CaseVault({storage:db,blockConcurrencyWhile:fn=>fn()},{SEASONS_MEDIA:bucket,ADMIN_BOOTSTRAP_CODE:'test-admin-code-123456'});
const origin='https://maven.test';
async function call(path,{body,cookie,guest,extra={}}={}) {
  const raw = body instanceof Uint8Array;
  return vault.fetch(new Request(origin+path,{
    method:body===undefined?'GET':'POST',
    headers:{origin,...(cookie?{cookie}:{}),...(guest?{'x-room-credential':guest}:{}),...(raw?{'content-length':String(body.length)}:body?{'content-type':'application/json'}:{}),...extra},
    body:body===undefined?undefined:raw?body:JSON.stringify(body)
  }));
}
const login=await call('/api/login',{body:{role:'admin',code:'test-admin-code-123456'}});
assert.equal(login.status,200);
const admin=login.headers.get('set-cookie').split(';')[0];
const first='a'.repeat(48),second='b'.repeat(48);
async function member(id,character){
  await db.put('account:'+id,{username:character,version:'member-v1'});
  const raw=character.repeat(48);
  const key=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
  await db.put('session:'+key,{role:'customer',version:'member-v1',userId:id,expires:Date.now()+3600000});
  return '__Host-maven='+raw;
}
const host=await member(first,'a'), other=await member(second,'b');
const path=(action,values={})=>'/api/seasons/'+action+'?'+new URLSearchParams(values);
assert.equal((await call(path('create'),{cookie:host,body:{}})).status,403);
assert.equal((await call(path('admin/grant'),{cookie:other,body:{member:first}})).status,403);
assert.equal((await call(path('admin/grant'),{cookie:admin,body:{member:first}})).status,200);
const product=await (await call('/api/account/me',{cookie:host})).json();
assert.equal(product.items.find(i=>i.productId==='maven-mystery-seasons').solo,null);
assert.ok(product.items.some(item=>item.productId==='maven-mystery-seasons'));
const confirmation=await (await call(path('admin/code'),{cookie:admin,body:{}})).json();
assert.equal((await call('/api/account/activate',{cookie:other,body:confirmation})).status,200);
assert.equal((await call('/api/account/activate',{cookie:host,body:confirmation})).status,403);
const bytes=new TextEncoder().encode('test asset');
async function upload(group,name) {
  assert.equal((await call(path('admin/asset',{group,slot:'S0001_E01',name}),{cookie:admin,body:bytes})).status,200);
}
for (const name of ['solution.pdf','host-guide.pdf','case-1.pdf','case-6.pdf','audit.pdf',transcript]) await upload('episode',name);
const accountDetails = async id=>(await call('/api/admin/account?id='+id,{cookie:admin})).json();
const assign = (id,revision,changes,cookie=admin)=>call('/api/admin/account/access',{
  cookie,body:{userId:id,accessRevision:revision,changes}
});
const bothMember='c'.repeat(48);
const bothSession=await member(bothMember,'c');
const bothDetail=await accountDetails(bothMember);
const bothKeys=['seasons:host','seasons:product'];
assert.equal((await assign(bothMember,bothDetail.accessRevision,bothKeys.map(key=>({key,enabled:true})))).status,200);
const bothGrants=(await accountDetails(bothMember)).products.filter(p=>bothKeys.includes(p.key));
assert.equal(bothGrants.length,2);
for(const grant of bothGrants){
  assert.equal(grant.enabled,true);
  assert.ok(Math.abs(grant.expires-yearFromNow())<60000);
}
const bothDashboard=await (await call('/api/account/me',{cookie:bothSession})).json();
assert.ok(bothDashboard.items.some(item=>item.host&&item.solo));
const detail = await accountDetails(first);
assert.equal(detail.products.find(p=>p.key==='seasons:host').enabled,true);
assert.equal(detail.products.find(p=>p.key==='seasons:product').enabled,false);
const productGrant = [{key:'seasons:product',enabled:true,expiresOn:'2099-01-01'}];
assert.equal((await assign(first,detail.accessRevision,productGrant,host)).status,403);
assert.equal((await assign(first,detail.accessRevision,productGrant)).status,200);
assert.equal((await assign(first,detail.accessRevision,productGrant)).status,409);
const updated = await accountDetails(first);
const expires = updated.products.find(p=>p.key==='seasons:product').expires;
assert.equal(new Date(expires).getUTCFullYear(),new Date().getUTCFullYear()+1);
for (const name of Object.values(reactionFiles)) await upload('shared',name+'.mp4');
const dashboard = await (await call('/api/account/me',{cookie:host})).json();
const episodeCards=dashboard.items.filter(item=>item.productId==='maven-mystery-seasons');
assert.equal(episodeCards.length,1);
assert.equal(episodeCards[0].host.destination,'/mystery-seasons-game?host=1');
assert.equal(episodeCards[0].solo.destination,'/mystery-seasons-game?product=1');
assert.equal(episodeCards[0].solo.started,false);
assert.equal((await call(path('product',{name:'case-1.pdf'}),{cookie:host})).status,403);
assert.equal((await call(path('product'),{cookie:host,body:{type:'briefing-shown'}})).status,200);
const resumedDashboard=await (await call('/api/account/me',{cookie:host})).json();
assert.equal(resumedDashboard.items.find(i=>i.productId==='maven-mystery-seasons').solo.started,true);
assert.equal((await call(path('product',{name:'audit.pdf'}),{cookie:host})).status,403);
for(const name of ['solution.pdf',reactionFiles.CORRECT+'.mp4']){
  assert.equal((await call(path('product',{name}),{cookie:host})).status,403);
}
for(let file=1;file<=6;file++){
  const response=await call(path('product'),{cookie:host,body:{type:'journal',file,answers:['A','B','C','D'],references:[[1,2],[],[],[]],complete:true}});
  assert.equal(response.status,200);
  assert.equal((await response.json()).audit,file===6);
}
assert.equal((await call(path('product',{name:'audit.pdf'}),{cookie:host})).status,200);
assert.equal((await call(path('product',{name:'case-1.pdf'}),{cookie:host})).status,200);
assert.equal((await call(path('product',{name:'solution.pdf'}),{cookie:host})).status,200);
for(const name of Object.values(reactionFiles)){
  const clip=await call(path('product',{name:name+'.mp4'}),{cookie:host});
  assert.equal(clip.status,200);
  assert.equal(clip.headers.get('content-type'),'video/mp4');
}
assert.equal((await call(path('product',{name:'host-guide.pdf'}),{cookie:host})).status,403);
assert.equal((await call(path('product',{name:'case-1.pdf'}),{cookie:other})).status,403);
assert.equal((await assign(first,updated.accessRevision,[{key:'seasons:product',enabled:false}])).status,200);
assert.equal((await call(path('product'),{cookie:host})).status,403);
assert.equal((await accountDetails(first)).products.find(p=>p.key==='seasons:host').enabled,true);
for (const name of ['case-1.pdf','case-6.pdf','audit.pdf','evidence-01-02.png','evidence-06-04.png']) await upload('terminal-v02',name);
assert.equal((await call(path('admin/asset',{group:'terminal-v02',slot:'S0001_E01',name:'solution.pdf'}),{cookie:admin,body:bytes})).status,400);
const {clips:terminalClips,transcript:terminalTranscript}=briefingForEdition(true);
const terminalIntro=terminalClips[4].filename, terminalListing=terminalClips[7].filename;
for(const name of [terminalIntro,terminalListing,terminalTranscript])await upload('terminal-v02',name);
assert.equal(terminalClips.length,11);
assert.deepEqual(terminalClips.map(clip=>clip.review_after_briefing),briefing.map(clip=>clip.review_after_briefing));
await upload('shared',briefing[0].filename);
await upload('episode',briefing[5].filename);
assert.equal((await call(path('admin/asset',{group:'episode',slot:'S0001_E01',name:'solution.pdf'}),{cookie:host,body:bytes})).status,403);
assert.equal((await call(path('admin/terminal-release'),{cookie:admin,body:{}})).status,409);
const room=await (await call(path('create',{edition:'terminal-v02'}),{cookie:host,body:{}})).json();
assert.match(room.code,/^[A-Z2-9]{6}$/);
const within=(action,options={},params={})=>call(path(action,{room:room.code,...params}),options);
const play=async(name,options={})=>within('asset',options,{name});
const command=(type,args={})=>within('room',{cookie:host,body:{type,...args}});
const firstGuest=await within('join',{body:{name:'Guest One'}});
assert.match(firstGuest.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
const joined=await firstGuest.json();
let guest=joined.secret;
assert.match(joined.rejoin,/^[A-HJ-NP-Z2-9]{6}$/);
assert.match(guest,/^[a-f0-9]{64}$/);
assert.ok(firstGuest.headers.get('set-cookie').startsWith('seasons_guest_'+room.code+'='));
const replacement=(await (await within('join',{body:{name:'Replacement'}})).json()).secret;
const roster=await (await within('state',{cookie:host})).json();
const [owner,backup]=roster.players.map(p=>p.id);
assert.equal((await command('assign',{player:owner,files:[1,2,3,4,5,6]})).status,200);
assert.equal((await play('case-1.pdf',{guest})).status,403);
assert.equal((await play('solution.pdf',{guest})).status,403);
assert.equal((await play('host-guide.pdf',{guest})).status,403);
assert.equal((await play('solution.pdf',{cookie:host})).status,200);
assert.equal((await play('solution.pdf',{cookie:other})).status,403);
const overlappingSession=await (await within('state',{cookie:host,guest})).json();
assert.equal(overlappingSession.player.name,'Guest One');
assert.equal(overlappingSession.players,undefined);
assert.equal((await play('solution.pdf',{cookie:host,guest})).status,403);
const edition='terminal-v02';
const selectedAsset=(name, options={guest})=>within('asset',options,{name,edition});
assert.equal((await selectedAsset(terminalIntro,{cookie:host})).status,403);
assert.equal((await command('briefing')).status,200);
assert.equal((await selectedAsset(terminalIntro,{cookie:host})).status,200);
assert.equal((await selectedAsset(terminalTranscript)).status,403);
const range=await play(briefing[0].filename,{cookie:host,extra:{range:'bytes=0-2'}});
assert.equal(range.status,206);
assert.equal(await range.text(),'tes');
assert.equal((await selectedAsset(terminalIntro)).status,200);
assert.equal((await within('room',{guest,body:{type:'briefing-shown'}})).status,403);
assert.equal((await command('briefing-shown')).status,200);
assert.equal((await selectedAsset(terminalIntro)).status,200);
assert.equal((await selectedAsset(terminalIntro,{cookie:host})).status,403);
const storedRoom=await db.get('seasons:room:'+room.code);
await db.put('seasons:room:'+room.code,{...storedRoom,briefingGuestUntil:Date.now()-1});
assert.equal((await selectedAsset(terminalIntro)).status,403);
assert.equal((await selectedAsset(terminalListing)).status,200);
assert.equal((await selectedAsset(terminalTranscript)).status,200);
assert.equal((await play(briefing[7].filename,{guest})).status,403);
assert.equal((await play(briefing[0].filename,{guest})).status,403);
assert.equal((await play(briefing[5].filename,{guest})).status,200);
assert.equal((await play(transcript,{guest})).status,403);
assert.equal((await command('briefing')).status,409);
assert.equal((await command('start')).status,200);
assert.equal((await selectedAsset('case-1.pdf')).status,200);
assert.equal((await selectedAsset('case-2.pdf')).status,404);
assert.equal((await selectedAsset('evidence-01-02.png')).headers.get('content-type'),'image/png');
assert.equal((await selectedAsset('solution.pdf')).status,403);

assert.equal((await play('audit.pdf',{guest})).status,403);
const journal=(file,answers,complete)=>within('room',{guest,body:{type:'journal',file,answers,complete}});
let state=await (await journal(1,['This is clear','Not established','My note','My question'],true)).json();
assert.equal(state.player.journals[1].complete,true);
const review=options=>within('submitted-journals',options);
assert.equal((await review({guest})).status,403);
const submission=await within('room',{guest,body:{type:'journal',file:1,answers:['A','B','C','D'],references:[[1,10],[],[],[]],complete:true}});
assert.equal(submission.status,200);
const [submitted]=await (await review({cookie:host})).json();
assert.equal(submitted.name,'Guest One');
assert.deepEqual(submitted.references[0],[1,10]);
assert.equal((await within('room',{guest,body:{type:'journal',file:1,answers:['A','B','C','D'],references:[[11],[],[],[]],complete:true}})).status,400);

state=await (await journal(1,['This is clear','','My note','My question'],true)).json();
assert.equal(state.player.journals[1].complete,false);
assert.equal((await command('assign',{player:backup,files:[6]})).status,200);
assert.equal((await selectedAsset('evidence-06-04.png')).status,403);
assert.equal((await selectedAsset('evidence-06-04.png',{guest:replacement})).status,200);

assert.equal((await play('case-6.pdf',{guest})).status,403);
assert.equal((await play('case-6.pdf',{guest:replacement})).status,200);
assert.equal((await within('join',{body:{rejoin:guest}})).status,403);
const rejoined=await within('join',{body:{rejoin:joined.rejoin.toLowerCase()}});
assert.equal(rejoined.status,200);
const resumed=await rejoined.json();
assert.equal(resumed.rejoin,joined.rejoin);
assert.notEqual(resumed.secret,guest);
assert.equal((await within('state',{guest})).status,403);
assert.equal((await within('state',{guest:resumed.secret})).status,200);
guest=resumed.secret;
assert.equal((await play('case-1.pdf',{cookie:rejoined.headers.get('set-cookie').split(';')[0]})).status,200);
assert.equal((await command('audit')).status,200);
assert.equal((await play('audit.pdf',{guest})).status,200);
assert.equal((await play('case-1.pdf',{guest})).status,200);
assert.equal((await command('submit')).status,200);
let reaction=await (await command('outcome',{outcome:'WRONG_RETRY'})).json();
assert.equal(reaction.phase,'feedback');
assert.equal((await command('resume')).status,200);
assert.equal((await command('submit')).status,200);
reaction=await (await command('outcome',{outcome:'CORRECT'})).json();
assert.equal(reaction.phase,'closed');
assert.equal((await play(reactionFiles.CORRECT+'.mp4',{cookie:host})).status,200);
assert.equal((await play(reactionFiles.CORRECT+'.mp4',{guest})).status,200);
const licencePlayer=reaction.players[0].id;
assert.equal((await command('licence',{player:licencePlayer,period:'week'})).status,409);
assert.equal((await command('reaction-shown',{id:reaction.reaction.id})).status,200);
assert.equal((await play(reactionFiles.CORRECT+'.mp4',{guest})).status,403);
const grantWeek=await (await command('licence',{player:licencePlayer,period:'week'})).json();
const week=grantWeek.licences[licencePlayer];
assert.equal(week.period,'week');
assert.ok(Math.abs(week.expires-(Date.now()+7*86400000))<2000);
const repeated=await (await command('licence',{player:licencePlayer,period:'year'})).json();
assert.equal(repeated.licences[licencePlayer].code,week.code);
assert.equal((await (await within('state',{guest})).json()).licences,undefined);
assert.equal((await within('room',{guest,body:{type:'licence',player:licencePlayer,period:'year'}})).status,403);
const activateLicence=(code,cookie)=>call('/api/account/activate',{cookie,body:{code}});
assert.equal((await activateLicence(week.code,other)).status,200);
assert.equal((await activateLicence(week.code,bothSession)).status,403);
assert.equal((await db.get('seasons:product:'+second)).expires,week.expires);
assert.equal((await command('reveal')).status,200);
assert.equal((await play('solution.pdf',{guest})).status,403);
const alternate=await (await call(path('create'),{cookie:host,body:{}})).json();
const alternateAction=(type,extra={})=>call(path('room',{room:alternate.code}),{cookie:host,body:{type,...extra}});
await call(path('join',{room:alternate.code}),{body:{name:'Guest'}});
const alternateRoster=await (await call(path('state',{room:alternate.code}),{cookie:host})).json();
assert.equal((await alternateAction('assign',{player:alternateRoster.players[0].id,files:[1,2,3,4,5,6]})).status,200);
for (const step of ['briefing','briefing-shown','start','audit','submit']) assert.equal((await alternateAction(step)).status,200);
const conviction=await (await alternateAction('outcome',{outcome:'CONVICT_ANYWAY'})).json();
assert.equal(conviction.phase,'closed');
assert.equal((await call(path('asset',{room:alternate.code,name:reactionFiles.CONVICT_ANYWAY+'.mp4'}),{cookie:host})).status,200);
assert.equal((await alternateAction('reaction-shown',{id:conviction.reaction.id})).status,200);
const yearPlayer=alternateRoster.players[0].id;
const year=(await (await alternateAction('licence',{player:yearPlayer,period:'year'})).json()).licences[yearPlayer];
assert.equal(year.expires,null);
const newMember='d'.repeat(48);
const newSession=await member(newMember,'d');
const redemption=await activateLicence(year.code,newSession);
assert.equal(redemption.status,200);
assert.ok(Math.abs((await redemption.json()).expires-yearFromNow())<2000);
assert.equal((await alternateAction('reveal')).status,409);
console.log('Mystery Seasons hosted flow, member grants, private delivery and all outcomes passed.');

vault.env.CATALOGUE_REBUILD='1';
const accountPath='/api/admin/account?id='+first;
let account=await (await call(accountPath,{cookie:admin})).json();
assert.ok(account.products.some(item=>item.key==='seasons:host'));
assert.ok(account.products.some(item=>item.key==='seasons:product'));
const saveAccess=changes=>call('/api/admin/account/access',{cookie:admin,body:{
  userId:first,accessRevision:account.accessRevision,changes
}});
assert.equal((await saveAccess([{key:'seasons:product',enabled:true,duration:30}])).status,400);
assert.equal((await saveAccess([
  {key:'seasons:product',enabled:true,duration:7},
  {key:'seasons:host',enabled:true,duration:365}
])).status,200);
const soloGrant=await db.get('seasons:product:'+first);
assert.ok(soloGrant.expires>Date.now()+6*86400000);
assert.ok(soloGrant.expires<=Date.now()+7*86400000);
const hostGrant=await db.get('seasons:host:'+first);
account=await (await call(accountPath,{cookie:admin})).json();
assert.equal((await saveAccess([{key:'seasons:host',enabled:true,duration:7}])).status,200);
assert.deepEqual(await db.get('seasons:host:'+first),hostGrant);
await db.put('seasons:active-edition','terminal-v02');
const restored=await (await call('/api/account/me',{cookie:host})).json();
assert.equal(restored.items.find(item=>item.id==='seasons:host').destination,'/mystery-seasons-game?host=1');
assert.equal(restored.items.find(item=>item.id==='seasons:product').destination,'/mystery-seasons-game?product=1');
const restoredCode=await (await call(path('admin/code'),{cookie:admin,body:{}})).json();
assert.equal((await call('/api/account/activate',{cookie:other,body:restoredCode})).status,200);
assert.equal((await call(path('admin/terminal-release'),{cookie:other})).status,403);
assert.ok((await (await call(path('admin/terminal-release'),{cookie:admin})).json()).missing.length);
console.log('Rebuilt catalog Seasons activation, timed account grants and private release checks passed.');
