import Decimal from 'decimal.js'
import { createBangladeshDemoRecords } from './demo-records'
import type {
  ApprovalMatrixRule,
  ApprovalWorkflowType,
  AppNotification,
  AnnualBudget,
  Booking,
  Branch,
  CargoClaim,
  ChartOfAccount,
  Company,
  ConsignmentNote,
  CustomerComplaint,
  CustomerPortalRequest,
  CustomerPayment,
  CrewMember,
  EntityData,
  Driver,
  DriverAttendance,
  DriverLicense,
  DriverSettlement,
  Employee,
  EmployeeAttendance,
  EmployeeLeaveRequest,
  PayrollRun,
  DispatchRecord,
  Expense,
  ExpenseAllocation,
  ExpenseSettlement,
  FuelConsumption,
  FuelIssue,
  FuelPurchase,
  InventoryItem,
  InventoryTransaction,
  GoodsReceiptNote,
  JournalVoucher,
  MonthlyMetric,
  NotificationChannelSettings,
  NotificationPreference,
  GatePass,
  LoadingRequest,
  MaintenanceJobCard,
  VehicleDowntime,
  VehicleMaintenanceSchedule,
  VehicleTyre,
  MasterDataRecord,
  OrganizationSetup,
  PortalSettings,
  PortalUser,
  PurchaseOrder,
  PurchaseRequisition,
  Role,
  SalesEnquiry,
  SalesOrder,
  SalesQuotation,
  SalesRate,
  SupplierQuotation,
  SupplierPayment,
  TripStatusSnapshot,
  TransportTrip,
  ProofOfDelivery,
  User,
  Vehicle,
  VehicleDocument,
  VehicleLocation,
  Geofence,
  TrackingAlert,
} from './types'

/** Demo data is frozen to this date so numbers are identical on every reset. */
export const DEMO_TODAY = '2026-12-07'
const SEED_TIMESTAMP = '2025-07-01T09:00:00.000Z'
const SYSTEM = 'System (seed)'
export const DEMO_PASSWORD = 'Demo@1234'

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function base(id: string, code: string) {
  return {
    id,
    code,
    status: 'active' as const,
    isActive: true,
    createdBy: SYSTEM,
    createdAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
  }
}

const companies: Company[] = [
  {
    ...base('cmp_001', 'CMP-0001'),
    name: 'Padma Logistics Ltd.',
    legalName: 'Padma Logistics Limited',
    tin: '512384920117',
    bin: '000384921-0101',
    phone: '01711-204580',
    email: 'info@padmalogistics.com.bd',
    address: 'House 42, Road 7, Tejgaon I/A',
    city: 'Dhaka',
    baseCurrency: 'BDT',
  },
  {
    ...base('cmp_002', 'CMP-0002'),
    name: 'Jamuna Freight Services Ltd.',
    legalName: 'Jamuna Freight Services Limited',
    tin: '628104773902',
    bin: '000628104-0203',
    phone: '01819-447210',
    email: 'ops@jamunafreight.com.bd',
    address: 'Plot 11, Pangaon ICD Road, Keraniganj',
    city: 'Narayanganj',
    baseCurrency: 'BDT',
  },
  {
    ...base('cmp_003', 'CMP-0003'),
    name: 'Karnaphuli Transport Co.',
    legalName: 'Karnaphuli Transport Company Limited',
    tin: '734920118455',
    bin: '000734920-0305',
    phone: '01915-338742',
    email: 'contact@karnaphulitransport.com.bd',
    address: 'Sherpur Bus Terminal Road',
    city: 'Bogura',
    baseCurrency: 'BDT',
  },
]

const branches: Branch[] = [
  {
    ...base('br_001', 'BR-0001'),
    companyId: 'cmp_001',
    name: 'Dhaka Head Office',
    branchType: 'Head Office',
    city: 'Dhaka',
    address: 'Tejgaon Industrial Area, Dhaka 1208',
    phone: '01711-204581',
    managerName: 'Farhana Rahman',
  },
  {
    ...base('br_002', 'BR-0002'),
    companyId: 'cmp_001',
    name: 'Chattogram Port Branch',
    branchType: 'Hub',
    city: 'Chattogram',
    address: 'Port Access Road, Bandar, Chattogram 4100',
    phone: '01711-204582',
    managerName: 'Imran Chowdhury',
  },
  {
    ...base('br_003', 'BR-0003'),
    companyId: 'cmp_002',
    name: 'Pangaon ICD Hub',
    branchType: 'Hub',
    city: 'Narayanganj',
    address: 'Pangaon Inland Container Terminal, Keraniganj',
    phone: '01819-447211',
    managerName: 'Tanvir Hasan',
  },
  {
    ...base('br_004', 'BR-0004'),
    companyId: 'cmp_002',
    name: 'Benapole Border Office',
    branchType: 'Border Office',
    city: 'Jashore',
    address: 'Benapole Land Port, Sharsha, Jashore',
    phone: '01819-447212',
    managerName: 'Sabina Yasmin',
  },
  {
    ...base('br_005', 'BR-0005'),
    companyId: 'cmp_003',
    name: 'Bogura Main Branch',
    branchType: 'Head Office',
    city: 'Bogura',
    address: 'Sherpur Road, Bogura 5800',
    phone: '01915-338743',
    managerName: 'Mahmudul Karim',
  },
  {
    ...base('br_006', 'BR-0006'),
    companyId: 'cmp_003',
    name: 'Sylhet Branch',
    branchType: 'Branch',
    city: 'Sylhet',
    address: 'Kadamtali Truck Stand, Sylhet 3100',
    phone: '01915-338744',
    managerName: 'Nusrat Jahan',
  },
]

const standardAccounts: Array<Pick<ChartOfAccount, 'accountCode' | 'name' | 'category' | 'subcategory' | 'normalBalance' | 'isControlAccount'>> = [
  { accountCode: '1000', name: 'Cash on Hand', category: 'asset', subcategory: 'Current asset', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '1010', name: 'Bank Accounts', category: 'asset', subcategory: 'Current asset', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '1100', name: 'Accounts Receivable', category: 'asset', subcategory: 'Current asset', normalBalance: 'debit', isControlAccount: true },
  { accountCode: '1200', name: 'Inventory', category: 'asset', subcategory: 'Current asset', normalBalance: 'debit', isControlAccount: true },
  { accountCode: '1500', name: 'Vehicles and Equipment', category: 'asset', subcategory: 'Fixed asset', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '2000', name: 'Accounts Payable', category: 'liability', subcategory: 'Current liability', normalBalance: 'credit', isControlAccount: true },
  { accountCode: '2100', name: 'Accrued Expenses', category: 'liability', subcategory: 'Current liability', normalBalance: 'credit', isControlAccount: true },
  { accountCode: '2200', name: 'Tax Payable', category: 'liability', subcategory: 'Current liability', normalBalance: 'credit', isControlAccount: false },
  { accountCode: '3000', name: 'Owner Capital', category: 'equity', subcategory: 'Capital', normalBalance: 'credit', isControlAccount: false },
  { accountCode: '3100', name: 'Retained Earnings', category: 'equity', subcategory: 'Retained earnings', normalBalance: 'credit', isControlAccount: false },
  { accountCode: '4000', name: 'Freight Revenue', category: 'revenue', subcategory: 'Operating revenue', normalBalance: 'credit', isControlAccount: false },
  { accountCode: '4100', name: 'Other Operating Revenue', category: 'revenue', subcategory: 'Operating revenue', normalBalance: 'credit', isControlAccount: false },
  { accountCode: '5000', name: 'Direct Trip Costs', category: 'cost-of-sales', subcategory: 'Direct cost', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '6000', name: 'Operating Expenses', category: 'expense', subcategory: 'Operating expense', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '6100', name: 'Salaries and Crew', category: 'expense', subcategory: 'Operating expense', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '6200', name: 'Repairs and Maintenance', category: 'expense', subcategory: 'Operating expense', normalBalance: 'debit', isControlAccount: false },
  { accountCode: '6300', name: 'Depreciation Expense', category: 'expense', subcategory: 'Operating expense', normalBalance: 'debit', isControlAccount: false },
]

const chartOfAccounts: ChartOfAccount[] = companies.flatMap((company) =>
  standardAccounts.map((account) => ({
    ...base(`coa_${company.id}_${account.accountCode}`, `COA-${company.id}-${account.accountCode}`),
    companyId: company.id,
    ...account,
    isSystem: true,
    description: 'Standard transport ERP account.',
  })),
)

const ops = ['fleet', 'drivers-crew', 'routes-trips', 'loading-dispatch', 'gps-tracking', 'fuel', 'maintenance', 'booking-shipment']
const finance = ['accounting', 'expenses', 'gp-analysis', 'budget', 'customers-crm']

const roles: Role[] = [
  {
    ...base('role_super_admin', 'ROL-0001'),
    name: 'Super Administrator',
    description: 'Full access to every company, branch and module.',
    permissions: ['*'],
  },
  {
    ...base('role_company_admin', 'ROL-0002'),
    name: 'Company Administrator',
    description: 'Administers one company: users, settings and all modules.',
    permissions: ['*.*.*'],
  },
  {
    ...base('role_dispatch_officer', 'ROL-0003'),
    name: 'Dispatch Officer',
    description: 'Plans trips, dispatches vehicles and confirms deliveries.',
    permissions: [
      'dashboard.*.view',
      'master-data.*.view',
      'notifications.*.*',
      'approvals.*.view',
      'reports.operations-reports.*',
      ...ops.flatMap((m) => [`${m}.*.view`, `${m}.*.create`, `${m}.*.edit`, `${m}.*.print`, `${m}.*.export`]),
    ],
  },
  {
    ...base('role_accountant', 'ROL-0004'),
    name: 'Accountant',
    description: 'Records vouchers, invoices and expenses; prepares statements.',
    permissions: [
      'dashboard.*.view',
      'master-data.*.view',
      'notifications.*.*',
      'reports.*.view',
      'reports.*.export',
      'procurement.*.view',
      ...finance.flatMap((m) => [`${m}.*.view`, `${m}.*.create`, `${m}.*.edit`, `${m}.*.print`, `${m}.*.export`]),
    ],
  },
  {
    ...base('role_management_viewer', 'ROL-0005'),
    name: 'Management Viewer',
    description: 'Read-only access to every module with export and print.',
    permissions: ['*.*.view', '*.*.export', '*.*.print'],
  },
]

const approvalWorkflowTypes: ApprovalWorkflowType[] = [
  'expense',
  'purchase-requisition',
  'annual-budget',
  'leave-request',
  'payroll',
]

const approvalMatrixRules: ApprovalMatrixRule[] = companies.flatMap((company) =>
  approvalWorkflowTypes.map((workflowType, index) => ({
    ...base(`apr_${company.id}_${index + 1}`, `APR-${company.id}-${String(index + 1).padStart(2, '0')}`),
    companyId: company.id,
    workflowType,
    approverRoleId: 'role_company_admin',
    minimumAmount: '0',
    maximumAmount: '',
    requiresRejectionNote: true,
  })),
)

function user(
  n: number,
  name: string,
  email: string,
  roleId: string,
  designation: string,
  companyIds: string[],
  defaultBranchId: string,
): User {
  return {
    ...base(`usr_${String(n).padStart(3, '0')}`, `USR-${String(n).padStart(4, '0')}`),
    name,
    email,
    phone: `0171${String(1000000 + n * 7919).slice(0, 7)}`,
    designation,
    roleId,
    companyIds,
    defaultCompanyId: companyIds[0],
    defaultBranchId,
    demoPassword: DEMO_PASSWORD,
  }
}

const allCompanies = companies.map((c) => c.id)

const users: User[] = [
  user(1, 'Rafiq Ahmed', 'admin@demo.erp', 'role_super_admin', 'Group IT Head', allCompanies, 'all'),
  user(2, 'Farhana Rahman', 'companyadmin@demo.erp', 'role_company_admin', 'Head of Operations', ['cmp_001'], 'all'),
  user(3, 'Shakil Hossain', 'dispatch@demo.erp', 'role_dispatch_officer', 'Dispatch Officer', ['cmp_001'], 'br_001'),
  user(4, 'Nasrin Akter', 'accounts@demo.erp', 'role_accountant', 'Senior Accountant', ['cmp_001', 'cmp_002'], 'all'),
  user(5, 'Zahid Hasan', 'viewer@demo.erp', 'role_management_viewer', 'Managing Director', allCompanies, 'all'),
]

const notifications: AppNotification[] = [
  {
    ...base('ntf_001', 'NTF-0001'),
    title: 'Fitness certificate expiring',
    message: 'Dhaka Metro-Ta 11-4582 fitness certificate expires on 15-Dec-2026.',
    type: 'warning',
    read: false,
    href: '/fleet/document-expiry',
    companyId: 'cmp_001',
    createdAt: '2026-12-07T05:30:00.000Z',
  },
  {
    ...base('ntf_002', 'NTF-0002'),
    title: 'Trip delayed at Kanchpur',
    message: 'TRP-2026-01482 to Chattogram is running 2h 40m behind schedule.',
    type: 'alert',
    read: false,
    href: '/routes-trips/trip-board',
    companyId: 'cmp_001',
    createdAt: '2026-12-07T04:10:00.000Z',
  },
  {
    ...base('ntf_003', 'NTF-0003'),
    title: '3 expenses awaiting approval',
    message: 'Trip expenses totalling ৳18,450.00 are waiting for your review.',
    type: 'info',
    read: false,
    href: '/approvals/my-approvals',
    companyId: 'cmp_001',
    createdAt: '2026-12-06T12:45:00.000Z',
  },
  {
    ...base('ntf_004', 'NTF-0004'),
    title: 'Booking confirmed',
    message: 'BKG-2026-00931 for Meghna Agro Industries was confirmed.',
    type: 'success',
    read: true,
    href: '/booking-shipment/booking-register',
    companyId: 'cmp_002',
    createdAt: '2026-12-06T08:20:00.000Z',
  },
  {
    ...base('ntf_005', 'NTF-0005'),
    title: 'Low stock: 10R20 tyres',
    message: 'Bogura workshop stock is below the reorder level (4 remaining).',
    type: 'warning',
    read: false,
    href: '/inventory/low-stock',
    companyId: 'cmp_003',
    createdAt: '2026-12-05T10:00:00.000Z',
  },
]

/** Revenue scale per branch, monthly BDT. */
const branchProfiles: Record<string, { revenue: number; costRatio: number; trips: number }> = {
  br_001: { revenue: 34_500_000, costRatio: 0.62, trips: 245 },
  br_002: { revenue: 41_200_000, costRatio: 0.66, trips: 210 },
  br_003: { revenue: 27_800_000, costRatio: 0.6, trips: 180 },
  br_004: { revenue: 19_600_000, costRatio: 0.64, trips: 120 },
  br_005: { revenue: 14_300_000, costRatio: 0.58, trips: 135 },
  br_006: { revenue: 9_800_000, costRatio: 0.61, trips: 90 },
}

/** Eid, harvest and import cycles make Bangladesh freight strongly seasonal. */
const seasonality = [1.04, 0.96, 0.98, 1.05, 1.08, 1.12, 0.94, 0.92, 1.1, 1.15, 0.9, 1.0]

function buildMetrics(): MonthlyMetric[] {
  const rand = mulberry32(20260707)
  const metrics: MonthlyMetric[] = []
  for (let i = 0; i < 18; i++) {
    const date = new Date(2025, 6 + i, 1)
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const growth = 1 + (date.getFullYear() === 2026 && date.getMonth() >= 6 ? 0.11 : 0) + i * 0.004
    const season = seasonality[date.getMonth()]
    for (const [branchId, p] of Object.entries(branchProfiles)) {
      const noise = 0.92 + rand() * 0.16
      const revenue = new Decimal(p.revenue).times(season).times(growth).times(noise).toDecimalPlaces(0)
      const costRatio = p.costRatio + (rand() - 0.5) * 0.06
      const directCost = revenue.times(costRatio).toDecimalPlaces(0)
      const indirectCost = revenue.times(0.11 + rand() * 0.03).toDecimalPlaces(0)
      const trips = Math.round(p.trips * season * growth * noise)
      const deliveries = Math.round(trips * 1.35)
      const onTimeRate = 0.86 + rand() * 0.1
      metrics.push({
        branchId,
        month,
        revenue: revenue.toFixed(2),
        directCost: directCost.toFixed(2),
        indirectCost: indirectCost.toFixed(2),
        trips,
        bookings: Math.round(trips * (1.1 + rand() * 0.2)),
        deliveries,
        onTimeDeliveries: Math.round(deliveries * onTimeRate),
      })
    }
  }
  return metrics
}

function buildTripStatus(): TripStatusSnapshot[] {
  const rand = mulberry32(7122026)
  return Object.entries(branchProfiles).map(([branchId, p]) => {
    const scale = p.trips / 30
    return {
      branchId,
      planned: Math.round(scale * (2 + rand() * 2)),
      dispatched: Math.round(scale * (1 + rand())),
      inTransit: Math.round(scale * (3 + rand() * 2)),
      delayed: Math.round(scale * rand() * 0.8),
      delivered: Math.round(scale * (5 + rand() * 3)),
    }
  })
}

export function buildSeed() {
  const data: EntityData = {
    companies,
    branches,
    organizationSetups: [] as OrganizationSetup[],
    masterData: [] as MasterDataRecord[],
    customerPayments: [] as CustomerPayment[],
    customerComplaints: [] as CustomerComplaint[],
    salesEnquiries: [] as SalesEnquiry[],
    salesQuotations: [] as SalesQuotation[],
    salesRates: [] as SalesRate[],
    salesOrders: [] as SalesOrder[],
    roles,
    users,
    notifications,
    approvalMatrixRules,
    approvalDecisions: [],
    notificationPreferences: [] as NotificationPreference[],
    notificationChannelSettings: [] as NotificationChannelSettings[],
    portalUsers: [] as PortalUser[],
    portalSettings: [] as PortalSettings[],
    customerPortalRequests: [] as CustomerPortalRequest[],
    bookings: [] as Booking[],
    chartOfAccounts,
    journalVouchers: [] as JournalVoucher[],
    supplierPayments: [] as SupplierPayment[],
    budgets: [] as AnnualBudget[],
    inventoryItems: [] as InventoryItem[],
    inventoryTransactions: [] as InventoryTransaction[],
    purchaseRequisitions: [] as PurchaseRequisition[],
    supplierQuotations: [] as SupplierQuotation[],
    purchaseOrders: [] as PurchaseOrder[],
    goodsReceiptNotes: [] as GoodsReceiptNote[],
    vehicles: [] as Vehicle[],
    maintenanceSchedules: [] as VehicleMaintenanceSchedule[],
    maintenanceJobCards: [] as MaintenanceJobCard[],
    vehicleDowntimes: [] as VehicleDowntime[],
    vehicleTyres: [] as VehicleTyre[],
    vehicleDocuments: [] as VehicleDocument[],
    vehicleLocations: [] as VehicleLocation[],
    fuelPurchases: [] as FuelPurchase[],
    fuelIssues: [] as FuelIssue[],
    fuelConsumptions: [] as FuelConsumption[],
    geofences: [] as Geofence[],
    trackingAlerts: [] as TrackingAlert[],
    drivers: [] as Driver[],
    driverLicenses: [] as DriverLicense[],
    crewMembers: [] as CrewMember[],
    driverAttendances: [] as DriverAttendance[],
    employees: [] as Employee[],
    employeeAttendances: [] as EmployeeAttendance[],
    leaveRequests: [] as EmployeeLeaveRequest[],
    payrollRuns: [] as PayrollRun[],
    driverSettlements: [] as DriverSettlement[],
    trips: [] as TransportTrip[],
    loadingRequests: [] as LoadingRequest[],
    dispatchRecords: [] as DispatchRecord[],
    gatePasses: [] as GatePass[],
    proofOfDeliveries: [] as ProofOfDelivery[],
    consignmentNotes: [] as ConsignmentNote[],
    cargoClaims: [] as CargoClaim[],
    expenses: [] as Expense[],
    expenseSettlements: [] as ExpenseSettlement[],
    expenseAllocations: [] as ExpenseAllocation[],
    ...createBangladeshDemoRecords(),
  }
  return {
    data: structuredClone(data),
    metrics: buildMetrics(),
    tripStatus: buildTripStatus(),
    counters: {
      'code:CMP': companies.length,
      'code:BR': branches.length,
      'code:ROL': roles.length,
      'code:USR': users.length,
      'code:NTF': notifications.length,
      'code:APR': approvalMatrixRules.length,
      'code:APD': 0,
      'code:NPR': 0,
      'code:NCS': 0,
      'code:PTU': 0,
      'code:PTS': 0,
      'code:CPR': 0,
      'code:BKG': 0,
      'code:COA': 0,
      'code:VCH': 0,
      'code:SPM': 0,
      'code:BUD': 0,
      'code:ITM': 0,
      'code:INV': 0,
      'code:PRQ': 0,
      'code:PQT': 0,
      'code:PON': 0,
      'code:GRN': 0,
      'code:VEH': 0,
      'code:MSC': 0,
      'code:MJC': 0,
      'code:VDT': 0,
      'code:TYR': 0,
      'code:VDO': 0,
      'code:LOC': 0,
      'code:FPU': 0,
      'code:FIS': 0,
      'code:FCN': 0,
      'code:GEO': 0,
      'code:ALT': 0,
      'code:DRV': 0,
      'code:DLC': 0,
      'code:CRW': 0,
      'code:ATT': 0,
      'code:EMP': 0,
      'code:HRA': 0,
      'code:LEV': 0,
      'code:PAY': 0,
      'code:DST': 0,
      'code:TRP': 0,
      'code:LDR': 0,
      'code:DSP': 0,
      'code:GTP': 0,
      'code:POD': 0,
    } as Record<string, number>,
  }
}
