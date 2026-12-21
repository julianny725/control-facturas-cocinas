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
| 1 | Diseño general, identidad visual y dashboard | **Terminada** (con datos de demostración) |
| 2 | Base de datos, empresas, cocinas, usuarios y permisos | Pendiente: requiere proyecto Supabase |
| 3–14 | Ver instrucción maestra | Pendientes |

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

## Credenciales e integraciones pendientes

| Integración | Qué necesita el administrador | Fase |
|---|---|---|
| Supabase (BD, Auth, Storage, Realtime) | Crear proyecto; `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | 2 |
| OCR documental | Elegir proveedor (p. ej. Google Document AI, Azure Document Intelligence o AWS Textract) y su clave | 6 |
| IA (auditoría, clasificación, asistente) | Clave de API del proveedor de IA | 7, 11 |
| WhatsApp Business Platform | Cuenta Meta Business verificada, número, token permanente, plantillas aprobadas | 9 |
| Correo transaccional | Proveedor (p. ej. Resend o SendGrid), clave y dominio verificado | 9 |
| Publicación | Cuenta de hosting (p. ej. Vercel) y dominio | 14 |
