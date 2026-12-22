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
const orderCode=id=>'ABI-'+String(id).replace(/-/g,'').slice(0,12).toUpperCase();
const orderMoney=n=>orderFmt.format(Number(n)||0);
function orderUGSchedule(row){if(!row.ug_date||!row.ug_time)return null;const d=new Date(row.ug_date+'T12:00:00Z');const [h,m]=String(row.ug_time).split(':').map(Number);if(!Number.isFinite(d.getTime())||!Number.isFinite(h)||!Number.isFinite(m))return null;const label=new Intl.DateTimeFormat('es-EC',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(d);return label+' · '+(h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' a. m.':' p. m.');}
const orderNode=(tag,value,cls)=>{const node=document.createElement(tag);if(value!=null)node.textContent=value;if(cls)node.className=cls;return node;};
function orderMessage(msg='',error=false,id='ordersStatus'){const n=orderEl(id);n.textContent=msg;n.className='status '+(error?'error':'');}
function orderError(err){return ['PGRST205','42P01','42501'].includes(err?.code)?'Activa supabase-pedidos.sql en tu proyecto Supabase para habilitar los pedidos.':'No se pudieron consultar los pedidos. Intenta nuevamente.';}
function resetOrdersSession(){
 orderLoadVersion++;orderDetailVersion++;orderLoading=false;orderReviewBusy=false;activeOrder=null;orderFilter='pending';orderLimit=30;
 orderEl('ordersList').replaceChildren();orderEl('ordersCount').textContent='';orderEl('pendingOrderBadge').hidden=true;
 orderEl('orderReviewDetails').replaceChildren();orderEl('orderReviewReceipt').replaceChildren();if(orderEl('orderReviewDialog').open)orderEl('orderReviewDialog').close();
 for(const b of document.querySelectorAll('[data-order-filter]'))b.setAttribute('aria-pressed',String(b.dataset.orderFilter==='pending'));
}
async function updateOrdersBadge(){
 if(!authorized||!db)return;
 try{const {count,error}=await db.from('abis_orders').select('id',{count:'exact',head:true}).eq('status','pending');if(error||!authorized)return;const badge=orderEl('pendingOrderBadge');badge.textContent=count??0;badge.hidden=!count;}catch{}
}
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
setInterval(()=>{if(!authorized||document.hidden)return;if(viewName==='orders'&&!orderEl('orderReviewDialog').open)loadOrders(true);else updateOrdersBadge();},12000);
document.addEventListener('visibilitychange',()=>{if(!authorized||document.hidden)return;if(viewName==='orders'&&!orderEl('orderReviewDialog').open)loadOrders(true);else updateOrdersBadge();});
if(authorized){updateOrdersBadge();if(viewName==='orders')loadOrders();}
