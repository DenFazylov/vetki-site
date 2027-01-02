import {validateData,STORAGE_KEY} from './core.js?v=e7a8ad1428a1';
import {Outdated,LoginRequired} from './cloud.js?v=e7a8ad1428a1';

export const prefix = uid => 'vetki-pending-v1:' + uid + ':';
export function pendingFor(storage, uid) {
  const keys = [];
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix(uid))) keys.push(key);
  }
  return keys.sort().map(key => {
    const item = JSON.parse(storage.getItem(key));
    if (item.base !== null && typeof item.base !== 'string') throw new Error('Invalid draft');
    return {...item,key,document:validateData(item.document)};
  });
}
export function normalize(row) {
  if (!row?.revision) throw new Error('Invalid revision');
  return {...row,document:validateData(row.document)};
}
export function equal(a,b) { return JSON.stringify(a) === JSON.stringify(b); }

// One writer at a time in this tab. The revision filter is atomic across devices.
export class MapSync {
  constructor({uid,api,storage,notify,replace,canReplace}) {
    Object.assign(this,{uid,api,storage,notify,replace,canReplace});
    this.base = null;
    this.draft = null;
    this.conflict = null;
    this.busy = false;
    this.stopped = false;
  }
  signal(status) {
    if (!this.stopped) this.notify(status);
  }
  remember(document,base) {
    const previous = this.draft;
    const key = prefix(this.uid) + Date.now() + ':' + crypto.randomUUID();
    this.draft = {key,base,document};
    if(this.storage.save){
      const item=this.draft;
      this.volatile=true;
      this.storage.save(item,previous).then(()=>{
        if(this.draft===item)this.volatile=false;
      }).catch(()=>{if(this.draft===item)this.signal('retry');});
      return;
    }
    try {
      this.storage.setItem(key,JSON.stringify({base,document}));
      if (previous) this.storage.removeItem(previous.key);
      this.volatile = false;
    } catch { this.volatile = true; }
  }
  forget() {
    if(this.draft){
      if(this.storage.remove)this.storage.remove(this.draft.key).catch(()=>this.signal('retry'));
      else this.storage.removeItem(this.draft.key);
    }
    this.draft = null;
    this.volatile = false;
  }
  edit(data) {
    const document = structuredClone(data);
    this.remember(document,this.base);
    this.signal(this.conflict ? 'conflict' : 'queued');
  }
  adopt(row,reset=false) {
    this.base = row.revision;
    this.updated = row.updated_at;
    this.conflict = null;
    this.replace(structuredClone(row.document),reset);
    this.signal('saved');
  }
  restore(draft) {
    this.draft = draft;
    this.base = draft.base;
    this.replace(structuredClone(draft.document),true);
    this.signal('queued');
  }
  chooseLocal() {
    if (!this.conflict || !this.draft) return;
    this.base = this.conflict.revision;
    this.conflict = null;
    this.remember(this.draft.document,this.base);
    this.signal('queued');
  }
  chooseRemote() {
    if (!this.conflict) return;
    const remote = this.conflict;
    this.forget();
    this.adopt(remote,true);
  }
  async saveDraft() {
    const item = this.draft;
    let result;
    const data = validateData(item.document);
    try {
      result = await this.api.write(data,item.base);
    } catch (error) {
      if (!(error instanceof Outdated)) throw error;
      const remote = normalize(await this.api.read());
      if (this.stopped) return;
      if (!equal(remote.document,data) && !equal(remote.document,this.draft.document)) {
        this.conflict = remote;
        this.signal('conflict');
        return;
      }
      // A retry can find the write already committed after a lost response.
      if (equal(remote.document,this.draft.document)) this.forget();
      result = remote;
    }
    if (this.stopped) return;
    this.base = result.revision;
    this.updated = result.updated_at;
    if (item === this.draft) this.forget();
    else if (this.draft) this.remember(this.draft.document,this.base);
    this.signal(this.draft ? 'queued' : 'saved');
  }
  async cycle() {
    if (this.busy || this.stopped || this.conflict) return;
    this.busy = true;
    try {
      if (!this.draft && this.canReplace()) {
        const head = await this.api.read(true);
        if (!head) throw new LoginRequired();
        if (head.revision !== this.base && !this.draft && !this.stopped) {
          const fresh = normalize(await this.api.read());
          if (!this.draft && this.canReplace() && !this.stopped) this.adopt(fresh);
        } else if (!this.draft) this.signal('saved');
      }
      while (this.draft && !this.stopped && !this.conflict) await this.saveDraft();
    } catch (e) {
      this.signal(e instanceof LoginRequired || e.status===401 ? 'expired' :
        (e.status===400 || e.status===413 || e.status===403 || e instanceof Error && !e.status && !(e instanceof TypeError) && e.name!=='AbortError') ? 'invalid' : 'retry');
    } finally { this.busy = false; }
  }
}

// Guest maps and pending changes use one transaction per revision, one record per card/event.
let opening;
const stores=['heads','cards','events'];
function localDB(){
  return opening ??= new Promise((resolve,reject)=>{
    const req=indexedDB.open(STORAGE_KEY+'-rows',1);
    req.onupgradeneeded=()=>{for(const name of stores)req.result.createObjectStore(name);};
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
    req.onerror=()=>reject(req.error);
  });
}
const range=key=>IDBKeyRange.bound([key],[key,[]]);
const finished=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||Error('Local transaction failed'));
});
export async function persist(key,document,base=null,previous=key){
  const db=await localDB();
  const tx=db.transaction(stores,'readwrite');
  const complete=finished(tx);
  const heads=tx.objectStore('heads'),cards=tx.objectStore('cards'),events=tx.objectStore('events');
  if(previous){
    heads.delete(previous);cards.delete(range(previous));events.delete(range(previous));
  }
  if(document){
    heads.put({key,base,version:document.version,schema:document.schema},key);
    const legacy=new Set(document.legacy);
    document.nodes.forEach(({events:history,...node},i)=>{
      cards.put({...node,legacy:legacy.has(node.id)},[key,i]);
      history.forEach((event,j)=>events.put({...event,card:i},[key,i,j]));
    });
  }
  await complete;
}
export async function readLocal(key){
  const db=await localDB(),tx=db.transaction(stores,'readonly');
  const h=tx.objectStore('heads').get(key);
  const cards=tx.objectStore('cards').getAll(range(key));
  const events=tx.objectStore('events').getAll(range(key));
  await finished(tx);
  if(!h.result)return null;
  const {base,version,schema}=h.result,legacy=[];
  const nodes=cards.result.map(({legacy:old,...node})=>{
    if(old)legacy.push(node.id);
    return {...node,events:[]};
  });
  for(const {card,...event} of events.result)nodes[card].events.push(event);
  return {key,base,document:validateData({version,schema,nodes,legacy})};
}
export async function guest(){
  const old=localStorage.getItem(STORAGE_KEY);
  if(old!==null){
    const migrated=validateData(JSON.parse(old));
    await persist('guest',migrated);
    if(localStorage.getItem(STORAGE_KEY)===old)localStorage.removeItem(STORAGE_KEY);
    return migrated;
  }
  return (await readLocal('guest'))?.document;
}
export async function drafts(uid){
  const pending=pendingFor(localStorage,uid);
  for(const item of pending){
    await persist(item.key,item.document,item.base);
    localStorage.removeItem(item.key);
  }
  const db=await localDB(),tx=db.transaction('heads','readonly');
  const keys=tx.objectStore('heads').getAllKeys(IDBKeyRange.bound(prefix(uid),prefix(uid)+'\uffff'));
  await finished(tx);
  return (await Promise.all(keys.result.map(readLocal))).filter(Boolean);
}
export const draftStorage={
  save(item,previous){return persist(item.key,item.document,item.base,previous?.key);},
  remove(key){return persist(key,null);}
};
