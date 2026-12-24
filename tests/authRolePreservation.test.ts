import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    currentUser: null as any,
  },
}));

vi.mock('../src/services/firebase', () => ({
  auth: mockAuth,
  mapFirebaseUser: (fbUser: any) => ({
    id: fbUser.uid,
    name: fbUser.displayName || fbUser.email?.split('@')[0] || 'تاجر Quick E-Commerce',
    email: fbUser.email || '',
    avatarUrl: fbUser.photoURL || undefined,
    createdAt: fbUser.metadata?.creationTime || '2026-01-01T00:00:00.000Z',
  }),
  signInWithGoogle: vi.fn(),
  signInWithEmail: vi.fn(),
  registerWithEmail: vi.fn(),
  signOutFromFirebase: vi.fn(),
  isFirebaseConfigured: true,
  isDemoMode: false,
  sendPasswordReset: vi.fn(),
  sendCurrentEmailVerification: vi.fn(),
  isCurrentEmailVerified: vi.fn(() => true),
}));

import { AuthService, getCurrentMerchant } from '../src/services/authService';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('AuthService platform_owner role preservation across Firebase Auth hydration', () => {
  const dispatchedEvents: string[] = [];

  beforeEach(() => {
    dispatchedEvents.length = 0;
    (globalThis as any).localStorage = createMemoryStorage();
    (globalThis as any).window = {
      dispatchEvent: (ev: Event) => {
        dispatchedEvents.push(ev.type);
        return true;
      },
    };
    mockAuth.currentUser = {
      uid: 'owner1',
      displayName: 'Owner',
      email: 'gaberibra48@gmail.com',
      photoURL: null,
      metadata: { creationTime: '2026-01-01T00:00:00.000Z' },
    };
  });

  it('preserves platform_owner role in getCurrentUser() and getCurrentMerchant() when auth.currentUser is hydrated', () => {
    AuthService.setCurrentUser({
      id: 'owner1',
      name: 'Owner',
      email: 'gaberibra48@gmail.com',
      createdAt: '2025-12-01T00:00:00.000Z',
      role: 'platform_owner',
    });

    const currentUser = AuthService.getCurrentUser();
    const currentMerchant = getCurrentMerchant();

    expect(currentUser?.id).toBe('owner1');
    expect(currentUser?.role).toBe('platform_owner');
    expect(currentUser?.createdAt).toBe('2025-12-01T00:00:00.000Z');
    expect(currentMerchant?.role).toBe('platform_owner');
    expect(dispatchedEvents).toContain('storelink_auth_changed');
  });

  it('does not downgrade platform_owner role when setCurrentUser is subsequently called without role', () => {
    AuthService.setCurrentUser({
      id: 'owner1',
      name: 'Owner',
      email: 'gaberibra48@gmail.com',
      createdAt: '2025-12-01T00:00:00.000Z',
      role: 'platform_owner',
    });

    // Simulate loginWithGoogle / onFirebaseAuthStateChanged calling setCurrentUser without role
    AuthService.setCurrentUser({
      id: 'owner1',
      name: 'Owner Updated',
      email: 'gaberibra48@gmail.com',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    expect(AuthService.getCurrentUser()?.role).toBe('platform_owner');
    expect(getCurrentMerchant()?.role).toBe('platform_owner');
  });

  it('does not leak platform_owner role to a different hydrated user', () => {
    AuthService.setCurrentUser({
      id: 'owner1',
      name: 'Owner',
      email: 'gaberibra48@gmail.com',
      createdAt: '2025-12-01T00:00:00.000Z',
      role: 'platform_owner',
    });

    mockAuth.currentUser = {
      uid: 'merchant2',
      displayName: 'Regular Merchant',
      email: 'merchant@example.com',
      photoURL: null,
      metadata: { creationTime: '2026-02-01T00:00:00.000Z' },
    };

    expect(AuthService.getCurrentUser()?.id).toBe('merchant2');
    expect(AuthService.getCurrentUser()?.role).toBeUndefined();
    expect(getCurrentMerchant()?.role).toBeUndefined();
  });

  it('clears stored user cleanly when setCurrentUser(null) is called', () => {
    AuthService.setCurrentUser({
      id: 'owner1',
      name: 'Owner',
      email: 'gaberibra48@gmail.com',
      createdAt: '2025-12-01T00:00:00.000Z',
      role: 'platform_owner',
    });

    AuthService.setCurrentUser(null);
    mockAuth.currentUser = null;

    expect(localStorage.getItem('storelink_current_merchant')).toBeNull();
    expect(AuthService.getCurrentUser()).toBeNull();
    expect(getCurrentMerchant()).toBeNull();
  });
});
