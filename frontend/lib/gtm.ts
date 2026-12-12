/**
 * Google Tag Manager data layer — every e-commerce / user event the site sends.
 *
 * Event names and payload shapes follow the "Data layer details" spec. Fields that this store does not have
 * (purity, making charges, vendor code, EMI, …) are left out rather than sent as fake values.
 *
 * The GTM → GA4 Custom HTML tag reads these payloads, so product objects also carry the camelCase fields it
 * uses (productId, productName, productCategory, productType, offerPrice, currency), and the events it maps
 * one product for (productView, addToCart, addToWishlist, removeFromCart, productClick) send `products` as one
 * object, not a list. productImpression sends a list whose items carry item_id / item_sku / item_name / index.
 *
 * Prices: `price`, `offer_price` and `offerPrice` are all what the shopper pays (that is what GA4 must get);
 * `mrp` is the full, crossed-out price.
 */

type DLValue = unknown;
type DLObject = Record<string, DLValue>;

declare global {
  interface Window {
    dataLayer?: DLObject[];
  }
}

const CURRENCY = 'INR';

function push(obj: DLObject) {
  if (typeof window === 'undefined') return;
  // The admin panel is not the shop: nothing there goes to analytics.
  if (window.location.pathname.startsWith('/admin')) return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(obj);
}

/**
 * GTM merges every push into one data model, so an object pushed for an earlier event (a cart with 3 items)
 * would bleed into the next one (a cart with 1). Clear the event's keys first, then push the event.
 */
function pushEvent(event: string, payload: DLObject) {
  const reset: DLObject = {};
  for (const k of Object.keys(payload)) reset[k] = null;
  push(reset);
  push({ event, ...payload });
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

/** Drop undefined / null / '' / empty arrays so payloads only carry what we really know. */
function clean<T extends DLObject>(o: T): T {
  const out: DLObject = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out as T;
}

const absUrl = (href?: string | null) => {
  if (!href) return undefined;
  if (typeof window === 'undefined' || /^https?:\/\//i.test(href)) return href;
  return `${window.location.origin}${href.startsWith('/') ? '' : '/'}${href}`;
};

// ─── Page type ────────────────────────────────────────────────────────────────

/**
 * Path pattern → Pagetype. Kept as plain strings so the same table is inlined into the <head> script
 * (the first Pagetype has to be in the data layer before GTM loads) and used here for client-side navigation.
 */
export const PAGE_TYPE_RULES: Array<[string, string]> = [
  ['^/$', 'Homepage'],
  ['^/products/', 'productpage'],
  ['^/custom-charm/', 'productpage'],
  ['^/(categories|subcategory|styles|offers|combos)(/|$)', 'listingpage'],
  ['^/cart/?$', 'cartpage'],
  ['^/checkout/?$', 'checkoutaddresspage'],
  ['^/payment/status', 'paymentstatuspage'],
  ['^/(profile|wishlist)(/|$)', 'myaccountpage'],
  ['^/(privacy|refund-policy|shipping-policy|size-guide|contact|affiliate)(/|$)', 'footercontentpage'],
];
export const DEFAULT_PAGE_TYPE = 'otherpage';

export function pageTypeFor(pathname: string): string {
  for (const [re, type] of PAGE_TYPE_RULES) if (new RegExp(re).test(pathname)) return type;
  return DEFAULT_PAGE_TYPE;
}

/** Inline <head> script: sets the first Pagetype before GTM's own start event. */
export const PAGE_TYPE_INLINE_JS =
  `(function(){var r=${JSON.stringify(PAGE_TYPE_RULES)},p=location.pathname,t=${JSON.stringify(DEFAULT_PAGE_TYPE)};` +
  `for(var i=0;i<r.length;i++){if(new RegExp(r[i][0]).test(p)){t=r[i][1];break}}window.dataLayer.push({Pagetype:t})})();`;

/** Fired on every page, first load and each client-side navigation (use the custom event `pageView` as the trigger). */
export function trackPageView(pageType: string) {
  push({ Pagetype: pageType });
  push({ event: 'pageView', Pagetype: pageType, page_path: window.location.pathname + window.location.search });
}

// ─── Products ─────────────────────────────────────────────────────────────────

/** Any of the product shapes used around the site (catalog product, card, cart line, wishlist item). */
export interface AnyProduct {
  id?: string | number;
  sourceId?: string;
  sku?: string;
  name?: string;
  price?: number;
  originalPrice?: number | null;
  category?: string;
  subCategory?: string;
  type?: string;
  style?: string;
  href?: string;
  mainImage?: string | null;
  image?: string;
  images?: string[];
  rating?: number;
  reviewCount?: number;
  color?: string;
  colorHex?: string;
  colors?: Array<{ label: string }>;
  size?: string;
  sizes?: string[];
  qty?: number;
  quantity?: number;
  variantLabel?: string;
  stock?: number;
  paymentMode?: string;
  allowCustomization?: boolean;
  gender?: string;
  crossProducts?: Array<{ _id: string }>;
  offerTag?: string | null;
  discountTag?: string | null;
}

function productBase(p: AnyProduct) {
  // Wishlist items only carry a numeric id; their link holds the real product id, so every event uses the same one.
  const id = p.sourceId || p.href?.match(/\/products\/([0-9a-f]{24})/i)?.[1] || (p.id != null ? String(p.id) : undefined);
  const selling = num(p.price);
  const mrp = num(p.originalPrice) ?? selling;
  const images = Array.from(new Set([p.mainImage, ...(p.images ?? []), p.image].filter((x): x is string => Boolean(x))));
  return clean({
    id,
    sku: p.sku || id, // the tag uses the SKU as GA4's item_id, so it must never be empty
    variant_id: p.variantLabel || [p.color, p.size].filter(Boolean).join(' / ') || undefined,
    product_name: p.name,
    product_type: p.type,
    category: p.category,
    sub_category: p.subCategory,
    product_url: absUrl(p.href),
    thumbnail_image: images[0],
    price: selling,
    offer_price: selling,
    mrp,
    number_of_review: num(p.reviewCount),
    rating: num(p.rating),
    // Names the GTM → GA4 tag reads
    productId: id,
    productName: p.name,
    productCategory: p.category,
    // Same value everywhere (cart lines have no type slug); the tag uses it as item_category / item_variant.
    productType: p.category,
    // The tag sends `material` as view_item's item_category; the store has no material, so it is the category.
    material: p.category,
    offerPrice: selling,
    currency: CURRENCY,
  });
}

/** Short product line, as in productImpression / productClick / cart items. */
export function toDLItem(p: AnyProduct, index?: number) {
  return clean({
    ...productBase(p),
    quantity: num(p.qty ?? p.quantity),
    index_position: index,
  });
}

/** Full product detail, as in productView / addToCart / addToWishlist. */
export function toDLProductDetail(p: AnyProduct) {
  const images = Array.from(new Set([p.mainImage, ...(p.images ?? []), p.image].filter((x): x is string => Boolean(x))));
  return clean({
    ...productBase(p),
    cross_sell_product_id: p.crossProducts?.map((c) => c._id),
    collection: p.style,
    colour: p.color || p.colors?.map((c) => c.label).join(', ') || undefined,
    image: images,
    size: p.size || (p.sizes?.length ? p.sizes : undefined),
    quantity: num(p.qty ?? p.quantity),
    coupon_code: p.offerTag || undefined,
    age_group: p.gender === 'kids' ? 'Kids' : 'Adult',
    currency: CURRENCY,
    cod_status: p.paymentMode ? p.paymentMode !== 'prepaid_only' : undefined,
    engrave: p.allowCustomization,
    in_stock: p.stock != null ? p.stock > 0 : undefined,
  });
}

export function trackProductView(p: AnyProduct) {
  pushEvent('productView', { products: toDLProductDetail({ ...p, quantity: 1 }) });
}

export function trackAddToCart(p: AnyProduct) {
  pushEvent('addToCart', { products: toDLProductDetail(p) });
}

/** The tag reads the removed line from `products`; `cart` keeps the spec's shape. */
export function trackRemoveFromCart(p: AnyProduct) {
  const line = toDLProductDetail(p);
  pushEvent('removeFromCart', { products: line, cart: line });
}

export function trackAddToWishlist(p: AnyProduct) {
  pushEvent('addToWishlist', { products: toDLProductDetail({ ...p, quantity: 1 }) });
}

export function trackRemoveFromWishlist(p: AnyProduct) {
  pushEvent('removeFromWishlist', { removed_product: toDLItem({ ...p, quantity: p.quantity ?? 1 }) });
}

export function trackProductClick(p: AnyProduct, index?: number) {
  pushEvent('productClick', {
    products: clean({
      ...toDLItem({ ...p, quantity: 1 }, index),
      index,
      listName: pageTypeFor(window.location.pathname),
      listId: window.location.pathname,
    }),
  });
}

/** Impression items, with the item_* names the tag reads. */
function toImpressionItem(p: AnyProduct, index: number) {
  const item = toDLItem(p, index);
  return clean({
    ...item,
    item_id: item.id,
    item_sku: item.sku,
    item_name: item.product_name,
    item_variant: item.variant_id,
    index,
  });
}

// Impressions: cards report themselves as they scroll into view; they are sent in small batches so a grid of
// 24 cards is a few events, not 24. Position is the order in which cards were seen on the current page.
let impressionQueue: ReturnType<typeof toImpressionItem>[] = [];
let impressionTimer: ReturnType<typeof setTimeout> | null = null;
let impressionPath = '';
let impressionCount = 0;
const impressionSeen = new Set<string>();

function flushImpressions() {
  impressionTimer = null;
  if (!impressionQueue.length) return;
  const products = impressionQueue;
  impressionQueue = [];
  pushEvent('productImpression', { products });
}

/** Records one card impression (once per product per page); returns the card's position for productClick. */
export function trackProductImpression(p: AnyProduct): number {
  if (typeof window === 'undefined') return 0;
  const path = window.location.pathname + window.location.search;
  if (path !== impressionPath) {
    flushImpressions();
    impressionPath = path;
    impressionCount = 0;
    impressionSeen.clear();
  }
  const key = String(p.sourceId ?? p.id ?? p.name);
  if (impressionSeen.has(key)) return 0;
  impressionSeen.add(key);
  impressionCount += 1;
  impressionQueue.push(toImpressionItem(p, impressionCount));
  if (impressionQueue.length >= 12) flushImpressions();
  else if (!impressionTimer) impressionTimer = setTimeout(flushImpressions, 800);
  return impressionCount;
}

// ─── Cart / checkout / orders ─────────────────────────────────────────────────

export interface DLCartSummary {
  items: AnyProduct[];
  cartTotal?: number;
  grandTotal: number;
  discountAmount?: number;
  couponCode?: string;
}

function cartBody(c: DLCartSummary) {
  const items = c.items.map((i, idx) => toDLItem(i, idx + 1));
  return clean({
    currency: CURRENCY,
    cart_total: num(c.cartTotal),
    grand_total: num(c.grandTotal),
    totalValue: num(c.grandTotal), // what the tag sends as the cart value
    discount_amount: num(c.discountAmount) || 0,
    total_quantity: c.items.reduce((s, i) => s + (num(i.qty ?? i.quantity) ?? 1), 0),
    total_product: c.items.length,
    coupon_code: c.couponCode,
    items,
  });
}

export function trackViewCart(c: DLCartSummary) {
  pushEvent('viewCart', { cart: cartBody(c) });
}

export interface DLAddress {
  name?: string;
  addressLine1?: string;
  addressLine2?: string;
  fullAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface DLCheckout extends DLCartSummary {
  paymentMethod?: string;
  offerDetail?: string;
  shippingAddress?: DLAddress | null;
  billingAddress?: DLAddress | null;
}

/**
 * The order is placed on /checkout but confirmed on /payment/status after the PhonePe redirect, so checkout
 * stores what the purchase event needs and the status page sends it once the payment result is known.
 */
const PENDING_ORDER_KEY = 'gtm_pending_order';

export interface DLOrder extends DLCheckout {
  orderId?: string;
  shippingAmount?: number;
  /** 'standard' | 'express' */
  shippingTier?: string;
}

// ─── GA4 recommended checkout events ──────────────────────────────────────────
// begin_checkout, add_shipping_info, add_payment_info and purchase are pushed in GA4's own ecommerce format
// (https://developers.google.com/analytics/devguides/collection/ga4/ecommerce), so a GA4 event tag can send
// them as they are: event name {{Event}}, "Send ecommerce data" from the data layer. They replace the spec's
// beginCheckout / purchase events, which are not sent.

/** item_brand in GA4: kept the same as the GTM → GA4 Custom HTML tag sends for the other events. */
const GA4_BRAND = 'Makeyoursparkle';

const PAYMENT_TYPES: Record<string, string> = {
  ONLINE: 'Online Payment',
  PARTIAL_COD: 'Partial COD',
  COD: 'Cash on Delivery',
};

function ga4Item(p: AnyProduct, index: number) {
  const b = productBase(p);
  const paid = num(b.offer_price) ?? 0;
  const mrp = num(b.mrp) ?? paid;
  return clean({
    item_id: b.sku,
    variant_id: b.variant_id || b.sku,
    item_name: b.product_name,
    item_brand: GA4_BRAND,
    item_category: b.category,
    item_category2: b.sub_category,
    item_variant: b.variant_id,
    price: paid,
    discount: mrp > paid ? mrp - paid : undefined,
    quantity: num(p.qty ?? p.quantity) ?? 1,
    index,
  });
}

/** Ecommerce body shared by the four events. value = what the items cost after discounts, without shipping. */
function ga4Body(o: DLOrder) {
  const items = o.items.map((it, i) => ga4Item(it, i + 1));
  const itemsTotal = items.reduce((s, it) => s + (it.price as number) * (it.quantity as number), 0);
  return {
    currency: CURRENCY,
    value: Math.max(0, itemsTotal - (num(o.discountAmount) ?? 0)),
    ...clean({ coupon: o.couponCode }),
    items,
  };
}

function pushGa4(event: string, eventModel: DLObject) {
  push({ eventModel: null }); // clear the previous eventModel object first
  push({ event, eventModel });
}

export function trackBeginCheckout(o: DLOrder) {
  pushGa4('begin_checkout', ga4Body(o));
}

/** The shopper confirmed address and delivery speed (checkout step 1 → 2). */
export function trackAddShippingInfo(o: DLOrder) {
  pushGa4('add_shipping_info', { ...ga4Body(o), ...clean({ shipping_tier: o.shippingTier }) });
}

/** The shopper chose how to pay and pressed Pay / Place order. */
export function trackAddPaymentInfo(o: DLOrder) {
  pushGa4('add_payment_info', {
    ...ga4Body(o),
    ...clean({ payment_type: PAYMENT_TYPES[o.paymentMethod ?? ''] ?? o.paymentMethod }),
  });
}

export function trackPurchase(o: DLOrder) {
  if (!o.orderId) return; // GA4 needs a transaction_id, and uses it to drop duplicates
  pushGa4('purchase', {
    transaction_id: o.orderId,
    ...ga4Body(o),
    shipping: num(o.shippingAmount) ?? 0,
    tax: 0,
    ...clean({
      shipping_tier: o.shippingTier,
      payment_type: PAYMENT_TYPES[o.paymentMethod ?? ''] ?? o.paymentMethod,
    }),
  });
}

export function savePendingOrder(o: DLOrder) {
  const payload = JSON.stringify(o);
  try { localStorage.setItem(PENDING_ORDER_KEY, payload); } catch { /* storage full / private mode */ }
  try { sessionStorage.setItem(PENDING_ORDER_KEY, payload); } catch { /* ignore */ }
}

export function takePendingOrder(): DLOrder | null {
  try {
    const raw = localStorage.getItem(PENDING_ORDER_KEY) ?? sessionStorage.getItem(PENDING_ORDER_KEY);
    localStorage.removeItem(PENDING_ORDER_KEY);
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    return raw ? (JSON.parse(raw) as DLOrder) : null;
  } catch {
    return null;
  }
}

/** Kept after a failed payment so "Try again" can send retryPayment with the same order. */
const FAILED_ORDER_KEY = 'gtm_failed_order';

function failedBody(o: DLOrder) {
  const items = o.items.map((i, idx) => toDLItem(i, idx + 1));
  return clean({
    order_attempt_id: o.orderId,
    currency: CURRENCY,
    total_amount: num(o.grandTotal),
    total_quantity: o.items.reduce((s, i) => s + (num(i.qty ?? i.quantity) ?? 1), 0),
    total_product: o.items.length,
    items,
  });
}

export function trackPaymentFailure(o: DLOrder, reason?: string) {
  const payload = JSON.stringify(o);
  try { localStorage.setItem(FAILED_ORDER_KEY, payload); } catch { /* ignore */ }
  try { sessionStorage.setItem(FAILED_ORDER_KEY, payload); } catch { /* ignore */ }
  pushEvent('paymentFailure', {
    transaction: clean({ ...failedBody(o), payment_method: o.paymentMethod, failure_reason: reason }),
  });
}

/** Called when the shopper pays again after a failure; sends nothing if there was no failed attempt. */
export function trackRetryPayment(paymentMethod?: string) {
  let o: DLOrder | null = null;
  try {
    const raw = localStorage.getItem(FAILED_ORDER_KEY) ?? sessionStorage.getItem(FAILED_ORDER_KEY);
    localStorage.removeItem(FAILED_ORDER_KEY);
    sessionStorage.removeItem(FAILED_ORDER_KEY);
    o = raw ? (JSON.parse(raw) as DLOrder) : null;
  } catch { /* ignore */ }
  if (!o) return;
  pushEvent('retryPayment', {
    transaction: clean({ ...failedBody(o), retried_payment_method: paymentMethod }),
  });
}

// ─── Promotions ───────────────────────────────────────────────────────────────

export interface DLPromo {
  id: string;
  name?: string;
  creative?: string;
  position?: string;
}

/**
 * Spread onto a banner's link: `<a {...promoAttrs({...})}>`. The site-wide tracker sends promoView when the
 * banner scrolls into view and promoClick when it is clicked, so banner components need no tracking code.
 */
export function promoAttrs(p: DLPromo) {
  return {
    'data-promo-id': p.id,
    'data-promo-name': p.name || '',
    'data-promo-creative': p.creative || '',
    'data-promo-position': p.position || '',
  };
}

export function promoFromElement(el: Element): DLPromo | null {
  const id = el.getAttribute('data-promo-id');
  if (!id) return null;
  return {
    id,
    name: el.getAttribute('data-promo-name') || undefined,
    creative: el.getAttribute('data-promo-creative') || undefined,
    position: el.getAttribute('data-promo-position') || undefined,
  };
}

const promoBody = (p: DLPromo) =>
  clean({ promo_id: p.id, promo_name: p.name, creative_name: p.creative, promo_position: p.position });

export function trackPromoView(p: DLPromo) {
  pushEvent('promoView', { promoView: promoBody(p) });
}

export function trackPromoClick(p: DLPromo) {
  pushEvent('promoClick', { promoClick: promoBody(p) });
}

// ─── User / marketing ─────────────────────────────────────────────────────────

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const UTM_STORE = 'gtm_utm';

/** UTMs from this URL, else the ones the visit arrived with (kept for the session). */
export function currentUtms(): Partial<Record<(typeof UTM_KEYS)[number], string>> {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const fromUrl: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = params.get(k);
    if (v) fromUrl[k] = v;
  }
  try {
    if (Object.keys(fromUrl).length) {
      sessionStorage.setItem(UTM_STORE, JSON.stringify(fromUrl));
      return fromUrl;
    }
    return JSON.parse(sessionStorage.getItem(UTM_STORE) || '{}');
  } catch {
    return fromUrl;
  }
}

export function trackMarketingData(referrer: string) {
  pushEvent('marketingData', { marketing: clean({ ...currentUtms(), referrer }) });
}

export function deviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'mobile';
  return 'desktop';
}

export interface DLUser {
  name?: string;
  email?: string;
  phone?: string;
  gender?: string;
  dob?: string;
  anniversary?: string;
  addresses?: Array<DLAddress & { landmark?: string }>;
}

const toCustomerAddress = (a?: DLAddress) =>
  a
    ? clean({
        address_line1: a.addressLine1 || a.fullAddress,
        address_line2: a.addressLine2,
        city: a.city,
        state: a.state,
        country: 'India',
        zip_code: a.pincode,
      })
    : undefined;

/** Sent on every page; for visitors who are not signed in only `logged_in` and `device_type` are set. */
export function trackCustomerData(user: DLUser | null) {
  const addr = user?.addresses?.[0];
  pushEvent('customerData', {
    customer: clean({
      logged_in: Boolean(user),
      name: user?.name,
      mobile: user?.phone,
      email: user?.email,
      gender: user?.gender,
      dob: user?.dob,
      doa: user?.anniversary,
      billing_address: toCustomerAddress(addr),
      shipping_address: toCustomerAddress(addr),
      device_type: deviceType(),
    }),
  });
}

export function trackLogin(user: DLUser | null) {
  const utm = currentUtms();
  pushEvent('login', {
    User: clean({
      email: user?.email,
      mobile: user?.phone,
      source: utm.utm_source,
      medium: utm.utm_medium,
      campaign: utm.utm_campaign,
    }),
  });
}

export function trackSignup(user: DLUser | null, signupOffer?: string) {
  const utm = currentUtms();
  pushEvent('signup', {
    user: clean({
      name: user?.name,
      email: user?.email,
      mobile: user?.phone,
      signup_source: 'Website form',
      utm_source: utm.utm_source,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
      signupoffer: signupOffer,
    }),
  });
}

export function trackLogout(user: DLUser | null) {
  pushEvent('logout', { User: clean({ email: user?.email, mobile: user?.phone }) });
}

export function trackNewsletterSubscription(email: string) {
  pushEvent('newsletterSubscription', { newsletter: { email } });
}
