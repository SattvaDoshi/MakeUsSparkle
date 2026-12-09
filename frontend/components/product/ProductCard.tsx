'use client';

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { trackProductClick, trackProductImpression } from '@/lib/gtm';
import Link from 'next/link';
import { useWishlist } from '@/lib/wishlistContext';
import { cdnImage } from '@/lib/cdn';
import styles from './ProductCard.module.css';

/**
 * ProductCard — the single product card used across the site
 * (homepage carousels, listing grids, offers, related products).
 *
 * White, image-led, 4:5 media. Second image on hover, wishlist, label chips,
 * rating. The whole card is one stretched link, so it is
 * keyboard/screen-reader friendly and middle-click works.
 *
 * Sizing is the parent's job — the card fills its container.
 */

interface ProductColor {
  label: string;
  hex: string;
  images?: string[];
}

export interface ProductCardProduct {
  id: number;
  name: string;
  category: string;
  price: number;
  originalPrice?: number | null;
  badge?: string | null;
  offer?: string | null;
  offerTag?: string | null;
  mainImage?: string | null;
  images: string[];
  colors: ProductColor[];
  href: string;
  sku?: string;
  sourceId?: string;
  categoryId?: string;
  subCategoryId?: string;
  styleId?: string;
  rating?: number;
  reviewCount?: number;
  type?: string;
  perCharmPrice?: number;
  charmPieceOptions?: number[];
  charmPiecePricing?: { count: number; price: number }[];
  stock?: number;
  sizes?: string[];
  allowCustomization?: boolean;
  createdAt?: string;
}

const TAG_ROTATE_MS = 3000; // how often the chip on the image changes tag
const TAG_FADE_MS = 450;    // fade-out before the swap

const formatINR = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export default function ProductCard({
  product,
  style,
  className = '',
  productLinkBase,
}: {
  product: ProductCardProduct;
  style?: CSSProperties;
  className?: string;
  productLinkBase?: string;
}) {
  const {
    name, price, originalPrice, badge, images, colors, perCharmPrice, charmPieceOptions, charmPiecePricing,
  } = product;

  const { toggleItem, isWished } = useWishlist();
  const [wishPop, setWishPop] = useState(false);

  const wished = isWished(product.id);
  const isOutOfStock = (product.stock ?? Infinity) <= 0;
  const offerTitle = product.offerTag || product.offer;

  /* Images: main first, de-duplicated. The second one is shown on hover. */
  const gallery = Array.from(
    new Set([product.mainImage, ...(images ?? [])].filter((i): i is string => Boolean(i))),
  );
  const primary = gallery[0];
  const secondary = gallery[1];

  const discountRatio =
    originalPrice && originalPrice > price
      ? (originalPrice - price) / originalPrice
      : 0;
  const discount = discountRatio > 0 ? Math.round(discountRatio * 100) : null;

  const hasCharmPricing = Boolean(
    (charmPiecePricing && charmPiecePricing.length > 0) || (perCharmPrice && perCharmPrice > 0)
  );
  const startingCharmAddon = charmPiecePricing && charmPiecePricing.length > 0
    ? Math.min(...charmPiecePricing.map((t) => Number(t.price) || 0))
    : (perCharmPrice && perCharmPrice > 0 ? (charmPieceOptions?.[0] ?? 1) * perCharmPrice : 0);

  const isFromPrice = hasCharmPricing && startingCharmAddon > 0;
  const shownOriginalPrice = isFromPrice && originalPrice
    ? originalPrice + startingCharmAddon
    : originalPrice;
  const shownPrice = isFromPrice
    ? (discountRatio > 0 && shownOriginalPrice
        ? Math.round(shownOriginalPrice * (1 - discountRatio))
        : price + startingCharmAddon)
    : price;

  const slug = (product.href ?? '').split('/').pop() || String(product.id);
  const target = productLinkBase ? `${productLinkBase}/${slug}` : product.href || `/products/${slug}`;

  const stop = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };

  const handleWish = (e: MouseEvent<HTMLButtonElement>) => {
    stop(e);
    toggleItem({
      id: product.id,
      name,
      price,
      originalPrice: originalPrice ?? null,
      image: primary ?? '',
      category: product.category,
      href: product.href ?? '',
      colors,
      badge: badge ?? null,
      rating: product.rating,
      reviewCount: product.reviewCount,
      sourceId: product.sourceId,
      sku: product.sku,
    });
    setWishPop(true);
    setTimeout(() => setWishPop(false), 500);
  };

  /* One rotating chip on the image cycles through every tag that applies:
     product label, offer, low stock, free shipping, new arrival. */
  const tagList: { key: string; text: string; kind: 'plain' | 'offer' | 'warn' | 'good' }[] = [];
  if (!isOutOfStock) {
    if (offerTitle) tagList.push({ key: 'offer', text: offerTitle, kind: 'offer' });
    if (badge) tagList.push({ key: 'badge', text: badge, kind: 'plain' });
  }
  const [tagIdx, setTagIdx] = useState(0);
  const [tagFading, setTagFading] = useState(false);
  const tagCount = tagList.length;
  useEffect(() => {
    if (tagCount < 2) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let swap: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      setTagFading(true);                 // fade out…
      swap = setTimeout(() => {           // …swap text, fade back in
        setTagIdx((i) => i + 1);
        setTagFading(false);
      }, TAG_FADE_MS);
    }, TAG_ROTATE_MS);
    return () => { clearInterval(id); clearTimeout(swap); };
  }, [tagCount]);
  const activeTag = tagCount > 0 ? tagList[tagIdx % tagCount] : null;

  const hasRating = (product.rating ?? 0) > 0;

  // Data layer: productImpression once half the card is on screen, productClick with the same position.
  const cardRef = useRef<HTMLElement>(null);
  const position = useRef<number | undefined>(undefined);
  const trackedProduct = useRef({ ...product, href: target });
  useEffect(() => { trackedProduct.current = { ...product, href: target }; });
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      position.current = trackProductImpression(trackedProduct.current) || position.current;
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [product.id]);

  return (
    <article
      ref={cardRef}
      className={`${styles.card}${isOutOfStock ? ` ${styles.soldOut}` : ''} ${className}`}
      style={style}
    >
      <div className={styles.media}>
        {!primary && <div className={styles.placeholder} aria-hidden="true">✦</div>}
        {primary && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.img} src={cdnImage(primary, 640)} alt={name} loading="lazy" width={400} height={500} />
        )}
        {secondary && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={`${styles.img} ${styles.imgAlt}`} src={cdnImage(secondary, 640)} alt="" aria-hidden loading="lazy" width={400} height={500} />
        )}

        <div className={styles.chips}>
          {isOutOfStock ? (
            <span className={`${styles.chip} ${styles.chipSale}`}>Sold out</span>
          ) : (
            <>
              {activeTag && (
                <span
                  key={activeTag.key}
                  className={`${styles.chip} ${styles.chipRotate}${tagFading ? ` ${styles.chipFading}` : ''} ${
                    activeTag.kind === 'offer' ? styles.chipOffer
                    : activeTag.kind === 'warn' ? styles.chipWarn
                    : activeTag.kind === 'good' ? styles.chipGood : ''
                  }`}
                  title={activeTag.text}
                >
                  {activeTag.text}
                </span>
              )}
            </>
          )}
        </div>

        {hasRating && !isOutOfStock && (
          <div className={styles.ratingBadge} aria-label={`Rated ${(product.rating as number).toFixed(1)} out of 5${(product.reviewCount ?? 0) > 0 ? ` from ${product.reviewCount} reviews` : ''}`}>
            <span>{(product.rating as number).toFixed(1)}</span>
            <span className={styles.star} aria-hidden="true">★</span>
            {(product.reviewCount ?? 0) > 0 && <span className={styles.ratingCount}>{product.reviewCount}</span>}
          </div>
        )}

        <button
          type="button"
          className={`${styles.wish}${wished ? ` ${styles.wishOn}` : ''}${wishPop ? ` ${styles.wishPop}` : ''}`}
          onClick={handleWish}
          aria-pressed={wished}
          aria-label={wished ? `Remove ${name} from wishlist` : `Add ${name} to wishlist`}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
      </div>

      <div className={styles.body}>
        {product.category && <span className={styles.eyebrow}>{product.category}</span>}

        <h3 className={styles.name}>
          <Link href={target} className={styles.link} onClick={() => trackProductClick(trackedProduct.current, position.current)}>{name}</Link>
        </h3>

        <div className={styles.priceRow}>
          <span className={styles.price}>{isFromPrice ? `From ${formatINR(shownPrice)}` : formatINR(price)}</span>
          {discount && shownOriginalPrice ? <span className={styles.was}>{formatINR(shownOriginalPrice)}</span> : null}
          {discount ? <span className={styles.off}>{discount}% off</span> : null}
        </div>
      </div>
    </article>
  );
}
