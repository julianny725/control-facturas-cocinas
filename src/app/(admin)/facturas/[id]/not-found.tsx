import { NoEncontrado } from "@/components/sistema/NoEncontrado";

export default function FacturaNoEncontrada() {
  return <NoEncontrado titulo="No encontramos esta factura" texto="El enlace está incompleto, o la factura es de una cocina que usted no puede ver." href="/facturas" enlace="Ver las facturas" />;
}
