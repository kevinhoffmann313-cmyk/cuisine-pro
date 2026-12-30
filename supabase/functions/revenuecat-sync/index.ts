import { createClient } from 'npm:@supabase/supabase-js@2';
import { PRODUCTS, UUID, readEntitlement, eventUsers } from './entitlement.mjs';

// Deploy with JWT gateway verification disabled: this handler verifies user JWTs
// with Supabase Auth and RevenueCat webhooks against a separate random secret.
const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply = (status:number, data:unknown) => new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
async function equalSecret(a:string,b:string) {
  if (!a || !b) return false;
  const enc=new TextEncoder();
  const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);
  let mismatch=0;const aa=new Uint8Array(x),bb=new Uint8Array(y);
  for(let i=0;i<aa.length;i++) mismatch|=aa[i]^bb[i];
  return mismatch===0;
}
Deno.serve(async (req:Request) => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if (req.method!=='POST') return reply(405,{ok:false});
  const url=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const rcKey=Deno.env.get('REVENUECAT_SECRET_KEY'), entitlementId=Deno.env.get('REVENUECAT_ENTITLEMENT_ID');
  const webhookSecret=Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  if (!url || !key || !rcKey || !entitlementId || !webhookSecret || webhookSecret.length<32) return reply(503,{ok:false});
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const header=req.headers.get('Authorization')||'';
  if(!header.startsWith('Bearer '))return reply(401,{ok:false});
  const token=header.slice(7);
  async function synchronize(user:string) {
    const response=await fetch('https://api.revenuecat.com/v1/subscribers/'+encodeURIComponent(user),{
      headers:{Authorization:'Bearer '+rcKey,Accept:'application/json'},signal:AbortSignal.timeout(15000)
    });
    if(!response.ok)throw new Error('RevenueCat unavailable');
    const result=readEntitlement(await response.json(),user,entitlementId!);
    const {error}=await admin.rpc('apply_revenuecat_entitlement',{
      p_user_id:user,p_product:result.product,p_expiration:result.expiration,p_checked_at:result.checkedAt
    });
    if(error)throw new Error('Entitlement update failed');
  }
  try {
    if(await equalSecret(token,webhookSecret)) {
      const body=await req.json();
      if(!body?.event || typeof body.event.type!=='string') return reply(400,{ok:false});
      if(body.event.type==='TEST')return reply(200,{ok:true});
      const users=eventUsers(body.event);
      if(users.length>50)return reply(400,{ok:false});
      for(const user of users) {
        const {data,error}=await admin.auth.admin.getUserById(user);
        if(error && error.status!==404)throw new Error('Auth lookup failed');
        if(data?.user?.id===user)await synchronize(user);
      }
      return reply(200,{ok:true});
    }
    const {data,error}=await admin.auth.getUser(token);
    const user=data?.user?.id;
    if(error || !user || !UUID.test(user))return reply(401,{ok:false});
    // Ignore any client-supplied user id, purchase data or entitlement claims.
    await synchronize(user);
    return reply(200,{ok:true,products:PRODUCTS});
  } catch {
    // Never log receipts, JWTs, secret keys or customer identities.
    return reply(503,{ok:false});
  }
});
