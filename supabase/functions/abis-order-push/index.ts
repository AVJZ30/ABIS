// ABI´ S DENIM: Edge Function abis-order-push.
// Desplegar con verificación JWT del gateway DESACTIVADA:
// la función verifica cada JWT de admin o la clave interna del dispatcher.
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import webpush from "npm:web-push@3.6.7";

const ORIGIN="https://abisdenim.netlify.app";
const url=Deno.env.get("SUPABASE_URL")!;
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});}
function sameSecret(a:string,b:string){if(!a||!b||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function allowedEndpoint(value:unknown):value is string{
 if(typeof value!=="string"||value.length<20||value.length>1800)return false;
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return false;
  const h=u.hostname.toLowerCase();return h==="fcm.googleapis.com"||h==="android.googleapis.com"||h==="web.push.apple.com"||h.endsWith(".push.apple.com")||h==="updates.push.services.mozilla.com"||h.endsWith(".push.services.mozilla.com")||h.endsWith(".notify.windows.com")||h.endsWith(".wns.windows.com")||h.endsWith(".push.microsoft.com");
 }catch{return false;}
}
function validKeys(p:unknown,a:unknown){return typeof p==="string"&&/^[A-Za-z0-9_-]{80,100}$/.test(p)&&typeof a==="string"&&/^[A-Za-z0-9_-]{20,32}$/.test(a);}
async function config(){
 const {data,error}=await db.from("abis_push_config").select("dispatch_secret,vapid_public,vapid_private").eq("singleton",true).single();
 if(error||!data)throw Error("Push no configurado");
 return data;
}
async function pushKeys(){
 let cfg=await config();
 if(!cfg.vapid_public||!cfg.vapid_private){
  const keys=webpush.generateVAPIDKeys();
  const {error}=await db.from("abis_push_config").update({vapid_public:keys.publicKey,vapid_private:keys.privateKey}).eq("singleton",true).is("vapid_public",null);
  if(error)throw Error("No se pudo preparar Web Push");
  cfg=await config();
 }
 if(!cfg.vapid_public||!cfg.vapid_private)throw Error("Claves no disponibles");
 return cfg;
}
async function adminId(req:Request){
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return null;
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const {data:admin,error:adminError}=await db.from("abis_admins").select("user_id").eq("user_id",data.user.id).maybeSingle();
 return !adminError&&admin?data.user.id:null;
}
async function eraseJob(id:string){const {error}=await db.from("abis_push_jobs").delete().eq("id",id);if(error)throw Error("No se pudo cerrar el trabajo");}
async function retryJob(job:any){
 const seconds=Math.min(900,30*Math.pow(2,Math.max(0,job.attempt_no-1)));
 await db.from("abis_push_jobs").update({next_attempt_at:new Date(Date.now()+seconds*1000).toISOString()}).eq("id",job.job_id);
}
async function deliver(job:any,keys:any){
 try{
  const [{data:subscription,error:subError},{data:order,error:orderError}]=await Promise.all([
   db.from("abis_push_subscriptions").select("id,admin_id,endpoint,p256dh,auth_key").eq("id",job.subscription_id).maybeSingle(),
   db.from("abis_orders").select("id,status").eq("id",job.order_id).maybeSingle()
  ]);
  if(subError||orderError)throw Error("No se pudo consultar el aviso");
  if(!subscription||!order||order.status!=="pending"){await eraseJob(job.job_id);return;}
  const {data:admin,error:adminError}=await db.from("abis_admins").select("user_id").eq("user_id",subscription.admin_id).maybeSingle();
  if(adminError)throw Error("No se pudo comprobar el administrador");
  if(!admin||!allowedEndpoint(subscription.endpoint)||!validKeys(subscription.p256dh,subscription.auth_key)){
   await db.from("abis_push_subscriptions").delete().eq("id",job.subscription_id);await eraseJob(job.job_id);return;
  }
  try{
   await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth_key}},
    JSON.stringify({type:"new_order",orderId:job.order_id}),{
     vapidDetails:{subject:ORIGIN+"/admin/",publicKey:keys.vapid_public,privateKey:keys.vapid_private},
     TTL:3600,urgency:"high",timeout:8000
    });
  }catch(error:any){
   if(error?.statusCode===404||error?.statusCode===410){await db.from("abis_push_subscriptions").delete().eq("id",job.subscription_id);await eraseJob(job.job_id);return;}
   throw Error("Servicio push no disponible");
  }
  await eraseJob(job.job_id);
 }catch{await retryJob(job);}
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="GET"&&req.method!=="POST")return json({error:"Método no permitido"},405);
 try{
  const dispatch=req.headers.get("x-abis-dispatch");
  if(dispatch){
   if(req.method!=="POST"||dispatch.length>100)return json({error:"No autorizado"},401);
   const cfg=await config();
   if(!sameSecret(dispatch,cfg.dispatch_secret))return json({error:"No autorizado"},401);
   if(!cfg.vapid_public||!cfg.vapid_private)return json({ok:true});
   const {data:jobs,error}=await db.rpc("abis_claim_push_jobs");
   if(error)throw Error("No se pudo tomar la cola");
   await Promise.allSettled((jobs||[]).map((job:any)=>deliver(job,cfg)));
   return json({ok:true});
  }
  if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return json({error:"Origen no autorizado"},403);
  const uid=await adminId(req);
  if(!uid)return json({error:"Solo administradores autorizados"},403);
  if(req.method==="GET"){
   const cfg=await pushKeys();
   return json({publicKey:cfg.vapid_public});
  }
  if(Number(req.headers.get("content-length")||0)>10000)return json({error:"Solicitud demasiado grande"},413);
  const raw=await req.text();if(raw.length>10000)return json({error:"Solicitud demasiado grande"},413);
  let body:any;
  try{body=JSON.parse(raw);}catch{return json({error:"JSON inválido"},400);}
  if(body?.action==="subscribe"){
   const sub=body.subscription;
   if(!allowedEndpoint(sub?.endpoint)||!validKeys(sub?.keys?.p256dh,sub?.keys?.auth))return json({error:"Suscripción no compatible"},400);
   const {error}=await db.from("abis_push_subscriptions").upsert({admin_id:uid,endpoint:sub.endpoint,p256dh:sub.keys.p256dh,auth_key:sub.keys.auth,updated_at:new Date().toISOString()},{onConflict:"endpoint"});
   if(error)throw Error("No se pudo guardar el dispositivo");
   return json({ok:true});
  }
  if(body?.action==="unsubscribe"){
   if(!allowedEndpoint(body.endpoint))return json({error:"Suscripción inválida"},400);
   const {error}=await db.from("abis_push_subscriptions").delete().eq("admin_id",uid).eq("endpoint",body.endpoint);
   if(error)throw Error("No se pudo retirar el dispositivo");
   return json({ok:true});
  }
  if(body?.action==="status"){
   if(!allowedEndpoint(body.endpoint))return json({error:"Suscripción inválida"},400);
   const {data,error}=await db.from("abis_push_subscriptions").select("id").eq("admin_id",uid).eq("endpoint",body.endpoint).maybeSingle();
   if(error)throw Error("No se pudo comprobar el dispositivo");
   return json({active:!!data});
  }
  return json({error:"Acción inválida"},400);
 }catch{
  // Nunca registrar claves, tokens, endpoints ni datos de clientes en los logs.
  console.error("ABI order push: error de configuración o procesamiento");
  return json({error:"Servicio push no disponible"},503);
 }
});
