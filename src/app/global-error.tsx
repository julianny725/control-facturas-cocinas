"use client";

/** Último recurso: reemplaza todo el documento, por eso no puede usar los estilos de la plataforma. */
export default function ErrorGeneral({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "20vh 24px", color: "#e6edf4", background: "#0a1524" }}>
        <title>No pudo cargar</title>
        <h1 style={{ fontSize: 22 }}>La plataforma no pudo cargar</h1>
        <p>Puede ser la conexión. Sus datos no se han perdido.</p>
        <button onClick={() => retry()} style={{ padding: "12px 20px", borderRadius: 12, border: 0, background: "#0f5c6b", color: "#fff", fontSize: 16 }}>Intentar de nuevo</button>
      </body>
    </html>
  );
}
