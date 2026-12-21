-- =====================================================================
-- FASE 2 · Datos iniciales (catálogos y las seis cocinas)
-- Los RNC de las empresas compradoras NO se incluyen: los registra
-- administración desde Configuración. No se inventan datos fiscales.
-- =====================================================================
insert into public.roles (id, nombre, descripcion) values
  ('administrador_general', 'Administrador general', 'Acceso completo a cocinas, facturas, configuraciones, usuarios, reportes y auditorías.'),
  ('auditor', 'Auditor', 'Revisa documentos, consulta alertas, verifica facturas y emite observaciones.'),
  ('asistente_administrativo', 'Asistente administrativo', 'Recibe documentos, clasifica, consulta y prepara expedientes según sus permisos.'),
  ('encargado_cocina', 'Encargado de cocina', 'Envía documentos, consulta su historial y responde observaciones.');

insert into public.permisos (id, modulo, descripcion) values
  ('cocinas.ver_todas', 'Cocinas', 'Ver las seis cocinas'),
  ('documentos.recibir', 'Recepción', 'Recibir y procesar envíos'),
  ('facturas.revisar', 'Facturas', 'Marcar facturas para revisión u observación'),
  ('facturas.corregir', 'Facturas', 'Corregir datos extraídos por OCR'),
  ('facturas.aprobar', 'Facturas', 'Aprobar o rechazar facturas'),
  ('alertas.gestionar', 'Alertas', 'Revisar, justificar, resolver o escalar alertas'),
  ('proveedores.gestionar', 'Suplidores', 'Crear y editar suplidores'),
  ('categorias.gestionar', 'Categorías', 'Crear y reorganizar categorías de gasto'),
  ('encargados.gestionar', 'Encargados', 'Registrar encargados y generar enlaces de acceso'),
  ('usuarios.gestionar', 'Usuarios', 'Crear y desactivar usuarios'),
  ('permisos.gestionar', 'Usuarios', 'Cambiar roles y permisos'),
  ('periodos.gestionar', 'Cortes', 'Configurar y cerrar períodos semanales'),
  ('expedientes.generar', 'Expedientes', 'Generar e imprimir expedientes'),
  ('reportes.ver', 'Reportes', 'Ver gastos, estadísticas y reportes'),
  ('actividad.ver', 'Actividad', 'Consultar el registro de actividad'),
  ('asistente.usar', 'Asistente IA', 'Consultar al asistente inteligente'),
  ('configuracion.gestionar', 'Configuración', 'Empresas, RNC autorizados, cocinas y notificaciones');

insert into public.rol_permisos (rol_id, permiso_id)
select 'administrador_general', id from public.permisos;

insert into public.rol_permisos (rol_id, permiso_id) values
  ('auditor', 'cocinas.ver_todas'), ('auditor', 'facturas.revisar'), ('auditor', 'alertas.gestionar'),
  ('auditor', 'reportes.ver'), ('auditor', 'actividad.ver'), ('auditor', 'asistente.usar'),
  ('asistente_administrativo', 'cocinas.ver_todas'), ('asistente_administrativo', 'documentos.recibir'),
  ('asistente_administrativo', 'facturas.corregir'), ('asistente_administrativo', 'expedientes.generar'),
  ('asistente_administrativo', 'reportes.ver');

insert into public.empresas (razon_social, nombre_comercial) values
  ('Soy de Villa', 'Soy de Villa'),
  ('Grupo Verneti', 'Grupo Verneti'),
  ('Hiltan Investments SRL', 'Hiltan Investments'),
  ('Nonspill Corporation SRL', 'Nonspill Corporation'),
  ('O Neal Green Services SRL', 'O Neal Green Services'),
  ('Grupo Blanco CAB SRL', 'Grupo Blanco CAB');

insert into public.cocinas (codigo, nombre, provincia, empresa_id)
select v.codigo, v.nombre, v.provincia, e.id
from (values
  ('SDV', 'Cocina Soy de Villa', 'La Romana', 'Soy de Villa'),
  ('VRN', 'Cocina Grupo Verneti', 'La Romana', 'Grupo Verneti'),
  ('HLT', 'Cocina Hiltan Investments SRL', 'San Pedro de Macorís', 'Hiltan Investments SRL'),
  ('NSP', 'Cocina Nonspill Corporation SRL', 'San Pedro de Macorís', 'Nonspill Corporation SRL'),
  ('ONG', 'Cocina O Neal Green Services SRL', 'Higüey, La Altagracia', 'O Neal Green Services SRL'),
  ('GBC', 'Cocina Grupo Blanco CAB SRL', 'Higüey, La Altagracia', 'Grupo Blanco CAB SRL')
) as v(codigo, nombre, provincia, razon)
join public.empresas e on e.razon_social = v.razon;

-- Cada cocina queda autorizada para facturar a su propia empresa (el RNC se completa en Configuración)
insert into public.rnc_autorizados (cocina_id, empresa_id) select id, empresa_id from public.cocinas;

insert into public.categorias_gastos (nombre, orden)
select nombre, ord from unnest(array[
  'Alimentos','Carnes','Pollo','Pescados','Vegetales','Frutas','Víveres','Arroz y granos','Aceites','Condimentos',
  'Productos de limpieza','Fumigación','Combustible','Materiales','Desechables','Servicios','Mantenimiento','Otros'
]) with ordinality as t(nombre, ord);

insert into public.configuraciones (clave, valor, descripcion) values
  ('corte_semanal', '{"dia_inicio": "lunes", "hora_inicio": "00:00", "dia_cierre": "domingo", "hora_limite": "23:59", "zona_horaria": "America/Santo_Domingo"}', 'Calendario administrativo por defecto. Editable.'),
  ('enlaces_acceso', '{"dias_validez": 30}', 'Validez de los enlaces personalizados de encargados.'),
  ('archivos', '{"tamano_maximo_mb": 50, "tipos": ["image/jpeg", "image/png", "application/pdf"]}', 'Límite técnico real por archivo (ajustable según el plan de Supabase).'),
  ('alertas_precio', '{"aumento_porcentual": 10, "diferencia_entre_cocinas": 15}', 'Umbrales de alertas de precios.'),
  ('notificaciones', '{"correo_destinatarios": [], "whatsapp_activo": false, "correo_activo": false}', 'Se activa al configurar las credenciales.');
