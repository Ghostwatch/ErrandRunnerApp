import { ref, push, serverTimestamp } from 'firebase/database';
import { database } from '../firebaseConfig';

export type ActivityType = 
  | 'user_signup' 
  | 'errand_created' 
  | 'errand_accepted' 
  | 'errand_completed' 
  | 'payment_deposit' 
  | 'payment_withdrawal' 
  | 'verification_submitted' 
  | 'verification_approved'
  | 'wallet_adjustment';

export interface ActivityLog {
  id?: string;
  userId: string;
  userName: string;
  type: ActivityType;
  details: string;
  timestamp: any;
  metadata?: any;
}

export const logActivity = async (
  userId: string,
  userName: string,
  type: ActivityType,
  details: string,
  metadata?: any
) => {
  try {
    const activityRef = ref(database, 'activity');
    await push(activityRef, {
      userId,
      userName,
      type,
      details,
      timestamp: serverTimestamp(),
      metadata: metadata || {},
    });
  } catch (error) {
    console.error('Error logging activity:', error);
  }
};
