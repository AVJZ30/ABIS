'use strict';
const $=id=>document.getElementById(id);let validCategories=['Todo','Blusas','Jeans'];
const wa=message=>'https://wa.me/593999159801?text='+encodeURIComponent(message);
const money=value=>new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(value);
let validProducts=[], collections=[], initialized=false, catalogError=false, fetching=false, subscription=null, refreshPending=false, realtimeConnected=false, refreshTimer=null, previousSnapshot='', lastRefresh=0;
let collectionFilter='', visibleLimit=24;const imageChoices=new Map(),categoryNodes=new Map();
let filter='Todo',selected=null,cart=[],toastTimer;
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
 filtered.slice(0,visibleLimit).forEach(p=>{
  const card=document.createElement('article');card.className='product-card';
  const btn=document.createElement('button');btn.type='button';btn.setAttribute('aria-label','Ver '+p.name);
  const img=document.createElement('img');img.src=p.image;img.alt=p.name;img.loading='lazy';img.decoding='async';btn.append(img);btn.addEventListener('click',()=>openProduct(p));
  const h=document.createElement('h3');h.textContent=p.name;const price=document.createElement('p');showPrice(price,p);
  if(p.onOffer){const badge=document.createElement('span');badge.className='offer-tag';badge.textContent='Oferta';card.append(badge);}
  card.append(btn,h,price);$('productGrid').append(card);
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
 for(const name of names.slice(0,3))nav.append(link(name));
 if(names.length>3||!names.length)nav.append(link('Todo','Catálogo'));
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
 if(!chosen){imageChoices.delete('hero');$('heroMedia').hidden=true;$('heroImage').removeAttribute('src');$('hero').classList.add('no-image');}
 else{imageChoices.set('hero',chosen.id);if($('heroImage').getAttribute('src')!==chosen.image)$('heroImage').src=chosen.image;$('heroImage').alt=chosen.name;$('heroMedia').hidden=false;$('hero').classList.remove('no-image');$('heroCaption').textContent=chosen.name;}
 for(const [name,{media,img}] of categoryNodes){const products=pool.filter(p=>p.category===name),key='category:'+name,last=imageChoices.get(key),p=products.find(x=>x.id===last)||products[Math.floor(Math.random()*products.length)];if(!p){imageChoices.delete(key);media.hidden=true;img.removeAttribute('src');continue;}imageChoices.set(key,p.id);if(img.getAttribute('src')!==p.image)img.src=p.image;img.alt=p.name;media.hidden=false;}
}
function showPrice(el,p){el.replaceChildren();if(p.onOffer){const old=document.createElement('span');old.className='price-old';old.textContent=money(p.regularPrice);el.append(old)}const current=document.createElement('span');current.className=p.onOffer?'price-current':'';current.textContent=typeof p.price==='number'?money(p.price):'Consultar precio';el.append(current)}
function renderProductGallery(p){
 const viewer=$('detailViewer'),thumbs=$('detailThumbnails');viewer.replaceChildren();thumbs.replaceChildren();
 const media=[...(p.images?.length?p.images:[p.image]).filter(Boolean).map(url=>({kind:'image',url})),...(p.videos||[]).map(url=>({kind:'video',url})),...(p.tiktokId?[{kind:'tiktok',id:p.tiktokId}]:[])];
 function show(index){
  viewer.replaceChildren();const current=media[index];if(!current)return;
  if(current.kind==='image'){const img=document.createElement('img');img.src=current.url;img.alt=p.name;img.decoding='async';viewer.append(img);}
  else if(current.kind==='video'){const v=document.createElement('video');v.src=current.url;v.controls=true;v.playsInline=true;v.preload='metadata';viewer.append(v);}
  else{const frame=document.createElement('iframe');frame.src='https://www.tiktok.com/player/v1/'+current.id+'?autoplay=0';frame.title='Video de TikTok de '+p.name;frame.allow='fullscreen; encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.loading='lazy';viewer.append(frame);const a=document.createElement('a');a.href='https://www.tiktok.com/player/v1/'+current.id;a.target='_blank';a.rel='noopener';a.textContent='Abrir en TikTok';a.className='video-external';viewer.append(a);}
  thumbs.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
 }
 media.forEach((m,i)=>{const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',m.kind==='image'?'Ver foto '+(i+1):m.kind==='video'?'Reproducir video':'Ver video de TikTok');b.setAttribute('aria-pressed','false');
 if(m.kind==='image'){const img=document.createElement('img');img.src=m.url;img.alt='';img.loading='lazy';b.append(img);}else{const label=document.createElement('span');label.textContent=m.kind==='video'?'Video':'TikTok';b.append(label);}b.onclick=()=>show(i);thumbs.append(b);});
 thumbs.hidden=media.length<=1;show(0);
}
$('productDetail').addEventListener('close',()=>{$('detailViewer').replaceChildren();$('detailThumbnails').replaceChildren();});
function openProduct(p){selected=p;$('detailTitle').textContent=p.name;renderProductGallery(p);showPrice($('detailPrice'),p);
 $('size').replaceChildren(...(p.sizes?.length?p.sizes:['Por confirmar']).map(v=>new Option(v,v)));$('color').replaceChildren(...(p.colors?.length?p.colors:['Por confirmar']).map(v=>new Option(v,v)));$('productDetail').showModal();
}
$('addForm').addEventListener('submit',e=>{e.preventDefault();if(!selected)return;const current=validProducts.find(p=>p.id===selected.id);if(!current||!current.sizes.includes($('size').value)||!current.colors.includes($('color').value)){ $('productDetail').close();return;}cart.push({id:selected.id,size:$('size').value,color:$('color').value});save();renderCart();$('productDetail').close();$('toast').textContent='Prenda añadida a tu bolsa';$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2300)});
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
for(const id of ['bag','productDetail'])$(id).addEventListener('click',e=>{const d=$(id),r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()});
const onScroll=()=>{$('header').classList.toggle('scrolled',scrollY>8)};window.addEventListener('scroll',onScroll,{passive:true});onScroll();
if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('in-view');observer.unobserve(entry.target)}}},{threshold:.08});document.documentElement.classList.add('js');document.querySelectorAll('.reveal').forEach(el=>observer.observe(el))}
render();renderCart();
function queueRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(refreshCatalog,80);}
async function refreshCatalog(){
 if(fetching){refreshPending=true;return;}fetching=true;lastRefresh=Date.now();
 const oldError=catalogError,wasInitialized=initialized;
 try{
  if(!subscription){try{subscription=watchAbisCatalog(queueRefresh,status=>{realtimeConnected=status==='SUBSCRIBED';if(realtimeConnected)queueRefresh();});}catch(error){realtimeConnected=false;console.warn('Realtime no disponible:',error.message||error);}}
  const [productsResult,collectionsResult,categoriesResult]=await Promise.all([fetchAbisProducts(),fetchAbisCollections(),fetchAbisCategories()]);
  const snapshot=JSON.stringify([productsResult,collectionsResult,categoriesResult]);
  initialized=true;catalogError=false;
  if(snapshot!==previousSnapshot||!wasInitialized||oldError){
   previousSnapshot=snapshot;validProducts=productsResult;collections=collectionsResult;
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

