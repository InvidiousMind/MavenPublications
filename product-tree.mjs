export const productRoots = [
  {id:'cards', title:'MAVEN Cards', href:'/maven-cards', panel:'cards'},
  {id:'notes', title:'MAVEN Notes', href:'/maven-notes', panel:'notes'},
  {id:'jeopardy', title:'MAVEN Speaking Jeopardy', href:'/speaking-jeopardy', panel:'jeopardy'},
  {id:'mysteries', title:'MAVEN Classic Mysteries', href:'/maven-mysteries', panel:'mysteries'},
  {id:'seasons', title:'MAVEN Mystery Seasons', href:'#mystery-seasons', panel:'seasons'}
];
export const catalogueApp = /^catalogue-app-[a-f0-9]{48}$/;
export const productNodeKey = id => 'product-node:'+id;
export const archiveKey = id => 'product-archive:'+id;

export function findProductRoot(nodes,id){
  let current=nodes.get(id);
  while(current?.parent)current=nodes.get(current.parent);
  return current;
}

export function productArchived(nodes,id){
  while(id){
    const node=nodes.get(id);
    if(node?.archived)return true;
    id=node?.parent;
  }
  return false;
}

const memberTitles = new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export function compareMemberProducts(a,b){
  const order=(a.memberOrder??Infinity)-(b.memberOrder??Infinity);
  return order||memberTitles.compare(a.title,b.title)||a.id.localeCompare(b.id);
}
