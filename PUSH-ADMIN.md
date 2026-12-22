# ABI´ S DENIM — activar notificaciones push del administrador

La aplicación instalable tiene alcance `/admin/`. No cachea credenciales, páginas ni comprobantes. Los avisos incluyen únicamente el código del pedido, no nombres, cédulas ni fotografías. Continúan los avisos dentro del panel.

## 1. SQL (una vez)
En el [SQL Editor](https://supabase.com/dashboard/project/techembzzndshugrkrzw/sql/new), pega y ejecuta **supabase-push-admin.sql** completo. Debe devolver `Push preparado | true`. Crea una cola con reintentos y un trigger solo para INSERT de pedidos nuevos con estado pendiente. No cambia pedidos existentes. Si Supabase solicita habilitar las extensiones pg_net o pg_cron, habilítalas desde Database > Extensions y vuelve a ejecutar el archivo.

## 2. Edge Function (una vez)
1. Abre [Edge Functions](https://supabase.com/dashboard/project/techembzzndshugrkrzw/functions) del proyecto ABI´ S.
2. Pulsa **Deploy a new function → Via Editor**. El nombre debe ser exactamente `abis-order-push`.
3. Sustituye el contenido de index.ts por el del archivo [index.ts](supabase/functions/abis-order-push/index.ts) del repositorio y despliega. No agregues claves a ese archivo.
4. En los detalles de **esa función únicamente**, desactiva **Verify JWT with legacy secret / Verify JWT** y guarda. La función verifica por sí misma el JWT de cada administrador y comprueba su pertenencia a abis_admins. Los envíos internos requieren la clave aleatoria almacenada en la tabla protegida. No desactives la validación de otras funciones.

La función usa las variables SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY que Supabase proporciona en el servidor. Las claves VAPID se crean una sola vez al activar la función desde un administrador y solo quedan en la base de datos, sin acceso público. No se requiere copiar ni publicar secretos.

## 3. Activar en el dispositivo
Entra a [Abi´ S Admin](https://abisdenim.netlify.app/admin/) e inicia sesión. Abre la campana, pulsa **Instalar panel** si quieres instalarla, y **Activar notificaciones push**. Autoriza el permiso del navegador. En iPhone/iPad con iOS/iPadOS 16.4 o posterior, usa Safari > Compartir > Añadir a pantalla de inicio, abre la aplicación instalada y activa los avisos desde allí.

Haz un pedido de prueba, cierra la aplicación y comprueba el aviso. Solo se notifican pedidos nuevos a dispositivos que se hayan activado previamente; no se notifican pedidos existentes ni cambios de estado. El botón de desactivar y el cierre de sesión intentan retirar la suscripción del dispositivo. La recepción depende de Internet, del navegador, permisos y ajustes del sistema. La cola reintenta fallos temporales, pero no puede garantizar entrega en todos los dispositivos.

## Diagnóstico
- Error al cargar configuración: comprueba que SQL y Edge Function estén desplegados en el mismo proyecto.
- Si el navegador no admite Web Push, los avisos dentro del panel siguen funcionando.
- Si el envío no se recibe, consulta los logs de Edge Functions y los trabajos de Cron en el Dashboard. Sin mostrar la tabla de claves ni las suscripciones, puedes verificar la cola con:
```sql
select count(*) as dispositivos from public.abis_push_subscriptions;
select attempts, count(*) from public.abis_push_jobs group by attempts order by attempts;
```
