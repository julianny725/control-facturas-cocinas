# Publicar la plataforma y hacer las 17 pruebas obligatorias

Esta guía tiene tres partes:

1. Qué está probado y qué falta.
2. Cómo publicar, paso a paso.
3. Cómo hacer las pruebas que faltan una vez publicada.

Haga los pasos en orden. No hace falta saber programar.

---

## 1. Estado de las 17 pruebas obligatorias

**Qué significa cada estado:**

- **Superada aquí:** se probó con pruebas automáticas, en una copia de la base de datos o con datos de ejemplo.
- **Al publicar:** necesita la aplicación publicada o una cuenta suya, como WhatsApp, correo o Claude.

| #  | Prueba | Estado | Cómo se comprobó o qué falta |
|----|--------|--------|------------------------------|
| 1  | Cada encargado entra desde WhatsApp | Al publicar | El enlace personal se genera en Encargados. Falta abrirlo desde un teléfono real. |
| 2  | Subir varias fotografías | Al publicar | Las reglas de subida están probadas en la base de datos: solo en su cocina, solo en sus envíos, solo tipos permitidos. Falta subir fotos reales. |
| 3  | Los documentos se guardan bien | Superada aquí | Los originales no se pueden borrar ni sustituir. Se rechazan los tipos de archivo no permitidos. |
| 4  | Se registra fecha y hora | Superada aquí | La hora de recepción la pone el servidor. No se puede cambiar. |
| 5  | El OCR extrae los datos | Al publicar | Necesita la clave de Claude puesta en el hosting. |
| 6  | La IA detecta un RNC de comprador no autorizado | Superada aquí | Probado en la auditoría automática de la base de datos. |
| 7  | Detecta una factura de otra semana | Superada aquí | Probado en la auditoría de fechas y cortes. |
| 8  | Identifica posibles duplicados | Superada en parte | Probado el NCF repetido del mismo suplidor. La foto repetida (huella del archivo) se prueba al publicar, subiendo dos veces la misma foto. |
| 9  | Clasifica las facturas | Al publicar | La clasificación por categoría la hace Claude. Necesita la clave. |
| 10 | Las notificaciones llegan al correo | Al publicar | Necesita la cuenta de correo (Resend) y un dominio. |
| 11 | Se puede consultar el historial | Superada aquí | El historial es inalterable. La prueba detecta filas cambiadas o borradas. |
| 12 | Los encargados no ven otras cocinas | Superada aquí | Probado con usuarios de cocinas distintas. |
| 13 | Se generan los expedientes PDF | Superada aquí | Con datos de ejemplo: completo, aprobadas, observadas y resumen. |
| 14 | Se descargan los Excel | Superada aquí | Con datos de ejemplo: el archivo tiene 8 hojas y los totales cuadran. |
| 15 | La impresión conserva la legibilidad | Superada aquí | Páginas A4. Fotos sin deformar y con su orientación correcta. Las horizontales van en página horizontal. |
| 16 | El cierre semanal funciona | Superada aquí | Probado en la base de datos: cierre con justificación, sin reabrir y con excepciones registradas. |
| 17 | El asistente IA responde con datos reales | Al publicar | Probado con un servidor de prueba. Falta la clave de Claude. |

**Para repetir las pruebas automáticas (personal técnico):**

- `npm run prueba:bd` corre las 191 pruebas de la base de datos. Necesita PostgreSQL local.
- `npm run prueba:resumen` comprueba el resumen semanal con datos de ejemplo.
- `npm run prueba:expedientes` corre las 6 pruebas de los PDF, el Excel y la impresión.

---

## 2. Publicar paso a paso

### Paso A. Terminar de actualizar la base de datos

En Supabase, abra **SQL Editor → New query**. Pegue cada archivo completo y pulse **Run**. Hágalo uno a la vez, en este orden:

1. `fase-9-whatsapp-correo.sql`
2. `fase-10-tiempo-real-historial.sql`
3. `fase-12-gastos-notas-credito.sql`
4. `fase-13-cortes-expedientes.sql`

Si un archivo da error, no siga con el siguiente. Envíe una foto del error.

### Paso B. Crear la cuenta del hosting (Vercel)

1. Entre en **vercel.com** y elija **Sign up → Continue with GitHub**. Use la misma cuenta de GitHub donde está el repositorio.
2. Elija el plan:
   - **Hobby** es gratis, pero Vercel lo reserva para uso personal, no comercial.
   - **Pro** cuesta 20 dólares al mes por usuario y es el que corresponde a una empresa.

### Paso C. Importar el proyecto

1. Pulse **Add New… → Project**.
2. Busque **control-facturas-cocinas** y pulse **Import**.
3. No cambie nada en «Build and Output Settings».

### Paso D. Variables de entorno

En la misma pantalla, abra **Environment Variables** y agregue una por una. Cada clave secreta se pega **solo aquí**. Nunca la pegue en GitHub ni la envíe por chat.

| Nombre | De dónde sale | ¿Obligatoria? |
|--------|---------------|---------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API (URL) | Sí |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → API Keys → clave *publishable* | Sí |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API Keys → clave *secret* | Sí |
| `NEXT_PUBLIC_APP_URL` | La dirección que le dará Vercel, por ejemplo `https://control-facturas-cocinas.vercel.app` | Sí |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys | Sí, para lectura de facturas, clasificación y asistente |
| `CRON_SECRET` | Invente una frase larga, de al menos 32 caracteres | Sí |
| `RESEND_API_KEY` y `CORREO_REMITENTE` | resend.com, después de verificar su dominio | Para correos |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Meta for Developers → su app → WhatsApp | Para WhatsApp |
| `WHATSAPP_PLANTILLA_CORRECCION`, `WHATSAPP_PLANTILLA_RECORDATORIO`, `WHATSAPP_PLANTILLA_CIERRE` | Nombres de las plantillas aprobadas por Meta | Para avisos por WhatsApp |

Después pulse **Deploy** y espere a que aparezca **Congratulations**.

> Si al principio no sabe la dirección para `NEXT_PUBLIC_APP_URL`, publique primero. Luego copie la dirección y póngala en **Settings → Environment Variables**. Después vaya a **Deployments → … → Redeploy**.

### Paso E. Ajustar Supabase a la dirección nueva

En Supabase, abra **Authentication → URL Configuration**. En **Site URL** pegue la dirección de Vercel y guarde.

### Paso F. Tareas programadas

El archivo `vercel.json` ya programa tres tareas:

- Avisos y recordatorios, cada hora.
- Revisión de lecturas pendientes, cada 30 minutos.
- Copia de seguridad: se revisa cada hora y se hace una vez por semana. Vea [COPIA-DE-SEGURIDAD.md](COPIA-DE-SEGURIDAD.md).

Vercel les envía la clave `CRON_SECRET` automáticamente. Esta frecuencia necesita el plan Pro.

### Correo sin dominio propio (para recibir usted el resumen semanal)

Resend permite enviar sin dominio, pero **solo al mismo correo con el que se creó la cuenta**. Alcanza para el resumen semanal y las alertas. Para escribir a los encargados o a otras personas hace falta verificar un dominio.

1. En **resend.com**, cree la cuenta con el correo donde quiere recibir el resumen.
2. En **API Keys → Create API Key**, copie la clave.
3. En Vercel, agregue `RESEND_API_KEY` con esa clave y `CORREO_REMITENTE` con el valor `Facturas <onboarding@resend.dev>`. Después haga **Redeploy**.
4. En **WhatsApp y correo**, agregue ese mismo correo como destinatario, marque **Enviar por correo** y guarde.

### Resumen semanal

Sale a las 8:00 a. m. siguientes al cierre, una vez por persona. Se puede ver, compartir o enviar a mano desde **WhatsApp y correo**.

Para que llegue por WhatsApp, cree en Meta una plantilla de categoría **Utilidad**, idioma **Español (es)**, y ponga su nombre en `WHATSAPP_PLANTILLA_RESUMEN`. Texto:

> Resumen de facturas de la semana {{1}}.
> Gasto: {{2}}.
> Por cocina: {{3}}.
> No enviaron: {{4}}.
> Alertas: {{5}}.
> Entre a la plataforma para ver el detalle.

### Paso G. WhatsApp (cuando tenga la cuenta de Meta)

1. En Meta for Developers, abra **WhatsApp → Configuración → Webhook**.
2. Como URL ponga `https://SU-DIRECCION/api/whatsapp`. Como token de verificación ponga el mismo valor que escribió en `WHATSAPP_VERIFY_TOKEN`.
3. Suscríbase al campo **messages**.

---

## 3. Pruebas después de publicar

Use una cocina de prueba o una factura real que de todos modos iba a registrar. **Los registros no se pueden borrar**, así que no invente facturas.

1. **Entrada por WhatsApp (pruebas 1, 2 y 4).**
   - En **Encargados**, copie el enlace de un encargado y envíelo a su teléfono.
   - Ábralo, tome 2 o 3 fotos y súbalas.
   - Compruebe que aparecen en **Monitoreo de envíos** con su hora.
2. **Lectura y clasificación (pruebas 5 y 9).** Abra la factura en **Facturas y OCR**. Debe ver los datos leídos, la categoría y la confianza.
3. **Auditoría (pruebas 6, 7 y 8).** En **Auditoría inteligente** revise el semáforo. Para el duplicado, vuelva a subir la misma foto: debe marcarse como posible duplicado.
4. **Correo (prueba 10).**
   - En **WhatsApp y correo**, active el correo y ponga su dirección.
   - La próxima alerta alta o el cierre le enviará un correo.
   - El resultado real aparece en la lista de notificaciones.
5. **Historial (prueba 11).** En **Registro de actividad**, pulse **Verificar historial**.
6. **Aislamiento (prueba 12).** Entre con el enlace de un encargado e intente abrir otra cocina. No debe poder.
7. **Asistente (prueba 17).** Pregunte «¿Cuánto gastó cada cocina esta semana?». La respuesta debe enlazar las facturas reales.
8. **Cierre, expedientes, Excel e impresión (pruebas 13 a 16).**
   - Cuando termine la semana, abra **Cortes semanales** y pulse **Cerrar semana y generar expediente**.
   - Descargue el Excel.
   - Imprima un expediente en papel A4 y revise que las fotos se lean bien.

## Límites reales que conviene conocer

- **Tamaño de archivos:** Supabase gratis acepta archivos de hasta **50 MB**.
  - Por eso el cierre guarda un expediente por cocina, con fotos, y uno consolidado sin fotos.
  - El consolidado con fotos se puede imprimir siempre desde **Expedientes e impresión**, sin guardarlo.
- **Fotos:** cada foto se guarda tal como llegó, hasta 50 MB por foto. En los PDF se reduce a unos 240 puntos por pulgada, que es suficiente para leerla impresa.
- **Tiempo por operación:** Vercel permite hasta 5 minutos por operación. Una semana con cientos de fotos se genera en una sola operación. Si alguna vez tarda demasiado, genere los expedientes cocina por cocina.
