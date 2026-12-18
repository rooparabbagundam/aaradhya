import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Heart,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  CartItem,
  Coupon,
  Order,
  PaymentMethod,
  Product,
  StoreSetting,
  UserPrivateContact,
  UserProfile,
  WishlistItem,
} from '../types';
import { formatINR } from '../data/seedCatalog';
import {
  createGuestOrderOnServer,
  createOrderAndPayment,
  sendTransactionalEmail,
} from '../services/firestoreService';
import { JewelleryImage } from './JewelleryImage';

interface Props {
  mode: 'wishlist' | 'cart' | 'checkout';
  userProfile: UserProfile | null;
  privateContact: UserPrivateContact | null;
  products: Product[];
  wishlist: WishlistItem[];
  cartItems: CartItem[];
  appliedCouponCode: string;
  availableCoupons: Coupon[];
  storeSettings: StoreSetting;
  onRemoveWishlist: (item: WishlistItem) => void;
  onMoveWishlistToCart: (product: Product, item: WishlistItem) => void;
  onUpdateCartQty: (productId: string, selectedSize: string, delta: number) => void;
  onRemoveFromCart: (productId: string, selectedSize: string) => void;
  onApplyCouponCode: (code: string) => void;
  onOrderPlaced: (order: Order) => Promise<void> | void;
  onNavigateMode: (mode: 'wishlist' | 'cart' | 'checkout') => void;
  onGoToShop: () => void;
  onGoToOrders?: () => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Google Pay',
  'PhonePe',
  'Paytm',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Cash on Delivery (COD)',
];

export const WishlistCartCheckout: React.FC<Props> = ({
  mode,
  userProfile,
  privateContact,
  products,
  wishlist,
  cartItems,
  appliedCouponCode,
  availableCoupons,
  storeSettings,
  onRemoveWishlist,
  onMoveWishlistToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onApplyCouponCode,
  onOrderPlaced,
  onNavigateMode,
  onGoToShop,
  onGoToOrders,
}) => {
  const [couponInput, setCouponInput] = useState(appliedCouponCode || '');
  const [couponFeedback, setCouponFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Checkout Form
  const [name, setName] = useState(userProfile?.fullName || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [mobile, setMobile] = useState(privateContact?.mobile || '');
  const [shippingAddress, setShippingAddress] = useState(privateContact?.address || '');
  const [sameAsShipping, setSameAsShipping] = useState(true);
  const [billingAddress, setBillingAddress] = useState(privateContact?.address || '');
  const [city, setCity] = useState(privateContact?.city || 'Chennai');
  const [stateName, setStateName] = useState(privateContact?.state || 'Tamil Nadu');
  const [pincode, setPincode] = useState(privateContact?.pincode || '600004');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Razorpay Hosted / Secure Gateway Modal
  const [gatewayPrompt, setGatewayPrompt] = useState<{
    gatewayOrderId: string;
    orderNumber: string;
    amountInr: number;
    method: PaymentMethod;
  } | null>(null);
  const [gatewayMode, setGatewayMode] = useState<string>('razorpay_sandbox_demo');

  // Confirmed Order Receipt
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (userProfile) {
      setName((prev) => prev || userProfile.fullName);
      setEmail((prev) => prev || userProfile.email);
    }
    if (privateContact) {
      setMobile((prev) => prev || privateContact.mobile);
      setShippingAddress((prev) => prev || privateContact.address);
      if (privateContact.city) setCity(privateContact.city);
      if (privateContact.state) setStateName(privateContact.state);
      if (privateContact.pincode) setPincode(privateContact.pincode);
    }
  }, [userProfile, privateContact]);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((d) => {
        if (d?.mode) setGatewayMode(d.mode);
      })
      .catch(() => {});
  }, []);

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cartItems]
  );

  const validatedCoupon = useMemo(() => {
    if (!appliedCouponCode) return { coupon: null as Coupon | null, discount: 0, error: null as string | null };
    const codeUpper = appliedCouponCode.trim().toUpperCase();
    const c = availableCoupons.find((x) => x.code.toUpperCase() === codeUpper);
    if (!c) return { coupon: null, discount: 0, error: 'Coupon code not found.' };
    if (!c.active) return { coupon: null, discount: 0, error: 'This coupon is currently inactive.' };
    if (c.expiryDate < new Date().toISOString().slice(0, 10)) {
      return { coupon: null, discount: 0, error: 'This coupon has expired.' };
    }
    if (c.usedCount >= c.usageLimit) {
      return { coupon: null, discount: 0, error: 'This coupon has reached its usage limit.' };
    }
    if (c.ownerUserId && userProfile && c.ownerUserId !== userProfile.uid) {
      return { coupon: null, discount: 0, error: 'This reward coupon belongs to another account.' };
    }

    let eligibleAmount = subtotal;
    if (c.applicableCategory && c.applicableCategory !== 'All') {
      eligibleAmount = cartItems
        .filter((i) => i.categoryName === c.applicableCategory)
        .reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      if (eligibleAmount <= 0) {
        return {
          coupon: null,
          discount: 0,
          error: `Coupon applies only to ${c.applicableCategory} items.`,
        };
      }
    }

    if (subtotal < c.minPurchaseAmount) {
      return {
        coupon: null,
        discount: 0,
        error: `Minimum purchase of ${formatINR(c.minPurchaseAmount)} is required.`,
      };
    }

    let discount =
      c.discountType === 'percentage'
        ? Math.round((eligibleAmount * c.discountValue) / 100)
        : c.discountValue;
    if (c.maxDiscountAmount && c.maxDiscountAmount > 0) {
      discount = Math.min(discount, c.maxDiscountAmount);
    }
    discount = Math.min(discount, subtotal);
    return { coupon: c, discount, error: null };
  }, [appliedCouponCode, availableCoupons, subtotal, cartItems, userProfile]);

  const deliveryCharge =
    subtotal === 0 || subtotal >= storeSettings.freeDeliveryThreshold
      ? 0
      : storeSettings.standardDeliveryCharge;
  const finalTotal = Math.max(0, subtotal - validatedCoupon.discount + deliveryCharge);

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const found = availableCoupons.find((c) => c.code.toUpperCase() === code);
    if (!found) {
      setCouponFeedback({ type: 'err', text: `Coupon "${code}" is invalid or unavailable.` });
      return;
    }
    if (!found.active) {
      setCouponFeedback({ type: 'err', text: 'This coupon is currently deactivated.' });
      return;
    }
    if (found.expiryDate < new Date().toISOString().slice(0, 10)) {
      setCouponFeedback({ type: 'err', text: 'This coupon has expired.' });
      return;
    }
    if (found.usedCount >= found.usageLimit) {
      setCouponFeedback({ type: 'err', text: 'Usage limit exceeded for this coupon.' });
      return;
    }
    if (found.ownerUserId && userProfile && found.ownerUserId !== userProfile.uid) {
      setCouponFeedback({ type: 'err', text: 'This reward coupon is tied to another patron.' });
      return;
    }
    if (found.applicableCategory && found.applicableCategory !== 'All') {
      const hasMatch = cartItems.some((i) => i.categoryName === found.applicableCategory);
      if (!hasMatch) {
        setCouponFeedback({
          type: 'err',
          text: `Requires at least one item from "${found.applicableCategory}".`,
        });
        return;
      }
    }
    if (subtotal < found.minPurchaseAmount) {
      setCouponFeedback({
        type: 'err',
        text: `Minimum cart value of ${formatINR(found.minPurchaseAmount)} required.`,
      });
      return;
    }

    onApplyCouponCode(code);
    setCouponFeedback({ type: 'ok', text: `Coupon ${code} applied successfully!` });
  };

  const finalizeOrderCreation = async (params: {
    orderNumber: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    verifiedOnline: boolean;
  }) => {
    const now = new Date().toISOString();
    const estDate = new Date(Date.now() + 5 * 86400_000).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    const isCOD = paymentMethod === 'Cash on Delivery (COD)';
    if (!isCOD && !params.verifiedOnline) {
      throw new Error('Online payment cannot be confirmed without server-side gateway verification.');
    }

    const activeUid = userProfile?.uid || `guest_${Date.now().toString(36)}`;
    const orderPayload: Omit<Order, 'id'> = {
      orderNumber: params.orderNumber,
      userId: activeUid,
      customerName: name.trim(),
      customerEmail: email.trim(),
      customerMobile: mobile.trim(),
      shippingAddress: shippingAddress.trim(),
      billingAddress: (sameAsShipping ? shippingAddress : billingAddress).trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: pincode.trim(),
      items: cartItems.map((i) => ({ ...i })),
      subtotal,
      discountAmount: validatedCoupon.discount,
      ...(validatedCoupon.coupon ? { couponCode: validatedCoupon.coupon.code } : {}),
      deliveryCharge,
      totalAmount: finalTotal,
      paymentMethod,
      paymentStatus: isCOD ? 'COD Pending' : 'Paid',
      orderStatus: 'Order Placed',
      trackingNumber: `TRK-${params.orderNumber}`,
      estimatedDelivery: estDate,
      createdAt: now,
      updatedAt: now,
    };

    const paymentPayload = {
      orderId: 'pending',
      userId: activeUid,
      amount: finalTotal,
      currency: 'INR',
      method: paymentMethod,
      ...(params.gatewayOrderId ? { gatewayOrderId: params.gatewayOrderId } : {}),
      ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
      status: (isCOD ? 'COD Pending' : 'Verified') as 'COD Pending' | 'Verified',
      createdAt: now,
    };

    const savedOrder = userProfile
      ? await createOrderAndPayment({
          order: orderPayload,
          payment: paymentPayload,
          couponIdUsed: validatedCoupon.coupon?.ownerUserId !== undefined || validatedCoupon.coupon?.source === 'admin'
            ? validatedCoupon.coupon?.id
            : undefined,
        })
      : await createGuestOrderOnServer({
          order: orderPayload,
          payment: paymentPayload,
        });

    await onOrderPlaced(savedOrder);

    await sendTransactionalEmail({
      to: email.trim(),
      subject: `Order Confirmation ${savedOrder.orderNumber} — AARADHYA Heritage Jewels`,
      template: 'order_confirmation',
      preview: `Thank you ${name.trim()}. Your order ${savedOrder.orderNumber} for ${formatINR(finalTotal)} has been placed.`,
    });

    if (!isCOD) {
      await sendTransactionalEmail({
        to: email.trim(),
        subject: `Payment Verified for ${savedOrder.orderNumber}`,
        template: 'payment_confirmation',
        preview: `Payment of ${formatINR(finalTotal)} via ${paymentMethod} verified (${params.gatewayPaymentId}).`,
      });
    }

    setConfirmedOrder(savedOrder);
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (cartItems.length === 0) {
      setCheckoutError('Your shopping bag is empty.');
      return;
    }
    if (
      !name.trim() ||
      !email.trim() ||
      !mobile.trim() ||
      !shippingAddress.trim() ||
      !city.trim() ||
      !stateName.trim() ||
      !/^\d{6}$/.test(pincode.trim())
    ) {
      setCheckoutError('Please complete all shipping fields including a valid 6-digit pincode.');
      return;
    }

    setPlacingOrder(true);
    try {
      const orderNumber = `AAR-${Date.now().toString().slice(-6)}`;
      if (paymentMethod === 'Cash on Delivery (COD)') {
        await finalizeOrderCreation({ orderNumber, verifiedOnline: false });
      } else {
        const resp = await fetch('/api/payments/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amountInr: finalTotal,
            orderNumber,
            method: paymentMethod,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.gatewayOrderId) {
          throw new Error(data.error || 'Unable to initiate Razorpay payment.');
        }
        setGatewayPrompt({
          gatewayOrderId: data.gatewayOrderId,
          orderNumber,
          amountInr: finalTotal,
          method: paymentMethod,
        });
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleCompleteGatewayPayment = async () => {
    if (!gatewayPrompt) return;
    setPlacingOrder(true);
    setCheckoutError(null);
    try {
      const authResp = await fetch('/api/payments/sandbox-authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gatewayOrderId: gatewayPrompt.gatewayOrderId }),
      });
      const authData = await authResp.json();
      if (!authResp.ok) throw new Error(authData.error || 'Gateway authorization cancelled.');

      const verifyResp = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authData),
      });
      const verifyData = await verifyResp.json();
      if (!verifyResp.ok || !verifyData.verified) {
        throw new Error(verifyData.error || 'Server payment verification failed.');
      }

      const ordNum = gatewayPrompt.orderNumber;
      setGatewayPrompt(null);
      await finalizeOrderCreation({
        orderNumber: ordNum,
        gatewayOrderId: verifyData.gatewayOrderId,
        gatewayPaymentId: verifyData.gatewayPaymentId,
        verifiedOnline: true,
      });
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setPlacingOrder(false);
    }
  };

  // --- WISHLIST VIEW ---
  if (mode === 'wishlist') {
    const savedProducts = wishlist
      .map((w) => ({ item: w, product: products.find((p) => p.id === w.productId) }))
      .filter((x): x is { item: WishlistItem; product: Product } => Boolean(x.product));

    return (
      <div className="max-w-[1140px] mx-auto px-4 md:px-8 py-10 text-[#FAF5EA]">
        <div className="flex items-center justify-between mb-8">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
              Saved Heirlooms
            </p>
            <h1 className="text-3xl font-semibold text-[#FAF5EA]">
              My Wishlist ({savedProducts.length})
            </h1>
          </div>
          <button
            type="button"
            onClick={onGoToShop}
            className="px-4 py-2 border border-[#3E3127] bg-[#14100E] text-xs font-medium text-[#FAF5EA] hover:border-[#C99E46]"
          >
            Continue Browsing
          </button>
        </div>

        {savedProducts.length === 0 ? (
          <div className="bg-[#14100E] border border-[#2B221B] p-10 text-center">
            <Heart className="w-8 h-8 text-[#C99E46] mx-auto mb-3" />
            <p className="text-base text-[#FAF5EA] mb-2">Your wishlist is currently empty.</p>
            <p className="text-xs text-[#A89680] mb-5">
              Save Temple Harams, Jhumkas, Vaddanams, or Bridal Sets as you explore.
            </p>
            <button
              type="button"
              onClick={onGoToShop}
              className="px-5 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold"
            >
              Explore Jewellery
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {savedProducts.map(({ item, product }) => (
              <div key={item.id} className="bg-[#14100E] border border-[#2B221B] flex flex-col justify-between">
                <div>
                  <div className="aspect-[4/3] bg-[#0B0908] overflow-hidden">
                    <JewelleryImage
                      src={product.imageUrl}
                      alt={product.name}
                      categoryName={product.categoryName}
                      productId={product.id}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5">
                    <p className="text-xs text-[#C99E46] mb-1">{product.categoryName}</p>
                    <h3 className="text-lg font-semibold text-[#FAF5EA] mb-1">{product.name}</h3>
                    <p className="text-sm font-mono font-semibold text-[#E6C27A]">
                      {formatINR(product.discountPrice ?? product.priceInr)}
                    </p>
                  </div>
                </div>
                <div className="px-5 pb-5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onMoveWishlistToCart(product, item)}
                    className="flex-1 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A]"
                  >
                    Move to Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveWishlist(item)}
                    aria-label="Remove from wishlist"
                    className="p-2.5 border border-[#3E3127] text-[#A89680] hover:text-[#F4A6A6]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- ORDER CONFIRMATION RECEIPT ---
  if (confirmedOrder) {
    return (
      <div className="max-w-[820px] mx-auto px-4 md:px-8 py-12 text-[#FAF5EA]">
        <div className="bg-[#14100E] border border-[#C99E46]/50 p-8 md:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-7 h-7 text-[#9EE2B2] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#9EE2B2] mb-1">
                Order Confirmed
              </p>
              <h1 className="text-3xl font-semibold text-[#FAF5EA]">
                Thank You, {confirmedOrder.customerName}
              </h1>
              <p className="text-sm text-[#C8B9A6] mt-1">
                Confirmation sent for <strong>{confirmedOrder.customerEmail}</strong>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[#0B0908] border border-[#2B221B] p-4 text-xs">
            <div>
              <p className="text-[#8A7B6A]">Order ID</p>
              <p className="font-mono font-semibold text-[#E6C27A] mt-0.5">{confirmedOrder.orderNumber}</p>
            </div>
            <div>
              <p className="text-[#8A7B6A]">Payment Method</p>
              <p className="font-semibold text-[#FAF5EA] mt-0.5">{confirmedOrder.paymentMethod}</p>
            </div>
            <div>
              <p className="text-[#8A7B6A]">Payment Status</p>
              <p className="font-semibold text-[#9EE2B2] mt-0.5">{confirmedOrder.paymentStatus}</p>
            </div>
            <div>
              <p className="text-[#8A7B6A]">Estimated Delivery</p>
              <p className="font-semibold text-[#FAF5EA] mt-0.5">{confirmedOrder.estimatedDelivery}</p>
            </div>
          </div>

          <div className="border-t border-[#2B221B] pt-4 space-y-3">
            <h2 className="text-base font-semibold text-[#FAF5EA]">Purchased Jewellery</h2>
            {confirmedOrder.items.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-11 border border-[#2B221B] overflow-hidden shrink-0">
                    <JewelleryImage
                      src={item.imageUrl}
                      alt={item.name}
                      categoryName={item.categoryName}
                      productId={item.productId}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <p className="font-medium text-[#FAF5EA]">{item.name}</p>
                    <p className="text-xs text-[#A89680]">
                      Size: {item.selectedSize} · Qty: {item.quantity}
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums font-medium text-[#E6C27A]">
                  {formatINR(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-[#2B221B] pt-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#C8B9A6]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(confirmedOrder.subtotal)}</span>
            </div>
            {confirmedOrder.discountAmount > 0 && (
              <div className="flex justify-between text-[#9EE2B2]">
                <span>Coupon Discount ({confirmedOrder.couponCode})</span>
                <span className="font-mono tabular-nums">-{formatINR(confirmedOrder.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#C8B9A6]">
              <span>Insured Vault Delivery</span>
              <span className="font-mono tabular-nums">
                {confirmedOrder.deliveryCharge === 0 ? 'Complimentary' : formatINR(confirmedOrder.deliveryCharge)}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-base text-[#FAF5EA] pt-2 border-t border-[#2B221B]">
              <span>Total Amount</span>
              <span className="font-mono tabular-nums text-[#E6C27A]">{formatINR(confirmedOrder.totalAmount)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {userProfile && onGoToOrders && (
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onGoToOrders();
                }}
                className="px-6 py-3 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A]"
              >
                View in My Orders
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setConfirmedOrder(null);
                onGoToShop();
              }}
              className="px-6 py-3 border border-[#3E3127] bg-[#0B0908] text-sm font-medium text-[#FAF5EA] hover:border-[#C99E46]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SHOPPING CART & CHECKOUT ---
  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-10 text-[#FAF5EA]">
      <div className="flex items-center justify-between mb-8">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
            {mode === 'checkout' ? 'Secure Bridal Checkout' : 'Your Selection'}
          </p>
          <h1 className="text-3xl font-semibold text-[#FAF5EA]">
            {mode === 'checkout'
              ? 'Shipping & Payment'
              : `Shopping Bag (${cartItems.reduce((s, i) => s + i.quantity, 0)})`}
          </h1>
        </div>
        {mode === 'checkout' ? (
          <button
            type="button"
            onClick={() => onNavigateMode('cart')}
            className="text-xs font-medium text-[#E6C27A] underline"
          >
            Back to Bag
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoToShop}
            className="px-4 py-2 border border-[#3E3127] bg-[#14100E] text-xs font-medium text-[#FAF5EA] hover:border-[#C99E46]"
          >
            Continue Shopping
          </button>
        )}
      </div>

      {cartItems.length === 0 ? (
        <div className="bg-[#14100E] border border-[#2B221B] p-12 text-center">
          <ShoppingBag className="w-8 h-8 text-[#C99E46] mx-auto mb-3" />
          <p className="text-base text-[#FAF5EA] mb-2">Your shopping bag is empty.</p>
          <p className="text-xs text-[#A89680] mb-5">
            Explore our 22K Temple Harams, Jhumkas, Vaddanams, and Bridal Jewellery Sets.
          </p>
          <button
            type="button"
            onClick={onGoToShop}
            className="px-5 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold"
          >
            Browse Catalogue
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Cart Items or Checkout Form */}
          <div className="lg:col-span-7 space-y-5">
            {mode === 'cart' ? (
              <div className="bg-[#14100E] border border-[#2B221B] divide-y divide-[#231B15]">
                {cartItems.map((item) => (
                  <div
                    key={`${item.productId}_${item.selectedSize}`}
                    className="p-5 flex flex-col sm:flex-row gap-4 justify-between"
                  >
                    <div className="flex gap-4">
                      <div className="w-24 h-20 border border-[#2B221B] overflow-hidden shrink-0 bg-[#0B0908]">
                        <JewelleryImage
                          src={item.imageUrl}
                          alt={item.name}
                          categoryName={item.categoryName}
                          productId={item.productId}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <p className="text-xs text-[#C99E46]">{item.categoryName}</p>
                        <h3 className="text-base font-semibold text-[#FAF5EA]">{item.name}</h3>
                        <p className="text-xs text-[#A89680] mt-0.5">
                          Size: {item.selectedSize} · SKU: <span className="font-mono">{item.sku}</span>
                        </p>
                        <p className="text-sm font-mono font-semibold text-[#E6C27A] mt-1">
                          {formatINR(item.unitPrice)}
                        </p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3">
                      <div className="flex items-center border border-[#3E3127] bg-[#0B0908]">
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(item.productId, item.selectedSize, -1)}
                          className="p-2 hover:bg-[#1E1814]"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-mono tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateCartQty(item.productId, item.selectedSize, 1)}
                          className="p-2 hover:bg-[#1E1814]"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(item.productId, item.selectedSize)}
                        className="text-xs text-[#F4A6A6] flex items-center gap-1 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <form
                id="checkout-form"
                onSubmit={handleCheckoutSubmit}
                className="bg-[#14100E] border border-[#2B221B] p-6 space-y-5"
              >
                {checkoutError && (
                  <div className="p-3 bg-[#361616] border border-[#9E4747] text-[#FFDADA] text-xs">
                    {checkoutError}
                  </div>
                )}

                <h2 className="text-xl font-semibold text-[#FAF5EA]">1. Customer & Delivery Details</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Pincode *</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm font-mono text-[#FAF5EA]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Shipping Address *</label>
                    <input
                      type="text"
                      required
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      placeholder="House / Street / Landmark"
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">City *</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">State *</label>
                    <input
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#C8B9A6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameAsShipping}
                    onChange={(e) => setSameAsShipping(e.target.checked)}
                    className="accent-[#C99E46]"
                  />
                  Billing address is the same as shipping address
                </label>

                {!sameAsShipping && (
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1">Billing Address *</label>
                    <input
                      type="text"
                      required
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    />
                  </div>
                )}

                <div className="pt-4 border-t border-[#2B221B]">
                  <h2 className="text-xl font-semibold text-[#FAF5EA] mb-2">
                    2. Select Payment Method
                  </h2>
                  <p className="text-xs text-[#A89680] mb-4 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#9EE2B2]" />
                    Online payments are processed securely via Razorpay hosted checkout. Card numbers,
                    CVV, and UPI PINs are never stored on AARADHYA servers.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => setPaymentMethod(pm)}
                        className={`p-3 text-left text-xs border transition-colors ${
                          paymentMethod === pm
                            ? 'border-[#C99E46] bg-[#C99E46]/15 text-[#E6C27A] font-semibold'
                            : 'border-[#2B221B] bg-[#0B0908] text-[#FAF5EA]'
                        }`}
                      >
                        {pm}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Right Column: Coupon & Order Summary */}
          <div className="lg:col-span-5 bg-[#14100E] border border-[#2B221B] p-6 space-y-5">
            <h2 className="text-xl font-semibold text-[#FAF5EA]">Order Summary</h2>

            {/* Coupon Box */}
            <div className="border-b border-[#231B15] pb-4">
              <form onSubmit={handleApplyCoupon} className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-[#C99E46] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Coupon (e.g. WELCOME10)"
                    className="w-full pl-9 pr-3 py-2 bg-[#0B0908] border border-[#3E3127] text-xs font-mono uppercase text-[#FAF5EA]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] shrink-0"
                >
                  Apply
                </button>
              </form>

              {appliedCouponCode && (
                <div className="mt-2 flex items-center justify-between text-xs bg-[#0B0908] px-3 py-1.5 border border-[#2B221B]">
                  <span className="font-mono text-[#E6C27A]">Applied: {appliedCouponCode}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyCouponCode('');
                      setCouponInput('');
                      setCouponFeedback(null);
                    }}
                    className="text-[#F4A6A6] underline"
                  >
                    Remove
                  </button>
                </div>
              )}

              {couponFeedback && (
                <p
                  className={`text-xs mt-2 ${
                    couponFeedback.type === 'ok' ? 'text-[#9EE2B2]' : 'text-[#F4A6A6]'
                  }`}
                >
                  {couponFeedback.text}
                </p>
              )}
              {validatedCoupon.error && (
                <p className="text-xs mt-2 text-[#F4A6A6]">{validatedCoupon.error}</p>
              )}
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-[#C8B9A6]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
              </div>
              {validatedCoupon.discount > 0 && (
                <div className="flex justify-between text-[#9EE2B2]">
                  <span>Discount ({validatedCoupon.coupon?.code})</span>
                  <span className="font-mono tabular-nums">-{formatINR(validatedCoupon.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#C8B9A6]">
                <span>Insured Vault Delivery</span>
                <span className="font-mono tabular-nums">
                  {deliveryCharge === 0 ? 'Complimentary' : formatINR(deliveryCharge)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-base text-[#FAF5EA] pt-3 border-t border-[#2B221B]">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums text-[#E6C27A]">{formatINR(finalTotal)}</span>
              </div>
            </div>

            {mode === 'cart' ? (
              <button
                type="button"
                onClick={() => onNavigateMode('checkout')}
                className="w-full py-3.5 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] transition-colors"
              >
                Proceed to Secure Checkout
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={placingOrder}
                className="w-full py-3.5 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] disabled:opacity-50 transition-colors"
              >
                {placingOrder
                  ? 'Processing...'
                  : paymentMethod === 'Cash on Delivery (COD)'
                  ? `Place COD Order (${formatINR(finalTotal)})`
                  : `Pay ${formatINR(finalTotal)} via Razorpay (${paymentMethod})`}
              </button>
            )}

            <p className="text-[11px] text-[#A89680] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#C99E46] shrink-0" />
              916 BIS Hallmarked · Insured Vault Transit · {storeSettings.returnWindowDays}-Day Return Policy
            </p>
          </div>
        </div>
      )}

      {/* Razorpay Secure Gateway Hosted Checkout Modal */}
      {gatewayPrompt && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#14100E] border border-[#C99E46]/60 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#2B221B] pb-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#C99E46]">
                  Razorpay Secure Checkout
                </p>
                <h3 className="text-lg font-semibold text-[#FAF5EA]">
                  AARADHYA Heritage Jewels
                </h3>
              </div>
              <CreditCard className="w-6 h-6 text-[#E6C27A]" />
            </div>

            <div className="bg-[#0B0908] border border-[#2B221B] p-4 text-xs space-y-1">
              <p>
                Order Ref: <span className="font-mono font-semibold text-[#E6C27A]">{gatewayPrompt.orderNumber}</span>
              </p>
              <p>
                Gateway Order: <span className="font-mono">{gatewayPrompt.gatewayOrderId}</span>
              </p>
              <p>
                Method: <strong>{gatewayPrompt.method}</strong>
              </p>
              <p className="text-base font-mono font-semibold text-[#E6C27A] pt-1">
                Amount: {formatINR(gatewayPrompt.amountInr)}
              </p>
            </div>

            <p className="text-xs text-[#C8B9A6] leading-relaxed">
              {gatewayMode === 'razorpay_configured'
                ? 'Authorized Razorpay gateway session ready. Confirm to verify payment signature on the server.'
                : 'Sandbox Razorpay verification mode active. Confirming executes HMAC-SHA256 server-side signature verification.'}
            </p>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={placingOrder}
                onClick={() => setGatewayPrompt(null)}
                className="flex-1 py-2.5 border border-[#3E3127] text-xs font-medium text-[#FAF5EA]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={placingOrder}
                onClick={handleCompleteGatewayPayment}
                className="flex-1 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A]"
              >
                {placingOrder ? 'Verifying...' : 'Authorize & Verify Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
