import React, { useState } from 'react';
import {
  Award,
  Heart,
  LogOut,
  MapPin,
  Package,
  ShoppingBag,
  Tag,
  User,
} from 'lucide-react';
import {
  Coupon,
  Order,
  Product,
  UserPrivateContact,
  UserProfile,
  WishlistItem,
} from '../types';
import { formatINR } from '../data/seedCatalog';
import { cancelCustomerOrder, upsertUserProfile } from '../services/firestoreService';
import { JewelleryImage } from './JewelleryImage';

interface CustomerAccountPortalProps {
  userProfile: UserProfile;
  privateContact: UserPrivateContact | null;
  products: Product[];
  wishlist: WishlistItem[];
  orders: Order[];
  coupons: Coupon[];
  onToggleWishlist: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onNavigateToShop: () => void;
  onLoggedOut: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

type AccountTab = 'profile' | 'orders' | 'wishlist' | 'rewards';

export const CustomerAccountPortal: React.FC<CustomerAccountPortalProps> = ({
  userProfile,
  privateContact,
  products,
  wishlist,
  orders,
  coupons,
  onToggleWishlist,
  onAddToCart,
  onNavigateToShop,
  onLoggedOut,
  onRefreshAll,
}) => {
  const [tab, setTab] = useState<AccountTab>('profile');
  const [fullName, setFullName] = useState(userProfile.fullName);
  const [mobile, setMobile] = useState(privateContact?.mobile || '');
  const [address, setAddress] = useState(privateContact?.address || '');
  const [city, setCity] = useState(privateContact?.city || 'Chennai');
  const [stateName, setStateName] = useState(privateContact?.state || 'Tamil Nadu');
  const [pincode, setPincode] = useState(privateContact?.pincode || '600004');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const savedProducts = wishlist
    .map((w) => products.find((p) => p.id === w.productId))
    .filter((p): p is Product => Boolean(p));

  const earnedCoupons = coupons.filter(
    (c) => c.source === 'quiz_reward' && c.ownerUserId === userProfile.uid
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      await upsertUserProfile(
        userProfile.uid,
        {
          fullName: fullName.trim() || userProfile.fullName,
          email: userProfile.email,
          role: 'customer',
          emailVerified: userProfile.emailVerified,
        },
        {
          mobile: mobile.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
        }
      );
      await onRefreshAll();
      setSaveMessage('Your patron profile and delivery address have been updated.');
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    setCancellingId(order.id);
    try {
      await cancelCustomerOrder(order, 'Requested by patron from customer account');
      await onRefreshAll();
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-10 space-y-8 text-[#FAF5EA]">
      {/* Header */}
      <div className="bg-[#14100E] border border-[#2B221B] p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
            Customer Account
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#FAF5EA]">
            Welcome, {userProfile.fullName}
          </h1>
          <p className="text-xs text-[#A89680] mt-1 font-mono">
            {userProfile.email} · Role: Customer · Heritage Points: {userProfile.quizPoints || 0}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onNavigateToShop}
            className="px-4 py-2 border border-[#3E3127] text-xs font-medium text-[#FAF5EA] hover:border-[#C99E46]"
          >
            Browse Catalogue
          </button>
          <button
            type="button"
            onClick={onLoggedOut}
            className="px-4 py-2 bg-[#2B1517] border border-[#8E3C42] text-xs font-medium text-[#FFD9D9] hover:bg-[#3D1D20] flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#2B221B] pb-3">
        {(
          [
            ['profile', 'Profile & Address', User],
            ['orders', `Orders (${orders.length})`, Package],
            ['wishlist', `Wishlist (${savedProducts.length})`, Heart],
            ['rewards', `Quiz Rewards (${earnedCoupons.length})`, Award],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-xs font-medium flex items-center gap-2 border transition-colors ${
              tab === key
                ? 'bg-[#C99E46] text-[#0B0908] border-[#C99E46]'
                : 'bg-[#14100E] text-[#C8B9A6] border-[#2B221B] hover:border-[#C99E46]/50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-[#14100E] border border-[#2B221B] p-6 md:p-8 space-y-5 max-w-3xl"
        >
          <h2 className="font-display text-2xl font-semibold text-[#FAF5EA] flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#E6C27A]" />
            Patron Details & Delivery Address
          </h2>

          {saveMessage && (
            <div className="p-3 bg-[#12261A] border border-[#3E7B52] text-[#D7F5E0] text-xs">
              {saveMessage}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#C8B9A6] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8B9A6] mb-1">Mobile Number</label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-[#C8B9A6] mb-1">Street Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House / Street / Landmark"
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8B9A6] mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8B9A6] mb-1">State</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#C8B9A6] mb-1">Pincode</label>
              <input
                type="text"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm font-mono text-[#FAF5EA]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-[#14100E] border border-[#2B221B] p-10 text-center">
              <p className="text-sm text-[#C8B9A6] mb-4">You have not placed any orders yet.</p>
              <button
                type="button"
                onClick={onNavigateToShop}
                className="px-5 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold"
              >
                Explore Bridal & Temple Collections
              </button>
            </div>
          ) : (
            orders.map((ord) => (
              <div key={ord.id} className="bg-[#14100E] border border-[#2B221B] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#231B15] pb-3">
                  <div>
                    <p className="font-mono text-sm font-semibold text-[#E6C27A]">
                      Order {ord.orderNumber}
                    </p>
                    <p className="text-xs text-[#8A7B6A]">
                      Placed {new Date(ord.createdAt).toLocaleDateString('en-IN')} ·{' '}
                      {ord.paymentMethod} ({ord.paymentStatus})
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="px-3 py-1 bg-[#0B0908] border border-[#C99E46]/50 text-xs font-medium text-[#E6C27A]">
                      {ord.orderStatus}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#FAF5EA]">
                      {formatINR(ord.totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {ord.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="text-[#FAF5EA]">
                        {item.name} ({item.selectedSize}) × {item.quantity}
                      </span>
                      <span className="font-mono text-[#C8B9A6]">
                        {formatINR(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {['Order Placed', 'Order Confirmed', 'Processing'].includes(ord.orderStatus) && (
                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={cancellingId === ord.id}
                      onClick={() => handleCancelOrder(ord)}
                      className="text-xs text-[#F4A6A6] underline hover:text-white disabled:opacity-50"
                    >
                      {cancellingId === ord.id ? 'Cancelling...' : 'Cancel Order'}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* WISHLIST TAB */}
      {tab === 'wishlist' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {savedProducts.length === 0 ? (
            <div className="md:col-span-3 bg-[#14100E] border border-[#2B221B] p-10 text-center text-sm text-[#C8B9A6]">
              No saved wishlist items yet.
            </div>
          ) : (
            savedProducts.map((prod) => (
              <div key={prod.id} className="bg-[#14100E] border border-[#2B221B] flex flex-col justify-between">
                <div>
                  <div className="aspect-[4/3] bg-[#0B0908] overflow-hidden">
                    <JewelleryImage
                      src={prod.imageUrl}
                      alt={prod.name}
                      categoryName={prod.categoryName}
                      productId={prod.id}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-[#C99E46]">{prod.categoryName}</p>
                    <h3 className="text-base font-semibold text-[#FAF5EA] mt-0.5">{prod.name}</h3>
                    <p className="text-sm font-mono text-[#E6C27A] mt-1">
                      {formatINR(prod.discountPrice ?? prod.priceInr)}
                    </p>
                  </div>
                </div>
                <div className="px-4 pb-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onAddToCart(prod)}
                    className="flex-1 py-2 bg-[#C99E46] text-[#0B0908] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Add to Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(prod)}
                    className="px-3 py-2 border border-[#3E3127] text-xs text-[#C8B9A6]"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* REWARDS TAB */}
      {tab === 'rewards' && (
        <div className="bg-[#14100E] border border-[#2B221B] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-[#FAF5EA]">
              Heritage Quiz Reward Coupons
            </h2>
            <span className="font-mono text-sm text-[#E6C27A]">
              Points Balance: {userProfile.quizPoints || 0}
            </span>
          </div>
          {earnedCoupons.length === 0 ? (
            <p className="text-xs text-[#A89680]">
              Play the Heritage Quiz to earn points and unlock bridal privilege coupons.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {earnedCoupons.map((c) => (
                <div key={c.id} className="bg-[#0B0908] border border-[#2C5B3D] p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-mono font-semibold text-sm text-[#E6C27A] flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      {c.code}
                    </p>
                    <p className="text-xs text-[#C8B9A6] mt-1">{c.description}</p>
                  </div>
                  <span className="text-xs text-[#9EE2B2]">Active</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
