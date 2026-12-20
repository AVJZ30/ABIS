'use strict';
const $=id=>document.getElementById(id), validCategories=['Todo','Blusas','Jeans'];
const wa=message=>'https://wa.me/593999159801?text='+encodeURIComponent(message);
const money=value=>new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(value);
let validProducts=[], initialized=false, catalogError=false, fetching=false, subscription=null;
let filter='Todo',selected=null,cart=[],toastTimer;
try{const saved=JSON.parse(localStorage.getItem('abis-cart-v2')||'[]');if(Array.isArray(saved))cart=saved.filter(x=>x&&typeof x.id==='string'&&typeof x.size==='string'&&typeof x.color==='string');localStorage.removeItem('abis-bag')}catch{}
function save(){try{localStorage.setItem('abis-cart-v2',JSON.stringify(cart))}catch{}}
function toggleMenu(open){$('nav').classList.toggle('open',open);$('menuToggle').setAttribute('aria-expanded',String(open));$('menuToggle').setAttribute('aria-label',open?'Cerrar menú':'Abrir menú')}
$('menuToggle').addEventListener('click',()=>toggleMenu(!$('nav').classList.contains('open')));
$('nav').addEventListener('click',e=>{if(e.target.closest('a'))toggleMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)});
function setFilter(value){if(!validCategories.includes(value))return;filter=value;$('search').value='';render();toggleMenu(false)}
document.querySelectorAll('[data-filter]').forEach(el=>el.addEventListener('click',()=>setFilter(el.dataset.filter)));
$('search').addEventListener('input',render);
function render(){
 const query=$('search').value.trim().toLowerCase();
 const filtered=validProducts.filter(p=>(filter==='Todo'||p.category===filter)&&p.name.toLowerCase().includes(query));
 $('resultCount').textContent=!initialized&&!catalogError?'Cargando…':catalogError&&!initialized?'No disponible':filtered.length===1?'1 prenda':filtered.length+' prendas';
 $('filters').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
 $('searchWrap').hidden=!validProducts.length;$('productGrid').replaceChildren();$('emptyState').hidden=filtered.length>0;
 $('emptyTitle').textContent=validProducts.length===0?(filter==='Todo'?'Muy pronto, nuevas prendas.':'Muy pronto, nuevas '+filter.toLowerCase()+'.'):'No encontramos prendas.';
 $('emptyDescription').textContent=validProducts.length===0?'Estamos preparando nuestro catálogo. Síguenos para conocer las novedades.':'Prueba otra categoría o búsqueda.';
 if(!initialized){$('emptyTitle').textContent=catalogError?'No pudimos cargar el catálogo.':'Cargando catálogo…';$('emptyDescription').textContent=catalogError?'Comprueba tu conexión o vuelve a intentar.':'Un momento, estamos consultando las prendas.';}
 $('retryCatalog').hidden=!catalogError;
 filtered.forEach(p=>{
  const card=document.createElement('article');card.className='product-card';
  const btn=document.createElement('button');btn.type='button';btn.setAttribute('aria-label','Ver '+p.name);
  const img=document.createElement('img');img.src=p.image;img.alt=p.name;img.loading='lazy';btn.append(img);btn.addEventListener('click',()=>openProduct(p));
  const h=document.createElement('h3');h.textContent=p.name;const price=document.createElement('p');showPrice(price,p);
  if(p.onOffer){const badge=document.createElement('span');badge.className='offer-tag';badge.textContent='Oferta';card.append(badge);}
  card.append(btn,h,price);$('productGrid').append(card);
 });
}
function showPrice(el,p){el.replaceChildren();if(p.onOffer){const old=document.createElement('span');old.className='price-old';old.textContent=money(p.regularPrice);el.append(old)}const current=document.createElement('span');current.className=p.onOffer?'price-current':'';current.textContent=typeof p.price==='number'?money(p.price):'Consultar precio';el.append(current)}
function openProduct(p){selected=p;$('detailTitle').textContent=p.name;$('detailImg').src=p.image;$('detailImg').alt=p.name;showPrice($('detailPrice'),p);
 $('size').replaceChildren(...(p.sizes?.length?p.sizes:['Por confirmar']).map(v=>new Option(v,v)));$('color').replaceChildren(...(p.colors?.length?p.colors:['Por confirmar']).map(v=>new Option(v,v)));$('productDetail').showModal();
}
$('addForm').addEventListener('submit',e=>{e.preventDefault();if(!selected||!validProducts.some(p=>p.id===selected.id))return;cart.push({id:selected.id,size:$('size').value,color:$('color').value});save();renderCart();$('productDetail').close();$('toast').textContent='Prenda añadida a tu bolsa';$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2300)});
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
async function refreshCatalog(){
 if(fetching)return;fetching=true;
 try{
  validProducts=await fetchAbisProducts();
  initialized=true;catalogError=false;
  cart=cart.filter(x=>validProducts.some(p=>p.id===x.id&&p.sizes.includes(x.size)&&p.colors.includes(x.color)));save();
  if(!subscription)subscription=watchAbisCatalog(()=>refreshCatalog());
 }catch(error){catalogError=true;console.warn('Catálogo no disponible:',error.message||error);}
 finally{fetching=false;render();renderCart();}
}
$('retryCatalog').addEventListener('click',refreshCatalog);
refreshCatalog();
setInterval(()=>{if(!document.hidden)refreshCatalog()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCatalog()});
