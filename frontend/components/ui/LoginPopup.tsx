'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import { trackLogin, trackSignup } from '@/lib/gtm';

type AuthUserPayload = { _id: string; name?: string; email?: string; phone?: string; role?: string };

type AuthResponse = {
  success: boolean;
  message?: string;
  token?: string;
  user?: AuthUserPayload;
  isNewUser?: boolean;
  onboardingToken?: string;
  phone?: string;
  welcomeEmailSent?: boolean;
  welcomeCoupon?: {
    code: string;
    discountType: string;
    discountValue: number;
    expiryDate?: string;
  } | null;
};

type Step = 'phone' | 'otp' | 'profile' | 'success';

const RESEND_SECONDS = 30;

function normalizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

function formatMaskedPhone(phone: string): string {
  if (phone.length !== 10) return phone;
  return `${phone.slice(0, 5)} ${phone.slice(5)}`;
}

export default function LoginPopup({ autoOpen = true }: { autoOpen?: boolean }) {
  const { signIn, isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const nextRef = useRef<string | null>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [visible, setVisible] = useState(false);
  const [closed, setClosed] = useState(false);
  const [step, setStep] = useState<Step>('phone');
  const [authLoading, setAuthLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [onboardingToken, setOnboardingToken] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [welcomeCode, setWelcomeCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!autoOpen || loading || isAuthenticated || sessionStorage.getItem('loginPopupDismissed')) return;
    const timer = setTimeout(() => { if (!closed) setVisible(true); }, 15000);
    return () => clearTimeout(timer);
  }, [closed, isAuthenticated, loading, autoOpen]);

  useEffect(() => {
    const open = (e: Event) => {
      if (isAuthenticated) return;
      const ev = e as CustomEvent<{ tab?: 'login' | 'register'; next?: string }>;
      nextRef.current = typeof ev.detail?.next === 'string' && /^\/(?!\/)/.test(ev.detail.next) ? ev.detail.next : null;
      setStep('phone');
      setFeedback(null);
      setVisible(true);
      setClosed(false);
    };
    window.addEventListener('makeussparkle:auth-open', open);
    return () => window.removeEventListener('makeussparkle:auth-open', open);
  }, [isAuthenticated]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setInterval(() => {
      setResendTimer(t => (t > 0 ? t - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [resendTimer]);

  useEffect(() => {
    if (!visible) return;
    const id = setTimeout(() => {
      if (step === 'phone') phoneInputRef.current?.focus();
      if (step === 'otp') otpInputRef.current?.focus();
      if (step === 'profile') nameInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(id);
  }, [visible, step]);

  const handleClose = useCallback(() => {
    setVisible(false);
    setClosed(true);
    sessionStorage.setItem('loginPopupDismissed', '1');
  }, []);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, handleClose]);

  const goNext = useCallback(() => {
    const next = nextRef.current;
    nextRef.current = null;
    if (next) router.push(next);
  }, [router]);

  const finishAuthAndClose = useCallback(() => {
    handleClose();
    goNext();
  }, [handleClose, goNext]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (authLoading) return;
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setFeedback({ text: 'Please enter a valid 10-digit Indian mobile number.', isError: true });
      return;
    }
    setAuthLoading(true);
    setFeedback(null);
    try {
      await apiRequest<AuthResponse>('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setOtp('');
      setResendTimer(RESEND_SECONDS);
      setStep('otp');
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not send OTP.', isError: true });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (authLoading || resendTimer > 0) return;
    setAuthLoading(true);
    setFeedback(null);
    try {
      await apiRequest<AuthResponse>('/auth/otp/resend', {
        method: 'POST',
        body: JSON.stringify({ phone, retryType: 'text' }),
      });
      setResendTimer(RESEND_SECONDS);
      setFeedback({ text: 'A new OTP has been sent to your mobile.', isError: false });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not resend OTP.', isError: true });
    } finally {
      setAuthLoading(false);
    }
  };

  const verifyOtpCode = useCallback(async (codeToVerify: string) => {
    if (authLoading) return;
    if (!/^\d{4}$/.test(codeToVerify)) {
      setFeedback({ text: 'Please enter the 4-digit OTP.', isError: true });
      return;
    }
    setAuthLoading(true);
    setFeedback(null);
    try {
      const result = await apiRequest<AuthResponse>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, otp: codeToVerify }),
      });
      if (result.isNewUser && result.onboardingToken) {
        setOnboardingToken(result.onboardingToken);
        setStep('profile');
        return;
      }
      if (result.token) await signIn(result.token, result.user ?? null);
      trackLogin(result.user ?? { phone });
      finishAuthAndClose();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Invalid or expired OTP.', isError: true });
    } finally {
      setAuthLoading(false);
    }
  }, [authLoading, phone, signIn, finishAuthAndClose]);

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyOtpCode(otp);
  };

  const handleOtpChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 4);
    setOtp(clean);
    setFeedback(null);
    if (clean.length === 4) {
      void verifyOtpCode(clean);
    }
  };

  const handleCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setAuthLoading(true);
    setFeedback(null);
    try {
      const refCode = typeof window !== 'undefined'
        ? (new URLSearchParams(window.location.search).get('ref')
           || sessionStorage.getItem('mus_ref')
           || localStorage.getItem('mus_ref')
           || undefined)
        : undefined;

      const result = await apiRequest<AuthResponse>('/auth/otp/complete-signup', {
        method: 'POST',
        body: JSON.stringify({
          onboardingToken,
          name: name.trim(),
          email: email.trim(),
          ...(refCode ? { refCode } : {}),
        }),
      });
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('mus_ref');
        localStorage.removeItem('mus_ref');
      }
      if (result.token) await signIn(result.token, result.user ?? null);
      trackSignup(
        { name: name.trim(), email: email.trim(), phone, ...(result.user ?? {}) },
        result.welcomeCoupon?.code ? 'Welcome 5% off' : undefined,
      );

      if (result.welcomeCoupon?.code) {
        setWelcomeCode(result.welcomeCoupon.code);
        setStep('success');
        return;
      }
      finishAuthAndClose();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not complete signup.', isError: true });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCopyCoupon = async () => {
    if (!welcomeCode) return;
    try {
      await navigator.clipboard.writeText(welcomeCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  if (!visible || isAuthenticated) return null;

  const headingByStep: Record<Step, { title: string; sub: string }> = {
    phone: {
      title: 'Unlock Exclusive Offers!',
      sub: 'Sign in or create your account in seconds with a quick mobile OTP.',
    },
    otp: {
      title: 'Verify Your Number',
      sub: `Enter the 4-digit OTP sent to +91 ${formatMaskedPhone(phone)}`,
    },
    profile: {
      title: 'Almost There!',
      sub: 'Add your name & email to receive your welcome 5% off code and order updates.',
    },
    success: {
      title: 'Welcome to Make You Sparkle!',
      sub: 'Your account is ready. Use this code on your first order:',
    },
  };

  return (
    <>
      <style>{`
        .mu-backdrop {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: rgba(15, 26, 15, 0.58);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          display: flex;
          align-items: flex-end;
          justify-content: center;
          animation: muFadeIn 0.25s ease;
        }
        @keyframes muFadeIn { from { opacity: 0 } to { opacity: 1 } }

        .mu-sheet {
          background: linear-gradient(180deg, #faf8f3 0%, #ffffff 42%);
          width: 100%;
          max-width: 440px;
          border-radius: 26px 26px 0 0;
          padding: 1.5rem 1.5rem 2.1rem;
          position: relative;
          animation: muSlideUp 0.35s cubic-bezier(0.32, 0.72, 0, 1);
          max-height: 92dvh;
          overflow-y: auto;
          scrollbar-width: none;
          box-shadow: 0 -12px 44px rgba(15, 26, 15, 0.18);
          font-family: 'DM Sans', system-ui, -apple-system, sans-serif;
        }
        .mu-sheet::-webkit-scrollbar { display: none; }
        @keyframes muSlideUp {
          from { transform: translateY(36px); }
          to   { transform: translateY(0); }
        }

        .mu-handle {
          width: 38px;
          height: 4px;
          background: rgba(45, 90, 39, 0.18);
          border-radius: 99px;
          margin: 0 auto 1.15rem;
        }

        .mu-close {
          position: absolute;
          top: 1rem;
          right: 1rem;
          background: #ffffff;
          border: 1px solid rgba(45, 90, 39, 0.14);
          color: #2d5a27;
          width: 32px;
          height: 32px;
          border-radius: 50%;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 0.9rem;
          box-shadow: 0 2px 8px rgba(15, 26, 15, 0.06);
          transition: background 0.2s, transform 0.15s;
        }
        @media(hover:hover){.mu-close:hover{ background: #f5f0e8; transform: scale(1.05); }}

        .mu-brand { text-align: center; margin-bottom: 0.75rem; }
        .mu-brand-name {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 1.45rem;
          font-weight: 600;
          color: #1a3a1a;
          letter-spacing: 0.02em;
        }
        .mu-brand-name span { color: #c9a84c; font-size: 0.95rem; }

        .mu-offer-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin: 0 auto 0.75rem;
          padding: 5px 12px;
          border-radius: 999px;
          background: rgba(201, 168, 76, 0.14);
          border: 1px solid rgba(201, 168, 76, 0.38);
          color: #8a6918;
          font-size: 0.67rem;
          font-weight: 700;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }
        .mu-center { text-align: center; }

        .mu-title {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: clamp(1.5rem, 5vw, 1.8rem);
          font-weight: 500;
          color: #1a3a1a;
          text-align: center;
          margin: 0 0 0.35rem;
          line-height: 1.15;
        }
        .mu-sub {
          font-size: 0.82rem;
          color: rgba(26, 58, 26, 0.66);
          text-align: center;
          margin: 0 auto 1.15rem;
          max-width: 310px;
          line-height: 1.5;
        }

        .mu-perks {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 1.25rem;
        }
        .mu-perk {
          font-size: 0.7rem;
          font-weight: 500;
          color: #2d5a27;
          background: rgba(45, 90, 39, 0.07);
          border: 1px solid rgba(45, 90, 39, 0.12);
          border-radius: 999px;
          padding: 4px 10px;
        }

        .mu-form { display: flex; flex-direction: column; gap: 0.75rem; }

        .mu-input {
          width: 100%;
          background: #ffffff;
          border: 1.5px solid rgba(45, 90, 39, 0.18);
          border-radius: 14px;
          color: #1a3a1a;
          font-size: 0.92rem;
          padding: 0.85rem 1rem;
          outline: none;
          transition: border-color 0.2s, box-shadow 0.2s;
          font-family: inherit;
          box-sizing: border-box;
          -webkit-appearance: none;
        }
        .mu-input::placeholder { color: rgba(26, 58, 26, 0.38); }
        .mu-input:focus {
          border-color: #2d5a27;
          box-shadow: 0 0 0 3px rgba(45, 90, 39, 0.1);
        }

        .mu-otp-input {
          text-align: center;
          font-size: 1.55rem;
          font-weight: 700;
          letter-spacing: 0.55em;
          padding-left: 1.45rem;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }

        .mu-phone-row {
          display: flex;
          align-items: center;
          background: #ffffff;
          border: 1.5px solid rgba(45, 90, 39, 0.18);
          border-radius: 14px;
          overflow: hidden;
          transition: border-color 0.2s, box-shadow 0.2s;
        }
        .mu-phone-row:focus-within {
          border-color: #2d5a27;
          box-shadow: 0 0 0 3px rgba(45, 90, 39, 0.1);
        }
        .mu-phone-flag {
          padding: 0 0.8rem 0 0.95rem;
          font-size: 0.86rem;
          font-weight: 600;
          color: #1a3a1a;
          white-space: nowrap;
          border-right: 1px solid rgba(45, 90, 39, 0.14);
          align-self: stretch;
          display: flex;
          align-items: center;
          background: #f7f4ec;
        }
        .mu-phone-input {
          flex: 1;
          background: transparent;
          border: none;
          color: #1a3a1a;
          font-size: 0.96rem;
          font-weight: 500;
          letter-spacing: 0.04em;
          padding: 0.85rem 0.95rem;
          outline: none;
          font-family: inherit;
        }
        .mu-phone-input::placeholder { color: rgba(26, 58, 26, 0.36); letter-spacing: normal; font-weight: 400; }

        .mu-otp-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.78rem;
          color: rgba(26, 58, 26, 0.68);
          margin-top: 0.05rem;
        }
        .mu-link-btn {
          background: none;
          border: none;
          padding: 0;
          color: #2d5a27;
          font-size: 0.78rem;
          font-weight: 600;
          text-decoration: underline;
          cursor: pointer;
          font-family: inherit;
        }
        .mu-link-btn:disabled { opacity: 0.45; cursor: not-allowed; text-decoration: none; }

        .mu-submit {
          width: 100%;
          background: #2d5a27;
          color: #ffffff;
          border: none;
          border-radius: 999px;
          font-size: 0.82rem;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          padding: 0.95rem;
          cursor: pointer;
          margin-top: 0.2rem;
          box-shadow: 0 8px 22px rgba(45, 90, 39, 0.24);
          transition: background 0.2s, transform 0.15s;
          font-family: inherit;
        }
        @media(hover:hover){.mu-submit:hover:not(:disabled){ background: #23471e; transform: translateY(-1px); }}
        .mu-submit:disabled { opacity: 0.5; cursor: not-allowed; box-shadow: none; }

        .mu-coupon-box {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          background: #faf8f3;
          border: 1.5px dashed #c9a84c;
          border-radius: 14px;
          padding: 0.9rem 1rem;
          margin-bottom: 0.9rem;
        }
        .mu-coupon-code {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 1.08rem;
          font-weight: 700;
          color: #1a3a1a;
          letter-spacing: 0.08em;
        }
        .mu-copy-btn {
          background: #2d5a27;
          color: #ffffff;
          border: none;
          border-radius: 999px;
          padding: 0.45rem 0.95rem;
          font-size: 0.75rem;
          font-weight: 600;
          cursor: pointer;
        }

        .mu-feedback {
          font-size: 0.78rem;
          text-align: center;
          margin-top: 0.75rem;
          line-height: 1.4;
          font-weight: 600;
        }
        .mu-feedback.error { color: #b42318; }
        .mu-feedback.success { color: #2d5a27; }

        .mu-terms {
          font-size: 0.68rem;
          color: rgba(26, 58, 26, 0.55);
          text-align: center;
          margin-top: 1rem;
          line-height: 1.5;
        }
        .mu-terms a { color: #2d5a27; text-decoration: underline; }

        @media (min-width: 640px) {
          .mu-backdrop { align-items: center; padding: 1rem; }
          .mu-sheet { border-radius: 24px; max-height: 90dvh; padding: 1.9rem 2rem 2rem; }
          .mu-handle { display: none; }
        }
      `}</style>

      <div
        className="mu-backdrop"
        onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
        role="dialog"
        aria-modal="true"
        aria-label="Sign up or sign in"
      >
        <div className="mu-sheet">
          <div className="mu-handle" />
          <button className="mu-close" onClick={handleClose} aria-label="Close">✕</button>

          <div className="mu-brand">
            <div className="mu-brand-name">Make You Sparkle <span>✦</span></div>
          </div>

          {step === 'phone' && (
            <div className="mu-center">
              <span className="mu-offer-pill">✦ 5% Off First Order</span>
            </div>
          )}

          <h2 className="mu-title">{headingByStep[step].title}</h2>
          <p className="mu-sub">{headingByStep[step].sub}</p>

          {step === 'phone' && (
            <>
              <div className="mu-perks">
                <span className="mu-perk">Instant OTP Login</span>
                <span className="mu-perk">Order Tracking</span>
                <span className="mu-perk">Early Drops</span>
              </div>
              <form className="mu-form" onSubmit={handleSendOtp}>
                <div className="mu-phone-row">
                  <span className="mu-phone-flag">🇮🇳 +91</span>
                  <input
                    ref={phoneInputRef}
                    className="mu-phone-input"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="98765 43210"
                    value={phone}
                    onChange={e => {
                      setPhone(normalizePhoneInput(e.target.value));
                      setFeedback(null);
                    }}
                    maxLength={14}
                    required
                  />
                </div>
                <button type="submit" className="mu-submit" disabled={authLoading}>
                  {authLoading ? 'Sending OTP…' : 'Send OTP'}
                </button>
              </form>
            </>
          )}

          {step === 'otp' && (
            <form className="mu-form" onSubmit={handleVerifyOtp}>
              <input
                ref={otpInputRef}
                className="mu-input mu-otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="••••"
                value={otp}
                onChange={e => handleOtpChange(e.target.value)}
                maxLength={4}
                required
              />
              <div className="mu-otp-meta">
                <button
                  type="button"
                  className="mu-link-btn"
                  onClick={() => { setStep('phone'); setOtp(''); setFeedback(null); }}
                >
                  Change number
                </button>
                <button
                  type="button"
                  className="mu-link-btn"
                  onClick={handleResendOtp}
                  disabled={resendTimer > 0 || authLoading}
                >
                  {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}
                </button>
              </div>
              <button type="submit" className="mu-submit" disabled={authLoading || otp.length < 4}>
                {authLoading ? 'Verifying…' : 'Verify & Continue'}
              </button>
            </form>
          )}

          {step === 'profile' && (
            <form className="mu-form" onSubmit={handleCompleteSignup}>
              <input
                ref={nameInputRef}
                className="mu-input"
                type="text"
                autoComplete="name"
                placeholder="Your Full Name"
                value={name}
                onChange={e => setName(e.target.value)}
                required
              />
              <input
                className="mu-input"
                type="email"
                autoComplete="email"
                placeholder="Email Address (for order updates & coupon)"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
              <button type="submit" className="mu-submit" disabled={authLoading}>
                {authLoading ? 'Creating account…' : '✦ Unlock My 5% Reward'}
              </button>
            </form>
          )}

          {step === 'success' && (
            <div>
              <div className="mu-coupon-box">
                <span className="mu-coupon-code">{welcomeCode}</span>
                <button type="button" className="mu-copy-btn" onClick={handleCopyCoupon}>
                  {copiedCode ? 'Copied!' : 'Copy Code'}
                </button>
              </div>
              <button type="button" className="mu-submit" onClick={finishAuthAndClose}>
                Start Shopping
              </button>
            </div>
          )}

          {feedback && (
            <p className={`mu-feedback ${feedback.isError ? 'error' : 'success'}`}>
              {feedback.text}
            </p>
          )}

          <p className="mu-terms">
            By continuing, you agree to our{' '}
            <a href="/terms">Terms</a> &amp; <a href="/privacy">Privacy Policy</a>.
            Offer valid on first order only, one per number.
          </p>
        </div>
      </div>
    </>
  );
}
