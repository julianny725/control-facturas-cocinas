import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { EncabezadoPagina } from "@/components/ui/Tarjeta";
import { ConectarSupabase } from "@/components/sistema/ConectarSupabase";
import { Cargando } from "@/components/sistema/Cargando";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { crearClienteServidor } from "@/lib/supabase/server";
import { cargarCocinas } from "@/lib/datos";
import { obtenerSesion } from "@/lib/sesion";
import { INICIO_CONTABLE } from "@/lib/contable";
import { hoyRD } from "@/lib/periodos";
import { PanelConfiguracion } from "@/components/configuracion/PanelConfiguracion";

export const metadata: Metadata = { title: "Configuración" };

async function Contenido() {
  const supabase = await crearClienteServidor();
  const sesion = await obtenerSesion();
  if (sesion?.rol === "contable") redirect(INICIO_CONTABLE);
  const [cocinas, empresas, autorizados, corte, roles, permisos, rolPermisos, usuarios, ajustes] = await Promise.all([
    cargarCocinas(supabase),
    supabase.from("empresas").select("id, razon_social, nombre_comercial, rnc").order("razon_social"),
    supabase.from("rnc_autorizados").select("id, cocina_id, empresa_id, es_excepcion, justificacion, vigente_desde, vigente_hasta").order("vigente_desde"),
    supabase.from("configuraciones").select("valor").eq("clave", "corte_semanal").maybeSingle(),
    supabase.from("roles").select("id, nombre, descripcion"),
    supabase.from("permisos").select("id, modulo, descripcion").order("modulo"),
    supabase.from("rol_permisos").select("rol_id, permiso_id"),
    supabase.from("usuarios").select("id, nombre_completo, correo, rol_id, activo, ultima_actividad").neq("rol_id", "encargado_cocina").order("nombre_completo"),
    supabase.from("usuario_permisos").select("usuario_id, permiso_id, concedido"),
  ]);
  return (
    <PanelConfiguracion
      cocinas={cocinas}
      empresas={empresas.data ?? []}
      autorizados={autorizados.data ?? []}
      corte={(corte.data?.valor as Record<string, string>) ?? {}}
      roles={roles.data ?? []}
      permisos={permisos.data ?? []}
      rolPermisos={rolPermisos.data ?? []}
      usuarios={usuarios.data ?? []}
      ajustes={ajustes.data ?? []}
      puede={{
        config: !!sesion?.permisos.has("configuracion.gestionar"),
        usuarios: !!sesion?.permisos.has("usuarios.gestionar"),
        permisos: !!sesion?.permisos.has("permisos.gestionar"),
      }}
      usuarioActual={sesion?.id ?? ""}
      hoy={hoyRD()}
    />
  );
}

export default function Configuracion() {
  return (
    <div className="space-y-6">
      <EncabezadoPagina antetitulo="Administración" titulo="Configuración"
        descripcion="Empresas compradoras y sus RNC, entidades autorizadas por cocina, calendario de corte, usuarios, roles y permisos. Cada cambio queda en el registro de actividad." />
      {supabaseConfigurado ? <Suspense fallback={<Cargando />}><Contenido /></Suspense> : <ConectarSupabase modulo="Configuración" />}
    </div>
  );
}
