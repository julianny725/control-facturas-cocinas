/**
 * El contable entra solo a ver y descargar. La base de datos es la que impide los cambios
 * (app.tiene_permiso); estas listas deciden qué pantallas y casillas se le muestran.
 */
export const PERMISOS_CONTABLE = ["cocinas.ver_todas", "reportes.ver"];

export const INICIO_CONTABLE = "/facturas";
const RUTAS_CONTABLE = ["/facturas", "/notas-credito", "/archivo", "/expedientes", "/gastos", "/reporte-606", "/cuentas-por-pagar", "/cortes", "/cuenta"];

export const rutaDeContable = (ruta: string) => RUTAS_CONTABLE.some((r) => ruta === r || ruta.startsWith(`${r}/`));
