import { auth } from '@/auth/auth'
import { Header } from '@/components/header'
import { MobileNavProvider } from '@/components/mobile-nav-provider'
import { Sidebar } from '@/components/sidebar'
import { redirect } from 'next/navigation'

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { user } = await auth()

  if (user.forcePasswordChange) {
    redirect('/auth/change-password')
  }

  return (
    <MobileNavProvider>
      <div className="flex h-dvh w-full overflow-hidden bg-background">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 md:p-8 min-w-0">
            {children}
          </main>
        </div>
      </div>
    </MobileNavProvider>
  )
}
