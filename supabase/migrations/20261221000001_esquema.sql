-- =====================================================================
-- FASE 2 · Esquema principal
-- Sistema Integral de Control Documental y Gastos por Cocina
-- Regla fundamental: ningún documento original se pierde, ninguna
-- factura desaparece del historial y ninguna aprobación ocurre sin evidencia.
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists app;   -- funciones internas (no expuestas por la API)

-- ---------- Tipos ----------
create type app.estado_documento as enum (
  'aprobada', 'pendiente_revision', 'rnc_no_coincide', 'fuera_del_corte',
  'posible_duplicado', 'documento_ilegible', 'datos_incompletos', 'rechazada'
);
create type app.semaforo as enum ('verde', 'amarillo', 'rojo');
create type app.estado_acceso as enum ('pendiente', 'activo', 'inactivo', 'revocado');
create type app.estado_procesamiento as enum ('recibido', 'en_cola', 'procesando', 'procesado', 'con_errores');
create type app.estado_periodo as enum ('programado', 'abierto', 'en_cierre', 'cerrado');
create type app.prioridad as enum ('alta', 'media', 'baja');
create type app.estado_alerta as enum ('nueva', 'revisada', 'justificada', 'resuelta', 'escalada');
create type app.tipo_credito as enum ('nota_credito', 'devolucion', 'anulacion', 'ajuste');
create type app.canal as enum ('whatsapp', 'correo');
create type app.estado_notificacion as enum ('pendiente', 'enviada', 'entregada', 'fallida', 'sin_configurar');

-- ---------- Organización ----------
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  razon_social text not null,
  nombre_comercial text,
  rnc text unique check (rnc ~ '^[0-9]{9}$|^[0-9]{11}$'),  -- RNC 9 dígitos o cédula 11; null hasta que administración lo registre
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

create table public.cocinas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  provincia text not null,
  empresa_id uuid references public.empresas(id),
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

-- ---------- Roles y permisos ----------
create table public.roles (
  id text primary key,                 -- administrador_general, auditor, asistente_administrativo, encargado_cocina
  nombre text not null,
  descripcion text
);

create table public.permisos (
  id text primary key,                 -- p. ej. facturas.aprobar
  modulo text not null,
  descripcion text not null
);

create table public.rol_permisos (
  rol_id text references public.roles(id) on delete cascade,
  permiso_id text references public.permisos(id) on delete cascade,
  primary key (rol_id, permiso_id)
);

-- Usuarios de la plataforma (vinculados a auth.users de Supabase)
create table public.usuarios (
  id uuid primary key references auth.users(id),
  nombre_completo text not null,
  correo text,
  telefono text,
  rol_id text not null references public.roles(id),
  activo boolean not null default true,
  ultima_actividad timestamptz,
  creado_en timestamptz not null default now()
);

-- Ajuste individual de permisos (concede o retira sobre lo que da el rol)
create table public.usuario_permisos (
  usuario_id uuid references public.usuarios(id) on delete cascade,
  permiso_id text references public.permisos(id) on delete cascade,
  concedido boolean not null,
  primary key (usuario_id, permiso_id)
);

-- Cocinas que puede ver un usuario de administración que no tenga "cocinas.ver_todas"
create table public.usuario_cocinas (
  usuario_id uuid references public.usuarios(id) on delete cascade,
  cocina_id uuid references public.cocinas(id) on delete cascade,
  primary key (usuario_id, cocina_id)
);

create table public.encargados (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid unique references public.usuarios(id),
  cocina_id uuid not null references public.cocinas(id),
  nombre_completo text not null,
  telefono text,
  whatsapp text,
  correo text,
  usuario text unique,
  estado_acceso app.estado_acceso not null default 'pendiente',
  fecha_registro timestamptz not null default now(),
  ultima_actividad timestamptz
);
create index on public.encargados (cocina_id);

-- Enlaces personalizados de acceso. Solo se guarda el hash del token.
create table public.enlaces_acceso (
  id uuid primary key default gen_random_uuid(),
  encargado_id uuid not null references public.encargados(id),
  token_hash text not null unique,
  creado_por uuid references public.usuarios(id),
  creado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  revocado_en timestamptz,
  revocado_por uuid references public.usuarios(id),
  ultimo_uso timestamptz,
  usos integer not null default 0
);

-- ---------- Fiscal ----------
create table public.proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre_comercial text not null,
  razon_social text,
  rnc text unique check (rnc is null or rnc ~ '^[0-9]{9}$|^[0-9]{11}$'),
  telefono text,
  direccion text,
  contacto text,
  notas text,
  creado_en timestamptz not null default now()
);

-- Entidades compradoras autorizadas por cocina (RNC del COMPRADOR, nunca del proveedor)
create table public.rnc_autorizados (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null references public.cocinas(id),
  empresa_id uuid not null references public.empresas(id),
  es_excepcion boolean not null default false,
  justificacion text,
  vigente_desde date not null default current_date,
  vigente_hasta date,
  autorizado_por uuid references public.usuarios(id),
  creado_en timestamptz not null default now(),
  unique (cocina_id, empresa_id, vigente_desde),
  check (not es_excepcion or justificacion is not null)
);

-- ---------- Períodos ----------
create table public.periodos_semanales (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid references public.cocinas(id),          -- null = período general para todas
  apertura timestamptz not null,
  cierre timestamptz not null,
  estado app.estado_periodo not null default 'programado',
  cerrado_por uuid references public.usuarios(id),
  cerrado_en timestamptz,
  cierre_con_pendientes boolean not null default false,
  justificacion_cierre text,
  creado_en timestamptz not null default now(),
  check (cierre > apertura),
  check (not cierre_con_pendientes or justificacion_cierre is not null)
);
create index on public.periodos_semanales (cocina_id, apertura);

-- ---------- Recepción ----------
create table public.envios (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null references public.cocinas(id),
  encargado_id uuid not null references public.encargados(id),
  periodo_id uuid references public.periodos_semanales(id),
  recibido_en timestamptz not null default now(),       -- fecha y hora de recepción (independiente de la emisión)
  cantidad_archivos integer not null default 0,
  estado_procesamiento app.estado_procesamiento not null default 'recibido',
  fuera_de_plazo boolean not null default false,
  envio_corregido_id uuid references public.envios(id),  -- correcciones = nuevos envíos relacionados
  comentario text
);
create index on public.envios (cocina_id, recibido_en desc);

create table public.documentos (
  id uuid primary key default gen_random_uuid(),
  envio_id uuid not null references public.envios(id),
  cocina_id uuid not null references public.cocinas(id),
  ruta_storage text not null unique,                    -- {cocina_id}/{año}/{envio_id}/{archivo}
  nombre_original text not null,
  tipo_mime text not null check (tipo_mime in ('image/jpeg', 'image/png', 'application/pdf')),
  tamano_bytes bigint not null check (tamano_bytes > 0),
  sha256 text not null,                                 -- huella exacta del archivo
  huella_perceptual text,                               -- para detectar fotos repetidas aunque se recorten
  documento_original_id uuid references public.documentos(id),
  subido_en timestamptz not null default now()
);
create index on public.documentos (sha256);
create index on public.documentos (cocina_id, subido_en desc);

-- ---------- Facturas ----------
create table public.categorias_gastos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  padre_id uuid references public.categorias_gastos(id),
  orden integer not null default 0,
  activa boolean not null default true
);

create sequence public.facturas_codigo_seq;

create table public.facturas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('FAC-' || lpad(nextval('public.facturas_codigo_seq')::text, 6, '0')),
  token_qr text not null unique default encode(gen_random_bytes(16), 'hex'),
  documento_id uuid not null references public.documentos(id),
  cocina_id uuid not null references public.cocinas(id),
  periodo_id uuid references public.periodos_semanales(id),
  proveedor_id uuid references public.proveedores(id),
  -- Datos extraídos (null si no se pudieron leer: nunca se inventan)
  nombre_proveedor text,
  razon_social_proveedor text,
  rnc_proveedor text,
  razon_social_comprador text,
  rnc_comprador text,
  ncf text,
  numero_factura text,
  tipo_comprobante text,
  fecha_emision date,
  fecha_vencimiento date,
  subtotal numeric(14,2),
  descuentos numeric(14,2),
  itbis numeric(14,2),
  total_ocr numeric(14,2),
  confianza_ocr numeric(5,2) check (confianza_ocr between 0 and 100),
  datos_ocr jsonb,                                       -- respuesta original del OCR
  -- Revisión administrativa
  total_aprobado numeric(14,2),
  categoria_id uuid references public.categorias_gastos(id),
  estado app.estado_documento not null default 'pendiente_revision',
  semaforo app.semaforo not null default 'amarillo',
  ncf_validado_dgii boolean,                             -- null = no consultado; solo true tras consulta oficial
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (estado <> 'aprobada' or total_aprobado is not null),
  check (estado = 'aprobada' or total_aprobado is null)
);
create index on public.facturas (cocina_id, fecha_emision);
create index on public.facturas (ncf);
create index on public.facturas (rnc_proveedor);
create index on public.facturas (estado);

create table public.detalle_facturas (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id),
  linea integer not null,
  descripcion text,
  cantidad numeric(14,4),
  unidad text,
  producto_normalizado text,
  unidad_normalizada text,
  factor_conversion numeric(14,6),
  precio_unitario numeric(14,4),
  descuento numeric(14,2),
  itbis numeric(14,2),
  subtotal numeric(14,2),
  categoria_id uuid references public.categorias_gastos(id),
  unique (factura_id, linea)
);

create table public.auditorias_ia (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id),
  modelo text not null,
  semaforo app.semaforo not null,
  estado_sugerido app.estado_documento not null,
  hallazgos jsonb not null default '[]',
  explicacion text,
  creado_en timestamptz not null default now()
);

create table public.alertas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  prioridad app.prioridad not null,
  cocina_id uuid references public.cocinas(id),
  encargado_id uuid references public.encargados(id),
  factura_id uuid references public.facturas(id),
  documento_id uuid references public.documentos(id),
  motivo text not null,
  accion_recomendada text,
  estado app.estado_alerta not null default 'nueva',
  creado_en timestamptz not null default now()
);
create index on public.alertas (estado, prioridad);

-- Cada decisión sobre una factura (solo se agregan filas)
create table public.aprobaciones (
  id uuid primary key default gen_random_uuid(),
  factura_id uuid not null references public.facturas(id),
  usuario_id uuid not null references public.usuarios(id),
  estado_anterior app.estado_documento not null,
  estado_nuevo app.estado_documento not null,
  total_aprobado numeric(14,2),
  motivo text,
  creado_en timestamptz not null default now()
);

create table public.notas_credito (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid not null references public.cocinas(id),
  factura_original_id uuid not null references public.facturas(id),
  documento_id uuid references public.documentos(id),
  tipo app.tipo_credito not null,
  ncf text,
  ncf_modificado text,
  fecha date not null,
  monto numeric(14,2) not null check (monto > 0),
  estado app.estado_documento not null default 'pendiente_revision',
  creado_en timestamptz not null default now()
);

-- ---------- Registro inalterable ----------
create table public.actividad (
  id bigint generated always as identity primary key,
  ocurrido_en timestamptz not null default now(),
  actor_id uuid,
  actor_rol text,
  accion text not null,                -- insertar, actualizar, aprobar, rechazar, cerrar_periodo...
  entidad text not null,
  entidad_id text,
  cocina_id uuid,
  motivo text,
  estado_anterior jsonb,
  estado_nuevo jsonb,
  hash_anterior text,
  hash text not null                   -- cadena de hashes: alterar una fila rompe la cadena
);
create index on public.actividad (entidad, entidad_id);
create index on public.actividad (cocina_id, ocurrido_en desc);

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  canal app.canal not null,
  destinatario text not null,
  plantilla text not null,
  cocina_id uuid references public.cocinas(id),
  entidad text,
  entidad_id text,
  contenido jsonb,
  estado app.estado_notificacion not null default 'pendiente',
  id_mensaje_proveedor text,
  error text,
  creado_en timestamptz not null default now(),
  enviado_en timestamptz
);

create table public.historial_precios (
  id uuid primary key default gen_random_uuid(),
  producto_normalizado text not null,
  unidad_normalizada text not null,
  precio_unitario numeric(14,4) not null,
  proveedor_id uuid references public.proveedores(id),
  cocina_id uuid not null references public.cocinas(id),
  factura_id uuid not null references public.facturas(id),
  detalle_id uuid references public.detalle_facturas(id),
  fecha date not null
);
create index on public.historial_precios (producto_normalizado, fecha);

create table public.configuraciones (
  clave text primary key,
  valor jsonb not null,
  descripcion text,
  actualizado_por uuid references public.usuarios(id),
  actualizado_en timestamptz not null default now()
);
