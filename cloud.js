// Public browser configuration. Only the authenticated owner's RLS policies grant access.
const origin = 'https://qdfdxcpvbcygmseexfim.supabase.co';
const apiKey = 'sb_publishable_1N7rzYoGyCXZcuHvVmtWJg_NH0kd82A';
export const SESSION = 'vetki-auth-v1';

export class LoginRequired extends Error {}
export class Outdated extends Error {}
export class RemoteError extends Error {
  constructor(status, code) {
    super('Supabase HTTP ' + status);
    this.status = status;
    this.code = code;
  }
}

async function request(path, {method = 'GET', body, token} = {}) {
  const headers = {apikey: apiKey, Accept: 'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  if (path.startsWith('/rest/') && body) headers.Prefer = 'return=representation';
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), 15000);
  try {
    const response = await fetch(origin + path, {
      method, headers, body: body && JSON.stringify(body), signal: timer.signal,
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new RemoteError(response.status, data?.code);
    return data;
  } finally { clearTimeout(timeout); }
}

export function session() {
  try {
    const value = JSON.parse(localStorage.getItem(SESSION));
    if (value?.uid && value?.access && value?.refresh) return value;
  } catch {}
  return null;
}
function persist(data) {
  if (!data?.user?.id || !data.access_token || !data.refresh_token) throw new LoginRequired();
  const next = {
    uid: data.user.id, email: data.user.email, access: data.access_token, refresh: data.refresh_token,
    expires: Date.now() + (data.expires_in || 3600) * 1000
  };
  localStorage.setItem(SESSION, JSON.stringify(next));
  return next;
}
export async function login(email, password) {
  const data = await request('/auth/v1/token?grant_type=password', {
    method: 'POST', body: {email: email.trim(), password}
  });
  return persist(data);
}
export async function logout() {
  const current = session();
  localStorage.removeItem(SESSION);
  if (current) await request('/auth/v1/logout?scope=local', {method:'POST',token:current.access});
}

let refresh;
async function tokenFor(uid, rejected) {
  const valid = s => s && s.uid === uid && s.expires > Date.now() + 60000 && s.access !== rejected;
  const current = session();
  if (valid(current)) return current.access;
  const renew = async () => {
    const s = session();
    if (s?.uid !== uid) throw new LoginRequired();
    if (valid(s)) return s.access;
    let data;
    try {
      data = await request('/auth/v1/token?grant_type=refresh_token', {
        method:'POST', body:{refresh_token:s.refresh}
      });
    } catch (e) {
      if ([400,401,403].includes(e.status)) throw new LoginRequired();
      throw e;
    }
    if (session()?.refresh !== s.refresh || data?.user?.id !== uid) throw new LoginRequired();
    return persist(data).access;
  };
  if (!refresh) {
    const locks = globalThis.navigator?.locks;
    refresh = (locks ? locks.request(SESSION,renew) : renew()).finally(() => {refresh = null;});
  }
  const access = await refresh;
  if (session()?.uid !== uid) throw new LoginRequired();
  return access;
}
export const fetchCatalog=()=>request('/rest/v1/rpc/planner_catalog',{method:'POST',body:{}});
export function client(uid) {
  const owner = 'user_id=eq.' + encodeURIComponent(uid);
  async function api(query, options = {}) {
    const path = query ? '/rest/v1/vetki_maps?' + query : '/rest/v1/rpc/save_vetki';
    const token = await tokenFor(uid);
    try { return await request(path, {...options,token}); }
    catch (e) {
      if (e.status !== 401) throw e;
      const renewed = await tokenFor(uid,token);
      return request(path, {...options,token:renewed});
    }
  }
  return {
    async read(headOnly = false) {
      const rows = await api(owner + '&select=revision,updated_at' + (headOnly ? '' : ',document'));
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('Invalid response');
      return rows[0] || null;
    },
    async write(document, base) {
      let rows;
      try {
        rows = await api(null, {
          method:'POST', body:{p_document:document,p_revision:base}
        });
      } catch (e) {
        if (e.status === 409) throw new Outdated();
        throw e;
      }
      if (!Array.isArray(rows)) throw new Error('Invalid response');
      if (!rows.length) throw new Outdated();
      if (!rows[0].revision) throw new Error('Missing revision');
      return rows[0];
    }
  };
}
