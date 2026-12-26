export type UserRole =
  | 'student'
  | 'faculty'
  | 'delivery_partner'
  | 'vendor'
  | 'college_admin'
  | 'super_admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected' | 'suspended';

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'rider_assigned'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'rejected';

export interface College {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  city: string;
  state: string;
  logoUrl?: string;
  bannerUrl?: string;
  brandPrimary: string;
  brandSecondary: string;
  idFormatRegex: string;
  idExample: string;
  facultyIdFormatRegex: string;
  facultyIdExample: string;
  emailDomains: string[];
  status: 'active' | 'pending' | 'suspended';
  operatingHours: string;
  codEnabled: boolean;
  deliveryFeeBase: number;
  deliveryFeePerKm: number;
  serviceFeeFlat: number;
  commissionRatePct: number;
  subscriptionPlan: 'starter' | 'growth' | 'enterprise';
  studentDiscountPct: number;
  facultyDiscountPct: number;
  facultyFreeDelivery: boolean;
  deliveryZones: string[];
  adminEmails?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CampusLocation {
  id: string;
  collegeId: string;
  code?: string;
  type:
    | 'hostel'
    | 'academic_building'
    | 'admin_block'
    | 'department'
    | 'pickup_point'
    | 'admission_cell'
    | 'hospital'
    | 'parking'
    | 'sports_ground'
    | 'bank'
    | 'transport'
    | 'temple'
    | 'utility'
    | 'security'
    | 'gate'
    | 'mess';
  name: string;
  shortLabel?: string;
  blocks: string[];
  floors: string[];
  zone: string;
  isActive: boolean;
  isFoodCourt?: boolean;
  isMess?: boolean;
  isGate?: boolean;
  crossesRoad?: boolean;
  nearestFoodCourt?: string;
  nearestDistanceM?: number | null;
  secondFoodCourt?: string;
  secondDistanceM?: number | null;
  secondCrossesRoad?: boolean;
  foodCourtDistancesM?: Record<string, number>;
  isEstimated?: boolean;
  lat?: number | null;
  lng?: number | null;
  entranceLat?: number | null;
  entranceLng?: number | null;
  deliveryPoint?: string;
  verificationStatus?: 'verified' | 'pending_verification' | 'needs_review';
  coordinateSource?: string;
  notes?: string;
}

export interface MoneySplitConfig {
  collegeFixedCutINR: number;
  platformSlabs: { maxAmount: number | null; pct: number }[];
  vendorRewardEveryN: number;
  vendorRewardAmountINR: number;
  deliveryFeeSlabs: { maxMeters: number | null; fee: number }[];
  walkingDistanceFactor: number;
}

export interface OrderMoneySplit {
  status: string;
  istDay: string;
  foodAmount: number;
  distanceMeters: number;
  deliveryFee: number;
  riderPayout: number;
  collegeCut: number;
  platformPct: number;
  platformCutGross: number;
  vendorDailyDeliveredCount: number;
  vendorRewardApplied: boolean;
  vendorReward: number;
  platformNet: number;
  vendorPayout: number;
  countsTowardDailyReward: boolean;
}

export interface DeliveryAddress {
  id: string;
  label: string;
  locationType: 'hostel' | 'academic_building' | 'pickup_point' | 'admission_cell' | 'hospital' | 'admin_block' | 'live_gps';
  buildingName: string;
  block?: string;
  roomOrDept?: string;
  floor?: string;
  dropPoint?: string;
  zone: string;
  instructions?: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  capturedAt?: string;
  isLiveGps?: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  collegeId: string;
  role: UserRole;
  collegeIdNumber: string;
  department?: string;
  phone?: string;
  verificationStatus: VerificationStatus;
  rejectionReason?: string;
  savedAddresses: DeliveryAddress[];
  wishlist: string[];
  favoriteVendors: string[];
  emergencyContact?: string;
  deliveryMode?: string;
  emailOtpVerified?: boolean;
  phoneOtpVerified?: boolean;
  phoneVerificationStatus?: 'verified' | 'awaiting_sms_gateway' | 'unverified';
  emailVerificationMethod?: string;
  phoneVerificationMethod?: string;
  verifiedEmail?: string;
  verifiedPhone?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OtpStatus {
  emailOtpVerified: boolean;
  phoneOtpVerified: boolean;
  phoneSaved?: boolean;
  phoneVerificationStatus?: 'verified' | 'awaiting_sms_gateway' | 'unverified';
  emailVerificationMethod?: string;
  phoneVerificationMethod?: string;
  verifiedEmail: string;
  verifiedPhone: string;
  fullyVerified: boolean;
  canEnterApp?: boolean;
  emailProviderConfigured: boolean;
  smsProviderConfigured: boolean;
  firebaseEmailAuthAvailable?: boolean;
  sandboxAllowed?: boolean;
}

export interface Vendor {
  id: string;
  collegeId: string;
  ownerId: string;
  name: string;
  ownerName: string;
  category: 'restaurant' | 'food_stall' | 'bakery_cafe' | 'grocery' | 'stationery' | 'beverages';
  description: string;
  imageUrl: string;
  zone: string;
  foodCourt?: string;
  shopAddress: string;
  operatingHours: string;
  isOpen: boolean;
  isFeatured: boolean;
  isPureVeg?: boolean;
  upiHandlePresent?: boolean;
  fssaiValid?: boolean;
  profileComplete?: boolean;
  lat?: number | null;
  lng?: number | null;
  rating: number;
  reviewCount: number;
  avgPrepTimeMins: number;
  minOrderAmount: number;
  commissionRatePct: number;
  verificationStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductVariant {
  label: string;
  priceDelta: number;
}

export interface ProductAddOn {
  label: string;
  price: number;
}

export interface Product {
  id: string;
  collegeId: string;
  vendorId: string;
  vendorOwnerId: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string;
  price: number;
  facultyPrice?: number;
  discountPct?: number;
  isVeg: boolean;
  inStock: boolean;
  stockQty: number;
  prepTimeMins: number;
  variants: ProductVariant[];
  addOns: ProductAddOn[];
  isPopular?: boolean;
  isPromoted?: boolean;
  tags?: string[];
  rating?: number;
}

export interface CartItem {
  key: string;
  product: Product;
  qty: number;
  selectedVariant?: ProductVariant;
  selectedAddOns: ProductAddOn[];
  instructions?: string;
}

export interface Coupon {
  id: string;
  collegeId: string;
  code: string;
  title: string;
  description: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  maxDiscount: number;
  minOrder: number;
  audience: 'all' | 'student' | 'faculty';
  usageLimit?: number;
  usedCount?: number;
  isActive: boolean;
}

export interface RiderProfile {
  id: string;
  collegeId: string;
  fullName: string;
  collegeIdNumber: string;
  phone: string;
  photoURL?: string;
  deliveryMode: 'bicycle' | 'ev_scooter' | 'walk' | 'bike';
  emergencyContact: string;
  verificationStatus: VerificationStatus;
  isOnline: boolean;
  isPaused: boolean;
  lastHeartbeatAt?: string;
  autoTimeoutMinutes: number;
  currentZone: string;
  homeZone?: string;
  activeOrderCount: number;
  maxCapacity: number;
  completedDeliveries: number;
  todayEarnings: number;
  weeklyEarnings: number;
  monthlyEarnings: number;
  pendingPayout: number;
  totalEarnings: number;
  rating: number;
  acceptanceRate: number;
}

export interface OrderStatusHistoryItem {
  status: OrderStatus;
  at: string;
  byRole: string;
  note?: string;
}

export interface OrderItemSnapshot {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  variantLabel?: string;
  addOnLabels?: string[];
  lineTotal: number;
  instructions?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  collegeId: string;
  customerId: string;
  customerName: string;
  customerRole: UserRole;
  customerPhoneMasked: string;
  vendorId: string;
  vendorOwnerId: string;
  vendorName: string;
  vendorZone: string;
  pickupFoodCourt?: string;
  distanceMeters?: number;
  crossesRoad?: boolean;
  moneySplit?: OrderMoneySplit;
  collegeCutAmount?: number;
  vendorRewardAmount?: number;
  riderId?: string;
  riderName?: string;
  riderPhoneMasked?: string;
  deliveryMode?: string;
  items: OrderItemSnapshot[];
  deliveryAddress: DeliveryAddress;
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  deliveryFee: number;
  serviceFee: number;
  totalAmount: number;
  commissionRatePct: number;
  commissionAmount: number;
  vendorNetAmount: number;
  riderFeeAmount: number;
  platformRevenueAmount: number;
  paymentMethod: 'upi_sandbox' | 'cod' | 'gateway_sandbox';
  paymentStatus: 'pending_sandbox' | 'authorized_sandbox' | 'paid_cod' | 'failed_sandbox' | 'refunded';
  paymentRef?: string;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryItem[];
  rejectReason?: string;
  cancelReason?: string;
  estimatedMins: number;
  pickupOtpForVendor?: string;
  deliveryOtpForCustomer?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DispatchRequest {
  id: string;
  collegeId: string;
  orderId: string;
  orderNumber: string;
  riderId: string;
  vendorId: string;
  vendorName: string;
  vendorZone: string;
  dropSummary: string;
  estimatedDistanceKm: number;
  payoutAmount: number;
  score: number;
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled';
  expiresAt: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  collegeId: string;
  recipientId: string;
  role?: string;
  orderId?: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  collegeId: string;
  orderId?: string;
  partyId: string;
  partyType: string;
  entryType: string;
  amount: number;
  status: string;
  note?: string;
  createdAt: string;
}

export interface PayoutRecord {
  id: string;
  collegeId: string;
  partyId: string;
  partyType: 'rider' | 'vendor';
  partyName: string;
  amount: number;
  method: string;
  status: 'requested' | 'processing' | 'completed' | 'failed';
  referenceId?: string;
  requestedAt: string;
  processedAt?: string;
  processedBy?: string;
}

export interface SupportTicket {
  id: string;
  collegeId: string;
  ownerId: string;
  ownerRole: string;
  ownerName: string;
  orderId?: string;
  orderNumber?: string;
  againstRole?: string;
  category:
    | 'late_delivery'
    | 'wrong_item'
    | 'food_quality'
    | 'rider_behavior'
    | 'customer_unavailable'
    | 'vendor_delay'
    | 'payout_issue'
    | 'order_issue'
    | 'safety_sos'
    | 'refund'
    | 'payment'
    | 'onboarding'
    | 'technical'
    | 'other';
  priority: 'normal' | 'high' | 'critical';
  subject: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved';
  resolution?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  collegeId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: string;
  createdAt: string;
}
