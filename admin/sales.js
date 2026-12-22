'use strict';
const saleEl=id=>document.getElementById(id);
let saleLines=[],saleSelection=null,saleBusy=false,saleReady=false,saleLimit=36,saleRequestId=null;
let salesMonth='',followCurrentMonth=true,salesLoadVersion=0,salesInitializedUser=null,salesLoadedAt=0,viewName='products';
const EC_TZ='America/Guayaquil';
const ecMonthFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:EC_TZ,year:'numeric',month:'2-digit'});
const ecDateFormatter=new Intl.DateTimeFormat('es-EC',{timeZone:EC_TZ,dateStyle:'medium',timeStyle:'short'});
function currentSalesMonth(date=new Date()){
 const parts=ecMonthFormatter.formatToParts(date);
 return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
}
function monthBounds(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mes inválido');
 const [year,m]=month.split('-').map(Number);
 // Ecuador continental usa UTC-05. Los límites son medianoche local.
 return {start:new Date(Date.UTC(year,m-1,1,5)).toISOString(),end:new Date(Date.UTC(year,m,1,5)).toISOString()};
}
function saleStatus(text='',type='info',id='saleSaveStatus'){saleEl(id).textContent=text;saleEl(id).className='status '+type;}
function salePrice(p){return Number(p.on_offer&&p.offer_price!=null?p.offer_price:p.price);}
function saleSizes(p){return [...new Set([...(p.sizes||[]).map(String),...(p.numeric_sizes||[]).map(String)])];}
function saleColors(p){return (p.colors||[]).map(String);}
function salePhoto(path,name){
 const box=document.createElement('div');box.className='sale-thumb';const url=abisImageURL(db,path);
 if(url){const img=document.createElement('img');img.src=url;img.alt=name;img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>{img.remove();box.classList.add('no-photo');},{once:true});box.append(img);}else box.classList.add('no-photo');
 return box;
}
function renderSaleProducts(){
 if(!authorized)return;
 const query=saleEl('saleSearch').value.trim().toLowerCase();const matches=items.filter(p=>(p.name+' '+p.category).toLowerCase().includes(query));
 const host=saleEl('saleProducts');host.replaceChildren();
 if(!matches.length){const text=document.createElement('p');text.className='empty';text.textContent=items.length?'No hay prendas con esa búsqueda.':'Añade productos desde la sección Productos.';host.append(text);}
 const fragment=document.createDocumentFragment();
 for(const p of matches.slice(0,saleLimit)){
  const card=document.createElement('button');card.type='button';card.className='sale-product';card.disabled=saleBusy;
  card.append(salePhoto(p.image_path,p.name));const info=document.createElement('div');info.className='sale-product-info';
  const title=document.createElement('strong');title.textContent=p.name;
  const val=document.createElement('span');val.textContent=usd(salePrice(p));
  info.append(title,val);
  if(!p.published){const tag=document.createElement('small');tag.textContent='No publicado';info.append(tag);}
  card.append(info);card.addEventListener('click',()=>selectSaleProduct(p));fragment.append(card);
 }
 host.append(fragment);saleEl('saleMore').hidden=matches.length<=saleLimit;
}
function selectSaleProduct(p){
 if(saleBusy)return;saleSelection=p;saleEl('saleDialogName').textContent=p.name;saleEl('saleDialogPrice').textContent=usd(salePrice(p));
 const img=saleEl('saleDialogImage'),url=abisImageURL(db,p.image_path);img.hidden=!url;if(url){img.src=url;img.alt=p.name;}
 saleEl('saleSize').replaceChildren(...saleSizes(p).map(v=>new Option(v,v)));
 saleEl('saleColor').replaceChildren(...saleColors(p).map(v=>new Option(v,v)));
 saleEl('saleQuantity').value='1';saleEl('saleDialog').showModal();
}
saleEl('saleDialogClose').addEventListener('click',()=>saleEl('saleDialog').close());
saleEl('saleVariantForm').addEventListener('submit',e=>{
 e.preventDefault();if(!saleSelection||saleBusy)return;
 const p=items.find(x=>x.id===saleSelection.id);if(!p)return;
 const size=saleEl('saleSize').value,color=saleEl('saleColor').value,quantity=Number(saleEl('saleQuantity').value);
 if(!saleSizes(p).includes(size)||!saleColors(p).includes(color)||!Number.isInteger(quantity)||quantity<1||quantity>999)return;
 const existing=saleLines.find(x=>x.product_id===p.id&&x.size===size&&x.color===color);
 if(existing){if(existing.quantity+quantity>999){saleStatus('La cantidad máxima por variante es 999.','error');return;}existing.quantity+=quantity;}
 else {if(saleLines.length>=100){saleStatus('Máximo 100 líneas por venta.','error');return;}saleLines.push({product_id:p.id,name:p.name,image_path:p.image_path,size,color,quantity,expected_price:salePrice(p)});}
 saleRequestId=null;saleEl('saleDialog').close();renderSaleCart();
});
function renderSaleCart(){
 const host=saleEl('saleCart');host.replaceChildren();let total=0;
 if(!saleLines.length){const p=document.createElement('p');p.className='empty';p.textContent='Selecciona una prenda para empezar.';host.append(p);}
 for(const [index,line] of saleLines.entries()){
  total+=Math.round(line.expected_price*100)*line.quantity;
  const row=document.createElement('div');row.className='sale-cart-row';row.append(salePhoto(line.image_path,line.name));
  const info=document.createElement('div');info.className='sale-cart-info';const title=document.createElement('strong');title.textContent=line.name;
  const variant=document.createElement('small');variant.textContent=line.size+' · '+line.color;
  const value=document.createElement('span');value.textContent=line.quantity+' × '+usd(line.expected_price);
  info.append(title,variant,value);row.append(info);
  const remove=document.createElement('button');remove.type='button';remove.className='ghost remove-sale';remove.textContent='Quitar';remove.disabled=saleBusy;remove.addEventListener('click',()=>{saleLines.splice(index,1);saleRequestId=null;renderSaleCart();});row.append(remove);host.append(row);
 }
 saleEl('saleCartTotal').textContent=usd(total/100);saleEl('confirmSale').disabled=!saleReady||saleBusy||!saleLines.length;
}
function clearSaleDraft(){saleLines=[];saleSelection=null;saleRequestId=null;renderSaleCart();}
saleEl('newSale').addEventListener('click',()=>{saleEl('saleRegister').scrollIntoView({behavior:'smooth'});saleEl('saleSearch').focus({preventScroll:true});});
saleEl('saleSearch').addEventListener('input',()=>{saleLimit=36;renderSaleProducts();});
saleEl('saleMore').addEventListener('click',()=>{saleLimit+=36;renderSaleProducts();});
saleEl('reloadSaleProducts').addEventListener('click',async()=>{
 if(saleBusy||!authorized)return;
 try{await loadProducts();if(saleLines.length){let changed=false;const updated=[];for(const line of saleLines){const p=items.find(x=>x.id===line.product_id);if(!p||!saleSizes(p).includes(line.size)||!saleColors(p).includes(line.color)){changed=true;continue;}if(line.expected_price!==salePrice(p))changed=true;updated.push({...line,name:p.name,image_path:p.image_path,expected_price:salePrice(p)});}if(changed)saleRequestId=null;saleLines=updated;renderSaleCart();if(changed)saleStatus('Se actualizaron las variantes y los precios de la selección. Revisa el total.','info');}}
 catch(error){saleStatus(nice(error),'error');}
});
saleEl('confirmSale').addEventListener('click',async()=>{
 if(!saleReady||saleBusy||!saleLines.length||!authorized)return;
 saleBusy=true;renderSaleProducts();renderSaleCart();saleStatus('Guardando venta…');
 if(!saleRequestId)saleRequestId=crypto.randomUUID();
 try{
  const payload=saleLines.map(({product_id,size,color,quantity,expected_price})=>({product_id,size,color,quantity,expected_price}));
  const {data,error}=await db.rpc('abis_register_sale',{p_sale_id:saleRequestId,p_items:payload});
  if(error)throw error;if(!data)throw Error('No se confirmó el registro.');
  clearSaleDraft();saleStatus('Venta registrada correctamente.','success');
  selectMonth(currentSalesMonth(),true);
 }catch(error){saleStatus('No se confirmó la venta. '+nice(error)+' Puedes reintentar sin duplicarla.','error');}
 finally{saleBusy=false;renderSaleProducts();renderSaleCart();}
});
function drawHistory(rows){
 const host=saleEl('salesHistory');host.replaceChildren();let cents=0,units=0;
 for(const sale of rows){cents+=Math.round(Number(sale.total)*100);units+=Number(sale.units);}
 saleEl('salesCount').textContent=rows.length;saleEl('salesUnits').textContent=units;saleEl('salesTotal').textContent=usd(cents/100);
 if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent='Todavía no hay ventas registradas en este mes.';host.append(p);}
 for(const sale of rows){
  const group=document.createElement('article');group.className='sale-record';
  const head=document.createElement('div');head.className='sale-record-head';const date=document.createElement('strong');date.textContent=ecDateFormatter.format(new Date(sale.sold_at));const amount=document.createElement('strong');amount.textContent=usd(sale.total);head.append(date,amount);group.append(head);
  for(const line of (Array.isArray(sale.items)?sale.items:[])){
   const row=document.createElement('div');row.className='sale-record-row';row.append(salePhoto(line.image_path,line.name));const info=document.createElement('div');const title=document.createElement('strong');title.textContent=line.name;const detail=document.createElement('small');detail.textContent=line.size+' · '+line.color+' · '+line.quantity+' × '+usd(line.unit_price);info.append(title,detail);
   const subtotal=document.createElement('span');subtotal.textContent=usd(line.subtotal);row.append(info,subtotal);group.append(row);
  }
  host.append(group);
 }
}
async function loadSales(){
 if(!authorized||!salesMonth)return;
 const version=++salesLoadVersion,month=salesMonth;let rows=[];
 try{
  const {start,end}=monthBounds(month);
  for(let offset=0;;offset+=500){
   const {data,error}=await db.from('abis_sales').select('id,sold_at,items,units,total').gte('sold_at',start).lt('sold_at',end).order('sold_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);
   if(version!==salesLoadVersion)return;if(error)throw error;rows.push(...data);if(data.length<500)break;
  }
  if(version!==salesLoadVersion)return;saleReady=true;salesLoadedAt=Date.now();saleStatus('','info','salesStatus');drawHistory(rows);renderSaleCart();
 }catch(error){if(version!==salesLoadVersion)return;saleReady=false;for(const id of ['salesCount','salesUnits','salesTotal'])saleEl(id).textContent='—';saleEl('salesHistory').replaceChildren();saleStatus(['42P01','PGRST205'].includes(error.code)?'Ejecuta supabase-ventas.sql para habilitar el registro de ventas.':'No se pudieron cargar las ventas: '+nice(error),'error','salesStatus');renderSaleCart();}
}
function selectMonth(month,follow){
 try{monthBounds(month);}catch{return;}
 salesMonth=month;followCurrentMonth=follow;saleEl('salesMonth').value=month;
 for(const id of ['salesCount','salesUnits','salesTotal'])saleEl(id).textContent='—';
 saleEl('salesHistory').replaceChildren();saleStatus('Cargando ventas…','info','salesStatus');loadSales();
}
saleEl('salesMonth').addEventListener('change',()=>{const value=saleEl('salesMonth').value;if(value)selectMonth(value,value===currentSalesMonth());else saleEl('salesMonth').value=salesMonth;});
saleEl('currentMonth').addEventListener('click',()=>selectMonth(currentSalesMonth(),true));
saleEl('refreshSales').addEventListener('click',loadSales);
function showAdminView(view,activeHash=location.hash){
 if(!['products','collections','sales','categories','orders'].includes(view))view='products';
 viewName=view;
 document.querySelectorAll('[data-admin-view]').forEach(el=>el.hidden=el.dataset.adminView!==view);
 const current=view==='products'?(activeHash==='#editor'?'#editor':'#inventario'):view==='sales'?'#ventas':view==='collections'?'#catalogos':view==='orders'?'#pedidos':'#categorias';
 document.querySelectorAll('[data-view-link]').forEach(a=>{if(a.getAttribute('href')===current)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(view==='orders'&&typeof loadOrders==='function'&&authorized)loadOrders();
 if(view==='sales'){renderSaleProducts();renderSaleCart();if(authorized){if(!salesMonth)selectMonth(currentSalesMonth(),true);else loadSales();}}
}
function routeAdminView(){
 const hash=location.hash,view=hash==='#pedidos'?'orders':hash==='#ventas'?'sales':hash==='#catalogos'?'collections':hash==='#categorias'?'categories':'products';
 showAdminView(view,hash);
 if(hash){const target=document.querySelector(hash==='#pedidos'?'#pedidos':hash==='#ventas'?'#ventas':hash==='#catalogos'?'#catalogos':hash==='#categorias'?'#categorias':hash==='#editor'?'#editor':'#inventario');if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));}
}
document.querySelectorAll('[data-view-link]').forEach(a=>a.addEventListener('click',()=>{if(a.getAttribute('href')==='#editor')resetForm();showAdminView(a.dataset.viewLink,a.getAttribute('href'));}));
window.addEventListener('hashchange',routeAdminView);
function initSales(){
 const email=saleEl('userEmail').textContent;if(salesInitializedUser!==email){salesLoadVersion++;salesInitializedUser=email;saleLines=[];saleRequestId=null;saleReady=false;salesMonth='';}
 routeAdminView();
}
function resetSalesSession(){salesLoadVersion++;salesInitializedUser=null;saleReady=false;saleLines=[];saleRequestId=null;salesMonth='';}
setInterval(()=>{if(!authorized||document.hidden||viewName!=='sales')return;const month=currentSalesMonth();if(followCurrentMonth&&salesMonth!==month)selectMonth(month,true);else if(Date.now()-salesLoadedAt>30000)loadSales();},15000);
document.addEventListener('visibilitychange',()=>{if(!authorized||document.hidden||viewName!=='sales')return;if(followCurrentMonth&&salesMonth!==currentSalesMonth())selectMonth(currentSalesMonth(),true);else loadSales();});
if(typeof authorized!=='undefined'&&authorized)initSales();

