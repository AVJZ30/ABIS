'use strict';
const siteEl=id=>document.getElementById(id);
let siteStored=null,siteDraft=null,siteReady=false,siteBusy=false,siteVersion=0;
function siteStatus(text,type='info'){message(text,type,'siteStatus');}
function resetSiteSettings(){siteVersion++;discardDraft(siteDraft);siteStored=null;siteDraft=null;siteReady=false;siteBusy=false;siteEl('heroFile').value='';siteEl('shippingDetails').value='';renderSiteDraft();}
function renderSiteDraft(){
 const host=siteEl('sitePreview');host.replaceChildren();
 if(siteDraft){const el=document.createElement(siteDraft.type==='video'?'video':'img');el.src=siteDraft.url||abisSiteMediaURL(db,siteDraft.path);if(siteDraft.type==='video'){el.controls=true;el.muted=true;el.playsInline=true;el.preload='metadata';}else el.alt='Vista previa del fondo';host.append(el);}
 else{const p=document.createElement('p');p.textContent='Sin archivo personalizado. La tienda usará los archivos de la carpeta fondos o fotos del catálogo.';host.append(p);}
 siteEl('heroEdit').hidden=siteDraft?.type!=='image';siteEl('heroRemove').hidden=!siteDraft;siteEl('siteFields').disabled=!siteReady||siteBusy;siteEl('heroFile').disabled=siteBusy;
}
async function loadSiteSettings(){
 resetSiteSettings();const version=siteVersion;
 try{const{data,error}=await db.from('abis_site_settings').select('hero_type,hero_path,shipping_details').eq('id',1).single();if(version!==siteVersion)return;if(error)throw error;siteStored=data;siteDraft=data.hero_path?{site:true,type:data.hero_type,path:data.hero_path}:null;siteEl('shippingDetails').value=data.shipping_details;siteReady=true;siteStatus('');}
 catch(error){if(version===siteVersion)siteStatus('Para activar esta sección, ejecuta supabase-portada-envios.sql. '+nice(error),'error');}
 finally{if(version===siteVersion)renderSiteDraft();}
}
siteEl('heroFile').addEventListener('change',async()=>{
 const file=siteEl('heroFile').files[0];siteEl('heroFile').value='';if(!file||siteBusy||!siteReady)return;
 const version=siteVersion;siteBusy=true;renderSiteDraft();siteStatus('Preparando archivo…');
 try{let next;if(file.type.startsWith('video/')||/\.(mp4|webm)$/i.test(file.name)){const ext=/\.mp4$/i.test(file.name)?'mp4':/\.webm$/i.test(file.name)?'webm':null,mime=ext==='mp4'?'video/mp4':'video/webm';if(!ext||!file.size||file.size>20*1024*1024||(file.type&&file.type!==mime))throw Error('Selecciona un video MP4 o WebM de hasta 20 MB.');next={site:true,type:'video',file,ext,mime};}else{next={site:true,type:'image',file,blob:await convertWebP(file),ext:'webp',mime:'image/webp'};}
 if(version!==siteVersion)return;discardDraft(siteDraft);next.url=URL.createObjectURL(next.blob||next.file);siteDraft=next;siteStatus('Archivo listo. Guarda los cambios para publicar.');
 }catch(error){if(version===siteVersion)siteStatus(nice(error),'error');}
 finally{if(version===siteVersion){siteBusy=false;renderSiteDraft();}}
 if(version===siteVersion&&siteDraft?.file===file&&siteDraft.type==='image')openCrop(siteDraft);
});
siteEl('heroEdit').onclick=()=>{if(siteDraft?.type==='image'&&!siteBusy)openCrop(siteDraft);};
siteEl('heroRemove').onclick=()=>{discardDraft(siteDraft);siteDraft=null;renderSiteDraft();siteStatus('Guarda los cambios para retirar el archivo.');};
siteEl('siteForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!authorized||!siteReady||siteBusy||busy||mediaEl('cropDialog').open)return;
 const version=siteVersion;let uploaded=null,committed=false;siteBusy=true;renderSiteDraft();siteStatus('Guardando cambios…');siteEl('logout').disabled=true;
 try{let path=siteDraft?.path||null;if(siteDraft?.blob||siteDraft?.file){const ext=siteDraft.type==='image'?'webp':siteDraft.ext,mime=siteDraft.type==='image'?'image/webp':siteDraft.mime;path='hero/'+crypto.randomUUID()+'.'+ext;const{error}=await db.storage.from(ABIS_SITE_BUCKET).upload(path,siteDraft.blob||siteDraft.file,{contentType:mime,cacheControl:'31536000',upsert:false});if(error)throw error;uploaded=path;}
 const values={hero_type:siteDraft?.type||null,hero_path:path,shipping_details:siteEl('shippingDetails').value.trim()||ABIS_SHIPPING_DEFAULT};
 const{data,error}=await db.from('abis_site_settings').update(values).eq('id',1).select('hero_type,hero_path,shipping_details').single();if(error)throw error;committed=true;
 if(version!==siteVersion)return;siteStored=data;discardDraft(siteDraft);siteDraft=path?{site:true,type:data.hero_type,path}:null;siteEl('shippingDetails').value=data.shipping_details;siteStatus('Cambios publicados.','success');
 // Keep earlier backgrounds in storage to avoid deleting a file another session may still be displaying.
 }catch(error){if(uploaded&&!committed)await db.storage.from(ABIS_SITE_BUCKET).remove([uploaded]).catch(()=>{});if(version===siteVersion)siteStatus(nice(error),'error');}
 finally{if(version===siteVersion){siteBusy=false;siteEl('logout').disabled=false;renderSiteDraft();}}
});
