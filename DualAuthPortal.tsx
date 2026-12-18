import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import {
  AUTHORIZED_ADMIN_EMAIL,
  auth,
  ensureAuthPersistence,
  mapFirebaseAuthError,
} from '../firebase';
import {
  ensureAdminRoleDocument,
  sendTransactionalEmail,
  upsertUserProfile,
} from '../services/firestoreService';

export type CustomerAuthMode = 'login' | 'register';

interface AuthDiagnostics {
  identityToolkitReachable: boolean;
  emailPasswordEnabled: boolean;
  authDomain?: string;
  projectId?: string;
  authorizedAdminEmail?: string;
}

interface DualAuthPortalProps {
  initialCustomerMode?: CustomerAuthMode;
  focusPanel?: 'customer' | 'admin';
  onCustomerAuthenticated: () => Promise<void>;
  onAdminAuthenticated: (params: { bearerToken: string; email: string; uid: string }) => void;
  onBackToStorefront: () => void;
}

export const DualAuthPortal: React.FC<DualAuthPortalProps> = ({
  initialCustomerMode = 'login',
  focusPanel = 'customer',
  onCustomerAuthenticated,
  onAdminAuthenticated,
  onBackToStorefront,
}) => {
  // Live Firebase Diagnostics
  const [diagnostics, setDiagnostics] = useState<AuthDiagnostics | null>(null);

  // Customer Card State
  const [customerMode, setCustomerMode] = useState<CustomerAuthMode>(initialCustomerMode);
  const [custName, setCustName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPassword, setCustPassword] = useState('');
  const [custConfirmPassword, setCustConfirmPassword] = useState('');
  const [custLoading, setCustLoading] = useState(false);
  const [custResetting, setCustResetting] = useState(false);
  const [custError, setCustError] = useState<string | null>(null);
  const [custNotice, setCustNotice] = useState<string | null>(null);

  // Admin Card State
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminResetting, setAdminResetting] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  useEffect(() => {
    setCustomerMode(initialCustomerMode);
  }, [initialCustomerMode]);

  useEffect(() => {
    fetch('/api/auth/diagnostics')
      .then((r) => r.json())
      .then((d: AuthDiagnostics) => setDiagnostics(d))
      .catch(() => {});
  }, []);

  const handleCustomerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (custLoading || custResetting) return;
    setCustError(null);
    setCustNotice(null);

    const normalizedEmail = custEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setCustError('Please enter a valid email address.');
      return;
    }
    if (normalizedEmail === AUTHORIZED_ADMIN_EMAIL) {
      setCustError(
        'This email is reserved for Store Administration. Please sign in using the Admin Login card on the right.'
      );
      return;
    }
    if (custPassword.length < 6) {
      setCustError('Password must be at least 6 characters.');
      return;
    }

    setCustLoading(true);
    try {
      await ensureAuthPersistence();
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, custPassword);
      await upsertUserProfile(cred.user.uid, {
        fullName: cred.user.displayName || 'Valued Patron',
        email: cred.user.email || normalizedEmail,
        role: 'customer',
        emailVerified: cred.user.emailVerified,
      });
      await onCustomerAuthenticated();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setCustError(mapped.message);
    } finally {
      setCustLoading(false);
    }
  };

  const handleCustomerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (custLoading || custResetting) return;
    setCustError(null);
    setCustNotice(null);

    const cleanName = custName.trim();
    const normalizedEmail = custEmail.trim().toLowerCase();

    if (cleanName.length < 2) {
      setCustError('Please enter your full name.');
      return;
    }
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setCustError('Please enter a valid email address.');
      return;
    }
    if (normalizedEmail === AUTHORIZED_ADMIN_EMAIL) {
      setCustError('This email belongs to the store administrator and cannot register as a customer.');
      return;
    }
    if (custPassword.length < 6) {
      setCustError('Password must be at least 6 characters.');
      return;
    }
    if (custPassword !== custConfirmPassword) {
      setCustError('Passwords do not match.');
      return;
    }

    setCustLoading(true);
    try {
      await ensureAuthPersistence();
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, custPassword);
      await updateProfile(cred.user, { displayName: cleanName });
      await upsertUserProfile(cred.user.uid, {
        fullName: cleanName,
        email: normalizedEmail,
        role: 'customer',
        emailVerified: cred.user.emailVerified,
      });
      await sendTransactionalEmail({
        to: normalizedEmail,
        subject: 'Welcome to AARADHYA – South Indian Heritage Jewels',
        template: 'registration_verification',
        preview: `Namaskaram ${cleanName}, your AARADHYA patron account has been created.`,
      });
      await onCustomerAuthenticated();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setCustError(mapped.message);
    } finally {
      setCustLoading(false);
    }
  };

  const handleCustomerForgotPassword = async () => {
    if (custLoading || custResetting) return;
    setCustError(null);
    setCustNotice(null);

    const normalizedEmail = custEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setCustError('Enter your registered email address above, then click "Forgot Password?".');
      return;
    }

    setCustResetting(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      setCustNotice(
        `Password reset email sent to ${normalizedEmail}. Please check your inbox and spam folder.`
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setCustError(mapped.message);
    } finally {
      setCustResetting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminLoading || adminResetting) return;
    setAdminError(null);
    setAdminNotice(null);

    const normalizedEmail = adminEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setAdminError('Please enter your administrator email address.');
      return;
    }
    if (adminPassword.length < 6) {
      setAdminError('Please enter your administrator password (minimum 6 characters).');
      return;
    }

    setAdminLoading(true);
    try {
      await ensureAuthPersistence();
      // Authenticate credentials through Firebase Authentication first
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, adminPassword);
      const idToken = await cred.user.getIdToken(true);

      // Verify authorized admin identity and custom claims on the backend server
      const resp = await fetch('/api/admin/auth/firebase-exchange', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          idToken,
          uid: cred.user.uid,
        }),
      });
      const data = await resp.json();

      if (!resp.ok || !data.token) {
        await signOut(auth);
        throw new Error(
          data.error ||
            'Unauthorized: This Firebase account does not have Administrator privileges.'
        );
      }

      // Sync canonical single-admin role record in Firestore (/admins/{uid})
      await ensureAdminRoleDocument(
        cred.user.uid,
        data.email || cred.user.email || AUTHORIZED_ADMIN_EMAIL,
        cred.user.displayName
      );

      onAdminAuthenticated({
        bearerToken: data.token,
        email: data.email || cred.user.email || AUTHORIZED_ADMIN_EMAIL,
        uid: cred.user.uid,
      });
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAdminError(mapped.message);
    } finally {
      setAdminLoading(false);
    }
  };

  const handleAdminForgotPassword = async () => {
    if (adminLoading || adminResetting) return;
    setAdminError(null);
    setAdminNotice(null);

    const normalizedEmail = adminEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setAdminError(`Enter ${AUTHORIZED_ADMIN_EMAIL} in Admin Email above, then click "Forgot Password?".`);
      return;
    }
    if (normalizedEmail !== AUTHORIZED_ADMIN_EMAIL) {
      setAdminError(`Admin password reset is restricted to ${AUTHORIZED_ADMIN_EMAIL}.`);
      return;
    }

    setAdminResetting(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      setAdminNotice(
        `Password reset email sent to ${normalizedEmail}. Check your inbox and spam folder.`
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAdminError(mapped.message);
    } finally {
      setAdminResetting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] bg-[#0B0908] text-[#FAF5EA] py-10 px-4 md:px-8">
      <div className="max-w-[1180px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2B221B] pb-5">
          <div>
            <button
              type="button"
              onClick={onBackToStorefront}
              className="text-xs text-[#C8B9A6] hover:text-[#E6C27A] flex items-center gap-1.5 mb-2 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Storefront
            </button>
            <p className="text-xs uppercase tracking-[0.22em] text-[#C99E46]">
              AARADHYA – South Indian Heritage Jewels
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#FAF5EA] mt-1">
              Sign In & Account Access
            </h1>
          </div>
          <div className="text-xs text-[#A89680] max-w-sm">
            Separate secure authentication portals for Store Patrons (Customers) and Authorized
            Administration.
          </div>
        </div>

        {/* Live Firebase Console Diagnostics Alert when Email/Password is disabled */}
        {diagnostics && !diagnostics.emailPasswordEnabled && (
          <div className="bg-[#291B0C] border border-[#C99E46] p-4 text-xs text-[#FAF5EA] flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#E6C27A] shrink-0 mt-0.5" />
            <div className="space-y-1 leading-relaxed">
              <p className="font-semibold text-[#E6C27A]">
                Firebase Setup Required: Email/Password Sign-In Is Disabled
              </p>
              <p className="text-[#E9DEC9]">
                Project <strong className="font-mono">{diagnostics.projectId}</strong> currently has{' '}
                <strong className="font-mono">PASSWORD_LOGIN_DISABLED</strong>. In Firebase Console,
                open <strong>Authentication → Sign-in method</strong> and enable{' '}
                <strong>Email/Password</strong>, then ensure{' '}
                <strong className="font-mono">{AUTHORIZED_ADMIN_EMAIL}</strong> is added under{' '}
                <strong>Authentication → Users</strong>.
              </p>
            </div>
          </div>
        )}

        {/* TWO SEPARATE LOGIN CARDS: CUSTOMER & ADMIN */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {/* CARD 1: CUSTOMER LOGIN & REGISTRATION */}
          <section
            aria-label="Customer Authentication"
            className={`bg-[#14100E] border p-6 md:p-8 space-y-6 ${
              focusPanel === 'customer' ? 'border-[#C99E46]/70' : 'border-[#2B221B]'
            }`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#2B221B] pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#C99E46] mb-1">
                  Patron Portal
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#FAF5EA] flex items-center gap-2">
                  <User className="w-5 h-5 text-[#E6C27A]" />
                  Customer Login
                </h2>
              </div>
              <div className="flex border border-[#3E3127] bg-[#0B0908] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setCustomerMode('login');
                    setCustError(null);
                    setCustNotice(null);
                  }}
                  className={`px-3 py-1.5 font-medium transition-colors ${
                    customerMode === 'login'
                      ? 'bg-[#C99E46] text-[#0B0908]'
                      : 'text-[#C8B9A6] hover:text-[#FAF5EA]'
                  }`}
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomerMode('register');
                    setCustError(null);
                    setCustNotice(null);
                  }}
                  className={`px-3 py-1.5 font-medium transition-colors ${
                    customerMode === 'register'
                      ? 'bg-[#C99E46] text-[#0B0908]'
                      : 'text-[#C8B9A6] hover:text-[#FAF5EA]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            </div>

            {custError && (
              <div className="p-3.5 bg-[#311315] border border-[#9E4247] text-[#FFD9D9] text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{custError}</span>
              </div>
            )}

            {custNotice && (
              <div className="p-3.5 bg-[#12261A] border border-[#3E7B52] text-[#D7F5E0] text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{custNotice}</span>
              </div>
            )}

            {customerMode === 'login' ? (
              <form onSubmit={handleCustomerLogin} className="space-y-4">
                <div>
                  <label htmlFor="customer-login-email" className="block text-xs text-[#D6C8B8] mb-1.5">
                    Customer Email
                  </label>
                  <input
                    id="customer-login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                  />
                </div>

                <div>
                  <label htmlFor="customer-login-password" className="block text-xs text-[#D6C8B8] mb-1.5">
                    Password
                  </label>
                  <input
                    id="customer-login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={custPassword}
                    onChange={(e) => setCustPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                  />
                  <div className="mt-1.5">
                    <button
                      type="button"
                      disabled={custLoading || custResetting}
                      onClick={handleCustomerForgotPassword}
                      className="text-[11px] text-[#A89885] hover:text-[#E6C27A] transition-colors disabled:opacity-50"
                    >
                      {custResetting ? 'Sending reset link...' : 'Forgot Password?'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={custLoading || custResetting}
                  className="w-full py-3 px-4 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                >
                  <User className="w-4 h-4" />
                  {custLoading ? 'Signing In...' : 'Customer Sign In'}
                </button>

                <p className="text-xs text-[#A89680] text-center pt-1">
                  New to AARADHYA?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerMode('register');
                      setCustError(null);
                      setCustNotice(null);
                    }}
                    className="text-[#E6C27A] underline underline-offset-4 hover:text-white"
                  >
                    Create a Customer Account
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleCustomerRegister} className="space-y-4">
                <div>
                  <label htmlFor="customer-reg-name" className="block text-xs text-[#D6C8B8] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="customer-reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="Ananya Subramanian"
                    className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                  />
                </div>

                <div>
                  <label htmlFor="customer-reg-email" className="block text-xs text-[#D6C8B8] mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="customer-reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="customer-reg-password" className="block text-xs text-[#D6C8B8] mb-1.5">
                      Password
                    </label>
                    <input
                      id="customer-reg-password"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={custPassword}
                      onChange={(e) => setCustPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                    />
                  </div>
                  <div>
                    <label htmlFor="customer-reg-confirm" className="block text-xs text-[#D6C8B8] mb-1.5">
                      Confirm Password
                    </label>
                    <input
                      id="customer-reg-confirm"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={custConfirmPassword}
                      onChange={(e) => setCustConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={custLoading}
                  className="w-full py-3 px-4 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  {custLoading ? 'Creating Account...' : 'Register Customer Account'}
                </button>

                <p className="text-xs text-[#A89680] text-center pt-1">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerMode('login');
                      setCustError(null);
                    }}
                    className="text-[#E6C27A] underline underline-offset-4 hover:text-white"
                  >
                    Customer Sign In
                  </button>
                </p>
              </form>
            )}
          </section>

          {/* CARD 2: ADMIN LOGIN */}
          <section
            aria-label="Admin Authentication"
            className={`bg-[#14100E] border p-6 md:p-8 space-y-6 ${
              focusPanel === 'admin' ? 'border-[#C99E46]' : 'border-[#2B221B]'
            }`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#2B221B] pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#C99E46] mb-1">
                  Atelier Administration
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#FAF5EA] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#E6C27A]" />
                  Admin Login
                </h2>
              </div>
              <span className="text-[10px] uppercase tracking-[0.18em] px-2.5 py-1 border border-[#C99E46]/40 text-[#E6C27A]">
                Role Verified
              </span>
            </div>

            <p className="text-xs text-[#A89680] leading-relaxed">
              Sign in with your authorized Firebase Administrator credentials (
              <span className="font-mono text-[#E6C27A]">{AUTHORIZED_ADMIN_EMAIL}</span>) to manage
              products, categories, inventory, orders, and storefront content.
            </p>

            {adminError && (
              <div className="p-3.5 bg-[#311315] border border-[#9E4247] text-[#FFD9D9] text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{adminError}</span>
              </div>
            )}

            {adminNotice && (
              <div className="p-3.5 bg-[#12261A] border border-[#3E7B52] text-[#D7F5E0] text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{adminNotice}</span>
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-email-input" className="block text-xs text-[#D6C8B8] mb-1.5">
                  Admin Email
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  required
                  autoComplete="username"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder={AUTHORIZED_ADMIN_EMAIL}
                  className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                />
              </div>

              <div>
                <label htmlFor="admin-password-input" className="block text-xs text-[#D6C8B8] mb-1.5">
                  Admin Password
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full px-3.5 py-2.5 bg-[#0B0908] border border-[#3B2E24] text-sm text-[#FAF5EA] placeholder-[#6B5D4F] focus:outline-none focus:border-[#C99E46]"
                />
                <div className="mt-1.5">
                  <button
                    type="button"
                    disabled={adminLoading || adminResetting}
                    onClick={handleAdminForgotPassword}
                    className="text-[11px] text-[#A89885] hover:text-[#E6C27A] transition-colors disabled:opacity-50"
                  >
                    {adminResetting ? 'Sending reset link...' : 'Forgot Password?'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={adminLoading || adminResetting}
                className="w-full py-3 px-4 border border-[#C99E46] bg-[#1D1610] text-[#E6C27A] text-sm font-semibold hover:bg-[#C99E46] hover:text-[#0B0908] flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                <Lock className="w-4 h-4" />
                {adminLoading ? 'Verifying Administrator Role...' : 'Admin Sign In'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
