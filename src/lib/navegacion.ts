import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Building2, Radio, ScanText, ShieldCheck, TrendingUp, Truck,
  Users, CalendarClock, BadgeCheck, Bot, Archive, Wallet, FileStack, Bell,
  History, Settings, ReceiptText, MessageCircle, HandCoins, PiggyBank,
  Landmark,
} from "lucide-react";
import { rutaDeContable } from "./contable";

export type ItemMenu = { href: string; etiqueta: string; icono: LucideIcon; fase?: number };
export type GrupoMenu = { titulo: string; items: ItemMenu[] };

export const MENU: GrupoMenu[] = [
  {
    titulo: "General",
    items: [
      { href: "/", etiqueta: "Tablero general", icono: LayoutDashboard },
      { href: "/cocinas", etiqueta: "Cocinas", icono: Building2 },
      { href: "/alertas", etiqueta: "Centro de alertas", icono: Bell },
      { href: "/monitoreo", etiqueta: "Monitoreo de envíos", icono: Radio },
    ],
  },
  {
    titulo: "Documentos",
    items: [
      { href: "/facturas", etiqueta: "Facturas", icono: ScanText },
      { href: "/auditoria", etiqueta: "Auditoría inteligente", icono: ShieldCheck },
      { href: "/notas-credito", etiqueta: "Notas de crédito", icono: ReceiptText },
      { href: "/archivo", etiqueta: "Archivo digital", icono: Archive },
      { href: "/expedientes", etiqueta: "Expedientes semanales", icono: FileStack },
    ],
  },
  {
    titulo: "Control",
    items: [
      { href: "/suplidores", etiqueta: "Suplidores", icono: Truck },
      { href: "/precios", etiqueta: "Precios", icono: TrendingUp },
      { href: "/gastos", etiqueta: "Gastos y estadísticas", icono: Wallet },
      { href: "/reporte-606", etiqueta: "Reporte 606 (DGII)", icono: Landmark },
      { href: "/presupuesto", etiqueta: "Presupuesto por cocina", icono: PiggyBank },
      { href: "/cuentas-por-pagar", etiqueta: "Cuentas por pagar", icono: HandCoins },
      { href: "/cortes", etiqueta: "Cortes semanales", icono: CalendarClock },
      { href: "/cumplimiento", etiqueta: "Cumplimiento", icono: BadgeCheck },
    ],
  },
  {
    titulo: "Administración",
    items: [
      { href: "/asistente", etiqueta: "Asistente", icono: Bot },
      { href: "/encargados", etiqueta: "Encargados y accesos", icono: Users },
      { href: "/notificaciones", etiqueta: "WhatsApp y correo", icono: MessageCircle },
      { href: "/actividad", etiqueta: "Registro de actividad", icono: History },
      { href: "/configuracion", etiqueta: "Configuración", icono: Settings },
    ],
  },
];

/** El menú del contable solo tiene las pantallas de facturas y reportes. */
const MENU_CONTABLE = MENU.map((g) => ({ ...g, items: g.items.filter((i) => rutaDeContable(i.href)) })).filter((g) => g.items.length > 0);

export const menuDe = (contable: boolean) => (contable ? MENU_CONTABLE : MENU);
