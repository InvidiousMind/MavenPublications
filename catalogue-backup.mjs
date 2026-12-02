const uploads = new Map([
  ['card-app:', 'card-app-chunk:'],
  ['notes:', 'notes-chunk:'],
  ['game:', 'game-chunk:'],
  ['file:', 'chunk:']
]);

const privateHeaders = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff'
};

function result(data, status = 200) {
  return Response.json(data, {status, headers:privateHeaders});
}

function attachment(body, name) {
  return new Response(body, {headers:{
    ...privateHeaders,
    'content-type':'application/octet-stream',
    'content-disposition':'attachment; filename="'+name.replace(/[^a-zA-Z0-9._-]/g,'_')+'"'
  }});
}

function tarHeader(name, size) {
  const encoder = new TextEncoder();
  const header = new Uint8Array(512);
  const write = (offset, value) => header.set(encoder.encode(value),offset);
  const octal = (number, digits) => number.toString(8).padStart(digits,'0')+'\0';
  write(0,name);
  write(100,'0000644\0');
  write(108,'0000000\0');
  write(116,'0000000\0');
  write(124,octal(size,11));
  write(136,octal(0,11));
  header.fill(32,148,156);
  write(156,'0');
  write(257,'ustar\0');
  write(263,'00');
  write(148,header.reduce((sum,byte)=>sum+byte,0).toString(8).padStart(6,'0')+'\0 ');
  return header;
}

function archivePath(item, index, kind) {
  const name = kind==='media' ? item.key.split('/').at(-1) :
    item.key.startsWith('file:') ? item.metadata.name : item.key.split(':').slice(1).join('-')+'.html';
  return String(index+1).padStart(4,'0')+'-'+name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90);
}

function archive(vault, inventory, kind, part) {
  const batchSize=16;
  const entries=inventory[kind];
  const offset=(part-1)*batchSize;
  const selected=entries.slice(offset,offset+batchSize);
  if(!selected.length)return result({error:'Archive part not found.'},404);
  const manifest=selected.map((item,index)=>({...item,path:archivePath(item,offset+index,kind)}));
  const metadata=new TextEncoder().encode(JSON.stringify({createdAt:inventory.createdAt,
    catalogue:inventory.catalogue,files:manifest},null,2));
  async function* chunks(){
    yield tarHeader('manifest.json',metadata.byteLength);
    yield metadata;
    yield new Uint8Array((512-metadata.byteLength%512)%512);
    for(const item of manifest){
      const params=new URLSearchParams(item.url.split('?')[1]);
      const response=await catalogueBackup(vault,params);
      if(!response.ok||!response.body)throw Error('Backup file unavailable.');
      const expected=item.size??item.metadata.size;
      yield tarHeader(item.path,expected);
      let bytes=0;
      const reader=response.body.getReader();
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          bytes+=value.byteLength;
          if(bytes>expected)throw Error('Backup size mismatch.');
          yield value;
        }
      }finally{await reader.cancel();}
      if(bytes!==expected)throw Error('Backup size mismatch.');
      yield new Uint8Array((512-bytes%512)%512);
    }
    yield new Uint8Array(1024);
  }
  const iterator=chunks();
  const stream=new ReadableStream({
    async pull(controller){
      try{
        let next=await iterator.next();
        while(!next.done&&!next.value.byteLength)next=await iterator.next();
        if(next.done)controller.close();
        else controller.enqueue(next.value);
      }catch(error){controller.error(error);}
    },
    async cancel(){await iterator.return();}
  });
  return attachment(stream,'MAVEN-'+kind+'-'+part+'.tar');
}

export async function catalogueBackup(vault, params) {
  const key = params.get('key');
  const media = params.get('media');
  const bucket = vault.env.SEASONS_MEDIA;
  if (media !== null) {
    if (!bucket) return result({error:'Media storage unavailable.'},503);
    const object = await bucket.get(media);
    if(object&&params.has('etag')&&object.etag!==params.get('etag'))return result({error:'The media changed. Refresh the backup inventory.'},409);
    return object ? attachment(object.body, media.split('/').at(-1)) : result({error:'File not found.'},404);
  }
  if (key !== null) {
    const prefix = key.slice(0,key.indexOf(':')+1);
    const chunkPrefix = uploads.get(prefix);
    if (!chunkPrefix) return result({error:'File not found.'},404);
    return vault.db.transaction(async tx=>{
      const meta = await tx.get(key);
      if (!meta) return result({error:'File not found.'},404);
      const version = meta.version || meta.id;
      if (params.get('version') !== version) return result({error:'The upload changed. Refresh the backup inventory.'},409);
      const bytes = new Uint8Array(meta.size);
      let offset = 0;
      for(let index=0;index<meta.chunks;index++){
        const chunk = await tx.get(chunkPrefix+version+':'+index);
        if (!chunk || offset+chunk.byteLength>bytes.length) return result({error:'Upload is incomplete.'},503);
        bytes.set(chunk,offset);
        offset+=chunk.byteLength;
      }
      if (offset!==bytes.length) return result({error:'Upload is incomplete.'},503);
      return attachment(bytes, prefix==='file:' ? meta.name : key.slice(prefix.length)+'.html');
    });
  }

  const files = [];
  const mediaFiles = [];
  const nodes = await vault.productTree(undefined,true);
  for(const prefix of uploads.keys()){
    const entries = await vault.db.list({prefix});
    for(const [key,meta] of entries){
      const version = meta.version || meta.id;
      files.push({key,version,metadata:meta,url:'/api/admin/catalogue-backup?'+new URLSearchParams({key,version})});
    }
  }
  if (bucket) {
    let cursor;
    do {
      const page = await bucket.list({cursor});
      for(const item of page.objects){
        mediaFiles.push({key:item.key,size:item.size,etag:item.etag,url:'/api/admin/catalogue-backup?'+new URLSearchParams({media:item.key,etag:item.etag})});
      }
      if (!page.truncated) break;
      cursor = page.cursor;
    } while(cursor);
  }
  const inventory={createdAt:new Date().toISOString(),catalogue:[...nodes.values()],files,media:mediaFiles,mediaAvailable:!!bucket};
  const kind=params.get('archive');
  const part=Number(params.get('part'));
  if(kind!==null){
    if(!['files','media'].includes(kind)||!Number.isInteger(part)||part<1)return result({error:'Invalid archive part.'},400);
    return archive(vault,inventory,kind,part);
  }
  return result(inventory);
}
