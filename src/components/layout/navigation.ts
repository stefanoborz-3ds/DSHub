import {
  BarChart3,
  Bell,
  CalendarDays,
  Flag,
  FolderOpen,
  History,
  LayoutDashboard,
  ListTodo,
  MessageCircle,
  Megaphone,
  Search,
  Settings,
  Tags,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@/lib/permissions';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
  end?: boolean;
}

export const MAIN_NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays },
  { to: '/compiti', label: 'Compiti', icon: ListTodo },
  { to: '/comunicazioni', label: 'Comunicazioni', icon: Megaphone },
  { to: '/sondaggi', label: 'Sondaggi', icon: BarChart3 },
  { to: '/materiali', label: 'Materiali', icon: FolderOpen },
  { to: '/chat', label: 'Chat', icon: MessageCircle },
  { to: '/classe', label: 'Classe', icon: Users },
  { to: '/segnalazioni', label: 'Segnalazioni', icon: Flag },
];

export const SECONDARY_NAV: NavItem[] = [
  { to: '/cerca', label: 'Cerca', icon: Search },
  { to: '/notifiche', label: 'Notifiche', icon: Bell },
  { to: '/profilo', label: 'Profilo e impostazioni', icon: User },
];

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin/utenti', label: 'Utenti', icon: Users, permission: 'users.approve' },
  { to: '/admin/materie', label: 'Materie', icon: Tags, permission: 'content.manage' },
  { to: '/admin/registro', label: 'Registro attività', icon: History, permission: 'audit.view' },
  { to: '/admin/impostazioni', label: 'Impostazioni classe', icon: Settings, permission: 'settings.manage' },
];

/** Voci della barra inferiore su smartphone (le altre sono nel menu "Altro"). */
export const MOBILE_TABS = ['/', '/calendario', '/compiti', '/comunicazioni'];
