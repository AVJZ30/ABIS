const fs = require('node:fs');
const path = require('node:path');
const folder = path.resolve(__dirname,'../fondos');
const images = new Set(['.jpg','.jpeg','.png','.webp','.avif']);
const videos = new Set(['.mp4','.webm']);
const media = fs.readdirSync(folder,{withFileTypes:true}).filter(file=>file.isFile()).flatMap(file=>{
  const ext=path.extname(file.name).toLowerCase();
  if(!images.has(ext)&&!videos.has(ext))return [];
  return [{url:'fondos/'+encodeURIComponent(file.name),type:videos.has(ext)?'video':'image'}];
});
fs.writeFileSync(path.join(folder,'lista.js'),'window.ABIS_BACKGROUND_MEDIA = '+JSON.stringify(media)+';\n');
console.log('Fondos disponibles:',media.length);
