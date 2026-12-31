import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// /api/ocr, /api/notificaciones y /api/respaldo se protegen con CRON_SECRET; /api/whatsapp con la firma de Meta.
const PUBLICAS = ["/ingresar", "/recuperar", "/acceso", "/qr", "/api/ocr", "/api/notificaciones", "/api/respaldo", "/api/whatsapp"];

/** Renueva la sesión de Supabase en cada solicitud y protege el panel administrativo. */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !clave) return NextResponse.next(); // modo demostración

  let respuesta = NextResponse.next({ request });
  const supabase = createServerClient(url, clave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) => respuesta.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const ruta = request.nextUrl.pathname;
  const esPublica = PUBLICAS.some((p) => ruta === p || ruta.startsWith(p + "/"));

  if (!data?.claims && !esPublica) {
    const destino = request.nextUrl.clone();
    if (ruta === "/portal") { // el encargado no tiene contraseña: se le explica cómo volver a entrar
      destino.pathname = "/acceso/invalido";
      destino.search = "?motivo=sesion";
      return NextResponse.redirect(destino);
    }
    destino.pathname = "/ingresar";
    destino.search = ruta === "/" ? "" : `?volver=${encodeURIComponent(ruta)}`;
    return NextResponse.redirect(destino);
  }
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
