import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Box,
  CreditCard,
  FolderTree,
  Globe,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Tag,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AdminActivityLog,
  AdminUser,
  Category,
  Coupon,
  ExchangeRequest,
  InventoryItem,
  Order,
  OrderStatus,
  PaymentRecord,
  Product,
  QuizQuestion,
  QuizRewardTier,
  RefundRecord,
  ReturnRequest,
  StoreSetting,
  SupportConversation,
  UserProfile,
  WebsiteContent,
} from '../types';
import {
  DEFAULT_STORE_SETTINGS,
  DEFAULT_WEBSITE_CONTENT,
  formatINR,
} from '../data/seedCatalog';
import {
  getCategorySpecificImage,
  IMG_ANTIQUE_JEWELLERY,
  IMG_BANGLES,
  IMG_BRIDAL_JEWELLERY,
  IMG_CHAINS,
  IMG_GOLD_EARRINGS,
  IMG_GOLD_NECKLACES,
  IMG_HARAM,
  IMG_JHUMKAS,
  IMG_PENDANTS,
  IMG_RINGS,
  IMG_TEMPLE_JEWELLERY,
  IMG_VADDANAM,
} from '../utils/jewelleryImages';
import { uploadProductImagesToStorage } from '../services/storageService';
import { JewelleryImage } from './JewelleryImage';
import {
  fetchAllAdmins,
  fetchAllCouponsAdmin,
  fetchAllInventoryAdmin,
  fetchAllOrdersAdmin,
  fetchAllPaymentsAdmin,
  fetchCategories,
  fetchProducts,
  fetchQuizQuestions,
  fetchQuizRewards,
  fetchServerOrdersAdmin,
  fetchStoreSettings,
  fetchSupportConversations,
  fetchWebsiteContent,
  logAdminAction,
  saveStoreSettings,
  sendTransactionalEmail,
  syncSampleCatalogToFirestore,
  updateServerOrderStatusAdmin,
} from '../services/firestoreService';
import {
  AdminOverviewSection,
  AdminReturnAnalyticsSection,
  AdminSalesAnalyticsSection,
} from './admin/AdminAnalyticsSections';
import {
  AdminCouponsSection,
  AdminCustomersSection,
  AdminQuizSection,
  AdminSecurityAndLogsSection,
  AdminSupportSection,
} from './admin/AdminOperationsSections';
import {
  AdminCategoriesSection,
  AdminInventorySection,
  AdminPaymentsSection,
  AdminProfileSection,
  AdminWebsiteContentSection,
} from './admin/AdminCatalogAndCmsSections';

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'orders'
  | 'payments'
  | 'customers'
  | 'sales'
  | 'returns'
  | 'coupons'
  | 'quiz'
  | 'support'
  | 'content'
  | 'profile'
  | 'security';

const TRACKING_STAGES: OrderStatus[] = [
  'Order Placed',
  'Order Confirmed',
  'Processing',
  'Jewellery Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

const GALLERY_PRESETS = [
  { label: 'Temple Jewellery', url: IMG_TEMPLE_JEWELLERY },
  { label: 'Gold Necklaces', url: IMG_GOLD_NECKLACES },
  { label: 'Haram', url: IMG_HARAM },
  { label: 'Jhumkas', url: IMG_JHUMKAS },
  { label: 'Gold Earrings', url: IMG_GOLD_EARRINGS },
  { label: 'Bangles', url: IMG_BANGLES },
  { label: 'Vaddanam', url: IMG_VADDANAM },
  { label: 'Rings', url: IMG_RINGS },
  { label: 'Pendants', url: IMG_PENDANTS },
  { label: 'Bridal Jewellery', url: IMG_BRIDAL_JEWELLERY },
  { label: 'Antique Jewellery', url: IMG_ANTIQUE_JEWELLERY },
  { label: 'Chains', url: IMG_CHAINS },
];

interface Props {
  adminEmail: string;
  adminId: string;
  bearerToken: string;
  onExitToStorefront: () => void;
  onAdminLogout: () => Promise<void>;
  onCatalogUpdated: () => Promise<void>;
}

export const AdminDashboard: React.FC<Props> = ({
  adminEmail,
  adminId,
  bearerToken,
  onExitToStorefront,
  onAdminLogout,
  onCatalogUpdated,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  // Real Firestore State
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [rewardTiers, setRewardTiers] = useState<QuizRewardTier[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [exchanges, setExchanges] = useState<ExchangeRequest[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [activityLogs, setActivityLogs] = useState<AdminActivityLog[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSetting>(DEFAULT_STORE_SETTINGS);
  const [websiteContent, setWebsiteContent] = useState<WebsiteContent>(DEFAULT_WEBSITE_CONTENT);

  // Product Search & Filter + Editor Form
  const [prodSearch, setProdSearch] = useState('');
  const [prodFilterCat, setProdFilterCat] = useState('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('cat-temple-jewellery');
  const [prodType, setProdType] = useState('Temple Haram');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState(185000);
  const [prodDiscount, setProdDiscount] = useState<number | ''>('');
  const [prodWeight, setProdWeight] = useState(52.5);
  const [prodPurity, setProdPurity] = useState('22K (916 BIS Hallmarked)');
  const [prodStones, setProdStones] = useState('Natural Kempu Rubies & Pearls');
  const [prodSizes, setProdSizes] = useState('18 Inches, 20 Inches');
  const [prodStock, setProdStock] = useState(8);
  const [prodImage, setProdImage] = useState(IMG_TEMPLE_JEWELLERY);
  const [prodGalleryExtra, setProdGalleryExtra] = useState('');
  const [uploadingProductImages, setUploadingProductImages] = useState(false);
  const [productImageNotice, setProductImageNotice] = useState<string | null>(null);
  const [prodFeatured, setProdFeatured] = useState(true);
  const [prodBestSeller, setProdBestSeller] = useState(false);
  const [prodNewArrival, setProdNewArrival] = useState(true);
  const [prodTrending, setProdTrending] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Order Management Filters
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('All');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<string>('All');
  const [trackingNote, setTrackingNote] = useState('');
  const [trackingLocation, setTrackingLocation] = useState('Chennai Heritage Hub');

  // Return/Exchange Rejection Note
  const [rejectionNote, setRejectionNote] = useState('');

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        cats,
        prods,
        invList,
        ords,
        payList,
        serverOrderData,
        cpns,
        qns,
        rwds,
        convs,
        settings,
        content,
        adminList,
        usersSnap,
        retSnap,
        excSnap,
        refSnap,
        logsSnap,
      ] = await Promise.all([
        fetchCategories(),
        fetchProducts(),
        fetchAllInventoryAdmin(),
        fetchAllOrdersAdmin(),
        fetchAllPaymentsAdmin(),
        fetchServerOrdersAdmin(bearerToken),
        fetchAllCouponsAdmin(),
        fetchQuizQuestions(),
        fetchQuizRewards(),
        fetchSupportConversations(undefined, true),
        fetchStoreSettings(),
        fetchWebsiteContent(),
        fetchAllAdmins(),
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'return_requests'), limit(150))),
        getDocs(query(collection(db, 'exchange_requests'), limit(150))),
        getDocs(query(collection(db, 'refunds'), limit(150))),
        getDocs(query(collection(db, 'admin_activity_logs'), limit(100))),
      ]);

      const mergedOrdersMap = new Map<string, Order>();
      [...ords, ...serverOrderData.orders].forEach((o) => mergedOrdersMap.set(o.id, o));
      const mergedOrders = Array.from(mergedOrdersMap.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );

      const mergedPaymentsMap = new Map<string, PaymentRecord>();
      [...payList, ...serverOrderData.payments].forEach((p) => mergedPaymentsMap.set(p.id, p));
      const mergedPayments = Array.from(mergedPaymentsMap.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );

      setCategories(cats);
      setProducts(prods);
      setInventory(invList);
      setOrders(mergedOrders);
      setPayments(mergedPayments);
      setCoupons(cpns);
      setQuestions(qns);
      setRewardTiers(rwds);
      setConversations(convs);
      setStoreSettings(settings);
      setWebsiteContent(content);
      setAdmins(adminList);
      setCustomers(usersSnap.docs.map((d) => d.data() as UserProfile));
      setReturns(retSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, 'id'>) })));
      setExchanges(excSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExchangeRequest, 'id'>) })));
      setRefunds(refSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundRecord, 'id'>) })));
      setActivityLogs(
        logsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminActivityLog, 'id'>) }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    } finally {
      setLoading(false);
    }
  }, [bearerToken]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  const handleSeedCatalog = async () => {
    setSeeding(true);
    setSeedNotice(null);
    try {
      const count = await syncSampleCatalogToFirestore();
      await logAdminAction({
        adminId,
        adminEmail,
        action: 'Published sample catalog to Firestore',
        targetCollection: 'products',
        targetId: 'batch',
        details: `Synced ${count} categories and products`,
        createdAt: new Date().toISOString(),
      });
      await loadAllAdminData();
      await onCatalogUpdated();
      setSeedNotice(`Synced ${count} heritage categories & sample products to Cloud Firestore.`);
    } finally {
      setSeeding(false);
    }
  };

  const resetProductForm = () => {
    setEditingId(null);
    setProdName('');
    setProdSku('');
    setProdDesc('');
    setProdPrice(185000);
    setProdDiscount('');
    setProdWeight(52.5);
    setProdStock(8);
    setProdImage(getCategorySpecificImage(prodCategoryId));
    setProdGalleryExtra('');
    setProductImageNotice(null);
  };

  const handleProductFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadingProductImages(true);
    setProductImageNotice(null);
    try {
      const targetProdId = editingId || `prod_${Date.now()}`;
      if (!editingId) {
        // Keep consistent product ID for Firebase Storage path until saved
      }
      const urls = await uploadProductImagesToStorage({
        categoryId: prodCategoryId,
        productId: targetProdId,
        files,
      });
      if (urls.length > 0) {
        const currentExtras = prodGalleryExtra
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const isCurrentPreset = !prodImage || prodImage.startsWith('/src/assets/images/');
        if (isCurrentPreset) {
          setProdImage(urls[0]);
          const remaining = [...currentExtras, ...urls.slice(1)];
          setProdGalleryExtra(remaining.join(', '));
        } else {
          setProdGalleryExtra([...currentExtras, ...urls].join(', '));
        }
        setProductImageNotice(`Uploaded ${urls.length} image(s) to Firebase Storage.`);
      }
    } catch (err) {
      setProductImageNotice(
        err instanceof Error ? err.message : 'Firebase Storage upload failed. Check storage rules.'
      );
    } finally {
      setUploadingProductImages(false);
      e.target.value = '';
    }
  };

  const handleEditProduct = (p: Product) => {
    setEditingId(p.id);
    setProdName(p.name);
    setProdSku(p.sku);
    setProdCategoryId(p.categoryId);
    setProdType(p.jewelleryType);
    setProdDesc(p.description);
    setProdPrice(p.priceInr);
    setProdDiscount(p.discountPrice ?? '');
    setProdWeight(p.weightGrams);
    setProdPurity(p.goldPurity);
    setProdStones(p.stoneDetails);
    setProdSizes(p.availableSizes.join(', '));
    setProdStock(p.stockQty);
    setProdImage(p.imageUrl);
    setProdGalleryExtra(p.galleryImages.slice(1).join(', '));
    setProdFeatured(p.isFeatured);
    setProdBestSeller(p.isBestSeller);
    setProdNewArrival(p.isNewArrival);
    setProdTrending(p.isTrending);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProduct(true);
    const now = new Date().toISOString();
    const id = editingId || `prod_${Date.now()}`;
    const cat = categories.find((c) => c.id === prodCategoryId) || categories[0];
    const extraUrls = prodGalleryExtra
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const gallery = [prodImage.trim(), ...extraUrls].slice(0, 10);
    const sizes = prodSizes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: Product = {
      id,
      sku: prodSku.trim() || `AAR-${Date.now().toString().slice(-4)}`,
      name: prodName.trim(),
      categoryId: cat?.id || prodCategoryId,
      categoryName: cat?.name || 'Temple Jewellery',
      jewelleryType: prodType.trim() || 'Temple Jewellery',
      description: prodDesc.trim() || 'Handcrafted 22K South Indian heritage ornament.',
      priceInr: Number(prodPrice),
      ...(prodDiscount !== '' && Number(prodDiscount) > 0
        ? { discountPrice: Number(prodDiscount) }
        : {}),
      weightGrams: Number(prodWeight),
      goldPurity: prodPurity.trim(),
      stoneDetails: prodStones.trim(),
      availableSizes: sizes.length > 0 ? sizes : ['Standard'],
      stockQty: Number(prodStock),
      imageUrl: prodImage.trim(),
      galleryImages: gallery,
      isFeatured: prodFeatured,
      isBestSeller: prodBestSeller,
      isNewArrival: prodNewArrival,
      isTrending: prodTrending,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'products', id), payload);
      await setDoc(doc(db, 'inventory', id), {
        productId: id,
        sku: payload.sku,
        productName: payload.name,
        categoryName: payload.categoryName,
        stockQty: payload.stockQty,
        lowStockThreshold: 5,
        reservedQty: 0,
        updatedAt: now,
      } satisfies InventoryItem);
      await logAdminAction({
        adminId,
        adminEmail,
        action: editingId ? 'Updated product' : 'Created product',
        targetCollection: 'products',
        targetId: id,
        details: `${payload.name} (${formatINR(payload.priceInr)})`,
        createdAt: now,
      });
      resetProductForm();
      await loadAllAdminData();
      await onCatalogUpdated();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      await deleteDoc(doc(db, 'products', p.id));
      await logAdminAction({
        adminId,
        adminEmail,
        action: 'Deleted product',
        targetCollection: 'products',
        targetId: p.id,
        details: p.name,
        createdAt: new Date().toISOString(),
      });
      await loadAllAdminData();
      await onCatalogUpdated();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${p.id}`);
    }
  };

  const handleUpdateOrderTracking = async (order: Order, nextStatus: OrderStatus) => {
    const now = new Date().toISOString();
    const trkId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const note = trackingNote.trim() || `Order status updated to "${nextStatus}" by atelier.`;

    try {
      const nextPaymentStatus =
        nextStatus === 'Delivered' && order.paymentMethod === 'Cash on Delivery (COD)'
          ? 'Paid'
          : order.paymentStatus;

      const updatedOnServer = await updateServerOrderStatusAdmin(
        bearerToken,
        order.id,
        nextStatus,
        nextPaymentStatus
      );

      if (!updatedOnServer) {
        await updateDoc(doc(db, 'orders', order.id), {
          orderStatus: nextStatus,
          paymentStatus: nextPaymentStatus,
          updatedAt: now,
        });

        await setDoc(doc(db, 'tracking_updates', trkId), {
          orderId: order.id,
          orderNumber: order.orderNumber,
          userId: order.userId,
          status: nextStatus,
          note,
          location: trackingLocation.trim() || 'Chennai Atelier',
          updatedBy: adminEmail,
          createdAt: now,
        });
      }

      await logAdminAction({
        adminId,
        adminEmail,
        action: `Updated order status to ${nextStatus}`,
        targetCollection: 'orders',
        targetId: order.id,
        details: `Order ${order.orderNumber} -> ${nextStatus}`,
        createdAt: now,
      });

      const emailTemplate =
        nextStatus === 'Shipped' || nextStatus === 'Out for Delivery'
          ? 'shipping_update'
          : nextStatus === 'Delivered'
            ? 'delivery_confirmation'
            : nextStatus === 'Cancelled'
              ? 'cancellation_confirmation'
              : 'order_status_update';

      await sendTransactionalEmail({
        to: order.customerEmail,
        subject: `Order ${order.orderNumber} Update: ${nextStatus}`,
        template: emailTemplate,
        preview: `${note} (${trackingLocation})`,
      });

      setTrackingNote('');
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleProcessReturn = async (
    ret: ReturnRequest,
    nextStatus: ReturnRequest['status'],
    initiateRefund = false
  ) => {
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'return_requests', ret.id), {
        status: nextStatus,
        ...(nextStatus === 'Rejected' && rejectionNote.trim()
          ? { rejectionReason: rejectionNote.trim() }
          : {}),
        updatedAt: now,
      });

      if (initiateRefund) {
        const refId = `rfd_${Date.now()}`;
        await setDoc(doc(db, 'refunds', refId), {
          orderId: ret.orderId,
          returnRequestId: ret.id,
          userId: ret.userId,
          amount: ret.refundAmount,
          method: 'Original Payment Method / Bank NEFT',
          status: 'Completed',
          referenceId: `RFD-${Date.now().toString().slice(-6)}`,
          processedBy: adminEmail,
          createdAt: now,
          updatedAt: now,
        } satisfies Omit<RefundRecord, 'id'>);

        await updateDoc(doc(db, 'orders', ret.orderId), {
          paymentStatus: 'Refunded',
          updatedAt: now,
        });
      }

      const order = orders.find((o) => o.id === ret.orderId);
      if (order) {
        await sendTransactionalEmail({
          to: order.customerEmail,
          subject: `Return Request ${nextStatus} — ${ret.orderNumber}`,
          template: initiateRefund ? 'refund_update' : 'return_update',
          preview: `Your return request for ${ret.productName} is now ${nextStatus}.`,
        });
      }

      setRejectionNote('');
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `return_requests/${ret.id}`);
    }
  };

  const handleProcessExchange = async (
    ex: ExchangeRequest,
    nextStatus: ExchangeRequest['status']
  ) => {
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'exchange_requests', ex.id), {
        status: nextStatus,
        ...(nextStatus === 'Rejected' && rejectionNote.trim()
          ? { rejectionReason: rejectionNote.trim() }
          : {}),
        updatedAt: now,
      });
      const order = orders.find((o) => o.id === ex.orderId);
      if (order) {
        await sendTransactionalEmail({
          to: order.customerEmail,
          subject: `Exchange Request ${nextStatus} — ${ex.orderNumber}`,
          template: 'exchange_update',
          preview: `Your exchange for ${ex.productName} (${ex.requestedVariant}) is ${nextStatus}.`,
        });
      }
      setRejectionNote('');
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `exchange_requests/${ex.id}`);
    }
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Dashboard Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'products', label: 'Product Management', icon: <Box className="w-4 h-4" /> },
    { id: 'categories', label: 'Category Management', icon: <FolderTree className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventory Management', icon: <Package className="w-4 h-4" /> },
    { id: 'orders', label: 'Order Management', icon: <PackageCheck className="w-4 h-4" /> },
    { id: 'payments', label: 'Payment Status', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'customers', label: 'Customer Management', icon: <Users className="w-4 h-4" /> },
    { id: 'sales', label: 'Revenue & Analytics', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'coupons', label: 'Offers & Discounts', icon: <Tag className="w-4 h-4" /> },
    { id: 'returns', label: 'Returns & Refunds', icon: <RotateCcw className="w-4 h-4" /> },
    { id: 'content', label: 'Website Content', icon: <Globe className="w-4 h-4" /> },
    { id: 'quiz', label: 'Quiz & Rewards', icon: <HelpCircle className="w-4 h-4" /> },
    { id: 'support', label: 'Support Desk', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'profile', label: 'Admin Profile', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'security', label: 'Security & Email Logs', icon: <Shield className="w-4 h-4" /> },
  ];

  const filteredProducts = products.filter((p) => {
    if (prodFilterCat !== 'All' && p.categoryId !== prodFilterCat) return false;
    if (prodSearch.trim()) {
      const q = prodSearch.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'All' && o.orderStatus !== orderStatusFilter) return false;
    if (orderPaymentFilter !== 'All' && o.paymentStatus !== orderPaymentFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F6F1E7] text-[#161210] flex flex-col lg:flex-row">
      {/* Luxury Black & Gold Sidebar */}
      <aside className="w-full lg:w-[270px] bg-[#110D0B] text-[#FAF6EE] shrink-0 flex flex-col justify-between border-r border-[#C99E46]/30">
        <div>
          <div className="p-6 border-b border-[#2D241E]">
            <p className="text-[10px] uppercase tracking-[0.24em] text-[#C99E46]">
              Atelier Command Console
            </p>
            <h1 className="font-display text-2xl font-semibold text-[#FAF6EE] mt-0.5">
              AARADHYA Admin
            </h1>
          </div>
          <nav className="p-3 space-y-1 max-h-[calc(100vh-220px)] overflow-y-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left border-l-2 ${
                  tab === item.id
                    ? 'bg-[#1F1814] border-[#C99E46] text-[#E6C27A]'
                    : 'border-transparent text-[#D6C8B8] hover:bg-[#1A1411] hover:text-[#FAF6EE]'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-[#2D241E] space-y-2 text-xs bg-[#0D0A09]">
          <p className="text-[#C99E46] font-mono text-[11px] truncate">{adminEmail}</p>
          <button
            type="button"
            onClick={onExitToStorefront}
            className="w-full py-2 px-3 bg-[#1E1713] text-[#FAF6EE] border border-[#3E3127] text-xs hover:border-[#C99E46]"
          >
            View Customer Storefront
          </button>
          <button
            type="button"
            onClick={onAdminLogout}
            className="w-full py-2 px-3 bg-[#C99E46] text-[#110D0B] font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-[#E6C27A]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Secure Logout
          </button>
        </div>
      </aside>

      {/* Main Luxury Cream Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-[#FAF6EE] border-b border-[#DFD4BE] px-6 py-4 flex items-center justify-between gap-4">
          <div className="text-xs text-[#6A5B4D]">
            AARADHYA Admin /{' '}
            <strong className="text-[#161210] font-semibold">
              {navItems.find((n) => n.id === tab)?.label}
            </strong>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="px-3 py-1.5 bg-[#FFFDF9] border border-[#D8CBB3] text-xs text-[#4A3D33] hover:border-[#C99E46]"
            >
              Profile
            </button>
            <button
              type="button"
              onClick={loadAllAdminData}
              className="px-3.5 py-1.5 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/40 text-xs font-medium flex items-center gap-1.5 hover:bg-[#261F1B]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Data
            </button>
          </div>
        </header>

        <main className="p-6 max-w-[1360px] w-full mx-auto space-y-6">
          {loading ? (
            <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-10 text-center text-xs text-[#5C4D40]">
              Loading live Firestore administrative records...
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <AdminOverviewSection
                  orders={orders}
                  customers={customers}
                  products={products}
                  returns={returns}
                  exchanges={exchanges}
                  refunds={refunds}
                  onSeedCatalog={handleSeedCatalog}
                  seeding={seeding}
                  seedNotice={seedNotice}
                />
              )}

              {tab === 'products' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleSaveProduct}
                    className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4 text-xs"
                  >
                    <div className="flex justify-between items-center">
                      <h2 className="text-base font-semibold text-[#161210]">
                        {editingId ? 'Edit Jewellery Product' : 'Add New Jewellery Product'}
                      </h2>
                      {editingId && (
                        <button
                          type="button"
                          onClick={resetProductForm}
                          className="text-xs text-[#8A611C] underline"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <input
                        required
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="Product Name"
                        className="md:col-span-2 px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <input
                        required
                        value={prodSku}
                        onChange={(e) => setProdSku(e.target.value)}
                        placeholder="SKU (e.g. AAR-TMP-201)"
                        className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                      />
                      <select
                        value={prodCategoryId}
                        onChange={(e) => {
                          const nextCat = e.target.value;
                          setProdCategoryId(nextCat);
                          if (!editingId && (!prodImage || prodImage.startsWith('/src/assets/images/'))) {
                            setProdImage(getCategorySpecificImage(nextCat));
                          }
                        }}
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <input
                        value={prodType}
                        onChange={(e) => setProdType(e.target.value)}
                        placeholder="Jewellery Type"
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <input
                        type="number"
                        required
                        min={100}
                        value={prodPrice}
                        onChange={(e) => setProdPrice(Number(e.target.value))}
                        placeholder="Price INR"
                        className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        value={prodDiscount}
                        onChange={(e) =>
                          setProdDiscount(e.target.value === '' ? '' : Number(e.target.value))
                        }
                        placeholder="Discount Price INR (optional)"
                        className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                      />
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        value={prodWeight}
                        onChange={(e) => setProdWeight(Number(e.target.value))}
                        placeholder="Weight (grams)"
                        className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                      />

                      <input
                        value={prodPurity}
                        onChange={(e) => setProdPurity(e.target.value)}
                        placeholder="Gold Purity"
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <input
                        value={prodStones}
                        onChange={(e) => setProdStones(e.target.value)}
                        placeholder="Stone Details"
                        className="md:col-span-2 px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={prodStock}
                        onChange={(e) => setProdStock(Number(e.target.value))}
                        placeholder="Stock Qty"
                        className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                      />

                      <input
                        value={prodSizes}
                        onChange={(e) => setProdSizes(e.target.value)}
                        placeholder="Sizes (comma separated)"
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <select
                        value={prodImage}
                        onChange={(e) => setProdImage(e.target.value)}
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      >
                        {GALLERY_PRESETS.map((g) => (
                          <option key={g.url} value={g.url}>
                            Studio Photo: {g.label}
                          </option>
                        ))}
                      </select>
                      <input
                        value={prodImage}
                        onChange={(e) => setProdImage(e.target.value)}
                        placeholder="Primary Image URL"
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                      <input
                        value={prodGalleryExtra}
                        onChange={(e) => setProdGalleryExtra(e.target.value)}
                        placeholder="Additional Gallery URLs (comma-sep)"
                        className="px-3 py-2 bg-white border border-[#D8CBB3]"
                      />
                    </div>

                    {/* Multi-Image Firebase Storage Uploader & Gallery Preview */}
                    <div className="p-4 bg-[#FAF6EE] border border-[#E3D9C6] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#161210]">
                            Product Images (Firebase Storage Multi-Upload)
                          </p>
                          <p className="text-[11px] text-[#5C4D40]">
                            Upload multiple product photos directly to Firebase Storage or manage gallery URLs.
                          </p>
                        </div>
                        <label className="px-4 py-2 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/60 cursor-pointer font-medium hover:bg-[#261F1B]">
                          {uploadingProductImages ? 'Uploading to Storage...' : 'Upload Product Photos'}
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            disabled={uploadingProductImages}
                            onChange={handleProductFilesUpload}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {productImageNotice && (
                        <p className="text-[11px] font-medium text-[#1D5C34]">{productImageNotice}</p>
                      )}

                      <div className="flex flex-wrap gap-3">
                        {[
                          prodImage.trim(),
                          ...prodGalleryExtra
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        ]
                          .filter(Boolean)
                          .map((imgUrl, idx) => (
                            <div
                              key={`${imgUrl}_${idx}`}
                              className="w-28 bg-white border border-[#D8CBB3] p-1.5 space-y-1"
                            >
                              <div className="w-full h-16 overflow-hidden bg-[#14100E]">
                                <JewelleryImage
                                  src={imgUrl}
                                  alt={prodName || 'Jewellery preview'}
                                  categoryName={
                                    categories.find((c) => c.id === prodCategoryId)?.name || 'Jewellery'
                                  }
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10px]">
                                {idx === 0 ? (
                                  <span className="font-semibold text-[#8A611C]">Primary</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const extras = prodGalleryExtra
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter((u) => u && u !== imgUrl);
                                      if (prodImage.trim()) extras.push(prodImage.trim());
                                      setProdImage(imgUrl);
                                      setProdGalleryExtra(extras.join(', '));
                                    }}
                                    className="text-[#8A611C] underline"
                                  >
                                    Make Primary
                                  </button>
                                )}
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const extras = prodGalleryExtra
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter((u) => u && u !== imgUrl);
                                      setProdGalleryExtra(extras.join(', '));
                                    }}
                                    className="text-[#8C1D24] underline"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={prodDesc}
                      onChange={(e) => setProdDesc(e.target.value)}
                      placeholder="Product description..."
                      className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={prodFeatured}
                            onChange={(e) => setProdFeatured(e.target.checked)}
                          />
                          Featured
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={prodBestSeller}
                            onChange={(e) => setProdBestSeller(e.target.checked)}
                          />
                          Best Seller
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={prodNewArrival}
                            onChange={(e) => setProdNewArrival(e.target.checked)}
                          />
                          New Arrival
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={prodTrending}
                            onChange={(e) => setProdTrending(e.target.checked)}
                          />
                          Trending
                        </label>
                      </div>
                      <button
                        type="submit"
                        disabled={savingProduct}
                        className="px-5 py-2.5 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/50 font-semibold flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {savingProduct ? 'Saving...' : editingId ? 'Update Product' : 'Add Product'}
                      </button>
                    </div>
                  </form>

                  {/* Product Search & Category Filter */}
                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <input
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      placeholder="Search product name, SKU, category..."
                      className="px-3 py-2 bg-white border border-[#D8CBB3] w-full sm:w-80"
                    />
                    <select
                      value={prodFilterCat}
                      onChange={(e) => setProdFilterCat(e.target.value)}
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    >
                      <option value="All">All Categories ({products.length})</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E3D9C6] bg-[#FAF6EE] text-[#5C4D40]">
                          <th className="p-3">Photo</th>
                          <th className="p-3">SKU</th>
                          <th className="p-3">Product</th>
                          <th className="p-3">Category</th>
                          <th className="p-3 text-right">Weight</th>
                          <th className="p-3 text-right">Price</th>
                          <th className="p-3 text-right">Stock</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredProducts.map((p) => (
                          <tr key={p.id} className="border-b border-[#EFE8DA]">
                            <td className="p-2.5">
                              <div className="w-12 h-9 overflow-hidden border border-[#D8CBB3] bg-[#14100E]">
                                <JewelleryImage
                                  src={p.imageUrl}
                                  alt={p.name}
                                  categoryName={p.categoryName}
                                  productId={p.id}
                                />
                              </div>
                            </td>
                            <td className="p-3 font-mono">{p.sku}</td>
                            <td className="p-3 font-medium text-[#161210]">{p.name}</td>
                            <td className="p-3 text-[#5C4D40]">{p.categoryName}</td>
                            <td className="p-3 text-right font-mono">{p.weightGrams} g</td>
                            <td className="p-3 text-right font-mono tabular-nums">
                              {formatINR(p.discountPrice ?? p.priceInr)}
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums">{p.stockQty}</td>
                            <td className="p-3 text-right space-x-3">
                              <button
                                type="button"
                                onClick={() => handleEditProduct(p)}
                                className="text-[#8A611C] underline font-medium"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p)}
                                className="text-[#8C1D24] underline"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {tab === 'categories' && (
                <AdminCategoriesSection
                  categories={categories}
                  products={products}
                  adminEmail={adminEmail}
                  adminId={adminId}
                  onRefresh={loadAllAdminData}
                  onCatalogUpdated={onCatalogUpdated}
                />
              )}

              {tab === 'inventory' && (
                <AdminInventorySection
                  products={products}
                  inventory={inventory}
                  adminEmail={adminEmail}
                  adminId={adminId}
                  onRefresh={loadAllAdminData}
                  onCatalogUpdated={onCatalogUpdated}
                />
              )}

              {tab === 'sales' && <AdminSalesAnalyticsSection orders={orders} products={products} />}

              {tab === 'orders' && (
                <div className="space-y-4">
                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
                    <input
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search Order ID, Customer..."
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    />
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => setOrderStatusFilter(e.target.value)}
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    >
                      <option value="All">All Order Statuses</option>
                      {TRACKING_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                      <option value="Cancelled">Cancelled</option>
                    </select>
                    <select
                      value={orderPaymentFilter}
                      onChange={(e) => setOrderPaymentFilter(e.target.value)}
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    >
                      <option value="All">All Payment Statuses</option>
                      <option value="Paid">Paid</option>
                      <option value="Pending">Pending</option>
                      <option value="COD Pending">COD Pending</option>
                      <option value="Failed">Failed</option>
                      <option value="Refunded">Refunded</option>
                    </select>
                    <input
                      value={trackingLocation}
                      onChange={(e) => setTrackingLocation(e.target.value)}
                      placeholder="Dispatch Hub Location"
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    />
                    <input
                      value={trackingNote}
                      onChange={(e) => setTrackingNote(e.target.value)}
                      placeholder="Tracking note (optional)"
                      className="px-3 py-2 bg-white border border-[#D8CBB3]"
                    />
                  </div>

                  {filteredOrders.length === 0 ? (
                    <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-10 text-center text-xs text-[#6A5B4D]">
                      No orders found matching current filters.
                    </div>
                  ) : (
                    filteredOrders.map((o) => (
                      <div key={o.id} className="bg-[#FFFDF9] border border-[#DFD4BE] p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DA] pb-3 text-xs">
                          <div>
                            <span className="font-mono font-semibold text-sm">{o.orderNumber}</span>
                            <span className="mx-2 text-[#9E8E7C]">·</span>
                            <span>
                              {o.customerName} ({o.customerEmail})
                            </span>
                            <span className="mx-2 text-[#9E8E7C]">·</span>
                            <span className="font-mono">
                              {new Date(o.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-4">
                            <span>
                              Payment: <strong>{o.paymentMethod}</strong> ({o.paymentStatus})
                            </span>
                            <span className="font-mono font-semibold text-sm text-[#8A611C]">
                              {formatINR(o.totalAmount)}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs text-[#5C4D40]">
                          Ship to: {o.shippingAddress}, {o.city}, {o.state} - {o.pincode} · Items:{' '}
                          {o.items.map((i) => `${i.name} (x${i.quantity})`).join(', ')}
                        </div>

                        <div className="pt-2">
                          <p className="text-[11px] font-semibold text-[#5C4D40] mb-2">
                            Click Stage to Update Live Customer Tracking & Send Email:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {TRACKING_STAGES.map((stage) => (
                              <button
                                key={stage}
                                type="button"
                                onClick={() => handleUpdateOrderTracking(o, stage)}
                                className={`px-3 py-1.5 text-[11px] border font-medium ${
                                  o.orderStatus === stage
                                    ? 'bg-[#161210] text-[#E6C27A] border-[#C99E46]'
                                    : 'bg-[#FAF6EE] text-[#161210] border-[#D8CBB3] hover:bg-[#EFE8DA]'
                                }`}
                              >
                                {stage}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => handleUpdateOrderTracking(o, 'Cancelled')}
                              className={`px-3 py-1.5 text-[11px] border font-medium ${
                                o.orderStatus === 'Cancelled'
                                  ? 'bg-[#8C1D24] text-white border-[#8C1D24]'
                                  : 'bg-white text-[#8C1D24] border-[#E5B4B4]'
                              }`}
                            >
                              Cancel Order
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'payments' && (
                <AdminPaymentsSection
                  payments={payments}
                  orders={orders}
                  adminEmail={adminEmail}
                  adminId={adminId}
                  bearerToken={bearerToken}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'customers' && (
                <AdminCustomersSection
                  customers={customers}
                  orders={orders}
                  adminEmail={adminEmail}
                  adminId={adminId}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'returns' && (
                <div className="space-y-6">
                  <AdminReturnAnalyticsSection
                    orders={orders}
                    returns={returns}
                    exchanges={exchanges}
                    refunds={refunds}
                  />

                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-5 space-y-3 text-xs">
                    <h3 className="text-base font-semibold">
                      Return, Exchange & Delivery Policy Rules
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[#5C4D40] mb-1">Return Window (Days)</label>
                        <input
                          type="number"
                          value={storeSettings.returnWindowDays}
                          onChange={(e) =>
                            setStoreSettings({
                              ...storeSettings,
                              returnWindowDays: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4D40] mb-1">Exchange Window (Days)</label>
                        <input
                          type="number"
                          value={storeSettings.exchangeWindowDays}
                          onChange={(e) =>
                            setStoreSettings({
                              ...storeSettings,
                              exchangeWindowDays: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4D40] mb-1">
                          Free Delivery Threshold ₹
                        </label>
                        <input
                          type="number"
                          value={storeSettings.freeDeliveryThreshold}
                          onChange={(e) =>
                            setStoreSettings({
                              ...storeSettings,
                              freeDeliveryThreshold: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[#5C4D40] mb-1">Delivery Charge ₹</label>
                        <input
                          type="number"
                          value={storeSettings.standardDeliveryCharge}
                          onChange={(e) =>
                            setStoreSettings({
                              ...storeSettings,
                              standardDeliveryCharge: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
                        />
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={storeSettings.returnPolicyText}
                      onChange={(e) =>
                        setStoreSettings({ ...storeSettings, returnPolicyText: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await saveStoreSettings(storeSettings);
                        await onCatalogUpdated();
                      }}
                      className="px-4 py-2 bg-[#161210] text-[#E6C27A] font-semibold"
                    >
                      Save Policy Rules
                    </button>
                  </div>

                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex items-center gap-3 text-xs">
                    <label className="font-medium shrink-0">Rejection Reason (if rejecting):</label>
                    <input
                      value={rejectionNote}
                      onChange={(e) => setRejectionNote(e.target.value)}
                      placeholder="e.g. Hallmark seal broken or outside return window"
                      className="flex-1 px-3 py-1.5 bg-white border border-[#D8CBB3]"
                    />
                  </div>

                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-5 space-y-3">
                    <h3 className="text-base font-semibold">
                      Manage Return Requests ({returns.length})
                    </h3>
                    {returns.map((r) => (
                      <div
                        key={r.id}
                        className="border border-[#E3D9C6] p-3 text-xs flex flex-wrap justify-between items-center gap-3"
                      >
                        <div>
                          <p className="font-semibold">
                            {r.productName} · {r.orderNumber} ({r.status})
                          </p>
                          <p className="text-[#5C4D40]">
                            Reason: {r.reason} · Refund: {formatINR(r.refundAmount)}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleProcessReturn(r, 'Approved')}
                            className="px-3 py-1 bg-emerald-700 text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessReturn(r, 'Picked Up')}
                            className="px-3 py-1 border border-[#D8CBB3]"
                          >
                            Mark Picked Up
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessReturn(r, 'Refunded', true)}
                            className="px-3 py-1 bg-[#161210] text-[#E6C27A]"
                          >
                            Issue Refund
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessReturn(r, 'Rejected')}
                            className="px-3 py-1 border border-[#E5B4B4] text-[#8C1D24]"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-5 space-y-3">
                    <h3 className="text-base font-semibold">
                      Manage Exchange Requests ({exchanges.length})
                    </h3>
                    {exchanges.map((ex) => (
                      <div
                        key={ex.id}
                        className="border border-[#E3D9C6] p-3 text-xs flex flex-wrap justify-between items-center gap-3"
                      >
                        <div>
                          <p className="font-semibold">
                            {ex.productName} · {ex.orderNumber} ({ex.status})
                          </p>
                          <p className="text-[#5C4D40]">
                            Requested Variant: {ex.requestedVariant} · Reason: {ex.reason}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleProcessExchange(ex, 'Approved')}
                            className="px-3 py-1 bg-emerald-700 text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessExchange(ex, 'Dispatched')}
                            className="px-3 py-1 border border-[#D8CBB3]"
                          >
                            Dispatched
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessExchange(ex, 'Completed')}
                            className="px-3 py-1 bg-[#161210] text-[#E6C27A]"
                          >
                            Completed
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessExchange(ex, 'Rejected')}
                            className="px-3 py-1 border border-[#E5B4B4] text-[#8C1D24]"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'coupons' && (
                <AdminCouponsSection coupons={coupons} onRefresh={loadAllAdminData} />
              )}

              {tab === 'content' && (
                <AdminWebsiteContentSection
                  websiteContent={websiteContent}
                  storeSettings={storeSettings}
                  adminEmail={adminEmail}
                  adminId={adminId}
                  onRefresh={loadAllAdminData}
                  onCatalogUpdated={onCatalogUpdated}
                />
              )}

              {tab === 'quiz' && (
                <AdminQuizSection
                  questions={questions}
                  rewards={rewardTiers}
                  coupons={coupons}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'support' && (
                <AdminSupportSection
                  conversations={conversations}
                  adminId={adminId}
                  adminEmail={adminEmail}
                  onRefresh={loadAllAdminData}
                />
              )}

              {tab === 'profile' && (
                <AdminProfileSection
                  adminEmail={adminEmail}
                  adminId={adminId}
                  admins={admins}
                  onRefresh={loadAllAdminData}
                  onAdminLogout={onAdminLogout}
                />
              )}

              {tab === 'security' && (
                <AdminSecurityAndLogsSection
                  bearerToken={bearerToken}
                  activityLogs={activityLogs}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
