'use strict';
const mediaEl=id=>document.getElementById(id);
let photoDraft=[],videoDraft=[],mediaSchemaReady=false,mediaProcessing=false,mediaGeneration=0;
let cropImage=null,cropTarget=null,cropTurn=0,cropVersion=0,cropApplying=false;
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
function resetMediaDraft(){mediaGeneration++;mediaProcessing=false;photoDraft.forEach(discardDraft);videoDraft.forEach(discardDraft);photoDraft=[];videoDraft=[];mediaEl('imageInput').value='';mediaEl('videoInput').value='';mediaEl('tiktokInput').value='';if(mediaEl('cropDialog').open)mediaEl('cropDialog').close();renderMediaDraft();}
function loadMediaDraft(p){resetMediaDraft();photoDraft=[p.image_path,...(p.extra_image_paths||[])].filter(Boolean).map(path=>({path}));videoDraft=(p.video_paths||[]).map(path=>({path}));mediaEl('tiktokInput').value=p.tiktok_id?'https://www.tiktok.com/player/v1/'+p.tiktok_id:'';renderMediaDraft();}
async function checkMediaSchema(){
 const {error}=await db.from(ABIS_TABLE).select('extra_image_paths,video_paths,tiktok_id').limit(1);
 mediaSchemaReady=!error;renderMediaDraft();
}
function mediaButton(label,fn,cls='ghost'){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.disabled=busy||mediaProcessing;b.onclick=fn;return b;}
function renderMediaDraft(){
 const photos=mediaEl('photoGallery'),videos=mediaEl('videoGallery');photos.replaceChildren();videos.replaceChildren();
 for(const [i,d] of photoDraft.entries()){
  const card=document.createElement('div');card.className='media-card';const img=document.createElement('img');img.src=d.url||abisImageURL(db,d.path);img.alt='Foto '+(i+1);card.append(img);
  const caption=document.createElement('small');caption.textContent=i===0?'Portada':'Foto '+(i+1);card.append(caption);
  const actions=document.createElement('div');actions.className='media-actions';actions.append(mediaButton('Editar',()=>openCrop(d)));
  if(i>0)actions.append(mediaButton('Portada',()=>{photoDraft.splice(i,1);photoDraft.unshift(d);renderMediaDraft();}));
  actions.append(mediaButton('Quitar',()=>{photoDraft.splice(i,1);discardDraft(d);renderMediaDraft();}));card.append(actions);photos.append(card);
 }
 for(const [i,d] of videoDraft.entries()){
  const card=document.createElement('div');card.className='media-card';const video=document.createElement('video');video.src=d.url||abisVideoURL(db,d.path);video.controls=true;video.playsInline=true;video.preload='metadata';card.append(video);
  const caption=document.createElement('small');caption.textContent='Video '+(i+1);card.append(caption);card.append(mediaButton('Quitar',()=>{videoDraft.splice(i,1);discardDraft(d);renderMediaDraft();}));videos.append(card);
 }
 mediaEl('imageInput').disabled=busy||mediaProcessing||photoDraft.length>=(mediaSchemaReady?8:1);
 mediaEl('videoInput').disabled=busy||!mediaSchemaReady||videoDraft.length>=2;
 mediaEl('tiktokInput').disabled=busy||!mediaSchemaReady;
 if(!mediaProcessing)mediaNote(mediaSchemaReady?'Hasta 8 fotos en WebP. La primera es la portada.':'Para añadir varias fotos, videos o TikTok, ejecuta supabase-multimedia.sql.');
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
mediaEl('videoInput').addEventListener('change',()=>{
 const files=[...mediaEl('videoInput').files];mediaEl('videoInput').value='';if(busy||!mediaSchemaReady||!files.length)return;
 if(videoDraft.length+files.length>2){message('Máximo 2 videos por producto.','error');return;}
 for(const file of files){
  const ext=/\.mp4$/i.test(file.name)?'mp4':/\.webm$/i.test(file.name)?'webm':null,mime=ext==='mp4'?'video/mp4':'video/webm';
  if(!ext||!file.size||file.size>20*1024*1024||(file.type&&file.type!==mime)){message(file.name+': selecciona MP4 o WebM de hasta 20 MB.','error');continue;}
  videoDraft.push({file,ext,mime,url:URL.createObjectURL(file)});
 }renderMediaDraft();
});
function releaseCrop(){if(cropImage&&typeof cropImage.close==='function')cropImage.close();cropImage=null;cropTarget=null;cropVersion++;cropApplying=false;}
function resetCropControls(){cropTurn=0;mediaEl('cropRatio').value='original';for(const [id,value] of [['cropZoom',1],['cropBrightness',1],['cropX',0],['cropY',0]])mediaEl(id).value=value;}
async function openCrop(target){
 if(busy||mediaProcessing||cropApplying)return;releaseCrop();const version=++cropVersion;cropTarget=target;resetCropControls();mediaEl('cropStatus').textContent='Cargando imagen…';
 mediaEl('cropApply').disabled=true;if(!mediaEl('cropDialog').open)mediaEl('cropDialog').showModal();
 try{let file=target.file||target.blob;if(!file){const response=await fetch(abisImageURL(db,target.path));if(!response.ok)throw Error('No se pudo recuperar la imagen.');file=await response.blob();}
 const image=await decodeImage(file);if(version!==cropVersion){image.close?.();return;}cropImage=image;drawCropPreview();mediaEl('cropStatus').textContent='';mediaEl('cropApply').disabled=false;
 }catch(error){if(version===cropVersion)mediaEl('cropStatus').textContent=nice(error);}
}
function paintCrop(canvas,maxSide){
 const image=cropImage;if(!image)throw Error('Selecciona una imagen.');
 const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
 if(!w||!h||w*h>80_000_000)throw Error('Imagen no válida.');
 const rw=cropTurn%2?h:w,rh=cropTurn%2?w:h;
 const ratio=mediaEl('cropRatio').value==='original'?rw/rh:Number(mediaEl('cropRatio').value);
 const baseW=Math.min(rw,rh*ratio),baseH=baseW/ratio,scale=Math.min(1,maxSide/Math.max(baseW,baseH));
 canvas.width=Math.max(1,Math.round(baseW*scale));canvas.height=Math.max(1,Math.round(baseH*scale));
 const ctx=canvas.getContext('2d');const zoom=Number(mediaEl('cropZoom').value);
 const cover=Math.max(canvas.width/rw,canvas.height/rh)*zoom;
 const dx=Math.max(0,(rw*cover-canvas.width)/2)*Number(mediaEl('cropX').value),dy=Math.max(0,(rh*cover-canvas.height)/2)*Number(mediaEl('cropY').value);
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.save();ctx.translate(canvas.width/2+dx,canvas.height/2+dy);ctx.rotate(cropTurn*Math.PI/2);ctx.scale(cover,cover);ctx.filter='brightness('+Number(mediaEl('cropBrightness').value)+')';ctx.drawImage(image,-w/2,-h/2,w,h);ctx.restore();
 return canvas;
}
function drawCropPreview(){if(cropImage)paintCrop(mediaEl('cropCanvas'),650);}
for(const id of ['cropRatio','cropZoom','cropBrightness','cropX','cropY'])mediaEl(id).addEventListener('input',drawCropPreview);
mediaEl('cropRotate').onclick=()=>{cropTurn=(cropTurn+1)%4;drawCropPreview();};
mediaEl('cropReset').onclick=()=>{resetCropControls();drawCropPreview();};
mediaEl('cropCancel').onclick=()=>mediaEl('cropDialog').close();
mediaEl('cropDialog').addEventListener('close',releaseCrop);
let cropDrag=null;
mediaEl('cropCanvas').addEventListener('pointerdown',e=>{if(!cropImage)return;cropDrag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:Number(mediaEl('cropX').value),sy:Number(mediaEl('cropY').value)};e.currentTarget.setPointerCapture(e.pointerId);});
mediaEl('cropCanvas').addEventListener('pointermove',e=>{if(!cropDrag||cropDrag.id!==e.pointerId)return;const rect=e.currentTarget.getBoundingClientRect();mediaEl('cropX').value=Math.max(-1,Math.min(1,cropDrag.sx+2*(e.clientX-cropDrag.x)/rect.width));mediaEl('cropY').value=Math.max(-1,Math.min(1,cropDrag.sy+2*(e.clientY-cropDrag.y)/rect.height));drawCropPreview();});
for(const e of ['pointerup','pointercancel','lostpointercapture'])mediaEl('cropCanvas').addEventListener(e,()=>cropDrag=null);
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
 const rawTikTok=mediaEl('tiktokInput').value.trim(),tiktokId=abisTikTokId(rawTikTok);
 if(rawTikTok&&!tiktokId)throw Error('Pega el enlace completo de un video de TikTok o su ID numérico (no un enlace corto).');
 if(!mediaSchemaReady&&(photoDraft.length>1||videoDraft.length||tiktokId))throw Error('Ejecuta supabase-multimedia.sql para habilitar la galería.');
 const imagePaths=[],videoPaths=[];
 for(const [i,d] of photoDraft.entries()){
  if(!d.blob){imagePaths.push(d.path);continue;}
  message('Subiendo fotografía '+(i+1)+' de '+photoDraft.length+'…');
  const path='products/'+id+'/'+crypto.randomUUID()+'.webp';
  const {error}=await db.storage.from(ABIS_BUCKET).upload(path,d.blob,{contentType:'image/webp',cacheControl:'31536000',upsert:false});if(error)throw error;
  uploaded.push({bucket:ABIS_BUCKET,path});imagePaths.push(path);
 }
 for(const [i,d] of videoDraft.entries()){
  if(!d.file){videoPaths.push(d.path);continue;}
  message('Subiendo video '+(i+1)+' de '+videoDraft.length+'…');
  const path='videos/'+id+'/'+crypto.randomUUID()+'.'+d.ext;
  const {error}=await db.storage.from(ABIS_VIDEO_BUCKET).upload(path,d.file,{contentType:d.mime,cacheControl:'31536000',upsert:false});if(error)throw error;
  uploaded.push({bucket:ABIS_VIDEO_BUCKET,path});videoPaths.push(path);
 }
 return {image_path:imagePaths[0],...(mediaSchemaReady?{extra_image_paths:imagePaths.slice(1),video_paths:videoPaths,tiktok_id:tiktokId}: {})};
}
