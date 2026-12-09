import Image from 'next/image'
import Link from 'next/link'
import { BrandMark } from '@/components/shell/brand-mark'

export function AuthLayout({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-8 px-6 py-8 sm:px-10">
        <Link href="/login" className="w-fit rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandMark />
        </Link>
        <main className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          {footer ?? <span>Demo authentication · data is stored in this browser only</span>}
        </footer>
      </div>
      <div className="relative hidden overflow-hidden bg-sidebar lg:block">
        <Image
          src="/images/auth-fleet.png"
          alt="Covered cargo trucks on a Bangladesh highway at dusk"
          fill
          priority
          sizes="55vw"
          className="object-cover opacity-80"
        />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 bg-sidebar/85 p-10 text-sidebar-foreground backdrop-blur-sm">
          <p className="text-2xl leading-snug font-semibold tracking-tight text-balance text-sidebar-accent-foreground">
            Every booking, trip and taka — from Benapole to Chattogram port.
          </p>
          <p className="max-w-md text-sm leading-relaxed text-pretty text-sidebar-foreground/75">
            Fleet, dispatch, warehousing and double-entry finance in one workspace, with gross profit tracked by branch, customer and trip.
          </p>
        </div>
      </div>
    </div>
  )
}
