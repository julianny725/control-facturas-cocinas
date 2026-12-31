/**
 * Recupera una copia de seguridad en un proyecto de Supabase NUEVO. Ver docs/COPIA-DE-SEGURIDAD.md.
 *   npm run restaurar -- CARPETA                 → escribe CARPETA/restaurar.sql
 *   NUEVO_SUPABASE_URL=… NUEVO_SUPABASE_CLAVE=… npm run restaurar -- CARPETA --subir   → además crea los accesos y sube las fotos
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gunzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { sqlDeRestauracion, type Acceso, type Datos } from "../src/lib/respaldo/restaurar-sql";

const TIPOS: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

async function subir(carpeta: string, accesos: Acceso[]) {
  const url = process.env.NUEVO_SUPABASE_URL, clave = process.env.NUEVO_SUPABASE_CLAVE;
  if (!url || !clave) throw new Error("Faltan NUEVO_SUPABASE_URL y NUEVO_SUPABASE_CLAVE.");
  const admin = createClient(url, clave, { auth: { persistSession: false } });
  for (const a of accesos) {
    const { error } = await admin.auth.admin.createUser({ ...a, email_confirm: !!a.email, phone_confirm: !!a.phone });
    if (error && !/already/i.test(error.message)) throw new Error(`Acceso ${a.id}: ${error.message}`);
  }
  const raiz = join(carpeta, "archivos");
  const rutas = existsSync(raiz) ? readdirSync(raiz, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative(raiz, join(f.parentPath, f.name)).replaceAll("\\", "/")) : [];
  for (const r of rutas) {
    const [espacio, ...resto] = r.split("/");
    const { error } = await admin.storage.from(espacio).upload(resto.join("/"), readFileSync(join(raiz, r)), { contentType: TIPOS[r.split(".").pop()!.toLowerCase()] ?? "application/octet-stream" });
    if (error && !/already exists/i.test(error.message)) throw new Error(`${r}: ${error.message}`);
  }
  console.log(`Accesos: ${accesos.length}. Archivos: ${rutas.length}.`);
}

const carpeta = process.argv[2];
if (!carpeta) throw new Error("Indique la carpeta donde descomprimió la copia.");
const texto = gunzipSync(readFileSync(join(carpeta, "datos.json.gz"))).toString("utf8");
if (process.argv.includes("--subir")) await subir(carpeta, (JSON.parse(texto) as Datos).accesos);
writeFileSync(join(carpeta, "restaurar.sql"), sqlDeRestauracion(texto));
console.log(`Listo: ${join(carpeta, "restaurar.sql")}`);
