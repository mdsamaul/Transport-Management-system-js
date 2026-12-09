'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  PackageCheckIcon,
  PlusIcon,
  TruckIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { repositories, nextDocumentNumber, useEntityList } from '@/lib/data/repository'
import { useCurrentUser } from '@/lib/auth/permissions'
import type { Booking, BookingCostBreakdown, BookingPaymentTerm, BookingService } from '@/lib/data/types'

const steps = [
  { title: 'Customer & route', description: 'Who is shipping and where the cargo is going?' },
  { title: 'Cargo & service', description: 'Describe the cargo and choose a transport service.' },
  { title: 'Schedule & pricing', description: 'Set collection dates, customer charge, and company trip costs.' },
  { title: 'Review & confirm', description: 'Check the details before confirming the booking.' },
] as const

const costFields: Array<{ key: keyof BookingCostBreakdown; label: string }> = [
  { key: 'fuel', label: 'Fuel' },
  { key: 'roadFees', label: 'Toll, ferry & road fees' },
  { key: 'vehicle', label: 'Vehicle hire / maintenance' },
  { key: 'driver', label: 'Driver & helper' },
  { key: 'loadingUnloading', label: 'Loading & unloading' },
  { key: 'handling', label: 'Handling / packaging' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'other', label: 'Other trip costs' },
]

type BookingDraft = Omit<
  Booking,
  | 'id'
  | 'code'
  | 'status'
  | 'isActive'
  | 'createdBy'
  | 'createdAt'
  | 'updatedAt'
  | 'updatedBy'
  | 'packageCount'
  | 'weightKg'
  | 'freightCharge'
  | 'advanceAmount'
> & {
  packageCount: string
  weightKg: string
  freightCharge: string
  advanceAmount: string
}

type FieldErrors = Partial<Record<keyof BookingDraft | keyof BookingCostBreakdown, string>>

function localDate(offset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function getCustomerPaymentTerm(value?: string): BookingPaymentTerm | undefined {
  if (value === 'Prepaid' || value === 'Collect' || value === 'Credit') return value
  return undefined
}

function createDraft(companyId = '', branchId = ''): BookingDraft {
  return {
    companyId,
    branchId,
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    originCity: '',
    destinationCity: '',
    pickupAddress: '',
    deliveryAddress: '',
    service: 'FTL',
    cargoDescription: '',
    packageCount: '1',
    weightKg: '',
    vehicleType: 'Covered truck',
    pickupDate: localDate(1),
    deliveryDate: localDate(2),
    freightCharge: '',
    advanceAmount: '0',
    costBreakdown: {
      fuel: '0',
      roadFees: '0',
      vehicle: '0',
      driver: '0',
      loadingUnloading: '0',
      handling: '0',
      insurance: '0',
      other: '0',
    },
    paymentTerm: 'Prepaid',
    notes: '',
  }
}

function getTripCost(costBreakdown?: BookingCostBreakdown): Decimal | null {
  if (!costBreakdown) return null
  const amounts = costFields.map(({ key }) => String(costBreakdown[key] ?? '').trim() || '0')
  if (amounts.some((amount) => !Number.isFinite(Number(amount)) || Number(amount) < 0)) return null
  return amounts.reduce((total, amount) => total.plus(amount), new Decimal(0))
}

function getEstimatedProfit(freightCharge: string, costBreakdown?: BookingCostBreakdown): Decimal | null {
  const tripCost = getTripCost(costBreakdown)
  if (!tripCost || !Number.isFinite(Number(freightCharge)) || Number(freightCharge) <= 0) return null
  return new Decimal(freightCharge).minus(tripCost)
}

function normalizeCostBreakdown(costs: BookingCostBreakdown): BookingCostBreakdown {
  return {
    fuel: new Decimal(costs.fuel.trim() || 0).toFixed(2),
    roadFees: new Decimal(costs.roadFees.trim() || 0).toFixed(2),
    vehicle: new Decimal(costs.vehicle.trim() || 0).toFixed(2),
    driver: new Decimal(costs.driver.trim() || 0).toFixed(2),
    loadingUnloading: new Decimal(costs.loadingUnloading.trim() || 0).toFixed(2),
    handling: new Decimal(costs.handling.trim() || 0).toFixed(2),
    insurance: new Decimal(costs.insurance.trim() || 0).toFixed(2),
    other: new Decimal(costs.other.trim() || 0).toFixed(2),
  }
}

function getBookingsTripCost(bookings: Booking[]): Decimal | null {
  let total = new Decimal(0)
  for (const booking of bookings) {
    const tripCost = getTripCost(booking.costBreakdown)
    if (!tripCost) return null
    total = total.plus(tripCost)
  }
  return total
}

function getBookingsEstimatedProfit(bookings: Booking[]): Decimal | null {
  let total = new Decimal(0)
  for (const booking of bookings) {
    const profit = getEstimatedProfit(booking.freightCharge, booking.costBreakdown)
    if (!profit) return null
    total = total.plus(profit)
  }
  return total
}

function validateStep(step: number, draft: BookingDraft): FieldErrors {
  const errors: FieldErrors = {}
  if (step === 0) {
    if (!draft.companyId) errors.companyId = 'Select a company.'
    if (!draft.branchId) errors.branchId = 'Select a branch.'
    if (!draft.customerName.trim()) errors.customerName = 'Enter the customer name.'
    if (!draft.customerPhone.trim()) {
      errors.customerPhone = 'Enter a contact number.'
    } else if (!/^01[3-9]\d{8}$/.test(draft.customerPhone.replace(/\D/g, ''))) {
      errors.customerPhone = 'Enter a valid Bangladesh mobile number.'
    }
    if (draft.customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.customerEmail)) {
      errors.customerEmail = 'Enter a valid email address.'
    }
    if (!draft.originCity.trim()) errors.originCity = 'Enter the pickup city.'
    if (!draft.destinationCity.trim()) errors.destinationCity = 'Enter the delivery city.'
    if (
      draft.originCity.trim() &&
      draft.destinationCity.trim() &&
      draft.originCity.trim().toLowerCase() === draft.destinationCity.trim().toLowerCase()
    ) {
      errors.destinationCity = 'Delivery city must be different from pickup city.'
    }
    if (!draft.pickupAddress.trim()) errors.pickupAddress = 'Enter the pickup address.'
    if (!draft.deliveryAddress.trim()) errors.deliveryAddress = 'Enter the delivery address.'
  }
  if (step === 1) {
    if (!draft.cargoDescription.trim()) errors.cargoDescription = 'Describe the cargo.'
    if (!Number.isInteger(Number(draft.packageCount)) || Number(draft.packageCount) < 1) {
      errors.packageCount = 'Enter at least one package.'
    }
    if (!Number.isFinite(Number(draft.weightKg)) || Number(draft.weightKg) <= 0) {
      errors.weightKg = 'Enter a weight greater than zero.'
    }
  }
  if (step === 2) {
    if (!draft.pickupDate) errors.pickupDate = 'Choose a pickup date.'
    else if (draft.pickupDate < localDate()) errors.pickupDate = 'Pickup date cannot be in the past.'
    if (!draft.deliveryDate) errors.deliveryDate = 'Choose an expected delivery date.'
    if (draft.pickupDate && draft.deliveryDate && draft.deliveryDate < draft.pickupDate) {
      errors.deliveryDate = 'Delivery date cannot be before pickup.'
    }
    if (!Number.isFinite(Number(draft.freightCharge)) || Number(draft.freightCharge) <= 0) {
      errors.freightCharge = 'Enter a freight charge greater than zero.'
    }
    if (!Number.isFinite(Number(draft.advanceAmount)) || Number(draft.advanceAmount) < 0) {
      errors.advanceAmount = 'Advance cannot be negative.'
    } else if (Number(draft.advanceAmount) > Number(draft.freightCharge)) {
      errors.advanceAmount = 'Advance cannot exceed the freight charge.'
    }
    for (const { key, label } of costFields) {
      const amount = draft.costBreakdown[key] ?? ''
      if (!Number.isFinite(Number(amount)) || Number(amount) < 0) {
        errors[key] = `${label} must be zero or a positive amount.`
      }
    }
  }
  return errors
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  required = false,
  error,
  min,
  step,
  suggestions,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  required?: boolean
  error?: string
  min?: string
  step?: string
  suggestions?: string[]
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        step={step}
        list={suggestions?.length ? `${id}-suggestions` : undefined}
        aria-invalid={Boolean(error)}
        className="bg-background"
      />
      {suggestions?.length ? (
        <datalist id={`${id}-suggestions`}>
          {suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
      ) : null}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function SelectField<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  required = false,
  error,
}: {
  id: string
  label: string
  value: T
  onChange: (value: T) => void
  options: Array<{ value: T; label: string }>
  required?: boolean
  error?: string
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        aria-invalid={Boolean(error)}
        className="flex h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-h-20 bg-background"
      />
    </div>
  )
}

function formatMoney(value: string | number) {
  return `৳${Number(value).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`
}

function formatOptionalMoney(value: Decimal | null) {
  return value ? formatMoney(value.toFixed(2)) : '—'
}

function formatDate(value: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`))
}

export function BookingWizard() {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter((company) => company.isActive && (!user || user.companyIds.includes(company.id)))
  const branches = useEntityList('branches').filter((branch) => branch.isActive && (!user || user.companyIds.includes(branch.companyId)))
  const masterData = useEntityList('masterData')
  const defaultCompanyId = companies.find((company) => company.id === user?.defaultCompanyId)?.id ?? companies[0]?.id ?? ''
  const defaultBranchId =
    branches.find((branch) => branch.id === user?.defaultBranchId && branch.companyId === defaultCompanyId)?.id ??
    branches.find((branch) => branch.companyId === defaultCompanyId)?.id ??
    ''
  const [draft, setDraft] = useState(() => createDraft(defaultCompanyId, defaultBranchId))
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [booking, setBooking] = useState<Booking | null>(null)

  const companyBranches = branches.filter((branch) => branch.companyId === draft.companyId)
  const scopedMasterData = masterData.filter(
    (record) => record.isActive && (!record.companyId || record.companyId === draft.companyId),
  )
  const customerSuggestions = scopedMasterData.filter((record) => record.kind === 'customers').map((record) => record.name)
  const locationSuggestions = [...new Set(
    scopedMasterData.filter((record) => record.kind === 'locations' && record.city).map((record) => record.city as string),
  )]
  const configuredVehicleTypes = scopedMasterData.filter((record) => record.kind === 'vehicle-types').map((record) => record.name)
  const vehicleOptions = [...new Set(['Covered truck', 'Open truck', 'Container truck', 'Mini truck', ...configuredVehicleTypes])]
    .map((vehicleType) => ({ value: vehicleType, label: vehicleType }))
  const tripCost = getTripCost(draft.costBreakdown)
  const estimatedProfit = getEstimatedProfit(draft.freightCharge, draft.costBreakdown)
  const estimatedMargin =
    estimatedProfit && Number(draft.freightCharge) > 0
      ? estimatedProfit.dividedBy(draft.freightCharge).times(100).toFixed(1)
      : null
  const update = <K extends keyof BookingDraft>(key: K, value: BookingDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }
  const updateCustomerName = (customerName: string) => {
    const matchesCustomer = (record: (typeof scopedMasterData)[number]) =>
      record.kind === 'customers' && record.name.trim().toLowerCase() === customerName.trim().toLowerCase()
    const customer =
      scopedMasterData.find((record) => matchesCustomer(record) && record.companyId === draft.companyId) ??
      scopedMasterData.find((record) => matchesCustomer(record) && !record.companyId)
    setDraft((current) => ({
      ...current,
      customerName,
      customerId: customer?.id,
      paymentTerm: getCustomerPaymentTerm(customer?.paymentTerm) ?? current.paymentTerm,
    }))
    setErrors((current) => ({ ...current, customerName: undefined }))
  }
  const updateCost = (key: keyof BookingCostBreakdown, value: string) => {
    setDraft((current) => ({ ...current, costBreakdown: { ...current.costBreakdown, [key]: value } }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const moveToNextStep = () => {
    const nextErrors = validateStep(step, draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      toast.error('Please check the required booking details.')
      return
    }
    setStep((current) => Math.min(current + 1, steps.length - 1))
  }

  const confirmBooking = () => {
    const nextErrors = validateStep(2, draft)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setStep(2)
      toast.error('Please correct the schedule and pricing details.')
      return
    }

    const created = repositories.bookings.create({
      ...draft,
      packageCount: Number(draft.packageCount),
      weightKg: Number(draft.weightKg),
      freightCharge: new Decimal(draft.freightCharge).toFixed(2),
      advanceAmount: new Decimal(draft.advanceAmount.trim() || 0).toFixed(2),
      costBreakdown: normalizeCostBreakdown(draft.costBreakdown),
      code: nextDocumentNumber('BKG', new Date(), draft.companyId),
      status: 'confirmed',
    })
    setBooking(created)
    toast.success(`Booking ${created.code} confirmed.`)
  }

  const startAnother = () => {
    setDraft(createDraft(defaultCompanyId, defaultBranchId))
    setErrors({})
    setBooking(null)
    setStep(0)
  }

  if (booking) {
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <PageHeader title="Booking confirmed" description="Your booking has been saved in this browser." />
        <Card>
          <CardContent className="flex flex-col items-center gap-5 py-10 text-center">
            <CheckCircle2Icon className="size-14 text-success" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-xl font-semibold">Booking {booking.code} is ready</h2>
              <p className="text-sm text-muted-foreground">
                {booking.customerName} · {booking.originCity} to {booking.destinationCity}
              </p>
              <p className="text-sm text-muted-foreground">
                Freight {formatMoney(booking.freightCharge)} · Trip cost {formatMoney(getTripCost(booking.costBreakdown)?.toFixed(2) ?? 0)} ·
                Estimated profit {formatMoney(getEstimatedProfit(booking.freightCharge, booking.costBreakdown)?.toFixed(2) ?? 0)}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button nativeButton={false} render={<Link href="/booking-shipment/booking-register" />}>
                <ClipboardListIcon data-icon="inline-start" />
                View booking register
              </Button>
              <Button variant="outline" onClick={startAnother}>
                <PlusIcon data-icon="inline-start" />
                Create another booking
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="New booking"
        description="Enter the shipment details one step at a time. Your booking is saved when you confirm it."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'New Booking' }]}
        actions={
          <Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/booking-register" />}>
            <ClipboardListIcon data-icon="inline-start" />
            Booking register
          </Button>
        }
      />

      <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Booking steps">
        {steps.map((item, index) => (
          <li key={item.title}>
            <button
              type="button"
              onClick={() => index < step && setStep(index)}
              disabled={index >= step}
              aria-current={index === step ? 'step' : undefined}
              className={`flex h-full w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                index === step
                  ? 'border-primary bg-primary/5'
                  : index < step
                    ? 'border-success/40 bg-success/5 hover:bg-success/10'
                    : 'border-border bg-card'
              }`}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  index < step
                    ? 'bg-success text-success-foreground'
                    : index === step
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {index < step ? <CheckCircle2Icon className="size-4" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{item.description}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <Card>
        <CardHeader>
          <CardTitle>{steps[step].title}</CardTitle>
          <CardDescription>{steps[step].description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id="company"
                label="Company"
                value={draft.companyId}
                onChange={(companyId) => {
                  const nextBranches = branches.filter((branch) => branch.companyId === companyId)
                  const matchesCustomer = (record: (typeof masterData)[number]) =>
                    record.kind === 'customers' &&
                    record.isActive &&
                    record.name.trim().toLowerCase() === draft.customerName.trim().toLowerCase()
                  const matchedCustomer =
                    masterData.find((record) => matchesCustomer(record) && record.companyId === companyId) ??
                    masterData.find((record) => matchesCustomer(record) && !record.companyId)
                  setDraft((current) => ({
                    ...current,
                    companyId,
                    branchId: nextBranches.some((branch) => branch.id === current.branchId)
                      ? current.branchId
                      : (nextBranches[0]?.id ?? ''),
                    customerId: matchedCustomer?.id,
                    paymentTerm: getCustomerPaymentTerm(matchedCustomer?.paymentTerm) ?? current.paymentTerm,
                  }))
                  setErrors((current) => ({ ...current, companyId: undefined, branchId: undefined }))
                }}
                options={companies.map((company) => ({ value: company.id, label: company.name }))}
                required
                error={errors.companyId}
              />
              <SelectField
                id="branch"
                label="Booking branch"
                value={draft.branchId}
                onChange={(value) => update('branchId', value)}
                options={companyBranches.map((branch) => ({ value: branch.id, label: branch.name }))}
                required
                error={errors.branchId}
              />
              <TextField
                id="customer-name"
                label="Customer name"
                value={draft.customerName}
                onChange={updateCustomerName}
                placeholder="Company or contact name"
                required
                error={errors.customerName}
                suggestions={customerSuggestions}
              />
              <TextField
                id="customer-phone"
                label="Contact mobile"
                value={draft.customerPhone}
                onChange={(value) => update('customerPhone', value)}
                placeholder="01XXXXXXXXX"
                required
                error={errors.customerPhone}
              />
              <TextField
                id="customer-email"
                label="Email"
                type="email"
                value={draft.customerEmail}
                onChange={(value) => update('customerEmail', value)}
                placeholder="Optional"
                error={errors.customerEmail}
              />
              <div className="hidden sm:block" />
              <TextField
                id="origin-city"
                label="Pickup city"
                value={draft.originCity}
                onChange={(value) => update('originCity', value)}
                placeholder="e.g. Dhaka"
                required
                error={errors.originCity}
                suggestions={locationSuggestions}
              />
              <TextField
                id="destination-city"
                label="Delivery city"
                value={draft.destinationCity}
                onChange={(value) => update('destinationCity', value)}
                placeholder="e.g. Chattogram"
                required
                error={errors.destinationCity}
                suggestions={locationSuggestions}
              />
              <TextField
                id="pickup-address"
                label="Pickup address"
                value={draft.pickupAddress}
                onChange={(value) => update('pickupAddress', value)}
                placeholder="Full collection address"
                required
                error={errors.pickupAddress}
              />
              <TextField
                id="delivery-address"
                label="Delivery address"
                value={draft.deliveryAddress}
                onChange={(value) => update('deliveryAddress', value)}
                placeholder="Full delivery address"
                required
                error={errors.deliveryAddress}
              />
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField<BookingService>
                id="service"
                label="Transport service"
                value={draft.service}
                onChange={(value) => update('service', value)}
                options={[
                  { value: 'FTL', label: 'Full truckload (FTL)' },
                  { value: 'LTL', label: 'Part truckload (LTL)' },
                  { value: 'Parcel', label: 'Parcel / courier' },
                  { value: 'Container', label: 'Container movement' },
                ]}
                required
              />
              <SelectField
                id="vehicle-type"
                label="Requested vehicle"
                value={draft.vehicleType}
                onChange={(value) => update('vehicleType', value)}
                options={[...vehicleOptions, { value: 'Any suitable vehicle', label: 'Any suitable vehicle' }]}
              />
              <TextField
                id="cargo-description"
                label="Cargo description"
                value={draft.cargoDescription}
                onChange={(value) => update('cargoDescription', value)}
                placeholder="e.g. Packaged garments"
                required
                error={errors.cargoDescription}
              />
              <TextField
                id="package-count"
                label="Number of packages"
                type="number"
                min="1"
                step="1"
                value={draft.packageCount}
                onChange={(value) => update('packageCount', value)}
                required
                error={errors.packageCount}
              />
              <TextField
                id="weight-kg"
                label="Total weight (kg)"
                type="number"
                min="0.01"
                step="0.01"
                value={draft.weightKg}
                onChange={(value) => update('weightKg', value)}
                required
                error={errors.weightKg}
              />
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="pickup-date"
                label="Pickup date"
                type="date"
                value={draft.pickupDate}
                onChange={(value) => update('pickupDate', value)}
                required
                error={errors.pickupDate}
              />
              <TextField
                id="delivery-date"
                label="Expected delivery date"
                type="date"
                value={draft.deliveryDate}
                onChange={(value) => update('deliveryDate', value)}
                required
                error={errors.deliveryDate}
              />
              <TextField
                id="freight-charge"
                label="Freight charge (BDT)"
                type="number"
                min="0.01"
                step="0.01"
                value={draft.freightCharge}
                onChange={(value) => update('freightCharge', value)}
                placeholder="0.00"
                required
                error={errors.freightCharge}
              />
              <TextField
                id="advance-amount"
                label="Advance payment (BDT)"
                type="number"
                min="0"
                step="0.01"
                value={draft.advanceAmount}
                onChange={(value) => update('advanceAmount', value)}
                required
                error={errors.advanceAmount}
              />
              <SelectField<BookingPaymentTerm>
                id="payment-term"
                label="Payment term"
                value={draft.paymentTerm}
                onChange={(value) => update('paymentTerm', value)}
                options={[
                  { value: 'Prepaid', label: 'Prepaid' },
                  { value: 'Collect', label: 'Collect on delivery' },
                  { value: 'Credit', label: 'Credit customer' },
                ]}
                required
              />
              <TextAreaField
                id="booking-notes"
                label="Special instructions"
                value={draft.notes}
                onChange={(value) => update('notes', value)}
                placeholder="Handling, access, or delivery instructions (optional)"
              />
              <section className="grid gap-4 rounded-lg border p-4 sm:col-span-2">
                <div>
                  <h3 className="text-sm font-semibold">Company trip costs (BDT)</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Enter your own cost estimates. The totals and profit update automatically; no route rates are assumed.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {costFields.map(({ key, label }) => (
                    <TextField
                      key={key}
                      id={`cost-${key}`}
                      label={label}
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.costBreakdown[key]}
                      onChange={(value) => updateCost(key, value)}
                      error={errors[key]}
                    />
                  ))}
                </div>
                <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-3">
                  <CostSummary label="Total trip cost" value={tripCost ? formatMoney(tripCost.toFixed(2)) : 'Enter valid amounts'} />
                  <CostSummary
                    label="Estimated profit"
                    value={estimatedProfit ? formatMoney(estimatedProfit.toFixed(2)) : 'Enter freight charge'}
                    valueClassName={estimatedProfit && estimatedProfit.isNegative() ? 'text-destructive' : 'text-success'}
                  />
                  <CostSummary label="Estimated margin" value={estimatedMargin ? `${estimatedMargin}%` : '—'} />
                </div>
              </section>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <ReviewSection title="Customer & route">
                <ReviewRow label="Customer" value={draft.customerName} />
                <ReviewRow label="Contact" value={draft.customerPhone} />
                <ReviewRow label="Company / branch" value={`${companies.find((item) => item.id === draft.companyId)?.name ?? '—'} / ${companyBranches.find((item) => item.id === draft.branchId)?.name ?? '—'}`} />
                <ReviewRow label="Route" value={`${draft.originCity} → ${draft.destinationCity}`} />
                <ReviewRow label="Pickup" value={draft.pickupAddress} />
                <ReviewRow label="Delivery" value={draft.deliveryAddress} />
              </ReviewSection>
              <ReviewSection title="Cargo & service">
                <ReviewRow label="Service" value={draft.service} />
                <ReviewRow label="Cargo" value={draft.cargoDescription} />
                <ReviewRow label="Packages / weight" value={`${draft.packageCount} packages / ${draft.weightKg} kg`} />
                <ReviewRow label="Requested vehicle" value={draft.vehicleType} />
              </ReviewSection>
              <ReviewSection title="Schedule & payment" className="lg:col-span-2">
                <ReviewRow label="Pickup date" value={formatDate(draft.pickupDate)} />
                <ReviewRow label="Expected delivery" value={formatDate(draft.deliveryDate)} />
                <ReviewRow label="Freight charge" value={formatMoney(draft.freightCharge)} />
                <ReviewRow label="Advance" value={formatMoney(draft.advanceAmount)} />
                <ReviewRow label="Payment term" value={draft.paymentTerm} />
                {draft.notes && <ReviewRow label="Instructions" value={draft.notes} />}
              </ReviewSection>
              <ReviewSection title="Company trip costs" className="lg:col-span-2">
                {costFields.map(({ key, label }) => (
                  <ReviewRow key={key} label={label} value={formatMoney(draft.costBreakdown[key])} />
                ))}
                <ReviewRow label="Total trip cost" value={formatMoney(tripCost?.toFixed(2) ?? 0)} />
                <ReviewRow label="Estimated profit" value={formatMoney(estimatedProfit?.toFixed(2) ?? 0)} />
                <ReviewRow label="Estimated margin" value={estimatedMargin ? `${estimatedMargin}%` : '—'} />
              </ReviewSection>
            </div>
          )}
        </CardContent>
        <div className="flex flex-col-reverse gap-2 border-t bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" onClick={() => setStep((current) => Math.max(current - 1, 0))} disabled={step === 0}>
            <ArrowLeftIcon data-icon="inline-start" />
            Back
          </Button>
          {step < steps.length - 1 ? (
            <Button onClick={moveToNextStep}>
              Continue
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          ) : (
            <Button onClick={confirmBooking}>
              <CheckCircle2Icon data-icon="inline-start" />
              Confirm booking
            </Button>
          )}
        </div>
      </Card>
      <p className="text-xs text-muted-foreground">Required fields are marked with *. Booking data is stored in this browser for this demo.</p>
    </div>
  )
}

function ReviewSection({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={`rounded-lg border bg-card p-4 ${className ?? ''}`}>
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      <dl className="space-y-2">{children}</dl>
    </section>
  )
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,0.7fr)_minmax(0,1.3fr)] gap-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value || '—'}</dd>
    </div>
  )
}

function CostSummary({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-sm font-semibold tabular-nums ${valueClassName ?? ''}`}>{value}</span>
    </div>
  )
}

function BookingStatus({ status }: { status: string }) {
  const tone =
    status === 'delivered'
      ? 'border-success/30 bg-success/10 text-success'
      : status === 'in-transit'
        ? 'border-primary/30 bg-primary/10 text-primary'
        : status === 'cancelled'
          ? 'border-destructive/30 bg-destructive/10 text-destructive'
          : 'border-warning/30 bg-warning/10 text-warning'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}>
      {status.replace(/[-_]/g, ' ')}
    </span>
  )
}

function bookingColumns(companies: ReturnType<typeof useEntityList<'companies'>>, branches: ReturnType<typeof useEntityList<'branches'>>): Column<Booking>[] {
  return [
    { key: 'code', header: 'Booking ref', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'customer', header: 'Customer', value: (row) => row.customerName, sortable: true, cell: (row) => <div><p className="font-medium">{row.customerName}</p><p className="text-xs text-muted-foreground">{row.customerPhone}</p></div> },
    { key: 'route', header: 'Route', value: (row) => `${row.originCity} ${row.destinationCity}`, sortable: true, cell: (row) => <span>{row.originCity} → {row.destinationCity}</span> },
    { key: 'pickup', header: 'Pickup', value: (row) => row.pickupDate, sortable: true, cell: (row) => formatDate(row.pickupDate) },
    { key: 'branch', header: 'Branch', value: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '', cell: (row) => branches.find((branch) => branch.id === row.branchId)?.name ?? '—' },
    { key: 'charge', header: 'Freight', value: (row) => Number(row.freightCharge), sortable: true, align: 'right', cell: (row) => formatMoney(row.freightCharge) },
    { key: 'trip-cost', header: 'Trip cost', value: (row) => getTripCost(row.costBreakdown)?.toNumber() ?? '', sortable: true, align: 'right', cell: (row) => formatOptionalMoney(getTripCost(row.costBreakdown)) },
    { key: 'profit', header: 'Est. profit', value: (row) => getEstimatedProfit(row.freightCharge, row.costBreakdown)?.toNumber() ?? '', sortable: true, align: 'right', cell: (row) => formatOptionalMoney(getEstimatedProfit(row.freightCharge, row.costBreakdown)) },
    { key: 'status', header: 'Status', value: (row) => row.status, cell: (row) => <BookingStatus status={row.status} /> },
    { key: 'company', header: 'Company', value: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '', cell: (row) => companies.find((company) => company.id === row.companyId)?.name ?? '—' },
  ]
}

export function BookingRegister() {
  const { user } = useCurrentUser()
  const bookings = useEntityList('bookings').filter((booking) => !user || user.companyIds.includes(booking.companyId))
  const companies = useEntityList('companies').filter((company) => !user || user.companyIds.includes(company.id))
  const branches = useEntityList('branches').filter((branch) => !user || user.companyIds.includes(branch.companyId))
  const columns = useMemo(() => bookingColumns(companies, branches), [companies, branches])

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Booking register"
        description="Search and review every booking created in this browser."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'Booking Register' }]}
        actions={
          <>
            <Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/shipment-register" />}>
              <TruckIcon data-icon="inline-start" />
              Shipment register
            </Button>
            <Button nativeButton={false} render={<Link href="/booking-shipment/new-booking" />}>
              <PlusIcon data-icon="inline-start" />
              New booking
            </Button>
          </>
        }
      />
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[960px] grid-cols-6 gap-3">
          <SummaryCard label="Total bookings" value={String(bookings.length)} icon={<ClipboardListIcon />} />
          <SummaryCard label="Confirmed" value={String(bookings.filter((item) => item.status === 'confirmed').length)} icon={<CheckCircle2Icon />} />
          <SummaryCard label="Scheduled pickups" value={String(bookings.filter((item) => item.pickupDate >= localDate()).length)} icon={<TruckIcon />} />
          <SummaryCard label="Total freight" value={formatMoney(bookings.reduce((sum, item) => sum + Number(item.freightCharge), 0))} icon={<PackageCheckIcon />} />
          <SummaryCard label="Total trip costs" value={formatOptionalMoney(getBookingsTripCost(bookings))} icon={<TruckIcon />} />
          <SummaryCard label="Estimated profit" value={formatOptionalMoney(getBookingsEstimatedProfit(bookings))} icon={<PackageCheckIcon />} />
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>All bookings</CardTitle>
          <CardDescription>Use search to find a reference, customer, route, or branch. Export the visible results to CSV.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={bookings}
            columns={columns}
            pageSize={10}
            searchPlaceholder="Search bookings…"
            exportName="booking-register"
            emptyTitle="No bookings yet"
            emptyDescription="Create your first booking to see it listed here."
          />
        </CardContent>
      </Card>
    </div>
  )
}

export function BookingDashboard() {
  const { user } = useCurrentUser()
  const bookings = useEntityList('bookings').filter((booking) => !user || user.companyIds.includes(booking.companyId))
  const today = localDate()
  const recent = [...bookings].slice(0, 5)

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Booking dashboard"
        description="Start a booking and follow its status from one place."
        breadcrumbs={[{ label: 'Booking & Shipment' }, { label: 'Booking Dashboard' }]}
        actions={
          <>
            <Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/booking-register" />}>
              <ClipboardListIcon data-icon="inline-start" />
              Booking register
            </Button>
            <Button nativeButton={false} render={<Link href="/booking-shipment/new-booking" />}>
              <PlusIcon data-icon="inline-start" />
              New booking
            </Button>
          </>
        }
      />
      <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[960px] grid-cols-6 gap-3">
          <SummaryCard label="Total bookings" value={String(bookings.length)} icon={<ClipboardListIcon />} />
          <SummaryCard label="Confirmed" value={String(bookings.filter((item) => item.status === 'confirmed').length)} icon={<CheckCircle2Icon />} />
          <SummaryCard label="Pickup due today" value={String(bookings.filter((item) => item.pickupDate === today).length)} icon={<TruckIcon />} />
          <SummaryCard label="Freight value" value={formatMoney(bookings.reduce((sum, item) => sum + Number(item.freightCharge), 0))} icon={<PackageCheckIcon />} />
          <SummaryCard label="Trip costs" value={formatOptionalMoney(getBookingsTripCost(bookings))} icon={<TruckIcon />} />
          <SummaryCard label="Estimated profit" value={formatOptionalMoney(getBookingsEstimatedProfit(bookings))} icon={<PackageCheckIcon />} />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Card><CardContent className="flex items-center justify-between gap-3 py-4"><div><p className="font-medium">Shipment register</p><p className="text-sm text-muted-foreground">Assign vehicles, dispatch and confirm delivery.</p></div><Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/shipment-register" />}>Open</Button></CardContent></Card>
        <Card><CardContent className="flex items-center justify-between gap-3 py-4"><div><p className="font-medium">Consignment notes</p><p className="text-sm text-muted-foreground">Issue and print cargo documents.</p></div><Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/consignment-notes" />}>Open</Button></CardContent></Card>
        <Card><CardContent className="flex items-center justify-between gap-3 py-4"><div><p className="font-medium">Cargo claims</p><p className="text-sm text-muted-foreground">Review loss, damage and delivery claims.</p></div><Button nativeButton={false} variant="outline" render={<Link href="/booking-shipment/cargo-claims" />}>Open</Button></CardContent></Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recent bookings</CardTitle>
          <CardDescription>The latest bookings and their current shipment status appear here.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length ? (
            <div className="divide-y">
              {recent.map((item) => (
                <div key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium">{item.code} <span className="font-normal text-muted-foreground">· {item.customerName}</span></p>
                    <p className="text-sm text-muted-foreground">{item.originCity} → {item.destinationCity} · Pickup {formatDate(item.pickupDate)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <BookingStatus status={item.status} />
                    <span className="text-sm font-medium tabular-nums">{formatMoney(item.freightCharge)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-10 text-center">
              <PackageCheckIcon className="size-8 text-muted-foreground" />
              <div>
                <p className="font-medium">No bookings created yet</p>
                <p className="text-sm text-muted-foreground">Create a booking to begin tracking shipments.</p>
              </div>
              <Button nativeButton={false} render={<Link href="/booking-shipment/new-booking" />}>
                <PlusIcon data-icon="inline-start" />
                Create your first booking
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SummaryCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-xl font-semibold tabular-nums">{value}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</span>
      </CardContent>
    </Card>
  )
}
