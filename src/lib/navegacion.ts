import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Building2, Radio, ScanText, ShieldCheck, TrendingUp, Truck,
  Users, CalendarClock, BadgeCheck, Bot, Archive, Wallet, FileStack, Bell,
  History, Settings, ReceiptText, MessageCircle, HandCoins, PiggyBank,
  Landmark, Coins, CalendarDays, Upload, Beef, DatabaseBackup,
} from "lucide-react";

export type ItemMenu = { href: string; etiqueta: string; icono: LucideIcon; fase?: number };
export type GrupoMenu = { titulo: string; items: ItemMenu[] };

export const MENU: GrupoMenu[] = [
  {
    titulo: "General",
    items: [
      { href: "/", etiqueta: "Tablero general", icono: LayoutDashboard },
      { href: "/cocinas", etiqueta: "Cocinas", icono: Building2 },
      { href: "/betaagro", etiqueta: "Betaagro", icono: Beef },
      { href: "/alertas", etiqueta: "Centro de alertas", icono: Bell },
      { href: "/monitoreo", etiqueta: "Monitoreo de envíos", icono: Radio },
    ],
  },
  {
    titulo: "Documentos",
    items: [
      { href: "/subir-facturas", etiqueta: "Subir facturas", icono: Upload },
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
      { href: "/calendario-pagos", etiqueta: "Calendario de pagos", icono: CalendarDays },
      { href: "/caja-chica", etiqueta: "Caja chica", icono: Coins },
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
      { href: "/respaldo", etiqueta: "Copia de seguridad", icono: DatabaseBackup },
      { href: "/configuracion", etiqueta: "Configuración", icono: Settings },
    ],
  },
];

export const TODAS_LAS_RUTAS = MENU.flatMap((g) => g.items);
