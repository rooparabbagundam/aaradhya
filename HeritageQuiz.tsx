import React, { useMemo, useState } from 'react';
import { Award, Gift } from 'lucide-react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Coupon, QuizAttempt, QuizQuestion, QuizRewardTier, UserProfile } from '../types';
import { formatINR } from '../data/seedCatalog';

interface HeritageQuizProps {
  userProfile: UserProfile | null;
  questions: QuizQuestion[];
  rewardTiers: QuizRewardTier[];
  quizPoints: number;
  pastAttempts: QuizAttempt[];
  unlockedCoupons: Coupon[];
  onQuizCompleted: (attempt: QuizAttempt, newTotalPoints: number, newCoupon?: Coupon) => Promise<void> | void;
}

export const HeritageQuiz: React.FC<HeritageQuizProps> = ({
  userProfile,
  questions,
  rewardTiers,
  quizPoints,
  pastAttempts,
  unlockedCoupons,
  onQuizCompleted,
}) => {
  const activeQuestions = useMemo(
    () => questions.filter((q) => q.active).slice(0, 10),
    [questions]
  );
  const activeTiers = useMemo(
    () => [...rewardTiers.filter((t) => t.active)].sort((a, b) => a.requiredPoints - b.requiredPoints),
    [rewardTiers]
  );

  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    correctCount: number;
    totalQuestions: number;
    pointsEarned: number;
    newTotalPoints: number;
    generatedCoupon?: Coupon;
    alreadyClaimedNote?: string;
  } | null>(null);

  const handleSelectOption = (questionId: string, optIndex: number) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optIndex }));
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (activeQuestions.length === 0) {
      setError('No active quiz questions are currently available.');
      return;
    }

    const unanswered = activeQuestions.filter((q) => answers[q.id] === undefined);
    if (unanswered.length > 0) {
      setError(`Please answer all ${activeQuestions.length} questions before submitting.`);
      return;
    }

    setSubmitting(true);
    try {
      let correctCount = 0;
      let pointsEarned = 0;
      activeQuestions.forEach((q) => {
        if (answers[q.id] === q.correctIndex) {
          correctCount += 1;
          pointsEarned += q.points;
        }
      });

      const scorePercent = Math.round((correctCount / activeQuestions.length) * 100);
      const canAccrueMorePoints = pastAttempts.length < 3;
      const effectivePointsAdded = canAccrueMorePoints ? pointsEarned : 0;
      const currentPoints = userProfile ? userProfile.quizPoints : quizPoints;
      const newTotalPoints = currentPoints + effectivePointsAdded;

      const eligibleTiers = [...activeTiers]
        .filter((t) => newTotalPoints >= t.requiredPoints)
        .sort((a, b) => b.requiredPoints - a.requiredPoints);

      let generatedCoupon: Coupon | undefined;
      let alreadyClaimedNote: string | undefined;

      for (const tier of eligibleTiers) {
        const alreadyHasTier = unlockedCoupons.some((c) => c.rewardTierId === tier.id);
        if (!alreadyHasTier) {
          const suffix = userProfile
            ? userProfile.uid.slice(0, 4).toUpperCase()
            : 'VIS';
          const code = `AARQ${tier.discountPercentage}-${suffix}${Math.floor(100 + Math.random() * 900)}`;
          const expiry = new Date(Date.now() + tier.validityDays * 86400_000)
            .toISOString()
            .slice(0, 10);
          const couponDoc: Coupon = {
            id: `cpn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            code,
            description: `${tier.title} — ${tier.discountPercentage}% off (up to ${formatINR(tier.maxDiscountAmount)})`,
            discountType: 'percentage',
            discountValue: tier.discountPercentage,
            maxDiscountAmount: tier.maxDiscountAmount,
            minPurchaseAmount: tier.minCartValue,
            applicableCategory: 'All',
            expiryDate: expiry,
            usageLimit: tier.maxUsesPerUser,
            usedCount: 0,
            active: true,
            source: 'quiz_reward',
            ...(userProfile ? { ownerUserId: userProfile.uid } : {}),
            rewardTierId: tier.id,
            createdAt: new Date().toISOString(),
          };
          if (userProfile) {
            await setDoc(doc(db, 'coupons', couponDoc.id), couponDoc);
          }
          generatedCoupon = couponDoc;
          break;
        }
      }

      if (!generatedCoupon && eligibleTiers.length > 0) {
        alreadyClaimedNote =
          'You have already unlocked the reward coupons for your current point tier. Apply your earned codes in Shopping Bag.';
      }
      if (!canAccrueMorePoints) {
        alreadyClaimedNote =
          'Attempt recorded! Points are capped after 3 completed attempts for fair reward distribution.';
      }

      const attemptId = `qa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const attempt: QuizAttempt = {
        id: attemptId,
        userId: userProfile?.uid || 'visitor',
        score: scorePercent,
        correctCount,
        totalQuestions: activeQuestions.length,
        pointsEarned: effectivePointsAdded,
        ...(generatedCoupon ? { rewardCouponCode: generatedCoupon.code, rewardTierId: generatedCoupon.rewardTierId } : {}),
        createdAt: new Date().toISOString(),
      };

      if (userProfile) {
        const { id: _ignored, ...attemptPayload } = attempt;
        await setDoc(doc(db, 'quiz_attempts', attemptId), attemptPayload);
        if (effectivePointsAdded > 0) {
          await updateDoc(doc(db, 'users', userProfile.uid), {
            quizPoints: newTotalPoints,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      await onQuizCompleted(attempt, newTotalPoints, generatedCoupon);
      setResult({
        correctCount,
        totalQuestions: activeQuestions.length,
        pointsEarned: effectivePointsAdded,
        newTotalPoints,
        generatedCoupon,
        alreadyClaimedNote,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save quiz result.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayedPoints = userProfile ? userProfile.quizPoints : quizPoints;

  return (
    <div className="max-w-[1140px] mx-auto px-4 md:px-8 py-10 space-y-10 text-[#FAF5EA]">
      {/* Header & Points Summary */}
      <div className="bg-[#14100E] border border-[#2B221B] p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#C99E46] mb-1">
            South Indian Jewellery Heritage Quiz
          </p>
          <h1 className="text-3xl md:text-4xl font-semibold text-[#FAF5EA] mb-2">
            Earn Heritage Points & Bridal Reward Coupons
          </h1>
          <p className="text-sm text-[#C8B9A6] max-w-2xl">
            Answer questions on South Indian Temple, Kasu Mala, Vaddanam, and Nakshi traditions.
            Points automatically unlock privilege coupons for use at checkout.
          </p>
        </div>

        <div className="bg-[#0B0908] border border-[#C99E46]/40 px-6 py-4 shrink-0">
          <p className="text-xs text-[#A89680]">Your Heritage Points</p>
          <p className="text-3xl font-semibold text-[#E6C27A] font-mono tabular-nums mt-0.5">
            {displayedPoints}
          </p>
        </div>
      </div>

      {/* Reward Tiers Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {activeTiers.map((tier) => {
          const unlocked = unlockedCoupons.some((c) => c.rewardTierId === tier.id);
          return (
            <div key={tier.id} className="bg-[#14100E] border border-[#2B221B] p-5">
              <div className="flex items-center justify-between text-xs text-[#C99E46] mb-1">
                <span className="font-mono">{tier.requiredPoints} Points Required</span>
                {unlocked && <span className="text-[#9EE2B2] font-medium">Unlocked</span>}
              </div>
              <h3 className="text-lg font-semibold text-[#FAF5EA] mb-1">{tier.title}</h3>
              <p className="text-sm font-medium text-[#E6C27A] font-mono">
                {tier.discountPercentage}% Off (Max {formatINR(tier.maxDiscountAmount)})
              </p>
              <p className="text-xs text-[#A89680] mt-1">
                Min cart {formatINR(tier.minCartValue)} · Valid {tier.validityDays} days
              </p>
            </div>
          );
        })}
      </div>

      {/* Earned Reward Coupons */}
      {unlockedCoupons.length > 0 && (
        <div className="bg-[#112418] border border-[#2C5B3D] p-6">
          <h2 className="text-xl font-semibold text-[#FAF5EA] mb-3 flex items-center gap-2">
            <Gift className="w-5 h-5 text-[#9EE2B2]" />
            Your Unlocked Quiz Reward Coupons
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {unlockedCoupons.map((c) => (
              <div
                key={c.id}
                className="bg-[#0B0908] border border-[#2C5B3D] p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="font-mono font-semibold text-[#E6C27A] text-sm">{c.code}</p>
                  <p className="text-xs text-[#C8B9A6] mt-0.5">{c.description}</p>
                  <p className="text-[11px] text-[#8A7B6A] mt-1 font-mono">
                    Expires {c.expiryDate}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#9EE2B2] shrink-0">Ready to Apply</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Result Banner */}
      {result && (
        <div className="bg-[#14100E] border border-[#C99E46] p-6 md:p-8 space-y-3">
          <div className="flex items-center gap-2 text-[#E6C27A]">
            <Award className="w-6 h-6" />
            <h2 className="text-2xl font-semibold">Quiz Results</h2>
          </div>
          <p className="text-sm text-[#FAF5EA]">
            You answered{' '}
            <strong className="font-mono">
              {result.correctCount} / {result.totalQuestions}
            </strong>{' '}
            correctly and earned{' '}
            <strong className="font-mono">{result.pointsEarned} points</strong>. Total balance:{' '}
            <strong className="font-mono text-[#E6C27A]">{result.newTotalPoints} points</strong>.
          </p>
          {result.generatedCoupon && (
            <div className="p-4 bg-[#0B0908] border border-[#C99E46]/40">
              <p className="text-xs uppercase tracking-wider text-[#C99E46] mb-1">
                New Reward Coupon Unlocked
              </p>
              <p className="text-lg font-mono font-semibold text-[#E6C27A]">
                {result.generatedCoupon.code}
              </p>
              <p className="text-xs text-[#C8B9A6] mt-1">{result.generatedCoupon.description}</p>
            </div>
          )}
          {result.alreadyClaimedNote && (
            <p className="text-xs text-[#C8B9A6]">{result.alreadyClaimedNote}</p>
          )}
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setAnswers({});
            }}
            className="px-4 py-2 border border-[#C99E46] text-[#E6C27A] text-xs font-medium hover:bg-[#C99E46] hover:text-[#0B0908]"
          >
            Retake Quiz
          </button>
        </div>
      )}

      {/* Questions Form */}
      {!result && (
        <form onSubmit={handleSubmitQuiz} className="space-y-6">
          {error && (
            <div className="p-4 bg-[#361616] border border-[#9E4747] text-[#FFDADA] text-sm">
              {error}
            </div>
          )}

          {activeQuestions.map((q, idx) => (
            <div key={q.id} className="bg-[#14100E] border border-[#2B221B] p-6">
              <div className="flex items-center justify-between gap-4 text-xs text-[#A89680] mb-2">
                <span>
                  Question {idx + 1} of {activeQuestions.length}
                </span>
                <span className="font-mono text-[#C99E46]">{q.points} Points</span>
              </div>
              <h3 className="text-lg font-semibold text-[#FAF5EA] mb-4">{q.question}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {q.options.map((opt, optIdx) => {
                  const selected = answers[q.id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => handleSelectOption(q.id, optIdx)}
                      className={`p-3.5 text-left text-sm border flex items-center gap-3 transition-colors ${
                        selected
                          ? 'border-[#C99E46] bg-[#C99E46]/15 text-[#E6C27A] font-medium'
                          : 'border-[#2B221B] bg-[#0B0908] text-[#FAF5EA] hover:border-[#C99E46]/50'
                      }`}
                    >
                      <span className="font-mono text-xs w-5 h-5 border border-current flex items-center justify-center shrink-0">
                        {String.fromCharCode(65 + optIdx)}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between bg-[#14100E] border border-[#2B221B] p-5">
            <p className="text-xs text-[#C8B9A6]">
              {Object.keys(answers).length} of {activeQuestions.length} questions answered
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 bg-[#C99E46] text-[#0B0908] text-sm font-semibold hover:bg-[#E6C27A] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Saving Score...' : 'Submit Heritage Quiz'}
            </button>
          </div>
        </form>
      )}

      {/* Past Attempts */}
      {pastAttempts.length > 0 && (
        <div className="bg-[#14100E] border border-[#2B221B] p-6">
          <h3 className="text-lg font-semibold text-[#FAF5EA] mb-3">Your Recent Attempts</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#2B221B] text-[#A89680]">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Correct</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Points Earned</th>
                  <th className="py-2">Reward Unlocked</th>
                </tr>
              </thead>
              <tbody>
                {pastAttempts.map((a) => (
                  <tr key={a.id} className="border-b border-[#231B15]">
                    <td className="py-2.5 pr-4 font-mono">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      {a.correctCount}/{a.totalQuestions}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{a.score}%</td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-[#9EE2B2]">
                      +{a.pointsEarned}
                    </td>
                    <td className="py-2.5 font-mono text-[#E6C27A]">
                      {a.rewardCouponCode || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
