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

export async function catalogueBackup(vault, params) {
  const key = params.get('key');
  const media = params.get('media');
  const bucket = vault.env.SEASONS_MEDIA;
  if (media !== null) {
    if (!bucket) return result({error:'Media storage unavailable.'},503);
    const object = await bucket.get(media);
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
  const nodes = await vault.productTree();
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
        mediaFiles.push({key:item.key,size:item.size,etag:item.etag,url:'/api/admin/catalogue-backup?'+new URLSearchParams({media:item.key})});
      }
      if (!page.truncated) break;
      cursor = page.cursor;
    } while(cursor);
  }
  return result({createdAt:new Date().toISOString(),catalogue:[...nodes.values()],files,media:mediaFiles,mediaAvailable:!!bucket});
}
