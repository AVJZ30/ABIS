'use strict';
const $=id=>document.getElementById(id);
const usd=n=>new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(Number(n));
let db,items=[],editing=null,converted=null,conversion=null,previewURL=null,conversionVersion=0,busy=false,authorized=false;
let collectionItems=[],editingCollection=null,catalogsReady=false;
let categoryItems=['Blusas','Jeans'],editingCategory=null,categoriesReady=false;
const MAX_INPUT=25*1024*1024,MAX_OUTPUT=2*1024*1024;
function message(text='',type='info',id='adminMessage'){$(id).textContent=text;$(id).className='status '+type;}
function nice(error){return error?.message||String(error||'Error inesperado.');}
function setBusy(value){busy=value;['saveProduct','newProduct','clearForm','cancelEdit','reload','logout','imageInput','saveCollection','cancelCollection','saveCategory','cancelCategory'].forEach(id=>$(id).disabled=value);document.querySelectorAll('.row-actions button').forEach(b=>b.disabled=value);$('saveCollection').disabled=value||!catalogsReady;$('saveCategory').disabled=value||!categoriesReady;document.querySelectorAll('#categoryList button').forEach(b=>b.disabled=value||!categoriesReady);}
function showAuth(){$('sessionLoading').hidden=true;authorized=false;items=[];editing=null;collectionItems=[];catalogsReady=false;categoryItems=['Blusas','Jeans'];editingCategory=null;categoriesReady=false;if(typeof resetSalesSession==='function')resetSalesSession();$('dashboard').hidden=true;$('loginPanel').hidden=false;$('logout').hidden=true;$('password').value='';}
async function verifyAdmin(){
 const {data,error}=await db.auth.getUser();if(error||!data.user)throw new Error('Inicia sesión para continuar.');
 const {data:admin,error:adminError}=await db.from('abis_admins').select('user_id').eq('user_id',data.user.id).maybeSingle();
 if(adminError)throw new Error('No fue posible verificar el administrador. Ejecuta el SQL de configuración primero.');
 if(!admin)throw new Error('Esta cuenta no está autorizada como administradora.');
 return data.user;
}
async function enterDashboard(){
 const user=await verifyAdmin();
 authorized=true;$('sessionLoading').hidden=true;$('userEmail').textContent=user.email||'';$('loginPanel').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
 resetForm();resetCollectionForm();resetCategoryForm();await Promise.all([loadCollections(),loadProducts(),loadCategories()]);if(typeof initSales==='function')initSales();
}
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!db)return;
 $('loginSubmit').disabled=true;message('Verificando acceso…','info','loginStatus');
 try{
  const {error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;
  await enterDashboard();message('','info','loginStatus');
 }catch(error){await db.auth.signOut().catch(()=>{});showAuth();message(nice(error),'error','loginStatus');}
 finally{$('loginSubmit').disabled=false;}
});
$('logout').addEventListener('click',async()=>{if(busy||!db)return;setBusy(true);try{const {error}=await db.auth.signOut();if(error)throw error;showAuth();message('Sesión cerrada.','success','loginStatus');}catch(error){message(nice(error),'error');}finally{setBusy(false);}});
function toggleOffer(){
 const on=$('onOffer').checked;$('offerField').hidden=!on;$('offerPrice').required=on;if(!on)$('offerPrice').value='';
}
$('onOffer').addEventListener('change',toggleOffer);
function setPreview(src){if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}$('preview').replaceChildren();if(!src){const span=document.createElement('span');span.textContent='Sin imagen';$('preview').append(span);return;}const img=document.createElement('img');img.src=src;img.alt='Vista previa del producto';$('preview').append(img);}
function resetForm(){
 editing=null;converted=null;conversion=null;conversionVersion++;$('productForm').reset();$('published').checked=true;$('formTitle').textContent='Añadir producto';$('saveProduct').textContent='Guardar producto';$('cancelEdit').hidden=true;$('imageInput').required=true;setPreview('');$('imageStatus').textContent='Selecciona una fotografía. Se optimizará automáticamente a WebP.';toggleOffer();
}
$('newProduct').addEventListener('click',()=>{resetForm();$('editor').scrollIntoView({behavior:'smooth'});$('name').focus({preventScroll:true});});
$('clearForm').addEventListener('click',resetForm);$('cancelEdit').addEventListener('click',resetForm);
function fileSize(bytes){return bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';}
async function decodeImage(file){
 if('createImageBitmap' in window){try{return await createImageBitmap(file);}catch{}}
 const url=URL.createObjectURL(file);
 try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('El navegador no puede leer esta imagen. Usa JPG, PNG o WebP.'));img.src=url;});return img;}finally{URL.revokeObjectURL(url);}
}
function canvasBlob(canvas,quality){return new Promise((resolve,reject)=>{try{canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('El navegador no pudo generar la imagen WebP.')),'image/webp',quality);}catch(e){reject(e);}});}
async function convertWebP(file){
 if(!file||!file.size)throw new Error('Selecciona un archivo de imagen válido.');
 if(file.size>MAX_INPUT)throw new Error('La imagen supera 25 MB. Selecciona una foto más pequeña.');
 const image=await decodeImage(file);
 try{
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  if(!w||!h||w*h>80_000_000)throw new Error('La imagen es demasiado grande o no es válida.');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('No se pudo procesar la imagen en este navegador.');
  let max=1800,quality=.85;
  try{
   for(let attempt=0;attempt<6;attempt++){
    const scale=Math.min(1,max/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await canvasBlob(canvas,quality);
    if(blob.type!=='image/webp')throw new Error('Tu navegador no admite la conversión WebP. Prueba Chrome, Edge o Firefox actualizado.');
    const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    if(String.fromCharCode(...head.slice(0,4))!=='RIFF'||String.fromCharCode(...head.slice(8,12))!=='WEBP')throw new Error('La conversión no produjo un archivo WebP válido.');
    if(blob.size<=MAX_OUTPUT)return blob;
    max=Math.floor(max*.82);quality=Math.max(.6,quality-.07);
   }
   throw new Error('La imagen no se pudo reducir a menos de 2 MB.');
  }finally{canvas.width=1;canvas.height=1;}
 }finally{if(typeof image.close==='function')image.close();}
}
$('imageInput').addEventListener('change',()=>{
 const file=$('imageInput').files[0],version=++conversionVersion;converted=null;conversion=null;
 if(!file){setPreview(editing?abisImageURL(db,editing.image_path):'');$('imageStatus').textContent=editing?'Se conservará la foto actual.':'Selecciona una fotografía.';return;}
 $('imageStatus').textContent='Convirtiendo a WebP…';setPreview('');
 conversion=convertWebP(file).then(blob=>{
  if(version!==conversionVersion)return null;
  converted=blob;const url=URL.createObjectURL(blob);setPreview(url);previewURL=url;
  $('imageStatus').textContent='WebP listo · '+fileSize(file.size)+' → '+fileSize(blob.size);return blob;
 }).catch(error=>{if(version===conversionVersion){converted=null;$('imageStatus').textContent=nice(error);message(nice(error),'error');}return null;});
});
function split(value){return [...new Set(value.split(',').map(x=>x.trim()).filter(Boolean))];}
function formData(){
 const name=$('name').value.trim(),category=$('category').value,price=Number($('price').value),sizes=split($('letterSizes').value).map(x=>x.toUpperCase()),numRaw=split($('numberSizes').value),colors=split($('colors').value);
 if(!name||!categoryItems.includes(category)||!Number.isFinite(price)||price<=0)throw new Error('Completa el nombre, categoría y precio válido.');
 if(numRaw.some(x=>!/^\d{1,3}$/.test(x)||Number(x)<=0||Number(x)>999))throw new Error('Las tallas numéricas deben ser números enteros separados por comas.');
 const numeric_sizes=[...new Set(numRaw.map(Number))],on_offer=$('onOffer').checked,offer_price=on_offer?Number($('offerPrice').value):null;
 if(!sizes.length&&!numeric_sizes.length)throw new Error('Ingresa al menos una talla de letra o numérica.');
 if(!colors.length)throw new Error('Ingresa al menos un color.');
 if(on_offer&&(!Number.isFinite(offer_price)||offer_price<=0||offer_price>=price))throw new Error('El precio de oferta debe ser mayor que cero y menor al precio normal.');
 if(sizes.length>40||numeric_sizes.length>100||colors.length>40||sizes.some(s=>s.length>20)||colors.some(c=>c.length>80))throw new Error('Hay demasiadas variantes o algún nombre es demasiado largo.');
 return {name,category,price,...(catalogsReady?{catalog_id:$('catalogSelect').value||null}:{}),sizes:[...new Set(sizes)],numeric_sizes,colors,on_offer,offer_price,published:$('published').checked,updated_at:new Date().toISOString()};
}
async function removePhoto(path){if(!path)return;const {error}=await db.storage.from(ABIS_BUCKET).remove([path]);if(error)throw error;}
$('productForm').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!authorized)return;setBusy(true);let uploaded=null,committed=false;
 try{
  const values=formData(),previous=editing,id=previous?.id||crypto.randomUUID();
  if($('imageInput').files.length){message('Preparando imagen WebP…');const blob=converted||await conversion;if(!blob)throw new Error('La foto no se pudo convertir. Selecciona otra imagen o vuelve a intentar.');
   uploaded='products/'+id+'/'+crypto.randomUUID()+'.webp';message('Subiendo imagen WebP…');
   const {error}=await db.storage.from(ABIS_BUCKET).upload(uploaded,blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false});if(error){uploaded=null;throw error;}
  }
  values.image_path=uploaded||previous?.image_path;
  if(!values.image_path)throw new Error('Selecciona una foto del producto.');
  message('Guardando producto…');
  const result=previous?await db.from(ABIS_TABLE).update(values).eq('id',id).select('id').single():await db.from(ABIS_TABLE).insert({...values,id}).select('id').single();
  if(result.error)throw result.error;committed=true;
  let cleanupWarning=false;if(uploaded&&previous?.image_path&&previous.image_path!==uploaded){try{await removePhoto(previous.image_path);}catch{cleanupWarning=true;}}
  resetForm();await loadProducts();message(cleanupWarning?'Producto guardado. No se pudo eliminar la foto anterior del almacenamiento.':'Producto guardado correctamente.','success');
 }catch(error){if(uploaded&&!committed){try{await removePhoto(uploaded);}catch{}}message(nice(error),'error');}
 finally{setBusy(false);}
});
function editProduct(p){
 if(busy)return;resetForm();editing=p;$('formTitle').textContent='Editar producto';$('saveProduct').textContent='Guardar cambios';$('cancelEdit').hidden=false;
 $('name').value=p.name;$('category').value=p.category;$('catalogSelect').value=p.catalog_id||'';$('price').value=p.price;$('letterSizes').value=(p.sizes||[]).join(', ');$('numberSizes').value=(p.numeric_sizes||[]).join(', ');$('colors').value=(p.colors||[]).join(', ');$('onOffer').checked=p.on_offer;toggleOffer();$('offerPrice').value=p.offer_price??'';$('published').checked=p.published;
 $('imageInput').required=false;setPreview(abisImageURL(db,p.image_path));$('imageStatus').textContent='Puedes conservar la foto o seleccionar una nueva.';$('editor').scrollIntoView({behavior:'smooth'});
}
async function deleteProduct(p){
 if(busy||!confirm('¿Eliminar "'+p.name+'" del catálogo? Esta acción no se puede deshacer.'))return;setBusy(true);
 try{const {error}=await db.from(ABIS_TABLE).delete().eq('id',p.id).select('id').single();if(error)throw error;let cleanup=false;try{await removePhoto(p.image_path);}catch{cleanup=true;}if(editing?.id===p.id)resetForm();await loadProducts();message(cleanup?'Producto eliminado. La foto anterior no se pudo retirar del almacenamiento.':'Producto eliminado.','success');}
 catch(error){message(nice(error),'error');}finally{setBusy(false);}
}
async function changePublished(p){if(busy)return;setBusy(true);try{const{error}=await db.from(ABIS_TABLE).update({published:!p.published,updated_at:new Date().toISOString()}).eq('id',p.id).select('id').single();if(error)throw error;if(editing?.id===p.id)$('published').checked=!p.published;await loadProducts();message(p.published?'Producto ocultado.':'Producto publicado.','success');}catch(error){message(nice(error),'error');}finally{setBusy(false);}}
function drawItems(){
 const query=$('adminSearch').value.trim().toLowerCase(),rows=items.filter(p=>(p.name+' '+p.category).toLowerCase().includes(query));
 $('countAll').textContent=items.length;$('countPublished').textContent=items.filter(p=>p.published).length;$('countOffers').textContent=items.filter(p=>p.on_offer).length;$('productList').replaceChildren();
 if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent=items.length?'No hay coincidencias.':'Todavía no hay productos. Añade tu primera prenda.';$('productList').append(p);return;}
 for(const p of rows){
  const row=document.createElement('article');row.className='product-row';const img=document.createElement('img');img.src=abisImageURL(db,p.image_path);img.alt=p.name;img.loading='lazy';
  const info=document.createElement('div'),title=document.createElement('h3'),price=document.createElement('p'),variants=document.createElement('p');title.textContent=p.name;
  price.textContent=p.category+(collectionItems.some(c=>c.id===p.catalog_id)?' · '+collectionItems.find(c=>c.id===p.catalog_id).name:'')+' · '+usd(p.price)+(p.on_offer?' → '+usd(p.offer_price):'');variants.textContent=[...(p.sizes||[]),...(p.numeric_sizes||[])].join(', ')+' · '+(p.colors||[]).join(', ');
  info.append(title,price,variants);for(const [text,style] of [[p.published?'Publicado':'Borrador',p.published?'live':''],...(p.on_offer?[['Oferta','offer']]:[])]){const tag=document.createElement('span');tag.className='tag '+style;tag.textContent=text;info.append(tag);}
  const actions=document.createElement('div');actions.className='row-actions';for(const [label,action,cls] of [['Editar',()=>editProduct(p),''],[p.published?'Ocultar':'Publicar',()=>changePublished(p),''],['Eliminar',()=>deleteProduct(p),'danger']]){const btn=document.createElement('button');btn.type='button';btn.className='ghost '+cls;btn.textContent=label;btn.disabled=busy;btn.addEventListener('click',action);actions.append(btn);}
  row.append(img,info,actions);$('productList').append(row);
 }
}
async function loadProducts(){
 if(!authorized)return;const result=[];const step=500;
 for(let start=0;;start+=step){const {data,error}=await db.from(ABIS_TABLE).select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+step-1);
  if(error){message('No se pudo leer el catálogo: '+nice(error),'error');return false;}result.push(...data);if(data.length<step)break;
 }
 items=result;drawItems();if(categoriesReady)drawCategories();if(typeof renderSaleProducts==='function')renderSaleProducts();return true;
}
$('adminSearch').addEventListener('input',drawItems);
$('reload').addEventListener('click',async()=>{if(busy)return;setBusy(true);try{await Promise.all([loadCollections(),loadCategories()]);if(await loadProducts())message('Catálogo actualizado.','success');}catch(error){message(nice(error),'error');}finally{setBusy(false);}});
function resetCollectionForm(){editingCollection=null;$('collectionForm').reset();$('collectionPublished').checked=true;$('cancelCollection').hidden=true;$('saveCollection').textContent='Crear catálogo';}
$('cancelCollection').addEventListener('click',resetCollectionForm);
function drawCollections(){
 const select=$('catalogSelect'),selectedId=select.value;
 select.replaceChildren(new Option('Sin catálogo',''),...collectionItems.map(c=>new Option(c.name+(c.published?'':' (oculto)'),c.id)));
 if(collectionItems.some(c=>c.id===selectedId))select.value=selectedId;
 $('collectionList').replaceChildren();
 if(!collectionItems.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No hay catálogos creados.';$('collectionList').append(empty);}
 for(const c of collectionItems){
  const row=document.createElement('div');row.className='collection-row';const info=document.createElement('div'),title=document.createElement('strong'),status=document.createElement('small');
  title.textContent=c.name;status.textContent=c.published?'Visible en tienda':'Oculto';info.append(title,status);
  const actions=document.createElement('div');actions.className='row-actions';
  const edit=document.createElement('button');edit.type='button';edit.className='ghost';edit.textContent='Editar';edit.disabled=busy;edit.onclick=()=>{if(busy)return;editingCollection=c;$('collectionName').value=c.name;$('collectionPublished').checked=c.published;$('saveCollection').textContent='Guardar cambios';$('cancelCollection').hidden=false;$('collectionName').focus();};
  const remove=document.createElement('button');remove.type='button';remove.className='ghost danger';remove.textContent='Eliminar';remove.disabled=busy;remove.onclick=()=>deleteCollection(c);actions.append(edit,remove);row.append(info,actions);$('collectionList').append(row);
 }
}
async function loadCollections(){
 if(!authorized)return false;
 const rows=[];for(let start=0;;start+=500){const {data,error}=await db.from('abis_catalogs').select('id,name,published').order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+499);
  if(error){catalogsReady=false;$('saveCollection').disabled=true;$('collectionName').disabled=true;$('collectionPublished').disabled=true;$('catalogSelect').disabled=true;message('Para activar los catálogos, ejecuta supabase-catalogos.sql en Supabase.','error','collectionMessage');return false;}rows.push(...data);if(data.length<500)break;}
 catalogsReady=true;$('saveCollection').disabled=busy;$('collectionName').disabled=false;$('collectionPublished').disabled=false;$('catalogSelect').disabled=false;collectionItems=rows;drawCollections();drawItems();message('','info','collectionMessage');return true;
}
$('collectionForm').addEventListener('submit',async e=>{e.preventDefault();if(busy||!authorized||!catalogsReady)return;const name=$('collectionName').value.trim();if(!name)return;setBusy(true);try{
 const payload={name,published:$('collectionPublished').checked};
 const result=editingCollection?await db.from('abis_catalogs').update(payload).eq('id',editingCollection.id).select('id').single():await db.from('abis_catalogs').insert(payload).select('id').single();
 if(result.error)throw result.error;resetCollectionForm();await loadCollections();message('Catálogo guardado. Puedes asignarle productos.','success','collectionMessage');
 }catch(error){message(nice(error),'error','collectionMessage');}finally{setBusy(false);}
});
async function deleteCollection(c){if(busy||!catalogsReady||!confirm('¿Eliminar el catálogo "'+c.name+'"? Sus productos se conservarán.'))return;setBusy(true);try{
 const {error}=await db.from('abis_catalogs').delete().eq('id',c.id).select('id').single();if(error)throw error;if(editingCollection?.id===c.id)resetCollectionForm();await loadCollections();await loadProducts();message('Catálogo eliminado. Sus productos se conservaron.','success','collectionMessage');
 }catch(error){message(nice(error),'error','collectionMessage');}finally{setBusy(false);}
}

function resetCategoryForm(){editingCategory=null;$('categoryForm').reset();$('cancelCategory').hidden=true;$('saveCategory').textContent='Crear categoría';}
$('cancelCategory').addEventListener('click',resetCategoryForm);
function drawCategories(){
 const select=$('category'),chosen=select.value;select.replaceChildren();
 const blank=new Option('Seleccionar categoría','');blank.disabled=true;select.append(blank,...categoryItems.map(name=>new Option(name,name)));
 select.value=categoryItems.includes(chosen)?chosen:'';
 const list=$('categoryList');list.replaceChildren();
 if(!categoryItems.length){const p=document.createElement('p');p.className='empty';p.textContent='Crea tu primera categoría.';list.append(p);}
 for(const name of categoryItems){
  const row=document.createElement('div');row.className='collection-row';const info=document.createElement('div'),title=document.createElement('strong'),count=document.createElement('small');
  title.textContent=name;const n=items.filter(p=>p.category===name).length;count.textContent=n+(n===1?' producto':' productos');info.append(title,count);
  const actions=document.createElement('div');actions.className='row-actions';
  const edit=document.createElement('button');edit.type='button';edit.className='ghost';edit.textContent='Editar';edit.disabled=busy||!categoriesReady;edit.onclick=()=>{if(busy||!categoriesReady)return;editingCategory=name;$('categoryName').value=name;$('saveCategory').textContent='Guardar cambios';$('cancelCategory').hidden=false;$('categoryName').focus();};
  const remove=document.createElement('button');remove.type='button';remove.className='ghost danger';remove.textContent='Eliminar';remove.disabled=busy||!categoriesReady;remove.onclick=()=>deleteCategory(name);actions.append(edit,remove);row.append(info,actions);list.append(row);
 }
}
async function loadCategories(){
 if(!authorized)return false;
 const rows=[];for(let start=0;;start+=500){const {data,error}=await db.from('abis_categories').select('name').order('created_at',{ascending:true}).order('name',{ascending:true}).range(start,start+499);
  if(error){categoriesReady=false;$('categoryName').disabled=true;$('saveCategory').disabled=true;message('Para administrar categorías, ejecuta supabase-categorias.sql en Supabase.','error','categoryMessage');drawCategories();return false;}rows.push(...data.map(x=>x.name));if(data.length<500)break;}
 categoryItems=rows;categoriesReady=true;$('categoryName').disabled=false;$('saveCategory').disabled=busy;drawCategories();message('','info','categoryMessage');return true;
}
$('categoryForm').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!authorized||!categoriesReady)return;
 const name=$('categoryName').value.trim(),previous=editingCategory,selected=$('category').value;
 if(!name||name.length>80||name.toLowerCase()==='todo'){message('Ingresa un nombre de categoría válido.','error','categoryMessage');return;}
 if(categoryItems.some(x=>x.toLowerCase()===name.toLowerCase()&&x!==previous)){message('Ya existe esa categoría.','error','categoryMessage');return;}
 setBusy(true);try{
 const result=previous?await db.from('abis_categories').update({name}).eq('name',previous).select('name').single():await db.from('abis_categories').insert({name}).select('name').single();
 if(result.error)throw result.error;resetCategoryForm();await loadCategories();await loadProducts();
 if(previous&&selected===previous)$('category').value=name;
 message('Categoría guardada.','success','categoryMessage');
 }catch(error){message(nice(error),'error','categoryMessage');}finally{setBusy(false);}
});
async function deleteCategory(name){
 if(busy||!categoriesReady)return;
 if(items.some(p=>p.category===name)){message('Reasigna los productos de esta categoría antes de eliminarla.','error','categoryMessage');return;}
 if(!confirm('¿Eliminar la categoría "'+name+'"?'))return;
 setBusy(true);try{const {error}=await db.from('abis_categories').delete().eq('name',name).select('name').single();if(error)throw error;if(editingCategory===name)resetCategoryForm();await loadCategories();message('Categoría eliminada.','success','categoryMessage');}catch(error){message(error.code==='23503'?'Reasigna primero los productos de esta categoría.':nice(error),'error','categoryMessage');}finally{setBusy(false);}
}
(async()=>{
 try{db=createAbisClient(true);const {data,error}=await db.auth.getSession();if(error)throw error;if(data.session){try{await enterDashboard();}catch(error){await db.auth.signOut();showAuth();message(nice(error),'error','loginStatus');}}else showAuth();
 db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')showAuth();});
 }catch(error){showAuth();message(nice(error),'error','loginStatus');}
})();
