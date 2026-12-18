import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
}

const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
);
const AUTHORIZED_ADMIN_EMAIL = 'roopaa28@gmail.com';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SANDBOX_GATEWAY_SECRET = process.env.RAZORPAY_KEY_SECRET || crypto.randomBytes(32).toString('hex');

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    existing.count += 1;
    return next();
  };
}

// --- Admin Security State (login logs + outbox + server-backed guest order ledger) ---
interface LoginActivityEntry {
  id: string;
  email: string;
  method: string;
  success: boolean;
  ip: string;
  timestamp: string;
}

const adminLoginLogs: LoginActivityEntry[] = [];

interface EmailOutboxEntry {
  id: string;
  to: string;
  subject: string;
  template: string;
  preview: string;
  status: 'sent_via_provider' | 'queued_in_sandbox';
  timestamp: string;
}

const emailOutbox: EmailOutboxEntry[] = [];

interface ServerOrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  shippingAddress: string;
  billingAddress: string;
  city: string;
  state: string;
  pincode: string;
  items: unknown[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  deliveryCharge: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  trackingNumber?: string;
  estimatedDelivery: string;
  createdAt: string;
  updatedAt: string;
}

interface ServerPaymentRecord {
  id: string;
  orderId: string;
  userId: string;
  amount: number;
  currency: string;
  method: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  status: string;
  createdAt: string;
}

const guestOrdersStore: ServerOrderRecord[] = [];
const guestPaymentsStore: ServerPaymentRecord[] = [];

function signAdminSession(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      role: 'admin',
      exp: Date.now() + 8 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSession(token: string): { email: string; role: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    if (String(parsed.email).toLowerCase() !== AUTHORIZED_ADMIN_EMAIL) return null;
    return { email: String(parsed.email), role: String(parsed.role) };
  } catch {
    return null;
  }
}

function requireAdminToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = token ? verifyAdminSession(token) : null;
  if (!verified) {
    return res.status(401).json({ error: 'Unauthorized admin session.' });
  }
  (req as Request & { adminUser?: { email: string; role: string } }).adminUser = verified;
  return next();
}

function sanitizeText(val: unknown, max = 300): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[<>]/g, '').trim().slice(0, max);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw body capture for webhook signature validation
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aaradhya-heritage-jewels' });
  });

  // Safe Firebase Auth project diagnostics (no secrets exposed)
  app.get('/api/auth/diagnostics', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    let identityToolkitReachable = false;
    let emailPasswordEnabled = true;
    let providerErrorCode: string | null = null;

    try {
      const lookupResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: 'probe' }),
        }
      );
      identityToolkitReachable = lookupResp.status === 200 || lookupResp.status === 400;

      const pwdResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'probe@example.com', password: 'probe', returnSecureToken: true }),
        }
      );
      const pwdJson = (await pwdResp.json().catch(() => null)) as { error?: { message?: string } } | null;
      const pwdErrMsg = pwdJson?.error?.message || '';
      if (pwdErrMsg.includes('OPERATION_NOT_ALLOWED') || pwdErrMsg.includes('PASSWORD_LOGIN_DISABLED')) {
        emailPasswordEnabled = false;
        providerErrorCode = pwdErrMsg;
      } else {
        const signUpResp = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'probe@example.com', password: 'probe', returnSecureToken: true }),
          }
        );
        const signUpJson = (await signUpResp.json().catch(() => null)) as { error?: { message?: string } } | null;
        const signUpErrMsg = signUpJson?.error?.message || '';
        if (signUpErrMsg.includes('OPERATION_NOT_ALLOWED')) {
          emailPasswordEnabled = false;
          providerErrorCode = signUpErrMsg;
        }
      }
    } catch {
      identityToolkitReachable = false;
    }

    res.json({
      identityToolkitReachable,
      emailPasswordEnabled,
      providerErrorCode,
      authDomain: firebaseConfig.authDomain,
      projectId: firebaseConfig.projectId,
      authorizedAdminEmail: AUTHORIZED_ADMIN_EMAIL,
    });
  });

  // --- Payment Gateway (Razorpay) Endpoints ---
  app.get('/api/payments/config', (_req, res) => {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const hasLiveOrTestKeys = Boolean(keyId && process.env.RAZORPAY_KEY_SECRET);
    res.json({
      gateway: 'Razorpay',
      mode: hasLiveOrTestKeys ? 'razorpay_configured' : 'razorpay_sandbox_demo',
      keyId: hasLiveOrTestKeys ? keyId : 'rzp_test_aaradhya_sandbox',
      supportedMethods: [
        'Credit Card',
        'Debit Card',
        'Net Banking',
        'UPI',
        'Google Pay',
        'PhonePe',
        'Paytm',
        'Cash on Delivery (COD)',
      ],
    });
  });

  app.post('/api/payments/create-order', rateLimit(30, 60_000), async (req, res) => {
    try {
      const amountInr = Number(req.body?.amountInr);
      const orderNumber = sanitizeText(req.body?.orderNumber, 40);
      const method = sanitizeText(req.body?.method, 40);

      if (!Number.isFinite(amountInr) || amountInr <= 0 || !orderNumber || !method) {
        return res.status(400).json({ error: 'Invalid payment order payload.' });
      }

      const amountPaise = Math.round(amountInr * 100);
      const rzpKey = process.env.RAZORPAY_KEY_ID;
      const rzpSecret = process.env.RAZORPAY_KEY_SECRET;

      if (rzpKey && rzpSecret) {
        const auth = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
        const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: orderNumber,
            notes: { method },
          }),
        });

        if (!rzpResponse.ok) {
          const errText = await rzpResponse.text();
          return res.status(502).json({ error: `Payment gateway order creation failed: ${errText.slice(0, 180)}` });
        }

        const rzpOrder = (await rzpResponse.json()) as { id: string; amount: number; currency: string };
        return res.json({
          mode: 'razorpay_configured',
          gatewayOrderId: rzpOrder.id,
          amountPaise: rzpOrder.amount,
          currency: rzpOrder.currency,
          keyId: rzpKey,
        });
      }

      // Cryptographically signed sandbox order when Razorpay keys are not yet configured
      const gatewayOrderId = `order_rzp_${crypto.randomBytes(8).toString('hex')}`;
      return res.json({
        mode: 'razorpay_sandbox_demo',
        gatewayOrderId,
        amountPaise,
        currency: 'INR',
        keyId: 'rzp_test_aaradhya_sandbox',
      });
    } catch (error) {
      return res.status(500).json({ error: error instanceof Error ? error.message : 'Payment creation error' });
    }
  });

  app.post('/api/payments/sandbox-authorize', rateLimit(30, 60_000), (req, res) => {
    const gatewayOrderId = sanitizeText(req.body?.gatewayOrderId, 80);
    if (!gatewayOrderId.startsWith('order_rzp_')) {
      return res.status(400).json({ error: 'Invalid sandbox gateway order ID.' });
    }
    const gatewayPaymentId = `pay_rzp_${crypto.randomBytes(8).toString('hex')}`;
    const signature = crypto
      .createHmac('sha256', SANDBOX_GATEWAY_SECRET)
      .update(`${gatewayOrderId}|${gatewayPaymentId}`)
      .digest('hex');

    return res.json({
      razorpay_order_id: gatewayOrderId,
      razorpay_payment_id: gatewayPaymentId,
      razorpay_signature: signature,
    });
  });

  app.post('/api/payments/verify', rateLimit(30, 60_000), (req, res) => {
    const razorpayOrderId = sanitizeText(req.body?.razorpay_order_id, 120);
    const razorpayPaymentId = sanitizeText(req.body?.razorpay_payment_id, 120);
    const razorpaySignature = sanitizeText(req.body?.razorpay_signature, 200);

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ error: 'Missing gateway verification parameters.' });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET || SANDBOX_GATEWAY_SECRET;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature, 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');

    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
    }

    return res.json({
      verified: true,
      gatewayOrderId: razorpayOrderId,
      gatewayPaymentId: razorpayPaymentId,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.post('/api/payments/webhook', (req, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

    if (!webhookSecret) {
      return res.status(200).json({ received: true, mode: 'webhook_secret_not_configured' });
    }
    if (!rawBody || !signature) {
      return res.status(400).json({ error: 'Invalid webhook request.' });
    }

    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    return res.json({ received: true, event: req.body?.event || 'payment.captured' });
  });

  // --- Transactional Email Notification Service ---
  const VALID_TEMPLATES = new Set([
    'registration_verification',
    'order_confirmation',
    'payment_confirmation',
    'order_status_update',
    'shipping_update',
    'delivery_confirmation',
    'cancellation_confirmation',
    'return_update',
    'exchange_update',
    'refund_update',
    'support_reply',
  ]);

  app.post('/api/emails/send', rateLimit(40, 60_000), async (req, res) => {
    try {
      const to = sanitizeText(req.body?.to, 180);
      const subject = sanitizeText(req.body?.subject, 200);
      const template = sanitizeText(req.body?.template, 60);
      const htmlBody = typeof req.body?.html === 'string' ? req.body.html.slice(0, 8000) : '';
      const textPreview = sanitizeText(req.body?.preview || subject, 220);

      if (!to || !to.includes('@') || !subject || !VALID_TEMPLATES.has(template)) {
        return res.status(400).json({ error: 'Invalid email notification parameters.' });
      }

      const resendKey = process.env.RESEND_API_KEY;
      const fromAddress = process.env.EMAIL_FROM || 'AARADHYA Heritage Jewels <concierge@aaradhyajewels.in>';
      let status: 'sent_via_provider' | 'queued_in_sandbox' = 'queued_in_sandbox';

      if (resendKey) {
        const providerResp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [to],
            subject,
            html: htmlBody || `<p>${textPreview}</p>`,
          }),
        });
        if (providerResp.ok) {
          status = 'sent_via_provider';
        }
      }

      const entry: EmailOutboxEntry = {
        id: `mail_${crypto.randomBytes(6).toString('hex')}`,
        to,
        subject,
        template,
        preview: textPreview,
        status,
        timestamp: new Date().toISOString(),
      };
      emailOutbox.unshift(entry);
      if (emailOutbox.length > 200) emailOutbox.length = 200;

      return res.json({ ok: true, id: entry.id, status });
    } catch (error) {
      return res.status(500).json({ error: error instanceof Error ? error.message : 'Email dispatch error' });
    }
  });

  app.get('/api/emails/outbox', requireAdminToken, (_req, res) => {
    res.json({ emails: emailOutbox });
  });

  // --- Guest Storefront Order & Payment Ledger ---
  app.post('/api/orders', rateLimit(30, 60_000), (req, res) => {
    try {
      const order = req.body?.order;
      const payment = req.body?.payment;
      if (!order || !order.orderNumber || !order.customerName || !order.customerEmail || !Array.isArray(order.items) || order.items.length === 0) {
        return res.status(400).json({ error: 'Invalid order submission payload.' });
      }
      const orderId = `ord_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const paymentId = `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const now = new Date().toISOString();

      const savedOrder: ServerOrderRecord = {
        ...order,
        id: orderId,
        userId: sanitizeText(order.userId || 'guest', 80) || 'guest',
        customerName: sanitizeText(order.customerName, 120),
        customerEmail: sanitizeText(order.customerEmail, 180),
        customerMobile: sanitizeText(order.customerMobile, 24),
        shippingAddress: sanitizeText(order.shippingAddress, 400),
        billingAddress: sanitizeText(order.billingAddress || order.shippingAddress, 400),
        city: sanitizeText(order.city, 80),
        state: sanitizeText(order.state, 80),
        pincode: sanitizeText(order.pincode, 12),
        createdAt: order.createdAt || now,
        updatedAt: now,
      };
      guestOrdersStore.unshift(savedOrder);
      if (guestOrdersStore.length > 500) guestOrdersStore.length = 500;

      if (payment) {
        const savedPayment: ServerPaymentRecord = {
          ...payment,
          id: paymentId,
          orderId,
          userId: savedOrder.userId,
          createdAt: payment.createdAt || now,
        };
        guestPaymentsStore.unshift(savedPayment);
        if (guestPaymentsStore.length > 500) guestPaymentsStore.length = 500;
      }

      return res.json({ ok: true, order: savedOrder });
    } catch (error) {
      return res.status(500).json({ error: error instanceof Error ? error.message : 'Order creation error' });
    }
  });

  app.get('/api/admin/orders', requireAdminToken, (_req, res) => {
    res.json({ orders: guestOrdersStore, payments: guestPaymentsStore });
  });

  app.patch('/api/admin/orders/:id/status', requireAdminToken, (req, res) => {
    const id = sanitizeText(req.params.id, 128);
    const nextStatus = sanitizeText(req.body?.orderStatus, 60);
    const nextPaymentStatus = sanitizeText(req.body?.paymentStatus, 60);
    const target = guestOrdersStore.find((o) => o.id === id);
    if (!target) {
      return res.status(404).json({ error: 'Order not found in server ledger.' });
    }
    if (nextStatus) target.orderStatus = nextStatus;
    if (nextPaymentStatus) {
      target.paymentStatus = nextPaymentStatus;
      const pay = guestPaymentsStore.find((p) => p.orderId === id);
      if (pay) {
        pay.status =
          nextPaymentStatus === 'Paid'
            ? 'Verified'
            : nextPaymentStatus === 'COD Pending'
              ? 'COD Pending'
              : nextPaymentStatus;
      }
    }
    target.updatedAt = new Date().toISOString();
    return res.json({ ok: true, order: target });
  });

  // --- Single-Admin Firebase Token Verification ---
  app.post('/api/admin/auth/firebase-exchange', rateLimit(20, 60_000), async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const idToken =
        typeof req.body?.idToken === 'string' && req.body.idToken.trim().length > 0
          ? req.body.idToken.trim()
          : bearerToken;

      if (!idToken) {
        return res.status(401).json({ error: 'Missing Firebase ID token for admin verification.' });
      }

      const lookupResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );

      if (!lookupResp.ok) {
        return res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
      }

      const lookupData = (await lookupResp.json()) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          customAttributes?: string;
        }>;
      };

      const verifiedUser = lookupData.users?.[0];
      const verifiedUid = verifiedUser?.localId || '';
      const verifiedEmail = (verifiedUser?.email || '').toLowerCase();

      if (!verifiedUid || !verifiedEmail) {
        return res.status(401).json({ error: 'Unable to verify Firebase user identity.' });
      }

      const requestedUid = sanitizeText(req.body?.uid, 128);
      if (requestedUid && requestedUid !== verifiedUid) {
        return res.status(403).json({ error: 'Token identity mismatch.' });
      }

      let customClaims: Record<string, unknown> = {};
      if (typeof verifiedUser?.customAttributes === 'string' && verifiedUser.customAttributes.trim()) {
        try {
          customClaims = JSON.parse(verifiedUser.customAttributes) as Record<string, unknown>;
        } catch {
          customClaims = {};
        }
      }

      const hasAdminClaim = customClaims.role === 'admin' || customClaims.admin === true;
      const isAuthorizedEmail = verifiedEmail === AUTHORIZED_ADMIN_EMAIL;
      const isAuthorizedAdmin = isAuthorizedEmail || (hasAdminClaim && isAuthorizedEmail);

      adminLoginLogs.unshift({
        id: `log_${crypto.randomBytes(5).toString('hex')}`,
        email: verifiedEmail,
        method: hasAdminClaim ? 'firebase_custom_claim_admin' : 'firebase_verified_admin',
        success: isAuthorizedAdmin,
        ip: req.ip || 'unknown',
        timestamp: new Date().toISOString(),
      });
      if (adminLoginLogs.length > 100) adminLoginLogs.length = 100;

      if (!isAuthorizedAdmin) {
        return res.status(403).json({
          error: `Unauthorized: ${verifiedEmail} is a Customer account and does not have Administrator privileges. Only ${AUTHORIZED_ADMIN_EMAIL} is authorized for the Admin Dashboard.`,
        });
      }

      const token = signAdminSession(verifiedEmail);
      return res.json({
        ok: true,
        token,
        email: verifiedEmail,
        uid: verifiedUid,
        role: 'admin',
        hasAdminClaim,
      });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Admin verification error',
      });
    }
  });

  app.get('/api/admin/auth/verify', requireAdminToken, (req, res) => {
    const adminUser = (req as Request & { adminUser?: { email: string; role: string } }).adminUser;
    res.json({ ok: true, email: adminUser?.email || '', role: adminUser?.role || 'admin' });
  });

  app.get('/api/admin/login-logs', requireAdminToken, (_req, res) => {
    res.json({ logs: adminLoginLogs });
  });

  // --- Vite / Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AARADHYA Heritage Jewels server listening on port ${PORT}`);
  });
}

startServer();
