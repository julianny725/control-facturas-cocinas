import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Building2, Radio, ScanText, ShieldCheck, TrendingUp, Truck,
  Users, CalendarClock, BadgeCheck, Bot, Archive, Wallet, FileStack, Bell,
  History, Settings, ReceiptText, MessageCircle,
} from "lucide-react";

export type ItemMenu = { href: string; etiqueta: string; icono: LucideIcon; fase?: number };
export type GrupoMenu = { titulo: string; items: ItemMenu[] };

export const MENU: GrupoMenu[] = [
  {
    titulo: "General",
    items: [
      { href: "/", etiqueta: "Dashboard ejecutivo", icono: LayoutDashboard },
      { href: "/cocinas", etiqueta: "Cocinas", icono: Building2 },
      { href: "/alertas", etiqueta: "Centro de alertas", icono: Bell },
      { href: "/monitoreo", etiqueta: "Monitoreo de envíos", icono: Radio, fase: 10 },
    ],
  },
  {
    titulo: "Documentos",
    items: [
      { href: "/facturas", etiqueta: "Facturas y OCR", icono: ScanText },
      { href: "/auditoria", etiqueta: "Auditoría inteligente", icono: ShieldCheck },
      { href: "/notas-credito", etiqueta: "Notas de crédito", icono: ReceiptText, fase: 12 },
      { href: "/archivo", etiqueta: "Archivo digital", icono: Archive },
      { href: "/expedientes", etiqueta: "Expedientes semanales", icono: FileStack, fase: 13 },
    ],
  },
  {
    titulo: "Control",
    items: [
      { href: "/suplidores", etiqueta: "Suplidores", icono: Truck },
      { href: "/precios", etiqueta: "Inteligencia de precios", icono: TrendingUp },
      { href: "/gastos", etiqueta: "Gastos y estadísticas", icono: Wallet, fase: 12 },
      { href: "/cortes", etiqueta: "Cortes semanales", icono: CalendarClock, fase: 13 },
      { href: "/cumplimiento", etiqueta: "Cumplimiento", icono: BadgeCheck, fase: 10 },
    ],
  },
  {
    titulo: "Administración",
    items: [
      { href: "/asistente", etiqueta: "Asistente IA", icono: Bot, fase: 11 },
      { href: "/encargados", etiqueta: "Encargados y accesos", icono: Users },
      { href: "/notificaciones", etiqueta: "WhatsApp y correo", icono: MessageCircle },
      { href: "/actividad", etiqueta: "Registro de actividad", icono: History, fase: 10 },
      { href: "/configuracion", etiqueta: "Configuración", icono: Settings },
    ],
  },
];

export const TODAS_LAS_RUTAS = MENU.flatMap((g) => g.items);
