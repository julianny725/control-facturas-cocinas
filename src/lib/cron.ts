import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Las tareas programadas llaman con "Authorization: Bearer CRON_SECRET". */
export function cronAutorizado(req: Request) {
  const secreto = process.env.CRON_SECRET;
  const recibido = req.headers.get("authorization") ?? "";
  if (!secreto) return false;
  const a = Buffer.from(recibido), b = Buffer.from(`Bearer ${secreto}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
