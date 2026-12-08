'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/authContext';
import {
  pageTypeFor,
  promoFromElement,
  trackCustomerData,
  trackMarketingData,
  trackPageView,
  trackPromoClick,
  trackPromoView,
  type DLUser,
} from '@/lib/gtm';

/**
 * Site-wide data layer events:
 * - every page (first load and each client-side navigation): pageView (Pagetype), marketingData, customerData
 * - banners marked with promoAttrs(): promoView when half of one is on screen, promoClick when clicked
 */
export default function GtmTracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { user, loading } = useAuth();

  // The previous page's URL is the referrer for client-side navigations (document.referrer only covers the first load).
  const lastUrl = useRef<string | null>(null);

  useEffect(() => {
    // Wait for the signed-in user to load, so customerData describes the shopper on the very first page too.
    if (loading) return;
    const url = window.location.href;
    if (lastUrl.current === url) return;
    const referrer = lastUrl.current ?? document.referrer;
    lastUrl.current = url;

    // /payment/status fires its own single pageView ('successpage' | 'failurepage' | 'paymentstatuspage') once verification resolves.
    if (!pathname.startsWith('/payment/status')) {
      trackPageView(pageTypeFor(pathname));
    }
    trackMarketingData(referrer);
    trackCustomerData(user as DLUser | null);
  }, [pathname, search, loading, user]);

  // Promotions: one click listener and one observer for the whole site.
  useEffect(() => {
    const viewed = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting || viewed.has(e.target)) continue;
          viewed.add(e.target);
          io.unobserve(e.target);
          const promo = promoFromElement(e.target);
          if (promo) trackPromoView(promo);
        }
      },
      { threshold: 0.5 },
    );
    const observeIn = (root: ParentNode) => {
      root.querySelectorAll?.('[data-promo-id]').forEach((el) => { if (!viewed.has(el)) io.observe(el); });
    };
    observeIn(document);
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return;
          if (n.hasAttribute('data-promo-id') && !viewed.has(n)) io.observe(n);
          observeIn(n);
        });
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-promo-id]');
      const promo = el ? promoFromElement(el) : null;
      if (promo) trackPromoClick(promo);
    };
    document.addEventListener('click', onClick, true);

    return () => {
      io.disconnect();
      mo.disconnect();
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  return null;
}
