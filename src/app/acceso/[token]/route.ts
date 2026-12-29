import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/enlaces";
import { obtenerSesion } from "@/lib/sesion";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseConfigurado } from "@/lib/supabase/config";

/**
 * Entrada del encargado desde su enlace personal (WhatsApp).
 * Valida que el enlace exista, no haya expirado ni sido revocado y que el
 * encargado esté activo; luego abre una sesión de Supabase para esa persona.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/acceso/[token]">) {
  const { token } = await ctx.params;
  const rechazo = (motivo: string) => NextResponse.redirect(new URL(`/acceso/invalido?motivo=${motivo}`, request.url));
  if (!supabaseConfigurado || !/^[A-Za-z0-9_-]{43}$/.test(token)) return rechazo("enlace");

  const admin = crearClienteAdmin();
  const { data: enlace } = await admin
    .from("enlaces_acceso")
    .select("id, expira_en, revocado_en, usos, encargados(id, estado_acceso, usuario_id)")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  const enc = enlace?.encargados as unknown as { id: string; estado_acceso: string; usuario_id: string | null } | null;
  if (!enlace || !enc) return rechazo("enlace");
  if (enlace.revocado_en) return rechazo("revocado");
  if (new Date(enlace.expira_en) < new Date()) return rechazo("expirado");
  if (enc.estado_acceso !== "activo" || !enc.usuario_id) return rechazo("inactivo");

  // Si en este navegador hay una cuenta de administración abierta, no se reemplaza sin preguntar.
  if (request.nextUrl.searchParams.get("cambiar") !== "si") {
    const actual = await obtenerSesion();
    if (actual && actual.rol !== "encargado_cocina") return NextResponse.redirect(new URL(`/acceso/cambiar?enlace=${token}`, request.url));
  }

  const { data: usuario } = await admin.auth.admin.getUserById(enc.usuario_id);
  const email = usuario?.user?.email;
  if (!email) return rechazo("cuenta");
  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !link.properties?.hashed_token) return rechazo("cuenta");

  const respuesta = NextResponse.redirect(new URL("/portal", request.url));
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => lista.forEach(({ name, value, options }) => respuesta.cookies.set(name, value, options)),
    },
  });
  const { error: e2 } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (e2) return rechazo("cuenta");

  const ahora = new Date().toISOString();
  await Promise.all([
    admin.from("enlaces_acceso").update({ usos: (enlace.usos ?? 0) + 1, ultimo_uso: ahora }).eq("id", enlace.id),
    admin.from("encargados").update({ ultima_actividad: ahora }).eq("id", enc.id),
  ]);
  return respuesta;
}
