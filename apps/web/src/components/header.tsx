import { auth } from '@/auth/auth'
import { getEmployeeBirthdays } from '@/http/employees'
import { getStockAlertsSummary } from '@/http/stock-inventory'
import { hasAnyPermission, hasPermission } from '@/lib/permissions'
import { Building2 } from 'lucide-react'
import { BirthdayAlertsBell } from './birthday-alerts-bell'
import { MobileMenuButton } from './mobile-nav-provider'
import { ProfileButton } from './profile-button'
import { StockAlertsBell } from './stock-alerts-bell'
import { ThemeToggle } from './theme-toggle'

export async function Header() {
  const { user, token } = await auth()
  const canManageBirthdays = hasPermission(user, 'birthdays:manage')
  const canManageStock = hasAnyPermission(user, [
    'transactions:manage',
    'items:manage',
  ])

  const [birthdayAlerts, stockAlerts] = await Promise.all([
    canManageBirthdays
      ? getEmployeeBirthdays(token, {
          upcomingDays: 7,
          includePhotos: false,
        }).catch(() => null)
      : Promise.resolve(null),
    canManageStock
      ? getStockAlertsSummary(token).catch(() => null)
      : Promise.resolve(null),
  ])

  return (
    <header className="h-16 shrink-0 border-b border-surface-container bg-surface flex items-center justify-between gap-2 px-3 sm:px-6 z-20">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <MobileMenuButton />
        <span className="lg:hidden font-display text-lg font-bold text-primary truncate">
          Master Admin
        </span>
        {user.unit?.name && (
          <div className="hidden sm:flex items-center gap-2 rounded-full bg-surface-container px-3.5 py-1.5 text-xs font-medium text-on-surface-variant max-w-[240px]">
            <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="truncate">{user.unit.name}</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 sm:gap-4 ml-auto shrink-0">
        <ThemeToggle />
        {canManageStock && stockAlerts && (
          <StockAlertsBell summary={stockAlerts} />
        )}
        {canManageBirthdays && (
          <BirthdayAlertsBell
            alerts={birthdayAlerts?.upcomingAlerts ?? []}
            referenceDate={birthdayAlerts?.referenceDate ?? ''}
            todayCount={birthdayAlerts?.summary.todayCount ?? 0}
            upcomingCount={birthdayAlerts?.summary.upcomingCount ?? 0}
          />
        )}
        <ProfileButton user={user} />
      </div>
    </header>
  )
}
