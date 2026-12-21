import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { Cargando } from "@/components/sistema/Cargando";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { obtenerSesion } from "@/lib/sesion";
import { cerrarSesion } from "@/lib/acciones/sesion";

const ROLES: Record<string, string> = {
  administrador_general: "Administrador general",
  auditor: "Auditor",
  asistente_administrativo: "Asistente administrativo",
  encargado_cocina: "Encargado de cocina",
};

/** Solo el personal administrativo entra al panel. Los encargados van a su portal. */
async function Guardia({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigurado) return <>{children}</>;
  const s = await obtenerSesion();
  if (!s) redirect("/ingresar");
  if (s.rol === "encargado_cocina") redirect("/portal");
  return <>{children}</>;
}

async function PieUsuario() {
  const s = supabaseConfigurado ? await obtenerSesion() : null;
  const nombre = s?.nombre ?? "Administración General";
  const iniciales = nombre.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-dorado-500 font-semibold text-noche-900">{iniciales}</div>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium">{nombre}</p>
        <p className="text-[11px] text-white/50">{s ? ROLES[s.rol] : "Modo demostración"}</p>
      </div>
      {s && (
        <form action={cerrarSesion}>
          <button className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="size-4" /></button>
        </form>
      )}
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell demo={!supabaseConfigurado} pieUsuario={<Suspense fallback={null}><PieUsuario /></Suspense>}>
      <Suspense fallback={<Cargando />}>
        <Guardia>{children}</Guardia>
      </Suspense>
    </AppShell>
  );
}
