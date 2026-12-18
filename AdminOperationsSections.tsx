import React, { useEffect, useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  AdminActivityLog,
  Coupon,
  Order,
  QuizQuestion,
  QuizRewardTier,
  SupportConversation,
  SupportMessage,
  UserProfile,
} from '../../types';
import { formatINR, SAMPLE_CATEGORIES } from '../../data/seedCatalog';
import {
  deleteCoupon,
  fetchSupportMessages,
  logAdminAction,
  saveCoupon,
} from '../../services/firestoreService';

export const AdminCustomersSection: React.FC<{
  customers: UserProfile[];
  orders: Order[];
  adminEmail: string;
  adminId: string;
  onRefresh: () => Promise<void>;
}> = ({ customers, orders, adminEmail, adminId, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<UserProfile | null>(null);

  const filtered = customers.filter((c) => {
    if (statusFilter !== 'all' && c.accountStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.uid.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleToggleBlock = async (cust: UserProfile) => {
    const nextStatus = cust.accountStatus === 'active' ? 'blocked' : 'active';
    try {
      await updateDoc(doc(db, 'users', cust.uid), {
        accountStatus: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction({
        adminId,
        adminEmail,
        action: `${nextStatus === 'blocked' ? 'Blocked' : 'Unblocked'} customer`,
        targetCollection: 'users',
        targetId: cust.uid,
        details: `Customer ${cust.email} set to ${nextStatus}`,
        createdAt: new Date().toISOString(),
      });
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${cust.uid}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-neutral-200 p-4 flex flex-wrap gap-3 items-center justify-between">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer name, email, or ID..."
          className="px-3 py-2 border border-neutral-300 text-xs w-full sm:w-72"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-2 border border-neutral-300 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      <div className="bg-white border border-neutral-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <th className="p-3">Customer ID</th>
              <th className="p-3">Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Registered</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Orders</th>
              <th className="p-3 text-right">Total Purchases</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-neutral-500">
                  No registered customers found.
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const custOrders = orders.filter((o) => o.userId === c.uid);
                const spent = custOrders
                  .filter((o) => o.orderStatus !== 'Cancelled')
                  .reduce((s, o) => s + o.totalAmount, 0);
                return (
                  <tr key={c.uid} className="border-b border-neutral-100">
                    <td className="p-3 font-mono">{c.uid.slice(0, 10)}</td>
                    <td className="p-3 font-medium">{c.fullName}</td>
                    <td className="p-3">{c.email}</td>
                    <td className="p-3 font-mono">{new Date(c.createdAt).toLocaleDateString()}</td>
                    <td className="p-3">
                      <span
                        className={`font-medium ${
                          c.accountStatus === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {c.accountStatus}
                      </span>
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums">{custOrders.length}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{formatINR(spent)}</td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(c)}
                        className="text-[#8A611C] underline"
                      >
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBlock(c)}
                        className="text-neutral-700 underline"
                      >
                        {c.accountStatus === 'active' ? 'Block' : 'Unblock'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-300 max-w-2xl w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-neutral-200 pb-3">
              <h3 className="text-lg font-semibold">
                Order History — {selectedCustomer.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="text-xs underline"
              >
                Close
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
              {orders.filter((o) => o.userId === selectedCustomer.uid).length === 0 ? (
                <p className="text-neutral-500">No orders placed by this customer.</p>
              ) : (
                orders
                  .filter((o) => o.userId === selectedCustomer.uid)
                  .map((o) => (
                    <div key={o.id} className="border border-neutral-200 p-3 flex justify-between">
                      <div>
                        <p className="font-mono font-semibold">{o.orderNumber}</p>
                        <p className="text-neutral-600">
                          {new Date(o.createdAt).toLocaleDateString()} · {o.orderStatus} ·{' '}
                          {o.paymentStatus}
                        </p>
                      </div>
                      <p className="font-mono font-semibold">{formatINR(o.totalAmount)}</p>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCouponsSection: React.FC<{
  coupons: Coupon[];
  onRefresh: () => Promise<void>;
}> = ({ coupons, onRefresh }) => {
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState(10);
  const [maxDiscountAmount, setMaxDiscountAmount] = useState(25000);
  const [minPurchaseAmount, setMinPurchaseAmount] = useState(30000);
  const [applicableCategory, setApplicableCategory] = useState('All');
  const [expiryDate, setExpiryDate] = useState('2027-12-31');
  const [usageLimit, setUsageLimit] = useState(100);
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setSaving(true);
    try {
      const id = `cpn_${code.trim().toLowerCase()}_${Date.now().toString().slice(-4)}`;
      await saveCoupon({
        id,
        code: code.trim().toUpperCase(),
        description: description.trim() || `${discountValue}% Heritage Privilege`,
        discountType,
        discountValue: Number(discountValue),
        maxDiscountAmount: Number(maxDiscountAmount),
        minPurchaseAmount: Number(minPurchaseAmount),
        applicableCategory,
        expiryDate,
        usageLimit: Number(usageLimit),
        usedCount: 0,
        active: true,
        source: 'admin',
        createdAt: new Date().toISOString(),
      });
      setCode('');
      setDescription('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (c: Coupon) => {
    await saveCoupon({ ...c, active: !c.active });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await deleteCoupon(id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="bg-white border border-neutral-200 p-5 space-y-4">
        <h2 className="text-base font-semibold">Create Promotional Coupon</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Code (e.g. MUHURTHAM15)"
            className="px-3 py-2 border border-neutral-300 font-mono uppercase"
          />
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'fixed')}
            className="px-3 py-2 border border-neutral-300"
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Fixed INR (₹)</option>
          </select>
          <input
            type="number"
            min={1}
            value={discountValue}
            onChange={(e) => setDiscountValue(Number(e.target.value))}
            placeholder="Discount value"
            className="px-3 py-2 border border-neutral-300 font-mono"
          />
          <input
            type="number"
            min={0}
            value={minPurchaseAmount}
            onChange={(e) => setMinPurchaseAmount(Number(e.target.value))}
            placeholder="Min Purchase INR"
            className="px-3 py-2 border border-neutral-300 font-mono"
          />
          <input
            type="number"
            min={0}
            value={maxDiscountAmount}
            onChange={(e) => setMaxDiscountAmount(Number(e.target.value))}
            placeholder="Max Discount INR"
            className="px-3 py-2 border border-neutral-300 font-mono"
          />
          <select
            value={applicableCategory}
            onChange={(e) => setApplicableCategory(e.target.value)}
            className="px-3 py-2 border border-neutral-300"
          >
            <option value="All">All Categories</option>
            {SAMPLE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="px-3 py-2 border border-neutral-300 font-mono"
          />
          <input
            type="number"
            min={1}
            value={usageLimit}
            onChange={(e) => setUsageLimit(Number(e.target.value))}
            placeholder="Usage Limit"
            className="px-3 py-2 border border-neutral-300 font-mono"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="sm:col-span-2 lg:col-span-3 px-3 py-2 border border-neutral-300"
          />
          <button
            type="submit"
            disabled={saving}
            className="py-2 bg-[#161210] text-[#E6C27A] font-medium"
          >
            {saving ? 'Saving...' : 'Create Coupon'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-neutral-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <th className="p-3">Code</th>
              <th className="p-3">Source</th>
              <th className="p-3">Discount</th>
              <th className="p-3">Min Order</th>
              <th className="p-3">Category</th>
              <th className="p-3">Usage</th>
              <th className="p-3">Expiry</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {coupons.map((c) => (
              <tr key={c.id} className="border-b border-neutral-100">
                <td className="p-3 font-mono font-semibold">{c.code}</td>
                <td className="p-3">{c.source}</td>
                <td className="p-3 font-mono">
                  {c.discountType === 'percentage' ? `${c.discountValue}%` : formatINR(c.discountValue)}
                </td>
                <td className="p-3 font-mono">{formatINR(c.minPurchaseAmount)}</td>
                <td className="p-3">{c.applicableCategory || 'All'}</td>
                <td className="p-3 font-mono">
                  {c.usedCount}/{c.usageLimit}
                </td>
                <td className="p-3 font-mono">{c.expiryDate}</td>
                <td className="p-3">{c.active ? 'Active' : 'Inactive'}</td>
                <td className="p-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => handleToggle(c)}
                    className="text-[#8A611C] underline"
                  >
                    {c.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(c.id)}
                    className="text-red-700 underline"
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
  );
};

export const AdminQuizSection: React.FC<{
  questions: QuizQuestion[];
  rewards: QuizRewardTier[];
  coupons: Coupon[];
  onRefresh: () => Promise<void>;
}> = ({ questions, rewards, coupons, onRefresh }) => {
  const [questionText, setQuestionText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIndex, setCorrectIndex] = useState(0);
  const [points, setPoints] = useState(4);

  // New Reward Tier
  const [tierTitle, setTierTitle] = useState('');
  const [reqPoints, setReqPoints] = useState(15);
  const [discPct, setDiscPct] = useState(12);
  const [maxDisc, setMaxDisc] = useState(25000);
  const [minCart, setMinCart] = useState(50000);
  const [validityDays, setValidityDays] = useState(30);
  const [maxUses, setMaxUses] = useState(1);

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `q_${Date.now()}`;
    await setDoc(doc(db, 'quiz_questions', id), {
      question: questionText.trim(),
      options: [optA.trim(), optB.trim(), optC.trim(), optD.trim()],
      correctIndex: Number(correctIndex),
      points: Number(points),
      active: true,
      createdAt: new Date().toISOString(),
    });
    setQuestionText('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    await onRefresh();
  };

  const handleToggleQuestion = async (q: QuizQuestion) => {
    await updateDoc(doc(db, 'quiz_questions', q.id), { active: !q.active });
    await onRefresh();
  };

  const handleSaveTier = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `tier_${Date.now()}`;
    await setDoc(doc(db, 'quiz_rewards', id), {
      title: tierTitle.trim(),
      requiredPoints: Number(reqPoints),
      discountPercentage: Number(discPct),
      maxDiscountAmount: Number(maxDisc),
      minCartValue: Number(minCart),
      validityDays: Number(validityDays),
      maxUsesPerUser: Number(maxUses),
      active: true,
      createdAt: new Date().toISOString(),
    });
    setTierTitle('');
    await onRefresh();
  };

  const handleToggleTier = async (t: QuizRewardTier) => {
    await updateDoc(doc(db, 'quiz_rewards', t.id), { active: !t.active });
    await onRefresh();
  };

  const quizRewardCoupons = coupons.filter((c) => c.source === 'quiz_reward');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Add Quiz Question */}
        <form onSubmit={handleAddQuestion} className="bg-white border border-neutral-200 p-5 space-y-3 text-xs">
          <h3 className="text-base font-semibold">Add Quiz Question</h3>
          <input
            type="text"
            required
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="Question prompt..."
            className="w-full px-3 py-2 border border-neutral-300"
          />
          <div className="grid grid-cols-2 gap-2">
            <input required value={optA} onChange={(e) => setOptA(e.target.value)} placeholder="Option A" className="px-3 py-2 border border-neutral-300" />
            <input required value={optB} onChange={(e) => setOptB(e.target.value)} placeholder="Option B" className="px-3 py-2 border border-neutral-300" />
            <input required value={optC} onChange={(e) => setOptC(e.target.value)} placeholder="Option C" className="px-3 py-2 border border-neutral-300" />
            <input required value={optD} onChange={(e) => setOptD(e.target.value)} placeholder="Option D" className="px-3 py-2 border border-neutral-300" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={correctIndex}
              onChange={(e) => setCorrectIndex(Number(e.target.value))}
              className="px-3 py-2 border border-neutral-300"
            >
              <option value={0}>Correct: Option A</option>
              <option value={1}>Correct: Option B</option>
              <option value={2}>Correct: Option C</option>
              <option value={3}>Correct: Option D</option>
            </select>
            <input
              type="number"
              min={1}
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
              placeholder="Points"
              className="px-3 py-2 border border-neutral-300 font-mono"
            />
          </div>
          <button type="submit" className="px-4 py-2 bg-[#161210] text-[#E6C27A] font-medium">
            Save Question
          </button>
        </form>

        {/* Add Quiz Reward Tier */}
        <form onSubmit={handleSaveTier} className="bg-white border border-neutral-200 p-5 space-y-3 text-xs">
          <h3 className="text-base font-semibold">Configure Quiz Reward Coupon Rule</h3>
          <input
            type="text"
            required
            value={tierTitle}
            onChange={(e) => setTierTitle(e.target.value)}
            placeholder="Tier Title (e.g. Golden Scholar 15%)"
            className="w-full px-3 py-2 border border-neutral-300"
          />
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-neutral-500">Req. Points</label>
              <input type="number" min={1} value={reqPoints} onChange={(e) => setReqPoints(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-500">Discount %</label>
              <input type="number" min={1} max={90} value={discPct} onChange={(e) => setDiscPct(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-500">Max Discount ₹</label>
              <input type="number" min={0} value={maxDisc} onChange={(e) => setMaxDisc(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-500">Min Cart ₹</label>
              <input type="number" min={0} value={minCart} onChange={(e) => setMinCart(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-500">Validity Days</label>
              <input type="number" min={1} value={validityDays} onChange={(e) => setValidityDays(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-500">Uses / User</label>
              <input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} className="w-full px-2.5 py-1.5 border border-neutral-300 font-mono" />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 bg-[#161210] text-[#E6C27A] font-medium">
            Save Reward Rule
          </button>
        </form>
      </div>

      {/* Existing Questions */}
      <div className="bg-white border border-neutral-200 p-5">
        <h3 className="text-base font-semibold mb-3">Quiz Questions ({questions.length})</h3>
        <div className="divide-y divide-neutral-100 text-xs">
          {questions.map((q) => (
            <div key={q.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-neutral-900">{q.question}</p>
                <p className="text-neutral-500 mt-0.5">
                  Answer: {q.options[q.correctIndex]} · {q.points} pts ·{' '}
                  {q.active ? 'Active' : 'Inactive'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleQuestion(q)}
                className="text-[#8A611C] underline shrink-0"
              >
                {q.active ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Existing Reward Tiers & Issued Stats */}
      <div className="bg-white border border-neutral-200 p-5 space-y-3">
        <h3 className="text-base font-semibold">
          Quiz Reward Tiers & Issued Coupons ({quizRewardCoupons.length} issued)
        </h3>
        <div className="divide-y divide-neutral-100 text-xs">
          {rewards.map((t) => (
            <div key={t.id} className="py-2.5 flex items-center justify-between gap-4">
              <div>
                <span className="font-semibold">{t.title}</span> — {t.requiredPoints} pts ={' '}
                {t.discountPercentage}% off (max {formatINR(t.maxDiscountAmount)}, min cart{' '}
                {formatINR(t.minCartValue)})
              </div>
              <button
                type="button"
                onClick={() => handleToggleTier(t)}
                className="text-[#8A611C] underline"
              >
                {t.active ? 'Disable' : 'Enable'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AdminSupportSection: React.FC<{
  conversations: SupportConversation[];
  adminId: string;
  adminEmail: string;
  onRefresh: () => Promise<void>;
}> = ({ conversations, adminId, adminEmail, onRefresh }) => {
  const [filter, setFilter] = useState<'all' | 'Pending' | 'Open' | 'Resolved'>('all');
  const [activeConv, setActiveConv] = useState<SupportConversation | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [agentName, setAgentName] = useState('Bridal Concierge Desk');

  const filtered = conversations.filter((c) => (filter === 'all' ? true : c.status === filter));

  const openThread = async (c: SupportConversation) => {
    setActiveConv(c);
    setAgentName(c.assignedAgent || 'Bridal Concierge Desk');
    const msgs = await fetchSupportMessages(c.id, c.customerId);
    setMessages(msgs);
    if (c.unreadForAdmin) {
      await updateDoc(doc(db, 'support_conversations', c.id), { unreadForAdmin: false });
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    const now = new Date().toISOString();
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'support_messages', msgId), {
      conversationId: activeConv.id,
      customerId: activeConv.customerId,
      senderId: adminId,
      senderRole: 'admin',
      senderName: agentName.trim() || 'Bridal Concierge',
      text: replyText.trim().slice(0, 2000),
      createdAt: now,
    });
    await updateDoc(doc(db, 'support_conversations', activeConv.id), {
      status: 'Open',
      assignedAgent: agentName.trim() || 'Bridal Concierge',
      unreadForAdmin: false,
      unreadForCustomer: true,
      lastMessagePreview: replyText.trim().slice(0, 180),
      updatedAt: now,
    });
    await logAdminAction({
      adminId,
      adminEmail,
      action: 'Replied to support thread',
      targetCollection: 'support_conversations',
      targetId: activeConv.id,
      details: `Privacy-safe reply sent to ${activeConv.customerAlias}`,
      createdAt: now,
    });
    setReplyText('');
    const msgs = await fetchSupportMessages(activeConv.id, activeConv.customerId);
    setMessages(msgs);
    await onRefresh();
  };

  const handleResolve = async () => {
    if (!activeConv) return;
    await updateDoc(doc(db, 'support_conversations', activeConv.id), {
      status: 'Resolved',
      unreadForAdmin: false,
      updatedAt: new Date().toISOString(),
    });
    await onRefresh();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 bg-white border border-neutral-200">
        <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Support Inbox</h3>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="px-2.5 py-1 border border-neutral-300 text-xs"
          >
            <option value="all">All</option>
            <option value="Pending">Pending</option>
            <option value="Open">Open</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>
        <div className="divide-y divide-neutral-100 max-h-[500px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-6 text-xs text-neutral-500">No conversations match this filter.</p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openThread(c)}
                className={`w-full text-left p-4 hover:bg-neutral-50 ${
                  activeConv?.id === c.id ? 'bg-[#FAF0F1]' : ''
                }`}
              >
                <div className="flex justify-between text-xs font-semibold">
                  <span>{c.customerAlias}</span>
                  <span className="text-[#8A611C]">{c.status}</span>
                </div>
                <p className="text-xs font-medium text-neutral-800 mt-0.5">{c.subject}</p>
                <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                  {c.lastMessagePreview}
                </p>
                {c.unreadForAdmin && (
                  <span className="text-[10px] font-semibold text-[#8A611C]">Unread message</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-7 bg-white border border-neutral-200 flex flex-col min-h-[460px]">
        {!activeConv ? (
          <div className="flex-1 flex items-center justify-center p-8 text-xs text-neutral-500">
            Select a customer conversation to respond. (Private phone numbers and residential
            addresses are strictly masked.)
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">
                  {activeConv.subject} — {activeConv.customerAlias}
                </p>
                <p className="text-[11px] font-mono text-neutral-500">
                  Internal Patron ID: {activeConv.customerId} (Contact details hidden)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Assigned agent"
                  className="px-2.5 py-1 border border-neutral-300 text-xs w-40"
                />
                {activeConv.status !== 'Resolved' && (
                  <button
                    type="button"
                    onClick={handleResolve}
                    className="px-3 py-1 bg-emerald-700 text-white text-xs"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[340px] bg-neutral-50">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 border max-w-[85%] text-xs ${
                    m.senderRole === 'admin'
                      ? 'ml-auto bg-[#2B1618] text-white border-[#2B1618]'
                      : 'mr-auto bg-white border-neutral-200'
                  }`}
                >
                  <div className="flex justify-between gap-4 opacity-75 text-[10px] mb-1">
                    <span>{m.senderName}</span>
                    <span className="font-mono">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p>{m.text}</p>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendReply} className="p-3 border-t border-neutral-200 flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a concierge reply..."
                className="flex-1 px-3 py-2 border border-neutral-300 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-[#161210] text-[#E6C27A] text-xs font-medium"
              >
                Send Reply
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export const AdminSecurityAndLogsSection: React.FC<{
  bearerToken: string;
  activityLogs: AdminActivityLog[];
}> = ({ bearerToken, activityLogs }) => {
  const [loginLogs, setLoginLogs] = useState<
    { id: string; email: string; method: string; success: boolean; timestamp: string }[]
  >([]);
  const [emails, setEmails] = useState<
    { id: string; to: string; subject: string; template: string; status: string; timestamp: string }[]
  >([]);

  useEffect(() => {
    if (!bearerToken) return;
    fetch('/api/admin/login-logs', {
      headers: { Authorization: `Bearer ${bearerToken}` },
    })
      .then((r) => (r.ok ? r.json() : { logs: [] }))
      .then((d) => setLoginLogs(d.logs || []))
      .catch(() => {});

    fetch('/api/emails/outbox', {
      headers: { Authorization: `Bearer ${bearerToken}` },
    })
      .then((r) => (r.ok ? r.json() : { emails: [] }))
      .then((d) => setEmails(d.emails || []))
      .catch(() => {});
  }, [bearerToken]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-neutral-200 p-5">
        <h3 className="text-base font-semibold mb-3">
          Transactional Email Dispatch Log ({emails.length})
        </h3>
        {emails.length === 0 ? (
          <p className="text-xs text-neutral-500">
            No transactional emails dispatched in this server session yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-neutral-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Template</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {emails.map((e) => (
                  <tr key={e.id} className="border-b border-neutral-100">
                    <td className="py-2 pr-3 font-mono">{new Date(e.timestamp).toLocaleTimeString()}</td>
                    <td className="py-2 pr-3">{e.to}</td>
                    <td className="py-2 pr-3 font-mono">{e.template}</td>
                    <td className="py-2 pr-3">{e.subject}</td>
                    <td className="py-2 font-mono">{e.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200 p-5">
          <h3 className="text-base font-semibold mb-3">Admin Activity Logs</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {activityLogs.length === 0 ? (
              <p className="text-neutral-500">No admin mutations logged yet.</p>
            ) : (
              activityLogs.map((l) => (
                <div key={l.id} className="border-b border-neutral-100 pb-2">
                  <p className="font-medium">
                    {l.action} · <span className="font-mono">{l.targetCollection}/{l.targetId}</span>
                  </p>
                  <p className="text-neutral-500">
                    {l.adminEmail} · {new Date(l.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-neutral-200 p-5">
          <h3 className="text-base font-semibold mb-3">Server Admin Login Activity</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {loginLogs.length === 0 ? (
              <p className="text-neutral-500">No login events recorded.</p>
            ) : (
              loginLogs.map((l) => (
                <div key={l.id} className="border-b border-neutral-100 pb-2 flex justify-between">
                  <div>
                    <p className="font-medium">{l.email}</p>
                    <p className="text-neutral-500 font-mono">{l.method}</p>
                  </div>
                  <div className="text-right">
                    <span className={l.success ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                      {l.success ? 'Success' : 'Failed'}
                    </span>
                    <p className="text-neutral-500 font-mono">{new Date(l.timestamp).toLocaleTimeString()}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
