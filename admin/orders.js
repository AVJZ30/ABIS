'use strict';
const orderEl=id=>document.getElementById(id);
const ORDER_BASE_FIELDS='id,created_at,status,reviewed_at,customer_names,customer_surnames,customer_id,customer_phone,bank,delivery,province,items,subtotal,shipping,total';
const ORDER_FIELDS=ORDER_BASE_FIELDS+',ug_date,ug_time';
const orderFmt=new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'});
const orderDate=new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'medium',timeStyle:'short'});
const orderLabels={pending:'Por confirmar',confirmed:'Confirmado',rejected:'Rechazado'};
const orderDeliveryNames={servientrega:'Servientrega',indrive:'inDrive · Guayaquil',ug:'Presencial en la UG'};
const orderBanks={pichincha:'Banco Pichincha',guayaquil:'Banco Guayaquil'};
let orderFilter='pending',orderLimit=30,orderLoadVersion=0,orderDetailVersion=0,activeOrder=null,orderReviewBusy=false,orderLoading=false;
let alertVersion=0,alertBusy=false,alertBaseline=false,alertNewest=0,alertNewestIds=new Set(),alertHistory=[],alertToastTimer=null,alertDeviceEnabled=false,alertNative=null;
const orderCode=id=>'ABI-'+String(id).replace(/-/g,'').slice(0,12).toUpperCase();
const orderMoney=n=>orderFmt.format(Number(n)||0);
function orderUGSchedule(row){if(!row.ug_date||!row.ug_time)return null;const d=new Date(row.ug_date+'T12:00:00Z');const [h,m]=String(row.ug_time).split(':').map(Number);if(!Number.isFinite(d.getTime())||!Number.isFinite(h)||!Number.isFinite(m))return null;const label=new Intl.DateTimeFormat('es-EC',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(d);return label+' · '+(h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' a. m.':' p. m.');}
const orderNode=(tag,value,cls)=>{const node=document.createElement(tag);if(value!=null)node.textContent=value;if(cls)node.className=cls;return node;};
function orderMessage(msg='',error=false,id='ordersStatus'){const n=orderEl(id);n.textContent=msg;n.className='status '+(error?'error':'');}
function orderError(err){return ['PGRST205','42P01','42501'].includes(err?.code)?'Activa supabase-pedidos.sql en tu proyecto Supabase para habilitar los pedidos.':'No se pudieron consultar los pedidos. Intenta nuevamente.';}
function resetOrdersSession(){
 resetOrderAlerts();orderLoadVersion++;orderDetailVersion++;orderLoading=false;orderReviewBusy=false;activeOrder=null;orderFilter='pending';orderLimit=30;
 orderEl('ordersList').replaceChildren();orderEl('ordersCount').textContent='';orderEl('pendingOrderBadge').hidden=true;
 orderEl('orderReviewDetails').replaceChildren();orderEl('orderReviewReceipt').replaceChildren();if(orderEl('orderReviewDialog').open)orderEl('orderReviewDialog').close();
 for(const b of document.querySelectorAll('[data-order-filter]'))b.setAttribute('aria-pressed',String(b.dataset.orderFilter==='pending'));
}
function toggleOrderAlerts(open){
 orderEl('orderAlertsPanel').hidden=!open;orderEl('orderAlertsBell').setAttribute('aria-expanded',String(open));
}
function hideOrderArrival(){clearTimeout(alertToastTimer);orderEl('orderArrivalToast').hidden=true;}
function resetOrderAlerts(){
 alertVersion++;alertBusy=false;alertBaseline=false;alertNewest=0;alertNewestIds.clear();alertHistory=[];alertDeviceEnabled=false;
 alertNative?.close();alertNative=null;hideOrderArrival();toggleOrderAlerts(false);
 orderEl('orderAlertsWrap').hidden=true;orderEl('orderAlertsBadge').hidden=true;orderEl('orderAlertsList').replaceChildren();
 orderEl('orderAlertsSummary').textContent='Consultando pedidos…';orderEl('orderAlertsDeviceStatus').textContent='';
}
function orderDeviceSupported(){return typeof Notification!=='undefined'&&typeof Notification.requestPermission==='function'&&window.isSecureContext;}
function renderOrderAlertDevice(){
 const btn=orderEl('orderAlertsDevice');btn.hidden=!orderDeviceSupported();
 btn.textContent=alertDeviceEnabled?'Desactivar avisos del navegador':'Activar avisos del navegador';
 btn.setAttribute('aria-pressed',String(alertDeviceEnabled));
}
function goPendingOrders(){
 if(!authorized)return;toggleOrderAlerts(false);hideOrderArrival();orderFilter='pending';orderLimit=30;
 for(const b of document.querySelectorAll('[data-order-filter]'))b.setAttribute('aria-pressed',String(b.dataset.orderFilter==='pending'));
 if(location.hash==='#pedidos')loadOrders();else location.hash='#pedidos';
}
function renderAlertHistory(){
 const host=orderEl('orderAlertsList');host.replaceChildren();
 if(!alertHistory.length){host.append(orderNode('p','Aún no han llegado pedidos nuevos en esta sesión.','order-alert-summary'));return;}
 for(const row of alertHistory){const item=orderNode('div',null,'order-alert-item');item.append(orderNode('strong','Nuevo pedido '+orderCode(row.id)),orderNode('small',orderDate.format(new Date(row.created_at))));host.append(item);}
}
function processOrderAlerts(rows,count){
 const stamped=rows.map(row=>({...row,stamp:Date.parse(row.created_at)})).filter(x=>Number.isFinite(x.stamp));
 const current=stamped.length?Math.max(...stamped.map(row=>row.stamp)):0;
 const fresh=alertBaseline?stamped.filter(row=>row.stamp>alertNewest||(row.stamp===alertNewest&&!alertNewestIds.has(row.id))):[];
 if(current>alertNewest){alertNewest=current;alertNewestIds=new Set(stamped.filter(row=>row.stamp===current).map(row=>row.id));}
 else if(current===alertNewest){for(const row of stamped.filter(row=>row.stamp===current))alertNewestIds.add(row.id);}
 alertBaseline=true;
 if(fresh.length){
  alertHistory=[...fresh,...alertHistory].slice(0,10);
  const label=fresh.length===1?'¡Nuevo pedido!':'¡'+fresh.length+' pedidos nuevos!';
  const description=fresh.length===1?orderCode(fresh[0].id)+' · Pendiente de confirmación':'Revisa los pedidos pendientes de confirmar.';
  orderEl('orderArrivalTitle').textContent=label;orderEl('orderArrivalText').textContent=description;orderEl('orderArrivalToast').hidden=false;
  clearTimeout(alertToastTimer);alertToastTimer=setTimeout(hideOrderArrival,15000);
  if(alertDeviceEnabled&&orderDeviceSupported()&&Notification.permission==='granted'){
   try{alertNative?.close();alertNative=new Notification('Abi´ S DENIM · '+label,{body:description,icon:'../favicon/android-chrome-192x192.png',tag:'abis-orders'});
    alertNative.onclick=()=>{if(authorized){window.focus();goPendingOrders();}alertNative?.close();};
   }catch{alertDeviceEnabled=false;renderOrderAlertDevice();orderEl('orderAlertsDeviceStatus').textContent='Este navegador solo admite avisos dentro del panel.';}
  }
 }
 renderAlertHistory();
 const badge=orderEl('pendingOrderBadge'),headerBadge=orderEl('orderAlertsBadge');
 for(const b of [badge,headerBadge]){b.textContent=count??0;b.hidden=!count;}
 orderEl('orderAlertsBell').setAttribute('aria-label','Notificaciones de pedidos: '+(count??0)+' por confirmar');
 orderEl('orderAlertsSummary').textContent=count?count+' '+(count===1?'pedido por confirmar':'pedidos por confirmar'):'No hay pedidos por confirmar.';
}
async function updateOrdersBadge(){
 if(!authorized||!db||alertBusy)return;const version=alertVersion;alertBusy=true;
 orderEl('orderAlertsWrap').hidden=false;renderOrderAlertDevice();
 try{
  const {data,count,error}=await db.from('abis_orders').select('id,created_at',{count:'exact'}).eq('status','pending').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
  if(error||!authorized||version!==alertVersion)return;
  processOrderAlerts(data||[],count??data?.length??0);
 }catch{}finally{if(version===alertVersion)alertBusy=false;}
}
orderEl('orderAlertsBell').onclick=()=>{const open=orderEl('orderAlertsPanel').hidden;toggleOrderAlerts(open);if(open)updateOrdersBadge();};
orderEl('orderAlertsClose').onclick=()=>toggleOrderAlerts(false);
orderEl('orderAlertsGo').onclick=goPendingOrders;orderEl('orderArrivalGo').onclick=goPendingOrders;orderEl('orderArrivalDismiss').onclick=hideOrderArrival;
document.addEventListener('click',event=>{if(!orderEl('orderAlertsWrap').contains(event.target))toggleOrderAlerts(false);});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!orderEl('orderAlertsPanel').hidden){toggleOrderAlerts(false);orderEl('orderAlertsBell').focus();}});
orderEl('orderAlertsDevice').onclick=async()=>{
 if(!authorized||!orderDeviceSupported())return;const version=alertVersion;
 if(alertDeviceEnabled){alertDeviceEnabled=false;alertNative?.close();orderEl('orderAlertsDeviceStatus').textContent='Avisos del navegador desactivados.';renderOrderAlertDevice();return;}
 try{
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(!authorized||version!==alertVersion)return;
  if(permission==='granted'){alertDeviceEnabled=true;orderEl('orderAlertsDeviceStatus').textContent='Avisos activados mientras el panel esté abierto.';}
  else orderEl('orderAlertsDeviceStatus').textContent='Sin permiso del navegador. Seguirás viendo los avisos en el panel.';
 }catch{if(authorized&&version===alertVersion)orderEl('orderAlertsDeviceStatus').textContent='Los avisos del dispositivo no están disponibles.';}
 if(authorized&&version===alertVersion)renderOrderAlertDevice();
};
function orderStatusChip(status){return orderNode('span',orderLabels[status]||status,'order-admin-status '+status);}
function renderOrderCard(row){
 const card=orderNode('article',null,'order-admin-card'),main=orderNode('div'),side=orderNode('div',null,'order-admin-total');
 main.append(orderNode('h3',row.customer_names+' '+row.customer_surnames),orderNode('p',orderCode(row.id)+' · '+orderDate.format(new Date(row.created_at))),orderNode('p',(orderDeliveryNames[row.delivery]||row.delivery)+(row.province?' · '+row.province:'')),orderStatusChip(row.status));if(orderUGSchedule(row))main.append(orderNode('p','Horario UG: '+orderUGSchedule(row)));
 side.append(orderNode('div',orderMoney(row.total)));const btn=orderNode('button','Ver pedido','ghost');btn.type='button';btn.onclick=()=>openOrderReview(row);side.append(btn);card.append(main,side);return card;
}
async function loadOrders(silent=false){
 if(!authorized||!db)return;
 if(silent&&orderLoading)return;
 const version=++orderLoadVersion;orderLoading=true;
 if(!silent)orderMessage('Cargando pedidos…');
 try{
  let result=await db.from('abis_orders').select(ORDER_FIELDS,{count:'exact'}).eq('status',orderFilter).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(orderLimit);
  if(['42703','PGRST204'].includes(result.error?.code))result=await db.from('abis_orders').select(ORDER_BASE_FIELDS,{count:'exact'}).eq('status',orderFilter).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(orderLimit);
  const {data,count,error}=result;
  if(version!==orderLoadVersion||!authorized)return;
  if(error)throw error;
  const host=orderEl('ordersList');host.replaceChildren();
  for(const row of data||[])host.append(renderOrderCard(row));
  if(!data?.length)host.append(orderNode('p','No hay pedidos en esta sección.','empty'));
  orderEl('ordersCount').textContent=(count??data?.length??0)+' pedidos';orderEl('ordersMore').hidden=(count??0)<=orderLimit;orderMessage();
 }catch(error){if(version===orderLoadVersion&&authorized)orderMessage(orderError(error),true);}
 finally{if(version===orderLoadVersion)orderLoading=false;}
 updateOrdersBadge();
}
function renderReview(row){
 const details=orderEl('orderReviewDetails');details.replaceChildren();details.append(orderStatusChip(row.status));
 const table=orderNode('div',null,'order-review-table');
 for(const [label,value] of [['Cliente',row.customer_names+' '+row.customer_surnames],['Cédula',row.customer_id],['WhatsApp',row.customer_phone],['Fecha',orderDate.format(new Date(row.created_at))],['Banco',orderBanks[row.bank]||row.bank],['Entrega',orderDeliveryNames[row.delivery]||row.delivery],['Provincia',row.province],['Horario UG',orderUGSchedule(row)],['Subtotal',orderMoney(row.subtotal)],['Envío',row.delivery==='indrive'?'Por coordinar':row.delivery==='ug'?'Gratis':orderMoney(row.shipping)],['Total a depositar',orderMoney(row.total)],['Revisado',row.reviewed_at?orderDate.format(new Date(row.reviewed_at)):null]]){
  if(value==null)continue;const box=orderNode('div');box.append(orderNode('small',label),orderNode('strong',value));table.append(box);
 }
 details.append(table,orderNode('h3','Prendas del pedido'));const lines=orderNode('div',null,'order-review-items');
 for(const x of Array.isArray(row.items)?row.items:[]){
  const item=orderNode('div',null,'order-review-item'),img=orderNode('img'),url=abisImageURL(db,x.image_path),info=orderNode('div');
  if(url){img.src=url;img.alt=x.name||'Prenda';img.loading='lazy';}else img.alt='';
  info.append(orderNode('strong',x.name),orderNode('small','Talla '+x.size+' · '+x.color+' · '+x.quantity+' ud.'));item.append(img,info,orderNode('strong',orderMoney(x.subtotal)));lines.append(item);
 }
 details.append(lines);
 orderEl('orderConfirm').hidden=row.status!=='pending';orderEl('orderReject').hidden=row.status!=='pending';orderEl('orderConfirm').disabled=true;orderEl('orderReject').disabled=true;
}
async function openOrderReview(row){
 if(!authorized||orderReviewBusy)return;const version=++orderDetailVersion;activeOrder=row;
 orderEl('orderReviewTitle').textContent=orderCode(row.id);renderReview(row);orderEl('orderReviewReceipt').replaceChildren(orderNode('h3','Comprobante de pago'),orderNode('p','Cargando imagen…'));orderMessage('',false,'orderReviewStatus');
 const dialog=orderEl('orderReviewDialog');if(!dialog.open)dialog.showModal();
 try{
  const {data,error}=await db.from('abis_orders').select('receipt_jpeg,status,reviewed_at').eq('id',row.id).single();
  if(version!==orderDetailVersion||!authorized||!dialog.open)return;if(error)throw error;
  activeOrder={...row,status:data.status,reviewed_at:data.reviewed_at};renderReview(activeOrder);if(activeOrder.status==='pending')orderEl('orderReject').disabled=false;
  if(typeof data.receipt_jpeg!=='string'||!data.receipt_jpeg.startsWith('/9j/'))throw Error('Imagen no válida');
  const img=orderNode('img',null,'order-review-receipt');img.alt='Comprobante de transferencia';img.onload=()=>{if(version===orderDetailVersion&&activeOrder?.status==='pending'){orderEl('orderConfirm').disabled=false;orderEl('orderReject').disabled=false;}};
  img.onerror=()=>orderMessage('No se pudo visualizar la imagen. Actualiza el pedido antes de confirmar.',true,'orderReviewStatus');
  orderEl('orderReviewReceipt').replaceChildren(orderNode('h3','Comprobante de pago'),img);img.src='data:image/jpeg;base64,'+data.receipt_jpeg;
 }catch(error){if(version===orderDetailVersion)orderMessage('No se pudo consultar el comprobante. Cierra y vuelve a abrir el pedido.',true,'orderReviewStatus');}
}
async function reviewOrder(status){
 if(!authorized||!activeOrder||activeOrder.status!=='pending'||orderReviewBusy)return;
 if(!window.confirm(status==='confirmed'?'¿Verificaste que el depósito ingresó a la cuenta bancaria?':'¿Rechazar este pedido?'))return;
 const version=orderDetailVersion,id=activeOrder.id;orderReviewBusy=true;orderEl('orderConfirm').disabled=true;orderEl('orderReject').disabled=true;orderEl('orderReviewClose').disabled=true;
 try{
  const {data,error}=await db.from('abis_orders').update({status}).eq('id',id).eq('status','pending').select('id,status,reviewed_at').maybeSingle();
  if(version!==orderDetailVersion||!authorized)return;if(error)throw error;if(!data)throw Error('El pedido ya fue revisado. Actualiza la lista.');
  activeOrder={...activeOrder,...data};renderReview(activeOrder);orderMessage(status==='confirmed'?'Pago confirmado.':'Pedido rechazado.',false,'orderReviewStatus');loadOrders(true);
 }catch(error){if(version===orderDetailVersion&&authorized){orderMessage('No se pudo actualizar el pedido. Vuelve a abrirlo antes de intentar nuevamente.',true,'orderReviewStatus');}}
 finally{orderReviewBusy=false;orderEl('orderReviewClose').disabled=false;}
}
orderEl('orderReviewClose').onclick=()=>{if(!orderReviewBusy)orderEl('orderReviewDialog').close();};
orderEl('orderReviewDialog').addEventListener('cancel',e=>{if(orderReviewBusy)e.preventDefault();});
orderEl('orderReviewDialog').addEventListener('close',()=>{orderDetailVersion++;activeOrder=null;orderEl('orderReviewDetails').replaceChildren();orderEl('orderReviewReceipt').replaceChildren();});
orderEl('orderConfirm').onclick=()=>reviewOrder('confirmed');orderEl('orderReject').onclick=()=>reviewOrder('rejected');orderEl('ordersReload').onclick=()=>loadOrders();
orderEl('ordersMore').onclick=()=>{orderLimit+=30;loadOrders();};
for(const button of document.querySelectorAll('[data-order-filter]'))button.onclick=()=>{orderFilter=button.dataset.orderFilter;orderLimit=30;for(const b of document.querySelectorAll('[data-order-filter]'))b.setAttribute('aria-pressed',String(b===button));loadOrders();};
setInterval(()=>{if(!authorized)return;if(document.hidden){if(alertDeviceEnabled)updateOrdersBadge();return;}if(viewName==='orders'&&!orderEl('orderReviewDialog').open)loadOrders(true);else updateOrdersBadge();},12000);
document.addEventListener('visibilitychange',()=>{if(!authorized||document.hidden)return;if(viewName==='orders'&&!orderEl('orderReviewDialog').open)loadOrders(true);else updateOrdersBadge();});
if(authorized){updateOrdersBadge();if(viewName==='orders')loadOrders();}
