/** Dirección pública de los enlaces personales. Correr con: npm run prueba:enlaces */
import assert from "node:assert/strict";
import { urlBase } from "../src/lib/enlaces";

const caso = (vercel: string | undefined, app: string | undefined, esperado: string) => {
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.NEXT_PUBLIC_APP_URL;
  if (vercel !== undefined) process.env.VERCEL_PROJECT_PRODUCTION_URL = vercel;
  if (app !== undefined) process.env.NEXT_PUBLIC_APP_URL = app;
  assert.equal(urlBase(), esperado, `vercel=${vercel} app=${app}`);
};

caso("app.vercel.app", undefined, "https://app.vercel.app"); // falta NEXT_PUBLIC_APP_URL
caso("app.vercel.app", "http://localhost:3000", "https://app.vercel.app");
caso("app.vercel.app", "https://mal-escrito.vercel.app", "https://app.vercel.app");
caso(undefined, " https://facturas.ejemplo.com/ ", "https://facturas.ejemplo.com");
caso(undefined, "facturas.ejemplo.com", "https://facturas.ejemplo.com");
caso(undefined, "", "http://localhost:3000");
caso(undefined, undefined, "http://localhost:3000");
console.log("enlaces: 7 casos correctos");
