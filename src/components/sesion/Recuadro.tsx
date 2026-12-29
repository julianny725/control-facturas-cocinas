export function Recuadro({ titulo, texto, children }: { titulo: string; texto?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-fondo p-6">
      <div className="w-full max-w-sm rounded-2xl border border-linea bg-white p-6 sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-noche-800">{titulo}</h1>
        {texto && <div className="mt-1.5 text-sm text-suave">{texto}</div>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
