import {validateData} from './core.js?v=b9362cdcb12b';
import {Outdated,LoginRequired} from './cloud.js?v=b9362cdcb12b';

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
    try {
      this.storage.setItem(key,JSON.stringify({base,document}));
      if (previous) this.storage.removeItem(previous.key);
      this.volatile = false;
    } catch { this.volatile = true; }
  }
  forget() {
    if (this.draft) this.storage.removeItem(this.draft.key);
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
