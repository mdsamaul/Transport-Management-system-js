'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowRightIcon,
  CheckIcon,
  ClipboardListIcon,
  FileTextIcon,
  PackageCheckIcon,
  PlusIcon,
  TruckIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/erp/data-table'
import { PageHeader } from '@/components/erp/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useCurrentUser } from '@/lib/auth/permissions'
import { repositories, useEntityList } from '@/lib/data/repository'
import type {
  GoodsReceiptLine,
  GoodsReceiptNote,
  InventoryItem,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseRequisition,
  PurchaseRequisitionLine,
  SupplierQuotation,
  SupplierQuotationLine,
} from '@/lib/data/types'

export type ProcurementPageKey =
  | 'procurement-dashboard'
  | 'purchase-requisition'
  | 'quotation-comparison'
  | 'purchase-orders'
  | 'goods-receipt'

const pageTitles: Record<ProcurementPageKey, string> = {
  'procurement-dashboard': 'Procurement Dashboard',
  'purchase-requisition': 'Purchase Requisition',
  'quotation-comparison': 'Quotation Comparison',
  'purchase-orders': 'Purchase Orders',
  'goods-receipt': 'Goods Receipt Note',
}

const pageLinks: Array<{ key: ProcurementPageKey; description: string }> = [
  { key: 'purchase-requisition', description: 'Request and approve branch purchases with item-level quantities.' },
  { key: 'quotation-comparison', description: 'Record supplier offers, compare landed totals, and award a quotation.' },
  { key: 'purchase-orders', description: 'Issue purchase orders from awarded supplier quotations.' },
  { key: 'goods-receipt', description: 'Record accepted and rejected quantities against open purchase orders.' },
]

const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type RequestLineDraft = { itemId: string; quantity: string }
type RequestDraft = {
  companyId: string
  branchId: string
  requestDate: string
  requiredBy: string
  justification: string
  notes: string
  lines: RequestLineDraft[]
}
type QuoteLineDraft = { requisitionLineId: string; itemId: string; unitCost: string }
type QuoteDraft = {
  requisitionId: string
  supplierId: string
  supplierName: string
  quoteReference: string
  quotedAt: string
  validUntil: string
  deliveryDays: string
  paymentTerms: string
  freightCost: string
  taxAmount: string
  notes: string
  lines: QuoteLineDraft[]
}
type PurchaseOrderDraft = { quotationId: string; expectedDeliveryDate: string; notes: string }
type ReceiptLineDraft = { purchaseOrderLineId: string; acceptedQuantity: string; rejectedQuantity: string; notes: string }
type ReceiptDraft = {
  purchaseOrderId: string
  receiptDate: string
  deliveryReference: string
  receivedBy: string
  notes: string
  lines: ReceiptLineDraft[]
}

interface ProcurementRow extends PurchaseRequisition {
  companyName: string
  branchName: string
  totalValue: string
}

function localDateString(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

function decimal(value: string | number | undefined) {
  if (value === undefined || value === '' || !/^-?\d+(\.\d+)?$/.test(String(value))) return new Decimal(0)
  return new Decimal(value)
}

function validNonNegative(value: string) {
  return /^\d+(\.\d{1,4})?$/.test(value)
}

function positive(value: string) {
  return validNonNegative(value) && decimal(value).greaterThan(0)
}

function formatNumber(value: string | number | Decimal, maximumFractionDigits = 2) {
  const number = value instanceof Decimal ? value.toNumber() : Number(value)
  return number.toLocaleString('en-BD', { maximumFractionDigits })
}

function formatMoney(value: string | number | Decimal) {
  return `৳${formatNumber(value, 2)}`
}

function formatDate(value: string) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium' }).format(date)
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (['approved', 'awarded', 'received', 'posted'].includes(status)) return 'default'
  if (['rejected', 'cancelled'].includes(status)) return 'destructive'
  if (['submitted', 'issued', 'partially-received'].includes(status)) return 'secondary'
  return 'outline'
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant={statusVariant(status)}>{status.replace(/-/g, ' ')}</Badge>
}

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function Header({
  pageKey,
  description,
  actions,
}: {
  pageKey: ProcurementPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Procurement', href: '/procurement/procurement-dashboard' },
        { label: pageTitles[pageKey] },
      ]}
      actions={actions}
    />
  )
}

function MetricCard({
  label,
  value,
  note,
  icon,
}: {
  label: string
  value: string
  note: string
  icon: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <CardDescription>{label}</CardDescription>
          <CardTitle className="text-2xl">{value}</CardTitle>
        </div>
        <span className="rounded-md bg-primary/10 p-2 text-primary">{icon}</span>
      </CardHeader>
      <CardContent><p className="text-xs text-muted-foreground">{note}</p></CardContent>
    </Card>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  min,
  max,
  step,
  required = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  min?: string
  max?: string
  step?: string
  required?: boolean
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        required={required}
        className="bg-background"
      />
    </div>
  )
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  required = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  required?: boolean
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        className={selectClassName}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}

function requisitionTotal(requisition: PurchaseRequisition) {
  return requisition.lines.reduce(
    (total, line) => total.plus(decimal(line.quantity).times(line.estimatedUnitCost)),
    new Decimal(0),
  )
}

function getRequisitionName(requisitions: PurchaseRequisition[], id: string) {
  const requisition = requisitions.find((record) => record.id === id)
  return requisition ? `${requisition.code} · ${requisition.requester}` : 'Unknown requisition'
}

function getOrderName(orders: PurchaseOrder[], id: string) {
  return orders.find((record) => record.id === id)?.code ?? 'Unknown order'
}

function buildAwardedOrderLines(quote: SupplierQuotation): PurchaseOrderLine[] {
  const overhead = decimal(quote.freightCost).plus(quote.taxAmount)
  const subtotal = decimal(quote.subtotal)
  return quote.lines.map((line) => {
    const quantity = decimal(line.quantity)
    const lineTotal = decimal(line.lineTotal)
    const allocatedOverhead = subtotal.greaterThan(0)
      ? overhead.times(lineTotal).dividedBy(subtotal)
      : new Decimal(0)
    const landedUnitCost = lineTotal.plus(allocatedOverhead).dividedBy(quantity)
    return {
      id: `pol_${crypto.randomUUID().slice(0, 8)}`,
      quotationLineId: line.id,
      itemId: line.itemId,
      itemName: line.itemName,
      sku: line.sku,
      orderedQuantity: line.quantity,
      receivedQuantity: '0',
      unitOfMeasure: line.unitOfMeasure,
      unitCost: decimal(line.unitCost).toFixed(4),
      landedUnitCost: landedUnitCost.toFixed(4),
      lineTotal: lineTotal.toFixed(2),
    }
  })
}

export function ProcurementPages({ pageKey }: { pageKey: ProcurementPageKey }) {
  const { user } = useCurrentUser()
  const allCompanies = useEntityList('companies')
  const companies = allCompanies.filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  const inventoryItems = visibleCompanyRecords(useEntityList('inventoryItems'), user?.companyIds)
  const masterData = visibleCompanyRecords(useEntityList('masterData'), user?.companyIds)
  const requisitions = visibleCompanyRecords(useEntityList('purchaseRequisitions'), user?.companyIds)
  const quotations = visibleCompanyRecords(useEntityList('supplierQuotations'), user?.companyIds)
  const orders = visibleCompanyRecords(useEntityList('purchaseOrders'), user?.companyIds)
  const receipts = visibleCompanyRecords(useEntityList('goodsReceiptNotes'), user?.companyIds)
  const activeItems = inventoryItems.filter((item) => item.isActive)
  const suppliers = masterData.filter((record) => record.kind === 'suppliers' && record.isActive)
  const today = localDateString()
  const [requestDraft, setRequestDraft] = useState<RequestDraft>({
    companyId: companies[0]?.id ?? '',
    branchId: '',
    requestDate: today,
    requiredBy: '',
    justification: '',
    notes: '',
    lines: [{ itemId: '', quantity: '' }],
  })
  const [quoteDraft, setQuoteDraft] = useState<QuoteDraft>({
    requisitionId: '',
    supplierId: '',
    supplierName: '',
    quoteReference: '',
    quotedAt: today,
    validUntil: '',
    deliveryDays: '',
    paymentTerms: '',
    freightCost: '0',
    taxAmount: '0',
    notes: '',
    lines: [],
  })
  const [orderDraft, setOrderDraft] = useState<PurchaseOrderDraft>({
    quotationId: '',
    expectedDeliveryDate: '',
    notes: '',
  })
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft>({
    purchaseOrderId: '',
    receiptDate: today,
    deliveryReference: '',
    receivedBy: user?.name ?? '',
    notes: '',
    lines: [],
  })

  const companyName = (companyId: string) => allCompanies.find((record) => record.id === companyId)?.name ?? 'Unknown company'
  const branchName = (branchId: string) => branches.find((record) => record.id === branchId)?.name ?? 'Unknown branch'
  const itemName = (itemId: string) => {
    const item = inventoryItems.find((record) => record.id === itemId)
    return item ? `${item.sku} · ${item.name}` : 'Unknown item'
  }
  const activeRequisitions = requisitions.filter((record) => record.isActive)
  const activeQuotations = quotations.filter((record) => record.isActive)
  const activeOrders = orders.filter((record) => record.isActive)
  const activeReceipts = receipts.filter((record) => record.isActive)
  const requestCompanyId = requestDraft.companyId || companies[0]?.id || ''
  const requestBranches = branches.filter((branch) => branch.companyId === requestCompanyId)
  const requestItems = activeItems.filter((item) => item.companyId === requestCompanyId)

  const saveRequisition = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const companyId = requestDraft.companyId || companies[0]?.id || ''
    const branch = branches.find((record) => record.id === requestDraft.branchId)
    if (!companyId || !branch || branch.companyId !== companyId) {
      toast.error('Choose an active branch within the selected company.')
      return
    }
    if (!requestDraft.requestDate || !requestDraft.requiredBy || requestDraft.requiredBy < requestDraft.requestDate) {
      toast.error('Required-by date must be on or after the request date.')
      return
    }
    if (!requestDraft.justification.trim()) {
      toast.error('Enter a business reason for this requisition.')
      return
    }
    const selectedItems = requestDraft.lines.map((line) => ({
      draft: line,
      item: activeItems.find((item) => item.id === line.itemId && item.companyId === companyId),
    }))
    if (!selectedItems.length || selectedItems.some(({ draft, item }) => !item || !positive(draft.quantity))) {
      toast.error('Select an active item and enter a positive quantity for every requisition line.')
      return
    }
    if (new Set(selectedItems.map(({ item }) => item!.id)).size !== selectedItems.length) {
      toast.error('Each item may appear only once on a requisition.')
      return
    }
    const lines: PurchaseRequisitionLine[] = selectedItems.map(({ draft, item }) => ({
      id: `prl_${crypto.randomUUID().slice(0, 8)}`,
      itemId: item!.id,
      itemName: item!.name,
      sku: item!.sku,
      quantity: decimal(draft.quantity).toFixed(4),
      unitOfMeasure: item!.unitOfMeasure,
      estimatedUnitCost: decimal(item!.standardUnitCost).toFixed(4),
    }))
    const record = repositories.purchaseRequisitions.create({
      companyId,
      branchId: branch.id,
      requestDate: requestDraft.requestDate,
      requiredBy: requestDraft.requiredBy,
      requester: user?.name ?? 'Current user',
      justification: requestDraft.justification.trim(),
      notes: requestDraft.notes.trim(),
      requisitionStatus: 'draft',
      lines,
    })
    setRequestDraft({
      companyId,
      branchId: branch.id,
      requestDate: today,
      requiredBy: '',
      justification: '',
      notes: '',
      lines: [{ itemId: '', quantity: '' }],
    })
    toast.success(`${record.code} saved as a draft. Submit it for approval to request supplier quotations.`)
  }

  const changeRequisitionStatus = (requisition: PurchaseRequisition, status: 'submitted' | 'cancelled') => {
    if (status === 'cancelled') {
      const hasAwardedQuote = activeQuotations.some(
        (quotation) => quotation.requisitionId === requisition.id && quotation.quotationStatus === 'awarded',
      )
      const hasPurchaseOrder = activeOrders.some(
        (order) => order.requisitionId === requisition.id && order.orderStatus !== 'cancelled',
      )
      if (hasAwardedQuote || hasPurchaseOrder) {
        toast.error('A requisition with an awarded quotation or purchase order cannot be cancelled.')
        return
      }
    }
    const updated = repositories.purchaseRequisitions.update(requisition.id, { requisitionStatus: status })
    if (!updated) {
      toast.error('The requisition status could not be updated.')
      return
    }
    if (status === 'cancelled') {
      activeQuotations
        .filter((quotation) => quotation.requisitionId === requisition.id && quotation.quotationStatus === 'received')
        .forEach((quotation) => repositories.supplierQuotations.update(quotation.id, { quotationStatus: 'rejected' }))
    }
    toast.success(`${requisition.code} ${status.replace(/-/g, ' ')}.`)
  }

  const selectQuoteRequisition = (requisitionId: string) => {
    const requisition = activeRequisitions.find((record) => record.id === requisitionId)
    setQuoteDraft((current) => ({
      ...current,
      requisitionId,
      lines: requisition?.lines.map((line) => ({
        requisitionLineId: line.id,
        itemId: line.itemId,
        unitCost: '',
      })) ?? [],
    }))
  }

  const saveQuotation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requisition = activeRequisitions.find(
      (record) => record.id === quoteDraft.requisitionId && record.requisitionStatus === 'approved',
    )
    if (!requisition) {
      toast.error('Choose an approved requisition that has not already been awarded.')
      return
    }
    if (activeQuotations.some((record) => record.requisitionId === requisition.id && record.quotationStatus === 'awarded')) {
      toast.error('This requisition already has an awarded quotation.')
      return
    }
    const supplier = suppliers.find((record) => record.id === quoteDraft.supplierId)
    const supplierName = (supplier?.name ?? quoteDraft.supplierName).trim()
    if (!supplierName) {
      toast.error('Select a supplier or enter the supplier name.')
      return
    }
    if (supplier?.companyId && supplier.companyId !== requisition.companyId) {
      toast.error('The selected supplier is assigned to a different company.')
      return
    }
    if (!quoteDraft.quoteReference.trim() || !quoteDraft.quotedAt || !quoteDraft.validUntil || quoteDraft.validUntil < quoteDraft.quotedAt) {
      toast.error('Enter a quote reference and a valid quote/expiry date range.')
      return
    }
    if (!positive(quoteDraft.deliveryDays) || !quoteDraft.paymentTerms.trim()) {
      toast.error('Delivery days must be positive and payment terms are required.')
      return
    }
    if (!validNonNegative(quoteDraft.freightCost) || !validNonNegative(quoteDraft.taxAmount)) {
      toast.error('Freight and tax must be valid non-negative amounts.')
      return
    }
    if (quoteDraft.lines.length !== requisition.lines.length) {
      toast.error('The quotation must include every requisition line.')
      return
    }
    const lines: SupplierQuotationLine[] = []
    for (const requisitionLine of requisition.lines) {
      const draftLine = quoteDraft.lines.find((line) => line.requisitionLineId === requisitionLine.id)
      const item = activeItems.find((record) => record.id === requisitionLine.itemId && record.companyId === requisition.companyId)
      if (!draftLine || !item || !positive(draftLine.unitCost)) {
        toast.error('Enter a positive quoted unit price for every active requisition item.')
        return
      }
      lines.push({
        id: `qtl_${crypto.randomUUID().slice(0, 8)}`,
        requisitionLineId: requisitionLine.id,
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        quantity: requisitionLine.quantity,
        unitOfMeasure: item.unitOfMeasure,
        unitCost: decimal(draftLine.unitCost).toFixed(4),
        lineTotal: decimal(requisitionLine.quantity).times(draftLine.unitCost).toFixed(2),
      })
    }
    if (activeQuotations.some((record) =>
      record.requisitionId === requisition.id
      && (
        (supplier?.id && record.supplierId === supplier.id)
        || record.supplierName.toLocaleLowerCase() === supplierName.toLocaleLowerCase()
      ),
    )) {
      toast.error('A quotation from this supplier is already recorded for the requisition.')
      return
    }
    const subtotal = lines.reduce((total, line) => total.plus(line.lineTotal), new Decimal(0))
    const freightCost = decimal(quoteDraft.freightCost)
    const taxAmount = decimal(quoteDraft.taxAmount)
    const record = repositories.supplierQuotations.create({
      companyId: requisition.companyId,
      branchId: requisition.branchId,
      requisitionId: requisition.id,
      supplierId: supplier?.id,
      supplierName,
      quoteReference: quoteDraft.quoteReference.trim(),
      quotedAt: quoteDraft.quotedAt,
      validUntil: quoteDraft.validUntil,
      deliveryDays: decimal(quoteDraft.deliveryDays).toFixed(0),
      paymentTerms: quoteDraft.paymentTerms.trim(),
      freightCost: freightCost.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      subtotal: subtotal.toFixed(2),
      totalAmount: subtotal.plus(freightCost).plus(taxAmount).toFixed(2),
      notes: quoteDraft.notes.trim(),
      quotationStatus: 'received',
      lines,
    })
    setQuoteDraft({
      requisitionId: '',
      supplierId: '',
      supplierName: '',
      quoteReference: '',
      quotedAt: today,
      validUntil: '',
      deliveryDays: '',
      paymentTerms: '',
      freightCost: '0',
      taxAmount: '0',
      notes: '',
      lines: [],
    })
    toast.success(`${record.code} recorded for ${supplierName}.`)
  }

  const changeQuotationStatus = (quotation: SupplierQuotation, status: 'awarded' | 'rejected') => {
    if (quotation.quotationStatus !== 'received') {
      toast.error('Only a received quotation can be awarded or rejected.')
      return
    }
    const requisition = activeRequisitions.find((record) => record.id === quotation.requisitionId)
    if (!requisition || requisition.requisitionStatus !== 'approved') {
      toast.error('The linked requisition must still be approved.')
      return
    }
    if (status === 'awarded' && quotation.validUntil < today) {
      toast.error('This quotation has expired and cannot be awarded.')
      return
    }
    const updated = repositories.supplierQuotations.update(quotation.id, { quotationStatus: status })
    if (!updated) {
      toast.error('The quotation could not be updated.')
      return
    }
    if (status === 'awarded') {
      activeQuotations
        .filter((record) => record.id !== quotation.id && record.requisitionId === quotation.requisitionId && record.quotationStatus === 'received')
        .forEach((record) => repositories.supplierQuotations.update(record.id, { quotationStatus: 'rejected' }))
    }
    toast.success(`${quotation.code} ${status}.`)
  }

  const savePurchaseOrder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const quotation = activeQuotations.find(
      (record) => record.id === orderDraft.quotationId && record.quotationStatus === 'awarded',
    )
    if (!quotation || activeOrders.some((record) => record.quotationId === quotation.id && record.orderStatus !== 'cancelled')) {
      toast.error('Choose an awarded quotation that does not already have a purchase order.')
      return
    }
    if (!orderDraft.expectedDeliveryDate || orderDraft.expectedDeliveryDate < today) {
      toast.error('Expected delivery date must be today or later.')
      return
    }
    const requisition = activeRequisitions.find((record) => record.id === quotation.requisitionId)
    if (!requisition || requisition.requisitionStatus !== 'approved') {
      toast.error('The linked requisition is no longer approved.')
      return
    }
    const lines = buildAwardedOrderLines(quotation)
    const record = repositories.purchaseOrders.create({
      companyId: quotation.companyId,
      branchId: quotation.branchId,
      requisitionId: requisition.id,
      quotationId: quotation.id,
      supplierId: quotation.supplierId,
      supplierName: quotation.supplierName,
      orderDate: today,
      expectedDeliveryDate: orderDraft.expectedDeliveryDate,
      paymentTerms: quotation.paymentTerms,
      subtotal: quotation.subtotal,
      freightCost: quotation.freightCost,
      taxAmount: quotation.taxAmount,
      totalAmount: quotation.totalAmount,
      notes: orderDraft.notes.trim(),
      orderStatus: 'issued',
      lines,
    })
    repositories.purchaseRequisitions.update(requisition.id, { requisitionStatus: 'ordered' })
    setOrderDraft({ quotationId: '', expectedDeliveryDate: '', notes: '' })
    toast.success(`${record.code} issued to ${record.supplierName}.`)
  }

  const cancelPurchaseOrder = (order: PurchaseOrder) => {
    if (order.orderStatus !== 'issued' || order.lines.some((line) => decimal(line.receivedQuantity).greaterThan(0))) {
      toast.error('Only an order with no receipts can be cancelled.')
      return
    }
    const updated = repositories.purchaseOrders.update(order.id, { orderStatus: 'cancelled' })
    if (!updated) {
      toast.error('The purchase order could not be cancelled.')
      return
    }
    const requisition = activeRequisitions.find((record) => record.id === order.requisitionId)
    if (requisition?.requisitionStatus === 'ordered') {
      repositories.purchaseRequisitions.update(requisition.id, { requisitionStatus: 'approved' })
    }
    toast.success(`${order.code} cancelled. Its requisition is available for a replacement order.`)
  }

  const selectReceiptOrder = (purchaseOrderId: string) => {
    const order = activeOrders.find((record) => record.id === purchaseOrderId)
    setReceiptDraft((current) => ({
      ...current,
      purchaseOrderId,
      lines: order?.lines
        .filter((line) => decimal(line.orderedQuantity).greaterThan(line.receivedQuantity))
        .map((line) => ({
          purchaseOrderLineId: line.id,
          acceptedQuantity: '',
          rejectedQuantity: '',
          notes: '',
        })) ?? [],
    }))
  }

  const saveReceipt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const order = activeOrders.find(
      (record) => record.id === receiptDraft.purchaseOrderId && ['issued', 'partially-received'].includes(record.orderStatus),
    )
    if (!order) {
      toast.error('Choose an issued purchase order with outstanding quantities.')
      return
    }
    if (!receiptDraft.receiptDate || receiptDraft.receiptDate < order.orderDate || receiptDraft.receiptDate > today) {
      toast.error('Receipt date must be between the order date and today.')
      return
    }
    if (!receiptDraft.receivedBy.trim()) {
      toast.error('Enter the name of the person receiving this delivery.')
      return
    }
    const receivedLines: Array<{ poLine: PurchaseOrderLine; accepted: Decimal; rejected: Decimal; notes: string }> = []
    for (const draftLine of receiptDraft.lines) {
      const poLine = order.lines.find((line) => line.id === draftLine.purchaseOrderLineId)
      if (!poLine) {
        toast.error('A receipt line no longer matches the selected purchase order.')
        return
      }
      const acceptedInput = draftLine.acceptedQuantity || '0'
      const rejectedInput = draftLine.rejectedQuantity || '0'
      if (!validNonNegative(acceptedInput) || !validNonNegative(rejectedInput)) {
        toast.error('Accepted and rejected quantities must be valid non-negative amounts.')
        return
      }
      const accepted = decimal(acceptedInput)
      const rejected = decimal(rejectedInput)
      const outstanding = decimal(poLine.orderedQuantity).minus(poLine.receivedQuantity)
      if (accepted.plus(rejected).greaterThan(outstanding)) {
        toast.error(`${poLine.sku}: accepted plus rejected quantity cannot exceed the outstanding order quantity.`)
        return
      }
      if (accepted.plus(rejected).greaterThan(0)) receivedLines.push({ poLine, accepted, rejected, notes: draftLine.notes.trim() })
    }
    if (!receivedLines.length) {
      toast.error('Enter an accepted or rejected quantity for at least one item.')
      return
    }
    const lines: GoodsReceiptLine[] = receivedLines.map(({ poLine, accepted, rejected, notes }) => ({
      id: `grl_${crypto.randomUUID().slice(0, 8)}`,
      purchaseOrderLineId: poLine.id,
      itemId: poLine.itemId,
      itemName: poLine.itemName,
      sku: poLine.sku,
      unitOfMeasure: poLine.unitOfMeasure,
      acceptedQuantity: accepted.toFixed(4),
      rejectedQuantity: rejected.toFixed(4),
      unitCost: poLine.landedUnitCost,
      lineTotal: accepted.times(poLine.landedUnitCost).toFixed(2),
      notes,
    }))
    const stockPostings = receivedLines
      .filter(({ accepted }) => accepted.greaterThan(0))
      .map((received) => ({
        received,
        item: activeItems.find(
          (item) => item.id === received.poLine.itemId && item.companyId === order.companyId && item.isActive,
        ),
        receiptLine: lines.find((line) => line.purchaseOrderLineId === received.poLine.id),
      }))
    const validStockPostings = stockPostings.filter(
      (posting): posting is typeof posting & { item: InventoryItem; receiptLine: GoodsReceiptLine } =>
        Boolean(posting.item && posting.receiptLine),
    )
    if (validStockPostings.length !== stockPostings.length) {
      toast.error('An item on this purchase order is inactive. Reactivate it before receiving stock.')
      return
    }
    const totalValue = lines.reduce((total, line) => total.plus(line.lineTotal), new Decimal(0))
    const receipt = repositories.goodsReceiptNotes.create({
      companyId: order.companyId,
      branchId: order.branchId,
      purchaseOrderId: order.id,
      supplierName: order.supplierName,
      receiptDate: receiptDraft.receiptDate,
      deliveryReference: receiptDraft.deliveryReference.trim(),
      receivedBy: receiptDraft.receivedBy.trim(),
      notes: receiptDraft.notes.trim(),
      receiptStatus: 'posted',
      totalValue: totalValue.toFixed(2),
      lines,
    })
    const transactionIds = new Map<string, string>()
    validStockPostings.forEach(({ item, receiptLine }) => {
      const transaction = repositories.inventoryTransactions.create({
        companyId: order.companyId,
        branchId: order.branchId,
        itemId: item.id,
        transactionDate: receipt.receiptDate,
        movement: 'in',
        transactionType: 'purchase',
        quantity: receiptLine.acceptedQuantity,
        unitCost: receiptLine.unitCost,
        totalCost: receiptLine.lineTotal,
        reference: receipt.code,
        counterparty: order.supplierName,
        notes: `Purchase order ${order.code}${receipt.deliveryReference ? ` · delivery ${receipt.deliveryReference}` : ''}`,
      })
      transactionIds.set(receiptLine.id, transaction.id)
    })
    const postedLines = lines.map((line) => ({
      ...line,
      inventoryTransactionId: transactionIds.get(line.id),
    }))
    const receiptUpdated = repositories.goodsReceiptNotes.update(receipt.id, { lines: postedLines })
    if (!receiptUpdated) {
      toast.error(`${receipt.code} was saved, but its inventory links could not be recorded.`)
      return
    }
    const updatedOrderLines = order.lines.map((poLine) => {
      const received = receivedLines.find((line) => line.poLine.id === poLine.id)
      return received
        ? { ...poLine, receivedQuantity: decimal(poLine.receivedQuantity).plus(received.accepted).toFixed(4) }
        : poLine
    })
    const allReceived = updatedOrderLines.every((line) =>
      decimal(line.receivedQuantity).greaterThanOrEqualTo(line.orderedQuantity),
    )
    const anyReceived = updatedOrderLines.some((line) => decimal(line.receivedQuantity).greaterThan(0))
    const updatedOrder = repositories.purchaseOrders.update(order.id, {
      lines: updatedOrderLines,
      orderStatus: allReceived ? 'received' : anyReceived ? 'partially-received' : 'issued',
    })
    if (!updatedOrder) {
      toast.error(`${receipt.code} posted to inventory, but the purchase order balance could not be updated.`)
      return
    }
    setReceiptDraft({
      purchaseOrderId: '',
      receiptDate: today,
      deliveryReference: '',
      receivedBy: user?.name ?? '',
      notes: '',
      lines: [],
    })
    toast.success(`${receipt.code} posted. ${formatMoney(totalValue)} of accepted stock was added to inventory.`)
  }

  const requisitionRows: ProcurementRow[] = activeRequisitions.map((record) => ({
    ...record,
    companyName: companyName(record.companyId),
    branchName: branchName(record.branchId),
    totalValue: requisitionTotal(record).toFixed(2),
  }))

  const requisitionColumns: Column<ProcurementRow>[] = [
    { key: 'code', header: 'Requisition', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    {
      key: 'requester',
      header: 'Requester / purpose',
      value: (row) => `${row.requester} ${row.justification}`,
      cell: (row) => <div><p className="font-medium">{row.requester}</p><p className="max-w-xs truncate text-xs text-muted-foreground">{row.justification}</p></div>,
    },
    { key: 'branch', header: 'Branch', value: (row) => row.branchName, cell: (row) => <div><p>{row.branchName}</p><p className="text-xs text-muted-foreground">{row.companyName}</p></div> },
    {
      key: 'items',
      header: 'Items / quantities',
      value: (row) => row.lines.map((line) => `${line.sku} ${line.quantity} ${line.unitOfMeasure}`).join(' '),
      cell: (row) => <div className="max-w-xs space-y-0.5">{row.lines.map((line) => <p key={line.id} className="truncate text-sm">{line.sku} · {formatNumber(line.quantity, 4)} {line.unitOfMeasure}</p>)}</div>,
    },
    { key: 'date', header: 'Requested', value: (row) => row.requestDate, sortable: true, cell: (row) => formatDate(row.requestDate) },
    { key: 'items', header: 'Lines', value: (row) => row.lines.length, align: 'right', cell: (row) => row.lines.length },
    { key: 'value', header: 'Estimate', value: (row) => Number(row.totalValue), align: 'right', cell: (row) => formatMoney(row.totalValue) },
    { key: 'status', header: 'Status', value: (row) => row.requisitionStatus, cell: (row) => <StatusBadge status={row.requisitionStatus} /> },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.requisitionStatus === 'draft' && (
            <Button size="sm" variant="outline" onClick={() => changeRequisitionStatus(row, 'submitted')}>
              Submit
            </Button>
          )}
          {row.requisitionStatus === 'submitted' && (
            <Button nativeButton={false} size="sm" variant="outline" render={<Link href="/approvals/my-approvals" />}>
              Review in Approvals<ArrowRightIcon data-icon="inline-end" />
            </Button>
          )}
          {['draft', 'submitted'].includes(row.requisitionStatus)
            || (row.requisitionStatus === 'approved'
              && !activeQuotations.some((quotation) => quotation.requisitionId === row.id && quotation.quotationStatus === 'awarded')
              && !activeOrders.some((order) => order.requisitionId === row.id)) ? (
            <Button size="sm" variant="ghost" onClick={() => changeRequisitionStatus(row, 'cancelled')}>Cancel</Button>
          ) : null}
          {row.requisitionStatus === 'ordered' && <StatusBadge status="ordered" />}
        </div>
      ),
    },
  ]

  const orderColumns: Column<PurchaseOrder>[] = [
    { key: 'code', header: 'PO number', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'supplier', header: 'Supplier', value: (row) => row.supplierName, sortable: true, cell: (row) => <div><p className="font-medium">{row.supplierName}</p><p className="text-xs text-muted-foreground">{getRequisitionName(activeRequisitions, row.requisitionId)}</p></div> },
    { key: 'branch', header: 'Branch', value: (row) => branchName(row.branchId), cell: (row) => branchName(row.branchId) },
    {
      key: 'items',
      header: 'Ordered items',
      value: (row) => row.lines.map((line) => `${line.sku} ${line.orderedQuantity} ${line.unitOfMeasure}`).join(' '),
      cell: (row) => <div className="max-w-xs space-y-0.5">{row.lines.map((line) => <p key={line.id} className="truncate text-sm">{line.sku} · {formatNumber(line.orderedQuantity, 4)} {line.unitOfMeasure}</p>)}</div>,
    },
    { key: 'orderDate', header: 'Order date', value: (row) => row.orderDate, sortable: true, cell: (row) => formatDate(row.orderDate) },
    { key: 'dueDate', header: 'Expected', value: (row) => row.expectedDeliveryDate, sortable: true, cell: (row) => formatDate(row.expectedDeliveryDate) },
    { key: 'total', header: 'Total', value: (row) => Number(row.totalAmount), align: 'right', cell: (row) => formatMoney(row.totalAmount) },
    { key: 'status', header: 'Status', value: (row) => row.orderStatus, cell: (row) => <StatusBadge status={row.orderStatus} /> },
    {
      key: 'received',
      header: 'Received',
      value: (row) => row.lines.reduce((sum, line) => sum + Number(line.receivedQuantity), 0),
      cell: (row) => {
        const received = row.lines.reduce((sum, line) => sum.plus(line.receivedQuantity), new Decimal(0))
        const ordered = row.lines.reduce((sum, line) => sum.plus(line.orderedQuantity), new Decimal(0))
        return `${formatNumber(received, 4)} / ${formatNumber(ordered, 4)}`
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => row.orderStatus === 'issued' && row.lines.every((line) => decimal(line.receivedQuantity).isZero())
        ? <Button size="sm" variant="outline" onClick={() => cancelPurchaseOrder(row)}>Cancel PO</Button>
        : null,
    },
  ]

  const receiptColumns: Column<GoodsReceiptNote>[] = [
    { key: 'code', header: 'GRN number', value: (row) => row.code, sortable: true, cell: (row) => <span className="font-mono font-medium">{row.code}</span> },
    { key: 'order', header: 'Purchase order', value: (row) => getOrderName(activeOrders, row.purchaseOrderId), cell: (row) => getOrderName(activeOrders, row.purchaseOrderId) },
    { key: 'supplier', header: 'Supplier', value: (row) => row.supplierName, sortable: true, cell: (row) => row.supplierName },
    { key: 'date', header: 'Receipt date', value: (row) => row.receiptDate, sortable: true, cell: (row) => formatDate(row.receiptDate) },
    {
      key: 'items',
      header: 'Accepted / rejected',
      value: (row) => row.lines.map((line) => `${line.sku} ${line.acceptedQuantity} ${line.rejectedQuantity}`).join(' '),
      cell: (row) => <div className="max-w-xs space-y-0.5">{row.lines.map((line) => <p key={line.id} className="truncate text-sm">{line.sku}: {formatNumber(line.acceptedQuantity, 4)} accepted, {formatNumber(line.rejectedQuantity, 4)} rejected</p>)}</div>,
    },
    { key: 'value', header: 'Stock value', value: (row) => Number(row.totalValue), align: 'right', cell: (row) => formatMoney(row.totalValue) },
    { key: 'status', header: 'Status', value: (row) => row.receiptStatus, cell: (row) => <StatusBadge status={row.receiptStatus} /> },
  ]

  if (pageKey === 'procurement-dashboard') {
    const pendingApproval = activeRequisitions.filter((record) => record.requisitionStatus === 'submitted').length
    const quotesToCompare = activeQuotations.filter((record) => record.quotationStatus === 'received').length
    const openOrders = activeOrders.filter((record) => ['issued', 'partially-received'].includes(record.orderStatus))
    const receivedValue = activeReceipts.reduce((total, receipt) => total.plus(receipt.totalValue), new Decimal(0))
    const openOrderValue = openOrders.reduce((total, order) => total.plus(order.totalAmount), new Decimal(0))
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Manage purchase requests, supplier quotations, purchase orders and stock receipts in one traceable workflow." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Awaiting approval" value={String(pendingApproval)} note="Submitted requisitions need a decision." icon={<ClipboardListIcon className="size-5" />} />
          <MetricCard label="Quotes to compare" value={String(quotesToCompare)} note="Supplier offers not yet awarded or rejected." icon={<FileTextIcon className="size-5" />} />
          <MetricCard label="Open purchase orders" value={String(openOrders.length)} note={`${formatMoney(openOrderValue)} in issued or partial orders.`} icon={<TruckIcon className="size-5" />} />
          <MetricCard label="Received stock value" value={formatMoney(receivedValue)} note="Accepted goods posted through GRNs." icon={<PackageCheckIcon className="size-5" />} />
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Procurement workspace</CardTitle>
            <CardDescription>Follow the controlled sequence from request to inventory receipt.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {pageLinks.map((link, index) => (
              <Link key={link.key} href={`/procurement/${link.key}`} className="group rounded-lg border p-4 transition-colors hover:bg-muted/50">
                <div className="mb-3 flex items-center justify-between">
                  <span className="rounded-md bg-primary/10 p-2 text-primary">
                    {index === 0 ? <ClipboardListIcon className="size-5" /> : index === 1 ? <FileTextIcon className="size-5" /> : index === 2 ? <TruckIcon className="size-5" /> : <PackageCheckIcon className="size-5" />}
                  </span>
                  <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
                </div>
                <p className="font-medium">{pageTitles[link.key]}</p>
                <p className="mt-1 text-sm text-muted-foreground">{link.description}</p>
              </Link>
            ))}
          </CardContent>
        </Card>
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Requisition review queue</CardTitle><CardDescription>Newest submitted requests waiting for approval.</CardDescription></CardHeader>
            <CardContent>
              <DataTable
                rows={requisitionRows.filter((row) => row.requisitionStatus === 'submitted')}
                columns={requisitionColumns.filter((column) => ['code', 'requester', 'branch', 'value', 'actions'].includes(column.key))}
                pageSize={5}
                searchPlaceholder="Search approval queue"
                emptyTitle="No requests awaiting approval"
                emptyDescription="New submitted requisitions will appear here."
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Open purchase orders</CardTitle><CardDescription>Orders with quantities still to be received.</CardDescription></CardHeader>
            <CardContent>
              <DataTable
                rows={openOrders}
                columns={orderColumns.filter((column) => ['code', 'supplier', 'dueDate', 'total', 'received', 'status'].includes(column.key))}
                pageSize={5}
                searchPlaceholder="Search open orders"
                emptyTitle="No open purchase orders"
                emptyDescription="Create a PO from an awarded supplier quotation."
              />
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  if (pageKey === 'purchase-requisition') {
    const updateRequestLine = (index: number, patch: Partial<RequestLineDraft>) => {
      setRequestDraft((current) => ({
        ...current,
        lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line),
      }))
    }
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Create itemized requests, submit them for approval, and track their path to supplier purchase orders." />
        <Card>
          <CardHeader><CardTitle>New purchase requisition</CardTitle><CardDescription>Only active inventory items belonging to the selected company can be requested.</CardDescription></CardHeader>
          <CardContent>
            {activeItems.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Add an active item in Inventory before raising a purchase requisition.</p>
            ) : (
              <form className="space-y-5" onSubmit={saveRequisition}>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <SelectField id="request-company" label="Company" value={requestCompanyId} onChange={(value) => setRequestDraft((current) => ({ ...current, companyId: value, branchId: '', lines: [{ itemId: '', quantity: '' }] }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
                  <SelectField id="request-branch" label="Branch" value={requestDraft.branchId} onChange={(value) => setRequestDraft((current) => ({ ...current, branchId: value }))} options={requestBranches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
                  <Field id="request-date" label="Request date" type="date" value={requestDraft.requestDate} onChange={(value) => setRequestDraft((current) => ({ ...current, requestDate: value }))} required />
                  <Field id="request-required-by" label="Required by" type="date" value={requestDraft.requiredBy} onChange={(value) => setRequestDraft((current) => ({ ...current, requiredBy: value }))} required />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="grid content-start gap-1.5">
                    <Label htmlFor="request-justification">Business reason <span className="text-destructive">*</span></Label>
                    <Textarea id="request-justification" value={requestDraft.justification} onChange={(event) => setRequestDraft((current) => ({ ...current, justification: event.target.value }))} required />
                  </div>
                  <div className="grid content-start gap-1.5">
                    <Label htmlFor="request-notes">Notes</Label>
                    <Textarea id="request-notes" value={requestDraft.notes} onChange={(event) => setRequestDraft((current) => ({ ...current, notes: event.target.value }))} />
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-medium">Requested items</h3>
                    <Button type="button" size="sm" variant="outline" onClick={() => setRequestDraft((current) => ({ ...current, lines: [...current.lines, { itemId: '', quantity: '' }] }))}>
                      <PlusIcon data-icon="inline-start" />Add item
                    </Button>
                  </div>
                  {requestDraft.lines.map((line, index) => (
                    <div key={index} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
                      <SelectField id={`request-item-${index}`} label="Inventory item" value={line.itemId} onChange={(value) => updateRequestLine(index, { itemId: value })} options={requestItems.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name} (${item.unitOfMeasure})` }))} required />
                      <Field id={`request-quantity-${index}`} label="Quantity" type="number" min="0.0001" step="0.0001" value={line.quantity} onChange={(value) => updateRequestLine(index, { quantity: value })} required />
                      <div className="flex items-end">
                        <Button type="button" variant="ghost" size="icon" aria-label="Remove item" disabled={requestDraft.lines.length === 1} onClick={() => setRequestDraft((current) => ({ ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }))}>
                          <XIcon className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end"><Button type="submit"><PlusIcon data-icon="inline-start" />Save draft requisition</Button></div>
              </form>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Requisition register</CardTitle><CardDescription>Submit drafts, approve requests and review quantities already ordered.</CardDescription></CardHeader>
          <CardContent>
            <DataTable rows={requisitionRows} columns={requisitionColumns} exportName="purchase-requisitions" searchPlaceholder="Search requisitions" emptyTitle="No purchase requisitions" emptyDescription="Create a requisition above to start the procurement workflow." />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'quotation-comparison') {
    const eligibleRequisitions = activeRequisitions.filter((record) =>
      record.requisitionStatus === 'approved' && !activeQuotations.some((quote) => quote.requisitionId === record.id && quote.quotationStatus === 'awarded'),
    )
    const quoteCompanyId = eligibleRequisitions.find((record) => record.id === quoteDraft.requisitionId)?.companyId
    const eligibleSuppliers = suppliers.filter((supplier) => !supplier.companyId || supplier.companyId === quoteCompanyId)
    const quoteLineDraft = (index: number, unitCost: string) => setQuoteDraft((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, unitCost } : line),
    }))
    const quoteRequisition = eligibleRequisitions.find((record) => record.id === quoteDraft.requisitionId)
    const quoteSubtotal = quoteRequisition?.lines.reduce((total, line, index) => {
      const quoteLine = quoteDraft.lines[index]
      return quoteLine && positive(quoteLine.unitCost)
        ? total.plus(decimal(line.quantity).times(quoteLine.unitCost))
        : total
    }, new Decimal(0)) ?? new Decimal(0)
    const quoteTotalPreview = quoteSubtotal.plus(decimal(quoteDraft.freightCost)).plus(decimal(quoteDraft.taxAmount))
    const quotationColumns: Column<SupplierQuotation>[] = [
      { key: 'code', header: 'Quote', value: (row) => row.code, sortable: true, cell: (row) => <div><p className="font-mono font-medium">{row.code}</p><p className="text-xs text-muted-foreground">{row.quoteReference}</p></div> },
      { key: 'request', header: 'Requisition', value: (row) => getRequisitionName(activeRequisitions, row.requisitionId), cell: (row) => getRequisitionName(activeRequisitions, row.requisitionId) },
      { key: 'supplier', header: 'Supplier', value: (row) => row.supplierName, sortable: true, cell: (row) => row.supplierName },
      {
        key: 'itemPricing',
        header: 'Quoted item prices',
        value: (row) => row.lines.map((line) => `${line.sku} ${line.unitCost}`).join(' '),
        cell: (row) => <div className="max-w-xs space-y-0.5">{row.lines.map((line) => <p key={line.id} className="truncate text-sm">{line.sku} · {formatMoney(line.unitCost)} / {line.unitOfMeasure}</p>)}</div>,
      },
      { key: 'validUntil', header: 'Valid until', value: (row) => row.validUntil, sortable: true, cell: (row) => formatDate(row.validUntil) },
      { key: 'delivery', header: 'Delivery', value: (row) => Number(row.deliveryDays), align: 'right', cell: (row) => `${row.deliveryDays} days` },
      { key: 'terms', header: 'Payment terms', value: (row) => row.paymentTerms, cell: (row) => row.paymentTerms },
      { key: 'total', header: 'Landed total', value: (row) => Number(row.totalAmount), align: 'right', cell: (row) => <span className="font-medium">{formatMoney(row.totalAmount)}</span> },
      { key: 'status', header: 'Status', value: (row) => row.quotationStatus, cell: (row) => <StatusBadge status={row.quotationStatus} /> },
      {
        key: 'actions',
        header: 'Actions',
        cell: (row) => row.quotationStatus === 'received' ? (
          <div className="flex flex-wrap gap-1">
            <Button size="sm" onClick={() => changeQuotationStatus(row, 'awarded')}><CheckIcon data-icon="inline-start" />Award</Button>
            <Button size="sm" variant="outline" onClick={() => changeQuotationStatus(row, 'rejected')}><XIcon data-icon="inline-start" />Reject</Button>
          </div>
        ) : null,
      },
    ]
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Capture comparable supplier offers, see the complete quoted cost and award one valid offer per approved request." />
        <Card>
          <CardHeader><CardTitle>Record supplier quotation</CardTitle><CardDescription>Quotes inherit item quantities from an approved requisition; enter each supplier's unit price.</CardDescription></CardHeader>
          <CardContent>
            {eligibleRequisitions.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Approve a requisition before recording supplier quotations.</p>
            ) : (
              <form className="space-y-5" onSubmit={saveQuotation}>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <SelectField id="quote-requisition" label="Approved requisition" value={quoteDraft.requisitionId} onChange={selectQuoteRequisition} options={eligibleRequisitions.map((record) => ({ value: record.id, label: `${record.code} · ${record.requester}` }))} required />
                  <SelectField id="quote-supplier" label="Supplier master (optional)" value={quoteDraft.supplierId} onChange={(value) => {
                    const supplier = suppliers.find((record) => record.id === value)
                    setQuoteDraft((current) => ({ ...current, supplierId: value, supplierName: supplier?.name ?? current.supplierName }))
                  }} options={eligibleSuppliers.map((record) => ({ value: record.id, label: record.name }))} />
                  <Field id="quote-supplier-name" label="Supplier name" value={quoteDraft.supplierName} onChange={(value) => setQuoteDraft((current) => ({ ...current, supplierName: value, supplierId: '' }))} required placeholder="Enter if supplier is not in master data" />
                  <Field id="quote-reference" label="Supplier quote reference" value={quoteDraft.quoteReference} onChange={(value) => setQuoteDraft((current) => ({ ...current, quoteReference: value }))} required />
                  <Field id="quote-date" label="Quote date" type="date" value={quoteDraft.quotedAt} onChange={(value) => setQuoteDraft((current) => ({ ...current, quotedAt: value }))} required />
                  <Field id="quote-valid" label="Valid until" type="date" value={quoteDraft.validUntil} onChange={(value) => setQuoteDraft((current) => ({ ...current, validUntil: value }))} required />
                  <Field id="quote-delivery-days" label="Delivery days" type="number" min="1" step="1" value={quoteDraft.deliveryDays} onChange={(value) => setQuoteDraft((current) => ({ ...current, deliveryDays: value }))} required />
                  <Field id="quote-payment-terms" label="Payment terms" value={quoteDraft.paymentTerms} onChange={(value) => setQuoteDraft((current) => ({ ...current, paymentTerms: value }))} required placeholder="e.g. 30 days" />
                  <Field id="quote-freight" label="Freight (৳)" type="number" min="0" step="0.01" value={quoteDraft.freightCost} onChange={(value) => setQuoteDraft((current) => ({ ...current, freightCost: value }))} required />
                  <Field id="quote-tax" label="Tax (৳)" type="number" min="0" step="0.01" value={quoteDraft.taxAmount} onChange={(value) => setQuoteDraft((current) => ({ ...current, taxAmount: value }))} required />
                </div>
                {quoteRequisition && (
                  <div className="space-y-3">
                    <h3 className="font-medium">Supplier item prices</h3>
                    {quoteRequisition.lines.map((line, index) => (
                      <div key={line.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_150px_190px] sm:items-end">
                        <div><p className="font-medium">{line.sku} · {line.itemName}</p><p className="text-xs text-muted-foreground">Requested: {formatNumber(line.quantity, 4)} {line.unitOfMeasure}</p></div>
                        <p className="text-sm text-muted-foreground">Line qty: {formatNumber(line.quantity, 4)}</p>
                        <Field id={`quote-price-${index}`} label="Unit price (৳)" type="number" min="0.0001" step="0.0001" value={quoteDraft.lines[index]?.unitCost ?? ''} onChange={(value) => quoteLineDraft(index, value)} required />
                      </div>
                    ))}
                    <p className="text-right text-sm">Estimated landed total: <span className="font-semibold">{formatMoney(quoteTotalPreview)}</span></p>
                  </div>
                )}
                <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                  <div className="grid content-start gap-1.5"><Label htmlFor="quote-notes">Notes</Label><Textarea id="quote-notes" value={quoteDraft.notes} onChange={(event) => setQuoteDraft((current) => ({ ...current, notes: event.target.value }))} /></div>
                  <Button type="submit" disabled={!quoteDraft.requisitionId}><PlusIcon data-icon="inline-start" />Save quotation</Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Supplier comparison</CardTitle><CardDescription>Compare landed totals, validity, delivery time and payment terms before awarding.</CardDescription></CardHeader>
          <CardContent><DataTable rows={activeQuotations} columns={quotationColumns} exportName="supplier-quotations" searchPlaceholder="Search supplier quotations" emptyTitle="No supplier quotations" emptyDescription="Record offers for an approved requisition to compare suppliers." /></CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'purchase-orders') {
    const awardedQuotes = activeQuotations.filter((quote) =>
      quote.quotationStatus === 'awarded'
      && !activeOrders.some((order) => order.quotationId === quote.id && order.orderStatus !== 'cancelled'),
    )
    return (
      <div className="w-full space-y-6 p-4 sm:p-6">
        <Header pageKey={pageKey} description="Issue supplier purchase orders from awarded quotations and monitor partial or complete delivery." />
        <Card>
          <CardHeader><CardTitle>Issue purchase order</CardTitle><CardDescription>Supplier, quantities, terms and quoted costs are copied from the awarded quotation.</CardDescription></CardHeader>
          <CardContent>
            {awardedQuotes.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Award a valid supplier quotation before creating a purchase order.</p>
            ) : (
              <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_220px_minmax(200px,1fr)_auto] xl:items-end" onSubmit={savePurchaseOrder}>
                <SelectField id="po-quotation" label="Awarded quotation" value={orderDraft.quotationId} onChange={(value) => setOrderDraft((current) => ({ ...current, quotationId: value }))} options={awardedQuotes.map((quote) => ({ value: quote.id, label: `${quote.code} · ${quote.supplierName} · ${formatMoney(quote.totalAmount)}` }))} required />
                <Field id="po-delivery-date" label="Expected delivery" type="date" min={today} value={orderDraft.expectedDeliveryDate} onChange={(value) => setOrderDraft((current) => ({ ...current, expectedDeliveryDate: value }))} required />
                <Field id="po-notes" label="Order notes" value={orderDraft.notes} onChange={(value) => setOrderDraft((current) => ({ ...current, notes: value }))} />
                <Button type="submit" disabled={!orderDraft.quotationId}><PlusIcon data-icon="inline-start" />Issue PO</Button>
              </form>
            )}
            {orderDraft.quotationId && (() => {
              const quote = awardedQuotes.find((record) => record.id === orderDraft.quotationId)
              return quote ? <div className="mt-4 rounded-lg border p-4 text-sm">
                <p className="font-medium">{quote.supplierName} · {quote.paymentTerms}</p>
                <p className="mt-1 text-muted-foreground">{quote.lines.map((line) => `${line.sku}: ${formatNumber(line.quantity, 4)} × ${formatMoney(line.unitCost)}`).join(' · ')}</p>
                <p className="mt-1">Items {formatMoney(quote.subtotal)} + freight {formatMoney(quote.freightCost)} + tax {formatMoney(quote.taxAmount)} = <strong>{formatMoney(quote.totalAmount)}</strong></p>
                <p className="mt-1 text-xs text-muted-foreground">Freight and tax are allocated proportionally into the inventory unit cost when accepted goods are received.</p>
              </div> : null
            })()}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Purchase order register</CardTitle><CardDescription>Track supplier commitments and received quantities.</CardDescription></CardHeader>
          <CardContent><DataTable rows={activeOrders} columns={orderColumns} exportName="purchase-orders" searchPlaceholder="Search purchase orders" emptyTitle="No purchase orders" emptyDescription="Issue an order from an awarded quotation to begin." /></CardContent>
        </Card>
      </div>
    )
  }

  const receivableOrders = activeOrders.filter((order) =>
    ['issued', 'partially-received'].includes(order.orderStatus)
    && order.lines.some((line) => decimal(line.orderedQuantity).greaterThan(line.receivedQuantity)),
  )
  const selectedOrder = receivableOrders.find((order) => order.id === receiptDraft.purchaseOrderId)
  const updateReceiptLine = (index: number, patch: Partial<ReceiptLineDraft>) => setReceiptDraft((current) => ({
    ...current,
    lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line),
  }))
  const openReceiptLines = selectedOrder
    ? receiptDraft.lines.flatMap((draftLine, index) => {
      const poLine = selectedOrder.lines.find((line) => line.id === draftLine.purchaseOrderLineId)
      return poLine ? [{ draftLine, poLine, index }] : []
    })
    : []

  return (
    <div className="w-full space-y-6 p-4 sm:p-6">
      <Header pageKey={pageKey} description="Receive full or partial supplier deliveries. Accepted quantities create inventory stock-in transactions; rejected quantities remain out of stock." />
      <Card>
        <CardHeader><CardTitle>Post goods receipt</CardTitle><CardDescription>Only outstanding quantities on an issued or partially received purchase order may be accepted.</CardDescription></CardHeader>
        <CardContent>
          {receivableOrders.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">There are no purchase orders with outstanding quantities to receive.</p>
          ) : (
            <form className="space-y-5" onSubmit={saveReceipt}>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <SelectField id="grn-order" label="Purchase order" value={receiptDraft.purchaseOrderId} onChange={selectReceiptOrder} options={receivableOrders.map((order) => ({ value: order.id, label: `${order.code} · ${order.supplierName} · ${order.orderStatus}` }))} required />
                <Field id="grn-date" label="Receipt date" type="date" value={receiptDraft.receiptDate} onChange={(value) => setReceiptDraft((current) => ({ ...current, receiptDate: value }))} required />
                <Field id="grn-delivery-ref" label="Supplier delivery reference" value={receiptDraft.deliveryReference} onChange={(value) => setReceiptDraft((current) => ({ ...current, deliveryReference: value }))} />
                <Field id="grn-received-by" label="Received by" value={receiptDraft.receivedBy} onChange={(value) => setReceiptDraft((current) => ({ ...current, receivedBy: value }))} required />
              </div>
              {selectedOrder && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="font-medium">{selectedOrder.code} · {selectedOrder.supplierName}</p><p className="text-sm text-muted-foreground">{branchName(selectedOrder.branchId)} · {selectedOrder.paymentTerms}</p></div>
                    <StatusBadge status={selectedOrder.orderStatus} />
                  </div>
                  {openReceiptLines.map(({ draftLine, poLine, index }) => {
                    const outstanding = decimal(poLine.orderedQuantity).minus(poLine.receivedQuantity)
                    return (
                      <div key={poLine.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_110px_130px_130px] sm:items-end">
                        <div><p className="font-medium">{poLine.sku} · {poLine.itemName}</p><p className="text-xs text-muted-foreground">Outstanding {formatNumber(outstanding, 4)} {poLine.unitOfMeasure} · cost {formatMoney(poLine.landedUnitCost)} / {poLine.unitOfMeasure}</p></div>
                        <p className="text-sm text-muted-foreground">Ordered {formatNumber(poLine.orderedQuantity, 4)}</p>
                        <Field id={`grn-accepted-${index}`} label="Accepted qty" type="number" min="0" max={outstanding.toFixed(4)} step="0.0001" value={draftLine.acceptedQuantity} onChange={(value) => updateReceiptLine(index, { acceptedQuantity: value })} />
                        <Field id={`grn-rejected-${index}`} label="Rejected qty" type="number" min="0" max={outstanding.toFixed(4)} step="0.0001" value={draftLine.rejectedQuantity} onChange={(value) => updateReceiptLine(index, { rejectedQuantity: value })} />
                        <div className="sm:col-span-4"><Field id={`grn-line-notes-${index}`} label="Line notes" value={draftLine.notes} onChange={(value) => updateReceiptLine(index, { notes: value })} placeholder="Optional damage or discrepancy detail" /></div>
                      </div>
                    )
                  })}
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                <div className="grid content-start gap-1.5"><Label htmlFor="grn-notes">Receipt notes</Label><Textarea id="grn-notes" value={receiptDraft.notes} onChange={(event) => setReceiptDraft((current) => ({ ...current, notes: event.target.value }))} /></div>
                <Button type="submit" disabled={!receiptDraft.purchaseOrderId}><PackageCheckIcon data-icon="inline-start" />Post goods receipt</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Goods receipt register</CardTitle><CardDescription>Posted receipts are immutable so stock and purchasing history remain auditable.</CardDescription></CardHeader>
        <CardContent>
          <DataTable rows={activeReceipts} columns={receiptColumns} exportName="goods-receipts" searchPlaceholder="Search goods receipts" emptyTitle="No goods receipts" emptyDescription="Accepted and rejected delivery records will appear here." />
        </CardContent>
      </Card>
    </div>
  )
}
