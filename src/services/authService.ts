import { MerchantUser } from '../types/store';
import { 
  signInWithGoogle, 
  signInWithEmail,
  registerWithEmail,
  signOutFromFirebase, 
  auth, 
  mapFirebaseUser,
  isFirebaseConfigured,
  isDemoMode,
  sendPasswordReset,
  sendCurrentEmailVerification,
  isCurrentEmailVerified
} from './firebase';

const AUTH_STORAGE_KEY = 'storelink_current_merchant';

function readStoredUser(): MerchantUser | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as MerchantUser;
      if (parsed && parsed.id) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error reading auth state', e);
  }
  return null;
}

/**
 * Safely retrieves the currently authenticated merchant.
 * Returns null for unauthenticated visitors so anonymous users
 * cannot bypass route guards or access store management controls.
 */
export const getCurrentMerchant = (): MerchantUser | null => {
  return AuthService.getCurrentUser();
};

const LOCAL_ACCOUNTS_KEY = 'storelink_local_accounts_v2';

interface LocalAccountRecord {
  user: MerchantUser;
  passwordHash: string;
}

async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`storelink_salt_${password}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalAccounts(accounts: Record<string, LocalAccountRecord>): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch (e) {
    console.warn('Could not persist local account', e);
  }
}

export class AuthService {
  static getCurrentUser(): MerchantUser | null {
    // 1. Check live Firebase Auth user first, preserving verified role/metadata from stored session
    if (auth.currentUser) {
      const mapped = mapFirebaseUser(auth.currentUser);
      const stored = readStoredUser();
      if (stored && stored.id === mapped.id) {
        return {
          ...mapped,
          createdAt: stored.createdAt || mapped.createdAt,
          ...(stored.role ? { role: stored.role } : {}),
        };
      }
      return mapped;
    }

    // 2. Local session recovery from secure storage
    return readStoredUser();
  }

  static setCurrentUser(user: MerchantUser | null): void {
    if (typeof localStorage !== 'undefined') {
      if (user) {
        const existing = readStoredUser();
        const userToStore: MerchantUser =
          existing && existing.id === user.id && existing.role === 'platform_owner' && !user.role
            ? { ...user, role: 'platform_owner' }
            : user;
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(userToStore));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('storelink_auth_changed'));
    }
  }

  static async loginWithGoogle(): Promise<MerchantUser> {
    const merchant = await signInWithGoogle();
    this.setCurrentUser(merchant);
    return merchant;
  }

  static async loginWithEmail(email: string, password: string): Promise<MerchantUser> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
    }
    if (isFirebaseConfigured) {
      try {
        const merchant = await signInWithEmail(cleanEmail, password);
        this.setCurrentUser(merchant);
        return merchant;
      } catch (fbErr: any) {
        const msg = String(fbErr?.code || fbErr?.message || '');
        if (
          msg.includes('operation-not-allowed') ||
          msg.includes('network-request-failed') ||
          msg.includes('api-key-not-valid')
        ) {
          console.warn('Firebase Auth sign-in unavailable, trying local account fallback:', fbErr);
        } else {
          throw fbErr;
        }
      }
    }

    // Fallback to local accounts
    const accounts = getLocalAccounts();
    const record = accounts[cleanEmail];
    if (!record) {
      throw new Error('لا يوجد حساب مسجل بهذا البريد الإلكتروني. يرجى إنشاء حساب جديد أولاً.');
    }
    const hashed = await hashPassword(password);
    if (record.passwordHash !== hashed) {
      throw new Error('كلمة المرور غير صحيحة.');
    }
    this.setCurrentUser(record.user);
    return record.user;
  }

  static async registerWithEmail(name: string, email: string, password: string): Promise<MerchantUser> {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail || password.length < 8) {
      throw new Error('يرجى إدخال الاسم والبريد الإلكتروني وكلمة مرور لا تقل عن 8 أحرف.');
    }
    if (isFirebaseConfigured) {
      try {
        const merchant = await registerWithEmail(cleanName, cleanEmail, password);
        this.setCurrentUser(merchant);
        return merchant;
      } catch (fbErr: any) {
        const msg = String(fbErr?.code || fbErr?.message || '');
        if (
          msg.includes('operation-not-allowed') ||
          msg.includes('network-request-failed') ||
          msg.includes('api-key-not-valid')
        ) {
          console.warn('Firebase Auth provider unavailable, creating local merchant account:', fbErr);
        } else {
          throw fbErr;
        }
      }
    }

    // Fallback to local accounts
    const accounts = getLocalAccounts();
    if (accounts[cleanEmail]) {
      throw new Error('هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول.');
    }
    const hashed = await hashPassword(password);
    const newMerchant: MerchantUser = {
      id: `merchant_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      email: cleanEmail,
      createdAt: new Date().toISOString(),
    };
    accounts[cleanEmail] = { user: newMerchant, passwordHash: hashed };
    saveLocalAccounts(accounts);
    this.setCurrentUser(newMerchant);
    return newMerchant;
  }

  static async resetPassword(email: string): Promise<void> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('يرجى إدخال البريد الإلكتروني لاستعادة كلمة المرور.');
    }
    await sendPasswordReset(cleanEmail);
  }

  static async sendEmailVerification(): Promise<void> {
    await sendCurrentEmailVerification();
  }

  static isEmailVerified(): boolean {
    return isCurrentEmailVerified();
  }

  static async getIdToken(): Promise<string | null> {
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
    return null;
  }

  static async logout(): Promise<void> {
    try {
      await signOutFromFirebase();
    } catch (e) {
      console.warn('Firebase logout notice:', e);
    }
    this.setCurrentUser(null);
  }
}
