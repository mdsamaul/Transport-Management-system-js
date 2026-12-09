'use client'

import Link from 'next/link'
import { useState, type FormEvent, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import {
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  BoxesIcon,
  CircleDollarSignIcon,
  ClipboardListIcon,
  PackageCheckIcon,
  PlusIcon,
  TriangleAlertIcon,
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
  InventoryItem,
  InventoryMovement,
  InventoryTransaction,
  InventoryTransactionType,
} from '@/lib/data/types'

export type InventoryPageKey =
  | 'inventory-dashboard'
  | 'item-master'
  | 'stock-in'
  | 'stock-out'
  | 'stock-ledger'
  | 'low-stock'

const pageTitles: Record<InventoryPageKey, string> = {
  'inventory-dashboard': 'Inventory Dashboard',
  'item-master': 'Item Master',
  'stock-in': 'Stock In',
  'stock-out': 'Stock Out',
  'stock-ledger': 'Stock Ledger',
  'low-stock': 'Low Stock Alerts',
}

const pageLinks: Array<{ key: InventoryPageKey; description: string }> = [
  { key: 'item-master', description: 'Create item SKUs, set units and reorder levels, and capture opening stock.' },
  { key: 'stock-in', description: 'Receive purchases, returns and positive stock adjustments into a branch.' },
  { key: 'stock-out', description: 'Issue or write off stock with availability checks and weighted-average costing.' },
  { key: 'stock-ledger', description: 'Search the complete movement history with a running branch balance.' },
  { key: 'low-stock', description: 'Find item and branch balances at or below their reorder point.' },
]

const units = ['Each', 'Piece', 'Box', 'Pack', 'Set', 'Kg', 'Gram', 'Litre', 'Meter', 'Roll', 'Bag']
const inboundTypes: Array<{ value: Exclude<InventoryTransactionType, 'issue' | 'damage'>; label: string }> = [
  { value: 'purchase', label: 'Purchase receipt' },
  { value: 'supplier-return', label: 'Return from supplier' },
  { value: 'adjustment', label: 'Positive adjustment' },
]
const outboundTypes: Array<{ value: Extract<InventoryTransactionType, 'issue' | 'damage' | 'supplier-return' | 'adjustment'>; label: string }> = [
  { value: 'issue', label: 'Issue / consumption' },
  { value: 'damage', label: 'Damaged / write-off' },
  { value: 'supplier-return', label: 'Return to supplier' },
  { value: 'adjustment', label: 'Negative adjustment' },
]
const selectClassName =
  'border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50'

type ItemDraft = {
  companyId: string
  sku: string
  name: string
  category: string
  unitOfMeasure: string
  reorderLevel: string
  standardUnitCost: string
  openingBranchId: string
  openingQuantity: string
  notes: string
}

type MovementDraft = {
  itemId: string
  branchId: string
  transactionDate: string
  transactionType: InventoryTransactionType
  quantity: string
  unitCost: string
  reference: string
  counterparty: string
  notes: string
}

interface InventoryBalance {
  quantity: Decimal
  value: Decimal
}

interface LedgerRow extends InventoryTransaction {
  balanceAfter: string
}

interface LowStockRow {
  id: string
  companyId: string
  branchId: string
  itemId: string
  sku: string
  itemName: string
  category: string
  unitOfMeasure: string
  quantity: string
  reorderLevel: string
  shortage: string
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

function visibleCompanyRecords<T extends { companyId?: string }>(records: T[], userCompanyIds?: string[]) {
  if (!userCompanyIds?.length) return records
  return records.filter((record) => !record.companyId || userCompanyIds.includes(record.companyId))
}

function balanceAt(
  transactions: InventoryTransaction[],
  itemId: string,
  branchId: string,
  throughDate = '9999-12-31',
): InventoryBalance {
  const ordered = transactions
    .filter((record) => record.isActive && record.itemId === itemId && record.branchId === branchId && record.transactionDate <= throughDate)
    .sort((a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.createdAt.localeCompare(b.createdAt))
  return ordered.reduce<InventoryBalance>((balance, record) => {
    const quantity = decimal(record.quantity)
    const value = decimal(record.totalCost)
    return record.movement === 'in'
      ? { quantity: balance.quantity.plus(quantity), value: balance.value.plus(value) }
      : { quantity: balance.quantity.minus(quantity), value: balance.value.minus(value) }
  }, { quantity: new Decimal(0), value: new Decimal(0) })
}

function hasValidStockTimeline(transactions: InventoryTransaction[]) {
  const quantities = new Map<string, Decimal>()
  const values = new Map<string, Decimal>()
  const ordered = transactions
    .filter((record) => record.isActive)
    .sort((a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.createdAt.localeCompare(b.createdAt))
  for (const transaction of ordered) {
    const key = `${transaction.companyId}|${transaction.branchId}|${transaction.itemId}`
    const previousQuantity = quantities.get(key) ?? new Decimal(0)
    const previousValue = values.get(key) ?? new Decimal(0)
    const nextQuantity = transaction.movement === 'in'
      ? previousQuantity.plus(transaction.quantity)
      : previousQuantity.minus(transaction.quantity)
    const nextValue = transaction.movement === 'in'
      ? previousValue.plus(transaction.totalCost)
      : previousValue.minus(transaction.totalCost)
    if (nextQuantity.lessThan(0) || nextValue.lessThan(-0.02)) return false
    quantities.set(key, nextQuantity)
    values.set(key, nextValue)
  }
  return true
}

function buildLedgerRows(transactions: InventoryTransaction[]): LedgerRow[] {
  const balances = new Map<string, Decimal>()
  const ordered = [...transactions].sort(
    (a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.createdAt.localeCompare(b.createdAt),
  )
  const rows = ordered.map((transaction) => {
    const key = `${transaction.companyId}|${transaction.branchId}|${transaction.itemId}`
    const previous = balances.get(key) ?? new Decimal(0)
    const next = transaction.isActive
      ? transaction.movement === 'in'
        ? previous.plus(transaction.quantity)
        : previous.minus(transaction.quantity)
      : previous
    if (transaction.isActive) balances.set(key, next)
    return { ...transaction, balanceAfter: next.toFixed(4) }
  })
  return rows.reverse()
}

function movementDraft(type: InventoryTransactionType): MovementDraft {
  return {
    itemId: '',
    branchId: '',
    transactionDate: localDateString(),
    transactionType: type,
    quantity: '',
    unitCost: '',
    reference: '',
    counterparty: '',
    notes: '',
  }
}

function Header({
  pageKey,
  description,
  actions,
}: {
  pageKey: InventoryPageKey
  description: string
  actions?: ReactNode
}) {
  return (
    <PageHeader
      title={pageTitles[pageKey]}
      description={description}
      breadcrumbs={[
        { label: 'Inventory', href: '/inventory/inventory-dashboard' },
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

export function InventoryPages({ pageKey }: { pageKey: InventoryPageKey }) {
  const { user } = useCurrentUser()
  const companies = useEntityList('companies').filter(
    (company) => company.isActive && (!user?.companyIds.length || user.companyIds.includes(company.id)),
  )
  const branches = visibleCompanyRecords(useEntityList('branches'), user?.companyIds).filter((branch) => branch.isActive)
  const items = visibleCompanyRecords(useEntityList('inventoryItems'), user?.companyIds)
  const transactions = visibleCompanyRecords(useEntityList('inventoryTransactions'), user?.companyIds)
  const activeItems = items.filter((item) => item.isActive)
  const [itemDraft, setItemDraft] = useState<ItemDraft>({
    companyId: '',
    sku: '',
    name: '',
    category: '',
    unitOfMeasure: 'Each',
    reorderLevel: '',
    standardUnitCost: '',
    openingBranchId: '',
    openingQuantity: '',
    notes: '',
  })
  const [editingItemId, setEditingItemId] = useState('')
  const [stockInDraft, setStockInDraft] = useState<MovementDraft>(movementDraft('purchase'))
  const [stockOutDraft, setStockOutDraft] = useState<MovementDraft>(movementDraft('issue'))
  const today = localDateString()

  const itemName = (itemId: string) => {
    const item = items.find((record) => record.id === itemId)
    return item ? `${item.sku} · ${item.name}` : 'Unknown item'
  }
  const branchName = (branchId: string) => branches.find((branch) => branch.id === branchId)?.name ?? 'Unknown branch'

  const lowStockRows: LowStockRow[] = activeItems.flatMap((item) =>
    branches
      .filter((branch) => branch.companyId === item.companyId)
      .map((branch) => {
        const balance = balanceAt(transactions, item.id, branch.id, today)
        const reorderLevel = decimal(item.reorderLevel)
        return {
          id: `${item.id}-${branch.id}`,
          companyId: item.companyId,
          branchId: branch.id,
          itemId: item.id,
          sku: item.sku,
          itemName: item.name,
          category: item.category,
          unitOfMeasure: item.unitOfMeasure,
          quantity: balance.quantity.toFixed(4),
          reorderLevel: reorderLevel.toFixed(4),
          shortage: Decimal.max(reorderLevel.minus(balance.quantity), 0).toFixed(4),
        }
      })
      .filter((row) => decimal(row.quantity).lessThanOrEqualTo(row.reorderLevel)),
  )
  const stockLocationCount = activeItems.reduce((count, item) =>
    count + branches.filter((branch) =>
      branch.companyId === item.companyId && balanceAt(transactions, item.id, branch.id, today).quantity.greaterThan(0),
    ).length, 0,
  )
  const stockValuation = activeItems.reduce((total, item) =>
    total.plus(branches
      .filter((branch) => branch.companyId === item.companyId)
      .reduce((itemValue, branch) => itemValue.plus(balanceAt(transactions, item.id, branch.id, today).value), new Decimal(0))),
    new Decimal(0),
  )
  const recentMovements = transactions.filter((record) => record.isActive).slice(0, 5)

  const saveItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const companyId = itemDraft.companyId || companies[0]?.id || ''
    const sku = itemDraft.sku.trim()
    const name = itemDraft.name.trim()
    if (!companyId || !sku || !name || !itemDraft.category.trim() || !itemDraft.unitOfMeasure.trim()) {
      toast.error('Complete the company, SKU, item name, category and unit fields.')
      return
    }
    if (items.some((item) => item.companyId === companyId && item.sku.trim().toLocaleLowerCase() === sku.toLocaleLowerCase() && item.id !== editingItemId)) {
      toast.error('This SKU already exists for the selected company.')
      return
    }
    if (!validNonNegative(itemDraft.reorderLevel) || !validNonNegative(itemDraft.standardUnitCost)) {
      toast.error('Reorder level and standard unit cost must be valid non-negative amounts.')
      return
    }
    if (!editingItemId && itemDraft.openingQuantity && !validNonNegative(itemDraft.openingQuantity)) {
      toast.error('Enter a valid non-negative opening quantity.')
      return
    }
    const payload = {
      companyId,
      sku,
      name,
      category: itemDraft.category.trim(),
      unitOfMeasure: itemDraft.unitOfMeasure.trim(),
      reorderLevel: decimal(itemDraft.reorderLevel).toFixed(4),
      standardUnitCost: decimal(itemDraft.standardUnitCost).toFixed(4),
      notes: itemDraft.notes.trim(),
    }
    if (editingItemId) {
      const saved = repositories.inventoryItems.update(editingItemId, payload)
      if (!saved) {
        toast.error('The inventory item could not be updated.')
        return
      }
      setEditingItemId('')
      setItemDraft({
        companyId,
        sku: '',
        name: '',
        category: '',
        unitOfMeasure: 'Each',
        reorderLevel: '',
        standardUnitCost: '',
        openingBranchId: '',
        openingQuantity: '',
        notes: '',
      })
      toast.success(`${saved.sku} updated.`)
      return
    }
    const openingQuantity = itemDraft.openingQuantity ? decimal(itemDraft.openingQuantity) : new Decimal(0)
    if (openingQuantity.greaterThan(0) && !itemDraft.openingBranchId) {
      toast.error('Choose the branch where opening stock is held.')
      return
    }
    const item = repositories.inventoryItems.create(payload)
    if (openingQuantity.greaterThan(0)) {
      const openingCost = openingQuantity.times(payload.standardUnitCost)
      repositories.inventoryTransactions.create({
        companyId,
        branchId: itemDraft.openingBranchId,
        itemId: item.id,
        transactionDate: today,
        movement: 'in',
        transactionType: 'opening',
        quantity: openingQuantity.toFixed(4),
        unitCost: payload.standardUnitCost,
        totalCost: openingCost.toFixed(2),
        reference: `Opening balance ${item.code}`,
        counterparty: '',
        notes: 'Opening stock entered during item setup.',
      })
    }
    setItemDraft({
      companyId,
      sku: '',
      name: '',
      category: '',
      unitOfMeasure: 'Each',
      reorderLevel: '',
      standardUnitCost: '',
      openingBranchId: '',
      openingQuantity: '',
      notes: '',
    })
    toast.success(`Inventory item ${item.sku} created.`)
  }

  const editItem = (item: InventoryItem) => {
    setEditingItemId(item.id)
    setItemDraft({
      companyId: item.companyId,
      sku: item.sku,
      name: item.name,
      category: item.category,
      unitOfMeasure: item.unitOfMeasure,
      reorderLevel: item.reorderLevel,
      standardUnitCost: item.standardUnitCost,
      openingBranchId: '',
      openingQuantity: '',
      notes: item.notes,
    })
  }

  const cancelItemEdit = () => {
    setEditingItemId('')
    setItemDraft((current) => ({ ...current, sku: '', name: '', category: '', reorderLevel: '', standardUnitCost: '', openingQuantity: '', notes: '' }))
  }

  const toggleItem = (item: InventoryItem) => {
    if (item.isActive) {
      const hasStock = branches.some((branch) =>
        branch.companyId === item.companyId && balanceAt(transactions, item.id, branch.id, today).quantity.greaterThan(0),
      )
      if (hasStock) {
        toast.error('An item with stock on hand cannot be deactivated. Issue or adjust the remaining stock first.')
        return
      }
      repositories.inventoryItems.deactivate(item.id)
    } else {
      repositories.inventoryItems.activate(item.id)
    }
    toast.success(item.isActive ? `${item.sku} deactivated.` : `${item.sku} reactivated.`)
  }

  const saveStockIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const item = activeItems.find((record) => record.id === stockInDraft.itemId)
    const branch = branches.find((record) => record.id === stockInDraft.branchId)
    if (!item || !branch || branch.companyId !== item.companyId) {
      toast.error('Select an item and a branch within the same company.')
      return
    }
    if (!positive(stockInDraft.quantity) || !validNonNegative(stockInDraft.unitCost)) {
      toast.error('Quantity must be greater than zero and unit cost cannot be negative.')
      return
    }
    if (!stockInDraft.transactionDate || stockInDraft.transactionDate > today) {
      toast.error('Stock receipt date must be today or earlier.')
      return
    }
    const quantity = decimal(stockInDraft.quantity)
    const unitCost = decimal(stockInDraft.unitCost)
    const transaction = repositories.inventoryTransactions.create({
      companyId: item.companyId,
      branchId: branch.id,
      itemId: item.id,
      transactionDate: stockInDraft.transactionDate,
      movement: 'in',
      transactionType: stockInDraft.transactionType,
      quantity: quantity.toFixed(4),
      unitCost: unitCost.toFixed(4),
      totalCost: quantity.times(unitCost).toFixed(2),
      reference: stockInDraft.reference.trim(),
      counterparty: stockInDraft.counterparty.trim(),
      notes: stockInDraft.notes.trim(),
    })
    setStockInDraft((current) => ({ ...current, quantity: '', reference: '', counterparty: '', notes: '' }))
    toast.success(`${formatNumber(quantity, 4)} ${item.unitOfMeasure} received (${transaction.code}).`)
  }

  const saveStockOut = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const item = activeItems.find((record) => record.id === stockOutDraft.itemId)
    const branch = branches.find((record) => record.id === stockOutDraft.branchId)
    if (!item || !branch || branch.companyId !== item.companyId) {
      toast.error('Select an item and a branch within the same company.')
      return
    }
    if (!positive(stockOutDraft.quantity)) {
      toast.error('Issue quantity must be greater than zero.')
      return
    }
    if (!stockOutDraft.transactionDate || stockOutDraft.transactionDate > today) {
      toast.error('Stock issue date must be today or earlier.')
      return
    }
    const available = balanceAt(transactions, item.id, branch.id, stockOutDraft.transactionDate)
    const quantity = decimal(stockOutDraft.quantity)
    if (available.quantity.lessThan(quantity)) {
      toast.error(`Insufficient stock. ${formatNumber(available.quantity, 4)} ${item.unitOfMeasure} available on that date.`)
      return
    }
    const unitCost = available.quantity.greaterThan(0)
      ? available.value.dividedBy(available.quantity)
      : decimal(item.standardUnitCost)
    const transactionDate = stockOutDraft.transactionDate
    const projected: InventoryTransaction = {
      id: 'inventory_projection',
      code: 'INV-PROJECTION',
      status: 'active',
      isActive: true,
      createdBy: 'Inventory projection',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      companyId: item.companyId,
      branchId: branch.id,
      itemId: item.id,
      transactionDate,
      movement: 'out',
      transactionType: stockOutDraft.transactionType,
      quantity: quantity.toFixed(4),
      unitCost: unitCost.toFixed(4),
      totalCost: quantity.times(unitCost).toFixed(2),
      reference: stockOutDraft.reference.trim(),
      counterparty: stockOutDraft.counterparty.trim(),
      notes: stockOutDraft.notes.trim(),
    }
    if (!hasValidStockTimeline([...transactions, projected])) {
      toast.error('This backdated issue would make a later stock balance negative.')
      return
    }
    const transaction = repositories.inventoryTransactions.create({
      companyId: item.companyId,
      branchId: branch.id,
      itemId: item.id,
      transactionDate,
      movement: 'out',
      transactionType: stockOutDraft.transactionType,
      quantity: quantity.toFixed(4),
      unitCost: unitCost.toFixed(4),
      totalCost: quantity.times(unitCost).toFixed(2),
      reference: stockOutDraft.reference.trim(),
      counterparty: stockOutDraft.counterparty.trim(),
      notes: stockOutDraft.notes.trim(),
    })
    setStockOutDraft((current) => ({ ...current, quantity: '', reference: '', counterparty: '', notes: '' }))
    toast.success(`${formatNumber(quantity, 4)} ${item.unitOfMeasure} issued at weighted-average cost ${formatMoney(unitCost)} per unit (${transaction.code}).`)
  }

  const toggleTransaction = (transaction: InventoryTransaction) => {
    const nextActive = !transaction.isActive
    const candidate = transactions.map((record) =>
      record.id === transaction.id ? { ...record, isActive: nextActive } : record,
    )
    if (!hasValidStockTimeline(candidate)) {
      toast.error('This movement cannot be voided because later issues depend on its stock.')
      return
    }
    if (nextActive) repositories.inventoryTransactions.activate(transaction.id)
    else repositories.inventoryTransactions.deactivate(transaction.id)
    toast.success(nextActive ? 'Stock movement restored.' : 'Stock movement voided.')
  }

  const itemColumns: Column<InventoryItem>[] = [
    { key: 'code', header: 'Item #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'sku', header: 'SKU', cell: (row) => row.sku, value: (row) => row.sku, sortable: true },
    { key: 'name', header: 'Item', cell: (row) => <div className="font-medium">{row.name}<p className="text-xs font-normal text-muted-foreground">{row.category}</p></div>, value: (row) => `${row.name} ${row.category}` },
    { key: 'uom', header: 'Unit', cell: (row) => row.unitOfMeasure, value: (row) => row.unitOfMeasure },
    { key: 'reorder', header: 'Reorder at', cell: (row) => `${formatNumber(row.reorderLevel, 4)} ${row.unitOfMeasure}`, value: (row) => Number(row.reorderLevel), align: 'right', sortable: true },
    { key: 'cost', header: 'Standard cost', cell: (row) => formatMoney(row.standardUnitCost), value: (row) => Number(row.standardUnitCost), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => row.isActive ? <Badge variant="outline" className="border-success/30 bg-success/10 text-success">Active</Badge> : <Badge variant="outline">Inactive</Badge>, value: (row) => row.isActive ? 'Active' : 'Inactive' },
    {
      key: 'actions',
      header: 'Actions',
      cell: (row) => <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => editItem(row)}>Edit</Button><Button size="sm" variant="outline" onClick={() => toggleItem(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</Button></div>,
    },
  ]

  const movementColumns: Column<InventoryTransaction>[] = [
    { key: 'code', header: 'Movement #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'date', header: 'Date', cell: (row) => formatDate(row.transactionDate), value: (row) => row.transactionDate, sortable: true },
    { key: 'item', header: 'Item', cell: (row) => itemName(row.itemId), value: (row) => itemName(row.itemId) },
    { key: 'branch', header: 'Branch', cell: (row) => branchName(row.branchId), value: (row) => branchName(row.branchId) },
    { key: 'type', header: 'Type', cell: (row) => row.transactionType.replaceAll('-', ' '), value: (row) => row.transactionType },
    { key: 'quantity', header: 'Quantity', cell: (row) => <span className={row.movement === 'in' ? 'text-success' : 'text-destructive'}>{row.movement === 'in' ? '+' : '−'}{formatNumber(row.quantity, 4)} {items.find((item) => item.id === row.itemId)?.unitOfMeasure ?? ''}</span>, value: (row) => Number(row.quantity), align: 'right', sortable: true },
    { key: 'cost', header: 'Movement value', cell: (row) => formatMoney(row.totalCost), value: (row) => Number(row.totalCost), align: 'right', sortable: true },
    { key: 'reference', header: 'Reference', cell: (row) => row.reference || '—', value: (row) => row.reference },
    { key: 'status', header: 'Status', cell: (row) => row.isActive ? <Badge variant="outline" className="border-success/30 bg-success/10 text-success">Posted</Badge> : <Badge variant="outline">Voided</Badge>, value: (row) => row.isActive ? 'Posted' : 'Voided' },
    { key: 'actions', header: 'Action', cell: (row) => <Button size="sm" variant="outline" onClick={() => toggleTransaction(row)}>{row.isActive ? 'Void' : 'Restore'}</Button> },
  ]

  const ledgerRows = buildLedgerRows(transactions)
  const ledgerColumns: Column<LedgerRow>[] = [
    { key: 'date', header: 'Date', cell: (row) => formatDate(row.transactionDate), value: (row) => row.transactionDate, sortable: true },
    { key: 'code', header: 'Movement #', cell: (row) => <span className="font-medium">{row.code}</span>, value: (row) => row.code, sortable: true },
    { key: 'item', header: 'Item', cell: (row) => itemName(row.itemId), value: (row) => itemName(row.itemId) },
    { key: 'branch', header: 'Branch', cell: (row) => branchName(row.branchId), value: (row) => branchName(row.branchId) },
    { key: 'type', header: 'Movement', cell: (row) => <Badge variant="outline" className={row.movement === 'in' ? 'border-success/30 bg-success/10 text-success' : ''}>{row.movement === 'in' ? 'Stock in' : 'Stock out'}</Badge>, value: (row) => row.movement },
    { key: 'quantity', header: 'Quantity', cell: (row) => `${row.movement === 'in' ? '+' : '−'}${formatNumber(row.quantity, 4)} ${items.find((item) => item.id === row.itemId)?.unitOfMeasure ?? ''}`, value: (row) => Number(row.quantity), align: 'right', sortable: true },
    { key: 'balance', header: 'Running balance', cell: (row) => `${formatNumber(row.balanceAfter, 4)} ${items.find((item) => item.id === row.itemId)?.unitOfMeasure ?? ''}`, value: (row) => Number(row.balanceAfter), align: 'right', sortable: true },
    { key: 'value', header: 'Movement value', cell: (row) => formatMoney(row.totalCost), value: (row) => Number(row.totalCost), align: 'right', sortable: true },
    { key: 'status', header: 'Status', cell: (row) => row.isActive ? 'Posted' : 'Voided', value: (row) => row.isActive ? 'Posted' : 'Voided' },
  ]

  const lowStockColumns: Column<LowStockRow>[] = [
    { key: 'sku', header: 'SKU', cell: (row) => <span className="font-medium">{row.sku}</span>, value: (row) => row.sku, sortable: true },
    { key: 'item', header: 'Item', cell: (row) => <div>{row.itemName}<p className="text-xs text-muted-foreground">{row.category}</p></div>, value: (row) => `${row.itemName} ${row.category}` },
    { key: 'branch', header: 'Branch', cell: (row) => branchName(row.branchId), value: (row) => branchName(row.branchId) },
    { key: 'onHand', header: 'On hand', cell: (row) => `${formatNumber(row.quantity, 4)} ${row.unitOfMeasure}`, value: (row) => Number(row.quantity), align: 'right', sortable: true },
    { key: 'reorder', header: 'Reorder level', cell: (row) => `${formatNumber(row.reorderLevel, 4)} ${row.unitOfMeasure}`, value: (row) => Number(row.reorderLevel), align: 'right', sortable: true },
    { key: 'shortage', header: 'Shortage', cell: (row) => <span className="font-medium text-destructive">{formatNumber(row.shortage, 4)} {row.unitOfMeasure}</span>, value: (row) => Number(row.shortage), align: 'right', sortable: true },
  ]

  const quickLinks = pageLinks.map(({ key, description }) => (
    <Link key={key} href={`/inventory/${key}`} className="group rounded-lg border p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium group-hover:text-primary">{pageTitles[key]}</p>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <ClipboardListIcon className="size-4 shrink-0 text-muted-foreground" />
      </div>
    </Link>
  ))

  const itemForm = (
    <Card>
      <CardHeader>
        <CardTitle>{editingItemId ? 'Edit inventory item' : 'Register an inventory item'}</CardTitle>
        <CardDescription>SKUs are unique within each company. Opening stock is recorded in the selected branch.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveItem}>
          <SelectField id="inventory-item-company" label="Company" value={itemDraft.companyId || companies[0]?.id || ''} onChange={(companyId) => setItemDraft((current) => ({ ...current, companyId, openingBranchId: '' }))} options={companies.map((company) => ({ value: company.id, label: company.name }))} required />
          <Field id="inventory-item-sku" label="SKU" value={itemDraft.sku} onChange={(sku) => setItemDraft((current) => ({ ...current, sku }))} placeholder="e.g. FILTER-OIL-01" required />
          <Field id="inventory-item-name" label="Item name" value={itemDraft.name} onChange={(name) => setItemDraft((current) => ({ ...current, name }))} placeholder="Inventory item name" required />
          <Field id="inventory-item-category" label="Category" value={itemDraft.category} onChange={(category) => setItemDraft((current) => ({ ...current, category }))} placeholder="e.g. Spare parts" required />
          <SelectField id="inventory-item-uom" label="Unit of measure" value={itemDraft.unitOfMeasure} onChange={(unitOfMeasure) => setItemDraft((current) => ({ ...current, unitOfMeasure }))} options={units.map((unit) => ({ value: unit, label: unit }))} required />
          <Field id="inventory-item-reorder" label="Reorder level" type="number" min="0" step="0.0001" value={itemDraft.reorderLevel} onChange={(reorderLevel) => setItemDraft((current) => ({ ...current, reorderLevel }))} required />
          <Field id="inventory-item-cost" label="Standard unit cost (৳)" type="number" min="0" step="0.0001" value={itemDraft.standardUnitCost} onChange={(standardUnitCost) => setItemDraft((current) => ({ ...current, standardUnitCost }))} required />
          {!editingItemId && (
            <>
              <SelectField id="inventory-opening-branch" label="Opening stock branch (optional)" value={itemDraft.openingBranchId} onChange={(openingBranchId) => setItemDraft((current) => ({ ...current, openingBranchId }))} options={branches.filter((branch) => branch.companyId === (itemDraft.companyId || companies[0]?.id)).map((branch) => ({ value: branch.id, label: branch.name }))} />
              <Field id="inventory-opening-quantity" label="Opening quantity (optional)" type="number" min="0" step="0.0001" value={itemDraft.openingQuantity} onChange={(openingQuantity) => setItemDraft((current) => ({ ...current, openingQuantity }))} />
            </>
          )}
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="inventory-item-notes">Notes</Label>
            <Textarea id="inventory-item-notes" value={itemDraft.notes} onChange={(event) => setItemDraft((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional item description or storage instructions" />
          </div>
          <div className="flex justify-end gap-2 md:col-span-2 xl:col-span-3">
            {editingItemId && <Button type="button" variant="outline" onClick={cancelItemEdit}>Cancel</Button>}
            <Button type="submit">{editingItemId ? 'Save changes' : 'Create item'}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const activeStockInItems = activeItems.filter((item) => item.companyId)
  const selectedStockInItem = activeStockInItems.find((item) => item.id === stockInDraft.itemId)
  const stockInBranches = branches.filter((branch) => branch.companyId === selectedStockInItem?.companyId)
  const stockInBalance = selectedStockInItem && stockInDraft.branchId
    ? balanceAt(transactions, selectedStockInItem.id, stockInDraft.branchId, stockInDraft.transactionDate)
    : { quantity: new Decimal(0), value: new Decimal(0) }
  const stockInForm = (
    <Card>
      <CardHeader>
        <CardTitle>Receive stock</CardTitle>
        <CardDescription>Receipts increase branch stock and update the moving weighted-average cost.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveStockIn}>
          <SelectField id="inventory-stockin-item" label="Item" value={stockInDraft.itemId} onChange={(itemId) => {
            const item = activeItems.find((record) => record.id === itemId)
            setStockInDraft((current) => ({ ...current, itemId, branchId: '', unitCost: item?.standardUnitCost ?? '' }))
          }} options={activeStockInItems.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))} required />
          <SelectField id="inventory-stockin-branch" label="Receiving branch" value={stockInDraft.branchId} onChange={(branchId) => setStockInDraft((current) => ({ ...current, branchId }))} options={stockInBranches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <Field id="inventory-stockin-date" label="Receipt date" type="date" value={stockInDraft.transactionDate} onChange={(transactionDate) => setStockInDraft((current) => ({ ...current, transactionDate }))} required />
          <SelectField id="inventory-stockin-type" label="Receipt type" value={stockInDraft.transactionType} onChange={(transactionType) => setStockInDraft((current) => ({ ...current, transactionType: transactionType as InventoryTransactionType }))} options={inboundTypes} required />
          <Field id="inventory-stockin-quantity" label={`Quantity${selectedStockInItem ? ` (${selectedStockInItem.unitOfMeasure})` : ''}`} type="number" min="0.0001" step="0.0001" value={stockInDraft.quantity} onChange={(quantity) => setStockInDraft((current) => ({ ...current, quantity }))} required />
          <Field id="inventory-stockin-cost" label="Unit cost (৳)" type="number" min="0" step="0.0001" value={stockInDraft.unitCost} onChange={(unitCost) => setStockInDraft((current) => ({ ...current, unitCost }))} required />
          <Field id="inventory-stockin-counterparty" label="Supplier / counterparty" value={stockInDraft.counterparty} onChange={(counterparty) => setStockInDraft((current) => ({ ...current, counterparty }))} />
          <Field id="inventory-stockin-reference" label="PO / invoice reference" value={stockInDraft.reference} onChange={(reference) => setStockInDraft((current) => ({ ...current, reference }))} />
          <div className="flex items-end text-sm text-muted-foreground">
            On hand on {formatDate(stockInDraft.transactionDate)}: <span className="ml-1 font-medium text-foreground">{formatNumber(stockInBalance.quantity, 4)} {selectedStockInItem?.unitOfMeasure ?? ''}</span>
          </div>
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="inventory-stockin-notes">Notes</Label>
            <Textarea id="inventory-stockin-notes" value={stockInDraft.notes} onChange={(event) => setStockInDraft((current) => ({ ...current, notes: event.target.value }))} />
          </div>
          <div className="flex items-center justify-between gap-3 md:col-span-2 xl:col-span-3">
            <p className="text-sm text-muted-foreground">Receipt value: <span className="font-semibold text-foreground">{formatMoney(decimal(stockInDraft.quantity).times(decimal(stockInDraft.unitCost)))}</span></p>
            <Button type="submit"><ArrowDownToLineIcon data-icon="inline-start" />Post stock in</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )

  const activeStockOutItems = activeItems
  const selectedStockOutItem = activeStockOutItems.find((item) => item.id === stockOutDraft.itemId)
  const stockOutBranches = branches.filter((branch) => branch.companyId === selectedStockOutItem?.companyId)
  const stockOutBalance = selectedStockOutItem && stockOutDraft.branchId
    ? balanceAt(transactions, selectedStockOutItem.id, stockOutDraft.branchId, stockOutDraft.transactionDate)
    : { quantity: new Decimal(0), value: new Decimal(0) }
  const averageCost = stockOutBalance.quantity.greaterThan(0)
    ? stockOutBalance.value.dividedBy(stockOutBalance.quantity)
    : decimal(selectedStockOutItem?.standardUnitCost)
  const stockOutForm = (
    <Card>
      <CardHeader>
        <CardTitle>Issue or adjust stock out</CardTitle>
        <CardDescription>Stock cannot go below zero. Issues are costed using the moving weighted average at the selected date.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveStockOut}>
          <SelectField id="inventory-stockout-item" label="Item" value={stockOutDraft.itemId} onChange={(itemId) => setStockOutDraft((current) => ({ ...current, itemId, branchId: '' }))} options={activeStockOutItems.map((item) => ({ value: item.id, label: `${item.sku} · ${item.name}` }))} required />
          <SelectField id="inventory-stockout-branch" label="Branch" value={stockOutDraft.branchId} onChange={(branchId) => setStockOutDraft((current) => ({ ...current, branchId }))} options={stockOutBranches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
          <Field id="inventory-stockout-date" label="Issue date" type="date" value={stockOutDraft.transactionDate} onChange={(transactionDate) => setStockOutDraft((current) => ({ ...current, transactionDate }))} required />
          <SelectField id="inventory-stockout-type" label="Issue type" value={stockOutDraft.transactionType} onChange={(transactionType) => setStockOutDraft((current) => ({ ...current, transactionType: transactionType as InventoryTransactionType }))} options={outboundTypes} required />
          <Field id="inventory-stockout-quantity" label={`Quantity${selectedStockOutItem ? ` (${selectedStockOutItem.unitOfMeasure})` : ''}`} type="number" min="0.0001" step="0.0001" value={stockOutDraft.quantity} onChange={(quantity) => setStockOutDraft((current) => ({ ...current, quantity }))} required />
          <Field id="inventory-stockout-recipient" label="Issued to / recipient" value={stockOutDraft.counterparty} onChange={(counterparty) => setStockOutDraft((current) => ({ ...current, counterparty }))} />
          <Field id="inventory-stockout-reference" label="Trip / reference" value={stockOutDraft.reference} onChange={(reference) => setStockOutDraft((current) => ({ ...current, reference }))} />
          <div className="flex items-end text-sm text-muted-foreground">
            Available: <span className="ml-1 font-medium text-foreground">{formatNumber(stockOutBalance.quantity, 4)} {selectedStockOutItem?.unitOfMeasure ?? ''}</span>
          </div>
          <div className="flex items-end text-sm text-muted-foreground">
            Average issue cost: <span className="ml-1 font-medium text-foreground">{formatMoney(averageCost)} / unit</span>
          </div>
          <div className="grid gap-1.5 md:col-span-2 xl:col-span-3">
            <Label htmlFor="inventory-stockout-notes">Notes</Label>
            <Textarea id="inventory-stockout-notes" value={stockOutDraft.notes} onChange={(event) => setStockOutDraft((current) => ({ ...current, notes: event.target.value }))} />
          </div>
          <div className="flex justify-end md:col-span-2 xl:col-span-3"><Button type="submit"><ArrowUpFromLineIcon data-icon="inline-start" />Post stock out</Button></div>
        </form>
      </CardContent>
    </Card>
  )

  if (pageKey === 'inventory-dashboard') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Review item availability, inventory value and branch reorder alerts." actions={<Button nativeButton={false} render={<Link href="/inventory/stock-in" />}><ArrowDownToLineIcon data-icon="inline-start" />Receive stock</Button>} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Active items" value={String(activeItems.length)} note={`${stockLocationCount} item and branch locations stocked`} icon={<BoxesIcon className="size-4" />} />
          <MetricCard label="Inventory valuation" value={formatMoney(stockValuation)} note="Based on posted movements and moving-average cost" icon={<CircleDollarSignIcon className="size-4" />} />
          <MetricCard label="Low-stock alerts" value={String(lowStockRows.length)} note="Item and branch balances at or below reorder level" icon={<TriangleAlertIcon className="size-4" />} />
          <MetricCard label="Posted movements" value={String(transactions.filter((record) => record.isActive).length)} note="Receipts, issues, returns and adjustments" icon={<PackageCheckIcon className="size-4" />} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">{quickLinks}</div>
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div><CardTitle>Reorder attention</CardTitle><CardDescription>Low stock is calculated separately for each item and branch.</CardDescription></div>
            <Button nativeButton={false} variant="outline" render={<Link href="/inventory/low-stock" />}>View all</Button>
          </CardHeader>
          <CardContent>
            <DataTable
              rows={lowStockRows.slice(0, 8)}
              columns={lowStockColumns}
              searchPlaceholder="Search low-stock items…"
              emptyTitle="No reorder alerts"
              emptyDescription="All active inventory items are above their branch reorder levels."
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent stock movements</CardTitle><CardDescription>Latest posted receipts and issues across your branches.</CardDescription></CardHeader>
          <CardContent><DataTable rows={recentMovements} columns={movementColumns.filter((column) => column.key !== 'actions')} searchPlaceholder="Search movements…" emptyTitle="No stock movements" emptyDescription="Receive opening stock or post a receipt to start the ledger." /></CardContent>
        </Card>
      </div>
    )
  }

  if (pageKey === 'item-master') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Maintain company item SKUs, unit costs, reorder levels and opening stock." />
        {itemForm}
        <Card><CardHeader><CardTitle>Inventory item register</CardTitle><CardDescription>Items with stock on hand cannot be deactivated; stock history remains available in the ledger.</CardDescription></CardHeader><CardContent><DataTable rows={items} columns={itemColumns} searchPlaceholder="Search items by SKU or name…" exportName="inventory-items" emptyTitle="No inventory items" emptyDescription="Register your first stock item above." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'stock-in') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Post purchase receipts, returns and positive adjustments to branch stock." actions={<Button nativeButton={false} variant="outline" render={<Link href="/inventory/stock-ledger" />}><ClipboardListIcon data-icon="inline-start" />Stock ledger</Button>} />
        {stockInForm}
        <Card><CardHeader><CardTitle>Receipt register</CardTitle><CardDescription>Voided receipts remain visible in the ledger and are excluded from stock valuation.</CardDescription></CardHeader><CardContent><DataTable rows={transactions.filter((record) => record.movement === 'in')} columns={movementColumns} searchPlaceholder="Search stock receipts…" exportName="stock-in-register" emptyTitle="No stock receipts" emptyDescription="Receive stock or create an item with an opening balance." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'stock-out') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Issue stock to operations, record write-offs or post a negative adjustment." actions={<Button nativeButton={false} variant="outline" render={<Link href="/inventory/stock-ledger" />}><ClipboardListIcon data-icon="inline-start" />Stock ledger</Button>} />
        {stockOutForm}
        <Card><CardHeader><CardTitle>Issue register</CardTitle><CardDescription>Stock is checked at the transaction date; issues that would create a negative later balance are rejected.</CardDescription></CardHeader><CardContent><DataTable rows={transactions.filter((record) => record.movement === 'out')} columns={movementColumns} searchPlaceholder="Search stock issues…" exportName="stock-out-register" emptyTitle="No stock issues" emptyDescription="Posted stock issues will appear here." /></CardContent></Card>
      </div>
    )
  }

  if (pageKey === 'stock-ledger') {
    return (
      <div className="space-y-6">
        <Header pageKey={pageKey} description="Search every posted or voided stock movement with a recalculated running branch balance." />
        <Card><CardHeader><CardTitle>Inventory movement ledger</CardTitle><CardDescription>Balances are recalculated chronologically and reflect voided movements.</CardDescription></CardHeader><CardContent><DataTable rows={ledgerRows} columns={ledgerColumns} searchPlaceholder="Search item, branch, SKU or reference…" exportName="inventory-stock-ledger" emptyTitle="No ledger movements" emptyDescription="Create an item opening balance or post a stock receipt." /></CardContent></Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Header pageKey={pageKey} description="Identify item and branch balances at or below their configured reorder quantity." actions={<Button nativeButton={false} variant="outline" render={<Link href="/inventory/stock-in" />}><ArrowDownToLineIcon data-icon="inline-start" />Receive stock</Button>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Items to reorder" value={String(lowStockRows.length)} note="Active item and branch combinations" icon={<TriangleAlertIcon className="size-4" />} />
        <MetricCard label="Zero balance" value={String(lowStockRows.filter((row) => decimal(row.quantity).isZero()).length)} note="No posted stock available at the branch" icon={<BoxesIcon className="size-4" />} />
        <MetricCard label="Potential shortage" value={String(lowStockRows.filter((row) => decimal(row.shortage).greaterThan(0)).length)} note="On-hand quantities below the reorder point" icon={<PackageCheckIcon className="size-4" />} />
      </div>
      <Card><CardHeader><CardTitle>Low-stock register</CardTitle><CardDescription>Review branch-specific quantity and the amount needed to reach the reorder point.</CardDescription></CardHeader><CardContent><DataTable rows={lowStockRows} columns={lowStockColumns} searchPlaceholder="Search low-stock items…" exportName="inventory-low-stock" emptyTitle="No low-stock items" emptyDescription="All active items are above their branch reorder levels." /></CardContent></Card>
    </div>
  )
}
