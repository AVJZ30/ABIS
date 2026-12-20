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
