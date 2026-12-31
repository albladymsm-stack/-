export interface Book {
  id: string;
  title: string;
  author: string;
  price: number;
  description: string;
  coverImage: string;
  category: string;
  originalPrice?: number;
  saleEndDate?: string;
  fileUrl?: string;
  openInBrowser?: boolean;
  unlimitedAccess?: boolean;
  isLuxury?: boolean;
}

export interface BookPackage {
  id: string;
  name: string;
  price: number;
  bookIds: string[];
  books: Book[];
  createdAt?: any;
  updatedAt?: any;
}

export interface CartItem extends Book {
  quantity: number;
}

export type Currency = "USD" | "SAR" | "BHD" | "KWD" | "QAR" | "AED";

export type Language = "ar" | "en";

export interface UserProfile {
  uid: string;
  email: string;
  ownedBookIds: string[];
  wishlist?: string[];
  isAdmin?: boolean;
  isPermanentAdmin?: boolean;
  role?: 'founder' | 'manager' | 'user' | string;
  roleLabel?: string;
  isBanned?: boolean;
  emailBanned?: boolean;
  deviceBanned?: boolean;
  deviceId?: string | null;
  deviceFingerprint?: string | null;
  bannedAt?: string | null;
  createdAt?: any;
}

export interface Order {
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  bookIds: string[];
  total: number;
  subtotal?: number;
  discountAmount?: number;
  couponCode?: string;
  currency: Currency;
  paymentMethod: "card" | "bank";
  status: "pending" | "pending_manual_review" | "approved" | "rejected" | "ai_rejected";
  transactionId?: string;
  aiNote?: string;
  rejectionReason?: string;
  manualReviewReason?: string;
  receiptImage?: string | null;
  phone?: string;
  notificationSent?: boolean;
  approvedAt?: string | null;
  downloadedBookIds?: string[];
  isReviewed?: boolean;
  createdAt: any; // ServerTimestamp
  updatedAt: any; // ServerTimestamp
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'order_placed' | 'order_approved' | 'order_rejected' | 'admin_promoted';
  isRead: boolean;
  relatedId?: string;
  createdAt: any;
}

export interface Review {
  id: string;
  userId?: string;
  userName: string;
  rating: number;
  comment: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: any;
}

export type CouponAudience = "new_users" | "first_order" | "all_users";

export interface Coupon {
  id: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  audience?: CouponAudience;
  usedBy?: string[];
  expiryDate: string;
  usageLimit: number;
  usageCount: number;
  active: boolean;
  createdAt: any;
}

export interface BookRating {
  id: string;
  bookId: string;
  userId: string;
  userName: string;
  rating: number;
  comment?: string;
  createdAt: any;
  updatedAt: any;
}

export interface BookRatingSummary {
  average: number;
  count: number;
}

