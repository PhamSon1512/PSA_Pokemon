import { proxy } from 'valtio';

/** Matches the DB role slug: 'user' | 'admin' | custom role slug. */
export type Role = string;

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatar?: string;
};

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  discount?: number;
  sold: number;
  badges: string[];
  image: string;
};

export type GradingRequest = {
  id: string;
  customerName: string;
  cardName: string;
  set: string;
  status: string;
  createdAt: string;
  imageFront?: string;
  imageBack?: string;
};

export type CartItem = {
  product: Product;
  variantId?: string;
  variantName?: string;
  quantity: number;
};

export type AppState = {
  user: User | null;
  cart: CartItem[];
  notifications: { id: string; message: string; read: boolean; time: string }[];
  gradingRequests: GradingRequest[];
};

// Load initial state from localStorage if available (client-side only)
const loadState = () => {
  if (typeof window === 'undefined') return null;
  const saved = localStorage.getItem('cardvault_state');
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {}
  }
  return null;
};

const initialState: AppState = {
  user: null, // null means GUEST
  cart: [],
  notifications: [],
  gradingRequests: [],
};

// Always start with initialState (safe for SSR).
// Client-side restoration happens via restoreFromStorage() below.
export const store = proxy<AppState>(initialState);

// Immediately restore from localStorage when running in browser.
// This runs at module evaluation time on the client.
if (typeof window !== 'undefined') {
  const saved = loadState();
  if (saved) {
    if (saved.user !== undefined) store.user = saved.user;
    if (saved.cart) store.cart = saved.cart;
    // Notifications are no longer persisted locally (server-driven in a later phase); legacy mock data is dropped.
    // Drop the two legacy seeded mock requests that old browsers may still hold in localStorage.
    if (saved.gradingRequests) {
      store.gradingRequests = saved.gradingRequests.filter((r: GradingRequest) => r.id !== 'CV-1024' && r.id !== 'CV-1025');
    }
  }

  // Subscribe to changes and save to localStorage
  import('valtio').then(({ subscribe }) => {
    subscribe(store, () => {
      localStorage.setItem(
        'cardvault_state',
        JSON.stringify({
          user: store.user,
          cart: store.cart,
          notifications: store.notifications,
          gradingRequests: store.gradingRequests,
        }),
      );
    });
  });
}

// Explicit restore helper - call this from layouts as defensive init.
// Roles are stored exactly as the DB returns them ('user' | 'admin' | custom slug).
export const restoreFromStorage = () => {
  if (typeof window === 'undefined') return;
  const saved = loadState();
  if (saved?.user !== undefined && saved.user !== null) {
    store.user = saved.user;
  } else if (saved?.user === null) {
    store.user = null;
  }
};

// Actions
export const login = (user: User) => {
  store.user = user;
  // Persist immediately (don't wait for async subscriber) to avoid redirect race
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('cardvault_state');
      const current = raw ? JSON.parse(raw) : {};
      localStorage.setItem('cardvault_state', JSON.stringify({ ...current, user }));
    } catch (e) {
      // If parse fails, fallback to overriding
      localStorage.setItem('cardvault_state', JSON.stringify({ user }));
    }
  }
};

export const logout = () => {
  store.user = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('cardvault_state');
      const current = raw ? JSON.parse(raw) : {};
      localStorage.setItem('cardvault_state', JSON.stringify({ ...current, user: null }));
    } catch (e) {
      localStorage.removeItem('cardvault_state');
    }
  }
};

export const addToCart = (product: Product, variant?: { id?: string; name?: string; price?: number; image?: string }) => {
  const variantId = variant?.id;
  const itemProduct: Product = variant
    ? {
        ...product,
        price: variant.price ?? product.price,
        image: variant.image ?? product.image,
      }
    : product;

  const existing = store.cart.find(
    (item) => item.product.id === product.id && (item.variantId ?? undefined) === (variantId ?? undefined),
  );
  if (existing) {
    existing.quantity += 1;
  } else {
    store.cart.push({
      product: itemProduct,
      variantId,
      variantName: variant?.name,
      quantity: 1,
    });
  }
};

export const removeFromCart = (productId: string, variantId?: string) => {
  store.cart = store.cart.filter(
    (item) => !(item.product.id === productId && (item.variantId ?? undefined) === (variantId ?? undefined)),
  );
};

export const updateCartQuantity = (productId: string, quantity: number, variantId?: string) => {
  const existing = store.cart.find(
    (item) => item.product.id === productId && (item.variantId ?? undefined) === (variantId ?? undefined),
  );
  if (existing) {
    existing.quantity = Math.max(1, quantity);
  }
};

export const clearCart = () => {
  store.cart = [];
};

export const markNotificationsAsRead = () => {
  store.notifications.forEach((n) => (n.read = true));
};

export const addGradingRequest = (req: Omit<GradingRequest, 'id' | 'createdAt' | 'status'>) => {
  const newReq: GradingRequest = {
    ...req,
    id: `CV-${1000 + store.gradingRequests.length + 1}`,
    createdAt: new Date().toISOString().split('T')[0],
    status: 'Yêu cầu đã được tiếp nhận',
  };
  store.gradingRequests.unshift(newReq);
};

export const updateGradingStatus = (id: string, status: string) => {
  const req = store.gradingRequests.find((r) => r.id === id);
  if (req) {
    req.status = status;
  }
};
