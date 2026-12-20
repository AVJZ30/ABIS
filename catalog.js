const groups = {
  'Todas': [],
  'Parte de arriba': ['Blazer','Blusa','Body','Camisa','Abrigo','Chaleco','Chaqueta','Regata','T-shirt','Top'],
  'Parte de abajo': ['Pantalón','Falda','Short'],
  'Prenda única': ['Vestidos','Monos'],
  'Accesorios': ['Gorra','Bolso','Cinturón','Collar','Pañuelo'],
  'Por tejido o estilo': ['Jeans','Cuero','Tricot','Encaje','Sastrería'],
  'Colecciones': ['Familia Paula','Bloom','Invierno 2026','Especial de Navidad','Fin de Año','Best Sellers']
};
const products = [];
function add(group, type, photo, names) {
  names.forEach(name => {
    const styles = [];
    if (/tr[ií]c[oó]/i.test(name)) styles.push('Tricot');
    if (/encaje/i.test(name)) styles.push('Encaje');
    if (/blazer|monaco/i.test(name)) styles.push('Sastrería');
    const collection = /bloom/i.test(name) ? 'Bloom' : null;
    products.push({id:products.length+1, name, group, type, photo, styles, collection, price:name==='Lenço de Cetim Nadia'?89:name==='Blazer Jacquard Milão'?1419:null});
  });
}
add('Prenda única','Vestidos',0,['Sora','Slip Dress Rebeca','Cetim Natalia','Linho Bia','Valesca','Cecília','Linho Leticia','Luiza','Soraia','Maya','Curto Amélia','Ombro a Ombro Cleo','Longo Cintia']);
add('Prenda única','Monos',4,['Vitória (macacão)','Macaquinho Cetim Milena','Macaquinho Alça Larga Patricia','Macaquinho Crepe Morgana']);
add('Parte de abajo','Falda',5,['Midi Miranda','Short Saia Raquel','Midi Maite','Midi Carina','Pareo Maya','Monique']);
add('Parte de abajo','Short',5,['Bermuda Baggy Lully','Short Mosaico Cindy','Monet','Mom Sophia','Viviane','Linho Flaviana']);
add('Parte de abajo','Pantalón',3,['Pantalona Livia','Mosaico Cindy','Balloon Botanica','Âmbar','Wide Petra','Wide Leg Leona','Pantalona Capri','Reta Teresa','Reta Lia','Balloon Karen','Encaje Jasmin','Jacquard Milão','Wide Leg Kelly','Reta Jade','Monaco','Reta Linho Malta']);
add('Parte de arriba','Camisa',2,['Camisa Livia','Linho Dafne','Tricoline Juliana']);
add('Parte de arriba','Blusa',2,['Trico Isabella','Bata Emiliana','Gola Alta Maya','Âmbar','Capri','Antonella','Encaje Jasmin','Amarração Joana','Lola','Bella','Luma','S/ Alça Malta']);
add('Parte de arriba','Top',7,['Top Torção Maya','Top S/ Alça Iris']);
add('Parte de arriba','T-shirt',2,['T-Shirt Manga Canelada Diana','T-Shirt Bloom']);
add('Parte de arriba','Regata',7,['Regata Liana','Regata Jacquard Milão']);
add('Parte de arriba','Blazer',1,['Blazer Helena','Blazer Jacquard Milão','Blazer Monaco']);
add('Parte de arriba','Chaleco',1,['Colete Aspen']);
add('Parte de arriba','Abrigo',1,['Casaco Listrado Rosana']);
add('Accesorios','Collar',6,['Colar Dourado Eloá','Colar Melanie']);
add('Accesorios','Pañuelo',6,['Lenço de Cetim Nadia']);
add('Accesorios','Gorra',6,['Boné Le Patriz']);
const colors=['Por confirmar','Rojo','Vino','Burdeos','Marino','Arena','Beige','Negro','Amarillo','Floral','Animal print','Lunares','Paisley','Denim claro','Denim oscuro'];
