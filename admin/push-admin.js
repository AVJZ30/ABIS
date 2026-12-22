'use strict';
(function(){
 const get=id=>document.getElementById(id);
 const btn=get('orderAlertsDevice'),note=get('orderAlertsDeviceStatus'),install=get('orderAlertsInstall');
 const base=ABIS_SUPABASE_URL+'/functions/v1/abis-order-push';
 let registration=null,version=0,active=false,busy=false,publicKey=null,installEvent=null,initRunning=false;
 const supported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 function status(message=''){note.textContent=message;}
 function paint(){
  btn.hidden=!authorized;btn.disabled=busy;btn.textContent=active?'Desactivar notificaciones push':'Activar notificaciones push';btn.setAttribute('aria-pressed',String(active));
  install.hidden=!authorized||standalone();
 }
 window.abisRenderPushButton=paint;
 async function api(action=null,payload={}){
  if(!authorized||!db)throw Error('Inicia sesión en el administrador.');
  const {data,error}=await db.auth.getSession();if(error||!data.session?.access_token)throw Error('Tu sesión ha caducado.');
  const options={method:action?'POST':'GET',headers:{authorization:'Bearer '+data.session.access_token,apikey:ABIS_SUPABASE_KEY,'content-type':'application/json'},cache:'no-store'};
  if(action)options.body=JSON.stringify({action,...payload});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);options.signal=controller.signal;let response;try{response=await fetch(base,options);}finally{clearTimeout(timer);}let result;try{result=await response.json();}catch{}
  if(!response.ok)throw Error(response.status===403?'Acceso de administrador requerido.':'El servicio push todavía no está disponible. Revisa la activación en Supabase.');
  return result;
 }
 function decodeVapid(key){const raw=atob((key+'='.repeat((4-key.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
 function setPushPreference(on){try{localStorage.setItem('abis-admin-push-enabled',on?'yes':'no');}catch{}}
 function optedOut(){try{return localStorage.getItem('abis-admin-push-enabled')==='no';}catch{return false;}}
 async function ensureRegistration(){
  if(registration)return registration;
  const reg=await navigator.serviceWorker.register('/admin/sw.js',{scope:'/admin/',updateViaCache:'none'});
  if(reg.active)return registration=reg;
  registration=await navigator.serviceWorker.ready;return registration;
 }
 async function init(){
  if(!authorized||initRunning)return;initRunning=true;const current=++version;active=false;paint();
  try{
   if(!supported()){if(current===version)status('Instala el panel como aplicación para recibir avisos. Tu navegador debe ser compatible con Web Push.');return;}
   const reg=await ensureRegistration();
   if(current!==version||!authorized)return;
   try{const conf=await api();if(current===version&&authorized)publicKey=conf?.publicKey||null;}catch{}
   if(current!==version||!authorized)return;
   const sub=await reg.pushManager.getSubscription();
   if(current!==version||!authorized)return;
   if(!sub||Notification.permission!=='granted'||optedOut()){status('Activa los avisos para recibir nuevos pedidos incluso con el panel cerrado.');return;}
   try{const result=await api('status',{endpoint:sub.endpoint});if(current!==version||!authorized)return;active=!!result?.active;status(active?'Recibirás avisos solo de pedidos nuevos.':'Pulsa Activar notificaciones push para vincular este dispositivo.');}
   catch(error){if(current===version&&authorized)status(error.message||'No se pudo comprobar la suscripción.');}
  }catch(error){if(current===version&&authorized)status('No se pudo preparar la aplicación. Actualiza la página y vuelve a intentarlo.');}
  finally{if(current===version){initRunning=false;paint();}}
 }
 window.abisPushInit=init;
 window.abisResetPush=()=>{version++;active=false;busy=false;initRunning=false;paint();};
 async function disable(returning=false){
  const reg=registration||(supported()?await navigator.serviceWorker.getRegistration('/admin/'):null);
  const sub=await reg?.pushManager.getSubscription();
  if(sub){
   // Unsubscribe invalida el endpoint aun si la conexión con Supabase falla.
   let removed=false;
   try{removed=await sub.unsubscribe();}catch{}
   let serverRemoved=false;
   try{await api('unsubscribe',{endpoint:sub.endpoint});serverRemoved=true;}catch{}
   if(!removed&&!serverRemoved)throw Error('No se pudo desactivar la suscripción. Revisa tu conexión.');
  }
  if(!returning)setPushPreference(false);active=false;
 }
 window.abisPushLogout=async()=>{try{await disable(true);}catch{status('No se pudo comprobar el cierre de los avisos.');}};
 btn.onclick=async()=>{
  if(!authorized||busy)return;
  if(!supported()){status('Instala el panel en la pantalla de inicio con un navegador compatible y vuelve a entrar.');return;}
  busy=true;const current=version;paint();
  try{
   if(active){await disable();if(current===version)status('Notificaciones push desactivadas.');return;}
   // La solicitud de permiso se ejecuta directamente desde el toque del administrador.
   const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
   if(permission!=='granted'){if(current===version)status('Permite las notificaciones en la configuración de tu navegador.');return;}
   const reg=await ensureRegistration();
   if(!publicKey){const conf=await api();publicKey=conf?.publicKey||null;}if(!publicKey)throw Error('El servicio push todavía no está configurado.');
   if(current!==version||!authorized)return;
   let old=await reg.pushManager.getSubscription();const key=decodeVapid(publicKey);
   if(old?.options?.applicationServerKey){const prior=new Uint8Array(old.options.applicationServerKey);if(prior.length!==key.length||prior.some((v,i)=>v!==key[i])){await disable(true);old=null;}}
   const sub=old||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   try{await api('subscribe',{subscription:sub.toJSON()});}
   catch(error){if(!old)await sub.unsubscribe().catch(()=>{});throw error;}
   if(current!==version||!authorized){await sub.unsubscribe().catch(()=>{});return;}
   setPushPreference(true);active=true;status('¡Listo! Recibirás avisos de nuevos pedidos aunque cierres el panel.');
  }catch(error){if(current===version)status(error.message||'No se pudieron activar las notificaciones.');}
  finally{if(current===version){busy=false;paint();}}
 };
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installEvent=event;paint();});
 window.addEventListener('appinstalled',()=>{installEvent=null;paint();});
 install.onclick=async()=>{
  if(!authorized)return;
  if(installEvent){const event=installEvent;installEvent=null;try{await event.prompt();await event.userChoice;}catch{}paint();return;}
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))status('En Safari: toca Compartir, luego Añadir a pantalla de inicio. Abre Abi´ S Admin desde el icono.');
  else status('Abre el menú de tu navegador y elige Instalar aplicación o Añadir a pantalla de inicio.');
 };
 if(authorized)init();else paint();
})();
