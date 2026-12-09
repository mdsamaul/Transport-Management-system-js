import {
  ActivityIcon,
  BadgeCheckIcon,
  BarChart3Icon,
  BellIcon,
  BoxesIcon,
  BriefcaseIcon,
  Building2Icon,
  ClipboardListIcon,
  DatabaseIcon,
  FileTextIcon,
  FuelIcon,
  GaugeIcon,
  GlobeIcon,
  HandshakeIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  MapPinnedIcon,
  PackageCheckIcon,
  PiggyBankIcon,
  ReceiptIcon,
  RouteIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ShoppingCartIcon,
  TrendingUpIcon,
  TruckIcon,
  UserCogIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react'
import { en } from '@/lib/i18n/en'

export interface NavItem {
  key: string
  href: string
  labelKey: string
  permission: string
}

export interface NavGroup {
  key: string
  labelKey: string
  icon: LucideIcon
  section: keyof typeof en.sections
  href?: string
  items: NavItem[]
}

const groupMeta: Array<{ key: keyof typeof en.nav; icon: LucideIcon; section: keyof typeof en.sections }> = [
  { key: 'dashboard', icon: LayoutDashboardIcon, section: 'overview' },
  { key: 'organization', icon: Building2Icon, section: 'administration' },
  { key: 'users-security', icon: UserCogIcon, section: 'administration' },
  { key: 'master-data', icon: DatabaseIcon, section: 'administration' },
  { key: 'customers-crm', icon: HandshakeIcon, section: 'commercial' },
  { key: 'sales-quotation', icon: BriefcaseIcon, section: 'commercial' },
  { key: 'booking-shipment', icon: PackageCheckIcon, section: 'commercial' },
  { key: 'fleet', icon: TruckIcon, section: 'operations' },
  { key: 'drivers-crew', icon: UsersIcon, section: 'operations' },
  { key: 'routes-trips', icon: RouteIcon, section: 'operations' },
  { key: 'loading-dispatch', icon: ClipboardListIcon, section: 'operations' },
  { key: 'gps-tracking', icon: MapPinnedIcon, section: 'operations' },
  { key: 'fuel', icon: FuelIcon, section: 'operations' },
  { key: 'maintenance', icon: WrenchIcon, section: 'operations' },
  { key: 'inventory', icon: BoxesIcon, section: 'supplyChain' },
  { key: 'procurement', icon: ShoppingCartIcon, section: 'supplyChain' },
  { key: 'expenses', icon: ReceiptIcon, section: 'finance' },
  { key: 'accounting', icon: LandmarkIcon, section: 'finance' },
  { key: 'gp-analysis', icon: TrendingUpIcon, section: 'finance' },
  { key: 'budget', icon: PiggyBankIcon, section: 'finance' },
  { key: 'hr-payroll', icon: BadgeCheckIcon, section: 'people' },
  { key: 'reports', icon: BarChart3Icon, section: 'insights' },
  { key: 'customer-portal', icon: GlobeIcon, section: 'collaboration' },
  { key: 'notifications', icon: BellIcon, section: 'collaboration' },
  { key: 'approvals', icon: FileTextIcon, section: 'collaboration' },
  { key: 'audit-security', icon: ShieldCheckIcon, section: 'system' },
  { key: 'settings', icon: SettingsIcon, section: 'system' },
]

/** Items with a dedicated route outside /{group}/{item}. */
const hrefOverrides: Record<string, string> = {
  'customer-portal/open-portal': '/portal/login',
}

export const navGroups: NavGroup[] = groupMeta.map(({ key, icon, section }) => {
  const items = Object.keys(en.nav[key].items).map((itemKey) => ({
    key: itemKey,
    href: hrefOverrides[`${key}/${itemKey}`] ?? `/${key}/${itemKey}`,
    labelKey: `nav.${key}.items.${itemKey}`,
    permission: `${key}.${itemKey}.view`,
  }))
  return {
    key,
    labelKey: `nav.${key}.label`,
    icon,
    section,
    href: key === 'dashboard' ? '/dashboard' : undefined,
    items,
  }
})

export const sectionOrder = Object.keys(en.sections) as Array<keyof typeof en.sections>

export function findNavItem(groupKey: string, itemKey: string) {
  const group = navGroups.find((g) => g.key === groupKey)
  const item = group?.items.find((i) => i.key === itemKey)
  return group && item ? { group, item } : null
}

export function findGroupForPath(pathname: string): NavGroup | undefined {
  const segment = pathname.split('/')[1]
  return navGroups.find((g) => g.key === segment)
}

export const DashboardIcon = GaugeIcon
export const ActivityLogIcon = ActivityIcon
