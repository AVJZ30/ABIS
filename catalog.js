'use strict';
let publicDb = null;
function getPublicDb(){return publicDb ||= createAbisClient(false);}
async function fetchAbisProducts() {
  const db=getPublicDb(),rows=[],step=500;
  const baseFields='id,name,category,price,sizes,numeric_sizes,colors,on_offer,offer_price,image_path,created_at';
  const mediaFields=',extra_image_paths';
  const fieldOptions=[baseFields+',catalog_id'+mediaFields+',description',baseFields+',catalog_id'+mediaFields,baseFields+mediaFields+',description',baseFields+',catalog_id,description',baseFields+mediaFields,baseFields+',catalog_id',baseFields+',description',baseFields];let fieldIndex=0,fields=fieldOptions[0];
  for(let start=0;;start+=step){
    let {data,error}=await db.from(ABIS_TABLE).select(fields)
      .eq('published',true).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+step-1);
    while(error&&start===0&&['42703','PGRST204'].includes(error.code)&&fieldIndex<fieldOptions.length-1){fields=fieldOptions[++fieldIndex];({data,error}=await db.from(ABIS_TABLE).select(fields).eq('published',true).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+step-1));}
    if(error)throw error;
    rows.push(...data);if(data.length<step)break;
  }
  return rows.map(p=>({
    id:p.id,name:p.name,description:p.description||'',category:p.category,catalogId:p.catalog_id,regularPrice:Number(p.price),
    price:p.on_offer&&p.offer_price!=null?Number(p.offer_price):Number(p.price),onOffer:p.on_offer&&p.offer_price!=null,
    image:abisImageURL(db,p.image_path),images:[...new Set([p.image_path,...(p.extra_image_paths||[])].map(path=>abisImageURL(db,path)).filter(Boolean))],sizes:[...new Set([...(p.sizes||[]).map(String),...(p.numeric_sizes||[]).map(String)])],colors:(p.colors||[]).map(String)
  }));
}
async function fetchAbisCollections(){
  const db=getPublicDb(),rows=[],step=500;
  for(let start=0;;start+=step){
    const {data,error}=await db.from('abis_catalogs').select('id,name').eq('published',true).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+step-1);
    if(error&&['42P01','PGRST205'].includes(error.code))return [];
    if(error)throw error;rows.push(...data);if(data.length<step)break;
  }
  return rows;
}
async function fetchAbisCategories(){
  const db=getPublicDb(),rows=[],step=500;
  for(let start=0;;start+=step){
    const {data,error}=await db.from('abis_categories').select('name').order('created_at',{ascending:true}).order('name',{ascending:true}).range(start,start+step-1);
    if(error&&['42P01','PGRST205'].includes(error.code))return ['Blusas','Jeans'];
    if(error)throw error;rows.push(...data.map(x=>x.name));if(data.length<step)break;
  }
  return rows;
}
function watchAbisCatalog(onChange,onStatus){
  return getPublicDb().channel('abis-catalog-updates')
    .on('postgres_changes',{event:'*',schema:'public',table:ABIS_TABLE},onChange)
    .on('postgres_changes',{event:'*',schema:'public',table:'abis_catalogs'},onChange)
    .on('postgres_changes',{event:'*',schema:'public',table:'abis_categories'},onChange)
    .on('postgres_changes',{event:'*',schema:'public',table:'abis_site_settings'},onChange)
    .subscribe(onStatus);
}



async function fetchAbisSiteSettings(){
 const db=getPublicDb();
 const {data,error}=await db.from('abis_site_settings').select('hero_type,hero_path,shipping_details').eq('id',1).maybeSingle();
 if(error){if(!['42P01','PGRST205'].includes(error.code))console.warn('Portada no disponible:',error.message);return null;}
 return data?{heroType:data.hero_type,heroUrl:abisSiteMediaURL(db,data.hero_path),shippingDetails:data.shipping_details}:null;
}
