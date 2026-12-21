import type { Metadata } from "next";
import { CentroAlertas } from "@/components/alertas/CentroAlertas";

export const metadata: Metadata = { title: "Centro de alertas" };

export default function Alertas() {
  return <CentroAlertas />;
}
