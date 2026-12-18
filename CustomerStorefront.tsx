import React, { useMemo, useState } from 'react';
import {
  Heart,
  Search,
  ShoppingBag,
  ShieldCheck,
  Truck,
  RotateCcw,
  X,
  Plus,
  Minus,
  Star,
  MapPin,
  Mail,
  Phone,
} from 'lucide-react';
import { Category, Coupon, Product, StoreSetting, WebsiteContent, WishlistItem } from '../types';
import { DEFAULT_WEBSITE_CONTENT, formatINR, IMG_HERO_SUITE } from '../data/seedCatalog';
import { JewelleryImage } from './JewelleryImage';

interface StorefrontProps {
  section: 'home' | 'shop' | 'collections' | 'bridal';
  categories: Category[];
  products: Product[];
  coupons: Coupon[];
  storeSettings: StoreSetting;
  websiteContent?: WebsiteContent;
  wishlist: WishlistItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategoryId: string;
  onSelectCategory: (catId: string) => void;
  onNavigateSection: (sec: 'home' | 'shop' | 'collections' | 'bridal' | 'quiz') => void;
  onToggleWishlist: (product: Product) => void;
  onAddToCart: (product: Product, qty: number, size: string) => void;
  onBuyNow: (product: Product, qty: number, size: string) => void;
}

type ShowcaseTab = 'new_arrivals' | 'best_sellers' | 'trending' | 'bridal' | 'featured';

export const CustomerStorefront: React.FC<StorefrontProps> = ({
  section,
  categories,
  products,
  coupons,
  storeSettings,
  websiteContent = DEFAULT_WEBSITE_CONTENT,
  wishlist,
  searchQuery,
  onSearchChange,
  selectedCategoryId,
  onSelectCategory,
  onNavigateSection,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
}) => {
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('new_arrivals');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'weight_desc'>('featured');
  const [jewelleryTypeFilter, setJewelleryTypeFilter] = useState<string>('All');
  const [priceRangeFilter, setPriceRangeFilter] = useState<string>('All');
  const [onlyNewArrivals, setOnlyNewArrivals] = useState(false);
  const [onlyBestSellers, setOnlyBestSellers] = useState(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);

  // Product Detail Modal State
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [qty, setQty] = useState(1);

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.productId)), [wishlist]);

  const categoryProductCounts = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      if (p.active) {
        map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
      }
    });
    return map;
  }, [products]);

  const jewelleryTypes = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.jewelleryType) set.add(p.jewelleryType);
    });
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const showcaseProducts = useMemo(() => {
    const active = products.filter((p) => p.active);
    switch (showcaseTab) {
      case 'new_arrivals':
        return active.filter((p) => p.isNewArrival).slice(0, 6);
      case 'best_sellers':
        return active.filter((p) => p.isBestSeller).slice(0, 6);
      case 'trending':
        return active.filter((p) => p.isTrending).slice(0, 6);
      case 'bridal':
        return active
          .filter(
            (p) =>
              p.categoryName.toLowerCase().includes('bridal') ||
              p.categoryName.toLowerCase().includes('haram') ||
              p.categoryName.toLowerCase().includes('vaddanam') ||
              p.categoryName.toLowerCase().includes('temple')
          )
          .slice(0, 6);
      default:
        return active.filter((p) => p.isFeatured).slice(0, 6);
    }
  }, [products, showcaseTab]);

  const filteredCatalog = useMemo(() => {
    let list = products.filter((p) => p.active);

    if (section === 'bridal') {
      list = list.filter(
        (p) =>
          p.categoryName.toLowerCase().includes('bridal') ||
          p.categoryId === 'cat-bridal-jewellery' ||
          p.categoryId === 'cat-temple-jewellery' ||
          p.categoryId === 'cat-haram' ||
          p.categoryId === 'cat-vaddanam' ||
          p.categoryId === 'cat-antique-jewellery'
      );
    }

    if (selectedCategoryId && selectedCategoryId !== 'All') {
      list = list.filter((p) => p.categoryId === selectedCategoryId);
    }

    if (jewelleryTypeFilter !== 'All') {
      list = list.filter((p) => p.jewelleryType === jewelleryTypeFilter);
    }

    if (onlyNewArrivals) list = list.filter((p) => p.isNewArrival);
    if (onlyBestSellers) list = list.filter((p) => p.isBestSeller);
    if (onlyDiscounted) list = list.filter((p) => p.discountPrice && p.discountPrice < p.priceInr);

    if (priceRangeFilter === 'under_100k') {
      list = list.filter((p) => (p.discountPrice ?? p.priceInr) < 100000);
    } else if (priceRangeFilter === '100k_250k') {
      list = list.filter((p) => {
        const eff = p.discountPrice ?? p.priceInr;
        return eff >= 100000 && eff <= 250000;
      });
    } else if (priceRangeFilter === 'above_250k') {
      list = list.filter((p) => (p.discountPrice ?? p.priceInr) > 250000);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.stoneDetails.toLowerCase().includes(q)
      );
    }

    const sorted = [...list];
    if (sortBy === 'price_asc') {
      sorted.sort((a, b) => (a.discountPrice ?? a.priceInr) - (b.discountPrice ?? b.priceInr));
    } else if (sortBy === 'price_desc') {
      sorted.sort((a, b) => (b.discountPrice ?? b.priceInr) - (a.discountPrice ?? a.priceInr));
    } else if (sortBy === 'weight_desc') {
      sorted.sort((a, b) => b.weightGrams - a.weightGrams);
    } else {
      sorted.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    }

    return sorted;
  }, [
    products,
    section,
    selectedCategoryId,
    jewelleryTypeFilter,
    onlyNewArrivals,
    onlyBestSellers,
    onlyDiscounted,
    priceRangeFilter,
    searchQuery,
    sortBy,
  ]);

  const openProductModal = (product: Product) => {
    setActiveProduct(product);
    setActiveImageIdx(0);
    setSelectedSize(product.availableSizes[0] || 'Standard');
    setQty(1);
  };

  const renderProductCard = (product: Product) => {
    const effectivePrice =
      product.discountPrice && product.discountPrice < product.priceInr
        ? product.discountPrice
        : product.priceInr;
    const isSaved = wishlistIds.has(product.id);
    const hasDiscount = Boolean(product.discountPrice && product.discountPrice < product.priceInr);

    return (
      <article
        key={product.id}
        className="bg-[#14100E] border border-[#2B221B] hover:border-[#C99E46]/60 transition-colors flex flex-col justify-between"
      >
        <div>
          <button
            type="button"
            onClick={() => openProductModal(product)}
            className="block w-full aspect-[4/3] bg-[#0F0C0A] overflow-hidden text-left"
          >
            <JewelleryImage
              src={product.imageUrl}
              alt={product.name}
              categoryName={product.categoryName}
              productId={product.id}
              className="w-full h-full object-cover transition-transform duration-200 hover:scale-[1.03]"
            />
          </button>
          <div className="p-5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#A89680] mb-1.5">
              <span className="truncate text-[#C99E46]">{product.categoryName}</span>
              <span className="font-mono shrink-0">{product.weightGrams.toFixed(1)} g</span>
            </div>
            <button
              type="button"
              onClick={() => openProductModal(product)}
              className="text-left block w-full"
            >
              <h3 className="text-lg font-semibold text-[#FAF5EA] leading-snug line-clamp-2 hover:text-[#E6C27A] transition-colors">
                {product.name}
              </h3>
            </button>
            <p className="text-xs text-[#8A7B6A] mt-1 font-mono">{product.goldPurity}</p>
          </div>
        </div>

        <div className="px-5 pb-5 pt-3 border-t border-[#231B15] flex items-center justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-semibold text-[#E6C27A] font-mono tabular-nums">
                {formatINR(effectivePrice)}
              </span>
              {hasDiscount && (
                <span className="text-xs text-[#8A7B6A] line-through font-mono tabular-nums">
                  {formatINR(product.priceInr)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#A89680] mt-0.5">
              {product.stockQty > 0 ? `${product.stockQty} available` : 'Made to Order'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleWishlist(product)}
              aria-label={isSaved ? 'Remove from wishlist' : 'Add to wishlist'}
              className={`p-2.5 border transition-colors ${
                isSaved
                  ? 'border-[#C99E46] bg-[#C99E46] text-[#0B0908]'
                  : 'border-[#3E3127] bg-[#191410] text-[#C8B9A6] hover:border-[#C99E46]'
              }`}
            >
              <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => onAddToCart(product, 1, product.availableSizes[0] || 'Standard')}
              disabled={product.stockQty <= 0}
              className="px-3.5 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Add to Cart
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="bg-[#0B0908] text-[#FAF5EA]">
      {/* Slim Special Offers Strip */}
      <div className="bg-[#16110D] text-[#E6C27A] border-b border-[#2B221B]">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span>
            {websiteContent.announcementText}{' '}
            <strong className="font-mono text-[#FAF5EA]">
              {formatINR(storeSettings.freeDeliveryThreshold)}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono">
            {coupons
              .filter((c) => c.active && c.source === 'admin')
              .slice(0, 3)
              .map((c) => (
                <span key={c.id} className="text-[#E6C27A]">
                  Code: {c.code}
                </span>
              ))}
          </div>
        </div>
      </div>

      {/* HERO BANNER (Home only) */}
      {section === 'home' && (
        <section className="border-b border-[#2B221B] bg-gradient-to-b from-[#130E0B] to-[#0B0908]">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-10 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs uppercase tracking-[0.22em] text-[#C99E46] mb-3">
                {websiteContent.heroKicker}
              </p>
              <h1 className="text-4xl md:text-5xl lg:text-[54px] font-semibold text-[#FAF5EA] leading-[1.08] mb-5">
                {websiteContent.heroHeadline}
              </h1>
              <p className="text-[15px] text-[#C8B9A6] leading-relaxed mb-8 max-w-xl">
                {websiteContent.heroSubheadline}
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigateSection('bridal')}
                  className="px-6 py-3.5 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Bridal Collection
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('shop')}
                  className="px-6 py-3.5 bg-[#14100E] border border-[#3E3127] text-[#FAF5EA] text-sm font-medium hover:border-[#C99E46] transition-colors whitespace-nowrap shrink-0"
                >
                  Browse All {categories.length} Categories
                </button>
              </div>
              <div className="mt-10 pt-6 border-t border-[#2B221B] grid grid-cols-3 gap-4 text-xs text-[#A89680]">
                <div>
                  <p className="font-semibold text-[#E6C27A] text-sm">22K 916 Gold</p>
                  <p className="mt-0.5">BIS Hallmarked Purity</p>
                </div>
                <div>
                  <p className="font-semibold text-[#E6C27A] text-sm">
                    {categories.length} Collections
                  </p>
                  <p className="mt-0.5">Temple to Daily Wear</p>
                </div>
                <div>
                  <p className="font-semibold text-[#E6C27A] text-sm">Quiz Rewards</p>
                  <p className="mt-0.5">Earn Bridal Privileges</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="w-full h-full min-h-[320px] lg:min-h-[480px] border border-[#3E3127] bg-[#14100E] overflow-hidden">
                <JewelleryImage
                  src={IMG_HERO_SUITE}
                  alt="AARADHYA South Indian Bridal 22K Gold Temple Jewellery Suite"
                  categoryName="Bridal Jewellery"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SHOP BY CATEGORY (All 12 Unique Categories) */}
      {(section === 'home' || section === 'collections') && (
        <section className="max-w-[1320px] mx-auto px-4 md:px-8 py-12 md:py-16 border-b border-[#2B221B]">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
                Traditional Taxonomy
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold text-[#FAF5EA]">
                Shop by Heritage Category ({categories.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('shop')}
              className="text-sm font-medium text-[#E6C27A] underline underline-offset-4 self-start md:self-auto hover:text-[#FAF5EA]"
            >
              Explore Full Catalogue
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {categories.map((cat) => {
              const count = categoryProductCounts.get(cat.id) || 0;
              return (
                <div
                  key={cat.id}
                  className="bg-[#14100E] border border-[#2B221B] hover:border-[#C99E46]/70 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-[#0F0C0A] overflow-hidden">
                      <JewelleryImage
                        src={cat.imageUrl}
                        alt={cat.name}
                        categoryName={cat.name}
                        className="w-full h-full object-cover transition-transform duration-200 hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-5">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#A89680] mb-1">
                        <span className="text-[#C99E46]">Collection</span>
                        <span className="font-mono tabular-nums">
                          {count} {count === 1 ? 'piece' : 'pieces'}
                        </span>
                      </div>
                      <h3 className="text-xl font-semibold text-[#FAF5EA] mb-1.5">{cat.name}</h3>
                      <p className="text-xs text-[#C8B9A6] leading-relaxed line-clamp-2">
                        {cat.description}
                      </p>
                    </div>
                  </div>
                  <div className="px-5 pb-5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat.id);
                        onNavigateSection('shop');
                      }}
                      className="w-full py-2.5 px-4 border border-[#C99E46]/70 text-[#E6C27A] text-xs font-medium hover:bg-[#C99E46] hover:text-[#0B0908] transition-colors"
                    >
                      View Collection
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* CURATED SHOWCASE TABS (Home only) */}
      {section === 'home' && (
        <section className="max-w-[1320px] mx-auto px-4 md:px-8 py-12 md:py-16 border-b border-[#2B221B]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
                Curated Highlights
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold text-[#FAF5EA]">
                Masterpieces From Our Vault
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#14100E] border border-[#2B221B]">
              {(
                [
                  ['new_arrivals', 'New Arrivals'],
                  ['best_sellers', 'Best Sellers'],
                  ['trending', 'Trending Jewellery'],
                  ['bridal', 'Bridal Collection'],
                  ['featured', 'Featured'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setShowcaseTab(key)}
                  className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    showcaseTab === key
                      ? 'bg-[#C99E46] text-[#0B0908]'
                      : 'text-[#C8B9A6] hover:text-[#FAF5EA]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {showcaseProducts.map(renderProductCard)}
          </div>
        </section>
      )}

      {/* FULL FILTERABLE CATALOG (Shop / Bridal / Search Active) */}
      {(section === 'shop' || section === 'bridal' || searchQuery.trim().length > 0) && (
        <section className="max-w-[1320px] mx-auto px-4 md:px-8 py-10 md:py-14 border-b border-[#2B221B]">
          <div className="mb-8">
            <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
              {section === 'bridal' ? 'Muhurtham Bridal Suite' : 'AARADHYA Catalogue'}
            </p>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h2 className="text-3xl md:text-4xl font-semibold text-[#FAF5EA]">
                {selectedCategoryId !== 'All'
                  ? categories.find((c) => c.id === selectedCategoryId)?.name || 'Jewellery Collection'
                  : section === 'bridal'
                  ? 'Bridal Jewellery Collection'
                  : 'All Traditional & Bridal Jewellery'}
              </h2>
              <p className="text-xs text-[#A89680] font-mono tabular-nums">
                Showing {filteredCatalog.length} curated pieces
              </p>
            </div>
          </div>

          {/* Search, Filter & Sort Toolbar */}
          <div className="bg-[#14100E] border border-[#2B221B] p-5 mb-8 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="relative">
                <Search className="w-4 h-4 text-[#C99E46] absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search Haram, Jhumkas, SKU..."
                  className="w-full pl-9 pr-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA] placeholder:text-[#8A7B6A] focus:outline-none focus:border-[#C99E46]"
                />
              </div>

              <select
                value={selectedCategoryId}
                onChange={(e) => onSelectCategory(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA] focus:outline-none focus:border-[#C99E46]"
              >
                <option value="All">All {categories.length} Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={jewelleryTypeFilter}
                onChange={(e) => setJewelleryTypeFilter(e.target.value)}
                aria-label="Filter by jewellery type"
                className="px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA] focus:outline-none focus:border-[#C99E46]"
              >
                {jewelleryTypes.map((t) => (
                  <option key={t} value={t}>
                    {t === 'All' ? 'All Jewellery Types' : t}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort products"
                className="px-3 py-2 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA] focus:outline-none focus:border-[#C99E46]"
              >
                <option value="featured">Sort: Featured Curations</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="weight_desc">Gold Weight: High to Low</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#231B15]">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <select
                  value={priceRangeFilter}
                  onChange={(e) => setPriceRangeFilter(e.target.value)}
                  aria-label="Filter by price range"
                  className="px-3 py-1.5 bg-[#0B0908] border border-[#3E3127] text-xs text-[#FAF5EA]"
                >
                  <option value="All">All Prices</option>
                  <option value="under_100k">Under ₹1,00,000</option>
                  <option value="100k_250k">₹1,00,000 – ₹2,50,000</option>
                  <option value="above_250k">Above ₹2,50,000</option>
                </select>

                <label className="flex items-center gap-1.5 cursor-pointer text-[#C8B9A6]">
                  <input
                    type="checkbox"
                    checked={onlyNewArrivals}
                    onChange={(e) => setOnlyNewArrivals(e.target.checked)}
                    className="accent-[#C99E46]"
                  />
                  New Arrivals
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-[#C8B9A6]">
                  <input
                    type="checkbox"
                    checked={onlyBestSellers}
                    onChange={(e) => setOnlyBestSellers(e.target.checked)}
                    className="accent-[#C99E46]"
                  />
                  Best Sellers
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-[#C8B9A6]">
                  <input
                    type="checkbox"
                    checked={onlyDiscounted}
                    onChange={(e) => setOnlyDiscounted(e.target.checked)}
                    className="accent-[#C99E46]"
                  />
                  Special Privilege Offers
                </label>
              </div>

              {(selectedCategoryId !== 'All' ||
                jewelleryTypeFilter !== 'All' ||
                priceRangeFilter !== 'All' ||
                onlyNewArrivals ||
                onlyBestSellers ||
                onlyDiscounted ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory('All');
                    setJewelleryTypeFilter('All');
                    setPriceRangeFilter('All');
                    setOnlyNewArrivals(false);
                    setOnlyBestSellers(false);
                    setOnlyDiscounted(false);
                    onSearchChange('');
                  }}
                  className="text-xs font-medium text-[#E6C27A] underline"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          </div>

          {filteredCatalog.length === 0 ? (
            <div className="bg-[#14100E] border border-[#2B221B] p-12 text-center">
              <p className="text-lg font-medium text-[#FAF5EA] mb-2">
                No matching heritage pieces found
              </p>
              <p className="text-sm text-[#A89680] mb-5">
                Try clearing a filter or exploring another South Indian category.
              </p>
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('All');
                  onSearchChange('');
                }}
                className="px-5 py-2.5 bg-[#C99E46] text-[#0B0908] text-xs font-semibold"
              >
                Show Full Collection
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
              {filteredCatalog.map(renderProductCard)}
            </div>
          )}
        </section>
      )}

      {/* QUIZ & REWARD INVITATION */}
      {section === 'home' && (
        <section className="max-w-[1320px] mx-auto px-4 md:px-8 py-12 md:py-16 border-b border-[#2B221B]">
          <div className="bg-[#16110D] border border-[#C99E46]/40 text-[#FAF5EA] p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8">
              <p className="text-xs uppercase tracking-[0.2em] text-[#E6C27A] mb-2">
                Heritage Craftsmanship Quiz
              </p>
              <h2 className="text-3xl md:text-4xl font-semibold mb-3">
                Test Your Knowledge of South Indian Temple Jewellery & Unlock Bridal Rewards
              </h2>
              <p className="text-sm text-[#C8B9A6] leading-relaxed max-w-2xl">
                Answer curated questions on Kasu Mala, Vaddanam, Jhumkas, and Nakshi craft to earn
                heritage points and automatically unlock exclusive percentage discount coupons.
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <button
                type="button"
                onClick={() => onNavigateSection('quiz')}
                className="px-6 py-3.5 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] transition-colors whitespace-nowrap shrink-0"
              >
                Play Heritage Quiz
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ABOUT OUR HERITAGE & CUSTOMER REVIEWS */}
      {section === 'home' && (
        <section className="max-w-[1320px] mx-auto px-4 md:px-8 py-12 md:py-16 border-b border-[#2B221B]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5">
              <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-2">
                {websiteContent.heritageKicker}
              </p>
              <h2 className="text-3xl font-semibold text-[#FAF5EA] mb-4">
                {websiteContent.heritageHeadline}
              </h2>
              <p className="text-sm text-[#C8B9A6] leading-relaxed mb-4">
                {websiteContent.heritageParagraph1}
              </p>
              <p className="text-sm text-[#C8B9A6] leading-relaxed">
                {websiteContent.heritageParagraph2}
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-[#14100E] border border-[#2B221B] p-6">
                <div className="flex items-center gap-1 text-[#E6C27A] mb-3">
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                </div>
                <p className="text-sm text-[#FAF5EA] leading-relaxed mb-4">
                  “My Meenakshi Temple Haram and Rajalakshmi Vaddanam drew admiration throughout my
                  Kanchipuram Muhurtham. The antique Nakshi carving looked heirloom-authentic.”
                </p>
                <p className="text-xs font-semibold text-[#E6C27A]">Ananya Subramanian</p>
                <p className="text-xs text-[#8A7B6A]">Bride · Chennai</p>
              </div>

              <div className="bg-[#14100E] border border-[#2B221B] p-6">
                <div className="flex items-center gap-1 text-[#E6C27A] mb-3">
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                  <Star className="w-4 h-4 fill-current" />
                </div>
                <p className="text-sm text-[#FAF5EA] leading-relaxed mb-4">
                  “Transparent gram weight, 916 BIS hallmark certificate, and insured vault transit
                  gave our family complete peace of mind for our daughter’s wedding.”
                </p>
                <p className="text-xs font-semibold text-[#E6C27A]">Padmavathi Krishnamurthy</p>
                <p className="text-xs text-[#8A7B6A]">Patron · Bengaluru</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* CONTACT US SECTION */}
      <section id="contact-us" className="max-w-[1320px] mx-auto px-4 md:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-[#14100E] border border-[#2B221B] p-6 md:p-8">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
              Flagship Atelier
            </p>
            <h3 className="text-xl font-semibold text-[#FAF5EA] mb-2">Visit AARADHYA</h3>
            <p className="text-xs text-[#C8B9A6] flex items-start gap-2 leading-relaxed">
              <MapPin className="w-4 h-4 text-[#E6C27A] shrink-0 mt-0.5" />
              {websiteContent.atelierAddress}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
              Bridal Concierge
            </p>
            <h3 className="text-xl font-semibold text-[#FAF5EA] mb-2">Direct Assistance</h3>
            <p className="text-xs text-[#C8B9A6] flex items-center gap-2 mb-1.5">
              <Phone className="w-4 h-4 text-[#E6C27A] shrink-0" />
              {websiteContent.conciergePhone} ({websiteContent.conciergeHours})
            </p>
            <p className="text-xs text-[#C8B9A6] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#E6C27A] shrink-0" />
              {websiteContent.conciergeEmail}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
              Assurance
            </p>
            <h3 className="text-xl font-semibold text-[#FAF5EA] mb-2">Hallmark & Returns</h3>
            <p className="text-xs text-[#C8B9A6] leading-relaxed">
              {storeSettings.returnWindowDays}-day returns & {storeSettings.exchangeWindowDays}-day
              exchanges on all unworn 916 BIS hallmarked ornaments.
            </p>
          </div>
        </div>
      </section>

      {/* PRODUCT DETAIL MODAL */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#14100E] border border-[#C99E46]/50 max-w-5xl w-full p-6 md:p-8 relative my-8">
            <button
              type="button"
              onClick={() => setActiveProduct(null)}
              aria-label="Close product detail"
              className="absolute top-5 right-5 text-[#A89680] hover:text-[#FAF5EA] p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Gallery */}
              <div className="lg:col-span-6 space-y-3">
                <div className="aspect-[4/3] bg-[#0B0908] border border-[#2B221B] overflow-hidden">
                  <JewelleryImage
                    src={activeProduct.galleryImages[activeImageIdx] || activeProduct.imageUrl}
                    alt={activeProduct.name}
                    categoryName={activeProduct.categoryName}
                    productId={activeProduct.id}
                    className="w-full h-full object-cover"
                  />
                </div>
                {activeProduct.galleryImages.length > 1 && (
                  <div className="flex items-center gap-3">
                    {activeProduct.galleryImages.map((img, i) => (
                      <button
                        key={img + i}
                        type="button"
                        onClick={() => setActiveImageIdx(i)}
                        className={`w-20 aspect-[4/3] border overflow-hidden ${
                          activeImageIdx === i ? 'border-[#C99E46]' : 'border-[#2B221B]'
                        }`}
                      >
                        <JewelleryImage
                          src={img}
                          alt={`${activeProduct.name} view ${i + 1}`}
                          categoryName={activeProduct.categoryName}
                          productId={activeProduct.id}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Contiguous Purchase Module */}
              <div className="lg:col-span-6 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A89680]">
                  <span className="text-[#E6C27A]">{activeProduct.categoryName}</span>
                  <span>·</span>
                  <span className="font-mono">SKU: {activeProduct.sku}</span>
                  <span>·</span>
                  <span className="font-mono">ID: {activeProduct.id}</span>
                </div>

                <h2 className="text-3xl font-semibold text-[#FAF5EA] leading-tight">
                  {activeProduct.name}
                </h2>

                <div className="flex items-baseline gap-3">
                  <span className="text-2xl font-semibold text-[#E6C27A] font-mono tabular-nums">
                    {formatINR(
                      activeProduct.discountPrice && activeProduct.discountPrice < activeProduct.priceInr
                        ? activeProduct.discountPrice
                        : activeProduct.priceInr
                    )}
                  </span>
                  {activeProduct.discountPrice && activeProduct.discountPrice < activeProduct.priceInr && (
                    <span className="text-sm text-[#8A7B6A] line-through font-mono tabular-nums">
                      {formatINR(activeProduct.priceInr)}
                    </span>
                  )}
                  <span className="text-xs text-[#A89680]">(Inclusive of all taxes)</span>
                </div>

                <p className="text-sm text-[#C8B9A6] leading-relaxed">
                  {activeProduct.description}
                </p>

                <div className="grid grid-cols-2 gap-3 bg-[#0B0908] border border-[#2B221B] p-4 text-xs">
                  <div>
                    <p className="text-[#8A7B6A]">Gold Weight</p>
                    <p className="font-semibold text-[#FAF5EA] font-mono mt-0.5">
                      {activeProduct.weightGrams.toFixed(1)} grams
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8A7B6A]">Purity</p>
                    <p className="font-semibold text-[#FAF5EA] mt-0.5">{activeProduct.goldPurity}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[#8A7B6A]">Stone & Craft Details</p>
                    <p className="font-medium text-[#FAF5EA] mt-0.5">{activeProduct.stoneDetails}</p>
                  </div>
                  <div>
                    <p className="text-[#8A7B6A]">Availability</p>
                    <p className="font-medium text-[#9EE2B2] mt-0.5">
                      {activeProduct.stockQty > 0
                        ? `In Stock (${activeProduct.stockQty} units)`
                        : 'Out of Stock'}
                    </p>
                  </div>
                </div>

                {/* Size & Quantity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1.5">
                      Available Size / Fit
                    </label>
                    <select
                      value={selectedSize}
                      onChange={(e) => setSelectedSize(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#0B0908] border border-[#3E3127] text-sm text-[#FAF5EA]"
                    >
                      {activeProduct.availableSizes.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#C8B9A6] mb-1.5">
                      Quantity
                    </label>
                    <div className="flex items-center border border-[#3E3127] bg-[#0B0908] w-fit">
                      <button
                        type="button"
                        onClick={() => setQty((q) => Math.max(1, q - 1))}
                        className="p-2.5 text-[#C8B9A6] hover:bg-[#1E1814]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="px-4 text-sm font-mono tabular-nums text-[#FAF5EA]">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setQty((q) => Math.min(Math.max(1, activeProduct.stockQty), q + 1))
                        }
                        className="p-2.5 text-[#C8B9A6] hover:bg-[#1E1814]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={activeProduct.stockQty <= 0}
                    onClick={() => {
                      onAddToCart(activeProduct, qty, selectedSize);
                      setActiveProduct(null);
                    }}
                    className="flex-1 py-3 px-5 bg-[#191410] border border-[#C99E46] text-[#E6C27A] text-sm font-medium hover:bg-[#C99E46]/15 disabled:opacity-50 flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    Add to Cart
                  </button>
                  <button
                    type="button"
                    disabled={activeProduct.stockQty <= 0}
                    onClick={() => {
                      onBuyNow(activeProduct, qty, selectedSize);
                      setActiveProduct(null);
                    }}
                    className="flex-1 py-3 px-5 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] disabled:opacity-50 whitespace-nowrap transition-colors"
                  >
                    Buy Now
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(activeProduct)}
                    className={`py-3 px-4 border text-sm flex items-center gap-1.5 transition-colors ${
                      wishlistIds.has(activeProduct.id)
                        ? 'border-[#C99E46] bg-[#C99E46] text-[#0B0908]'
                        : 'border-[#3E3127] bg-[#0B0908] text-[#C8B9A6]'
                    }`}
                  >
                    <Heart
                      className="w-4 h-4"
                      fill={wishlistIds.has(activeProduct.id) ? 'currentColor' : 'none'}
                    />
                    {wishlistIds.has(activeProduct.id) ? 'Saved' : 'Wishlist'}
                  </button>
                </div>

                {/* Delivery & Return Policies */}
                <div className="border-t border-[#2B221B] pt-4 space-y-2 text-xs text-[#C8B9A6]">
                  <p className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#E6C27A] shrink-0" />
                    Insured Sequel / BlueDart Vault Delivery in 4–6 business days. Free above{' '}
                    {formatINR(storeSettings.freeDeliveryThreshold)}.
                  </p>
                  <p className="flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-[#E6C27A] shrink-0" />
                    {storeSettings.returnPolicyText}
                  </p>
                  <p className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#E6C27A] shrink-0" />
                    BIS 916 Hallmark & Gemstone Authenticity Certificate included.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
