/** Decide a qué cocina va una factura según a nombre de quién está. Si hay duda, no adivina: la elige administración. */
export type EmpresaCompradora = { razonSocial: string; rnc: string | null; cocinaId: string | null };
export type Destino = { cocinaId: string } | { cocinaId: null; sugerida: string | null; motivo: string };

const GENERICAS = new Set(["grupo", "cocina", "srl", "sas", "sa", "eirl", "inc", "corp", "corporation", "investments", "services", "de", "del", "la", "el", "y", "o"]);
const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bs\.?\s*r\.?\s*l\b\.?/g, " srl ").replace(/[^a-z0-9]+/g, " ").trim();
const propias = (t: string) => plano(t).split(" ").filter((p) => p.length > 1 && !GENERICAS.has(p));

/** Las palabras propias de la empresa aparecen todas en el nombre leído. */
function mismoNombre(leido: string, empresa: string) {
  const l = new Set(plano(leido).split(" "));
  const e = propias(empresa);
  return e.length > 0 && e.every((p) => l.has(p));
}

export function dirigirFactura(comprador: { rnc: string | null; nombre: string | null }, empresas: EmpresaCompradora[]): Destino {
  const { rnc, nombre } = comprador;
  const porNombre = nombre ? empresas.filter((e) => mismoNombre(nombre, e.razonSocial)) : [];
  const deNombre = porNombre.length === 1 ? porNombre[0] : null;
  const elegir = (motivo: string, sugerida: string | null = null): Destino => ({ cocinaId: null, sugerida, motivo });

  if (rnc) {
    const e = empresas.find((x) => x.rnc === rnc);
    if (e?.cocinaId) {
      if (deNombre && deNombre !== e) return elegir(`El RNC es de ${e.razonSocial}, pero el nombre escrito es ${nombre}.`, e.cocinaId);
      return { cocinaId: e.cocinaId };
    }
    if (e) return elegir(`Está a nombre de ${e.razonSocial}, que compra para varias cocinas.`);
    if (deNombre) return elegir(`Está a nombre de ${nombre}, pero el RNC leído (${rnc}) no es el de esa empresa.`, deNombre.cocinaId);
    return elegir(`Está a nombre de ${nombre ?? "otra empresa"} (RNC ${rnc}), que no es de ninguna de sus cocinas.`);
  }
  if (deNombre?.cocinaId) return { cocinaId: deNombre.cocinaId };
  if (deNombre) return elegir(`Está a nombre de ${deNombre.razonSocial}, que compra para varias cocinas.`);
  return elegir(nombre ? `Está a nombre de «${nombre}» y no se sabe de qué cocina es.` : "La factura no dice a nombre de qué empresa está, o no se lee.");
}
