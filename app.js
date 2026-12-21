'use strict';
const $=id=>document.getElementById(id);let validCategories=['Todo','Blusas','Jeans'];
const wa=message=>'https://wa.me/593999159801?text='+encodeURIComponent(message);
const money=value=>new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(value);
let validProducts=[], collections=[], initialized=false, catalogError=false, fetching=false, subscription=null, refreshPending=false, realtimeConnected=false, refreshTimer=null, previousSnapshot='', lastRefresh=0;
let siteSettings=null;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let folderBackgrounds=(Array.isArray(window.ABIS_BACKGROUND_MEDIA)?window.ABIS_BACKGROUND_MEDIA:[]).filter(item=>item&&['image','video'].includes(item.type)&&typeof item.url==='string'&&item.url.startsWith('fondos/'));
function chooseFolderBackground(){
 const images=folderBackgrounds.filter(item=>item.type==='image');
 return images[Math.floor(Math.random()*images.length)]||null;
}
let folderBackground=chooseFolderBackground();
let collectionFilter='', visibleLimit=24;const imageChoices=new Map(),categoryNodes=new Map();
let filter='Todo',expandedProductId=null,quickChoice={size:'',color:'',photo:0},cart=[],toastTimer;
try{const saved=JSON.parse(localStorage.getItem('abis-cart-v2')||'[]');if(Array.isArray(saved))cart=saved.filter(x=>x&&typeof x.id==='string'&&typeof x.size==='string'&&typeof x.color==='string');localStorage.removeItem('abis-bag')}catch{}
function save(){try{localStorage.setItem('abis-cart-v2',JSON.stringify(cart))}catch{}}
function toggleMenu(open){$('nav').classList.toggle('open',open);$('menuToggle').setAttribute('aria-expanded',String(open));$('menuToggle').setAttribute('aria-label',open?'Cerrar menú':'Abrir menú')}
$('menuToggle').addEventListener('click',()=>toggleMenu(!$('nav').classList.contains('open')));
$('nav').addEventListener('click',e=>{if(e.target.closest('a'))toggleMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)});
function setFilter(value){if(!validCategories.includes(value))return;filter=value;collectionFilter='';visibleLimit=24;$('search').value='';render();toggleMenu(false)}
document.querySelectorAll('[data-filter]').forEach(el=>el.addEventListener('click',()=>setFilter(el.dataset.filter)));
$('search').addEventListener('input',()=>{visibleLimit=24;render()});
function render(){
 const query=$('search').value.trim().toLowerCase();
 const filtered=validProducts.filter(p=>(filter==='Todo'||p.category===filter)&&(!collectionFilter||p.catalogId===collectionFilter)&&p.name.toLowerCase().includes(query));
 renderCollectionFilters();
 $('resultCount').textContent=!initialized&&!catalogError?'Cargando…':catalogError&&!initialized?'No disponible':filtered.length===1?'1 prenda':filtered.length+' prendas';
 $('filters').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
 $('searchWrap').hidden=!validProducts.length;$('productGrid').replaceChildren();$('emptyState').hidden=filtered.length>0;
 $('emptyTitle').textContent=validProducts.length===0?(filter==='Todo'?'Muy pronto, nuevas prendas.':'Muy pronto, nuevas '+filter.toLowerCase()+'.'):'No encontramos prendas.';
 $('emptyDescription').textContent=validProducts.length===0?'Estamos preparando nuestro catálogo. Síguenos para conocer las novedades.':'Prueba otra categoría o búsqueda.';
 if(!initialized){$('emptyTitle').textContent=catalogError?'No pudimos cargar el catálogo.':'Cargando catálogo…';$('emptyDescription').textContent=catalogError?'Comprueba tu conexión o vuelve a intentar.':'Un momento, estamos consultando las prendas.';}
 $('retryCatalog').hidden=!catalogError;
 if(expandedProductId&&!filtered.slice(0,visibleLimit).some(p=>p.id===expandedProductId)){expandedProductId=null;quickChoice={size:'',color:'',photo:0};}
 filtered.slice(0,visibleLimit).forEach(p=>{
  $('productGrid').append(createProductCard(p));
 });
 $('moreProducts').hidden=filtered.length<=visibleLimit;
}
function renderCollectionFilters(){const host=$('collectionFilters');host.hidden=!collections.length;host.replaceChildren();for(const c of [{id:'',name:'Todos los catálogos'},...collections]){const b=document.createElement('button');b.type='button';b.textContent=c.name;b.setAttribute('aria-pressed',String(collectionFilter===c.id));b.addEventListener('click',()=>{collectionFilter=c.id;filter='Todo';visibleLimit=24;render()});host.append(b);}}
function rebuildCategoryNavigation(names){
 validCategories=['Todo',...names];
 if(!validCategories.includes(filter))filter='Todo';
 const nav=$('nav'),filters=$('filters'),grid=$('categoryGrid'),footer=$('footerCategories');
 nav.replaceChildren();filters.replaceChildren();grid.replaceChildren();categoryNodes.clear();footer.replaceChildren();
 const heading=document.createElement('h3');heading.textContent='Explorar';footer.append(heading);
 function link(name,label=name){const a=document.createElement('a');a.href='#coleccion';a.dataset.filter=name;a.textContent=label;a.addEventListener('click',()=>setFilter(name));return a;}
 for(const name of names.slice(0,2))nav.append(link(name));
 if(names.length>2||!names.length)nav.append(link('Todo','Catálogo'));
 const shipping=document.createElement('a');shipping.href='#envios';shipping.textContent='Envíos';nav.append(shipping);
 const contact=document.createElement('a');contact.href='#contacto';contact.textContent='Contacto';nav.append(contact);
 for(const name of validCategories){const b=document.createElement('button');b.type='button';b.dataset.filter=name;b.textContent=name;b.setAttribute('aria-pressed',String(filter===name));b.onclick=()=>setFilter(name);filters.append(b);}
 for(const name of names){
  const card=link(name);card.className='category-card';card.replaceChildren();
  const media=document.createElement('div');media.className='category-image';media.hidden=true;const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';media.append(img);
  const label=document.createElement('div');label.className='category-label';const title=document.createElement('span');title.textContent=name;label.append(title);card.append(media,label);grid.append(card);
  categoryNodes.set(name,{media,img});footer.append(link(name));
 }
 grid.closest('section').hidden=!names.length;
}
function updateEditorialImages(){
 const pool=validProducts.filter(p=>p.image),prior=imageChoices.get('hero'),chosen=pool.find(p=>p.id===prior)||pool[Math.floor(Math.random()*pool.length)];
 const img=$('heroImage'),url=folderBackground?.url||(siteSettings?.heroType==='image'?siteSettings.heroUrl:'')||chosen?.image||'';
 if(chosen)imageChoices.set('hero',chosen.id);else imageChoices.delete('hero');
 $('heroMedia').hidden=!url;$('hero').classList.toggle('no-image',!url);img.hidden=!url;
 if(url&&img.getAttribute('src')!==url)img.src=url;else if(!url)img.removeAttribute('src');
 updateShippingVideos();
 $('shippingText').textContent=siteSettings?.shippingDetails||ABIS_SHIPPING_DEFAULT;
 for(const [name,{media,img}] of categoryNodes){const products=pool.filter(p=>p.category===name),key='category:'+name,last=imageChoices.get(key),p=products.find(x=>x.id===last)||products[Math.floor(Math.random()*products.length)];if(!p){imageChoices.delete(key);media.hidden=true;img.removeAttribute('src');continue;}imageChoices.set(key,p.id);if(img.getAttribute('src')!==p.image)img.src=p.image;img.alt=p.name;media.hidden=false;}
}
function showPrice(el,p){el.replaceChildren();if(p.onOffer){const old=document.createElement('span');old.className='price-old';old.textContent=money(p.regularPrice);el.append(old)}const current=document.createElement('span');current.className=p.onOffer?'price-current':'';current.textContent=typeof p.price==='number'?money(p.price):'Consultar precio';el.append(current)}
function createProductCard(p){
 const card=document.createElement('article');card.className='product-card';card.dataset.productId=p.id;
 const media=document.createElement('div');media.className='product-media';
 const imgButton=document.createElement('button');imgButton.className='product-photo';imgButton.type='button';imgButton.setAttribute('aria-label','Ver opciones de '+p.name);
 const img=document.createElement('img');img.src=p.image;img.alt=p.name;img.loading='lazy';img.decoding='async';imgButton.append(img);
 const quickButton=document.createElement('button');quickButton.type='button';quickButton.className='quick-toggle';quickButton.setAttribute('aria-label','Elegir talla de '+p.name);quickButton.textContent='+';
 media.append(imgButton,quickButton);
 if(p.onOffer){const badge=document.createElement('span');badge.className='offer-tag';badge.textContent='Oferta';media.append(badge);}
 const h=document.createElement('h3');h.textContent=p.name;const price=document.createElement('p');showPrice(price,p);
 const panel=document.createElement('div');panel.className='quick-panel';panel.id='quick-'+p.id;panel.hidden=true;
 for(const trigger of [quickButton,imgButton]){trigger.setAttribute('aria-controls',panel.id);trigger.setAttribute('aria-expanded','false');trigger.addEventListener('click',()=>{
  if(expandedProductId===p.id){closeQuickCard(card);return;}
  const previous=$('productGrid').querySelector('.product-card.is-open');if(previous)closeQuickCard(previous);
  expandedProductId=p.id;quickChoice={size:'',color:'',photo:0};openQuickCard(card,p,img);
 });}
 card.append(media,h,price,panel);
 if(expandedProductId===p.id)openQuickCard(card,p,img);
 return card;
}
function closeQuickCard(card){
 card.classList.remove('is-open');card.querySelector('.quick-panel').hidden=true;
 const plus=card.querySelector('.quick-toggle');plus.textContent='+';plus.setAttribute('aria-label','Elegir talla de '+card.querySelector('h3').textContent);
 for(const btn of card.querySelectorAll('[aria-expanded]'))btn.setAttribute('aria-expanded','false');
 if(expandedProductId===card.dataset.productId){expandedProductId=null;quickChoice={size:'',color:'',photo:0};}
}
function openQuickCard(card,p,img){
 const panel=card.querySelector('.quick-panel'),plus=card.querySelector('.quick-toggle');panel.replaceChildren();card.classList.add('is-open');panel.hidden=false;plus.textContent='−';plus.setAttribute('aria-label','Cerrar opciones de '+p.name);
 for(const btn of card.querySelectorAll('[aria-expanded]'))btn.setAttribute('aria-expanded','true');
 const photos=(p.images?.length?p.images:[p.image]).filter(Boolean);
 if(photos.length>1){const thumbs=document.createElement('div');thumbs.className='quick-thumbs';thumbs.setAttribute('role','group');thumbs.setAttribute('aria-label','Fotos del producto');
  if(quickChoice.photo>=photos.length)quickChoice.photo=0;
  img.src=photos[quickChoice.photo];
  photos.forEach((url,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Ver foto '+(i+1));b.setAttribute('aria-pressed',String(i===quickChoice.photo));const thumb=document.createElement('img');thumb.src=url;thumb.alt='';thumb.loading='lazy';b.append(thumb);b.onclick=()=>{quickChoice.photo=i;img.src=url;thumbs.querySelectorAll('button').forEach((btn,j)=>btn.setAttribute('aria-pressed',String(i===j)));};thumbs.append(b);});panel.append(thumbs);
 }
 const form=document.createElement('form');form.className='quick-form';
 const add=document.createElement('button');add.type='submit';add.className='quick-add';add.textContent='Añadir a bolsa';
 function ready(){add.disabled=!quickChoice.size||!quickChoice.color;}
 function choices(label,key,values){
  const group=document.createElement('fieldset');group.className='quick-option';const title=document.createElement('legend');title.textContent=label;group.append(title);
  const row=document.createElement('div');row.className='quick-options';
  if(!values.includes(quickChoice[key]))quickChoice[key]=values.length===1?values[0]:'';
  if(!values.length){const note=document.createElement('span');note.className='quick-unavailable';note.textContent='Por confirmar';row.append(note);}
  values.forEach((val,i)=>{const item=document.createElement('label');item.className='quick-chip';const input=document.createElement('input');input.type='radio';input.name='quick-'+p.id+'-'+key;input.value=val;input.checked=quickChoice[key]===val;input.required=true;const span=document.createElement('span');span.textContent=val;input.onchange=()=>{quickChoice[key]=val;ready();};item.append(input,span);row.append(item);});group.append(row);form.append(group);
 }
 choices('Talla','size',p.sizes||[]);choices('Color','color',p.colors||[]);form.append(add);ready();
 form.onsubmit=e=>{e.preventDefault();const current=validProducts.find(item=>item.id===p.id);if(!current||!current.sizes.includes(quickChoice.size)||!current.colors.includes(quickChoice.color)){closeQuickCard(card);return;}
 cart.push({id:p.id,size:quickChoice.size,color:quickChoice.color});save();renderCart();closeQuickCard(card);plus.focus({preventScroll:true});$('toast').textContent='Prenda añadida a tu bolsa';$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2300);
 };panel.append(form);
}
function renderCart(){
 $('cartCount').textContent=cart.length;$('bagItems').replaceChildren();let total=0,unknown=0;
 if(!initialized){const p=document.createElement('p');p.className='bag-empty';p.textContent='Estamos consultando tu bolsa.';$('bagItems').append(p);$('bagTotal').textContent='';$('checkout').disabled=true;return;}
 if(!cart.length){const p=document.createElement('p');p.className='bag-empty';p.textContent='Tu bolsa está vacía.';$('bagItems').append(p)}
 cart.forEach((x,i)=>{const p=validProducts.find(p=>p.id===x.id);if(typeof p.price==='number')total+=p.price;else unknown++;
 const line=document.createElement('div');line.className='bag-item';const img=document.createElement('img');img.src=p.image;img.alt=p.name;
 const info=document.createElement('div');const title=document.createElement('h3');title.textContent=p.name;const text=document.createElement('p');text.textContent=x.size+' · '+x.color;info.append(title,text);
 const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Quitar '+p.name);remove.addEventListener('click',()=>{cart.splice(i,1);save();renderCart()});line.append(img,info,remove);$('bagItems').append(line)});
 $('bagTotal').textContent=cart.length?'Subtotal: '+(unknown?'Por confirmar'+(total?' ('+money(total)+' conocidos)':''):money(total)):'0 prendas';$('checkout').disabled=!cart.length;
}
$('openBag').addEventListener('click',()=>{renderCart();$('bag').showModal()});
$('checkout').addEventListener('click',()=>{if(!cart.length||!initialized)return;const list=cart.map((x,i)=>{const p=validProducts.find(p=>p.id===x.id);return (i+1)+'. '+p.name+' — '+x.size+' / '+x.color});window.open(wa(['Hola Abi´ S DENIM, quisiera consultar este pedido:',...list,'¿Me confirman disponibilidad y precio?'].join('\n')),'_blank','noopener')});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
for(const id of ['bag'])$(id).addEventListener('click',e=>{const d=$(id),r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()});
const onScroll=()=>{$('header').classList.toggle('scrolled',scrollY>8)};window.addEventListener('scroll',onScroll,{passive:true});onScroll();
if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('in-view');observer.unobserve(entry.target)}}},{threshold:.08});document.documentElement.classList.add('js');document.querySelectorAll('.reveal').forEach(el=>observer.observe(el))}
$('heroImage').addEventListener('error',()=>{
 if(!folderBackground||$('heroImage').getAttribute('src')!==folderBackground.url)return;
 folderBackgrounds=folderBackgrounds.filter(item=>item!==folderBackground);folderBackground=chooseFolderBackground();updateEditorialImages();
});
const shippingVideo=$('shippingVideo');
let shippingVideos=[],shippingCurrent='',shippingVisible=false;
const shippingFailed=new Set();
function updateShippingVideos(){
 const local=folderBackgrounds.filter(item=>item.type==='video').map(item=>item.url).filter(url=>!shippingFailed.has(url));
 const custom=siteSettings?.heroType==='video'?siteSettings.heroUrl:'';
 shippingVideos=[...new Set(local.length?local:custom&&!shippingFailed.has(custom)?[custom]:[])];
 if(!shippingVideos.includes(shippingCurrent))shippingCurrent=shippingVideos[0]||'';
 $('shippingMedia').hidden=!shippingCurrent;$('envios').classList.toggle('has-video',!!shippingCurrent);
 shippingVideo.loop=shippingVideos.length===1;
 if(!shippingCurrent){if(shippingVideo.hasAttribute('src')){shippingVideo.pause();shippingVideo.removeAttribute('src');shippingVideo.load();}return;}
 if(shippingVisible)loadShippingVideo();
}
function loadShippingVideo(forcePlay=false){
 if(!shippingCurrent)return;
 const changed=shippingVideo.getAttribute('src')!==shippingCurrent;
 if(changed){shippingVideo.src=shippingCurrent;shippingVideo.muted=true;}
 if((changed&&!reducedMotion)||forcePlay)shippingVideo.play().catch(()=>{});
}
function changeShippingVideo(delta){
 if(shippingVideos.length<2)return;
 const current=shippingVideos.indexOf(shippingCurrent);
 shippingCurrent=shippingVideos[(current+delta+shippingVideos.length)%shippingVideos.length];
 loadShippingVideo(!reducedMotion);
}
shippingVideo.addEventListener('ended',()=>{if(!reducedMotion)changeShippingVideo(1);});
shippingVideo.addEventListener('error',()=>{const url=shippingVideo.getAttribute('src');if(!url)return;shippingFailed.add(url);updateShippingVideos();});
if('IntersectionObserver' in window){
 const shippingObserver=new IntersectionObserver(entries=>{
  const visible=entries.some(entry=>entry.isIntersecting);
  if(visible&&!shippingVisible){shippingVisible=true;loadShippingVideo(!reducedMotion);}
  else if(!visible&&shippingVisible){shippingVisible=false;shippingVideo.pause();}
 },{threshold:.2});
 shippingObserver.observe($('envios'));
}else{shippingVisible=true;}
document.addEventListener('visibilitychange',()=>{if(document.hidden)shippingVideo.pause();else if(shippingVisible&&!reducedMotion)loadShippingVideo(true);});
updateEditorialImages();render();renderCart();
function queueRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(refreshCatalog,80);}
async function refreshCatalog(){
 if(fetching){refreshPending=true;return;}fetching=true;lastRefresh=Date.now();
 const oldError=catalogError,wasInitialized=initialized;
 try{
  if(!subscription){try{subscription=watchAbisCatalog(queueRefresh,status=>{realtimeConnected=status==='SUBSCRIBED';if(realtimeConnected)queueRefresh();});}catch(error){realtimeConnected=false;console.warn('Realtime no disponible:',error.message||error);}}
  const [productsResult,collectionsResult,categoriesResult,settingsResult]=await Promise.all([fetchAbisProducts(),fetchAbisCollections(),fetchAbisCategories(),fetchAbisSiteSettings()]);
  const snapshot=JSON.stringify([productsResult,collectionsResult,categoriesResult,settingsResult]);
  initialized=true;catalogError=false;
  if(snapshot!==previousSnapshot||!wasInitialized||oldError){
   previousSnapshot=snapshot;validProducts=productsResult;collections=collectionsResult;siteSettings=settingsResult;
   const names=[...new Set([...categoriesResult,...validProducts.map(p=>p.category)])].filter(name=>typeof name==='string'&&name.trim()&&name!=='Todo');
   if(!categoryNodes.size||JSON.stringify(names)!==JSON.stringify(validCategories.slice(1)))rebuildCategoryNavigation(names);
   if(collectionFilter&&!collections.some(c=>c.id===collectionFilter))collectionFilter='';
   cart=cart.filter(x=>validProducts.some(p=>p.id===x.id&&p.sizes.includes(x.size)&&p.colors.includes(x.color)));save();
   updateEditorialImages();render();renderCart();
  }
 }catch(error){catalogError=true;console.warn('Catálogo no disponible:',error.message||error);if(!oldError||!initialized){render();renderCart();}}
 finally{fetching=false;if(refreshPending){refreshPending=false;queueRefresh();}}
}
$('retryCatalog').addEventListener('click',refreshCatalog);
$('moreProducts').addEventListener('click',()=>{visibleLimit+=24;render()});
if('IntersectionObserver' in window){const moreObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!$('moreProducts').hidden){visibleLimit+=24;render()}},{rootMargin:'250px'});moreObserver.observe($('moreProducts'));}
refreshCatalog();
setInterval(()=>{if(!document.hidden&&Date.now()-lastRefresh>=(realtimeConnected?10000:5000))refreshCatalog()},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCatalog()});
window.addEventListener('online',refreshCatalog);


