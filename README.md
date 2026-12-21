# Abi´ S DENIM

Tienda responsive de blusas y jeans con catálogo Supabase y administración en /admin/.

## Configuración
1. Ejecutar todo el archivo `supabase.sql` en SQL Editor del proyecto indicado.
2. En Authentication > Users > Add user, crear el correo y contraseña del administrador (sin habilitar registros públicos en la web).
3. Ejecutar el siguiente SQL sustituyendo el correo real:
   ```sql
   insert into public.abis_admins (user_id)
   select id from auth.users where lower(email) = lower('TU_CORREO@EJEMPLO.COM')
   on conflict (user_id) do nothing;
   ```
4. Desplegar el repositorio en Netlify (publicación: raíz). Visitar /admin/ e iniciar sesión.

Para añadir el administrador de catálogos, ejecuta también `supabase-catalogos.sql` después del SQL inicial. Es una actualización no destructiva: crea catálogos y permite asignar cada producto a uno de ellos. Ocultar un catálogo solo oculta el filtro; eliminarlo conserva sus productos.

La clave publishable se utiliza en el navegador. La autorización de escrituras reside en RLS y la tabla abis_admins; no hay claves secretas en el sitio. El panel no permite registros públicos. Se recomienda deshabilitar nuevos registros en Authentication si el proyecto solo sirve esta tienda.

## Productos
Nombre, categoría, precio en USD, tallas de letra y numéricas, colores separados por comas, oferta opcional con precio menor al normal, imagen y publicación. El navegador convierte y valida el archivo WebP, con límite de 1800 px de lado mayor y 2 MB (fotos de origen hasta 25 MB). Los formatos admitidos dependen de lo que el navegador pueda decodificar; si no puede, muestra un error y no sube el original. Las fotos anteriores se retiran después de guardar correctamente. El escaparate se actualiza mediante eventos Realtime y consultas de respaldo (10 segundos con conexión Realtime, 5 segundos si está desconectada) mientras está visible. Carga las prendas en bloques de 24 y las fotos bajo demanda.

La portada y categorías utilizan exclusivamente fotos de productos publicados, elegidas al azar al entrar y conservadas durante la visita mientras sigan publicadas. Sin productos no se muestran fotos. No se procesan pagos: la bolsa envía el pedido a WhatsApp.

Para desarrollo local: `python -m http.server 8000`.

## Registro de ventas
Ejecuta también `supabase-ventas.sql` (no modifica productos). El administrador puede seleccionar prendas por foto, talla, color y cantidad y registrar una venta con el precio efectivo (oferta, si aplica). La base de datos guarda una copia histórica del nombre, variante, precio y cantidad, y los totales se agrupan usando el mes de Ecuador continental (America/Guayaquil). El historial es privado para administradores. El registro no descuenta inventario, ya que el catálogo actual no dispone de cantidades de stock. Si una foto de producto se reemplaza o elimina, el historial conserva sus datos, aunque la foto antigua puede dejar de existir.

## Categorías administrables
Ejecuta `supabase-categorias.sql` para conservar Blusas, Jeans y categorías existentes y habilitar nuevas categorías desde el panel. Los filtros de la tienda se actualizan automáticamente. Renombrar una categoría reasigna sus productos; eliminarla exige que no tenga productos asignados. La carpeta `favicon/` se deja vacía (salvo .gitkeep para que Git la conserve); el icono actual no se modifica.


## Multimedia y tallas
Ejecuta `supabase-multimedia.sql` para habilitar hasta 8 fotos WebP por producto, 2 videos MP4/WebM (20 MB cada uno) y un video de TikTok por enlace completo o ID. La primera foto se usa como portada; el editor permite recorte, desplazamiento, zoom, rotación y brillo. El catálogo descarga las fotos bajo demanda y solo carga el reproductor al seleccionarlo. No se descargan videos de TikTok. Blusas usan tallas por letras, jeans por números; para otras categorías se permiten ambas.


### Portada y envíos
Ejecuta `supabase-portada-envios.sql` después de la configuración base. En el panel, abre **Portada y envíos**, sube una fotografía de portada (WebP automático) o un video de envíos MP4/WebM (máximo 20 MB), escribe las condiciones de envío y guarda. La portada y la información se actualizan sin recargar. El video se reproduce sin sonido, respetando la preferencia de movimiento reducido. Para recuperar la portada aleatoria del catálogo, quita el fondo personalizado.

### Fondos desde GitHub
Sube fotos (JPG, JPEG, PNG, WebP, AVIF) o videos (MP4, WebM) a `fondos/` con cualquier nombre. Netlify genera la lista al desplegar. Las imágenes se eligen al azar para la portada y los videos aparecen exclusivamente en Envíos, con reproducción al entrar en pantalla y navegación si hay varios. Los archivos de GitHub tienen prioridad por tipo; si faltan, se usa el archivo del administrador o una foto de producto. Para desarrollo local ejecuta `node scripts/generar-fondos.cjs` antes de servir la web.
