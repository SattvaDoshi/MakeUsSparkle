'use client';

import Em from "@/components/ui/Em";
import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiRequest } from '@/lib/api';
import { useCart } from '@/lib/cartContext';
import { takePendingOrder, trackPageView, trackPaymentFailure, trackPurchase, type DLOrder } from '@/lib/gtm';

function PaymentStatusContent() {
  const searchParams = useSearchParams();
  const { clearCart } = useCart();

  const [status, setStatus] = useState<'verifying' | 'success' | 'pending' | 'failed' | 'error'>('verifying');
  const started = useRef(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in dev: verify once
    started.current = true;

    let stored: { orderId?: string; merchantOrderId?: string; paymentMode?: string } = {};
    try {
      const raw = localStorage.getItem('pendingPayment') ?? sessionStorage.getItem('pendingPayment') ?? '{}';
      stored = JSON.parse(raw);
    } catch { /* ignore a corrupt entry */ }

    const orderId = searchParams.get('orderId') || stored.orderId;
    const merchantOrderId = searchParams.get('merchantOrderId') || stored.merchantOrderId;
    if (!orderId || !merchantOrderId) {
      trackPageView('paymentstatuspage');
      setStatus('error');
      setMessage('Missing payment information.');
      return;
    }
    verifyPayment(orderId, merchantOrderId, stored.paymentMode || 'ONLINE');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verifyPayment(orderId: string, merchantOrderId: string, paymentMode = 'ONLINE') {
    setStatus('verifying');
    // The bank can take a little while to confirm: ask a few times before telling the shopper to wait.
    const ATTEMPTS = 8;
    for (let i = 0; i < ATTEMPTS; i++) {
      try {
        const res = await apiRequest<{
          state?: 'paid' | 'pending';
          order?: {
            _id?: string;
            phonePeOrderId?: string;
            totalAmount?: number;
            deliveryCharge?: number;
            deliveryType?: string;
            discountAmount?: number;
            autoDiscountAmount?: number;
            discountCode?: string;
            paymentMode?: string;
            items?: Array<DLOrder['items'][number] & { quantity?: number }>;
          };
        }>('/payment/verify', {
          method: 'POST',
          body: JSON.stringify({ orderId, merchantOrderId, paymentMode }),
        });
        if (res?.state !== 'pending') {
          try { localStorage.removeItem('pendingPayment'); } catch { /* ignore */ }
          try { sessionStorage.removeItem('pendingPayment'); } catch { /* ignore */ }
          const storedOrder = takePendingOrder();
          const serverOrder: DLOrder | null = res?.order
            ? {
                orderId: res.order._id || orderId,
                items: res.order.items || [],
                grandTotal: res.order.totalAmount ?? 0,
                shippingAmount: res.order.deliveryCharge,
                shippingTier: res.order.deliveryType,
                discountAmount: (res.order.discountAmount || 0) + (res.order.autoDiscountAmount || 0),
                couponCode: res.order.discountCode,
                paymentMethod: res.order.paymentMode || paymentMode,
              }
            : null;
          const order = storedOrder ?? serverOrder;
          trackPageView('successpage');
          if (order) trackPurchase(order);
          clearCart();
          setStatus('success');
          return;
        }
      } catch (err: unknown) {
        const error = err as Error;
        console.warn('Payment verification failed:', error.message);
        try { localStorage.removeItem('pendingPayment'); } catch { /* ignore */ }
        try { sessionStorage.removeItem('pendingPayment'); } catch { /* ignore */ }
        const order = takePendingOrder();
        trackPageView('failurepage');
        if (order) trackPaymentFailure(order, error.message);
        setStatus('failed');
        setMessage(error.message || 'Payment could not be verified. Please contact support.');
        return;
      }
      if (i < ATTEMPTS - 1) await new Promise((r) => setTimeout(r, 4000));
    }
    // Still processing. The order is kept safe on the server and finished automatically; the cart stays so nothing is lost.
    trackPageView('paymentstatuspage');
    setStatus('pending');
  }

  return (
    <>
      <style>{`
        .ps-root { min-height: 100dvh; background: linear-gradient(180deg, #f7f4ec 0%, #ffffff 55%); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 28px 18px 40px; font-family: 'DM Sans', sans-serif; text-align: center; }
        .ps-card { background: white; border: 1px solid rgba(45,90,39,.12); border-radius: 24px; padding: 34px 24px 28px; max-width: 440px; width: 100%; box-shadow: 0 18px 50px rgba(26,58,26,.08); }
        .ps-badge { position: relative; width: 76px; height: 76px; margin: 0 auto 18px; border-radius: 50%; background: rgba(45,90,39,.1); display: flex; align-items: center; justify-content: center; }
        .ps-badge-inner { width: 54px; height: 54px; border-radius: 50%; background: #2d5a27; color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 8px 20px rgba(45,90,39,.28); }
        .ps-sparkle { position: absolute; color: #c9a84c; font-size: 14px; line-height: 1; }
        .ps-sparkle.tl { top: -2px; left: 2px; }
        .ps-sparkle.br { bottom: 2px; right: 0; }
        .ps-eyebrow { font-size: 10px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase; color: #c9a84c; margin-bottom: 6px; }
        .ps-icon { font-size: 64px; margin-bottom: 20px; }
        .ps-title { font-family: 'Cormorant Garamond', serif; font-size: 32px; font-weight: 500; color: #1a3a1a; margin-bottom: 10px; line-height: 1.15; }
        .ps-sub { font-size: 13.5px; color: rgba(26,58,26,.68); line-height: 1.65; margin-bottom: 24px; }
        .ps-actions { display: flex; flex-direction: column; gap: 10px; }
        .ps-btn { display: inline-flex; align-items: center; justify-content: center; width: 100%; padding: 14px 24px; background: #2d5a27; color: white; border: none; border-radius: 50px; font-family: 'DM Sans', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; cursor: pointer; text-decoration: none; transition: background .2s; }
        @media(hover:hover){.ps-btn:hover{ background: #23471e; }}
        .ps-btn-sec { display: inline-flex; align-items: center; justify-content: center; width: 100%; padding: 13px 24px; background: transparent; color: #2d5a27; border: 1.5px solid rgba(45,90,39,.28); border-radius: 50px; font-family: 'DM Sans', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; cursor: pointer; text-decoration: none; }
        .ps-btn-outline { display: inline-block; padding: 12px 32px; background: transparent; color: #2d5a27; border: 1.5px solid #2d5a27; border-radius: 50px; font-family: 'DM Sans', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase; cursor: pointer; text-decoration: none; margin-left: 12px; }
        .ps-spinner { width: 48px; height: 48px; border: 4px solid rgba(45,90,39,.15); border-top-color: #2d5a27; border-radius: 50%; animation: spin .8s linear infinite; margin: 0 auto 24px; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .ps-error-msg { background: #fff5f5; border: 1px solid rgba(220,50,50,.2); border-radius: 10px; padding: 14px 18px; font-size: 13px; color: #7a2020; margin-bottom: 24px; line-height: 1.5; }
      `}</style>

      <div className="ps-root">
        <div className="ps-card">
          {status === 'verifying' && (
            <>
              <div className="ps-spinner" />
              <h1 className="ps-title">Verifying Payment…</h1>
              <p className="ps-sub">Please wait while we confirm your payment with Razorpay. Do not close this page.</p>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="ps-badge" aria-hidden="true">
                <span className="ps-sparkle tl">✦</span>
                <span className="ps-sparkle br">✦</span>
                <div className="ps-badge-inner">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
              </div>
              <p className="ps-eyebrow">Order Confirmed</p>
              <h1 className="ps-title">Thank You for Sparkling!</h1>
              <p className="ps-sub">Your payment was successful and your order is confirmed. You&apos;ll receive a confirmation email shortly.</p>
              <div className="ps-actions">
                <Link href="/profile" className="ps-btn">Track My Order</Link>
                <Link href="/" className="ps-btn-sec">Continue Shopping</Link>
              </div>
            </>
          )}

          {status === 'pending' && (
            <>
              <div className="ps-icon"><Em c="⏳" /></div>
              <h1 className="ps-title">Confirming your payment</h1>
              <p className="ps-sub">Your bank is taking a little longer than usual. You don&apos;t need to pay again. If the payment goes through, your order is confirmed automatically and we&apos;ll email you. If it doesn&apos;t, nothing is charged and your cart is kept.</p>
              <Link href="/profile" className="ps-btn">View my orders</Link>
              <Link href="/" className="ps-btn-outline">Go Home</Link>
            </>
          )}

          {(status === 'failed' || status === 'error') && (
            <>
              <div className="ps-icon"><Em c="❌" /></div>
              <h1 className="ps-title">Payment {status === 'failed' ? 'Failed' : 'Error'}</h1>
              {message && <div className="ps-error-msg">{message}</div>}
              <p className="ps-sub">
                {status === 'failed'
                  ? 'The payment did not go through, so the order was cancelled and any reward points or coupon were returned. If money was deducted, it is refunded within 5–7 business days.'
                  : 'Something went wrong. Please try again or contact our support team.'}
              </p>
              <Link href="/checkout" className="ps-btn">Try Again</Link>
              <Link href="/" className="ps-btn-outline">Go Home</Link>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export default function PaymentStatusPage() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f0e8', fontFamily: 'sans-serif' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ width: 48, height: 48, border: '4px solid rgba(45,90,39,.15)', borderTopColor: '#2d5a27', borderRadius: '50%', animation: 'spin .8s linear infinite', margin: '0 auto 20px' }} />
          <p style={{ color: '#2d5a27', fontWeight: 600 }}>Loading…</p>
        </div>
      </div>
    }>
      <PaymentStatusContent />
    </Suspense>
  );
}
