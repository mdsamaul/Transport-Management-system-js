export type RecordStatus =
  | 'active'
  | 'inactive'
  | 'draft'
  | 'submitted'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'completed'
  | (string & {})

/** Fields every persisted record carries. */
export interface BaseRecord {
  id: string
  code: string
  status: RecordStatus
  isActive: boolean
  createdBy: string
  createdAt: string
  updatedAt: string
  updatedBy?: string
}

export interface Company extends BaseRecord {
  name: string
  legalName: string
  tin: string
  bin: string
  phone: string
  email: string
  address: string
  city: string
  baseCurrency: string
}

export type BranchType = 'Head Office' | 'Branch' | 'Hub' | 'Border Office'

export interface Branch extends BaseRecord {
  companyId: string
  name: string
  branchType: BranchType
  city: string
  address: string
  phone: string
  managerName: string
}

export type OrganizationSetupKind =
  | 'department'
  | 'business-unit'
  | 'warehouse'
  | 'financial-year'
  | 'accounting-period'
  | 'document-numbering'
  | 'tax-configuration'

export interface OrganizationSetup extends BaseRecord {
  kind: OrganizationSetupKind
  companyId: string
  branchId?: string
  name: string
  description: string
  address?: string
  city?: string
  managerName?: string
  parentId?: string
  startDate?: string
  endDate?: string
  periodType?: string
  documentType?: string
  prefix?: string
  padding?: string
  nextNumber?: string
  resetFrequency?: string
  taxType?: string
  rate?: string
  registrationCode?: string
}

export type MasterDataKind =
  | 'customers'
  | 'suppliers'
  | 'vehicle-types'
  | 'locations'
  | 'routes'
  | 'payment-methods'
  | 'expense-categories'

export interface MasterDataRecord extends BaseRecord {
  kind: MasterDataKind
  name: string
  description?: string
  companyId?: string
  recordType?: string
  contactPerson?: string
  phone?: string
  email?: string
  address?: string
  city?: string
  region?: string
  postalCode?: string
  taxId?: string
  creditLimit?: string
  creditDays?: string
  paymentTerm?: string
  bodyType?: string
  capacityKg?: string
  capacityVolume?: string
  originLocationId?: string
  destinationLocationId?: string
  distanceKm?: string
  estimatedHours?: string
  tollCost?: string
  methodType?: string
  accountCode?: string
  taxType?: string
  isDirectCost?: boolean
  isDefault?: boolean
}

export interface Role extends BaseRecord {
  name: string
  description: string
  /** Permission patterns: "module.page.action", segments may be "*". "*" alone grants everything. */
  permissions: string[]
  /** Denied patterns override less-specific grants; used for scoped permission-matrix exceptions. */
  deniedPermissions?: string[]
}

export interface User extends BaseRecord {
  name: string
  email: string
  phone: string
  designation: string
  roleId: string
  companyIds: string[]
  defaultCompanyId: string
  defaultBranchId: string
  /** Demo only: never store real passwords in client state. */
  demoPassword: string
  lastLoginAt?: string
}

export interface CustomerPayment extends BaseRecord {
  customerId: string
  companyId: string
  bookingId: string
  paymentDate: string
  amount: string
  paymentMethod: string
  reference: string
  note: string
}

export type AccountCategory = 'asset' | 'liability' | 'equity' | 'revenue' | 'cost-of-sales' | 'expense'
export type NormalBalance = 'debit' | 'credit'

export interface ChartOfAccount extends BaseRecord {
  companyId: string
  accountCode: string
  name: string
  category: AccountCategory
  subcategory: string
  normalBalance: NormalBalance
  isControlAccount: boolean
  isSystem: boolean
  description: string
}

export type JournalVoucherType = 'journal' | 'receipt' | 'payment' | 'contra'
export type JournalVoucherStatus = 'draft' | 'posted' | 'reversed' | 'voided'

export interface JournalVoucherLine {
  id: string
  accountId: string
  accountCode: string
  accountName: string
  description: string
  debit: string
  credit: string
}

export interface JournalVoucher extends BaseRecord {
  companyId: string
  branchId: string
  voucherDate: string
  voucherType: JournalVoucherType
  reference: string
  narration: string
  voucherStatus: JournalVoucherStatus
  debitTotal: string
  creditTotal: string
  reversalOfId?: string
  lines: JournalVoucherLine[]
}

export interface SupplierPayment extends BaseRecord {
  companyId: string
  branchId: string
  goodsReceiptNoteId: string
  paymentDate: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  note: string
}

export interface BudgetMonthAllocation {
  period: string
  amount: string
}

export type BudgetWorkflowStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'cancelled'

export interface AnnualBudget extends BaseRecord {
  companyId: string
  branchId: string
  fiscalYearStart: number
  accountId: string
  department: string
  annualAmount: string
  monthlyAllocations: BudgetMonthAllocation[]
  budgetStatus: BudgetWorkflowStatus
  notes: string
  submittedAt?: string
  reviewedAt?: string
  reviewedBy?: string
  rejectionNote?: string
}

export interface CustomerComplaint extends BaseRecord {
  customerId: string
  companyId: string
  bookingId?: string
  complaintDate: string
  subject: string
  category: string
  priority: string
  description: string
  assignedTo: string
  resolutionNote: string
  resolvedAt?: string
}

export type NotificationType = 'info' | 'success' | 'warning' | 'alert'

export interface AppNotification extends BaseRecord {
  title: string
  message: string
  type: NotificationType
  read: boolean
  href?: string
  companyId?: string
}

export type ApprovalWorkflowType =
  | 'expense'
  | 'purchase-requisition'
  | 'annual-budget'
  | 'leave-request'
  | 'payroll'

export type ApprovalDecisionStatus = 'approved' | 'rejected' | 'returned'

export interface ApprovalMatrixRule extends BaseRecord {
  companyId: string
  workflowType: ApprovalWorkflowType
  approverRoleId: string
  minimumAmount: string
  maximumAmount: string
  requiresRejectionNote: boolean
}

export interface ApprovalDecision extends BaseRecord {
  companyId: string
  branchId: string
  workflowType: ApprovalWorkflowType
  targetId: string
  targetCode: string
  subject: string
  decision: ApprovalDecisionStatus
  amount: string
  decidedBy: string
  decisionNote: string
  decidedAt: string
}

export type NotificationDigestFrequency = 'instant' | 'daily' | 'weekly'

export interface NotificationPreference extends BaseRecord {
  userId: string
  inAppEnabled: boolean
  emailEnabled: boolean
  smsEnabled: boolean
  infoEnabled: boolean
  successEnabled: boolean
  warningEnabled: boolean
  alertEnabled: boolean
  digestFrequency: NotificationDigestFrequency
  quietHoursEnabled: boolean
  quietHoursStart: string
  quietHoursEnd: string
}

export interface NotificationChannelSettings extends BaseRecord {
  companyId: string
  emailEnabled: boolean
  emailFromName: string
  emailFromAddress: string
  emailReplyTo: string
  smsEnabled: boolean
  smsSenderId: string
  smsProvider: string
}

export type BookingService = 'FTL' | 'LTL' | 'Parcel' | 'Container'
export type BookingPaymentTerm = 'Prepaid' | 'Collect' | 'Credit'

export type PortalUserStatus = 'invited' | 'active' | 'suspended'

export interface PortalUser extends BaseRecord {
  companyId: string
  customerId: string
  contactName: string
  email: string
  phone: string
  /** Demo only: the client-side portal has no server-side credential store. */
  portalPassword: string
  portalStatus: PortalUserStatus
  lastLoginAt?: string
  notes: string
}

export interface PortalSettings extends BaseRecord {
  companyId: string
  branchId: string
  portalEnabled: boolean
  trackingEnabled: boolean
  quoteRequestsEnabled: boolean
  supportRequestsEnabled: boolean
  supportContactEmail: string
  supportContactPhone: string
  welcomeMessage: string
}

export type PortalRequestType = 'quote' | 'support'
export type PortalRequestStatus = 'submitted' | 'in-review' | 'converted' | 'resolved' | 'declined'

export interface CustomerPortalRequest extends BaseRecord {
  companyId: string
  branchId: string
  portalUserId?: string
  portalEmail: string
  customerId?: string
  customerName: string
  contactName: string
  requestType: PortalRequestType
  title: string
  service: BookingService
  originCity: string
  destinationCity: string
  requestedPickupDate: string
  cargoDescription: string
  packageCount: number
  weightKg: number
  expectedValue: string
  message: string
  requestStatus: PortalRequestStatus
  salesEnquiryId?: string
  reviewedAt?: string
  reviewedBy?: string
  reviewNote?: string
}

export interface BookingCostBreakdown {
  fuel: string
  roadFees: string
  vehicle: string
  driver: string
  loadingUnloading: string
  handling: string
  insurance: string
  other: string
}

export type ShipmentWorkflowStatus = 'confirmed' | 'scheduled' | 'in-transit' | 'delivered' | 'cancelled'

export interface ShipmentTrackingEvent {
  id: string
  status: ShipmentWorkflowStatus
  location: string
  note: string
  occurredAt: string
  actor: string
}

export interface Booking extends BaseRecord {
  companyId: string
  branchId: string
  customerId?: string
  customerName: string
  customerPhone: string
  customerEmail: string
  originCity: string
  destinationCity: string
  pickupAddress: string
  deliveryAddress: string
  service: BookingService
  cargoDescription: string
  packageCount: number
  weightKg: number
  vehicleType: string
  pickupDate: string
  deliveryDate: string
  freightCharge: string
  advanceAmount: string
  costBreakdown: BookingCostBreakdown
  paymentTerm: BookingPaymentTerm
  notes: string
  vehicleRegistration?: string
  driverId?: string
  driverName?: string
  driverPhone?: string
  crewMemberIds?: string[]
  tripId?: string
  trackingNumber?: string
  currentLocation?: string
  actualPickupAt?: string
  actualDeliveryAt?: string
  proofOfDeliveryId?: string
  deliveryReceivedBy?: string
  deliveryNotes?: string
  trackingEvents?: ShipmentTrackingEvent[]
}

export type VehicleOperationalStatus = 'available' | 'maintenance' | 'out-of-service'
export type VehicleOwnershipType = 'Owned' | 'Leased' | 'Contracted'
export type VehicleDocumentType = 'Registration' | 'Fitness' | 'Insurance' | 'Tax token' | 'Route permit' | 'Other'

export interface Vehicle extends BaseRecord {
  companyId: string
  branchId: string
  registrationNumber: string
  vehicleType: string
  make: string
  model: string
  year: number
  capacityKg: number
  capacityVolume: string
  ownershipType: VehicleOwnershipType
  fuelType: string
  currentOdometerKm: number
  operationalStatus: VehicleOperationalStatus
  notes: string
}

export type MaintenanceScheduleStatus = 'active' | 'paused'

export interface VehicleMaintenanceSchedule extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  serviceName: string
  intervalKm: string
  intervalDays: string
  lastServiceDate: string
  lastServiceOdometerKm: string
  nextDueDate: string
  nextDueOdometerKm: string
  scheduleStatus: MaintenanceScheduleStatus
  notes: string
}

export type MaintenanceJobStatus = 'open' | 'in-progress' | 'completed' | 'cancelled'
export type MaintenanceJobPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface MaintenanceJobCard extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  scheduleId?: string
  downtimeId?: string
  expenseId?: string
  jobType: string
  priority: MaintenanceJobPriority
  jobStatus: MaintenanceJobStatus
  openedAt: string
  completedAt?: string
  odometerKm: string
  issueDescription: string
  serviceProvider: string
  workPerformed: string
  laborCost: string
  partsCost: string
  totalCost: string
  notes: string
}

export type VehicleDowntimeStatus = 'open' | 'resolved'

export interface VehicleDowntime extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  jobCardId?: string
  startedAt: string
  endedAt?: string
  downtimeStatus: VehicleDowntimeStatus
  reason: string
  location: string
  vehicleStatusBefore: VehicleOperationalStatus
  notes: string
}

export type VehicleTyreStatus = 'installed' | 'retired'

export interface VehicleTyre extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  position: string
  serialNumber: string
  brand: string
  size: string
  installedAt: string
  installedOdometerKm: string
  treadDepthMm: string
  purchaseCost: string
  tyreStatus: VehicleTyreStatus
  inspectedAt?: string
  removedAt?: string
  removedOdometerKm?: string
  notes: string
}

export interface VehicleDocument extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  documentType: VehicleDocumentType
  documentNumber: string
  issueDate: string
  expiryDate: string
  notes: string
}

export interface VehicleLocation extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  tripId?: string
  latitude: number
  longitude: number
  speedKph: number
  headingDegrees?: number
  recordedAt: string
  address: string
  notes: string
}

export interface FuelPurchase extends BaseRecord {
  companyId: string
  branchId: string
  supplier: string
  fuelType: string
  purchaseDate: string
  quantityLitres: string
  unitPrice: string
  totalAmount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  expenseId?: string
  notes: string
}

export interface FuelIssue extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  tripId?: string
  issuedAt: string
  fuelType: string
  quantityLitres: string
  unitPrice: string
  totalAmount: string
  odometerKm: string
  issuedTo: string
  reference: string
  notes: string
}

export interface FuelConsumption extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  tripId?: string
  issueId: string
  consumptionDate: string
  fuelType: string
  startOdometerKm: string
  endOdometerKm: string
  distanceKm: string
  fuelUsedLitres: string
  expectedLitres: string
  efficiencyKmPerLitre: string
  varianceLitres: string
  notes: string
}

export type GeofenceKind = 'standard' | 'restricted'

export interface Geofence extends BaseRecord {
  companyId: string
  branchId: string
  name: string
  kind: GeofenceKind
  latitude: number
  longitude: number
  radiusMeters: number
  speedLimitKph?: number
  notes: string
}

export type TrackingAlertType = 'geofence-entry' | 'geofence-exit' | 'speeding'
export type TrackingAlertSeverity = 'info' | 'warning' | 'critical'
export type TrackingAlertStatus = 'open' | 'acknowledged' | 'resolved'

export interface TrackingAlert extends BaseRecord {
  companyId: string
  branchId: string
  vehicleId: string
  tripId?: string
  locationId: string
  geofenceId?: string
  alertType: TrackingAlertType
  severity: TrackingAlertSeverity
  title: string
  description: string
  occurredAt: string
  alertStatus: TrackingAlertStatus
  acknowledgedAt?: string
  resolvedAt?: string
}

export type DriverEmploymentType = 'Employee' | 'Contract' | 'Owner-operator'

export interface Driver extends BaseRecord {
  companyId: string
  branchId: string
  employeeId: string
  name: string
  phone: string
  email: string
  nationalId: string
  address: string
  joiningDate: string
  employmentType: DriverEmploymentType
  emergencyContactName: string
  emergencyContactPhone: string
  notes: string
}

export type DriverLicenseCategory = 'Light' | 'Medium' | 'Heavy' | 'Professional' | 'Other'

export interface DriverLicense extends BaseRecord {
  companyId: string
  branchId: string
  driverId: string
  category: DriverLicenseCategory
  licenseNumber: string
  issueDate: string
  expiryDate: string
  issuingAuthority: string
  notes: string
}

export type CrewRole = 'Conductor' | 'Assistant' | 'Helper' | 'Loader' | 'Supervisor' | 'Other'

export interface CrewMember extends BaseRecord {
  companyId: string
  branchId: string
  employeeId: string
  name: string
  role: CrewRole
  phone: string
  email: string
  nationalId: string
  address: string
  joiningDate: string
  employmentType: DriverEmploymentType
  emergencyContactName: string
  emergencyContactPhone: string
  notes: string
}

export type AttendancePersonType = 'driver' | 'crew'
export type AttendanceStatus = 'present' | 'absent' | 'half-day' | 'leave' | 'off-duty'

export interface DriverAttendance extends BaseRecord {
  companyId: string
  branchId: string
  personType: AttendancePersonType
  personId: string
  attendanceDate: string
  attendanceStatus: AttendanceStatus
  checkInTime: string
  checkOutTime: string
  notes: string
}

export type EmployeeStaffType = 'office' | 'driver' | 'crew'
export type EmployeeEmploymentType = 'permanent' | 'contract' | 'part-time' | 'casual'

export interface Employee extends BaseRecord {
  companyId: string
  branchId: string
  staffType: EmployeeStaffType
  linkedPersonType?: 'driver' | 'crew'
  linkedPersonId?: string
  name: string
  phone: string
  email: string
  nationalId: string
  dateOfBirth: string
  address: string
  joiningDate: string
  designation: string
  department: string
  employmentType: EmployeeEmploymentType
  baseSalary: string
  housingAllowance: string
  transportAllowance: string
  otherAllowance: string
  incomeTax: string
  providentFund: string
  bankName: string
  bankAccount: string
  emergencyContactName: string
  emergencyContactPhone: string
  notes: string
}

export interface EmployeeAttendance extends BaseRecord {
  companyId: string
  branchId: string
  employeeId: string
  attendanceDate: string
  attendanceStatus: AttendanceStatus
  checkInTime: string
  checkOutTime: string
  overtimeHours: string
  notes: string
}

export type LeaveType = 'annual' | 'sick' | 'casual' | 'unpaid' | 'maternity-paternity' | 'other'
export type LeaveWorkflowStatus = 'submitted' | 'approved' | 'rejected' | 'cancelled'

export interface EmployeeLeaveRequest extends BaseRecord {
  companyId: string
  branchId: string
  employeeId: string
  leaveType: LeaveType
  startDate: string
  endDate: string
  requestedDays: string
  reason: string
  leaveStatus: LeaveWorkflowStatus
  reviewedAt?: string
  reviewedBy?: string
  reviewNote?: string
}

export interface PayrollLine {
  id: string
  employeeId: string
  employeeCode: string
  employeeName: string
  designation: string
  department: string
  baseSalary: string
  housingAllowance: string
  transportAllowance: string
  otherAllowance: string
  bonus: string
  overtimePay: string
  incomeTax: string
  providentFund: string
  otherDeduction: string
  grossPay: string
  totalDeductions: string
  netPay: string
  attendance: {
    presentDays: string
    halfDays: string
    absentDays: string
    leaveDays: string
    offDutyDays: string
    approvedLeaveDays: string
  }
}

export type PayrollWorkflowStatus = 'draft' | 'returned' | 'approved' | 'paid' | 'cancelled'

export interface PayrollRun extends BaseRecord {
  companyId: string
  branchId: string
  payPeriod: string
  payrollStatus: PayrollWorkflowStatus
  lines: PayrollLine[]
  grossTotal: string
  deductionTotal: string
  netTotal: string
  preparedBy: string
  approvedAt?: string
  approvedBy?: string
  reviewedAt?: string
  reviewedBy?: string
  reviewNote?: string
  paidAt?: string
  paymentDate?: string
  paymentMethod?: ExpensePaymentMethod
  paymentReference?: string
  notes: string
}

export type DriverSettlementPaymentStatus = 'pending' | 'paid'

export interface DriverSettlement extends BaseRecord {
  companyId: string
  branchId: string
  driverId: string
  bookingId: string
  settlementDate: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  note: string
  paymentStatus: DriverSettlementPaymentStatus
}

export type TripWorkflowStatus = 'planned' | 'in-transit' | 'completed' | 'cancelled'

export interface TransportTrip extends BaseRecord {
  companyId: string
  branchId: string
  routeId: string
  plannedDate: string
  departureTime: string
  estimatedArrivalTime: string
  bookingIds: string[]
  vehicleId: string
  driverId: string
  crewMemberIds: string[]
  tripStatus: TripWorkflowStatus
  estimatedCosts: BookingCostBreakdown
  actualCosts: BookingCostBreakdown
  startOdometerKm: string
  endOdometerKm: string
  notes: string
}

export type LoadingRequestStatus = 'requested' | 'loading' | 'loaded' | 'cancelled'

export interface LoadingRequest extends BaseRecord {
  companyId: string
  branchId: string
  tripId: string
  bookingIds: string[]
  scheduledDate: string
  scheduledTime: string
  loadingBay: string
  supervisor: string
  loadingStatus: LoadingRequestStatus
  startedAt?: string
  completedAt?: string
  notes: string
}

export interface DispatchRecord extends BaseRecord {
  companyId: string
  branchId: string
  tripId: string
  loadingRequestId: string
  gatePassId: string
  dispatchDate: string
  dispatchTime: string
  dispatchLocation: string
  odometerKm: string
  notes: string
}

export type GatePassStatus = 'issued' | 'returned' | 'cancelled'

export interface GatePass extends BaseRecord {
  companyId: string
  branchId: string
  tripId: string
  loadingRequestId: string
  issueDate: string
  exitTime: string
  securityOfficer: string
  sealNumber: string
  gateStatus: GatePassStatus
  returnedAt?: string
  notes: string
}

export type DeliveryCondition = 'Good' | 'Damaged' | 'Shortage' | 'Other'

export interface ProofOfDelivery extends BaseRecord {
  companyId: string
  branchId: string
  bookingId: string
  tripId?: string
  deliveryDate: string
  deliveredAt: string
  receiverName: string
  receiverPhone: string
  deliveryCondition: DeliveryCondition
  deliveredPackageCount: number
  proofReference: string
  notes: string
}

export interface ConsignmentNote extends BaseRecord {
  companyId: string
  branchId: string
  bookingId: string
  issueDate: string
  consignorName: string
  consignorPhone: string
  consigneeName: string
  consigneePhone: string
  originCity: string
  destinationCity: string
  pickupAddress: string
  deliveryAddress: string
  service: BookingService
  cargoDescription: string
  packageCount: number
  weightKg: number
  vehicleType: string
  freightCharge: string
  notes: string
}

export type CargoClaimCategory = 'Damage' | 'Loss' | 'Shortage' | 'Delay' | 'Other'

export interface CargoClaim extends BaseRecord {
  companyId: string
  branchId: string
  bookingId: string
  customerName: string
  reportedAt: string
  category: CargoClaimCategory
  claimAmount: string
  description: string
  approvedAmount?: string
  settlementAmount?: string
  reviewNote?: string
  resolvedAt?: string
}

export interface SalesEnquiry extends BaseRecord {
  companyId: string
  branchId: string
  customerId: string
  title: string
  source: string
  service: BookingService
  originCity: string
  destinationCity: string
  cargoDescription: string
  expectedValue: string
  requestedPickupDate: string
  followUpDate: string
  assignedTo: string
  notes: string
}

export interface SalesQuotation extends BaseRecord {
  companyId: string
  branchId: string
  customerId: string
  enquiryId?: string
  quoteDate: string
  validUntil: string
  pickupDate: string
  deliveryDate: string
  service: BookingService
  originCity: string
  destinationCity: string
  distanceKm: string
  cargoDescription: string
  packageCount: number
  weightKg: number
  vehicleType: string
  baseFreight: string
  discountAmount: string
  taxRate: string
  totalAmount: string
  paymentTerm: BookingPaymentTerm
  notes: string
  sentAt?: string
  acceptedAt?: string
}

export interface SalesRate extends BaseRecord {
  companyId?: string
  name: string
  service: BookingService
  vehicleType: string
  originCity: string
  destinationCity: string
  rateType: 'Fixed' | 'Per km'
  baseRate: string
  perKmRate: string
  minimumCharge: string
  effectiveFrom: string
  effectiveUntil: string
  notes: string
}

export interface SalesOrder extends BaseRecord {
  quotationId: string
  enquiryId?: string
  customerId: string
  companyId: string
  branchId: string
  orderDate: string
  pickupDate: string
  deliveryDate: string
  service: BookingService
  originCity: string
  destinationCity: string
  cargoDescription: string
  packageCount: number
  weightKg: number
  vehicleType: string
  freightCharge: string
  advanceAmount: string
  paymentTerm: BookingPaymentTerm
  bookingId?: string
  notes: string
}

export interface InventoryItem extends BaseRecord {
  companyId: string
  sku: string
  name: string
  category: string
  unitOfMeasure: string
  reorderLevel: string
  standardUnitCost: string
  notes: string
}

export type InventoryMovement = 'in' | 'out'
export type InventoryTransactionType =
  | 'opening'
  | 'purchase'
  | 'supplier-return'
  | 'adjustment'
  | 'issue'
  | 'damage'

export interface InventoryTransaction extends BaseRecord {
  companyId: string
  branchId: string
  itemId: string
  transactionDate: string
  movement: InventoryMovement
  transactionType: InventoryTransactionType
  quantity: string
  unitCost: string
  totalCost: string
  reference: string
  counterparty: string
  notes: string
}

export type PurchaseRequisitionStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'ordered'
  | 'cancelled'

export interface PurchaseRequisitionLine {
  id: string
  itemId: string
  itemName: string
  sku: string
  quantity: string
  unitOfMeasure: string
  estimatedUnitCost: string
}

export interface PurchaseRequisition extends BaseRecord {
  companyId: string
  branchId: string
  requestDate: string
  requiredBy: string
  requester: string
  justification: string
  notes: string
  requisitionStatus: PurchaseRequisitionStatus
  reviewedAt?: string
  reviewedBy?: string
  reviewNote?: string
  lines: PurchaseRequisitionLine[]
}

export type SupplierQuotationStatus = 'received' | 'awarded' | 'rejected'

export interface SupplierQuotationLine {
  id: string
  requisitionLineId: string
  itemId: string
  itemName: string
  sku: string
  quantity: string
  unitOfMeasure: string
  unitCost: string
  lineTotal: string
}

export interface SupplierQuotation extends BaseRecord {
  companyId: string
  branchId: string
  requisitionId: string
  supplierId?: string
  supplierName: string
  quoteReference: string
  quotedAt: string
  validUntil: string
  deliveryDays: string
  paymentTerms: string
  freightCost: string
  taxAmount: string
  subtotal: string
  totalAmount: string
  notes: string
  quotationStatus: SupplierQuotationStatus
  lines: SupplierQuotationLine[]
}

export type PurchaseOrderStatus = 'issued' | 'partially-received' | 'received' | 'cancelled'

export interface PurchaseOrderLine {
  id: string
  quotationLineId: string
  itemId: string
  itemName: string
  sku: string
  orderedQuantity: string
  receivedQuantity: string
  unitOfMeasure: string
  unitCost: string
  landedUnitCost: string
  lineTotal: string
}

export interface PurchaseOrder extends BaseRecord {
  companyId: string
  branchId: string
  requisitionId: string
  quotationId: string
  supplierId?: string
  supplierName: string
  orderDate: string
  expectedDeliveryDate: string
  paymentTerms: string
  subtotal: string
  freightCost: string
  taxAmount: string
  totalAmount: string
  notes: string
  orderStatus: PurchaseOrderStatus
  lines: PurchaseOrderLine[]
}

export interface GoodsReceiptLine {
  id: string
  purchaseOrderLineId: string
  itemId: string
  itemName: string
  sku: string
  unitOfMeasure: string
  acceptedQuantity: string
  rejectedQuantity: string
  unitCost: string
  lineTotal: string
  inventoryTransactionId?: string
  notes: string
}

export interface GoodsReceiptNote extends BaseRecord {
  companyId: string
  branchId: string
  purchaseOrderId: string
  supplierName: string
  receiptDate: string
  deliveryReference: string
  receivedBy: string
  notes: string
  receiptStatus: 'posted'
  totalValue: string
  lines: GoodsReceiptLine[]
}

export type ExpensePaymentMethod = 'Cash' | 'Bank transfer' | 'Mobile banking' | 'Card' | (string & {})
export type ExpenseCostCenter = 'Trip' | 'Vehicle' | 'Branch' | 'Overhead'

export interface Expense extends BaseRecord {
  companyId: string
  branchId: string
  expenseDate: string
  category: string
  payee: string
  description: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  vehicleOrTrip: string
  approvalNote?: string
  reviewedBy?: string
  reviewedAt?: string
}

export interface ExpenseSettlement extends BaseRecord {
  expenseId: string
  companyId: string
  branchId: string
  settlementDate: string
  amount: string
  paymentMethod: ExpensePaymentMethod
  reference: string
  note: string
}

export interface ExpenseAllocation extends BaseRecord {
  expenseId: string
  companyId: string
  branchId: string
  costCenter: ExpenseCostCenter
  allocationReference: string
  amount: string
  note: string
}

export interface EntityMap {
  companies: Company
  branches: Branch
  organizationSetups: OrganizationSetup
  masterData: MasterDataRecord
  customerPayments: CustomerPayment
  chartOfAccounts: ChartOfAccount
  journalVouchers: JournalVoucher
  supplierPayments: SupplierPayment
  budgets: AnnualBudget
  customerComplaints: CustomerComplaint
  salesEnquiries: SalesEnquiry
  salesQuotations: SalesQuotation
  salesRates: SalesRate
  salesOrders: SalesOrder
  roles: Role
  users: User
  notifications: AppNotification
  approvalMatrixRules: ApprovalMatrixRule
  approvalDecisions: ApprovalDecision
  notificationPreferences: NotificationPreference
  notificationChannelSettings: NotificationChannelSettings
  portalUsers: PortalUser
  portalSettings: PortalSettings
  customerPortalRequests: CustomerPortalRequest
  bookings: Booking
  inventoryItems: InventoryItem
  inventoryTransactions: InventoryTransaction
  purchaseRequisitions: PurchaseRequisition
  supplierQuotations: SupplierQuotation
  purchaseOrders: PurchaseOrder
  goodsReceiptNotes: GoodsReceiptNote
  vehicles: Vehicle
  maintenanceSchedules: VehicleMaintenanceSchedule
  maintenanceJobCards: MaintenanceJobCard
  vehicleDowntimes: VehicleDowntime
  vehicleTyres: VehicleTyre
  vehicleDocuments: VehicleDocument
  vehicleLocations: VehicleLocation
  fuelPurchases: FuelPurchase
  fuelIssues: FuelIssue
  fuelConsumptions: FuelConsumption
  geofences: Geofence
  trackingAlerts: TrackingAlert
  drivers: Driver
  driverLicenses: DriverLicense
  crewMembers: CrewMember
  driverAttendances: DriverAttendance
  employees: Employee
  employeeAttendances: EmployeeAttendance
  leaveRequests: EmployeeLeaveRequest
  payrollRuns: PayrollRun
  driverSettlements: DriverSettlement
  trips: TransportTrip
  loadingRequests: LoadingRequest
  dispatchRecords: DispatchRecord
  gatePasses: GatePass
  proofOfDeliveries: ProofOfDelivery
  consignmentNotes: ConsignmentNote
  cargoClaims: CargoClaim
  expenses: Expense
  expenseSettlements: ExpenseSettlement
  expenseAllocations: ExpenseAllocation
}

export type EntityKey = keyof EntityMap

export type EntityData = { [K in EntityKey]: EntityMap[K][] }

/** Monthly operating figures per branch. Money is stored as strings for decimal.js. */
export interface MonthlyMetric {
  branchId: string
  month: string
  revenue: string
  directCost: string
  indirectCost: string
  trips: number
  bookings: number
  deliveries: number
  onTimeDeliveries: number
}

export interface TripStatusSnapshot {
  branchId: string
  planned: number
  dispatched: number
  inTransit: number
  delayed: number
  delivered: number
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'activate'
  | 'deactivate'
  | 'login'
  | 'logout'
  | 'login-failed'
  | 'login-locked'
  | 'reset'

export interface SecuritySettings {
  maxFailedLoginAttempts: number
  loginLockoutMinutes: number
  sessionTimeoutMinutes: number
}

export interface AuditEvent {
  id: string
  entity: string
  recordId: string
  action: AuditAction
  actor: string
  at: string
  changes?: Record<string, { before: unknown; after: unknown }>
}
