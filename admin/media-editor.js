'use strict';
const mediaEl=id=>document.getElementById(id);
let photoDraft=[],mediaSchemaReady=false,mediaProcessing=false,mediaGeneration=0;
let cropImage=null,cropTarget=null,cropVersion=0,cropApplying=false;
const LETTER_OPTIONS=['XS','S','M','L','XL','XXL','XXXL'];
const NUMBER_OPTIONS=[...Array.from({length:11},(_,i)=>2+i*2),...Array.from({length:25},(_,i)=>24+i),50,52,54,56];
function checkedSizes(id){return [...mediaEl(id).querySelectorAll('input:checked')].map(x=>x.value);}
function makeSizeOptions(id,options,selected=[]){
 const host=mediaEl(id);host.replaceChildren();for(const size of new Set([...options,...selected].map(String))){const label=document.createElement('label');label.className='size-choice';const input=document.createElement('input');input.type='checkbox';input.value=size;input.checked=selected.map(String).includes(size);const span=document.createElement('span');span.textContent=size;label.append(input,span);host.append(label);}
}
function sizeMode(){const c=mediaEl('category').value.toLowerCase();return /\b(jeans?|denim|pantal[oó]n(?:es)?)\b/i.test(c)?'number':/\b(blusas?|camisas?|tops?|camisetas?)\b/i.test(c)?'letter':'both';}
function refreshSizeMode(){const mode=sizeMode();mediaEl('letterSizeField').hidden=mode==='number';mediaEl('numberSizeField').hidden=mode==='letter';}
function resetSizes(p){makeSizeOptions('letterSizes',LETTER_OPTIONS,p?.sizes||[]);makeSizeOptions('numberSizes',NUMBER_OPTIONS,p?.numeric_sizes||[]);refreshSizeMode();}
function getSizeValues(){const mode=sizeMode();return{sizes:mode==='number'?[]:checkedSizes('letterSizes'),numeric_sizes:mode==='letter'?[]:checkedSizes('numberSizes').map(Number)};}
mediaEl('category').addEventListener('change',refreshSizeMode);
function mediaNote(text){mediaEl('imageStatus').textContent=text;}
function discardDraft(d){if(d?.url)URL.revokeObjectURL(d.url);}
function resetMediaDraft(){mediaGeneration++;mediaProcessing=false;photoDraft.forEach(discardDraft);photoDraft=[];mediaEl('imageInput').value='';if(mediaEl('cropDialog').open)mediaEl('cropDialog').close();renderMediaDraft();}
function loadMediaDraft(p){resetMediaDraft();photoDraft=[p.image_path,...(p.extra_image_paths||[])].filter(Boolean).map(path=>({path}));renderMediaDraft();}
async function checkMediaSchema(){
 const {error}=await db.from(ABIS_TABLE).select('extra_image_paths').limit(1);
 mediaSchemaReady=!error;renderMediaDraft();
}
function mediaButton(label,fn,cls='ghost'){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.disabled=busy||mediaProcessing;b.onclick=fn;return b;}
function renderMediaDraft(){
 const photos=mediaEl('photoGallery');photos.replaceChildren();
 for(const [i,d] of photoDraft.entries()){
  const card=document.createElement('div');card.className='media-card';const img=document.createElement('img');img.src=d.url||abisImageURL(db,d.path);img.alt='Foto '+(i+1);card.append(img);
  const caption=document.createElement('small');caption.textContent=i===0?'Portada':'Foto '+(i+1);card.append(caption);
  const actions=document.createElement('div');actions.className='media-actions';actions.append(mediaButton('Editar',()=>openCrop(d)));
  if(i>0)actions.append(mediaButton('Portada',()=>{photoDraft.splice(i,1);photoDraft.unshift(d);renderMediaDraft();}));
  actions.append(mediaButton('Quitar',()=>{photoDraft.splice(i,1);discardDraft(d);renderMediaDraft();}));card.append(actions);photos.append(card);
 }
 mediaEl('imageInput').disabled=busy||mediaProcessing||photoDraft.length>=(mediaSchemaReady?8:1);
 if(!mediaProcessing)mediaNote(mediaSchemaReady?'Hasta 8 fotos en WebP. La primera es la portada.':'Para añadir varias fotos, ejecuta supabase-multimedia.sql.');
}
mediaEl('imageInput').addEventListener('change',async()=>{
 const files=[...mediaEl('imageInput').files];mediaEl('imageInput').value='';if(!files.length||busy||mediaProcessing)return;
 const room=(mediaSchemaReady?8:1)-photoDraft.length,generation=mediaGeneration;
 if(files.length>room){mediaNote('Solo puedes añadir '+room+' foto(s) más.');return;}
 mediaProcessing=true;renderMediaDraft();mediaNote('Optimizando fotografías…');let first=null,errors=[];
 for(const file of files){
  try{const blob=await convertWebP(file);if(generation!==mediaGeneration)return;const draft={file,blob,url:URL.createObjectURL(blob)};photoDraft.push(draft);first ||= draft;}
  catch(error){errors.push(file.name+': '+nice(error));}
 }
 if(generation!==mediaGeneration)return;mediaProcessing=false;renderMediaDraft();
 if(errors.length)mediaNote(errors.join(' · '));else if(first)mediaNote('Fotografías listas. Puedes recortar o editar antes de guardar.');
 if(first)openCrop(first);
});
let cropRect={x:0,y:0,w:1,h:1},cropDrag=null;
function releaseCrop(){cropImage?.close?.();cropImage=null;cropTarget=null;cropVersion++;cropApplying=false;cropDrag=null;}
async function openCrop(target){
 if(busy||mediaProcessing||cropApplying)return;releaseCrop();const version=++cropVersion;cropTarget=target;cropRect={x:0,y:0,w:1,h:1};mediaEl('cropStatus').textContent='Cargando imagen…';mediaEl('cropApply').disabled=true;if(!mediaEl('cropDialog').open)mediaEl('cropDialog').showModal();
 try{let file=target.blob||target.file;if(!file){const response=await fetch(abisImageURL(db,target.path));if(!response.ok)throw Error('No se pudo recuperar la imagen.');file=await response.blob();}
 const image=await decodeImage(file);if(version!==cropVersion){image.close?.();return;}cropImage=image;drawCropPreview(true);mediaEl('cropStatus').textContent='';mediaEl('cropApply').disabled=false;
 }catch(error){if(version===cropVersion)mediaEl('cropStatus').textContent=nice(error);}
}
function paintCrop(canvas,maxSide){
 const image=cropImage,w=image.naturalWidth||image.width,h=image.naturalHeight||image.height,r=cropRect;
 const sw=r.w*w,sh=r.h*h,scale=Math.min(1,maxSide/Math.max(sw,sh));canvas.width=Math.max(1,Math.round(sw*scale));canvas.height=Math.max(1,Math.round(sh*scale));canvas.getContext('2d').drawImage(image,r.x*w,r.y*h,sw,sh,0,0,canvas.width,canvas.height);return canvas;
}
function drawCropPreview(init=false){
 if(!cropImage)return;const c=mediaEl('cropCanvas'),w=cropImage.naturalWidth||cropImage.width,h=cropImage.naturalHeight||cropImage.height;
 if(init){const scale=Math.min(1,900/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));}
 const ctx=c.getContext('2d'),x=cropRect.x*c.width,y=cropRect.y*c.height,cw=cropRect.w*c.width,ch=cropRect.h*c.height;
 ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(cropImage,0,0,c.width,c.height);ctx.fillStyle='rgba(0,0,0,.57)';ctx.fillRect(0,0,c.width,y);ctx.fillRect(0,y+ch,c.width,c.height-y-ch);ctx.fillRect(0,y,x,ch);ctx.fillRect(x+cw,y,c.width-x-cw,ch);
 const screen=c.getBoundingClientRect(),unit=c.width/Math.max(1,screen.width);
 // Double contrasting outline so the selection remains visible on white and dark images.
 const inset=2.5*unit,l=Math.max(inset,x),t=Math.max(inset,y),r=Math.min(c.width-inset,x+cw),b=Math.min(c.height-inset,y+ch);
 ctx.save();ctx.lineJoin='round';ctx.strokeStyle='#231b16';ctx.lineWidth=5*unit;ctx.strokeRect(l,t,Math.max(0,r-l),Math.max(0,b-t));ctx.strokeStyle='#fff';ctx.lineWidth=2*unit;ctx.strokeRect(l,t,Math.max(0,r-l),Math.max(0,b-t));
 for(let i=1;i<3;i++){ctx.beginPath();ctx.moveTo(x+cw*i/3,y);ctx.lineTo(x+cw*i/3,y+ch);ctx.moveTo(x,y+ch*i/3);ctx.lineTo(x+cw,y+ch*i/3);ctx.strokeStyle='#211a16b3';ctx.lineWidth=2.4*unit;ctx.stroke();ctx.strokeStyle='#ffffffdd';ctx.lineWidth=unit;ctx.stroke();}
 const k=13*unit;for(const a of [0,.5,1])for(const b of [0,.5,1])if(a!==.5||b!==.5){const hx=Math.max(inset,Math.min(c.width-k-inset,x+cw*a-k/2)),hy=Math.max(inset,Math.min(c.height-k-inset,y+ch*b-k/2));ctx.fillStyle='#fff';ctx.strokeStyle='#211a16';ctx.lineWidth=2.4*unit;ctx.fillRect(hx,hy,k,k);ctx.strokeRect(hx,hy,k,k);}
 ctx.restore();
}
const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
function cropPoint(e){const r=e.currentTarget.getBoundingClientRect();return {x:limit((e.clientX-r.left)/r.width,0,1),y:limit((e.clientY-r.top)/r.height,0,1),tx:18/r.width,ty:18/r.height};}
function cropHit(p){const r=cropRect,inside=p.x>=r.x-p.tx&&p.x<=r.x+r.w+p.tx&&p.y>=r.y-p.ty&&p.y<=r.y+r.h+p.ty;if(!inside)return 'new';const h=Math.abs(p.x-r.x)<p.tx?'l':Math.abs(p.x-r.x-r.w)<p.tx?'r':'',v=Math.abs(p.y-r.y)<p.ty?'t':Math.abs(p.y-r.y-r.h)<p.ty?'b':'';return h+v||'move';}
mediaEl('cropCanvas').addEventListener('pointerdown',e=>{if(!cropImage||cropApplying||cropDrag)return;e.preventDefault();const p=cropPoint(e);cropDrag={id:e.pointerId,p,r:{...cropRect},mode:cropHit(p)};e.currentTarget.setPointerCapture(e.pointerId);});
mediaEl('cropCanvas').addEventListener('pointermove',e=>{
 if(!cropImage)return;const p=cropPoint(e);if(!cropDrag){const m=cropHit(p);e.currentTarget.style.cursor=({l:'ew-resize',r:'ew-resize',t:'ns-resize',b:'ns-resize',lt:'nwse-resize',rb:'nwse-resize',lb:'nesw-resize',rt:'nesw-resize',move:'move',new:'crosshair'})[m];return;}
 if(cropDrag.id!==e.pointerId)return;const {r,mode,p:start}=cropDrag,dx=p.x-start.x,dy=p.y-start.y,min=.025;
 if(mode==='move')cropRect={...r,x:limit(r.x+dx,0,1-r.w),y:limit(r.y+dy,0,1-r.h)};
 else if(mode==='new'){const l=limit(Math.min(start.x,p.x),0,1-min),t=limit(Math.min(start.y,p.y),0,1-min);cropRect={x:l,y:t,w:limit(Math.abs(dx),min,1-l),h:limit(Math.abs(dy),min,1-t)};}
 else{let l=r.x,t=r.y,right=r.x+r.w,bottom=r.y+r.h;if(mode.includes('l'))l=limit(r.x+dx,0,right-min);if(mode.includes('r'))right=limit(right+dx,l+min,1);if(mode.includes('t'))t=limit(r.y+dy,0,bottom-min);if(mode.includes('b'))bottom=limit(bottom+dy,t+min,1);cropRect={x:l,y:t,w:right-l,h:bottom-t};}drawCropPreview();
});
for(const e of ['pointerup','pointercancel','lostpointercapture'])mediaEl('cropCanvas').addEventListener(e,()=>cropDrag=null);
mediaEl('cropCancel').onclick=()=>mediaEl('cropDialog').close();
mediaEl('cropDialog').addEventListener('close',releaseCrop);
mediaEl('cropApply').onclick=async()=>{
 if(!cropImage||!cropTarget||cropApplying)return;cropApplying=true;mediaEl('cropApply').disabled=true;mediaEl('cropStatus').textContent='Guardando recorte WebP…';
 const version=cropVersion,target=cropTarget,canvas=document.createElement('canvas');
 try{let max=1800,quality=.85,blob;
 for(let i=0;i<6;i++){paintCrop(canvas,max);blob=await canvasBlob(canvas,quality);if(version!==cropVersion)return;if(blob.type!=='image/webp')throw Error('El navegador no admite la conversión WebP.');if(blob.size<=MAX_OUTPUT)break;max=Math.floor(max*.8);quality=Math.max(.60,quality-.07);}
 if(!blob||blob.size>MAX_OUTPUT)throw Error('No se pudo reducir el recorte a 2 MB.');
 const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());if(String.fromCharCode(...head.slice(0,4))!=='RIFF'||String.fromCharCode(...head.slice(8,12))!=='WEBP')throw Error('El archivo generado no es WebP válido.');
 if(version!==cropVersion)return;discardDraft(target);target.blob=blob;target.url=URL.createObjectURL(blob);mediaEl('cropDialog').close();renderMediaDraft();mediaNote('Recorte aplicado. La foto se guardará como WebP.');
 }catch(error){if(version===cropVersion){mediaEl('cropStatus').textContent=nice(error);mediaEl('cropApply').disabled=false;}}
 finally{canvas.width=1;canvas.height=1;cropApplying=false;}
};
function existingMedia(p){return p?[{bucket:ABIS_BUCKET,path:p.image_path},...(p.extra_image_paths||[]).map(path=>({bucket:ABIS_BUCKET,path})),...(p.video_paths||[]).map(path=>({bucket:ABIS_VIDEO_BUCKET,path}))].filter(x=>x.path):[];}
async function removeMediaList(files){let failed=false;for(const {bucket,path} of files){try{const {error}=await db.storage.from(bucket).remove([path]);if(error)failed=true;}catch{failed=true;}}return failed;}
async function uploadMediaDraft(id,uploaded){
 if(mediaProcessing||mediaEl('cropDialog').open)throw Error('Termina la edición de las imágenes primero.');
 if(!photoDraft.length)throw Error('Añade al menos una foto.');
 if(!mediaSchemaReady&&photoDraft.length>1)throw Error('Ejecuta supabase-multimedia.sql para habilitar la galería.');
 const imagePaths=[];
 for(const [i,d] of photoDraft.entries()){
  if(!d.blob){imagePaths.push(d.path);continue;}
  message('Subiendo fotografía '+(i+1)+' de '+photoDraft.length+'…');
  const path='products/'+id+'/'+crypto.randomUUID()+'.webp';
  const {error}=await db.storage.from(ABIS_BUCKET).upload(path,d.blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false});if(error)throw error;
  uploaded.push({bucket:ABIS_BUCKET,path});imagePaths.push(path);
 }
 return {image_path:imagePaths[0],...(mediaSchemaReady?{extra_image_paths:imagePaths.slice(1)}:{})};
}
