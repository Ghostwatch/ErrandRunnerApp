export type UserRole = 'client' | 'runner' | 'admin';

export interface User {
  uid: string;
  email: string;
  fullName: string;
  phoneNumber?: string;
  address?: string;
  role: UserRole;
  status: 'pending' | 'verified' | 'suspended';
  createdAt: string;
  avatar?: string;
  isSuperAdmin?: boolean;
  identityDocs?: {
    front?: string; // base64
    back?: string;  // base64
    pdf?: string;   // base64
  };
  currentLocation?: {
    latitude: number;
    longitude: number;
    timestamp: number;
  };
  isOnline?: boolean;
  likesCount?: number;
  completedCount?: number;
  following?: string[]; // Array of UIDs this user follows
  followers?: string[]; // Array of UIDs following this user
  walletBalance?: number;
  walletPending?: number;
  paymentCards?: PaymentCard[];
  walletTransactions?: WalletTransaction[];
  rating?: number;
  ratingCount?: number;
  verificationPromptedAt?: string;
  verificationDeadline?: string;
  verificationRequired?: boolean;
  verificationSubmittedAt?: string;
  residenceDoc?: string;
  bankDetails?: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    branchCode: string;
  };
}

export interface WalletTransaction {
  id: string;
  userId: string;
  amount: number;
  type: 'deposit' | 'withdrawal' | 'payment' | 'earning';
  status: 'pending' | 'completed' | 'rejected';
  method: 'card' | 'bank' | 'wallet';
  proofOfPayment?: string; // base64 or URL
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  notes?: string;
  errandId?: string;
}

export interface PaymentCard {
  id: string;
  last4: string;
  brand: string;
  expiry: string;
}

export interface Message {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  read: boolean;
  status: 'sent' | 'delivered' | 'read';
}

export interface Chat {
  id: string;
  participants: string[];
  lastMessage?: string;
  lastMessageAt?: string;
  participantNames: Record<string, string>;
  participantAvatars: Record<string, string>;
}

export interface Errand {
  id: string;
  title: string;
  description: string;
  category: string;
  clientId: string;
  clientName: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  ownerAddress: string;
  runnerId?: string;
  runnerName?: string;
  runnerPhone?: string;
  status: 'pending' | 'pending_acceptance' | 'active' | 'completed' | 'cancelled';
  amount: number;
  location: string;
  pickupLocation?: {
    latitude: number;
    longitude: number;
    address: string;
  };
  deliveryLocation?: {
    latitude: number;
    longitude: number;
    address: string;
  };
  distance?: number; // in km
  duration?: number; // in minutes
  deadline: string;
  createdAt: string;
  completedAt?: string;
  documents?: string[];
  paymentMethod?: 'cash' | 'wallet' | 'bank' | 'card';
  costs?: {
    errandCost: number;
    taxiFee: number;
    runnerServiceFee: number;
    systemServiceFee: number;
    total: number;
  };
  runnerLocation?: {
    latitude: number;
    longitude: number;
  };
  deliveryLocation?: {
    latitude: number;
    longitude: number;
  };
  acceptedAt?: string;
  likes?: string[]; // Array of UIDs who liked this errand
}

export interface Verification {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  identityDocs: {
    front?: string; // base64
    back?: string;  // base64
    pdf?: string;   // base64
    pdfName?: string;
  };
  residenceDoc?: string;
  bankDetails?: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    branchCode: string;
  };
  reviewedBy?: string;
  reviewedAt?: string;
  notes?: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  audience: 'all' | 'runners' | 'clients' | 'admins';
  createdAt: string;
  read: boolean;
  createdBy?: string;
}

export interface PricingConfig {
  baseTaxiFee: number;
  perKmRate: number;
  runnerServiceFeePercent: number;
  systemServiceFeePercent: number;
  enabled: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Activity {
  id: string;
  time: string;
  user: string;
  action: string;
  details: string;
  status: 'success' | 'warning' | 'error' | 'info';
}
