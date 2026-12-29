"use client";

import { AlgoFallo } from "@/components/sistema/AlgoFallo";

export default function ErrorPagina({ error, retry }: { error: unknown; retry: () => void }) {
  return <AlgoFallo error={error} reintentar={retry} />;
}
