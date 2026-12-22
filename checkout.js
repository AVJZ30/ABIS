'use strict';
(function(){
 const el=id=>document.getElementById(id);
 const dialog=el('orderCheckout'),form=el('orderForm'),receiptInput=el('orderReceipt');
 const banks=(window.ABIS_PAYMENT_BANKS||[]).filter(b=>b&&b.id&&b.name&&b.holder&&b.account);
 const deliveryLabels={servientrega:'Servientrega',indrive:'inDrive (Guayaquil)',ug:'Entrega presencial en la UG'};
 const SHIPPING_FEE=6.90,PROVINCE_PAGE=6;
 const PROVINCES=['Azuay','Bolívar','Cañar','Carchi','Chimborazo','Cotopaxi','El Oro','Esmeraldas','Galápagos','Guayas','Imbabura','Loja','Los Ríos','Manabí','Morona Santiago','Napo','Orellana','Pastaza','Pichincha','Santa Elena','Santo Domingo de los Tsáchilas','Sucumbíos','Tungurahua','Zamora Chinchipe'];
 let province='',provinceExpanded=false,submissionId=null,submissionKey='',submitted=false,submitting=false;
 let orderLines=[],orderSubtotal=0,orderTotal=0,receiptFile=null,receiptUrl='',shareFile=null,shareUrl='',shareMessage='',generation=0,receiptVersion=0,preparing=false,receiptLoading=false;
 const status=(message='')=>el('orderStatus').textContent=message;
 function getLines(){
  const groups=new Map();
  for(const item of cart){
   const p=validProducts.find(x=>x.id===item.id);
   if(!p||!p.sizes.includes(item.size)||!p.colors.includes(item.color)||!Number.isFinite(p.price)||p.price<=0)continue;
   const key=JSON.stringify([item.id,item.size,item.color]),row=groups.get(key)||{id:p.id,name:p.name,image:p.image,size:item.size,color:item.color,price:p.price,qty:0};
   row.qty++;groups.set(key,row);
  }
  return [...groups.values()];
 }
 function signature(lines){return JSON.stringify(lines.map(({id,size,color,price,qty})=>[id,size,color,price,qty]));}
 function round(n){return Math.round(n*100)/100;}
 function selectedDelivery(){return form.querySelector('input[name="orderDelivery"]:checked')?.value||'';}
 function deliveryFee(method=selectedDelivery()){return method==='servientrega'?SHIPPING_FEE:0;}
 function updateTotals(){
  orderTotal=round(orderSubtotal+deliveryFee());
  el('orderSubtotal').textContent=money(orderSubtotal);
  el('orderTotal').textContent=money(orderTotal);
  if(el('orderDepositAmount'))el('orderDepositAmount').textContent=money(orderTotal);
 }
 function normalizeProvince(value){return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
 function renderProvinces(){
  if(!el('orderProvincePicker'))return;
  const input=el('orderProvinceSearch'),query=normalizeProvince(input.value);
  const filtered=PROVINCES.filter(name=>normalizeProvince(name).includes(query));
  const list=el('orderProvinceList');list.replaceChildren();
  const shown=query||provinceExpanded?filtered:filtered.slice(0,PROVINCE_PAGE);
  for(const name of shown){
   const button=document.createElement('button');button.type='button';button.textContent=name;button.className='order-province-choice';
   button.setAttribute('aria-pressed',String(province===name));
   button.onclick=()=>{province=name;invalidateShare();status();renderProvinces();refreshButton();[...list.children].find(x=>x.textContent===name)?.focus();};
   list.append(button);
  }
  el('orderProvinceSelected').textContent=province?'Provincia seleccionada: '+province:'Selecciona una provincia.';
  el('orderProvinceSelected').classList.toggle('has-selection',Boolean(province));
  el('orderProvinceEmpty').hidden=filtered.length!==0;
  const more=el('orderProvinceMore');more.hidden=Boolean(query)||filtered.length<=PROVINCE_PAGE;
  more.textContent=provinceExpanded?'Mostrar menos':'Mostrar más';more.setAttribute('aria-expanded',String(provinceExpanded));
 }
 const UG_TZ='America/Guayaquil',UG_WINDOW=14;
 const ugDayFormat=new Intl.DateTimeFormat('es-EC',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
 function ugNow(now=new Date()){const p=new Intl.DateTimeFormat('en-CA',{timeZone:UG_TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);const n=k=>p.find(x=>x.type===k).value;return {date:n('year')+'-'+n('month')+'-'+n('day'),minute:Number(n('hour'))*60+Number(n('minute'))};}
 function ugTimeLabel(value){const [hour,minute]=String(value).split(':').map(Number);return (hour%12||12)+':'+String(minute).padStart(2,'0')+(hour<12?' a. m.':' p. m.');}
 function ugSlots(day,now=ugNow()){if(!day||day<now.date)return [];const date=new Date(day+'T12:00:00Z');if(!Number.isFinite(date.getTime())||date.getUTCDay()===0||date.getUTCDay()===6)return [];const slots=[];for(let t=480;t<=780;t+=30){if(day===now.date&&t<=now.minute)continue;slots.push(String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0'));}return slots;}
 function ugDays(now=ugNow()){const base=new Date(now.date+'T12:00:00Z'),days=[];for(let i=0;i<=UG_WINDOW;i++){const d=new Date(base);d.setUTCDate(base.getUTCDate()+i);const day=d.toISOString().slice(0,10);if(ugSlots(day,now).length)days.push(day);}return days;}
 const ugShortWeekday=new Intl.DateTimeFormat('es-EC',{weekday:'short',timeZone:'UTC'});
 const ugShortDate=new Intl.DateTimeFormat('es-EC',{day:'numeric',month:'short',timeZone:'UTC'});
 function ugChip(value,selected,primary,secondary,full,choose){
  const button=document.createElement('button');button.type='button';button.className='order-ug-chip';button.dataset.value=value;button.setAttribute('aria-pressed',String(selected));button.setAttribute('aria-label',full);
  const title=document.createElement('span');title.textContent=primary;button.append(title);
  if(secondary){const subtitle=document.createElement('small');subtitle.textContent=secondary;button.append(subtitle);}
  button.onclick=()=>{if(submitting||submitted||!dialog.open)return;choose(value);};return button;
 }
 function ugMarkSelected(host,value){for(const button of host.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.value===value));}
 function selectUGDay(value){if(!ugDays().includes(value))return;const day=el('orderUGDate'),hour=el('orderUGTime');if(day.value!==value)hour.value='';day.value=value;ugMarkSelected(el('orderUGDays'),value);renderUGTimes();invalidateShare();status();refreshButton();}
 function selectUGTime(value){if(!ugSlots(el('orderUGDate').value).includes(value))return;el('orderUGTime').value=value;ugMarkSelected(el('orderUGTimes'),value);invalidateShare();status();refreshButton();}
 function renderUGSchedule(){
  const isUG=selectedDelivery()==='ug',picker=el('orderUGSchedule'),day=el('orderUGDate'),hour=el('orderUGTime'),host=el('orderUGDays');picker.hidden=!isUG;
  if(!isUG){day.value='';hour.value='';host.replaceChildren();renderUGTimes();return;}
  const days=ugDays();if(!days.includes(day.value)){day.value='';hour.value='';}
  host.replaceChildren(...days.map(value=>{const date=new Date(value+'T12:00:00Z');return ugChip(value,day.value===value,ugShortWeekday.format(date),ugShortDate.format(date),ugDayFormat.format(date),selectUGDay);}));
  renderUGTimes();
 }
 function renderUGTimes(){
  const day=el('orderUGDate'),hour=el('orderUGTime'),host=el('orderUGTimes'),hint=el('orderUGTimeHint'),slots=selectedDelivery()==='ug'?ugSlots(day.value):[];
  if(!slots.includes(hour.value))hour.value='';
  host.hidden=!slots.length;hint.hidden=!!slots.length;hint.textContent=day.value?'No hay horarios disponibles. Selecciona otro día.':'Selecciona un día para ver sus horarios.';
  host.replaceChildren(...slots.map(value=>ugChip(value,hour.value===value,ugTimeLabel(value),'',ugTimeLabel(value),selectUGTime)));
 }
 function ugSelection(){if(selectedDelivery()!=='ug')return {date:'',time:''};return {date:el('orderUGDate').value,time:el('orderUGTime').value};}
 function validUG(){const {date,time}=ugSelection();const now=ugNow();return Boolean(date&&time&&ugDays(now).includes(date)&&ugSlots(date,now).includes(time));}
 function ugSummary(data){return data.ugDate&&data.ugTime?ugDayFormat.format(new Date(data.ugDate+'T12:00:00Z'))+' · '+ugTimeLabel(data.ugTime):'';}
 function selectedBank(){return banks.find(b=>b.id===form.querySelector('input[name="orderBank"]:checked')?.value);}
 function releaseReceipt(){receiptVersion++;if(receiptUrl)URL.revokeObjectURL(receiptUrl);receiptUrl='';receiptFile=null;receiptLoading=false;el('orderReceiptPreview').hidden=true;el('orderReceiptPreview').removeAttribute('src');}
 function invalidateShare(){generation++;shareFile=null;shareMessage='';if(shareUrl)URL.revokeObjectURL(shareUrl);shareUrl='';el('orderSharePreview').removeAttribute('src');el('orderSharePreview').hidden=true;el('orderSharePanel').hidden=true;el('orderShareStatus').textContent='';el('orderShare').disabled=true;el('orderDownload').disabled=true;}
 function clearCheckout(){generation++;preparing=false;submitted=false;submissionId=null;submissionKey='';releaseReceipt();invalidateShare();form.hidden=false;el('orderCheckoutTitle').textContent='Finalizar compra';el('orderBack').hidden=false;el('orderReceivedCode').textContent='';form.reset();setFormLocked(false);province='';provinceExpanded=false;orderLines=[];orderSubtotal=0;orderTotal=0;renderProvinces();status();el('orderBankDetails').hidden=true;el('orderBankDetails').replaceChildren();}
 function renderItems(){
  const node=el('orderItems');node.replaceChildren();
  orderSubtotal=round(orderLines.reduce((total,x)=>total+x.price*x.qty,0));
  for(const x of orderLines){
   const item=document.createElement('div');item.className='order-item';
   const img=document.createElement('img');img.src=x.image;img.alt=x.name;img.loading='lazy';
   const info=document.createElement('div'),title=document.createElement('strong'),details=document.createElement('small');title.textContent=x.name;details.textContent='Talla '+x.size+' · '+x.color+' · Cantidad: '+x.qty;info.append(title,details);
   const price=document.createElement('strong');price.textContent=money(round(x.price*x.qty));item.append(img,info,price);node.append(item);
  }
  updateTotals();
 }
 function renderDelivery(){
  const delivery=selectedDelivery();
  el('orderDeliveryCost').textContent=delivery==='ug'?'Gratis':delivery==='servientrega'?money(SHIPPING_FEE):delivery==='indrive'?'Por coordinar':'Selecciona entrega';
  el('orderUGNote').hidden=delivery!=='ug';renderUGSchedule();
  if(el('orderProvincePicker'))el('orderProvincePicker').hidden=delivery!=='servientrega';
  if(delivery==='servientrega')renderProvinces();
  el('orderDeliveryNote').textContent=delivery==='indrive'?'Costo según tu ubicación dentro de Guayaquil. Se coordina después y no se suma al depósito.':delivery==='servientrega'?'El envío a otra provincia cuesta '+money(SHIPPING_FEE)+' y está incluido en el total a depositar.':delivery==='ug'?'Entrega gratis.':'Selecciona una modalidad de entrega para calcular el total.';
  updateTotals();
 }
 function renderBanks(){
  const host=el('orderBankOptions');host.replaceChildren();el('orderBankUnavailable').hidden=banks.length>0;
  for(const b of banks){
   const label=document.createElement('label');label.className='order-bank-choice';label.dataset.bank=b.id;label.style.setProperty('--bank-color',b.color||'#73503f');label.style.setProperty('--bank-text',b.textColor||'#fff');
   const input=document.createElement('input');input.type='radio';input.name='orderBank';input.value=b.id;input.required=true;
   const badge=document.createElement('span');badge.className='bank-mark';const fallback=document.createElement('span');fallback.textContent=b.mark||b.name.slice(0,2);badge.append(fallback);
   if(b.logo){const img=document.createElement('img');img.src=b.logo;img.alt='';img.referrerPolicy='no-referrer';img.onload=()=>{fallback.hidden=true;};img.onerror=()=>{img.remove();fallback.hidden=false;};badge.append(img);}
   const name=document.createElement('span');name.textContent=b.name;label.append(input,badge,name);host.append(label);
  }
 }
 async function copyValue(value,button){
  try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);else{const input=document.createElement('textarea');input.value=value;dialog.append(input);input.select();try{if(!document.execCommand('copy'))throw Error();}finally{input.remove();}}button.textContent='Copiado';setTimeout(()=>{button.textContent='Copiar';},1400);}
  catch{status('No se pudo copiar. Puedes seleccionar el dato manualmente.');}
 }
 function renderBankDetails(){
  const host=el('orderBankDetails'),b=selectedBank();host.replaceChildren();host.hidden=!b;if(!b)return;
  for(const [label,value] of [['Titular',b.holder],['Tipo de cuenta',b.type],['Número de cuenta',b.account],['Cédula del titular',b.identification],['Correo',b.email]]){
   if(!value)continue;const row=document.createElement('div');row.className='bank-data';const part=document.createElement('div'),caption=document.createElement('small'),strong=document.createElement('strong');caption.textContent=label;strong.textContent=value;part.append(caption,strong);const copy=document.createElement('button');copy.type='button';copy.textContent='Copiar';copy.setAttribute('aria-label','Copiar '+label);copy.onclick=()=>copyValue(value,copy);row.append(part,copy);host.append(row);
  }
 }
 function refreshButton(){el('orderPrepare').disabled=submitted||preparing||receiptLoading||!receiptFile||!banks.length||!selectedBank()||!selectedDelivery()||(selectedDelivery()==='servientrega'&&!province)||(selectedDelivery()==='ug'&&!validUG())||!orderLines.length;}
 function validateForm(){
  if(!form.reportValidity()){status('Completa los campos obligatorios.');return false;}
  if(!/^\d{10}$/.test(el('orderIdNumber').value.trim())){status('Ingresa una cédula de 10 dígitos.');return false;}
  const phone=el('orderPhone').value.replace(/\D/g,'');if(phone.length<9||phone.length>15){status('Ingresa un número de WhatsApp válido.');return false;}
  if(selectedDelivery()==='ug'&&!validUG()){renderUGSchedule();status('Selecciona un día y una hora disponibles para la UG.');refreshButton();return false;}
  if(selectedDelivery()==='servientrega'&&!PROVINCES.includes(province)){status('Selecciona la provincia de destino.');return false;}
  if(!receiptFile||!selectedBank()||!selectedDelivery()){status('Selecciona la cuenta, la entrega y el comprobante.');return false;}
  if(!el('orderNames').value.trim()||!el('orderSurnames').value.trim()){status('Ingresa tus nombres y apellidos.');return false;}
  if(signature(getLines())!==signature(orderLines)){status('El carrito cambió. Revisa el nuevo total antes de continuar.');return false;}
  return true;
 }
 async function decodePhoto(blob){
  if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob);}catch{}}
  const url=URL.createObjectURL(blob);try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('No se pudo leer la foto. Usa JPG, PNG o WebP.'));img.src=url;});return img;}finally{URL.revokeObjectURL(url);}
 }
 async function fetchProductImage(url){
  if(!url)return null;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3000);
  try{const r=await fetch(url,{signal:controller.signal,mode:'cors'});if(!r.ok)return null;return await decodePhoto(await r.blob());}catch{return null;}finally{clearTimeout(timer);}
 }
 function imageSize(img){return [img.naturalWidth||img.width,img.naturalHeight||img.height];}
 function canvasBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No se pudo preparar la imagen.')),'image/jpeg',.92));}
 function wrapText(ctx,value,width){const rows=[];let line='';for(const word of String(value).split(/\s+/)){
   if(!word)continue;if(ctx.measureText(line?line+' '+word:word).width<=width){line=line?line+' '+word:word;continue;}
   if(line){rows.push(line);line='';}if(ctx.measureText(word).width<=width){line=word;continue;}
   let chunk='';for(const ch of word){if(chunk&&ctx.measureText(chunk+ch).width>width){rows.push(chunk);chunk='';}chunk+=ch;}line=chunk;
  }if(line)rows.push(line);return rows.length?rows:[''];}
 async function createOrderImage(data,original){
  const receipt=original?await decodePhoto(original):null;const [rw,rh]=receipt?imageSize(receipt):[0,0];if(original&&(!rw||!rh)){receipt?.close?.();throw Error('Comprobante inválido.');}
  const W=1000,margin=46,content=W-margin*2;
  const thumbs=await Promise.all(data.lines.map((x,i)=>i<16?fetchProductImage(x.image):null));
  const canvas=document.createElement('canvas');canvas.width=W;const ctx=canvas.getContext('2d');
  if(!ctx){receipt?.close?.();thumbs.forEach(x=>x?.close?.());throw Error('El navegador no puede generar imágenes.');}
  const operations=[];let y=46;
  function text(value,font='26px Arial',color='#292723',x=margin,max=content,lineHeight=35){ctx.font=font;const lines=wrapText(ctx,value,max);for(const line of lines){const py=y;operations.push(c=>{c.font=font;c.fillStyle=color;c.textBaseline='top';c.fillText(line,x,py);});y+=lineHeight;}}
  function divider(){const py=y;y+=23;operations.push(c=>{c.strokeStyle='#d9d1c6';c.lineWidth=2;c.beginPath();c.moveTo(margin,py);c.lineTo(W-margin,py);c.stroke();});}
  text('Abi´ S DENIM','bold 46px Georgia','#30251d',margin,content,58);text(original?'PEDIDO '+data.id:'SOLICITUD DE PEDIDO','bold 28px Arial','#73503f');text(original?'Pago pendiente de verificación':'Disponibilidad y envío por confirmar','bold 25px Arial','#9a5428');y+=12;divider();
  if(original){text('DATOS DE COMPRA','bold 27px Arial');text(data.names+' '+data.surnames);text('Cédula: '+data.idNumber);text('WhatsApp: '+data.phone);text('Banco: '+data.bank.name);text('Entrega: '+data.delivery);if(data.province)text('Provincia: '+data.province);if(data.ugDate&&data.ugTime)text('Horario UG: '+ugSummary(data));y+=12;divider();}
  text('PRENDAS','bold 30px Arial');y+=8;
  for(const [i,row] of data.lines.entries()){
   const top=y,thumb=thumbs[i],x=thumb?margin+130:margin,max=W-margin-x;
   if(thumb){const [iw,ih]=imageSize(thumb);if(iw&&ih){const scale=Math.min(106/iw,128/ih),tw=iw*scale,th=ih*scale;operations.push(c=>{c.fillStyle='#ede6dd';c.fillRect(margin,top,110,130);c.drawImage(thumb,margin+(110-tw)/2,top+(130-th)/2,tw,th);});}}
   text(row.name,'bold 29px Arial','#292723',x,max,38);
   text('Talla: '+row.size+' · Color: '+row.color,'24px Arial','#554d45',x,max,33);
   text('Cantidad: '+row.qty+' × '+money(row.price)+' = '+money(round(row.qty*row.price)),'bold 25px Arial','#292723',x,max,34);
   y=Math.max(y,top+(thumb?136:100))+12;divider();
  }
  text('Subtotal de productos: '+money(data.subtotal),'26px Arial','#292723');
  if(original){
   text(deliverySummary(data),'24px Arial','#554d45',margin,content,33);
   text('TOTAL A DEPOSITAR: '+money(data.total),'bold 34px Arial','#292723',margin,content,44);y+=16;divider();text('COMPROBANTE DE TRANSFERENCIA','bold 28px Arial');y+=10;
   const factor=Math.min(content/rw,2200/rh),pw=rw*factor,ph=rh*factor,receiptTop=y;
   operations.push(c=>{c.fillStyle='#f4f0eb';c.fillRect(margin,receiptTop,content,ph);c.drawImage(receipt,margin+(content-pw)/2,receiptTop,pw,ph);});y+=ph;
  }else{text('Entrega: por coordinar','24px Arial','#554d45',margin,content,33);}
  y+=margin;
  if(y>22000){receipt?.close?.();thumbs.forEach(x=>x?.close?.());throw Error('El pedido es demasiado grande para una sola imagen. Contacta a la tienda por WhatsApp.');}
  canvas.height=Math.ceil(y);ctx.fillStyle='#fffdf9';ctx.fillRect(0,0,W,canvas.height);
  try{operations.forEach(draw=>draw(ctx));const blob=await canvasBlob(canvas);return new File([blob],(original?'Pedido-'+data.id:'Pedido-ABIS')+'.jpg',{type:'image/jpeg'});}
  finally{receipt?.close?.();thumbs.forEach(x=>x?.close?.());canvas.width=1;canvas.height=1;}
 }
 function deliverySummary(data){return data.method==='servientrega'?'Envío Servientrega: '+money(data.fee):data.method==='ug'?'Entrega: Gratis':'Envío inDrive: Por coordinar según ubicación en Guayaquil (no incluido).';}
 async function receiptForOrder(original){
  const img=await decodePhoto(original);const [w,h]=imageSize(img);
  if(!w||!h){img.close?.();throw Error('Comprobante inválido.');}
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx){img.close?.();throw Error('No se pudo leer la foto.');}
  try{
   for(const edge of [2200,1800,1450,1100]){
    const scale=Math.min(1,edge/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',.86).split(',')[1];
    if(data&&data.startsWith('/9j/')&&data.length<=1350000)return data;
   }
   throw Error('El comprobante es muy grande. Utiliza una foto más pequeña.');
  }finally{img.close?.();canvas.width=1;canvas.height=1;}
 }
 function orderCode(id){return 'ABI-'+id.replace(/-/g,'').slice(0,12).toUpperCase();}
 function setFormLocked(locked){
  for(const field of form.querySelectorAll('input,button,select'))field.disabled=locked;
  el('orderBack').disabled=locked&&submitting;el('orderClose').disabled=locked&&submitting;
  if(!locked){renderUGSchedule();refreshButton();}
 }
 async function saveOnlineOrder(data,original){
  const receipt=await receiptForOrder(original);
  const payload={id:data.uuid,customer_names:data.names,customer_surnames:data.surnames,customer_id:data.idNumber,customer_phone:data.phone,bank:data.bank.id,delivery:data.method,province:data.province||null,items:data.lines.map(x=>({product_id:x.id,size:x.size,color:x.color,quantity:x.qty,expected_price:x.price})),receipt_jpeg:receipt};
  if(data.method==='ug'){payload.ug_date=data.ugDate;payload.ug_time=data.ugTime+':00';}
  const client=createAbisClient(false);
  const {error}=await client.from('abis_orders').insert(payload);
  if(error&&error.code!=='23505')throw Error(['PGRST205','42P01','42501'].includes(error.code)?'El registro de pedidos todavía no está disponible. Contacta a la tienda por WhatsApp y conserva tu comprobante.':(error.code==='P0001'?error.message:'No se pudo guardar el pedido. Revisa tu conexión y vuelve a intentar.'));
 }
 function makeText(data){
  const lines=data.lines.flatMap((x,i)=>[
   (i+1)+'. *'+x.name+'*',
   'Talla: '+x.size+' · Color: '+x.color,
   'Cantidad: '+x.qty+' · Precio unitario: '+money(x.price),
   'Importe: *'+money(round(x.qty*x.price))+'*',''
  ]);
  return [
   '*PEDIDO '+data.id+'*','',
   '*DATOS DEL CLIENTE*',
   'Nombre: '+data.names+' '+data.surnames,
   'WhatsApp: '+data.phone,'',
   '*PRENDAS DEL PEDIDO*',
   ...lines,
   '*ENTREGA Y PAGO*',
   'Banco: '+data.bank.name,
   'Entrega: '+data.delivery,
   ...(data.province?['Provincia: '+data.province]:[]),...(data.ugDate&&data.ugTime?['Horario UG: '+ugSummary(data)]:[]),
   '','*RESUMEN DE COMPRA*',
   'Subtotal de productos: *'+money(data.subtotal)+'*',
   deliverySummary(data),
   '*TOTAL A PAGAR: '+money(data.total)+'*'
  ].join('\n');
 }
 receiptInput.addEventListener('change',async()=>{
  invalidateShare();releaseReceipt();status();const file=receiptInput.files?.[0];if(!file){refreshButton();return;}
  if(!file.type.startsWith('image/')||file.size>15*1024*1024||!file.size){receiptInput.value='';status('Selecciona una fotografía válida de hasta 15 MB.');refreshButton();return;}
  const version=receiptVersion;receiptLoading=true;refreshButton();
  try{const img=await decodePhoto(file);img.close?.();if(version!==receiptVersion||!dialog.open)return;receiptFile=file;receiptUrl=URL.createObjectURL(file);el('orderReceiptPreview').src=receiptUrl;el('orderReceiptPreview').hidden=false;}
  catch(error){if(version===receiptVersion){receiptInput.value='';status(error.message||'No se pudo abrir la foto.');}}
  finally{if(version===receiptVersion){receiptLoading=false;refreshButton();}}
 });
 el('orderProvinceSearch')?.addEventListener('input',()=>{renderProvinces();});
 el('orderProvinceSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
 el('orderProvinceMore')?.addEventListener('click',()=>{provinceExpanded=!provinceExpanded;renderProvinces();});
 form.addEventListener('input',e=>{if(e.target===receiptInput||e.target===el('orderProvinceSearch'))return;invalidateShare();status();refreshButton();});
 form.addEventListener('change',e=>{if(e.target.name==='orderDelivery')renderDelivery();if(e.target.name==='orderBank')renderBankDetails();if(e.target!==receiptInput&&e.target!==el('orderProvinceSearch')){invalidateShare();refreshButton();}});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(submitted||submitting||preparing||!validateForm())return;
  const original=receiptFile;
  const data={names:el('orderNames').value.trim(),surnames:el('orderSurnames').value.trim(),idNumber:el('orderIdNumber').value.trim(),phone:el('orderPhone').value.trim(),delivery:deliveryLabels[selectedDelivery()],method:selectedDelivery(),province:selectedDelivery()==='servientrega'?province:'',ugDate:ugSelection().date,ugTime:ugSelection().time,fee:deliveryFee(),bank:selectedBank(),lines:orderLines.map(x=>({...x})),subtotal:orderSubtotal,total:orderTotal};
  const key=JSON.stringify([data.names,data.surnames,data.idNumber,data.phone,data.method,data.province,data.ugDate,data.ugTime,data.bank.id,signature(data.lines),receiptVersion]);
  if(!submissionId||submissionKey!==key){submissionId=crypto.randomUUID();submissionKey=key;}
  data.uuid=submissionId;data.id=orderCode(submissionId);
  invalidateShare();const version=generation;submitting=true;preparing=true;setFormLocked(true);status('Enviando los datos y el comprobante de forma privada…');
  try{
   await saveOnlineOrder(data,original);
   submitted=true;
   status('Pedido '+data.id+' recibido. Tu pago está pendiente de confirmación.');
   shareMessage=makeText(data);
   form.hidden=true;el('orderCheckoutTitle').textContent='Pedido recibido';el('orderBack').hidden=true;
   el('orderReceivedCode').textContent=data.id;el('orderSharePanel').hidden=false;el('orderShareStatus').textContent='Preparando comprobante…';
   dialog.scrollTop=0;
   try{shareFile=await createOrderImage(data,original);}catch{shareFile=original;}
   if(version!==generation||!dialog.open)return;
   shareUrl=URL.createObjectURL(shareFile);el('orderSharePreview').src=shareUrl;el('orderSharePreview').hidden=false;
   el('orderShare').disabled=false;el('orderDownload').disabled=false;el('orderShareStatus').textContent='';
   dialog.scrollTop=0;
   // Retirar las prendas enviadas de la bolsa para impedir una compra duplicada.
   cart=[];save();renderCart();
  }catch(error){if(version===generation)status(error.message||'No se pudo guardar el pedido. Intenta de nuevo.');}
  finally{submitting=false;preparing=false;el('orderBack').disabled=false;el('orderClose').disabled=false;if(!submitted)setFormLocked(false);else refreshButton();}
 });
 dialog.addEventListener('cancel',e=>{if(submitting)e.preventDefault();});
 function downloadImage(notify=true){if(!shareFile||!shareUrl)return;const a=document.createElement('a');a.href=shareUrl;a.download=shareFile.name;dialog.append(a);a.click();a.remove();if(notify)el('orderShareStatus').textContent='Comprobante preparado para descargar.';}
 function canShareFiles(files){try{return typeof navigator.share==='function'&&!!navigator.canShare?.({files});}catch{return false;}}
 el('orderShare').onclick=async()=>{
  if(!shareMessage||!shareFile)return;
  const files=[shareFile];
  if(receiptFile&&receiptFile!==shareFile&&canShareFiles([shareFile,receiptFile]))files.push(receiptFile);
  if(canShareFiles(files)){
   try{await navigator.share({files,text:shareMessage,title:'Pedido Abi´ S DENIM'});el('orderShareStatus').textContent='Confirma el envío en WhatsApp.';return;}
   catch(error){if(error.name==='AbortError'){el('orderShareStatus').textContent='Envío cancelado. Tu comprobante sigue disponible.';return;}}
  }
  // Los enlaces wa.me admiten texto, pero no archivos adjuntos.
  downloadImage(false);window.open(wa(shareMessage),'_blank','noopener');
  el('orderShareStatus').textContent='Tu navegador no admite compartir imágenes directamente. Adjunta en WhatsApp el archivo descargado.';
 };
 let bagImage=null,bagSignature='',bagPreparing=false,bagGeneration=0,bagRequested=false,bagShareFailed=false;
 window.abisPrepareBagShare=()=>{
  const lines=getLines(),key=signature(lines);if(key===bagSignature&&(bagImage||bagPreparing))return;
  bagSignature=key;bagImage=null;bagRequested=false;bagShareFailed=false;const version=++bagGeneration;bagPreparing=!!lines.length;
  if(el('bagShareStatus'))el('bagShareStatus').textContent='';
  if(!lines.length)return;
  const subtotal=round(lines.reduce((sum,row)=>sum+row.price*row.qty,0));
  createOrderImage({lines,subtotal,total:subtotal},null).then(file=>{if(version!==bagGeneration)return;bagImage=file;bagPreparing=false;if(el('bagShareStatus'))el('bagShareStatus').textContent=bagRequested?'Imagen preparada. Pulsa Enviar pedido por WhatsApp.':'';}).catch(()=>{if(version!==bagGeneration)return;bagPreparing=false;});
 };
 window.abisShareBag=message=>{
  const note=el('bagShareStatus');
  if(signature(getLines())!==bagSignature)window.abisPrepareBagShare();
  if(bagPreparing){bagRequested=true;if(note)note.textContent='Preparando la imagen de tu pedido. En un momento podrás enviarlo.';return true;}
  if(bagImage&&!bagShareFailed&&canShareFiles([bagImage])){
   navigator.share({files:[bagImage],text:message,title:'Pedido Abi´ S DENIM'}).then(()=>{if(note)note.textContent='Confirma el envío en WhatsApp.';}).catch(error=>{if(error.name!=='AbortError')bagShareFailed=true;if(note)note.textContent=error.name==='AbortError'?'Envío cancelado.':'Pulsa nuevamente para abrir el chat y descargar la imagen.';});return true;
  }
  if(bagImage){const url=URL.createObjectURL(bagImage),link=document.createElement('a');link.href=url;link.download=bagImage.name;el('bag').append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);if(note)note.textContent='Adjunta en WhatsApp la imagen descargada.';}
  window.open(wa(message),'_blank','noopener');return true;
 };
 el('orderDownload').onclick=()=>downloadImage();
 el('buyOnline').onclick=()=>{
  if(!initialized||!cart.length)return;clearCheckout();orderLines=getLines();if(!orderLines.length)return;
  renderItems();renderBanks();renderBankDetails();renderDelivery();refreshButton();el('bag').close();dialog.showModal();dialog.scrollTop=0;
 };
 el('orderBack').onclick=()=>{if(submitting)return;dialog.close();renderCart();el('bag').showModal();};
 el('orderClose').onclick=()=>{if(!submitting)dialog.close();};
 dialog.addEventListener('close',()=>{if(!dialog.open)clearCheckout();});
 window.abisCheckoutCartChanged=()=>{if(!dialog.open||submitting||submitted)return;const changed=getLines();if(signature(changed)===signature(orderLines))return;orderLines=changed;invalidateShare();renderItems();status('El catálogo cambió. Confirma el nuevo total antes de transferir o comunícate con la tienda si ya pagaste.');refreshButton();};
})();
