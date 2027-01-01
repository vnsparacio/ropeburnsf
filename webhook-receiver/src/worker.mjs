// Synthetic-only webhook inbox. No Notion/Gmail access or logging.
const MAX = 256 * 1024;
const TTL = 72 * 3600;
const enc = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
const sha = async value => hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const reply = (status, body) => Response.json(body, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const deny = (status, error) => reply(status, {error});
const uuid = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const secretOK = s => typeof s === 'string' && s.length >= 32;
async function matches(a, b) {
  if (!a || !b) return false;
  const left = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(a)));
  const right = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(b)));
  let diff = 0;
  for (let i=0;i<left.length;i++) diff |= left[i]^right[i];
  return diff === 0;
}
function config(env) {
  try {
    const evt = env.PILOT_EVENT_ID;
    const orders = JSON.parse(env.PILOT_ORDER_IDS);
    const ep = JSON.parse(env.EVENT_ID_PATH_JSON);
    const op = JSON.parse(env.ORDER_ID_PATH_JSON);
    const validPath = p => Array.isArray(p) && p.length > 0 && p.length <= 8 && p.every(k=>typeof k==='string' && k.length>0 && !['__proto__','constructor','prototype'].includes(k));
    if (env.CAPTURE_ENABLED !== 'true' || !['bearer','hmac'].includes(env.AUTH_MODE) ||
        !secretOK(env.WEBHOOK_SECRET) || !env.PILOT_RECEIPTS ||
        !uuid.test(evt || '') || !Array.isArray(orders) || orders.length < 1 || orders.length > 10 ||
        !orders.every(s=>typeof s==='string' && uuid.test(s)) || !validPath(ep) || !validPath(op)) return null;
    return {evt, orders, ep, op};
  } catch { return null; }
}
function pathValue(o,p) {
  for (const k of p) {
    if (!o || typeof o !== 'object' || Array.isArray(o) || !Object.hasOwn(o,k)) return undefined;
    o=o[k];
  }
  return o;
}
function canonical(o) {
  if (Array.isArray(o)) return '['+o.map(canonical).join(',')+']';
  if (o && typeof o==='object') return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
  return JSON.stringify(o);
}
async function readBody(request) {
  const len = request.headers.get('content-length');
  if (len && (!/^\d+$/.test(len)||Number(len)>MAX)) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks=[]; let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.length;
      if(size>MAX){await reader.cancel();return null;}
      chunks.push(value);
    }
    const raw=new Uint8Array(size); let offset=0;
    for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
    return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  } finally {reader.releaseLock();}
}
async function verifyHmac(request, raw, secret) {
  const ts=request.headers.get('x-sickening-timestamp') || '';
  const sig=request.headers.get('x-sickening-signature') || '';
  if (!/^\d{10}$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300||!/^sha256=[0-9a-f]{64}$/i.test(sig)) return false;
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(sig.slice(7).match(/../g),h=>parseInt(h,16));
  return crypto.subtle.verify('HMAC',key,bytes,enc.encode(ts+'.'+raw));
}
export default {
  async fetch(request,env) {
    try {
      const url=new URL(request.url), c=config(env);
      if (url.pathname==='/health' && request.method==='GET') return reply(200,{status:'ok',mode:'synthetic-pilot',ingestion:c?'ready':'locked'});
      if (url.pathname==='/webhook/sickening') {
        if(request.method!=='POST') return deny(405,'method_not_allowed');
        if(!c) return deny(503,'pilot_locked');
        if(env.AUTH_MODE==='bearer' && !await matches(request.headers.get('authorization'),'Bearer '+env.WEBHOOK_SECRET)) return deny(401,'unauthorized');
        if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') return deny(415,'json_required');
        let raw;
        try {raw=await readBody(request);} catch {return deny(400,'invalid_body');}
        if(raw===null) return deny(413,'body_too_large');
        if(env.AUTH_MODE==='hmac' && !await verifyHmac(request,raw,env.WEBHOOK_SECRET)) return deny(401,'unauthorized');
        let data;
        try{data=JSON.parse(raw);}catch{return deny(400,'invalid_json');}
        const event=pathValue(data,c.ep), order=pathValue(data,c.op);
        if(typeof event!=='string'||typeof order!=='string') return deny(422,'expected_id_fields_missing');
        if(event!==c.evt||!c.orders.includes(order)) return deny(403,'outside_synthetic_pilot');
        const digest=await sha(canonical(data));
        const key='receipt:'+order+':'+digest;
        // Identical payloads converge on one key; KV is eventually consistent, not transactional.
        if(!(await env.PILOT_RECEIPTS.get(key))) await env.PILOT_RECEIPTS.put(key,JSON.stringify({received_at:new Date().toISOString(),digest,payload:data}),{expirationTtl:TTL});
        return reply(202,{accepted:true,receipt:digest});
      }
      // Private operator inspection; independently authenticated. Never use a URL token.
      if (url.pathname==='/pilot/receipts' || /^\/pilot\/receipt\/[a-f0-9]{64}$/.test(url.pathname)) {
        if(request.method!=='GET') return deny(405,'method_not_allowed');
        if(!c || !secretOK(env.OPERATOR_SECRET) || env.OPERATOR_SECRET===env.WEBHOOK_SECRET) return deny(503,'pilot_locked');
        if(!await matches(request.headers.get('authorization'),'Bearer '+env.OPERATOR_SECRET)) return deny(401,'unauthorized');
        const order=url.searchParams.get('order_id');
        if(!c.orders.includes(order)) return deny(403,'outside_synthetic_pilot');
        const prefix='receipt:'+order+':';
        if(url.pathname==='/pilot/receipts'){
          const result=await env.PILOT_RECEIPTS.list({prefix,limit:100});
          return reply(200,{receipts:result.keys.map(k=>k.name.slice(prefix.length)),complete:result.list_complete});
        }
        const record=await env.PILOT_RECEIPTS.get(prefix+url.pathname.split('/').pop());
        return record?reply(200,JSON.parse(record)):deny(404,'not_found');
      }
      return deny(404,'not_found');
    } catch {return deny(503,'temporarily_unavailable');}
  }
};
