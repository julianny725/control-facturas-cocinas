/** Se vuelve a montar al cambiar de pantalla: el contenido entra con un movimiento breve. */
export default function Plantilla({ children }: { children: React.ReactNode }) {
  return <div className="entrar">{children}</div>;
}
