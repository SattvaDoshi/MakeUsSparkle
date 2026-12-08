'use client';

import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { trackAddToWishlist, trackRemoveFromWishlist } from '@/lib/gtm';

export interface WishlistItem {
  id: number;
  name: string;
  price: number;
  originalPrice?: number | null;
  image: string;
  category: string;
  href: string;
  colors: { label: string; hex: string }[];
  badge?: string | null;
  rating?: number;
  reviewCount?: number;
  /** For analytics: the catalog id and SKU, when the page adding the item has them. */
  sourceId?: string;
  sku?: string;
}

interface WishlistContextType {
  items: WishlistItem[];
  addItem: (item: WishlistItem) => void;
  removeItem: (id: number) => void;
  toggleItem: (item: WishlistItem) => void;
  isWished: (id: number) => boolean;
}

const WishlistContext = createContext<WishlistContextType | null>(null);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WishlistItem[]>([]);

  // Latest list, so add/remove/toggle can tell what really changed (and report it) without new identities.
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const addItem = useCallback((item: WishlistItem) => {
    if (!itemsRef.current.some(i => i.id === item.id)) trackAddToWishlist(item);
    setItems(prev => prev.find(i => i.id === item.id) ? prev : [...prev, item]);
  }, []);

  const removeItem = useCallback((id: number) => {
    const gone = itemsRef.current.find(i => i.id === id);
    if (gone) trackRemoveFromWishlist(gone);
    setItems(prev => prev.filter(i => i.id !== id));
  }, []);

  const toggleItem = useCallback((item: WishlistItem) => {
    const existing = itemsRef.current.find(i => i.id === item.id);
    if (existing) trackRemoveFromWishlist(existing);
    else trackAddToWishlist(item);
    setItems(prev =>
      prev.find(i => i.id === item.id)
        ? prev.filter(i => i.id !== item.id)
        : [...prev, item]
    );
  }, []);

  const isWished = useCallback((id: number) => {
    return items.some(i => i.id === id);
  }, [items]);

  return (
    <WishlistContext.Provider value={{ items, addItem, removeItem, toggleItem, isWished }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used inside WishlistProvider');
  return ctx;
}