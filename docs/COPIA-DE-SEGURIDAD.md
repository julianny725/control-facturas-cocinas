# Copia de seguridad semanal

Cada lunes, poco después de la medianoche, la plataforma copia sola **todos los datos** y **todas las fotos y documentos** a un almacén privado de Vercel, aparte de Supabase. Si algo falla, lo reintenta cada hora y deja una alerta alta. Las copias viejas no se borran.

## Conectarla (una sola vez)

1. En **vercel.com**, abra el proyecto **control-facturas-cocinas-byb1**.
2. Entre en **Storage → Create Storage → Blob → Continue**.
3. Marque **Private**.
4. Póngale de nombre **copias-facturas** y pulse **Create**.
5. En **Deployments**, abra los tres puntos del primero y elija **Redeploy**.

La primera copia sale sola en la hora siguiente. También se puede pulsar **Copia de seguridad → Hacer una copia ahora**.

El almacén se cobra por uso en Vercel: unos 0.023 dólares al mes por cada GB guardado, más operaciones y descargas. En el plan Pro sale primero del crédito mensual incluido.

## Qué trae y qué no

- Trae todas las tablas, el historial completo, las fotos de facturas y de caja chica, y los expedientes.
- Cada descarga trae todos los datos y las fotos nuevas desde la copia anterior. Para reunir todas las fotos hacen falta todas las descargas; en Vercel están todas juntas.
- **No trae las contraseñas**: Supabase no las entrega. Después de recuperar, cada persona usa «Olvidé mi contraseña» y a cada encargado se le genera un enlace nuevo.
- Protege si se pierde Supabase. Si se perdiera también la cuenta de Vercel, quedaría lo que usted haya descargado; por eso conviene bajar una copia de vez en cuando.

## Recuperar (personal técnico)

Solo en un proyecto de Supabase **nuevo**. El SQL se niega a correr si ya hay facturas.

1. Cree el proyecto y corra en orden todos los archivos de `supabase/migrations/`.
2. Descomprima las copias en una misma carpeta, de la más vieja a la más nueva, para que quede el `datos.json.gz` más reciente.
3. Cree los accesos y suba las fotos:
   `NUEVO_SUPABASE_URL=… NUEVO_SUPABASE_CLAVE=… npm run restaurar -- CARPETA --subir`
4. Corra el SQL generado: `psql "CADENA-DE-CONEXIÓN" -v ON_ERROR_STOP=1 -f CARPETA/restaurar.sql`
5. En Vercel, cambie las tres variables de Supabase por las del proyecto nuevo y haga **Redeploy**.

`npm run prueba:respaldo` ensaya la copia y la recuperación completas con una base local y comprueba que las tablas queden idénticas.
