import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  FolderTree,
  Globe,
  Package,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { AUTHORIZED_ADMIN_EMAIL, db } from '../../firebase';
import {
  AdminUser,
  Category,
  InventoryItem,
  Order,
  PaymentRecord,
  PaymentStatus,
  Product,
  StoreSetting,
  WebsiteContent,
} from '../../types';
import { formatINR } from '../../data/seedCatalog';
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
} from '../../utils/jewelleryImages';
import { uploadCategoryImageToStorage } from '../../services/storageService';
import { JewelleryImage } from '../JewelleryImage';
import {
  deleteCategoryAdmin,
  logAdminAction,
  saveCategoryAdmin,
  saveInventoryItemAdmin,
  saveStoreSettings,
  saveWebsiteContent,
  updatePaymentStatusAdmin,
  updateServerOrderStatusAdmin,
} from '../../services/firestoreService';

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

// 1. Category Management Module
export const AdminCategoriesSection: React.FC<{
  categories: Category[];
  products: Product[];
  adminEmail: string;
  adminId: string;
  onRefresh: () => Promise<void>;
  onCatalogUpdated: () => Promise<void>;
}> = ({ categories, products, adminEmail, adminId, onRefresh, onCatalogUpdated }) => {
  const [search, setSearch] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [displayOrder, setDisplayOrder] = useState(categories.length + 1);
  const [imageUrl, setImageUrl] = useState(IMG_TEMPLE_JEWELLERY);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const resetForm = () => {
    setEditingCatId(null);
    setName('');
    setDescription('');
    setDisplayOrder(categories.length + 1);
    setImageUrl(IMG_TEMPLE_JEWELLERY);
    setActive(true);
  };

  const handleEdit = (cat: Category) => {
    setEditingCatId(cat.id);
    setName(cat.name);
    setDescription(cat.description);
    setDisplayOrder(cat.displayOrder);
    setImageUrl(cat.imageUrl);
    setActive(cat.active);
    setNotice(null);
  };

  const handleCategoryImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setNotice(null);
    try {
      const targetId =
        editingCatId ||
        `cat-${(name.trim() || 'collection').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const uploadedUrl = await uploadCategoryImageToStorage({ categoryId: targetId, file });
      setImageUrl(uploadedUrl);
      setNotice('Category image uploaded to Firebase Storage.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Category image upload failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const id = editingCatId || `cat-${slug || Date.now()}`;
      const existingCat = categories.find((c) => c.id === id);
      await saveCategoryAdmin({
        id,
        name: name.trim(),
        slug: slug || id,
        description: description.trim() || 'Handcrafted South Indian heritage collection.',
        imageUrl: imageUrl.trim() || getCategorySpecificImage(id, name.trim()),
        displayOrder: Number(displayOrder) || 1,
        active,
        createdAt: existingCat?.createdAt || new Date().toISOString(),
      });
      await logAdminAction({
        adminId,
        adminEmail,
        action: editingCatId ? 'Updated category' : 'Created category',
        targetCollection: 'categories',
        targetId: id,
        details: name.trim(),
        createdAt: new Date().toISOString(),
      });
      resetForm();
      await onRefresh();
      await onCatalogUpdated();
      setNotice('Category saved to Firestore.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    await deleteCategoryAdmin(cat.id);
    await logAdminAction({
      adminId,
      adminEmail,
      action: 'Deleted category',
      targetCollection: 'categories',
      targetId: cat.id,
      details: cat.name,
      createdAt: new Date().toISOString(),
    });
    await onRefresh();
    await onCatalogUpdated();
  };

  const filtered = categories.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-[#A97822]" />
            <h2 className="text-base font-semibold text-[#161210]">
              {editingCatId ? 'Edit Jewellery Category' : 'Add New Jewellery Category'}
            </h2>
          </div>
          {editingCatId && (
            <button type="button" onClick={resetForm} className="text-[#8A611C] underline">
              Cancel Edit
            </button>
          )}
        </div>

        {notice && <p className="text-emerald-700 font-medium">{notice}</p>}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            required
            value={name}
            onChange={(e) => {
              const nextName = e.target.value;
              setName(nextName);
              if (!editingCatId && (!imageUrl || imageUrl.startsWith('/src/assets/images/'))) {
                setImageUrl(getCategorySpecificImage(undefined, nextName));
              }
            }}
            placeholder="Category Name (e.g. Temple Necklaces)"
            className="md:col-span-2 px-3 py-2 bg-white border border-[#D8CBB3] focus:outline-none focus:border-[#A97822]"
          />
          <input
            type="number"
            min={1}
            value={displayOrder}
            onChange={(e) => setDisplayOrder(Number(e.target.value))}
            placeholder="Display Order"
            className="px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
          />
          <select
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="px-3 py-2 bg-white border border-[#D8CBB3]"
          >
            {GALLERY_PRESETS.map((g) => (
              <option key={g.url} value={g.url}>
                Photo: {g.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4 p-3 bg-[#FAF6EE] border border-[#E3D9C6]">
          <div className="w-16 h-12 overflow-hidden border border-[#D8CBB3] bg-[#14100E] shrink-0">
            <JewelleryImage src={imageUrl} alt={name || 'Category'} categoryName={name || 'Jewellery'} />
          </div>
          <input
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="Category Image URL or upload to Firebase Storage"
            className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-[#D8CBB3]"
          />
          <label className="px-3.5 py-2 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/60 cursor-pointer font-medium">
            {uploadingImage ? 'Uploading...' : 'Upload Category Image'}
            <input
              type="file"
              accept="image/*"
              disabled={uploadingImage}
              onChange={handleCategoryImageUpload}
              className="hidden"
            />
          </label>
        </div>

        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Heritage description for this collection..."
          className="w-full px-3 py-2 bg-white border border-[#D8CBB3] focus:outline-none focus:border-[#A97822]"
        />

        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[#4A3D33]">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Visible on Storefront
          </label>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/50 font-semibold flex items-center gap-1.5 hover:bg-[#261F1B] disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : editingCatId ? 'Update Category' : 'Add Category'}
          </button>
        </div>
      </form>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex items-center justify-between gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search categories..."
          className="px-3 py-2 bg-white border border-[#D8CBB3] text-xs w-full sm:w-72"
        />
        <span className="text-xs font-mono text-[#6A5B4D]">{filtered.length} categories</span>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E3D9C6] bg-[#FAF6EE] text-[#5C4D40]">
              <th className="p-3">Order</th>
              <th className="p-3">Photo</th>
              <th className="p-3">Category</th>
              <th className="p-3">Description</th>
              <th className="p-3 text-right">Products</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const prodCount = products.filter((p) => p.categoryId === c.id).length;
              return (
                <tr key={c.id} className="border-b border-[#EFE8DA]">
                  <td className="p-3 font-mono">{c.displayOrder}</td>
                  <td className="p-2.5">
                    <div className="w-12 h-9 overflow-hidden border border-[#D8CBB3] bg-[#14100E]">
                      <JewelleryImage src={c.imageUrl} alt={c.name} categoryName={c.name} />
                    </div>
                  </td>
                  <td className="p-3 font-semibold text-[#161210]">{c.name}</td>
                  <td className="p-3 text-[#5C4D40] max-w-md truncate">{c.description}</td>
                  <td className="p-3 text-right font-mono tabular-nums">{prodCount}</td>
                  <td className="p-3">
                    <span className={c.active ? 'text-emerald-700 font-medium' : 'text-[#8C3B3B]'}>
                      {c.active ? 'Active' : 'Hidden'}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-3">
                    <button
                      type="button"
                      onClick={() => handleEdit(c)}
                      className="text-[#8A611C] underline font-medium"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="text-[#8C1D24] underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 2. Inventory Management Module
export const AdminInventorySection: React.FC<{
  products: Product[];
  inventory: InventoryItem[];
  adminEmail: string;
  adminId: string;
  onRefresh: () => Promise<void>;
  onCatalogUpdated: () => Promise<void>;
}> = ({ products, inventory, adminEmail, adminId, onRefresh, onCatalogUpdated }) => {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [savingId, setSavingId] = useState<string | null>(null);

  const merged = products.map((p) => {
    const inv = inventory.find((i) => i.productId === p.id);
    return {
      productId: p.id,
      sku: p.sku,
      productName: p.name,
      categoryName: p.categoryName,
      stockQty: inv?.stockQty ?? p.stockQty,
      lowStockThreshold: inv?.lowStockThreshold ?? 5,
      reservedQty: inv?.reservedQty ?? 0,
      updatedAt: inv?.updatedAt ?? p.updatedAt,
    } satisfies InventoryItem;
  });

  const filtered = merged.filter((item) => {
    if (stockFilter === 'low' && item.stockQty > item.lowStockThreshold) return false;
    if (stockFilter === 'out' && item.stockQty > 0) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.productName.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const lowCount = merged.filter((i) => i.stockQty > 0 && i.stockQty <= i.lowStockThreshold).length;
  const outCount = merged.filter((i) => i.stockQty <= 0).length;
  const totalUnits = merged.reduce((s, i) => s + i.stockQty, 0);

  const handleAdjustStock = async (item: InventoryItem, nextStock: number, nextThreshold?: number) => {
    setSavingId(item.productId);
    const clampedStock = Math.max(0, nextStock);
    const now = new Date().toISOString();
    try {
      await saveInventoryItemAdmin({
        ...item,
        stockQty: clampedStock,
        lowStockThreshold: nextThreshold ?? item.lowStockThreshold,
        updatedAt: now,
      });
      await updateDoc(doc(db, 'products', item.productId), {
        stockQty: clampedStock,
        updatedAt: now,
      }).catch(() => {});
      await logAdminAction({
        adminId,
        adminEmail,
        action: 'Updated inventory stock',
        targetCollection: 'inventory',
        targetId: item.productId,
        details: `${item.sku} stock set to ${clampedStock}`,
        createdAt: now,
      });
      await onRefresh();
      await onCatalogUpdated();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Tracked SKUs', value: String(merged.length) },
          { label: 'Total Vault Units', value: String(totalUnits) },
          { label: 'Low Stock Alerts', value: String(lowCount) },
          { label: 'Out of Stock', value: String(outCount) },
        ].map((k) => (
          <div key={k.label} className="bg-[#FFFDF9] border border-[#DFD4BE] p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#6A5B4D]">{k.label}</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#161210] mt-1">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search SKU, piece name, category..."
          className="px-3 py-2 bg-white border border-[#D8CBB3] w-full sm:w-72"
        />
        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
          className="px-3 py-2 bg-white border border-[#D8CBB3]"
        >
          <option value="all">All Inventory ({merged.length})</option>
          <option value="low">Low Stock ({lowCount + outCount})</option>
          <option value="out">Out of Stock ({outCount})</option>
        </select>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E3D9C6] bg-[#FAF6EE] text-[#5C4D40]">
              <th className="p-3">SKU</th>
              <th className="p-3">Jewellery Piece</th>
              <th className="p-3">Category</th>
              <th className="p-3 text-right">Threshold</th>
              <th className="p-3 text-right">Available Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Quick Restock</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const isOut = item.stockQty <= 0;
              const isLow = item.stockQty > 0 && item.stockQty <= item.lowStockThreshold;
              return (
                <tr key={item.productId} className="border-b border-[#EFE8DA]">
                  <td className="p-3 font-mono">{item.sku}</td>
                  <td className="p-3 font-medium text-[#161210]">{item.productName}</td>
                  <td className="p-3 text-[#5C4D40]">{item.categoryName}</td>
                  <td className="p-3 text-right font-mono">{item.lowStockThreshold}</td>
                  <td className="p-3 text-right font-mono font-semibold tabular-nums">
                    {item.stockQty}
                  </td>
                  <td className="p-3">
                    <span
                      className={`font-medium ${
                        isOut ? 'text-[#8C1D24]' : isLow ? 'text-[#A97822]' : 'text-emerald-700'
                      }`}
                    >
                      {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      type="button"
                      disabled={savingId === item.productId || item.stockQty <= 0}
                      onClick={() => handleAdjustStock(item, item.stockQty - 1)}
                      className="px-2 py-1 border border-[#D8CBB3] hover:bg-[#FAF6EE] disabled:opacity-40"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={savingId === item.productId}
                      onClick={() => handleAdjustStock(item, item.stockQty + 1)}
                      className="px-2 py-1 border border-[#D8CBB3] hover:bg-[#FAF6EE]"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      disabled={savingId === item.productId}
                      onClick={() => handleAdjustStock(item, item.stockQty + 5)}
                      className="px-2.5 py-1 bg-[#161210] text-[#E6C27A] font-medium"
                    >
                      +5 Restock
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 3. Payment Status Management Module
export const AdminPaymentsSection: React.FC<{
  payments: PaymentRecord[];
  orders: Order[];
  adminEmail: string;
  adminId: string;
  bearerToken: string;
  onRefresh: () => Promise<void>;
}> = ({ payments, orders, adminEmail, adminId, bearerToken, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const combinedRows = orders.map((o) => {
    const pay = payments.find((p) => p.orderId === o.id);
    return {
      paymentId: pay?.id || null,
      orderId: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      amount: pay?.amount ?? o.totalAmount,
      method: pay?.method ?? o.paymentMethod,
      gatewayOrderId: pay?.gatewayOrderId || '—',
      gatewayPaymentId: pay?.gatewayPaymentId || '—',
      status: o.paymentStatus,
      recordStatus: pay?.status || null,
      createdAt: pay?.createdAt ?? o.createdAt,
    };
  });

  const filtered = combinedRows.filter((r) => {
    if (statusFilter !== 'All' && r.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.orderNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerEmail.toLowerCase().includes(q) ||
        r.gatewayPaymentId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const paidTotal = combinedRows
    .filter((r) => r.status === 'Paid')
    .reduce((s, r) => s + r.amount, 0);
  const pendingTotal = combinedRows
    .filter((r) => r.status === 'Pending' || r.status === 'COD Pending')
    .reduce((s, r) => s + r.amount, 0);

  const handleSetStatus = async (
    row: (typeof combinedRows)[number],
    nextStatus: PaymentStatus
  ) => {
    setUpdatingId(row.orderId);
    const nextRecordStatus: PaymentRecord['status'] =
      nextStatus === 'Paid'
        ? 'Verified'
        : nextStatus === 'COD Pending'
          ? 'COD Pending'
          : nextStatus === 'Refunded'
            ? 'Refunded'
            : nextStatus === 'Failed'
              ? 'Failed'
              : 'Pending';
    try {
      const updatedOnServer = await updateServerOrderStatusAdmin(
        bearerToken,
        row.orderId,
        undefined,
        nextStatus
      );
      if (!updatedOnServer) {
        await updatePaymentStatusAdmin(row.paymentId, row.orderId, nextRecordStatus, nextStatus);
      }
      await logAdminAction({
        adminId,
        adminEmail,
        action: `Updated payment status to ${nextStatus}`,
        targetCollection: 'payments',
        targetId: row.paymentId || row.orderId,
        details: `Order ${row.orderNumber} marked ${nextStatus}`,
        createdAt: new Date().toISOString(),
      });
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Transactions', value: String(combinedRows.length) },
          { label: 'Settled / Paid Volume', value: formatINR(paidTotal) },
          { label: 'Pending / COD Due', value: formatINR(pendingTotal) },
          {
            label: 'Refunded / Failed',
            value: String(
              combinedRows.filter((r) => r.status === 'Refunded' || r.status === 'Failed').length
            ),
          },
        ].map((k) => (
          <div key={k.label} className="bg-[#FFFDF9] border border-[#DFD4BE] p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#6A5B4D]">{k.label}</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#161210] mt-1">
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Order #, Customer, Gateway Payment ID..."
          className="px-3 py-2 bg-white border border-[#D8CBB3] w-full sm:w-80"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 bg-white border border-[#D8CBB3]"
        >
          <option value="All">All Payment Statuses</option>
          {(['Paid', 'COD Pending', 'Pending', 'Failed', 'Refunded'] as PaymentStatus[]).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E3D9C6] bg-[#FAF6EE] text-[#5C4D40]">
              <th className="p-3">Order #</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Method</th>
              <th className="p-3">Transaction Ref</th>
              <th className="p-3 text-right">Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Reconcile</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-[#6A5B4D]">
                  No payment records match current filters.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.orderId} className="border-b border-[#EFE8DA]">
                  <td className="p-3 font-mono font-semibold">{r.orderNumber}</td>
                  <td className="p-3">
                    <p className="font-medium text-[#161210]">{r.customerName}</p>
                    <p className="text-[11px] text-[#6A5B4D]">{r.customerEmail}</p>
                  </td>
                  <td className="p-3">{r.method}</td>
                  <td className="p-3 font-mono text-[11px]">{r.gatewayPaymentId}</td>
                  <td className="p-3 text-right font-mono font-semibold tabular-nums">
                    {formatINR(r.amount)}
                  </td>
                  <td className="p-3">
                    <span
                      className={`font-semibold ${
                        r.status === 'Paid'
                          ? 'text-emerald-700'
                          : r.status === 'Failed' || r.status === 'Refunded'
                            ? 'text-[#8C1D24]'
                            : 'text-[#A97822]'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <select
                      disabled={updatingId === r.orderId}
                      value={r.status}
                      onChange={(e) => handleSetStatus(r, e.target.value as PaymentStatus)}
                      className="px-2 py-1 bg-white border border-[#D8CBB3] text-xs"
                    >
                      {(['Pending', 'COD Pending', 'Paid', 'Failed', 'Refunded'] as PaymentStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 4. Website Content Management Module
export const AdminWebsiteContentSection: React.FC<{
  websiteContent: WebsiteContent;
  storeSettings: StoreSetting;
  adminEmail: string;
  adminId: string;
  onRefresh: () => Promise<void>;
  onCatalogUpdated: () => Promise<void>;
}> = ({
  websiteContent,
  storeSettings,
  adminEmail,
  adminId,
  onRefresh,
  onCatalogUpdated,
}) => {
  const [contentForm, setContentForm] = useState<WebsiteContent>(websiteContent);
  const [settingsForm, setSettingsForm] = useState<StoreSetting>(storeSettings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    const now = new Date().toISOString();
    try {
      await Promise.all([
        saveWebsiteContent({ ...contentForm, id: 'storefront', updatedAt: now }),
        saveStoreSettings({ ...settingsForm, updatedAt: now }),
      ]);
      await logAdminAction({
        adminId,
        adminEmail,
        action: 'Updated website storefront content & store policies',
        targetCollection: 'website_content',
        targetId: 'storefront',
        details: contentForm.heroHeadline,
        createdAt: now,
      });
      await onRefresh();
      await onCatalogUpdated();
      setSavedNotice('Storefront copy, heritage story, contact details & store rules published.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6 text-xs">
      {savedNotice && (
        <div className="p-3.5 bg-[#EFF7F1] border border-[#B8D9C1] text-[#1D5C34] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#EFE8DA] pb-3">
          <Globe className="w-4 h-4 text-[#A97822]" />
          <h2 className="text-base font-semibold text-[#161210]">
            Hero Banner & Announcement Bar
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-[#5C4D40] mb-1 font-medium">
              Top Announcement Banner
            </label>
            <input
              value={contentForm.announcementText}
              onChange={(e) =>
                setContentForm({ ...contentForm, announcementText: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Hero Kicker</label>
            <input
              value={contentForm.heroKicker}
              onChange={(e) => setContentForm({ ...contentForm, heroKicker: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Hero Headline</label>
            <input
              value={contentForm.heroHeadline}
              onChange={(e) => setContentForm({ ...contentForm, heroHeadline: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#5C4D40] mb-1 font-medium">Hero Subheadline</label>
            <textarea
              rows={2}
              value={contentForm.heroSubheadline}
              onChange={(e) =>
                setContentForm({ ...contentForm, heroSubheadline: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
        </div>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#161210] border-b border-[#EFE8DA] pb-3">
          About Our Heritage & Atelier Contact Information
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Heritage Kicker</label>
            <input
              value={contentForm.heritageKicker}
              onChange={(e) =>
                setContentForm({ ...contentForm, heritageKicker: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Heritage Headline</label>
            <input
              value={contentForm.heritageHeadline}
              onChange={(e) =>
                setContentForm({ ...contentForm, heritageHeadline: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#5C4D40] mb-1 font-medium">Heritage Paragraph 1</label>
            <textarea
              rows={2}
              value={contentForm.heritageParagraph1}
              onChange={(e) =>
                setContentForm({ ...contentForm, heritageParagraph1: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#5C4D40] mb-1 font-medium">Heritage Paragraph 2</label>
            <textarea
              rows={2}
              value={contentForm.heritageParagraph2}
              onChange={(e) =>
                setContentForm({ ...contentForm, heritageParagraph2: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Flagship Atelier Address</label>
            <input
              value={contentForm.atelierAddress}
              onChange={(e) =>
                setContentForm({ ...contentForm, atelierAddress: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Concierge Phone</label>
            <input
              value={contentForm.conciergePhone}
              onChange={(e) =>
                setContentForm({ ...contentForm, conciergePhone: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Boutique Hours</label>
            <input
              value={contentForm.conciergeHours}
              onChange={(e) =>
                setContentForm({ ...contentForm, conciergeHours: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1 font-medium">Concierge Email</label>
            <input
              value={contentForm.conciergeEmail}
              onChange={(e) =>
                setContentForm({ ...contentForm, conciergeEmail: e.target.value })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3]"
            />
          </div>
        </div>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#161210] border-b border-[#EFE8DA] pb-3">
          Storefront Policy & Shipping Thresholds
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[#5C4D40] mb-1">Return Window (Days)</label>
            <input
              type="number"
              value={settingsForm.returnWindowDays}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, returnWindowDays: Number(e.target.value) })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1">Exchange Window (Days)</label>
            <input
              type="number"
              value={settingsForm.exchangeWindowDays}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, exchangeWindowDays: Number(e.target.value) })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
            />
          </div>
          <div>
            <label className="block text-[#5C4D40] mb-1">Free Delivery Min ₹</label>
            <input
              type="number"
              value={settingsForm.freeDeliveryThreshold}
              onChange={(e) =>
                setSettingsForm({
                  ...settingsForm,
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
              value={settingsForm.standardDeliveryCharge}
              onChange={(e) =>
                setSettingsForm({
                  ...settingsForm,
                  standardDeliveryCharge: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 bg-white border border-[#D8CBB3] font-mono"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/50 font-semibold hover:bg-[#261F1B] disabled:opacity-50"
        >
          {saving ? 'Publishing Storefront Changes...' : 'Save & Publish Website Content'}
        </button>
      </div>
    </form>
  );
};

// 5. Sole Administrator Security Profile Module
export const AdminProfileSection: React.FC<{
  adminEmail: string;
  adminId: string;
  admins?: AdminUser[];
  onRefresh?: () => Promise<void>;
  onAdminLogout: () => Promise<void>;
}> = ({ adminEmail, adminId, onAdminLogout }) => {
  return (
    <div className="space-y-6 text-xs">
      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#A97822]">
            <UserCheck className="w-4 h-4" />
            <span className="uppercase tracking-[0.2em] text-[11px] font-semibold">
              Verified Sole Administrator Profile
            </span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#161210]">{adminEmail}</h2>
          <p className="text-[#5C4D40] font-mono">Firebase UID: {adminId}</p>
          <p className="text-emerald-700 font-medium flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Role: Sole Authorized Super Administrator · Firebase Auth & Server Token Verified
          </p>
        </div>
        <button
          type="button"
          onClick={onAdminLogout}
          className="px-5 py-2.5 bg-[#161210] text-[#E6C27A] border border-[#C99E46]/60 font-semibold hover:bg-[#261F1B]"
        >
          Secure Admin Logout
        </button>
      </div>

      <div className="bg-[#FFFDF9] border border-[#DFD4BE] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-[#A97822]" />
          <h3 className="text-base font-semibold text-[#161210]">
            Single-Admin Access Control Policy
          </h3>
        </div>

        <div className="border border-[#E3D9C6] bg-[#FAF6EE] p-4 flex flex-wrap justify-between items-center gap-3">
          <div>
            <p className="font-semibold text-[#161210] text-sm">{AUTHORIZED_ADMIN_EMAIL}</p>
            <p className="text-[#5C4D40] mt-0.5">
              Exclusively authorized email enforced across Firebase Security Rules, Firebase
              Storage rules, and server session exchange. Self-registration is permanently disabled.
            </p>
          </div>
          <span className="font-mono text-emerald-700 font-semibold">Sole Active Admin</span>
        </div>
      </div>
    </div>
  );
};
