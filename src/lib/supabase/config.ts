/** Configuración de Supabase leída del entorno. Sin estas variables la app funciona en modo demostración. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigurado = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const VARIABLES_REQUERIDAS = [
  { nombre: "NEXT_PUBLIC_SUPABASE_URL", donde: "Supabase → Project Settings → API → Project URL" },
  { nombre: "NEXT_PUBLIC_SUPABASE_ANON_KEY", donde: "Supabase → Project Settings → API Keys → publishable (sb_publishable_…) o anon" },
  { nombre: "SUPABASE_SERVICE_ROLE_KEY", donde: "Supabase → Project Settings → API Keys → secret (sb_secret_…) o service_role (secreta, solo servidor)" },
  { nombre: "NEXT_PUBLIC_APP_URL", donde: "Dirección pública de la app, p. ej. https://facturas.midominio.com" },
];
