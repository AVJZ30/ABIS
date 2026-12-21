'use strict';
// La clave publishable está diseñada para clientes públicos; RLS protege las escrituras.
const ABIS_SUPABASE_URL = 'https://techembzzndshugrkrzw.supabase.co';
const ABIS_SUPABASE_KEY = 'sb_publishable_qrzqpv4QprlEAzDfxfotKA_i1Csx2CU';
const ABIS_BUCKET = 'abis-product-images';
const ABIS_TABLE = 'abis_products';
function createAbisClient(admin = false) {
  if (!window.supabase?.createClient) throw new Error('No se pudo cargar la conexión. Verifica tu internet y vuelve a intentar.');
  return window.supabase.createClient(ABIS_SUPABASE_URL, ABIS_SUPABASE_KEY, {
    auth: { persistSession: admin, autoRefreshToken: admin, detectSessionInUrl: false, storageKey: admin ? 'abis-denim-admin-auth' : 'abis-denim-public-auth' }
  });
}
function abisImageURL(client, path) {
  if (typeof path !== 'string' || !/^products\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/.test(path)) return '';
  return client.storage.from(ABIS_BUCKET).getPublicUrl(path).data.publicUrl;
}

const ABIS_VIDEO_BUCKET='abis-product-videos';
function abisVideoURL(client,path){
 if(typeof path!=='string'||!/^videos\/[0-9a-f-]+\/[0-9a-f-]+\.(mp4|webm)$/.test(path))return '';
 return client.storage.from(ABIS_VIDEO_BUCKET).getPublicUrl(path).data.publicUrl;
}
function abisTikTokId(value){
 const text=String(value||'').trim();if(!text)return null;
 if(/^\d{15,25}$/.test(text))return text;
 try{const url=new URL(text);if(url.protocol!=='https:'||!['www.tiktok.com','tiktok.com','m.tiktok.com'].includes(url.hostname))return null;
 const match=url.pathname.match(/^\/@[^/]+\/video\/(\d{15,25})\/?$/)||url.pathname.match(/^\/player\/v1\/(\d{15,25})\/?$/);
 return match?.[1]||null;}catch{return null;}
}


const ABIS_SITE_BUCKET='abis-site-media';
const ABIS_SHIPPING_DEFAULT='Consulta la cobertura, los costos y los tiempos de envío por WhatsApp.';
function abisSiteMediaURL(client,path){
 if(typeof path!=='string'||!/^hero\/[0-9a-f-]{36}\.(webp|mp4|webm)$/.test(path))return '';
 return client.storage.from(ABIS_SITE_BUCKET).getPublicUrl(path).data.publicUrl;
}
