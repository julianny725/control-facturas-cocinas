/**
 * Tablas que entran en la copia de seguridad y la columna por la que se recorren.
 * Van primero las que dependen de otras: si alguien registra algo mientras se copia,
 * lo que una fila necesita siempre queda en la copia.
 * Al crear una tabla nueva hay que agregarla aquí (npm run prueba:respaldo falla si falta).
 */
export const TABLAS: Record<string, string | string[]> = {
  actividad: "id", alertas: "id", aprobaciones: "id", auditorias_ia: "id", correcciones_factura: "id", historial_precios: "id",
  datos_606: "id", pagos_factura: "id", vencimientos_pago: "id", plazos_pago: "id", excepciones_periodo: "id", observaciones: "id",
  mensajes_entrantes: "id", notificaciones: "id", lecturas_ocr: "id", compras_cocina: "documento_id", subidas_facturas: "id", expedientes: "id",
  notas_credito: "id", detalle_facturas: "id", facturas: "id", documentos: "id", envios: "id",
  cierres_caja: "id", movimientos_caja: "id", caja_chica: "id",
  productos: "id", categorias_gastos: "id", proveedores: "id", periodos_semanales: "id", rnc_autorizados: "id",
  enlaces_acceso: "id", encargados: "id", usuario_cocinas: ["usuario_id", "cocina_id"], usuario_permisos: ["usuario_id", "permiso_id"],
  configuraciones: "clave", usuarios: "id", rol_permisos: ["rol_id", "permiso_id"], permisos: "id", roles: "id", cocinas: "id", empresas: "id",
};

/** Columnas con la ruta de un archivo guardado, y el espacio donde está. */
export const ARCHIVOS: Record<string, { columna: string; espacio: string }> = {
  documentos: { columna: "ruta_storage", espacio: "documentos" },
  expedientes: { columna: "ruta_storage", espacio: "expedientes" },
  cierres_caja: { columna: "ruta_foto", espacio: "caja-chica" },
  movimientos_caja: { columna: "ruta_foto", espacio: "caja-chica" },
  subidas_facturas: { columna: "ruta_temporal", espacio: "por-asignar" },
};
