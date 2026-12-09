'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowRightIcon,
  BoxIcon,
  CircleHelpIcon,
  LogOutIcon,
  MapPinIcon,
  PackageCheckIcon,
  SendIcon,
  ShieldAlertIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { AuthLayout } from '@/components/auth/auth-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DEMO_PORTAL_ACCOUNT, useSession } from '@/lib/auth/session'
import { useHydrated } from '@/hooks/use-hydrated'
import { repositories, useEntityList } from '@/lib/data/repository'
import type { Booking, BookingService, CustomerPortalRequest, PortalUser } from '@/lib/data/types'
import { formatBDT, formatDate, formatDateTime } from '@/lib/format'

const serviceOptions: { value: BookingService; label: string }[] = [
  { value: 'FTL', label: 'Full truckload' },
  { value: 'LTL', label: 'Less than truckload' },
  { value: 'Parcel', label: 'Parcel' },
  { value: 'Container', label: 'Container' },
]

const inputClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]'

function PortalLoginForm() {
  const router = useRouter()
  const hydrated = useHydrated()
  const portalEmail = useSession((state) => state.portalEmail)
  const login = useSession((state) => state.portalLogin)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (hydrated && portalEmail) router.replace('/portal/dashboard')
  }, [hydrated, portalEmail, router])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!login(email, password)) {
      setError('We could not sign you in. Check your email and password or contact your account administrator.')
      return
    }
    router.replace('/portal/dashboard')
  }

  return (
    <AuthLayout
      footer={
        <>
          <span>Customer access · demo data stays in this browser</span>
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">ERP staff sign in</Link>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Customer portal</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Sign in to track shipments and contact your transport team.</p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          <div className="space-y-1.5"><Label htmlFor="portal-login-email">Email</Label><Input id="portal-login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="portal-login-password">Password</Label><Input id="portal-login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></div>
          <Button type="submit" disabled={!hydrated}>Sign in to portal<ArrowRightIcon data-icon="inline-end" /></Button>
        </form>
        <div className="rounded-lg border bg-muted/30 p-3 text-sm">
          <p className="font-medium">Demo customer access</p>
          <p className="mt-1 text-muted-foreground">Email: <code className="text-foreground">{DEMO_PORTAL_ACCOUNT.email}</code></p>
          <p className="text-muted-foreground">Password: <code className="text-foreground">{DEMO_PORTAL_ACCOUNT.password}</code></p>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">This demo stores credentials in browser-local data and is not suitable for real customer accounts.</p>
      </div>
    </AuthLayout>
  )
}

function requestStatus(status: CustomerPortalRequest['requestStatus']) {
  const variant = status === 'converted' || status === 'resolved'
    ? 'default'
    : status === 'declined'
      ? 'destructive'
      : status === 'submitted'
        ? 'secondary'
        : 'outline'
  return <Badge variant={variant}>{status.replaceAll('-', ' ')}</Badge>
}

function bookingStatus(booking: Booking) {
  const status = booking.trackingEvents?.at(-1)?.status ?? booking.status
  const variant = status === 'delivered' || status === 'completed'
    ? 'default'
    : status === 'cancelled'
      ? 'destructive'
      : 'secondary'
  return <Badge variant={variant}>{status.replaceAll('-', ' ')}</Badge>
}

function PortalDashboard() {
  const router = useRouter()
  const hydrated = useHydrated()
  const portalEmail = useSession((state) => state.portalEmail)
  const portalUserId = useSession((state) => state.portalUserId)
  const logout = useSession((state) => state.portalLogout)
  const portalUsers = useEntityList('portalUsers')
  const portalSettings = useEntityList('portalSettings')
  const companies = useEntityList('companies')
  const branches = useEntityList('branches')
  const customers = useEntityList('masterData')
  const bookings = useEntityList('bookings')
  const payments = useEntityList('customerPayments')
  const requests = useEntityList('customerPortalRequests')
  const [section, setSection] = useState<'overview' | 'shipments' | 'requests'>('overview')
  const [requestType, setRequestType] = useState<'quote' | 'support'>('quote')
  const [service, setService] = useState<BookingService>('FTL')
  const [title, setTitle] = useState('')
  const [originCity, setOriginCity] = useState('')
  const [destinationCity, setDestinationCity] = useState('')
  const [pickupDate, setPickupDate] = useState('')
  const [cargoDescription, setCargoDescription] = useState('')
  const [packageCount, setPackageCount] = useState('1')
  const [weightKg, setWeightKg] = useState('')
  const [expectedValue, setExpectedValue] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const portalUser = portalUsers.find((item) => item.id === portalUserId && item.email === portalEmail) ?? null
  const isDemoAccount = portalEmail?.toLowerCase() === DEMO_PORTAL_ACCOUNT.email
  const portalCustomer = portalUser ? customers.find((item) => item.kind === 'customers' && item.id === portalUser.customerId) : null
  const demoCustomer = isDemoAccount
    ? customers.find((item) => item.kind === 'customers' && item.name.toLowerCase() === DEMO_PORTAL_ACCOUNT.customerName.toLowerCase())
    : null
  const companyId = portalUser?.companyId ?? demoCustomer?.companyId ?? companies.find((company) => company.isActive)?.id ?? ''
  const settings = portalSettings.find((item) => item.companyId === companyId && item.isActive)
  const branch = branches.find((item) => item.id === settings?.branchId && item.companyId === companyId && item.isActive)
    ?? branches.find((item) => item.companyId === companyId && item.isActive)
  const customerName = portalCustomer?.name ?? portalUser?.contactName ?? (isDemoAccount ? DEMO_PORTAL_ACCOUNT.customerName : '')
  const company = companies.find((item) => item.id === companyId)

  useEffect(() => {
    if (!hydrated) return
    if (!portalEmail) {
      router.replace('/portal/login')
      return
    }
    if (portalUserId && (!portalUser || !portalUser.isActive || portalUser.portalStatus !== 'active')) {
      logout()
      router.replace('/portal/login')
      return
    }
    if (!portalUserId && !isDemoAccount) {
      logout()
      router.replace('/portal/login')
      return
    }
    if (settings?.portalEnabled === false) {
      logout()
      router.replace('/portal/login')
    }
  }, [hydrated, portalEmail, portalUserId, portalUser, isDemoAccount, settings?.portalEnabled, logout, router])

  const ownBookings = useMemo(() => {
    if (portalUser) return bookings.filter((booking) => booking.companyId === portalUser.companyId && booking.customerId === portalUser.customerId)
    if (isDemoAccount) {
      return bookings.filter((booking) =>
        booking.customerName.trim().toLowerCase() === DEMO_PORTAL_ACCOUNT.customerName.toLowerCase() ||
        (!!demoCustomer && booking.customerId === demoCustomer.id),
      )
    }
    return []
  }, [bookings, portalUser, isDemoAccount, demoCustomer])
  const ownBookingIds = new Set(ownBookings.map((booking) => booking.id))
  const ownPayments = payments.filter((payment) =>
    payment.companyId === companyId &&
    ownBookingIds.has(payment.bookingId) &&
    (!portalUser || payment.customerId === portalUser.customerId),
  )
  const ownRequests = requests.filter((request) =>
    portalUser
      ? request.portalUserId === portalUser.id
      : isDemoAccount && request.portalEmail.toLowerCase() === DEMO_PORTAL_ACCOUNT.email,
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const activeShipments = ownBookings.filter((booking) => {
    const status = booking.trackingEvents?.at(-1)?.status ?? booking.status
    return !['delivered', 'completed', 'cancelled'].includes(status)
  })

  function signOut() {
    logout()
    router.replace('/portal/login')
  }

  function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!portalEmail || !companyId || !branch?.id || !settings?.portalEnabled && settings !== undefined) {
      toast.error('The portal is unavailable for this company. Contact your account administrator.')
      return
    }
    if (requestType === 'quote' && settings?.quoteRequestsEnabled === false) {
      toast.error('Quote requests are currently unavailable.')
      return
    }
    if (requestType === 'support' && settings?.supportRequestsEnabled === false) {
      toast.error('Support requests are currently unavailable.')
      return
    }
    const cleanTitle = title.trim() || (requestType === 'quote' ? `${originCity.trim()} to ${destinationCity.trim()}` : '')
    if (!cleanTitle || !message.trim()) {
      toast.error('Enter a request title and message.')
      return
    }
    const packages = Number(packageCount)
    const weight = Number(weightKg || 0)
    const value = Number(expectedValue || 0)
    if (requestType === 'quote' && (!originCity.trim() || !destinationCity.trim() || !pickupDate || !cargoDescription.trim())) {
      toast.error('Complete the quote route, pickup date and cargo details.')
      return
    }
    if (requestType === 'quote' && (!Number.isInteger(packages) || packages < 1 || !Number.isFinite(weight) || weight < 0 || !Number.isFinite(value) || value < 0)) {
      toast.error('Enter valid non-negative shipment quantities and value.')
      return
    }
    setSubmitting(true)
    const created = repositories.customerPortalRequests.create({
      companyId,
      branchId: branch.id,
      portalUserId: portalUser?.id,
      portalEmail: portalEmail,
      customerId: portalUser?.customerId ?? demoCustomer?.id,
      customerName,
      contactName: portalUser?.contactName ?? DEMO_PORTAL_ACCOUNT.contactName,
      requestType,
      title: cleanTitle,
      service,
      originCity: requestType === 'quote' ? originCity.trim() : '',
      destinationCity: requestType === 'quote' ? destinationCity.trim() : '',
      requestedPickupDate: requestType === 'quote' ? pickupDate : '',
      cargoDescription: requestType === 'quote' ? cargoDescription.trim() : '',
      packageCount: requestType === 'quote' ? packages : 0,
      weightKg: requestType === 'quote' ? weight : 0,
      expectedValue: requestType === 'quote' ? String(value) : '0',
      message: message.trim(),
      requestStatus: 'submitted',
    })
    setSubmitting(false)
    if (!created) {
      toast.error('Could not submit your request. Please try again.')
      return
    }
    toast.success(`Request ${created.code} submitted.`)
    setTitle('')
    setOriginCity('')
    setDestinationCity('')
    setPickupDate('')
    setCargoDescription('')
    setPackageCount('1')
    setWeightKg('')
    setExpectedValue('')
    setMessage('')
  }

  if (!hydrated || !portalEmail || (portalUserId && !portalUser) || !companyId) {
    return <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">Loading customer portal…</div>
  }
  if (!portalUser && !isDemoAccount) return null

  const totalPaid = ownPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
  return (
    <div className="min-h-svh bg-muted/20">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer Portal</p>
            <h1 className="text-xl font-semibold">{company?.name ?? 'Your transport workspace'}</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block"><p className="text-sm font-medium">{portalUser?.contactName ?? DEMO_PORTAL_ACCOUNT.contactName}</p><p className="text-xs text-muted-foreground">{portalEmail}</p></div>
            <Button variant="outline" onClick={signOut}><LogOutIcon data-icon="inline-start" />Sign out</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="rounded-xl border bg-card p-5 sm:p-6">
          <p className="text-sm text-muted-foreground">{settings?.welcomeMessage || 'Welcome to your customer portal.'}</p>
          <h2 className="mt-2 text-2xl font-semibold">Hello, {portalUser?.contactName ?? DEMO_PORTAL_ACCOUNT.contactName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{customerName}</p>
        </div>
        {settings?.portalEnabled === false && (
          <Card><CardContent className="flex items-center gap-3 py-5"><ShieldAlertIcon className="size-5 text-destructive" /><p className="text-sm">Portal access has been disabled. Contact your account administrator.</p></CardContent></Card>
        )}
        <nav className="flex flex-wrap gap-2" aria-label="Customer portal sections">
          {([
            ['overview', 'Overview'],
            ['shipments', 'My shipments'],
            ['requests', 'Requests & support'],
          ] as const).map(([key, label]) => (
            <Button key={key} size="sm" variant={section === key ? 'default' : 'outline'} aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}>{label}</Button>
          ))}
        </nav>
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Card><CardHeader className="flex flex-row items-center gap-3"><PackageCheckIcon className="size-5 text-primary" /><div><CardDescription>Total shipments</CardDescription><CardTitle className="text-2xl">{ownBookings.length}</CardTitle></div></CardHeader></Card>
              <Card><CardHeader className="flex flex-row items-center gap-3"><BoxIcon className="size-5 text-primary" /><div><CardDescription>In progress</CardDescription><CardTitle className="text-2xl">{activeShipments.length}</CardTitle></div></CardHeader></Card>
              <Card><CardHeader className="flex flex-row items-center gap-3"><CircleHelpIcon className="size-5 text-primary" /><div><CardDescription>Open requests</CardDescription><CardTitle className="text-2xl">{ownRequests.filter((request) => ['submitted', 'in-review'].includes(request.requestStatus)).length}</CardTitle></div></CardHeader></Card>
              <Card><CardHeader><CardDescription>Payments recorded</CardDescription><CardTitle className="text-2xl">{formatBDT(totalPaid)}</CardTitle></CardHeader></Card>
            </div>
            <Card>
              <CardHeader><CardTitle>Recent shipment activity</CardTitle><CardDescription>Only shipments belonging to your customer account are shown.</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {ownBookings.slice().sort((a, b) => b.pickupDate.localeCompare(a.pickupDate)).slice(0, 5).map((booking) => <ShipmentCard key={booking.id} booking={booking} />)}
                {ownBookings.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No shipments are linked to your account yet.</p>}
                {ownBookings.length > 0 && <Button variant="outline" onClick={() => setSection('shipments')}>View all shipments<ArrowRightIcon data-icon="inline-end" /></Button>}
              </CardContent>
            </Card>
            <div className="grid gap-4 lg:grid-cols-2">
              <RequestForm
                requestType={requestType}
                setRequestType={setRequestType}
                service={service}
                setService={setService}
                title={title}
                setTitle={setTitle}
                originCity={originCity}
                setOriginCity={setOriginCity}
                destinationCity={destinationCity}
                setDestinationCity={setDestinationCity}
                pickupDate={pickupDate}
                setPickupDate={setPickupDate}
                cargoDescription={cargoDescription}
                setCargoDescription={setCargoDescription}
                packageCount={packageCount}
                setPackageCount={setPackageCount}
                weightKg={weightKg}
                setWeightKg={setWeightKg}
                expectedValue={expectedValue}
                setExpectedValue={setExpectedValue}
                message={message}
                setMessage={setMessage}
                submitting={submitting}
                settings={settings}
                onSubmit={submitRequest}
              />
              <Card>
                <CardHeader><CardTitle>Recent requests</CardTitle><CardDescription>Review status and notes from your account team.</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                  {ownRequests.slice(0, 4).map((request) => <RequestRow key={request.id} request={request} />)}
                  {ownRequests.length === 0 && <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">You have not submitted any requests yet.</p>}
                  {ownRequests.length > 0 && <Button variant="outline" onClick={() => setSection('requests')}>View all requests<ArrowRightIcon data-icon="inline-end" /></Button>}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
        {section === 'shipments' && (
          <div className="space-y-4">
            <Card><CardHeader><CardTitle>My shipments</CardTitle><CardDescription>Shipment tracking is limited to bookings associated with your customer account.</CardDescription></CardHeader><CardContent className="space-y-3">
              {ownBookings.slice().sort((a, b) => b.pickupDate.localeCompare(a.pickupDate)).map((booking) => <ShipmentCard key={booking.id} booking={booking} expanded />)}
              {ownBookings.length === 0 && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No shipments are linked to your account.</p>}
            </CardContent></Card>
            {settings?.trackingEnabled === false && <p className="text-xs text-muted-foreground">Shipment tracking visibility is disabled by the company administrator.</p>}
          </div>
        )}
        {section === 'requests' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <RequestForm
              requestType={requestType}
              setRequestType={setRequestType}
              service={service}
              setService={setService}
              title={title}
              setTitle={setTitle}
              originCity={originCity}
              setOriginCity={setOriginCity}
              destinationCity={destinationCity}
              setDestinationCity={setDestinationCity}
              pickupDate={pickupDate}
              setPickupDate={setPickupDate}
              cargoDescription={cargoDescription}
              setCargoDescription={setCargoDescription}
              packageCount={packageCount}
              setPackageCount={setPackageCount}
              weightKg={weightKg}
              setWeightKg={setWeightKg}
              expectedValue={expectedValue}
              setExpectedValue={setExpectedValue}
              message={message}
              setMessage={setMessage}
              submitting={submitting}
              settings={settings}
              onSubmit={submitRequest}
            />
            <Card><CardHeader><CardTitle>Request history</CardTitle><CardDescription>Your submitted quote and support requests.</CardDescription></CardHeader><CardContent className="space-y-3">
              {ownRequests.map((request) => <RequestRow key={request.id} request={request} expanded />)}
              {ownRequests.length === 0 && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Your request history is empty.</p>}
            </CardContent></Card>
          </div>
        )}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs text-muted-foreground">
          <span>Portal account: {portalEmail}</span>
          <span>For urgent assistance, contact {settings?.supportContactEmail || settings?.supportContactPhone || 'your company representative'}.</span>
        </footer>
        <p className="text-center text-xs text-muted-foreground">Demo portal: data and credentials are browser-local, not protected by a production authentication service.</p>
      </main>
    </div>
  )
}

function ShipmentCard({ booking, expanded = false }: { booking: Booking; expanded?: boolean }) {
  const latestEvent = booking.trackingEvents?.at(-1)
  const history = booking.trackingEvents ?? []
  const payments = useEntityList('customerPayments').filter((payment) => payment.bookingId === booking.id)
  return (
    <article className="rounded-lg border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm font-semibold">{booking.trackingNumber || booking.code}</p>
          <p className="mt-1 font-medium">{booking.originCity} <ArrowRightIcon className="inline size-3.5" /> {booking.destinationCity}</p>
          <p className="mt-1 text-xs text-muted-foreground">{booking.service} · Pickup {formatDate(booking.pickupDate)} · {booking.cargoDescription}</p>
        </div>
        {bookingStatus(booking)}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><MapPinIcon className="size-3.5" />{latestEvent?.location || booking.currentLocation || 'Location not updated'}</span>
        {latestEvent && <span>Updated {formatDateTime(latestEvent.occurredAt)}</span>}
        <span>Freight {formatBDT(booking.freightCharge)}</span>
        <span>Paid {formatBDT(payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0))}</span>
      </div>
      {expanded && history.length > 0 && (
        <ol className="mt-4 space-y-3 border-l pl-4">
          {history.slice().reverse().map((event) => (
            <li key={event.id} className="relative">
              <span className="absolute -left-[21px] top-1 size-2 rounded-full bg-primary" />
              <p className="text-sm font-medium">{event.status.replaceAll('-', ' ')} · {event.location}</p>
              <p className="text-xs text-muted-foreground">{formatDateTime(event.occurredAt)}{event.note ? ` · ${event.note}` : ''}</p>
            </li>
          ))}
        </ol>
      )}
      {expanded && history.length === 0 && <p className="mt-3 text-xs text-muted-foreground">No tracking events have been recorded yet.</p>}
    </article>
  )
}

function RequestRow({ request, expanded = false }: { request: CustomerPortalRequest; expanded?: boolean }) {
  return (
    <article className="rounded-lg border bg-background p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="font-medium">{request.title}</p><p className="text-xs text-muted-foreground">{request.code} · {formatDate(request.createdAt.slice(0, 10))} · {request.requestType === 'quote' ? 'Quote request' : 'Support'}</p></div>
        {requestStatus(request.requestStatus)}
      </div>
      {expanded && <div className="mt-3 space-y-1 text-sm"><p className="text-muted-foreground">{request.message}</p>{request.requestType === 'quote' && <p className="text-xs text-muted-foreground">{request.originCity} → {request.destinationCity} · {request.service} · Pickup {formatDate(request.requestedPickupDate)}</p>}{request.reviewNote && <p className="rounded-md bg-muted/60 p-2 text-xs">Team response: {request.reviewNote}</p>}</div>}
    </article>
  )
}

type RequestFormProps = {
  requestType: 'quote' | 'support'
  setRequestType: (type: 'quote' | 'support') => void
  service: BookingService
  setService: (service: BookingService) => void
  title: string
  setTitle: (value: string) => void
  originCity: string
  setOriginCity: (value: string) => void
  destinationCity: string
  setDestinationCity: (value: string) => void
  pickupDate: string
  setPickupDate: (value: string) => void
  cargoDescription: string
  setCargoDescription: (value: string) => void
  packageCount: string
  setPackageCount: (value: string) => void
  weightKg: string
  setWeightKg: (value: string) => void
  expectedValue: string
  setExpectedValue: (value: string) => void
  message: string
  setMessage: (value: string) => void
  submitting: boolean
  settings: ReturnType<typeof useEntityList<'portalSettings'>>[number] | undefined
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

function RequestForm(props: RequestFormProps) {
  const quoteDisabled = props.settings?.quoteRequestsEnabled === false
  const supportDisabled = props.settings?.supportRequestsEnabled === false
  const allDisabled = props.settings?.portalEnabled === false
  return (
    <Card>
      <CardHeader><CardTitle>Send a request</CardTitle><CardDescription>Ask for a shipment quote or get help with an existing delivery.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={props.onSubmit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="portal-request-type">Request type</Label><select id="portal-request-type" className={inputClassName} value={props.requestType} onChange={(event) => props.setRequestType(event.target.value as 'quote' | 'support')}><option value="quote" disabled={quoteDisabled}>Quote / shipment request</option><option value="support" disabled={supportDisabled}>Support request</option></select></div>
          <div className="space-y-1.5"><Label htmlFor="portal-request-title">Subject</Label><Input id="portal-request-title" value={props.title} onChange={(event) => props.setTitle(event.target.value)} placeholder={props.requestType === 'quote' ? 'Optional — can be generated from route' : 'What do you need help with?'} /></div>
          {props.requestType === 'quote' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="portal-origin">Origin city</Label><Input id="portal-origin" required value={props.originCity} onChange={(event) => props.setOriginCity(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="portal-destination">Destination city</Label><Input id="portal-destination" required value={props.destinationCity} onChange={(event) => props.setDestinationCity(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="portal-service">Service</Label><select id="portal-service" className={inputClassName} value={props.service} onChange={(event) => props.setService(event.target.value as BookingService)}>{serviceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
                <div className="space-y-1.5"><Label htmlFor="portal-pickup-date">Requested pickup</Label><Input id="portal-pickup-date" type="date" required value={props.pickupDate} onChange={(event) => props.setPickupDate(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="portal-package-count">Packages</Label><Input id="portal-package-count" type="number" min="1" step="1" required value={props.packageCount} onChange={(event) => props.setPackageCount(event.target.value)} /></div>
                <div className="space-y-1.5"><Label htmlFor="portal-weight">Weight (kg)</Label><Input id="portal-weight" type="number" min="0" step="0.01" value={props.weightKg} onChange={(event) => props.setWeightKg(event.target.value)} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="portal-cargo">Cargo details</Label><Input id="portal-cargo" required value={props.cargoDescription} onChange={(event) => props.setCargoDescription(event.target.value)} /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="portal-value">Estimated shipment value (BDT)</Label><Input id="portal-value" type="number" min="0" step="0.01" value={props.expectedValue} onChange={(event) => props.setExpectedValue(event.target.value)} /></div>
              </div>
            </>
          )}
          <div className="space-y-1.5"><Label htmlFor="portal-message">{props.requestType === 'quote' ? 'Additional details' : 'How can we help?'}</Label><Textarea id="portal-message" required value={props.message} onChange={(event) => props.setMessage(event.target.value)} placeholder="Share the details our team should know." /></div>
          <Button type="submit" disabled={props.submitting || allDisabled || (props.requestType === 'quote' && quoteDisabled) || (props.requestType === 'support' && supportDisabled)}><SendIcon data-icon="inline-start" />{props.submitting ? 'Submitting…' : 'Submit request'}</Button>
          {allDisabled && <p className="text-xs text-muted-foreground">The portal is currently disabled by your company.</p>}
        </form>
      </CardContent>
    </Card>
  )
}

export function CustomerPortalLogin() {
  return <PortalLoginForm />
}

export function CustomerPortalDashboard() {
  return <PortalDashboard />
}
