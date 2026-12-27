import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CreditCard, PlaySquare, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStudentData } from '../../context/StudentDataContext';
import { formatLKR } from '../../lib/urlSafety';
import { CardStatusTag } from '../shared/StatusBadge';

export function StudentClasses() {
  const { siteSettings } = useAuth();
  const { enrolledBatches, lessons, payments, loading, getCardStatus } = useStudentData();

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[1, 2].map((n) => (
          <div key={n} className="h-52 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            My Enrolled Classes
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Monthly class card status for {siteSettings.current_month}. Strictly scoped to your enrolled batches.
          </p>
        </div>
        <div className="text-xs font-mono text-neutral-500 tabular-nums">
          {enrolledBatches.length} Active {enrolledBatches.length === 1 ? 'Batch' : 'Batches'}
        </div>
      </div>

      {enrolledBatches.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-sm p-10 text-center">
          <p className="text-sm font-semibold text-[#0A0A0A]">No batches assigned yet</p>
          <p className="text-xs text-neutral-500 mt-1 max-w-md mx-auto">
            Once the academy administrator assigns you to a batch, your classes, schedule, and recordings will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {enrolledBatches.map((batch) => {
            const cardStatus = getCardStatus(batch.id, siteSettings.current_month);
            const batchLessonCount = lessons.filter((l) => l.batch_id === batch.id).length;

            return (
              <article
                key={batch.id}
                className="bg-white border border-[#E4E4E7] rounded-sm flex flex-col justify-between"
              >
                <div className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        {batch.exam_type ? (
                          <>
                            <span className="font-semibold text-[#0A0A0A]">{batch.exam_type}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        ) : null}
                        <span>{batch.subject}</span>
                        {batch.medium ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{batch.medium}</span>
                          </>
                        ) : null}
                      </div>
                      <h3 className="text-base font-bold text-[#0A0A0A] mt-1">
                        {batch.name}
                      </h3>
                    </div>
                    <CardStatusTag status={cardStatus} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E4E4E7] text-xs">
                    <div>
                      <p className="text-neutral-500 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-neutral-400" />
                        <span>Instructor</span>
                      </p>
                      <p className="font-medium text-[#0A0A0A] mt-0.5">
                        {batch.instructor || siteSettings.instructor_name}
                      </p>
                    </div>
                    <div>
                      <p className="text-neutral-500 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                        <span>Typical Schedule</span>
                      </p>
                      <p className="font-medium text-[#0A0A0A] mt-0.5 tabular-nums">
                        {batch.schedule_summary || 'Flexible schedule'}
                      </p>
                    </div>
                    <div>
                      <p className="text-neutral-500">Monthly Fee</p>
                      <p className="font-mono font-semibold text-[#0A0A0A] mt-0.5 tabular-nums">
                        {formatLKR(batch.monthly_fee)}
                      </p>
                    </div>
                    <div>
                      <p className="text-neutral-500">Recordings</p>
                      <p className="font-mono font-medium text-[#0A0A0A] mt-0.5 tabular-nums">
                        {batchLessonCount} lessons
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-[#F7F7F6] border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-2.5">
                  <Link
                    to={`/recordings?batch=${encodeURIComponent(batch.id)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A0A0A] text-white hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap"
                  >
                    <PlaySquare className="w-3.5 h-3.5 text-[#F4C400]" />
                    <span>Open Recordings</span>
                  </Link>

                  {cardStatus !== 'paid' ? (
                    <Link
                      to={`/payments?batch=${encodeURIComponent(batch.id)}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors whitespace-nowrap"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>
                        {cardStatus === 'pending' ? 'View Pending Slip' : 'Upload Payment Slip'}
                      </span>
                    </Link>
                  ) : (
                    <span className="text-xs text-neutral-500 tabular-nums">
                      Card active for {siteSettings.current_month}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recent Monthly Payments Ledger */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7]">
          <h3 className="text-sm font-semibold text-[#0A0A0A]">Monthly Card Ledger</h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            Derived directly from your verified bank payments
          </p>
        </div>
        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No monthly payment submissions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                  <th className="py-2.5 px-5 font-semibold">Batch</th>
                  <th className="py-2.5 px-4 font-semibold">Month</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Fee</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Card Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F7F6]/60">
                    <td className="py-3 px-5 font-medium text-[#0A0A0A]">{p.batch_name}</td>
                    <td className="py-3 px-4 text-neutral-600 tabular-nums">{p.month}</td>
                    <td className="py-3 px-4 text-right font-mono text-neutral-700 tabular-nums">
                      {formatLKR(p.amount)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <CardStatusTag
                        status={
                          p.status === 'approved'
                            ? 'paid'
                            : p.status === 'pending'
                              ? 'pending'
                              : 'unpaid'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
