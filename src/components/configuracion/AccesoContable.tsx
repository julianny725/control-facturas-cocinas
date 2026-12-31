"use client";

import { useState, useTransition } from "react";
import { Calculator, Check, Copy } from "lucide-react";
import { Boton, Tarjeta } from "@/components/ui/Tarjeta";
import { DialogoConfirmacion } from "@/components/ui/DialogoConfirmacion";
import { FaltaActualizacion } from "@/components/sistema/FaltaActualizacion";
import { crearUsuario } from "@/lib/acciones/configuracion";

const campo = "h-10 w-full rounded-xl border border-linea bg-panel px-3 text-sm outline-none focus:border-petroleo-400";

/** Contraseña temporal sin letras que se confundan al dictarla (0/O, 1/l). */
function claveTemporal() {
  const letras = "abcdefghjkmnpqrstuvwxyz23456789";
  const n = crypto.getRandomValues(new Uint32Array(12));
  return [...n].map((x) => letras[x % letras.length]).join("").replace(/(.{4})(?=.)/g, "$1-");
}

/** Crea el usuario del contable y deja listo el mensaje con sus datos de entrada. */
export function AccesoContable({ instalado }: { instalado: boolean }) {
  const [datos, setDatos] = useState<{ nombre: string; correo: string; clave: string } | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pendiente, iniciar] = useTransition();
  if (!instalado) return <FaltaActualizacion archivo="acceso-contable.sql" />;

  const crear = () => datos && !pendiente && iniciar(async () => {
    const r = await crearUsuario(datos.nombre, datos.correo.trim(), "contable", datos.clave);
    if (!r.ok) { setError(r.error); return; }
    setMensaje(`Hola, ${datos.nombre.trim()}. Este es su acceso para ver y descargar las facturas y los reportes:\n\nDirección: ${window.location.origin}\nCorreo: ${datos.correo.trim().toLowerCase()}\nContraseña temporal: ${datos.clave}\n\nAl entrar, cámbiela con el botón de la llave que está abajo en el menú.`);
    setCopiado(false);
    setDatos(null);
  });
  const copiar = async () => {
    try { await navigator.clipboard.writeText(mensaje!); setCopiado(true); } catch { setCopiado(false); }
  };

  return (
    <Tarjeta titulo="Acceso para su contable" subtitulo="Entra solo a ver y descargar facturas, notas de crédito, expedientes, gastos, cuentas por pagar y el 606. No puede cambiar nada."
      accion={<Boton onClick={() => { setError(null); setDatos({ nombre: "", correo: "", clave: claveTemporal() }); }}><Calculator className="size-4" /> Dar acceso</Boton>}>
      {mensaje ? (
        <div role="status">
          <p className="text-sm font-medium text-verde-600">Acceso creado. Copie este mensaje y mándeselo a su contable; la contraseña no se vuelve a mostrar.</p>
          <pre className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-linea bg-fondo p-4 font-sans text-sm text-noche-800">{mensaje}</pre>
          <Boton variante="secundario" className="mt-3" onClick={copiar}>{copiado ? <Check className="size-4" /> : <Copy className="size-4" />} {copiado ? "Copiado" : "Copiar mensaje"}</Boton>
        </div>
      ) : <p className="text-sm text-suave">Para quitarle el acceso, pulse «Desactivar» junto a su nombre en la lista de abajo.</p>}

      <DialogoConfirmacion abierto={datos !== null} titulo="Dar acceso a su contable" mensaje="Podrá ver las seis cocinas, pero no cambiar nada."
        textoConfirmar={pendiente ? "Creando…" : "Crear acceso"} onCancelar={() => setDatos(null)} onConfirmar={crear}>
        {datos && (
          <div className="grid gap-3">
            <label className="text-xs font-medium text-noche-700">Nombre<input className={`${campo} mt-1`} value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} /></label>
            <label className="text-xs font-medium text-noche-700">Correo<input type="email" className={`${campo} mt-1`} value={datos.correo} onChange={(e) => setDatos({ ...datos, correo: e.target.value })} /></label>
            <label className="text-xs font-medium text-noche-700">Contraseña temporal (puede cambiarla)<input autoComplete="new-password" className={`${campo} mt-1 font-mono`} value={datos.clave} onChange={(e) => setDatos({ ...datos, clave: e.target.value })} /></label>
            {error && <p role="alert" className="rounded-xl bg-rojo-50 px-3 py-2 text-sm text-rojo-600">{error}</p>}
          </div>
        )}
      </DialogoConfirmacion>
    </Tarjeta>
  );
}
