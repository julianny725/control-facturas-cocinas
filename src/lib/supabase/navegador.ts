"use client";

import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

let cliente: ReturnType<typeof createBrowserClient> | null = null;

/** Cliente de Supabase en el navegador (misma sesión que el servidor, vía cookies). */
export function clienteNavegador() {
  cliente ??= createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  return cliente;
}
