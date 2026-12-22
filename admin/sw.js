'use strict';
// Exclusivo para /admin/. No almacena páginas, credenciales ni datos de compras.
const ADMIN_URL='/admin/#pedidos';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let data;try{data=event.data?.json();}catch{return;}
 if(data?.type!=='new_order'||typeof data.orderId!=='string'||!(/^[0-9a-f-]{36}$/i.test(data.orderId)))return;
 const code='ABI-'+data.orderId.replace(/-/g,'').slice(0,12).toUpperCase();
 event.waitUntil(self.registration.showNotification('ABI´ S DENIM · Nuevo pedido',{
  body:code+' · Tienes un pedido por confirmar.',
  icon:'/favicon/android-chrome-192x192.png',
  badge:'/favicon/favicon-32x32.png',
  tag:'abis-order-'+data.orderId,
  renotify:false,
  data:{url:ADMIN_URL}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const tab of tabs){const url=new URL(tab.url);if(url.origin===self.location.origin&&url.pathname.startsWith('/admin/')){
   try{await tab.navigate(ADMIN_URL);await tab.focus();return;}catch{}
  }}
  await self.clients.openWindow(ADMIN_URL);
 })());
});
