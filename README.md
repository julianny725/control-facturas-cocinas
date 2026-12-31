# Sistema Integral de Control Documental y Gastos por Cocina

Plataforma web para recepción, auditoría con IA, control de suplidores y archivo
documental de las seis cocinas. Construida con Next.js 16 (App Router), Tailwind CSS 4
y Recharts. Base de datos, autenticación y almacenamiento: Supabase (desde la Fase 2).

## Cómo ejecutarla

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start   # versión de producción
```

## Estado por fases

| Fase | Alcance | Estado |
|---|---|---|
| 1 | Diseño general, identidad visual y dashboard | **Terminada** |
| 2 | Base de datos, empresas, cocinas, usuarios y permisos | **Terminada en código y probada en PostgreSQL local**; falta conectar el proyecto Supabase real |
| 3 | Portal móvil de encargados | **Terminada en código** (vista previa en modo demostración) |
| 4 | Recepción múltiple de fotografías y documentos | **Terminada en código**; la subida real requiere Supabase |
| 5 | Almacenamiento y archivo automático | **Terminada en código** |
| 6 | OCR: lectura de facturas con Claude y corrección manual | **Terminada en código**; la lectura real requiere `ANTHROPIC_API_KEY` y Supabase |
| 7 | Auditoría de RNC, fechas, NCF y duplicados | **Terminada en código** |
| 8 | Suplidores e inteligencia de precios (incluye comparación entre cocinas en `/precios`) | **Terminada en código** |
| 9 | WhatsApp y correo | **Terminada en código**; el envío real requiere las credenciales de Meta y de Resend |
| 10 | Monitoreo en tiempo real e historial de actividad | **Terminada en código** |
| 11 | Asistente inteligente de control | **Terminada en código**; responde cuando se configure `ANTHROPIC_API_KEY` |
| 12 | Gastos, estadísticas, notas de crédito y reportes | **Terminada en código** |
| 13 | Cortes semanales, expedientes e impresión A4 | **Terminada en código** |
| 14 | Seguridad, pruebas y publicación | **Terminada en código**; falta publicar (ver `docs/PUBLICACION.md`) |

### Fase 1: qué incluye

- **Identidad visual** en `src/app/globals.css`: azul petróleo (principal), azul noche
  (navegación y encabezados), dorado suave (acento), blanco y gris claro (fondos),
  coral (alertas), verde (aprobaciones), rojo (inconsistencias importantes), ámbar
  (semáforo amarillo). Tipografías: Fraunces (títulos editoriales) e Inter (texto).
- **Menú lateral izquierdo** con los 18 módulos agrupados; los que pertenecen a fases
  futuras muestran su número de fase y abren una página de “módulo programado”.
- **Búsqueda global** (`Ctrl/⌘ + K`) por módulo, cocina, suplidor, RNC, NCF y número de factura.
- **Panel de notificaciones** con alertas nuevas y “marcar como leídas”.
- **Dashboard ejecutivo** (`/`): 12 indicadores, filtros por período, cocina y encargado,
  variación frente al período anterior, gráficos de gastos por cocina (por estado),
  por categoría, comparación semanal y mensual (registrado frente a aprobado),
  evolución de precios (índice base 100), cumplimiento por cocina, alertas prioritarias
  y línea de actividad.
- **Cocinas** (`/cocinas`): ficha de cada una de las seis unidades.
- **Centro de alertas** (`/alertas`): tabla profesional con búsqueda y filtros, acciones
  revisar / justificar / resolver / escalar con ventana de confirmación y motivo obligatorio.
- **Diseño adaptable** a móvil, tableta y computadora; estilos de impresión.

### Reglas de negocio ya aplicadas en los cálculos (`src/lib/metricas.ts`)

- Los importes del OCR se separan de los aprobados.
- Posibles duplicados y rechazadas no se suman al gasto registrado.
- Una factura pendiente nunca cuenta como gasto aprobado.

### Importante: datos de demostración

Mientras no exista la base de datos, `src/lib/demo-data.ts` genera datos ficticios
(suplidores marcados “(demo)”, RNC y NCF inventados). Un aviso visible en todas las
pantallas lo indica. Las acciones del centro de alertas **no se guardan** todavía y el
diálogo lo dice. En la Fase 2 este archivo se sustituye por consultas a Supabase.

### Fase 2: qué incluye

- **Migraciones** en `supabase/migrations/`: las 21 tablas pedidas más tablas de apoyo
  (`rol_permisos`, `usuario_permisos`, `usuario_cocinas`, `enlaces_acceso`), con relaciones y datos iniciales
  (las seis cocinas, sus empresas, roles, permisos, categorías y calendario de corte).
  Los RNC de las empresas **no** se cargan: los registra administración en Configuración.
- **RLS en todas las tablas**: un encargado solo ve su cocina, sus envíos y sus documentos; no ve alertas,
  proveedores ni el registro de actividad. El personal ve las cocinas que su permiso le permite.
- **Regla fundamental en la base de datos** (no solo en la interfaz):
  - Documentos, facturas, envíos y notas de crédito no se pueden borrar; el archivo original no se puede sustituir.
  - La fecha de recepción la fija el servidor.
  - El estado de una factura solo cambia con `decidir_factura()`, que exige permiso, motivo y deja registro en `aprobaciones`.
  - `actividad` guarda quién, cuándo, cocina, motivo, estado anterior y nuevo; es inalterable y está encadenada con hashes.
  - Un período cerrado no se puede reabrir ni modificar sus facturas sin autorización expresa.
- **Almacenamiento privado** (`documentos`, `expedientes`) sin políticas de borrado ni sustitución.
- **App conectada**: inicio de sesión (`/ingresar`), protección del panel, módulo **Encargados y accesos**
  (alta, edición, activar/desactivar, enlace personal con expiración y revocación, copiar, enviar por WhatsApp
  Web/app o compartir), entrada del encargado por su enlace (`/acceso/<token>`), **Configuración**
  (empresas y RNC, entidades autorizadas por cocina con excepciones, corte semanal, usuarios, permisos por rol
  y ajustes individuales) y **Centro de alertas** con acciones guardadas en el historial.
- Sin las variables de Supabase la app funciona en **modo demostración** (avisado en pantalla) y los módulos
  que necesitan datos reales muestran qué falta configurar.

### Fases 3, 4 y 5: qué incluye

- **Portal del encargado** (`/portal`, pensado para el celular): nombre, cocina, semana vigente, fecha y hora de
  cierre con cuenta regresiva, facturas recibidas, pendientes, observaciones nuevas e historial de entregas.
  Botones: tomar fotografías, seleccionar imágenes, subir facturas, ver mis documentos, consultar observaciones y
  estado de mis entregas.
- **Carga múltiple**: cámara, galería y archivos (JPG, JPEG, PNG, PDF), sin límite de cantidad; subida reanudable
  (protocolo TUS de Supabase) de 3 en 3 con barra de progreso, reintentos automáticos y botón para reintentar
  fallidos; confirmación con la hora de recepción fijada por el servidor y aviso si llegó fuera de plazo.
- **Validación en el servidor**: se lee la firma real del archivo (no la extensión), el tamaño y la ruta; la huella
  SHA-256 se calcula en el servidor. Un archivo idéntico a otro de la misma cocina se conserva y genera una alerta
  de posible duplicado (nunca se elimina).
- **Correcciones**: el encargado no puede modificar lo enviado; envía una corrección relacionada con el original.
- **Observaciones**: administración escribe, el encargado lee y responde; nada se puede editar ni borrar.
- **Períodos automáticos**: el período semanal se crea solo según el calendario configurado y cada envío se asigna a él.
- **Archivo digital** (`/archivo`): Archivo general → año → cocina → mes → semana → facturas aprobadas, observadas,
  pendientes, rechazadas, documentos originales, notas de crédito e informes. Búsqueda por RNC, NCF, suplidor,
  importe, fecha, cocina, encargado, número de factura y categoría. Visor, descarga e impresión A4 (portada,
  índice, numeración, cocina, semana y fecha de generación; fotografías sin recortes ni deformación).
- **Límites técnicos reales**: 50 MB por archivo (límite del bucket y del plan gratuito de Supabase). Capacidad:
  1 GB en el plan gratuito, 100 GB en Pro (US$0.0213 por GB adicional). El plan gratuito se pausa tras 1 semana sin uso.

### Fase 6: qué incluye

- **Lectura automática** (`src/lib/ocr/`): cada documento se lee con Claude (`claude-opus-5-5`, salida estructurada validada con Zod)
  al cerrar el envío. Extrae suplidor, razón social, RNC del suplidor y del comprador (por separado), NCF, número de factura,
  tipo de comprobante, fechas, líneas (descripción, cantidad, unidad, precio, importe), subtotal, descuentos, ITBIS y total,
  con la **confianza de cada campo**. Lo que no se lee queda vacío: nunca se completa.
- **Fotos**: se corrige la orientación del teléfono y se reduce a 2400 px antes de enviarlas. PDF hasta 20 MB.
- **Validación de formato** (no consulta a la DGII): RNC de 9 u 11 dígitos, NCF `B`+10 o `E`+12 dígitos, fechas reales.
- **Comparación de valores**: suma de líneas contra subtotal, cantidad × precio por línea y subtotal − descuentos + ITBIS = total.
- **Estado inicial** (nunca aprobada): pendiente de revisión, datos incompletos o documento ilegible, con alerta cuando corresponde.
  Un archivo idéntico a otro ya recibido no se lee: queda como posible duplicado sin sumar gasto.
- **Reintentos**: hasta 3 lecturas automáticas por documento; luego pasa a captura manual. Botón «Leer pendientes» y
  tarea programada `GET /api/ocr/procesar` (con `Authorization: Bearer $CRON_SECRET`) para lo que quede en cola.
- **Pantalla «Facturas y OCR»** (`/facturas` y `/facturas/[id]`): original al lado de los datos (zoom y giro), confianza por campo,
  «el OCR leyó…» cuando el valor fue corregido, edición del detalle (agregar y anular líneas, sin borrar), motivo obligatorio,
  decisión de administración (aprobar exige RNC de ambas partes, NCF, fecha y total aprobado) y «pedir foto nueva» al encargado.
- **Historial inalterable**: cada corrección guarda campo, valor leído por el OCR, valor anterior, nuevo, autor, fecha y motivo
  (`corregir_factura()`); la tabla `facturas` ya no admite UPDATE directo. También se guarda cada intento de lectura.
- **Respaldo ante rechazos**: si el modelo declina leer un documento por política, la API reintenta con su modelo de respaldo
  (`fallbacks: "default"`); queda anotado en la ficha.

### Fase 7: qué incluye

- **Reglas** en `app.auditar_factura()` (se ejecutan al leer cada factura y después de cada corrección):
  RNC del comprador contra las empresas autorizadas de la cocina (con vigencia y excepciones justificadas),
  RNC del suplidor faltante, igual al del comprador o perteneciente a una empresa compradora (datos invertidos),
  fecha futura, anterior al período, con más de 60 días o con NCF vencido, envío fuera de plazo,
  tipo de comprobante por prefijo (B01…B17, E31…E47; consumo y notas de crédito se señalan),
  NCF o número de factura repetidos, mismo suplidor con igual total en fechas cercanas, archivo idéntico,
  montos que no cuadran e ITBIS mayor al 18 %.
- **Resultado**: semáforo, estado recomendado y explicación en `auditorias_ia` (inalterable). Solo es una recomendación:
  el estado lo cambia administración con `decidir_factura()`. Los hallazgos graves nuevos crean una alerta (sin repetirse).
- Sin el RNC de la empresa registrado en Configuración, la auditoría lo dice y no recomienda aprobar.
- Pantalla **Auditoría inteligente** (`/auditoria`): conteo por semáforo y por tipo de hallazgo, filtros y «volver a auditar».
  La ficha de cada factura muestra su auditoría.

### Fase 8: qué incluye

- **Suplidores** (`/suplidores`): todos los que aparecen en las facturas, registrados o no, con facturas, aprobado,
  en revisión, cocinas y última compra. Registrar uno enlaza sus facturas por RNC. Aviso si el RNC no cumple el dígito verificador.
- **Dígito verificador de RNC y cédula** (algoritmo público de la DGII) también en la auditoría: detecta lecturas erróneas;
  no confirma que el contribuyente exista.
- **Inteligencia de precios** (`/precios`): catálogo de productos de referencia con su unidad y alias. Al **aprobar** una factura,
  cada renglón que coincide con un producto y viene en la misma unidad se guarda en el historial (no se convierten unidades).
  Alertas: aumento sobre el promedio de 60 días (umbral configurable, 10 %) y precio mayor al pagado por otra cocina en 30 días (15 %).
  Gráfico por cocina, más bajo y más alto, y tabla con enlace a cada factura.

### Fase 9: qué incluye

- **Fotos por WhatsApp** (`/api/whatsapp`): el encargado envía la foto o el PDF al número de la empresa. Se verifica la firma de Meta,
  se identifica al encargado por su número (solo si está activo y el número no es compartido), se valida el archivo por su contenido,
  se guarda como documento original con su huella, se agrupa en un envío (fotos en 15 minutos = un envío), se lee con IA y se responde con un acuse.
  Los reintentos de Meta no duplican nada.
- **Avisos**: corrección solicitada por administración (WhatsApp y correo del encargado), recordatorio a cocinas sin envío 24 h antes del cierre,
  y resumen por correo de alertas de prioridad alta. Fuera de la ventana de 24 h, WhatsApp exige plantillas aprobadas por Meta.
- **Registro real**: cada aviso queda con su resultado (enviada, entregada, falló, sin configurar). Nada se marca enviado sin el identificador
  que devuelve el proveedor. Pantalla **WhatsApp y correo** (`/notificaciones`) con el estado de cada credencial, destinatarios e historial.
- Tarea programada cada hora: `GET /api/notificaciones` con `Authorization: Bearer CRON_SECRET`.

### Fase 10: qué incluye

- **Monitoreo de envíos** (`/monitoreo`): tarjeta por cocina de la semana vigente, envíos de las últimas 48 horas (archivos, recepción,
  procesamiento, facturas detectadas, por analizar, observados, último movimiento) y línea de actividad (envío → recepción → OCR → IA → alerta → decisión).
  Se actualiza sola con Supabase Realtime (respeta RLS).
- **Cumplimiento** (`/cumplimiento`): a tiempo, tarde o sin envío por semana y cocina, con las fechas reales de cada período;
  porcentaje por cocina y por encargado, envíos, facturas, observados, correcciones e historial por encargado. Imprimible.
- **Registro de actividad** (`/actividad`): filtros por cocina, tipo, persona y fechas; estado anterior y nuevo campo por campo;
  botón para verificar la cadena de huellas (detecta filas alteradas o borradas directamente en la base de datos).

### Fase 11: qué incluye

- **Asistente inteligente de control** (`/asistente`, permiso «Asistente IA»): Claude con seis herramientas de **solo lectura**
  (buscar facturas, resumen de gastos, estado de envíos de la semana, facturas con un hallazgo de auditoría, alertas y variación de precios).
  Cada consulta usa la sesión del usuario, así que solo ve sus cocinas. Separa lo aprobado de lo leído por OCR, indica el período,
  excluye rechazadas y posibles duplicados de las sumas y enlaza las facturas que respaldan la respuesta (solo ids devueltos por las herramientas).
  No puede aprobar ni modificar nada. Modelo configurable con `ASISTENTE_MODELO` (por defecto `claude-opus-5-5`).

### Fase 12: qué incluye

- **Gastos y estadísticas** (`/gastos`, permiso «Reportes»): filtros por período (semana, mes, trimestre, año, últimos 12 meses o fechas libres),
  cocinas, categoría y suplidor. Separa siempre **aprobado neto** (total aprobado menos notas de crédito aprobadas), **pendiente** (leído por OCR,
  aún no es gasto) y **observado**; rechazadas y posibles duplicados no se suman y se cuentan aparte. Gráficos por cocina, composición,
  evolución semanal o mensual por cocina, categorías, suplidores y productos.
- **Caja chica** (`/caja-chica`, permiso «Caja chica» solo del administrador general): cada documento tiene `documentos.destino` (`caja_chica` lo que envía el encargado, `suplidor` lo que maneja administración). Las facturas de caja chica se descuentan solas de la caja de su cocina (vistas `facturas_caja` y `saldos_caja`), cuentan en Gastos y en el 606, y no aparecen en Cuentas por pagar. Se escribe con `mover_caja()`, `configurar_caja()` (fondo y monto del aviso), `anular_movimiento_caja()` y `cambiar_destino_documento()`. El encargado cierra la semana contando el efectivo con foto (`enviar_cierre_caja()`); la vista `cierres_caja_resultado` calcula lo que debía haber en ese momento y administración lo revisa con `revisar_cierre_caja()`. `src/lib/avisos-caja.ts` crea y resuelve las alertas de cajas por reponer y de conteos que no cuadran. Pruebas: `supabase/tests/13_pruebas_caja_chica.sql` y `15_pruebas_cierre_caja.sql`.
- **Reporte 606** (`/reporte-606`, permisos «Reportes» y «Ver las seis cocinas»): compras del mes por empresa compradora (RNC del comprador) según las normas DGII 07-2018 y 05-2019. Cálculo en `src/lib/reporte-606.ts`; lo que no trae la factura (forma y fecha de pago, retenciones…) se guarda en `datos_606` con `guardar_datos_606()`. El TXT solo se genera cuando no falta ningún dato. Si existe `pagos_factura`, propone la forma y fecha de pago. Pruebas: `npm run prueba:606`.
- **Reportes** (`/api/reportes/gastos?formato=xlsx|pdf`): Excel con 8 hojas y PDF A4 con los mismos números que la pantalla (un solo cálculo en `src/lib/gastos-calculo.ts`).
- **Categorías**: la lectura OCR propone la categoría de cada línea y de la factura; administración puede reclasificar (RPC `clasificar_factura`, queda en el historial de correcciones). Las categorías no se borran, solo se desactivan.
- **Notas de crédito** (`/notas-credito`): registro con motivo, validación del NCF y del monto disponible, aprobación o rechazo por administración (RPC `decidir_nota_credito`).

### Fase 13: qué incluye

- **Cortes semanales** (`/cortes`): semanas con su estado (en curso, por cerrar, cerrada), resumen por cocina, advertencias (facturas sin decisión, documentos sin leer, encargados que no enviaron).
- **CERRAR SEMANA Y GENERAR EXPEDIENTE**: RPC `cerrar_periodo` (solo después de la hora de cierre; con pendientes exige justificación escrita). Luego guarda el expediente completo de cada cocina, el resumen ejecutivo consolidado y el Excel de gastos, y avisa por correo/WhatsApp (`WHATSAPP_PLANTILLA_CIERRE`).
- **Semana cerrada**: no se reabre. Decidir una factura de una semana cerrada pasa por `decidir_factura_excepcion` y queda en `excepciones_periodo`.
- **Expedientes PDF** (`src/lib/expedientes/`): portada, índice con páginas, resumen de recepción, totales, consolidado de gastos, suplidores, relación de documentos, observaciones de la IA, historial de encargados, incidencias y los originales (fotos con su orientación, sin recortes; PDF incrustados). Tipos: completo, aprobadas, observadas, resumen. Se guardan en el bucket privado `expedientes` y se registran en la tabla `expedientes` (no se borran ni se sustituyen).
- **Impresión** (`/expedientes` y `/api/imprimir`): PDF A4 al momento por semana o por mes, por cocina o de las seis, todas/aprobadas/observadas; una factura sola desde su ficha.
- Límite real: Supabase en plan gratuito acepta archivos de hasta 50 MB; por eso el cierre guarda un expediente por cocina y el consolidado sin fotos.

### Fase 14: qué incluye

- Cabeceras de seguridad en todas las respuestas (`next.config.ts`), sin cabecera `X-Powered-By`.
- Dependencias sin vulnerabilidades conocidas (`npm audit`), con `overrides` para `unzipper` y `uuid` de exceljs.
- Revisión de la base: RLS activo en todas las tablas públicas, funciones `security definer` con `search_path` fijo, ninguna ejecutable por `anon`.
- Tareas programadas en `vercel.json` (avisos cada hora y lecturas pendientes cada 30 minutos; plan Pro de Vercel).
- Pruebas automáticas de expedientes, Excel e impresión: `npm run prueba:expedientes`.
- Guía de publicación y estado de las 17 pruebas obligatorias: `docs/PUBLICACION.md`.

### Pruebas de la base de datos

```bash
sudo -u postgres ./supabase/tests/ejecutar.sh
```

191 pruebas: cierre semanal, excepciones y expedientes, gastos y notas de crédito, integridad del historial, WhatsApp y correo (identificación por número, sin duplicados, registro inalterable), precios y suplidores, dígito verificador, auditoría (RNC autorizado, duplicados, fechas, re-auditoría tras corrección), lectura OCR (reserva sin duplicados, reintentos, una factura por documento), correcciones con evidencia, períodos automáticos y calendario configurable, observaciones, aislamiento por cocina, envíos a nombre ajeno, tipos de archivo, inmutabilidad de originales,
aprobación con evidencia, permisos por rol e individuales, historial inalterable, períodos cerrados y alertas.

### Activar Supabase

1. Crear el proyecto en supabase.com.
2. Aplicar las migraciones en orden (SQL Editor o `supabase db push`). La 9 otorga los permisos de la API, que los proyectos nuevos no dan solos.
3. Crear el primer administrador: en Authentication → Users crear el usuario con correo y contraseña, y luego en el SQL Editor:
   `insert into usuarios (id, nombre_completo, correo, rol_id) values ('<id del usuario>', 'Nombre', 'correo', 'administrador_general');`
4. Copiar `.env.example` como `.env.local` (o configurar las variables en el hosting) y volver a compilar.

## Credenciales e integraciones pendientes

| Integración | Qué necesita el administrador | Fase |
|---|---|---|
| Supabase (BD, Auth, Storage, Realtime) | Crear proyecto; `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | 2 |
| Lectura de facturas (OCR con Claude) | `ANTHROPIC_API_KEY` (Anthropic Console → API Keys) y `CRON_SECRET` para la tarea programada | 6 |
| IA (auditoría, clasificación, asistente) | La misma `ANTHROPIC_API_KEY` | 7, 11 |
| WhatsApp Business Platform | Cuenta Meta Business verificada, número, token permanente, plantillas aprobadas | 9 |
| Correo transaccional | Proveedor (p. ej. Resend o SendGrid), clave y dominio verificado | 9 |
| Publicación | Cuenta de hosting (p. ej. Vercel) y dominio | 14 |
