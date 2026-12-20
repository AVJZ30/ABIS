'use strict';
let publicDb = null;
async function fetchAbisProducts() {
  if (!publicDb) publicDb = createAbisClient(false);
  const rows = [];
  const step = 500;
  for (let start = 0; ; start += step) {
    const {data,error} = await publicDb.from(ABIS_TABLE)
      .select('id,name,category,price,sizes,numeric_sizes,colors,on_offer,offer_price,image_path,created_at')
      .eq('published',true).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+step-1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < step) break;
  }
  return rows.map(p => ({
    id:p.id,name:p.name,category:p.category,regularPrice:Number(p.price),
    price:p.on_offer&&p.offer_price!=null?Number(p.offer_price):Number(p.price),
    onOffer:p.on_offer&&p.offer_price!=null,
    image:abisImageURL(publicDb,p.image_path),
    sizes:[...new Set([...(p.sizes||[]).map(String),...(p.numeric_sizes||[]).map(String)])],
    colors:(p.colors||[]).map(String)
  }));
}
function watchAbisCatalog(onChange) {
  if (!publicDb) return;
  return publicDb.channel('abis-catalog-updates')
    .on('postgres_changes',{event:'*',schema:'public',table:ABIS_TABLE},onChange).subscribe();
}
