import { NextResponse, type NextRequest } from "next/server";
import { crearClienteServidor } from "@/lib/supabase/server";
import { COOKIE_RECUPERAR } from "@/lib/recuperar";

/** Llegada desde el correo de recuperación: abre la sesión y pide la contraseña nueva. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const falla = () => NextResponse.redirect(new URL("/recuperar?error=1", request.url));
  if (!code) return falla();
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return falla();
  const respuesta = NextResponse.redirect(new URL("/nueva-clave", request.url));
  respuesta.cookies.set(COOKIE_RECUPERAR, data.user.id, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 900, path: "/" });
  return respuesta;
}
