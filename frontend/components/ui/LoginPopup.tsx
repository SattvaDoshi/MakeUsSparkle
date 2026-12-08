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

type Step = 'phone' | 'otp' | 'profile' | 'success' | 'emailLogin';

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
  const [password, setPassword] = useState('');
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

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setAuthLoading(true);
    setFeedback(null);
    try {
      const result = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (result.token) await signIn(result.token, result.user ?? null);
      trackLogin(result.user ?? { email: email.trim() });
      finishAuthAndClose();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Invalid email or password.', isError: true });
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
    emailLogin: {
      title: 'Sign In with Email',
      sub: 'Use your registered email and password.',
    },
  };

  return (
    <>
      <style>{`
        .mu-backdrop {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: rgba(40, 70, 30, 0.55);
          backdrop-filter: blur(5px);
          -webkit-backdrop-filter: blur(5px);
          display: flex;
          align-items: flex-end;
          justify-content: center;
          animation: muFadeIn 0.25s ease;
        }
        @keyframes muFadeIn { from { opacity: 0 } to { opacity: 1 } }

        .mu-sheet {
          background: #c8dfc0;
          width: 100%;
          max-width: 460px;
          border-radius: 24px 24px 0 0;
          padding: 2rem 1.75rem 2.35rem;
          position: relative;
          animation: muSlideUp 0.35s cubic-bezier(0.32, 0.72, 0, 1);
          max-height: 92dvh;
          overflow-y: auto;
          scrollbar-width: none;
        }
        .mu-sheet::-webkit-scrollbar { display: none; }
        @keyframes muSlideUp {
          from { transform: translateY(60px); opacity: 0; }
          to   { transform: translateY(0);    opacity: 1; }
        }

        .mu-handle {
          width: 36px;
          height: 4px;
          background: rgba(90, 110, 80, 0.25);
          border-radius: 2px;
          margin: 0 auto 1.4rem;
        }

        .mu-close {
          position: absolute;
          top: 1.1rem;
          right: 1.1rem;
          background: rgba(255, 255, 255, 0.5);
          border: 1px solid rgba(90, 110, 80, 0.2);
          color: #4a6040;
          width: 30px;
          height: 30px;
          border-radius: 50%;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1rem;
          transition: background 0.2s;
        }
        @media(hover:hover){.mu-close:hover{ background: rgba(255, 255, 255, 0.8); }}

        .mu-brand { text-align: center; margin-bottom: 1rem; }
        .mu-brand-name {
          font-family: Georgia, 'Times New Roman', serif;
          font-size: 1.35rem;
          font-weight: 700;
          color: #2e4a28;
          letter-spacing: 0.03em;
        }
        .mu-brand-name span { color: #7a9c6a; font-size: 1rem; }

        .mu-title {
          font-family: Georgia, 'Times New Roman', serif;
          font-size: clamp(1.15rem, 4.5vw, 1.42rem);
          font-weight: 700;
          color: #1e3a18;
          text-align: center;
          margin: 0 0 0.35rem;
          line-height: 1.2;
        }
        .mu-sub {
          font-size: 0.8rem;
          color: #4a6040;
          text-align: center;
          margin: 0 0 1.35rem;
          line-height: 1.5;
        }

        .mu-form { display: flex; flex-direction: column; gap: 0.7rem; }

        .mu-input {
          width: 100%;
          background: rgba(255, 255, 255, 0.65);
          border: 1px solid rgba(90, 120, 70, 0.24);
          border-radius: 12px;
          color: #2e4a28;
          font-size: 0.9rem;
          padding: 0.78rem 1rem;
          outline: none;
          transition: border-color 0.2s, background 0.2s;
          font-family: Georgia, serif;
          box-sizing: border-box;
          -webkit-appearance: none;
        }
        .mu-input::placeholder { color: rgba(60, 90, 40, 0.42); }
        .mu-input:focus {
          border-color: rgba(62, 107, 48, 0.7);
          background: rgba(255, 255, 255, 0.88);
        }

        .mu-otp-input {
          text-align: center;
          font-size: 1.5rem;
          font-weight: 700;
          letter-spacing: 0.55em;
          padding-left: 1.45rem;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }

        .mu-phone-row {
          display: flex;
          align-items: center;
          background: rgba(255, 255, 255, 0.65);
          border: 1px solid rgba(90, 120, 70, 0.24);
          border-radius: 12px;
          overflow: hidden;
          transition: border-color 0.2s, background 0.2s;
        }
        .mu-phone-row:focus-within {
          border-color: rgba(62, 107, 48, 0.7);
          background: rgba(255, 255, 255, 0.88);
        }
        .mu-phone-flag {
          padding: 0 0.75rem 0 0.95rem;
          font-size: 0.86rem;
          font-weight: 600;
          color: #3b5230;
          white-space: nowrap;
          border-right: 1px solid rgba(90, 120, 70, 0.18);
          align-self: stretch;
          display: flex;
          align-items: center;
          background: rgba(240, 248, 232, 0.5);
        }
        .mu-phone-input {
          flex: 1;
          background: transparent;
          border: none;
          color: #2e4a28;
          font-size: 0.95rem;
          letter-spacing: 0.04em;
          padding: 0.78rem 0.95rem;
          outline: none;
          font-family: Georgia, serif;
        }
        .mu-phone-input::placeholder { color: rgba(60, 90, 40, 0.42); letter-spacing: normal; }

        .mu-otp-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.76rem;
          color: #4a6040;
          margin-top: 0.1rem;
        }
        .mu-link-btn {
          background: none;
          border: none;
          padding: 0;
          color: #2e5922;
          font-size: 0.76rem;
          font-weight: 600;
          text-decoration: underline;
          cursor: pointer;
          font-family: inherit;
        }
        .mu-link-btn:disabled { opacity: 0.45; cursor: not-allowed; text-decoration: none; }

        .mu-alt-row {
          text-align: center;
          margin-top: 0.85rem;
        }

        .mu-forgot {
          font-size: 0.74rem;
          color: #3e6b30;
          text-decoration: none;
          text-align: right;
          display: block;
          opacity: 0.9;
        }

        .mu-submit {
          width: 100%;
          background: #3e6b30;
          color: #f5eedb;
          border: none;
          border-radius: 14px;
          font-size: 0.9rem;
          font-weight: 700;
          letter-spacing: 0.04em;
          padding: 0.88rem;
          cursor: pointer;
          margin-top: 0.35rem;
          transition: opacity 0.2s, transform 0.15s;
          font-family: Georgia, serif;
        }
        @media(hover:hover){.mu-submit:hover:not(:disabled){ opacity: 0.9; transform: translateY(-1px); }}
        .mu-submit:disabled { opacity: 0.5; cursor: not-allowed; }

        .mu-coupon-box {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          background: rgba(255, 255, 255, 0.78);
          border: 1.5px dashed #3e6b30;
          border-radius: 14px;
          padding: 0.85rem 1rem;
          margin-bottom: 0.9rem;
        }
        .mu-coupon-code {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 1.05rem;
          font-weight: 700;
          color: #1e3a18;
          letter-spacing: 0.08em;
        }
        .mu-copy-btn {
          background: #3e6b30;
          color: #f5eedb;
          border: none;
          border-radius: 999px;
          padding: 0.42rem 0.9rem;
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
        .mu-feedback.success { color: #2e5922; }

        .mu-terms {
          font-size: 0.68rem;
          color: #4a6040;
          text-align: center;
          margin-top: 0.95rem;
          line-height: 1.5;
        }
        .mu-terms a { color: #3e6b30; text-decoration: underline; }

        @media (min-width: 640px) {
          .mu-backdrop { align-items: center; }
          .mu-sheet { border-radius: 24px; max-height: 90dvh; }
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

          <h2 className="mu-title">{headingByStep[step].title}</h2>
          <p className="mu-sub">{headingByStep[step].sub}</p>

          {step === 'phone' && (
            <>
              <form className="mu-form" onSubmit={handleSendOtp}>
                <div className="mu-phone-row">
                  <span className="mu-phone-flag">🇮🇳 +91</span>
                  <input
                    ref={phoneInputRef}
                    className="mu-phone-input"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="Enter 10-digit mobile number"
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
                  {authLoading ? 'Sending OTP…' : '✦ Send OTP'}
                </button>
              </form>
              <div className="mu-alt-row">
                <button
                  type="button"
                  className="mu-link-btn"
                  onClick={() => { setStep('emailLogin'); setFeedback(null); }}
                >
                  Sign in with Email &amp; Password
                </button>
              </div>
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

          {step === 'emailLogin' && (
            <>
              <form className="mu-form" onSubmit={handleEmailLogin}>
                <input
                  className="mu-input"
                  type="email"
                  autoComplete="email"
                  placeholder="Email Address"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
                <input
                  className="mu-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />
                <a href="/forgot-password" className="mu-forgot">Forgot password?</a>
                <button type="submit" className="mu-submit" disabled={authLoading}>
                  {authLoading ? 'Signing in…' : 'Sign In'}
                </button>
              </form>
              <div className="mu-alt-row">
                <button
                  type="button"
                  className="mu-link-btn"
                  onClick={() => { setStep('phone'); setFeedback(null); }}
                >
                  ← Back to Mobile OTP
                </button>
              </div>
            </>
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
