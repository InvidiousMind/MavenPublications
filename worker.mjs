import {catalogueBackup} from './catalogue-backup.mjs';
import {productRoots,catalogueApp,productNodeKey,archiveKey,findProductRoot,productArchived,compareMemberProducts} from './product-tree.mjs';
import { seasonsRoute, seasonsHostAccess, seasonsProductAccess, yearFromNow } from './seasons.mjs';
import {noteLevels,notePacks,noteProducts,isNotesProduct,noteSlots,validNotes,notesDestination} from './notes-catalogue.mjs';
import {GOOGLE_CLIENT_ID,verifyGoogleCredential} from './google-identity.mjs';
import {talksSidebar} from './talks-layout.mjs';
const ACCOUNT_PASSWORD_ITERATIONS=100000;
const cardProducts={"maven-talks": "MAVEN Talks", "maven-sat": "MAVEN SAT", "maven-toefl": "MAVEN TOEFL", "maven-ielts": "MAVEN IELTS"};
Object.assign(cardProducts,{"maven-talks-a1": "MAVEN Talks A1", "maven-talks-a2": "MAVEN Talks A2", "maven-talks-b1": "MAVEN Talks B1", "maven-talks-b2": "MAVEN Talks B2", "maven-talks-c1": "MAVEN Talks C1", "maven-talks-c2": "MAVEN Talks C2"});
const gameProducts={"speaking-jeopardy": "MAVEN Speaking Jeopardy original collection", "speaking-jeopardy-a1": "MAVEN Speaking Jeopardy A1", "speaking-jeopardy-a2": "MAVEN Speaking Jeopardy A2", "speaking-jeopardy-b1": "MAVEN Speaking Jeopardy B1", "speaking-jeopardy-b2": "MAVEN Speaking Jeopardy B2", "speaking-jeopardy-c1": "MAVEN Speaking Jeopardy C1", "speaking-jeopardy-c2": "MAVEN Speaking Jeopardy C2"};
const appProducts={"speaking-jeopardy": "MAVEN Speaking Jeopardy", "maven-talks": "MAVEN Talks", "maven-sat": "MAVEN SAT", "maven-toefl": "MAVEN TOEFL", "maven-ielts": "MAVEN IELTS"};
Object.assign(appProducts,cardProducts,gameProducts);
appProducts['maven-notes']='MAVEN Notes';
Object.assign(appProducts,noteProducts);
const cardSections={talks:'MAVEN Talks',sat:'MAVEN SAT',toefl:'MAVEN TOEFL',ielts:'MAVEN IELTS'};
const cardItemId=/^maven-cards--[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*$/;
const cardKey=title=>title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const maxCardBytes=20*1024*1024;
const appDestination=id=>notesDestination(id)||((Object.hasOwn(appProducts,id)||cardItemId.test(id)||catalogueApp.test(id))?'/play/'+id:null);
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function password(code,salt,iterations=100000){const k=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations,hash:'SHA-256'},k,256));}
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;};
const json=(v,status=200,extra={})=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});
function memberResourcePage(path,returnHash){
 const back=/^#products(?:\/[a-z0-9:-]+)*$/.test(returnHash||'')?returnHash:'#products';
 return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MAVEN learning resource</title>
<style>
*{box-sizing:border-box}body{margin:0;display:flex;flex-direction:column;height:100vh;height:100dvh;background:#fdfbf5;color:#183c65;font:16px system-ui}
nav{flex:none;padding:4px 16px;border-bottom:1px solid #d8dce0}nav a{display:inline-flex;align-items:center;min-height:44px;color:inherit;font-weight:600}
iframe{flex:1;display:block;width:100%;min-height:0;border:0}
</style></head><body>
<nav aria-label="Member navigation"><a href="/account${back}">← Back to My Products</a></nav>
<iframe title="MAVEN learning resource" src="${path}?view=content" allow="fullscreen"></iframe>
</body></html>`,{headers:{
  'content-type':'text/html; charset=utf-8','cache-control':'private, no-store',
  'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'same-origin'
 }});
}
const cookie=(token,age)=>`__Host-maven=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const slug=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(s);
const istanbulDate=(ms=Date.now())=>new Date(ms+10800000).toISOString().slice(0,10);
export function annualExpiry(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid purchase date');const [y,m,d]=date.split('-').map(Number),v=new Date(Date.UTC(y,m-1,d));if(v.toISOString().slice(0,10)!==date)throw Error('Invalid purchase date');const last=new Date(Date.UTC(y+1,m,0)).getUTCDate();return Date.UTC(y+1,m-1,Math.min(d,last))-10800000;}
const expiresAt=v=>v.expires||annualExpiry(v.purchaseDate||istanbulDate(v.created));
const freeMysteryIds=['the-last-recording', 'the-empty-frame', 'the-guest-in-room-nine', 'the-silver-laurel', 'the-final-rehearsal', 'the-bridge-that-never-existed', 'the-passenger-who-never-sailed', 'the-thirteenth-photograph', 'the-ninth-sample', 'the-last-toast'];
const originalCaseOrder={'the-last-recording':0,'the-empty-frame':1,'the-guest-in-room-nine':2};
const sortCases=records=>records.sort((a,b)=>(a.sortOrder??originalCaseOrder[a.caseId]??Number.MAX_SAFE_INTEGER)-(b.sortOrder??originalCaseOrder[b.caseId]??Number.MAX_SAFE_INTEGER)||(a.created||0)-(b.created||0)||a.caseId.localeCompare(b.caseId));

export default {async fetch(request,env){const url=new URL(request.url);if((url.pathname.startsWith('/api/')||url.pathname.startsWith('/play/'))){if(!env.VAULT)return json({error:'The case portal is not configured yet.'},503);return env.VAULT.get(env.VAULT.idFromName('maven-case-vault-v1')).fetch(request);}const response=await env.ASSETS.fetch(request);if(['/portal.html','/portal','/account.html','/account'].includes(url.pathname)){const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');if(['/account','/account.html'].includes(url.pathname))headers.set('Cross-Origin-Opener-Policy','same-origin-allow-popups');return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}return response;}};
export class CaseVault{
 constructor(state,env){this.state=state;this.db=state.storage;this.env=env;}
 async reserveDisplayName(tx,userId,base){
 base=base.normalize('NFC').trim().replace(/\s+/g,' ');let candidate=base,index=0;
 while(true){const key='display-name:'+await hash(candidate.toLowerCase()),owner=await tx.get(key);if(!owner||owner===userId){await tx.put(key,userId);return candidate;}candidate=base+' ('+(++index)+')';}
 }
 async memberDisplayName(tx,userId,user,profileName){
 const base=profileName||user.profileName||user.displayName;if(!base)return null;
 if(user.profileName===base&&user.displayName)return user.displayName;
 if(user.displayName){const old='display-name:'+await hash(user.displayName.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase());if(await tx.get(old)===userId)await tx.delete(old);}
 return this.reserveDisplayName(tx,userId,base);
 }
 async ensureDisplayNames(){if(await this.db.get('display-names-ready'))return;await this.db.transaction(async tx=>{if(await tx.get('display-names-ready'))return;const accounts=[];let after;while(true){const rows=await tx.list({prefix:'account:',limit:500,...(after?{startAfter:after}:{})});accounts.push(...rows);if(rows.size<500)break;after=[...rows.keys()].at(-1);}accounts.sort((a,b)=>(a[1].created||0)-(b[1].created||0)||a[0].localeCompare(b[0]));for(const [key,user]of accounts){if(!user.displayName)continue;const base=user.profileName||user.displayName,displayName=await this.reserveDisplayName(tx,key.slice(8),base);await tx.put(key,{...user,profileName:base,displayName});}await tx.put('display-names-ready',true);});}
 async ensureCases(){await this.state.blockConcurrencyWhile(async()=>{if(!await this.db.get('case:the-last-recording'))await this.db.put('case:the-last-recording',{caseId:'the-last-recording',title:'The Last Recording',synopsis:'A title in the MAVEN Mysteries mystery-sheet series.',status:'draft',created:Date.now(),updated:Date.now()});});}
 async alarm(){const now=Date.now();for(const prefix of ['session:','rate:','google-nonce:','seasons:room:']){const rows=await this.db.list({prefix});for(const [key,v]of rows)if(v.expires<now)await this.db.delete(key);}await this.db.setAlarm(now+3600000);}
 async session(req){const token=(req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-maven=([a-f0-9]{48})(?:;|$)/)?.[1];if(!token)return null;const s=await this.db.get('session:'+await hash(token));if(!s||s.expires<Date.now())return null;if(s.role==='admin'){const master=await this.db.get('master');if(master?.version!==s.version)return null;}else if(s.role==='customer'){const user=await this.db.get('account:'+s.userId);if(!user||user.version!==s.version)return null;}else{const buyer=await this.db.get('buyer:'+s.codeHash);if(!buyer||buyer.ownerId||buyer.revoked||expiresAt(buyer)<=Date.now()||s.accessVersion!==buyer.accessVersion||s.caseId!==buyer.caseId||(s.productId||'mysteries')!==(buyer.productId||'mysteries'))return null;}return s;}
 async loginSession(s,age=28800){const token=random();await this.db.put('session:'+await hash(token),{...s,expires:Date.now()+age*1000});await this.db.setAlarm(Date.now()+3600000);return json({role:s.role,productId:s.productId||null,destination:s.role==='customer'?'/account':appDestination(s.productId)},200,{'set-cookie':cookie(token,age)});}
 async activeGrants(s){if(s?.role!=='customer')return [];const grants=await this.db.list({prefix:'grant:'+s.userId+':',limit:1000}),items=[];for(const [key,g]of grants){const codeHash=key.split(':')[2],buyer=await this.db.get('buyer:'+codeHash);if(buyer&&buyer.ownerId===s.userId&&buyer.accessVersion===g.accessVersion)items.push({codeHash,buyer,g});}return items;}
 async cardCatalogue(db=this.db){
  const [sections,items]=await Promise.all([db.list({prefix:'card-section:'}),db.list({prefix:'card-item:'})]);
  return {
   sections:[...Object.entries(cardSections).map(([id,title])=>({id,title})),...sections.values()],
   items:[...Object.entries(cardProducts).map(([id,title])=>({id,title,section:id.split('-')[1]})),...items.values()]
  };
 }
 get rebuiltCatalogue(){return this.env.CATALOGUE_REBUILD==='1';}
 async productTree(db=this.db,includeLegacy=false){
  if(this.rebuiltCatalogue&&!includeLegacy){
   const [saved,archived]=await Promise.all([db.list({prefix:'product-node:'}),db.list({prefix:'product-archive:'})]);
   return new Map([...saved.values()].filter(node=>node.catalogueVersion===2).map(node=>[node.id,{...node,archived:archived.has(archiveKey(node.id))}]));
  }
  const [saved,archived,cards,cases]=await Promise.all([
   db.list({prefix:'product-node:'}),db.list({prefix:'product-archive:'}),
   this.cardCatalogue(db),db.list({prefix:'case:'})
  ]);
  const rows=productRoots.map(root=>({...root,kind:'product',parent:null}));
  for(const section of cards.sections)rows.push({id:'cards:'+section.id,title:section.title,kind:'category',parent:'cards'});
  for(const item of cards.items)rows.push({...item,kind:'app',parent:'cards:'+item.section,upload:'card'});
  for(const [id,title] of Object.entries(gameProducts))rows.push({id,title,kind:'app',parent:'jeopardy',upload:'game'});
  rows.push({id:'maven-notes',title:'Complete Notes collection',kind:'item',parent:'notes'});
  for(const level of noteLevels){
   const parent='notes:'+level;
   rows.push({id:parent,title:level.toUpperCase(),kind:'category',parent:'notes'});
   for(const [pack,title] of Object.entries(notePacks))rows.push({id:'maven-notes-'+level+'-'+pack,title,kind:'item',parent});
  }
  for(const record of cases.values())rows.push({id:'case:'+record.caseId,title:record.title,kind:'item',parent:'mysteries'});
  rows.push({id:'seasons:s1',title:'Season 1',kind:'category',parent:'seasons'},
   {id:'seasons:s1:e1',title:'Episode 1: The Last Loan',kind:'category',parent:'seasons:s1'},
   {id:'seasons:host',title:'Host access',kind:'item',parent:'seasons:s1:e1'},
   {id:'seasons:product',title:'Solo access',kind:'item',parent:'seasons:s1:e1'});
  for(const node of saved.values())rows.push(node);
  return new Map(rows.map(node=>[node.id,{...node,archived:archived.has(archiveKey(node.id))}]));
 }
 async catalogueRoute(req,post){
  if(!post){
   await this.ensureCases();
   const nodes=await this.productTree();
   return json({catalogueVersion:this.rebuiltCatalogue?2:1,nodes:[...nodes.values()].sort(compareMemberProducts).map(node=>({...node,inactive:productArchived(nodes,node.id)}))});
  }
  const {action,id,parent=null,title:input,kind,description='',image,neighbor,direction,layout}=await req.json();
  const editing=action==='edit';
  const title=typeof input==='string'?input.trim():'';
  if((editing||kind==='product')&&(typeof description!=='string'||description.length>3000||
   (image!==undefined&&image!==null&&(typeof image!=='string'||image.length>120000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)))))
   return json({error:'Use a description of up to 3,000 characters and a valid product image.'},400);
  return this.db.transaction(async tx=>{
   const nodes=await this.productTree(tx);
   const hasActiveSibling=(parent,title,exclude)=>[...nodes.values()].some(node=>
    node.id!==exclude&&!node.archived&&node.parent===parent&&node.title.toLowerCase()===title.toLowerCase());
   if(action==='move-member-product'||action==='set-member-layout'){
    const entry=nodes.get(id);
    if(!this.rebuiltCatalogue||entry?.catalogueVersion!==2)return json({error:'Select an existing catalog entry.'},404);
    if(action==='set-member-layout'){
     if(!['product','category'].includes(entry.kind)||!['cards','list'].includes(layout))
      return json({error:'Select a product or category and a layout.'},400);
     const {archived,...persisted}=entry;
     await tx.put(productNodeKey(id),{...persisted,memberLayout:layout});
     return json({id});
    }
    if(!['up','down'].includes(direction))return json({error:'Choose a direction.'},400);
    const siblings=[...nodes.values()].filter(node=>node.parent===entry.parent).sort(compareMemberProducts);
    const index=siblings.findIndex(node=>node.id===id);
    const target=index+(direction==='up'?-1:1);
    if(!siblings[target]||siblings[target].id!==neighbor)
     return json({error:'The display order changed. Reload the list and try again.'},409);
    [siblings[index],siblings[target]]=[siblings[target],siblings[index]];
    for(const [memberOrder,node] of siblings.entries()){
     if(node.memberOrder===memberOrder)continue;
     const {archived,...persisted}=node;
     await tx.put(productNodeKey(node.id),{...persisted,memberOrder});
    }
    return json({id});
   }
   if(action==='archive'||action==='restore'){
    const entry=nodes.get(id);
    if(!entry)return json({error:'Select an existing entry.'},404);
    if(action==='archive')await tx.put(archiveKey(id),true);
    else{
     if(entry.archived&&hasActiveSibling(entry.parent,entry.title,id))
      return json({error:'An active entry already uses this title. Archive that entry before restoring this one.'},409);
     await tx.delete(archiveKey(id));
    }
    return json({id});
   }
   if(editing){
    const entry=nodes.get(id);
    if(!entry||entry.kind!=='product'||entry.catalogueVersion!==2)return json({error:'Select a main product.'},404);
    if(!title||title.length>100)return json({error:'Enter a title of up to 100 characters.'},400);
    if(hasActiveSibling(null,title,id))return json({error:'An active entry already uses this title.'},409);
    const {archived,...persisted}=entry;
    await tx.put(productNodeKey(id),{...persisted,title,description:description.trim(),...(image===undefined?{}:{image})});
    return json({id});
   }
   if(action!=='create'||!title||title.length>100||
    !(parent===null?kind==='product':nodes.has(parent)&&['category','app'].includes(kind)))
    return json({error:'Choose a parent and enter a title of up to 100 characters.'},400);
   if(this.rebuiltCatalogue&&nodes.get(parent)?.kind==='app')return json({error:'Add apps and subcategories under a main product or category.'},400);
   if(parent&&productArchived(nodes,parent))return json({error:'Restore the parent before adding entries.'},409);
   if(hasActiveSibling(parent,title))return json({error:'An active entry already uses this title. Open it above or use a different title.'},409);
   const newId=(kind==='app'?'catalogue-app-':'catalogue-node-')+random();
   await tx.put(productNodeKey(newId),{id:newId,parent,title,kind,...(this.rebuiltCatalogue?{catalogueVersion:2}:{}),...(kind==='product'?{description:description.trim(),image:image||null}:{}),...(kind==='app'?{upload:'card'}:{})});
   return json({id:newId},201);
  });
 }
 async rebuiltMemberProducts(s,user){
  const [tree,grants,legacyTree,uploads]=await Promise.all([
   this.productTree(),this.activeGrants(s),this.productTree(this.db,true),this.db.list({prefix:'card-app:catalogue-app-'})
  ]);
  const catalog=[...tree.values()].filter(node=>!productArchived(tree,node.id)).sort(compareMemberProducts);
  const access=new Map();
  for(const {buyer} of grants){
   const productId=buyer.productId||'mysteries';
   if(buyer.revoked||productId==='mysteries'&&freeMysteryIds.includes(buyer.caseId))continue;
   const key=productId==='mysteries'?'case:'+buyer.caseId:productId;
   const expires=expiresAt(buyer);
   if(!access.has(key)||access.get(key)<expires)access.set(key,expires);
  }
  const items=[];
  for(const node of catalog){
   if(node.kind!=='app')continue;
   const ready=uploads.has('card-app:'+node.id);
   const expires=access.get(node.id)||null;
   const vip=user.vip&&ready;
   const status=vip||expires>Date.now()?'active':expires?'expired':'other';
   items.push({id:node.id,productId:node.id,title:node.title,ready,status,vip,expires:vip?null:expires,destination:status==='active'&&ready?'/play/'+node.id:null});
   access.delete(node.id);
  }
  for(const [id,expires] of access){
   const title=tree.get(id)?.title||legacyTree.get(id)?.title||appProducts[id];
   if(title)items.push({id,productId:id,title,status:'expired',ready:false,expires,destination:null});
  }
  const seasonsReady=await this.db.get('seasons:active-edition')==='terminal-v02';
  for(const [kind,title] of [['host','The Last Loan · Host license'],['product','The Last Loan · Solo license']]){
   const id='seasons:'+kind;
   const grant=await this.db.get(id+':'+s.userId);
   if(grant&&!grant.revoked){
    const active=grant.expires>Date.now();
    items.push({id,productId:id,title,status:active?'active':'expired',ready:seasonsReady,expires:grant.expires,
     destination:active&&seasonsReady?'/mystery-seasons-game?'+(kind==='host'?'host':'product')+'=1':null});
   }
  }
  return json({username:user.username,displayName:user.profileName||null,vip:!!user.vip,items,freeItems:[],catalogueVersion:2,
   productTree:catalog.map(({image,...node})=>node),googleLinked:!!user.googleIdentityKey,googleEmail:user.googleEmail||null});
 }
 async vipProduct(productId,caseId){if(catalogueApp.test(productId))return !!await this.db.get(productNodeKey(productId))&&!!await this.db.get('card-app:'+productId)&&!productArchived(await this.productTree(),productId);return productId==='mysteries'?(await this.db.get('case:'+caseId))?.status==='published':Object.hasOwn(appProducts,productId)||(cardItemId.test(productId)&&!!await this.db.get('card-item:'+productId)&&!!await this.db.get('card-app:'+productId));}
 async hasAccess(s,productId,caseId){if(!s)return false;if(s.role==='admin')return true;if(this.rebuiltCatalogue){const tree=await this.productTree();if(!tree.has(productId)||productArchived(tree,productId))return false;}if(s.role==='customer'&&(await this.db.get('account:'+s.userId))?.vip&&await this.vipProduct(productId,caseId))return true;if(s.role==='customer'&&productId==='mysteries'&&freeMysteryIds.includes(caseId)&&(await this.db.get('case:'+caseId))?.status==='published')return true;if(s.role==='buyer')return(s.productId||'mysteries')===productId&&(productId!=='mysteries'||s.caseId===caseId);if(isNotesProduct(productId)&&productId!=='maven-notes'&&await this.hasAccess(s,'maven-notes'))return true;return(await this.activeGrants(s)).some(({buyer:b})=>!b.revoked&&expiresAt(b)>Date.now()&&(b.productId||'mysteries')===productId&&(productId!=='mysteries'||b.caseId===caseId));}
 async activate(s,code){if(s?.role!=='customer')return json({error:'Sign in to your customer account first.'},401);if(typeof code!=='string'||code.length<16||code.length>80)return json({error:'Invalid or expired code.'},401);const codeHash=await hash(code),key='buyer:'+codeHash;let result;await this.db.transaction(async tx=>{const account=await tx.get('account:'+s.userId);if(!account||account.version!==s.version){result={error:'Please sign in again.',status:401};return;}const b=await tx.get(key);if(!b||b.revoked||expiresAt(b)<=Date.now()){result={error:'Invalid or expired code.',status:401};return;}if(b.ownerId&&b.ownerId!==s.userId){result={error:'This code has already been activated on another account.',status:409};return;}const grantKey='grant:'+s.userId+':'+codeHash,old=await tx.get(grantKey);if(!old){const count=await tx.list({prefix:'grant:'+s.userId+':',limit:1000});if(count.size>=1000){result={error:'Your account has reached its activation limit. Contact MAVEN Publications.',status:409};return;}}await tx.put(key,{...b,ownerId:s.userId});await tx.put(grantKey,{accessVersion:b.accessVersion,activated:old?.accessVersion===b.accessVersion?old.activated:Date.now()});if(old?.accessVersion!==b.accessVersion){const user=await tx.get('account:'+s.userId);await tx.put('account:'+s.userId,{...user,accessRevision:(user.accessRevision||0)+1});}result={ok:true,role:'customer',productId:b.productId||'mysteries',destination:appDestination(b.productId)||'/account?case='+encodeURIComponent(b.caseId)};});if(result.error)return json({error:result.error},result.status);return json(result);}
 async accessCatalogue(cards){cards??=await this.cardCatalogue();await this.ensureCases();const products=Object.entries(appProducts).map(([productId,title])=>({key:'app:'+productId,productId,title,group:(productId==='maven-talks'||productId.startsWith('maven-talks-'))?'MAVEN Cards / MAVEN Talks':Object.hasOwn(cardProducts,productId)?'MAVEN Cards':isNotesProduct(productId)?'MAVEN Notes':'MAVEN Speaking Jeopardy',caseId:null}));
 const sections=new Map(cards.sections.map(section=>[section.id,section.title]));
 for(const item of cards.items)if(cardItemId.test(item.id))products.push({key:'app:'+item.id,productId:item.id,title:sections.get(item.section)+' / '+item.title,group:'MAVEN Cards',caseId:null});
 const tree=await this.productTree();
 const seasonsProducts=[['host','Host access'],['product','Solo access']].map(([kind,label])=>({
  key:'seasons:'+kind,productId:'maven-mystery-seasons',title:'Season 1 · Episode 1: The Last Loan · '+label,
  group:'MAVEN Mystery Seasons',seasonsAccess:true,archived:productArchived(tree,'seasons:'+kind)
 }));
 if(this.rebuiltCatalogue)return [...tree.values()].filter(node=>node.kind==='app').map(node=>({key:'app:'+node.id,productId:node.id,title:node.title,group:findProductRoot(tree,node.id)?.title||'Products',caseId:null,archived:productArchived(tree,node.id)})).concat(seasonsProducts);
 for(const node of tree.values())if(catalogueApp.test(node.id))products.push({key:'app:'+node.id,productId:node.id,title:node.title,group:findProductRoot(tree,node.id)?.title||'Products',caseId:null});
 const cases=await this.db.list({prefix:'case:',limit:500});for(const c of sortCases([...cases.values()]).filter(c=>!freeMysteryIds.includes(c.caseId)))products.push({key:'case:'+c.caseId,productId:'mysteries',caseId:c.caseId,title:c.title,group:'MAVEN Classic Mysteries',caseStatus:c.status});products.push(...seasonsProducts);return products.map(product=>({...product,archived:productArchived(tree,product.caseId?'case:'+product.caseId:product.seasonsAccess?product.key:product.productId)}));}
 async managedAccount(userId){const user=await this.db.get('account:'+userId);if(!user)return null;const grants=await this.activeGrants({role:'customer',userId}),catalogue=await this.accessCatalogue();return{id:userId,username:user.username,displayName:user.displayName||null,created:user.created,vip:!!user.vip,passwordResetAt:user.passwordResetAt||null,googleLinked:!!user.googleIdentityKey,googleEmail:user.googleEmail||null,accessRevision:user.accessRevision||0,defaultExpiresOn:istanbulDate(annualExpiry(istanbulDate())),products:await Promise.all(catalogue.map(async product=>{if(product.seasonsAccess){const grant=await this.db.get(product.key+':'+userId),enabled=!!grant&&!grant.revoked&&grant.expires>Date.now();return{...product,enabled,status:enabled?'active':grant?.revoked?'revoked':grant?'expired':'available',expires:grant?.expires??null,directAccess:enabled};}const rows=grants.filter(({buyer:b})=>product.key===(b.productId==='mysteries'||!b.productId?'case:'+b.caseId:'app:'+b.productId)),active=rows.filter(({buyer:b})=>!b.revoked&&expiresAt(b)>Date.now());const vipAccess=!!user.vip&&(product.productId!=='mysteries'||product.caseStatus==='published');return{...product,vipAccess,enabled:vipAccess||!!active.length,status:vipAccess?'active':active.length?'active':rows.some(({buyer:b})=>!b.revoked)?'expired':rows.length?'revoked':'available',expires:vipAccess?null:active.length?Math.max(...active.map(({buyer:b})=>expiresAt(b))):rows.length?Math.max(...rows.map(({buyer:b})=>expiresAt(b))):null,codeAccess:active.filter(({buyer:b})=>b.source!=='admin').length,directAccess:active.some(({buyer:b})=>b.source==='admin')};}))};}
 async noteRows(level,pack,admin=false){const saved=await this.db.list({prefix:'notes:'+level+':'+pack+':',limit:500}),base=noteSlots(level,pack),map=new Map(base.map(v=>[v.id,{...v,ready:false}]));for(const v of saved.values()){if(!admin&&v.status!=='published')continue;map.set(v.id,{id:v.id,title:v.title,category:v.category,order:v.order,status:v.status,ready:true,updated:v.updated});}return [...map.values()].sort((a,b)=>a.category.localeCompare(b.category)||(a.order||0)-(b.order||0)||a.title.localeCompare(b.title));}
 async deleteCustomerAccount(userId,expectedVersion){
 let deleted=false;await this.db.transaction(async tx=>{
  const current=await tx.get('account:'+userId);if(!current||current.version!==expectedVersion)return;
  const grants=await tx.list({prefix:'grant:'+userId+':',limit:1000});
  for(const [key] of grants){const buyerKey='buyer:'+key.split(':')[2],buyer=await tx.get(buyerKey);if(buyer?.ownerId===userId){if(buyer.source==='admin')await tx.delete(buyerKey);else{const {ownerId,customerId,label,...record}=buyer;await tx.put(buyerKey,{...record,label:'Deleted account',revoked:true,accessVersion:random()});}}await tx.delete(key);}
  const sessions=await tx.list({prefix:'session:'});for(const [key,session] of sessions)if(session.role==='customer'&&session.userId===userId)await tx.delete(key);
  const nameKey='account-name:'+await hash(current.username);if(await tx.get(nameKey)===userId)await tx.delete(nameKey);
  if(current.displayName){const displayKey='display-name:'+await hash(current.displayName.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase());if(await tx.get(displayKey)===userId)await tx.delete(displayKey);}
  if(current.googleIdentityKey&&await tx.get(current.googleIdentityKey)===userId)await tx.delete(current.googleIdentityKey);
  await tx.delete('seasons:host:'+userId);
  await tx.delete('seasons:product:'+userId);
  await tx.delete('account:'+userId);deleted=true;
 });
 return deleted;
 }
 async googleChallenge(req){
 if(await this.limited(req,'google-challenge'))return json({error:'Too many attempts. Try again later.'},429);
 const body=await req.text();if(body.length>2048)return json({error:'Invalid request.'},400);const b=JSON.parse(body),s=await this.session(req),intent=b.intent==='link'?'link':'login';
 if(intent==='link'){
  if(s?.role!=='customer')return json({error:'Sign in to your existing MAVEN account before linking Google.'},401);
  const user=await this.db.get('account:'+s.userId);if(user.googleIdentityKey)return json({error:'Google is already linked to this account.'},409);
  if(user.digest&&(typeof b.password!=='string'||b.password.length>200||!equal(await password(b.password,user.salt,user.passwordIterations||600000),user.digest)))return json({error:'Enter your current MAVEN password to link Google.'},401);
 }
 const nonce=random();await this.db.put('google-nonce:'+await hash(nonce),{intent,...(intent==='link'?{userId:s.userId,version:s.version}:{}),expires:Date.now()+600000});await this.db.setAlarm(Date.now()+3600000);
 return json({clientId:GOOGLE_CLIENT_ID,nonce},200,{'set-cookie':`__Host-maven-google=${nonce}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=600`});
 }
 async googleAuth(req){
 if(await this.limited(req,'google-login'))return json({error:'Too many attempts. Try again later.'},429);
 const body=await req.text();if(body.length>20000)return json({error:'Invalid Google response.'},400);const b=JSON.parse(body),nonce=(req.headers.get('cookie')||'').match(/(?:^|;\s*)__Host-maven-google=([a-f0-9]{48})(?:;|$)/)?.[1];
 if(!nonce||!equal(nonce,b.nonce)||typeof b.credential!=='string'||b.credential.length>16000)return json({error:'Refresh this page and try Google sign-in again.'},401);
 const key='google-nonce:'+await hash(nonce),challenge=await this.db.get(key);if(!challenge||challenge.expires<=Date.now())return json({error:'Google sign-in expired. Refresh this page and try again.'},401);
 let identity;try{identity=await verifyGoogleCredential(b.credential,nonce);}catch{return json({error:'Google sign-in could not be verified. Refresh the page and try again.'},401);}
 const currentSession=await this.session(req),identityKey='google-identity:'+await hash(identity.subject),newId=random(),newUsername='member-'+random().slice(0,16);let result;
 await this.db.transaction(async tx=>{
  const active=await tx.get(key);if(!active||active.expires<=Date.now()){result={error:'Google sign-in expired or was already used.',status:401};return;}
  await tx.delete(key);const linkedId=await tx.get(identityKey);if(active.intent==='login'&&currentSession?.role==='customer'&&linkedId!==currentSession.userId){result={error:'You are already signed in. Link Google in Account settings, or sign out first.',status:409};return;}
  if(active.intent==='link'){
   if(currentSession?.role!=='customer'||currentSession.userId!==active.userId||currentSession.version!==active.version){result={error:'Your MAVEN sign-in changed. Sign in again before linking.',status:401};return;}
   const user=await tx.get('account:'+active.userId);if(!user||user.version!==active.version){result={error:'Your account changed. Sign in again.',status:401};return;}
   if(linkedId&&linkedId!==active.userId||user.googleIdentityKey&&user.googleIdentityKey!==identityKey){result={error:'This Google account is already linked to a different MAVEN account.',status:409};return;}
   const displayName=await this.memberDisplayName(tx,active.userId,user,identity.displayName);const version=random();await tx.put(identityKey,active.userId);await tx.put('account:'+active.userId,{...user,googleIdentityKey:identityKey,googleEmail:identity.email,displayName,profileName:identity.displayName||user.profileName||user.displayName||null,version});result={userId:active.userId,version,username:user.username,displayName:user.displayName||null,linked:true};return;
  }
  if(linkedId){const user=await tx.get('account:'+linkedId);if(!user||user.googleIdentityKey!==identityKey){result={error:'Unable to open this account. Contact MAVEN Publications.',status:409};return;}const displayName=await this.memberDisplayName(tx,linkedId,user,identity.displayName);await tx.put('account:'+linkedId,{...user,googleEmail:identity.email,displayName,profileName:identity.displayName||user.profileName||user.displayName||null});result={userId:linkedId,version:user.version,username:user.username};return;}
  const nameKey='account-name:'+await hash(newUsername);if(await tx.get(nameKey)){result={error:'Please try Google sign-in again.',status:409};return;}
  const displayName=identity.displayName?await this.reserveDisplayName(tx,newId,identity.displayName):null;const version=random();await tx.put(identityKey,newId);await tx.put(nameKey,newId);await tx.put('account:'+newId,{username:newUsername,googleIdentityKey:identityKey,googleEmail:identity.email,displayName,profileName:identity.displayName||null,version,created:Date.now()});result={userId:newId,version,username:newUsername,created:true};
 });
 if(result.error)return json({error:result.error},result.status);
 const response=await this.loginSession({role:'customer',userId:result.userId,version:result.version,authMethod:'google',authTime:Date.now()},b.remember?2592000:28800);
 return json({...await response.json(),username:result.username,created:!!result.created,linked:!!result.linked},200,{'set-cookie':response.headers.get('set-cookie')});
 }
 async limited(req,kind){const ip=req.headers.get('CF-Connecting-IP')||'unknown';const key='rate:'+kind+':'+await hash(ip)+':'+Math.floor(Date.now()/900000);let n;await this.db.transaction(async tx=>{const r=await tx.get(key)||{count:0,expires:Date.now()+1800000};r.count++;n=r.count;await tx.put(key,r);});await this.db.setAlarm(Date.now()+3600000);return n>10;}
 async fetch(req){const path=new URL(req.url).pathname;if(path.startsWith('/api/seasons/'))return seasonsRoute(this,req);try{if(req.method==='POST'&&req.body){const reader=req.body.getReader(),parts=[],isCardUpload=path==='/api/admin/card-app',maxBytes=isCardUpload?maxCardBytes+65536:6*1024*1024;let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes){await reader.cancel();return json({error:isCardUpload?'HTML app exceeds the 20 MB upload limit.':'Request too large. Maximum PDF size is 5 MB.'},413);}parts.push(value);}const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}req=new Request(req,{body:bytes});}return await this.route(req);}catch(e){if(e instanceof SyntaxError)return json({error:'Invalid request.'},400);console.error('Case portal request failed');return json({error:'The request could not be completed. Please try again.'},500);}}
 async route(req){const u=new URL(req.url),p=u.pathname,post=req.method==='POST';if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed.'},405);
 if(post&&req.headers.get('origin')!==u.origin)return json({error:'Request origin rejected.'},403);
 if(post&&p!=='/api/admin/card-app'&&Number(req.headers.get('content-length')||0)>6*1024*1024)return json({error:'File exceeds 5 MB.'},413);
 await this.ensureDisplayNames();
 if(p==='/api/products/catalogue'&&!post&&this.rebuiltCatalogue){
  const tree=await this.productTree();
  const nodes=[...tree.values()].filter(node=>!node.parent&&!node.archived)
   .map(({id,title,description,image})=>({id,title,description,image:image?'/api/products/image/'+id:null}));
  return json({catalogueVersion:2,nodes});
 }
 if(p.startsWith('/api/products/image/')&&!post&&this.rebuiltCatalogue){
  const id=p.slice('/api/products/image/'.length);
  if(!/^catalogue-node-[a-f0-9]{48}$/.test(id))return json({error:'Image unavailable.'},404);
  const [node,archived]=await Promise.all([this.db.get(productNodeKey(id)),this.db.get(archiveKey(id))]);
  if(node?.catalogueVersion!==2||node.kind!=='product'||!node.image||archived)return json({error:'Image unavailable.'},404);
  return new Response(Uint8Array.from(atob(node.image.split(',')[1]),value=>value.charCodeAt(0)),
   {headers:{'content-type':'image/jpeg','cache-control':'no-store','x-content-type-options':'nosniff'}});
 }
 if(p==='/api/products/catalogue'&&!post){
  const [tree,uploads]=await Promise.all([this.productTree(),this.db.list({prefix:'card-app:catalogue-app-'})]);
  const visible=new Set(productRoots.filter(root=>!productArchived(tree,root.id)).map(root=>root.id));
  for(const node of tree.values()){
   if(!catalogueApp.test(node.id)||!uploads.has('card-app:'+node.id)||productArchived(tree,node.id))continue;
   let current=node;
   while(current){visible.add(current.id);current=tree.get(current.parent);}
  }
  return json({nodes:[...visible].map(id=>tree.get(id)),hiddenCardSections:[...tree.values()].filter(node=>node.parent==='cards'&&node.id.startsWith('cards:')&&productArchived(tree,node.id)).map(node=>node.id.slice(6))});
 }
 if(p==='/api/cards/catalogue'&&!post){
  if(this.rebuiltCatalogue)return json({sections:[],items:[]});
  const [cards,uploads]=await Promise.all([this.cardCatalogue(),this.db.list({prefix:'card-app:maven-cards--'})]);
  const tree=await this.productTree();
  const items=cards.items.filter(item=>uploads.has('card-app:'+item.id)&&!productArchived(tree,item.id));
  return json({sections:cards.sections.filter(section=>items.some(item=>item.section===section.id)),items});
 }
 if(p==='/api/account/google/challenge'&&post)return this.googleChallenge(req);
 if(p==='/api/account/google'&&post)return this.googleAuth(req);
 if(['/api/account/register','/api/account/login','/api/account/recover','/api/account/password'].includes(p)&&post)return json({error:'Use Google to create an account or sign in.'},403);
 if(p==='/api/login'&&post){if(await this.limited(req,'login'))return json({error:'Too many attempts. Try again in 15 minutes.'},429);
 const body=await req.text();if(body.length>2048)return json({error:'Invalid request.'},400);const b=JSON.parse(body),code=String(b.code||'');if(code.length<16||code.length>200)return json({error:'Invalid code.'},401);
 if(b.role==='admin'){
 await this.state.blockConcurrencyWhile(async()=>{if(!await this.db.get('master')&&this.env.ADMIN_BOOTSTRAP_CODE?.length>=16){const salt=random();await this.db.put('master',{salt,digest:await password(this.env.ADMIN_BOOTSTRAP_CODE,salt),version:random()});}});
 // A Cloudflare account owner may supply a fresh, one-use recovery secret.
 if(typeof this.env.ADMIN_RESET_CODE==='string'&&this.env.ADMIN_RESET_CODE.length>=16&&this.env.ADMIN_RESET_CODE.length<=200&&equal(code,this.env.ADMIN_RESET_CODE)){
 await this.state.blockConcurrencyWhile(async()=>{
 const fingerprint=await hash(this.env.ADMIN_RESET_CODE),usedKey='admin-reset-used:'+fingerprint;
 if(!await this.db.get(usedKey)){const salt=random(),digest=await password(code,salt);
 await this.db.transaction(async tx=>{if(await tx.get(usedKey))return;await tx.put('master',{salt,digest,version:random()});await tx.put(usedKey,{usedAt:Date.now()});});}
 });
 }
 const m=await this.db.get('master');if(!m)return json({error:'Admin setup is pending. Set ADMIN_BOOTSTRAP_CODE in Cloudflare.'},503);if(!equal(await password(code,m.salt),m.digest))return json({error:'Invalid code.'},401);return this.loginSession({role:'admin',version:m.version});
 }
 if(this.rebuiltCatalogue)return json({error:'Ask an administrator to grant access to an app.'},403);
 const current=await this.session(req);if(current?.role==='customer')return this.activate(current,code);const codeHash=await hash(code),bought=await this.db.get('buyer:'+codeHash);if(!bought||bought.revoked||expiresAt(bought)<=Date.now())return json({error:'Invalid or expired code.'},401);if(bought.ownerId)return json({error:'This code is activated. Sign in to your customer account to open it.'},401);return this.loginSession({role:'buyer',codeHash,caseId:bought.caseId,productId:bought.productId||'mysteries',accessVersion:bought.accessVersion});}
 if(p==='/api/cases'&&!post){await this.ensureCases();const tree=await this.productTree(),records=await this.db.list({prefix:'case:',limit:500});return json({cases:sortCases(Array.from(records.values())).filter(c=>c.status==='published'&&!productArchived(tree,'case:'+c.caseId)).map(({caseId,title,synopsis})=>({caseId,title,synopsis}))});}
 const s=await this.session(req);
 if(p==='/api/logout'&&post){const token=(req.headers.get('cookie')||'').match(/__Host-maven=([a-f0-9]{48})/)?.[1];if(token)await this.db.delete('session:'+await hash(token));return json({ok:true},200,{'set-cookie':cookie('',0)});}
 if(p.startsWith('/play/')&&(Object.hasOwn(cardProducts,p.slice(6))||(cardItemId.test(p.slice(6))&&await this.db.get('card-item:'+p.slice(6)))||(catalogueApp.test(p.slice(6))&&await this.db.get(productNodeKey(p.slice(6)))))&&!post){const productId=p.slice(6);if(!s)return new Response(null,{status:303,headers:{location:u.origin+'/maven-cards?access=required','cache-control':'no-store',...((productId==='maven-talks'||productId.startsWith('maven-talks-'))?{'x-maven-talks-layout':'left-sidebar-v2-dashboard'}:{})}});if(!await this.hasAccess(s,productId))return new Response('This access code does not include this product.',{status:403,headers:{'cache-control':'no-store'}});const meta=await this.db.get('card-app:'+productId);if(!meta)return new Response('This flashcards app is being prepared. Please contact MAVEN Publications.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});if(catalogueApp.test(productId)&&u.searchParams.get('view')!=='content')return memberResourcePage(p,u.searchParams.get('return'));const bytes=new Uint8Array(meta.size);for(let i=0;i<meta.chunks;i++){const chunk=await this.db.get('card-app-chunk:'+meta.version+':'+i);if(!chunk)return new Response('App unavailable. Please try again later.',{status:503,headers:{'cache-control':'no-store'}});bytes.set(chunk,i*65536);}return new Response((productId==='maven-talks'||productId.startsWith('maven-talks-'))?talksSidebar(new TextDecoder().decode(bytes)):bytes,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'same-origin'}});}
 if(p.startsWith('/play/')&&Object.hasOwn(gameProducts,p.slice(6))&&!post){const gameId=p.slice(6);if(!s)return new Response(null,{status:303,headers:{location:u.origin+'/speaking-jeopardy?access=required','cache-control':'no-store','x-maven-jeopardy-navigation':'dashboard-v1'}});if(!await this.hasAccess(s,gameId))return new Response('This code does not include MAVEN Speaking Jeopardy.',{status:403,headers:{'cache-control':'no-store'}});const meta=await this.db.get('game:'+gameId);if(!meta)return new Response('The game is being prepared. Please contact MAVEN Publications.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});const bytes=new Uint8Array(meta.size);for(let i=0;i<meta.chunks;i++){const chunk=await this.db.get('game-chunk:'+meta.version+':'+i);if(!chunk)return new Response('Game unavailable. Please try again later.',{status:503,headers:{'cache-control':'no-store'}});bytes.set(chunk,i*65536);}let game=new TextDecoder().decode(bytes);game=game.replace('MAVEN Jeopardy • Classroom Edition','MAVEN Speaking Jeopardy | Classroom Edition').replace('Classroom speaking game · Offline edition','Classroom speaking game · MAVEN Speaking Jeopardy').replace('Open this HTML file in a desktop browser. Everything is included; no internet connection is needed.','Access this game from your MAVEN product page. Progress is saved on this browser.').replace('</header>','<a href="/account" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border:1px solid currentColor;border-radius:8px;color:inherit;font-size:14px;text-decoration:none;white-space:nowrap">← Back to dashboard</a></header>');return new Response(game,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'same-origin'}});}
 if(p==='/play/maven-notes'&&!post)return new Response(null,{status:303,headers:{location:'/maven-notes#collection','cache-control':'no-store'}});
 if(p.startsWith('/play/maven-notes/')&&!post){
 const parts=p.split('/'),level=parts[3],pack=parts[4],id=parts[5],raw=parts[6]==='content';if(!validNotes(level,pack)||!slug(id)||parts.length!==(raw?7:6))return json({error:'Not found.'},404);
 if(!s)return new Response(null,{status:303,headers:{location:'/account','cache-control':'no-store'}});
 const productId='maven-notes-'+level+'-'+pack;if(!await this.hasAccess(s,productId))return json({error:'This Notes pack is not unlocked on your account.'},403);
 const meta=await this.db.get('notes:'+level+':'+pack+':'+id);if(!meta||(meta.status!=='published'&&s.role!=='admin'))return json({error:'This resource is being prepared.'},404);
 const safe=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 if(!raw)return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+safe(meta.title)+' | MAVEN Notes</title><style>body{margin:0;background:#FDFBF5;color:#183C65;font:16px system-ui}nav{padding:14px 20px;display:flex;gap:20px;flex-wrap:wrap}a{color:inherit}iframe{display:block;width:100%;height:calc(100dvh - 74px);border:0}</style><nav><a href="/account#products/notes">← Back to My Products</a><a href="'+safe('/maven-notes?level='+level+'&pack='+pack+'#collection')+'">← '+level.toUpperCase()+' '+safe(notePacks[pack])+'</a><strong>'+safe(meta.title)+'</strong></nav><iframe title="'+safe(meta.title)+'" sandbox="allow-scripts allow-forms allow-modals allow-downloads" src="'+p+'/content"></iframe></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','content-security-policy':"frame-ancestors 'self'"}});
 const bytes=new Uint8Array(meta.size);for(let i=0;i<meta.chunks;i++){const part=await this.db.get('notes-chunk:'+meta.version+':'+i);if(!part)return json({error:'Resource unavailable. Please try again.'},503);bytes.set(part,i*65536);}return new Response(bytes,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"sandbox allow-scripts allow-forms allow-modals allow-downloads; frame-ancestors 'self'"}});
 }
 if(this.rebuiltCatalogue&&!post&&p==='/api/classic-mysteries'){
  await this.ensureCases();
  const records=await Promise.all(freeMysteryIds.map(id=>this.db.get('case:'+id)));
  const cases=await Promise.all(records.filter(record=>record?.status==='published').map(async ({caseId,title,synopsis})=>{
   const files=await this.db.list({prefix:'file:'+caseId+':',limit:200});
   return {caseId,title,synopsis,files:[...files.values()].map(({id,category,name})=>({id,category,name}))};
  }));
  return json({cases});
 }
 if(this.rebuiltCatalogue&&!post&&p.startsWith('/api/classic-mysteries/')){
  const [, , , caseId,id,...rest]=p.split('/');
  if(rest.length||!freeMysteryIds.includes(caseId)||!/^[a-f0-9]{48}$/.test(id||'')||
   (await this.db.get('case:'+caseId))?.status!=='published')return json({error:'File not found.'},404);
  const meta=await this.db.get('file:'+caseId+':'+id);
  if(!meta)return json({error:'File not found.'},404);
  const bytes=new Uint8Array(meta.size);
  for(let index=0;index<meta.chunks;index++){
   const chunk=await this.db.get('chunk:'+id+':'+index);
   if(!chunk)return json({error:'File unavailable.'},503);
   bytes.set(chunk,index*65536);
  }
  return new Response(bytes,{headers:{'content-type':'application/pdf','x-content-type-options':'nosniff','cache-control':'no-store'}});
 }
 if(!s)return json({error:'Please sign in with your access code.'},401);
 if(p==='/api/notes'&&!post){if(!['customer','admin'].includes(s.role))return json({error:'Sign in to your MAVEN account.'},403);const level=u.searchParams.get('level'),pack=u.searchParams.get('pack');if(!validNotes(level,pack))return json({error:'Select a level and pack.'},400);return json({level,pack,unlocked:await this.hasAccess(s,'maven-notes-'+level+'-'+pack),items:await this.noteRows(level,pack)});}
 if(p==='/api/account/activate'&&post){if(await this.limited(req,'activation'))return json({error:'Too many attempts. Try again in 15 minutes.'},429);const body=await req.text();if(body.length>1024)return json({error:'Invalid request.'},400);const code=JSON.parse(body).code;if(typeof code==='string'&&(code.startsWith('MAVEN-HOST-')||code.startsWith('MAVEN-LICENCE-'))){const result=await seasonsRoute(this,new Request(new URL(code.startsWith('MAVEN-LICENCE-')?'/api/seasons/redeem-licence':'/api/seasons/redeem',req.url),{method:'POST',headers:{origin:u.origin,cookie:req.headers.get('cookie')||'','content-type':'application/json'},body:JSON.stringify({code})}));return result;}if(this.rebuiltCatalogue)return json({error:'Ask an administrator to grant access to an app.'},403);return this.activate(s,code);}
 if(p==='/api/account/me'&&!post){if(s.role!=='customer')return json({error:'Sign in to your customer account.'},401);const user=await this.db.get('account:'+s.userId);if(this.rebuiltCatalogue)return this.rebuiltMemberProducts(s,user);const items=[],cards=await this.cardCatalogue(),cardsById=new Map(cards.items.map(item=>[item.id,item])),tree=await this.productTree();for(const {codeHash,buyer:b,g}of await this.activeGrants(s)){const productId=b.productId||'mysteries',c=productId==='mysteries'?await this.db.get('case:'+b.caseId):null,active=!b.revoked&&expiresAt(b)>Date.now();const ready=isNotesProduct(productId)||productId==='mysteries'||!!await this.db.get(Object.hasOwn(gameProducts,productId)?'game:'+productId:'card-app:'+productId);items.push({id:codeHash,ready,title:appProducts[productId]||tree.get(productId)?.title||c?.title||b.caseId,productId,caseId:b.caseId||null,activated:g.activated,expires:expiresAt(b),status:b.revoked?'revoked':active?'active':'expired',destination:active?(appDestination(productId)||'/account?case='+encodeURIComponent(b.caseId)):null});}if(user.vip){const catalogue=await this.accessCatalogue(cards);for(const product of catalogue){if(product.seasonsAccess)continue;if(product.productId==='mysteries'&&product.caseStatus!=='published')continue;const ready=isNotesProduct(product.productId)||product.productId==='mysteries'||!!await this.db.get(Object.hasOwn(gameProducts,product.productId)?'game:'+product.productId:'card-app:'+product.productId);if((cardItemId.test(product.productId)||catalogueApp.test(product.productId))&&!ready)continue;if(product.archived&&catalogueApp.test(product.productId)&&!items.some(item=>item.productId===product.productId))continue;for(let i=items.length-1;i>=0;i--)if(items[i].productId===product.productId&&items[i].caseId===(product.caseId||null))items.splice(i,1);items.push({id:'vip:'+product.key,productId:product.productId,caseId:product.caseId||null,title:cardsById.get(product.productId)?.title||product.title,status:'active',vip:true,ready,expires:null,destination:appDestination(product.productId)||'/account?case='+encodeURIComponent(product.caseId)});}}const [hostGrant,soloGrant]=await Promise.all([seasonsHostAccess(this.db,s),seasonsProductAccess(this.db,s)]);
 if(hostGrant||soloGrant){
  const progress=soloGrant?await this.db.get('seasons:solo:'+s.userId):null;
  items.push({
   id:'seasons:S0001_E01',caseId:'S0001_E01',productId:'maven-mystery-seasons',
   title:'Season 1 · Episode 1: The Last Loan',status:'active',ready:true,
   host:hostGrant?{expires:hostGrant.expires,destination:'/mystery-seasons-game?host=1'}:null,
   solo:soloGrant?{expires:soloGrant.expires,destination:'/mystery-seasons-game?product=1',started:!!progress?.shown}:null
  });
 }
 const freeItems=[];for(const caseId of freeMysteryIds){const c=await this.db.get('case:'+caseId);if(c?.status==='published')freeItems.push({id:'free:'+caseId,productId:'mysteries',caseId,title:c.title,status:'active',ready:true,free:true,expires:null,destination:'/account?case='+encodeURIComponent(caseId)});}const visibleNodes=new Set();for(const item of items)for(let node=tree.get(item.productId);node&&!visibleNodes.has(node.id);node=tree.get(node.parent))visibleNodes.add(node.id);return json({username:user.username,displayName:user.profileName||null,vip:!!user.vip,items,freeItems,productTree:[...visibleNodes].map(id=>tree.get(id)),cards:{sections:cards.sections,items:cards.items.filter(card=>items.some(item=>item.productId===card.id))},hasPassword:!!user.digest,googleLinked:!!user.googleIdentityKey,googleEmail:user.googleEmail||null});}
 if(p==='/api/account/delete'&&post){
 if(s.role!=='customer')return json({error:'Sign in to your customer account.'},401);
 if(await this.limited(req,'account-delete'))return json({error:'Too many attempts. Try again later.'},429);
 const body=await req.text();if(body.length>2048)return json({error:'Invalid request.'},400);const b=JSON.parse(body);
 if(b.confirmation!=='DELETE')return json({error:'Type DELETE to confirm account deletion.'},400);
 const user=await this.db.get('account:'+s.userId);
 if(!user)return json({error:'Sign in again.'},401);if(s.authMethod!=='google'||!s.authTime||Date.now()-s.authTime>300000)return json({error:'Sign out, sign in with Google again, then delete your account within five minutes.'},401);
 const deleted=await this.deleteCustomerAccount(s.userId,s.version);
 return deleted?json({ok:true},200,{'set-cookie':cookie('',0)}):json({error:'Your account changed. Sign in again before deleting it.'},409);
 }
 if(p==='/api/me'&&s.role==='customer'){const user=await this.db.get('account:'+s.userId);return json({role:'customer',username:user.username,displayName:user.profileName||null,destination:'/account'});}
 if(p==='/api/me'){const c=s.caseId?await this.db.get('case:'+s.caseId):null;return json({role:s.role,caseId:s.caseId||null,caseTitle:c?.title||null,productId:s.productId||'mysteries',productTitle:appProducts[s.productId]||(catalogueApp.test(s.productId)?(await this.db.get(productNodeKey(s.productId)))?.title:cardItemId.test(s.productId)?(await this.db.get('card-item:'+s.productId))?.title:null),destination:appDestination(s.productId)});}
 if(p.startsWith('/api/admin/')&&s.role!=='admin')return json({error:'Admin access required.'},403);
 if(p==='/api/admin/accounts'&&!post){const search=String(u.searchParams.get('search')||'').trim().toLowerCase(),cursor=u.searchParams.get('cursor');if(search.length>40||cursor&&!/^[a-f0-9]{48}$/.test(cursor))return json({error:'Invalid account search.'},400);let records,nextCursor=null;if(search){const id=await this.db.get('account-name:'+await hash(search)),user=id?await this.db.get('account:'+id):null;records=user?[[id,user]]:[];}else{const rows=await this.db.list({prefix:'account:',limit:101,...(cursor?{startAfter:'account:'+cursor}:{})}),entries=[...rows];records=entries.slice(0,100).map(([key,v])=>[key.slice(8),v]);if(entries.length>100)nextCursor=records.at(-1)[0];}return json({accounts:records.map(([id,v])=>({id,username:v.username,displayName:v.displayName||null,vip:!!v.vip,created:v.created,passwordResetAt:v.passwordResetAt||null,...(v.googleIdentityKey?{googleEmail:v.googleEmail}:{} )})),nextCursor});}
 if(p==='/api/admin/account'&&!post){const id=u.searchParams.get('id');if(!/^[a-f0-9]{48}$/.test(id||''))return json({error:'Invalid account.'},400);const account=await this.managedAccount(id);return account?json(account):json({error:'Account not found.'},404);}
 if(p==='/api/admin/account/vip'&&post){
 const body=await req.text();if(body.length>2048)return json({error:'Invalid request.'},400);const b=JSON.parse(body);
 if(!/^[a-f0-9]{48}$/.test(b.userId||'')||typeof b.vip!=='boolean'||!Number.isSafeInteger(b.accessRevision))return json({error:'Select a member and a valid VIP setting.'},400);
 let error,status=200;await this.db.transaction(async tx=>{const user=await tx.get('account:'+b.userId);if(!user){error='Account not found.';status=404;return;}if((user.accessRevision||0)!==b.accessRevision){error='This account changed. Reload it before saving.';status=409;return;}await tx.put('account:'+b.userId,{...user,vip:b.vip,vipUpdatedAt:Date.now(),accessRevision:(user.accessRevision||0)+1});});return error?json({error},status):json({ok:true});
 }
 if(p==='/api/admin/account/delete'&&post){
 if(await this.limited(req,'admin-account-delete'))return json({error:'Too many deletion attempts. Try again later.'},429);
 const body=await req.text();if(body.length>2048)return json({error:'Invalid request.'},400);const b=JSON.parse(body);
 if(!/^[a-f0-9]{48}$/.test(b.userId||''))return json({error:'Select a member account.'},400);
 const user=await this.db.get('account:'+b.userId);if(!user)return json({error:'Account not found.'},404);
 if(typeof b.confirmation!=='string'||b.confirmation!==user.username)return json({error:'Type the selected member’s exact username to confirm deletion.'},400);
 const deleted=await this.deleteCustomerAccount(b.userId,user.version);
 return deleted?json({ok:true}):json({error:'This account changed. Reload it before deleting.'},409);
 }
 if(p==='/api/admin/account/password'&&post)return json({error:'Members sign in with Google. Manage passwords through Google.'},403);
 if(p==='/api/admin/account/access'&&post){const body=await req.text();if(body.length>100000)return json({error:'Too many changes.'},400);const b=JSON.parse(body);if(!/^[a-f0-9]{48}$/.test(b.userId||'')||!Number.isSafeInteger(b.accessRevision)||!Array.isArray(b.changes)||b.changes.length>1000||new Set(b.changes.map(c=>c?.key)).size!==b.changes.length)return json({error:'Select an account and valid access changes.'},400);const catalog=await this.accessCatalogue(),byKey=new Map(catalog.map(p=>[p.key,p]));for(const c of b.changes){if(!c||typeof c.enabled!=='boolean'||!byKey.has(c.key))return json({error:'Select products from the available list.'},400);if(c.enabled&&byKey.get(c.key).archived)return json({error:'Restore this product before granting new access.'},409);if(c.enabled&&byKey.get(c.key).seasonsAccess&&c.duration!==undefined&&![7,365].includes(c.duration))return json({error:'Choose 7 days or 1 year.'},400);if(c.enabled&&!byKey.get(c.key).seasonsAccess){const ms=Date.parse(String(c.expiresOn)+'T00:00:00+03:00');if(!/^\d{4}-\d{2}-\d{2}$/.test(c.expiresOn||'')||!Number.isFinite(ms)||istanbulDate(ms)!==c.expiresOn||ms<=Date.now())return json({error:'Choose a valid future access end date.'},400);}}
 let error,status=200;await this.db.transaction(async tx=>{const tree=await this.productTree(tx);if(b.changes.some(change=>{const product=byKey.get(change.key);return change.enabled&&productArchived(tree,product.caseId?'case:'+product.caseId:product.seasonsAccess?product.key:product.productId);})){error='Restore this product before granting new access.';status=409;return;}const user=await tx.get('account:'+b.userId);if(!user){error='Account not found.';status=404;return;}if(user.vip&&b.changes.some(c=>!byKey.get(c.key).seasonsAccess)){error='Remove VIP status before changing individual product access.';status=409;return;}if((user.accessRevision||0)!==b.accessRevision){error='This account’s access changed. Reload the account before saving.';status=409;return;}const grants=await tx.list({prefix:'grant:'+b.userId+':',limit:1000});const rows=[];for(const [key,g]of grants){const id=key.split(':')[2],buyer=await tx.get('buyer:'+id);if(buyer&&buyer.ownerId===b.userId&&buyer.accessVersion===g.accessVersion)rows.push({id,buyer,g});}let added=0;for(const c of b.changes)if(c.enabled&&!byKey.get(c.key).seasonsAccess&&!rows.some(({buyer:v})=>v.source==='admin'&&(v.productId==='mysteries'?'case:'+v.caseId:'app:'+v.productId)===c.key))added++;if(grants.size+added>1000){error='This account has reached its activation limit.';status=409;return;}
 for(const c of b.changes){const product=byKey.get(c.key);if(product.seasonsAccess){const key=c.key+':'+b.userId,previous=await tx.get(key);if(c.enabled){const expires=c.duration===7?Date.now()+7*86400000:yearFromNow();if(!previous||previous.revoked||previous.expires<expires)await tx.put(key,{episode:'S0001_E01',expires});}else if(previous&&!previous.revoked)await tx.put(key,{...previous,revoked:true});continue;}const matching=rows.filter(({buyer:v})=>(v.productId==='mysteries'||!v.productId?'case:'+v.caseId:'app:'+v.productId)===c.key);if(!c.enabled){for(const {id,buyer:v}of matching)if(!v.revoked)await tx.put('buyer:'+id,{...v,revoked:true,revokedByAdminAt:Date.now()});continue;}if(matching.some(({buyer:v})=>!v.revoked&&expiresAt(v)>Date.now()))continue;const previous=matching.find(({buyer:v})=>v.source==='admin'),id=previous?.id||await hash('admin-grant:'+random()),accessVersion=random(),expires=Date.parse(c.expiresOn+'T00:00:00+03:00');await tx.put('buyer:'+id,{label:'Admin grant: '+product.title,source:'admin',customerId:user.username,ownerId:b.userId,productId:product.productId,...(product.caseId?{caseId:product.caseId}:{}),purchaseDate:istanbulDate(),expires,created:previous?.buyer.created||Date.now(),revoked:false,accessVersion});await tx.put('grant:'+b.userId+':'+id,{accessVersion,activated:Date.now()});}
 await tx.put('account:'+b.userId,{...user,accessRevision:(user.accessRevision||0)+1});});return error?json({error},status):json({ok:true});}
 if(p==='/api/admin/notes'){
 const level=u.searchParams.get('level'),pack=u.searchParams.get('pack');if(!validNotes(level,pack))return json({error:'Select a Notes level and pack.'},400);
 if(!post)return json({level,pack,items:await this.noteRows(level,pack,true)});
 const form=await req.formData(),id=form.get('id'),action=form.get('action')||'upload';if(!slug(id))return json({error:'Choose a valid resource ID.'},400);const key='notes:'+level+':'+pack+':'+id;
 if(action==='publish'||action==='draft'||action==='delete'){let found=false;await this.db.transaction(async tx=>{const old=await tx.get(key);if(!old)return;found=true;if(action==='delete'){await tx.delete(key);for(let i=0;i<old.chunks;i++)await tx.delete('notes-chunk:'+old.version+':'+i);}else await tx.put(key,{...old,status:action==='publish'?'published':'draft',updated:Date.now()});});return found?json({ok:true}):json({error:'Upload this resource first.'},404);}
 if(action!=='upload')return json({error:'Invalid operation.'},400);
 const file=form.get('file'),preset=noteSlots(level,pack).find(v=>v.id===id),title=String(form.get('title')||preset?.title||'').trim(),category=preset?.category||String(form.get('category')||''),order=preset?.order||Number(form.get('order'));
 if(!title||title.length>160||!['units','extras','interactive'].includes(category)||!Number.isSafeInteger(order)||order<1||order>500||(!preset&&category==='interactive'&&pack==='workbook'))return json({error:'Enter a title, category and order from 1 to 500.'},400);
 if(!file||typeof file.arrayBuffer!=='function'||!String(file.name).toLowerCase().endsWith('.html')||!file.size||file.size>10*1024*1024)return json({error:'Choose one self-contained HTML file up to 10 MB.'},400);
 const bytes=new Uint8Array(await file.arrayBuffer()),html=new TextDecoder().decode(bytes);if(!/<html[\s>]/i.test(html))return json({error:'Choose a complete HTML resource.'},400);
 const meta={id,title,category,order,version:random(),size:bytes.length,chunks:Math.ceil(bytes.length/65536),status:form.get('published')==='true'?'published':'draft',updated:Date.now()};let full=false;
 await this.db.transaction(async tx=>{const old=await tx.get(key);if(!old&&(await tx.list({prefix:'notes:'+level+':'+pack+':',limit:500})).size>=500){full=true;return;}for(let i=0;i<meta.chunks;i++)await tx.put('notes-chunk:'+meta.version+':'+i,bytes.slice(i*65536,(i+1)*65536));await tx.put(key,meta);if(old)for(let i=0;i<old.chunks;i++)await tx.delete('notes-chunk:'+old.version+':'+i);});return full?json({error:'This pack has reached 500 resources.'},409):json({ok:true,status:meta.status});
 }
 if(p==='/api/admin/catalogue-backup'&&!post)return catalogueBackup(this,u.searchParams);
 if(p==='/api/admin/products')return this.catalogueRoute(req,post);
 if(p==='/api/admin/card-catalogue'){
  if(!post)return json(await this.cardCatalogue());
  const {action,section,title:input}=await req.json();
  const title=typeof input==='string'?input.trim():'',key=cardKey(title);
  if(!key||title.length>60)return json({error:'Enter a title with letters or numbers, up to 60 characters.'},400);
  if(action==='section'){
   if(Object.hasOwn(cardSections,key)||Object.values(cardSections).some(title=>cardKey(title)===key))return json({error:'This section already exists. Select it to add an item.'},409);
   const created=await this.db.transaction(async tx=>{
    if(await tx.get('card-section:'+key))return false;
    await tx.put('card-section:'+key,{id:key,title});
    return true;
   });
   return created?json({id:key},201):json({error:'This section already exists.'},409);
  }
  if(action!=='item'||typeof section!=='string'||!slug(section))return json({error:'Select a valid section.'},400);
  if(!Object.hasOwn(cardSections,section)&&!await this.db.get('card-section:'+section))return json({error:'Create this section first.'},404);
  const legacyId='maven-'+section+'-'+key,id='maven-cards--'+section+'--'+key;
  const created=await this.db.transaction(async tx=>{
   if((Object.hasOwn(cardSections,section)&&key==='original')||Object.hasOwn(cardProducts,legacyId)||await tx.get('card-item:'+id))return false;
   await tx.put('card-item:'+id,{id,section,title});
   return true;
  });
  return created?json({id},201):json({error:'This item already exists in the section.'},409);
 }
 if(p==='/api/admin/card-app'){
  const productId=u.searchParams.get('product');
  const managedApp=catalogueApp.test(productId);
  if(!Object.hasOwn(cardProducts,productId)&&!(cardItemId.test(productId)&&await this.db.get('card-item:'+productId))&&!(managedApp&&await this.db.get(productNodeKey(productId))))
   return json({error:'Select an existing HTML app.'},400);
  const key='card-app:'+productId;
  if(!post){
   const meta=await this.db.get(key);
   return json({ready:!!meta,updated:meta?.updated||null});
  }
  let bytes;
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='text/html'){
   bytes=new Uint8Array(await req.arrayBuffer());
  }else{
   const file=(await req.formData()).get('file');
   if(!file||typeof file.arrayBuffer!=='function'||!/\.html$/i.test(file.name))
    return json({error:'Select an HTML file ending in .html.'},400);
   if(file.size>maxCardBytes)return json({error:'HTML app exceeds the 20 MB upload limit.'},413);
   bytes=new Uint8Array(await file.arrayBuffer());
  }
  if(!bytes.length)return json({error:'The uploaded file is empty. Download a fresh copy and select it again.'},400);
  if(bytes.length>maxCardBytes)return json({error:'HTML app exceeds the 20 MB upload limit.'},413);
  const html=new TextDecoder().decode(bytes);
  if(!/<html[\s>]/i.test(html)||(!managedApp&&!/<script[\s>]/i.test(html)))return json({error:'Choose a complete HTML app.'},400);
  const meta={version:random(),size:bytes.length,chunks:Math.ceil(bytes.length/65536),updated:Date.now()};
  await this.db.transaction(async tx=>{
   const old=await tx.get(key);
   for(let i=0;i<meta.chunks;i++)await tx.put('card-app-chunk:'+meta.version+':'+i,bytes.slice(i*65536,(i+1)*65536));
   await tx.put(key,meta);
   if(old)for(let i=0;i<old.chunks;i++)await tx.delete('card-app-chunk:'+old.version+':'+i);
  });
  return json({ok:true,ready:true});
 }
 if(p==='/api/admin/game'){const gameId=u.searchParams.get('product')||'speaking-jeopardy';if(!Object.hasOwn(gameProducts,gameId))return json({error:'Select a MAVEN Speaking Jeopardy level.'},400);if(!post){const game=await this.db.get('game:'+gameId);return json({ready:!!game,updated:game?.updated||null});}
 {const form=await req.formData(),file=form.get('file');if(!file||typeof file.arrayBuffer!=='function'||!String(file.name).toLowerCase().endsWith('.html')||file.size===0||file.size>2*1024*1024)return json({error:'Choose an HTML game file up to 2 MB.'},400);const bytes=new Uint8Array(await file.arrayBuffer()),html=new TextDecoder().decode(bytes);if(!/<html[\s>]/i.test(html)||!html.includes('MAVEN')||!html.includes('Jeopardy')||!html.includes('<script'))return json({error:'Choose the MAVEN Speaking Jeopardy HTML game file.'},400);const version=random(),meta={version,size:bytes.length,chunks:Math.ceil(bytes.length/65536),updated:Date.now()};await this.db.transaction(async tx=>{const old=await tx.get('game:'+gameId);for(let i=0;i<meta.chunks;i++)await tx.put('game-chunk:'+version+':'+i,bytes.slice(i*65536,(i+1)*65536));await tx.put('game:'+gameId,meta);if(old)for(let i=0;i<old.chunks;i++)await tx.delete('game-chunk:'+old.version+':'+i);});return json({ok:true,ready:true});}}
 if(p==='/api/admin/cases'&&!post){await this.ensureCases();const tree=await this.productTree(),records=await this.db.list({prefix:'case:',limit:500});return json({cases:sortCases(Array.from(records.values()))});}
 if(p==='/api/admin/cases/order'&&post){await this.ensureCases();const b=await req.json();if(!Array.isArray(b.caseIds)||b.caseIds.length>500||b.caseIds.some(id=>!slug(id))||new Set(b.caseIds).size!==b.caseIds.length)return json({error:'Send each case exactly once in the desired order.'},400);let stale=false;await this.db.transaction(async tx=>{const records=await tx.list({prefix:'case:',limit:500});if(records.size!==b.caseIds.length||b.caseIds.some(id=>!records.has('case:'+id))){stale=true;return;}for(const [sortOrder,id]of b.caseIds.entries())await tx.put('case:'+id,{...records.get('case:'+id),sortOrder});});if(stale)return json({error:'The case list changed. Reload the product panel and arrange it again.'},409);return json({ok:true});}
 if(p==='/api/admin/cases'&&post){await this.ensureCases();const b=await req.json(),caseId=String(b.caseId||''),title=String(b.title||'').trim(),synopsis=String(b.synopsis||'').trim(),status=b.status;if(!slug(caseId)||!title||title.length>120||synopsis.length>700||!['draft','published','archived'].includes(status)||!['create','update'].includes(b.mode))return json({error:'Enter a case ID, title (up to 120 characters), description (up to 700 characters), and valid status.'},400);
 let error=null;await this.db.transaction(async tx=>{const old=await tx.get('case:'+caseId);if(b.mode==='create'&&old){error={error:'That case ID already exists. Edit the existing case or use a new ID.'};return;}if(b.mode==='update'&&!old){error={error:'Case not found.'};return;}if(status==='published'){const files=await tx.list({prefix:'file:'+caseId+':',limit:200});const categories=new Set(Array.from(files.values()).map(f=>f.category));const missing=['instructions','case-file','hints','solution'].filter(c=>!categories.has(c));if(missing.length){error={error:'Upload all four PDF categories before publishing. Missing: '+missing.join(', ')};return;}}await tx.put('case:'+caseId,{...(old?.sortOrder!==undefined?{sortOrder:old.sortOrder}:{}),caseId,title,synopsis,status,created:old?.created||Date.now(),updated:Date.now()});});if(error)return json(error,409);return json({ok:true,caseId});}
 if(p==='/api/admin/codes'&&!post){const records=await this.db.list({prefix:'buyer:',limit:1000});return json({codes:Array.from(records,([key,v])=>({id:key.slice(6),...v,expires:expiresAt(v)}))});}
 if(p==='/api/admin/codes'&&post&&this.rebuiltCatalogue)return json({error:'Grant app access directly from Accounts.'},403);
 if(p==='/api/admin/codes'&&post){const b=await req.json();const productId=b.productId||'mysteries';if(productId!=='mysteries'&&!Object.hasOwn(appProducts,productId)&&!(cardItemId.test(productId)&&await this.db.get('card-item:'+productId))&&!(catalogueApp.test(productId)&&await this.db.get(productNodeKey(productId))))return json({error:'Select a supported product.'},400);if(productId==='mysteries'){if(!slug(b.caseId))return json({error:'Use a case ID such as the-last-recording.'},400);await this.ensureCases();if(!await this.db.get('case:'+b.caseId))return json({error:'Create this case in Manage cases first.'},400);}const code=b.code?.trim()||('MAVEN-'+random().toUpperCase());if(!/^[A-Za-z0-9-]{16,80}$/.test(code))return json({error:'Use 16–80 letters, digits or hyphens for the buyer code.'},400);const key='buyer:'+await hash(code);const customerId=String(b.customerId||'').trim();if(!customerId||customerId.length>100)return json({error:'Enter a customer number or custom ID (up to 100 characters).'},400);const purchaseDate=String(b.purchaseDate||istanbulDate());let expires;try{expires=annualExpiry(purchaseDate);}catch{return json({error:'Enter a valid purchase date.'},400);}if(purchaseDate>istanbulDate())return json({error:'Purchase date cannot be in the future.'},400);if(expires<=Date.now())return json({error:'This purchase is already more than a year old. Record a new purchase to issue new access.'},400);const record={label:String(b.label||customerId).slice(0,100),customerId,purchaseDate,expires,productId,...(productId==='mysteries'?{caseId:b.caseId}:{}),created:Date.now(),revoked:false,accessVersion:random()};let exists=false,archived=false;await this.db.transaction(async tx=>{if(productArchived(await this.productTree(tx),productId==='mysteries'?'case:'+b.caseId:productId)){archived=true;return;}if(await tx.get(key)){exists=true;return;}await tx.delete('deleted-buyer:'+key.slice(6));await tx.put(key,record);});if(archived)return json({error:'Restore this product before issuing new codes.'},409);if(exists)return json({error:'That code already exists.'},409);return json({code,...record});}
 if(p==='/api/admin/delete-revoked'&&post){const b=await req.json();if(!/^[a-f0-9]{64}$/.test(b.id||''))return json({error:'Invalid buyer.'},400);let status=200,error;await this.db.transaction(async tx=>{const key='buyer:'+b.id,v=await tx.get(key);if(!v){status=404;error='Buyer access not found.';return;}if(!v.revoked){status=409;error='Revoke this access before deleting it.';return;}await tx.delete('deleted-buyer:'+b.id);await tx.delete(key);});return error?json({error},status):json({ok:true});}
 if(p==='/api/admin/revoke'&&post){const b=await req.json();if(!/^[a-f0-9]{64}$/.test(b.id||''))return json({error:'Invalid buyer.'},400);const key='buyer:'+b.id,v=await this.db.get(key);if(!v)return json({error:'Buyer not found.'},404);await this.db.put(key,{...v,revoked:true});return json({ok:true});}
 if(p==='/api/admin/master'&&post){const b=await req.json(),m=await this.db.get('master');if(typeof b.newCode!=='string'||b.newCode.length<16||b.newCode.length>200)return json({error:'The new master code must contain 16–200 characters.'},400);if(await this.limited(req,'master'))return json({error:'Too many attempts. Try again later.'},429);if(!equal(await password(String(b.currentCode||''),m.salt),m.digest))return json({error:'Current master code is incorrect.'},401);const salt=random();await this.db.put('master',{salt,digest:await password(b.newCode,salt),version:random()});return json({ok:true},200,{'set-cookie':cookie('',0)});}
 if(p==='/api/files'&&!post){const id=['admin','customer'].includes(s.role)?u.searchParams.get('case'):s.caseId;if(!slug(id))return json({error:'Select a case.'},400);if(!await this.hasAccess(s,'mysteries',id))return json({error:'Access denied.'},403);const rows=await this.db.list({prefix:'file:'+id+':',limit:200});return json({caseId:id,files:Array.from(rows.values()).map(({chunks,...v})=>v)});}
 if(p==='/api/admin/upload'&&post){const f=await req.formData(),file=f.get('file'),caseId=f.get('caseId'),category=f.get('category');if(!slug(caseId)||!['instructions','case-file','hints','solution'].includes(category)||!file||typeof file.arrayBuffer!=='function')return json({error:'Select a case, category and PDF.'},400);await this.ensureCases();if(!await this.db.get('case:'+caseId))return json({error:'Create this case in Manage cases first.'},400);if(file.size>5*1024*1024||file.size===0)return json({error:'Upload a PDF smaller than 5 MB.'},400);const bytes=new Uint8Array(await file.arrayBuffer());if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')return json({error:'Upload a valid PDF file.'},400);const id=random(),meta={id,caseId,category,name:String(file.name).replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,120),size:bytes.length,chunks:Math.ceil(bytes.length/65536)};await this.db.transaction(async tx=>{for(let i=0;i<meta.chunks;i++)await tx.put('chunk:'+id+':'+i,bytes.slice(i*65536,(i+1)*65536));await tx.put('file:'+caseId+':'+id,meta);});return json({ok:true});}
 if(p.startsWith('/api/download/')&&!post){const parts=p.split('/'),id=parts[4],caseId=parts[3];if(!slug(caseId)||!/^[a-f0-9]{48}$/.test(id||''))return json({error:'Not found.'},404);if(!await this.hasAccess(s,'mysteries',caseId))return json({error:'Access denied.'},403);const meta=await this.db.get('file:'+caseId+':'+id);if(!meta)return json({error:'File not found.'},404);const bytes=new Uint8Array(meta.size);for(let i=0;i<meta.chunks;i++){const chunk=await this.db.get('chunk:'+id+':'+i);if(!chunk)return json({error:'File unavailable.'},500);bytes.set(chunk,i*65536);}return new Response(bytes,{headers:{'content-type':'application/pdf','content-disposition':`inline; filename="${meta.name}"`,'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"frame-ancestors 'self'"}});}
 if(p==='/api/admin/delete-file'&&post){const b=await req.json();if(!slug(b.caseId)||!/^[a-f0-9]{48}$/.test(b.id||''))return json({error:'Invalid file.'},400);const caseRecord=await this.db.get('case:'+b.caseId);if(caseRecord?.status==='published')return json({error:'Set the case to Draft before deleting its PDFs.'},409);const key='file:'+b.caseId+':'+b.id,m=await this.db.get(key);if(m)await this.db.transaction(async tx=>{for(let i=0;i<m.chunks;i++)await tx.delete('chunk:'+b.id+':'+i);await tx.delete(key);});return json({ok:true});}
 return json({error:'Not found.'},404);
 }
}











