'use strict';
const $ = id => document.getElementById(id);
const normalize = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const money = n => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2}).format(n);
const wa = msg => 'https://wa.me/593999159801?text='+encodeURIComponent(msg);
let activeGroup='Todas', selected=null, limit=16, couponApplied=false;
let bag=[];
try { const stored=JSON.parse(localStorage.getItem('abis-bag')||'[]'); if(Array.isArray(stored)) bag=stored.filter(x=>products.some(p=>p.id===x.id)&&typeof x.color==='string'&&typeof x.size==='string'); } catch {}
function save(){try{localStorage.setItem('abis-bag',JSON.stringify(bag))}catch{}}
function option(text,value=text){return new Option(text,value)}
function filterGroup(group){
 if(!Object.hasOwn(groups,group)) return;
 activeGroup=group;limit=16;
 $('groups').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.group===group);b.setAttribute('aria-pressed',String(b.dataset.group===group))});
 $('subcategory').replaceChildren(option('Todos los tipos',''),...groups[group].map(x=>option(x)));
 $('mainNav').classList.remove('open');$('menuBtn').setAttribute('aria-expanded','false');render();
}
for(const group of Object.keys(groups)){let b=document.createElement('button');b.type='button';b.textContent=group;b.dataset.group=group;b.addEventListener('click',()=>filterGroup(group));$('groups').append(b)}
document.querySelectorAll('[data-filter]').forEach(a=>a.addEventListener('click',()=>{ $('search').value='';filterGroup(a.dataset.filter) }));
function matches(p,sub){
 if(activeGroup==='Por tejido o estilo')return sub?p.styles.includes(sub):p.styles.length>0;
 if(activeGroup==='Colecciones')return sub?p.collection===sub:!!p.collection;
 return (activeGroup==='Todas'||p.group===activeGroup)&&(!sub||p.type===sub);
}
function render(){
 const q=normalize($('search').value.trim()),sub=$('subcategory').value;
 let data=products.filter(p=>matches(p,sub)&&normalize(p.name+' '+p.group+' '+p.type+' '+p.styles.join(' ')).includes(q));
 const sort=$('sort').value;if(sort!=='featured')data.sort((a,b)=>a.name.localeCompare(b.name,'es')*(sort==='az'?1:-1));
 $('results').textContent=data.length+' prendas';$('products').replaceChildren();
 if(!data.length){let p=document.createElement('div');p.className='empty';p.textContent=q?'No encontramos prendas con esa búsqueda.':'Consulta las prendas de esta categoría o colección por WhatsApp.';let a=document.createElement('a');a.className='btn outline';a.href=wa('Hola ABIS, quisiera consultar '+(sub||activeGroup)+'.');a.target='_blank';a.rel='noopener';a.textContent='Consultar';p.append(document.createElement('br'),document.createElement('br'),a);$('products').append(p)}
 data.slice(0,limit).forEach(p=>{
  const article=document.createElement('article');article.className='product-card';
  const image=document.createElement('button');image.className='product-photo photo p'+p.photo;image.type='button';image.setAttribute('aria-label','Ver '+p.name);image.innerHTML='<span>Imagen referencial</span>';image.addEventListener('click',()=>openProduct(p));
  const meta=document.createElement('div');meta.className='product-meta';
  const info=document.createElement('div');const type=document.createElement('p');type.textContent=p.type;const title=document.createElement('h3');title.textContent=p.name;const price=document.createElement('p');price.textContent=p.price?money(p.price)+' aprox.':'Consultar precio';info.append(type,title,price);
  const plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Seleccionar '+p.name);plus.addEventListener('click',()=>openProduct(p));
  meta.append(info,plus);article.append(image,meta);$('products').append(article)
 });
 $('more').hidden=limit>=data.length;
}
$('search').addEventListener('input',()=>{limit=16;render()});$('subcategory').addEventListener('change',()=>{limit=16;render()});$('sort').addEventListener('change',()=>{limit=16;render()});$('more').addEventListener('click',()=>{limit+=16;render()});
$('menuBtn').addEventListener('click',()=>{const opened=$('mainNav').classList.toggle('open');$('menuBtn').setAttribute('aria-expanded',String(opened))});
$('searchBtn').addEventListener('click',()=>{filterGroup('Todas');$('coleccion').scrollIntoView();$('search').focus({preventScroll:true})});
function openProduct(p){
 selected=p;$('detailName').textContent=p.name;$('detailCategory').textContent=p.group+' / '+p.type;$('detailImage').className='photo p'+p.photo;
 $('detailPrice').textContent=p.price?money(p.price)+' aprox. · precio sujeto a confirmación':'Precio por confirmar';
 $('color').replaceChildren(...colors.map(x=>option(x)));
 const sizes=p.group==='Accesorios'?['Por confirmar','Única']:['Por confirmar','PP','P','M','G','GG',...(p.type==='Pantalón'||p.type==='Short'?['34','36','38','40','42','44','46']:[])];$('size').replaceChildren(...sizes.map(x=>option(x)));
 if(p.name==='Cecília') $('detailPrice').textContent+=' · 11 colores indicados, consulta las opciones';
 updateDirect();$('detail').showModal();
}
function updateDirect(){if(selected)$('direct').href=wa('Hola ABIS, me interesa '+selected.name+' ('+selected.type+'). Color: '+$('color').value+'. Talla: '+$('size').value+'. ¿Me confirman disponibilidad y precio?')}
$('color').addEventListener('change',updateDirect);$('size').addEventListener('change',updateDirect);
let toastTimer;
$('addForm').addEventListener('submit',e=>{e.preventDefault();if(!selected)return;bag.push({id:selected.id,color:$('color').value,size:$('size').value});save();renderBag();$('detail').close();$('toast').textContent='Prenda añadida a tu bolsa';$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2500)});
$('bagBtn').addEventListener('click',()=>{renderBag();$('bag').showModal()});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
for(const id of ['detail','bag'])$(id).addEventListener('click',e=>{if(e.target===$(id)){const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close()}});
function renderBag(){
 $('bagCount').textContent=bag.length;$('bagItems').replaceChildren();let known=0,unknown=0;
 if(!bag.length){const p=document.createElement('p');p.textContent='Tu bolsa está vacía. Explora la colección.';$('bagItems').append(p)}
 bag.forEach((item,index)=>{const p=products.find(x=>x.id===item.id);if(p.price)known+=p.price;else unknown++;
  const line=document.createElement('div');line.className='bag-item';const image=document.createElement('div');image.className='photo p'+p.photo;const content=document.createElement('div');const name=document.createElement('h3');name.textContent=p.name;const variant=document.createElement('p');variant.textContent=item.color+' · '+item.size;const price=document.createElement('p');price.textContent=p.price?money(p.price)+' aprox.':'Precio por confirmar';content.append(name,variant,price);
  const remove=document.createElement('button');remove.textContent='×';remove.setAttribute('aria-label','Quitar '+p.name);remove.addEventListener('click',()=>{bag.splice(index,1);save();renderBag()});line.append(image,content,remove);$('bagItems').append(line)});
 $('bagSummary').textContent=bag.length?('Prendas: '+bag.length+(known?' · subtotal referencial: '+money(known*(couponApplied?.95:1)):'')+(unknown?' · '+unknown+' con precio por confirmar':'')):'Sin prendas seleccionadas';$('checkout').disabled=!bag.length;
}
$('applyCoupon').addEventListener('click',()=>{couponApplied=$('coupon').value.trim().toUpperCase()==='PRIMEIROLP';$('couponFeedback').textContent=couponApplied?'Cupón de 5% seleccionado; sujeto a confirmación.':'Cupón no reconocido.';renderBag()});
$('checkout').addEventListener('click',()=>{if(!bag.length)return;const lines=bag.map((x,i)=>{const p=products.find(y=>y.id===x.id);return (i+1)+'. '+p.name+' ('+p.type+') — color: '+x.color+', talla: '+x.size});const message=['Hola ABIS 1925, quisiera consultar este pedido:',...lines,...(couponApplied?['Cupón: PRIMEIROLP (5%)']:[]),'¿Me confirman disponibilidad, precio final y envío?'].join('\n');window.open(wa(message),'_blank','noopener')});
filterGroup('Todas');renderBag();
