export type OrderStatus =
  | 'Order Placed'
  | 'Order Confirmed'
  | 'Processing'
  | 'Jewellery Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export type PaymentStatus = 'Pending' | 'COD Pending' | 'Paid' | 'Failed' | 'Refunded';

export type PaymentMethod =
  | 'Cash on Delivery (COD)'
  | 'Credit Card'
  | 'Debit Card'
  | 'Net Banking'
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  role?: 'customer' | 'admin';
  emailVerified: boolean;
  accountStatus: 'active' | 'blocked';
  quizPoints: number;
  totalOrders: number;
  totalSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  mobile: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface UserPrivateContact {
  uid: string;
  mobile: string;
  address: string;
  city?: string;
  state?: string;
  pincode?: string;
  savedAddresses?: SavedAddress[];
  updatedAt: string;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'store_admin' | 'support_agent';
  active: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  displayOrder: number;
  active: boolean;
  createdAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  jewelleryType: string;
  description: string;
  priceInr: number;
  discountPrice?: number;
  weightGrams: number;
  goldPurity: string;
  stoneDetails: string;
  availableSizes: string[];
  stockQty: number;
  imageUrl: string;
  galleryImages: string[];
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isTrending: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistItem {
  id: string;
  userId: string;
  productId: string;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  sku: string;
  name: string;
  categoryName: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
}

export interface CartDoc {
  userId: string;
  items: CartItem[];
  appliedCouponCode?: string;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  categoryName: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  shippingAddress: string;
  billingAddress: string;
  city: string;
  state: string;
  pincode: string;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  deliveryCharge: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  trackingNumber?: string;
  estimatedDelivery: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  currency: string;
  method: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  status: 'Pending' | 'COD Pending' | 'Verified' | 'Failed' | 'Refunded';
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscountAmount?: number;
  minPurchaseAmount: number;
  applicableCategory?: string;
  expiryDate: string;
  usageLimit: number;
  usedCount: number;
  active: boolean;
  source: 'admin' | 'quiz_reward';
  ownerUserId?: string;
  rewardTierId?: string;
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  points: number;
  categoryTag?: string;
  active: boolean;
  createdAt: string;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  pointsEarned: number;
  rewardCouponCode?: string;
  rewardTierId?: string;
  createdAt: string;
}

export interface QuizRewardTier {
  id: string;
  title: string;
  requiredPoints: number;
  discountPercentage: number;
  maxDiscountAmount: number;
  minCartValue: number;
  validityDays: number;
  maxUsesPerUser: number;
  active: boolean;
  createdAt: string;
}

export interface TrackingUpdate {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  status: OrderStatus;
  note: string;
  location?: string;
  updatedBy: string;
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  productId: string;
  productName: string;
  categoryName: string;
  quantity: number;
  reason: string;
  notes?: string;
  imageUrl?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Picked Up' | 'Refunded';
  rejectionReason?: string;
  refundAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExchangeRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  productId: string;
  productName: string;
  categoryName: string;
  requestedVariant: string;
  reason: string;
  notes?: string;
  imageUrl?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Dispatched' | 'Completed';
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  returnRequestId?: string;
  userId: string;
  amount: number;
  method: string;
  status: 'Initiated' | 'Processing' | 'Completed' | 'Failed';
  referenceId?: string;
  processedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportConversation {
  id: string;
  customerId: string;
  customerAlias: string;
  subject: string;
  status: 'Pending' | 'Open' | 'Resolved';
  assignedAgent?: string;
  unreadForAdmin: boolean;
  unreadForCustomer: boolean;
  lastMessagePreview: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  conversationId: string;
  customerId: string;
  senderId: string;
  senderRole: 'customer' | 'admin';
  senderName: string;
  text: string;
  createdAt: string;
}

export interface InventoryItem {
  productId: string;
  sku: string;
  productName: string;
  categoryName: string;
  stockQty: number;
  lowStockThreshold: number;
  reservedQty: number;
  lastRestockedAt?: string;
  updatedAt: string;
}

export interface AdminActivityLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface StoreSetting {
  returnWindowDays: number;
  exchangeWindowDays: number;
  freeDeliveryThreshold: number;
  standardDeliveryCharge: number;
  returnPolicyText: string;
  updatedAt: string;
}

export interface WebsiteContent {
  id: string;
  announcementText: string;
  heroKicker: string;
  heroHeadline: string;
  heroSubheadline: string;
  heritageKicker: string;
  heritageHeadline: string;
  heritageParagraph1: string;
  heritageParagraph2: string;
  atelierAddress: string;
  conciergePhone: string;
  conciergeHours: string;
  conciergeEmail: string;
  updatedAt: string;
}
