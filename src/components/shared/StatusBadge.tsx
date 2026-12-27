import React from 'react';
import {
  LiveClassStatus,
  LiveSessionType,
  MonthlyCardStatus,
  PaymentStatus,
  TuteDispatchStatus,
} from '../../types/lms';

export function LiveIndicator({ label = 'LIVE NOW' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D81B60] whitespace-nowrap shrink-0">
      <span className="w-2 h-2 rounded-full bg-[#D81B60] shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function SessionTypeTag({ type }: { type: LiveSessionType }) {
  if (type === 'extra') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-bold tracking-wide uppercase bg-[#F4C400] text-[#0A0A0A] whitespace-nowrap shrink-0">
        EXTRA
      </span>
    );
  }
  if (type === 'revision') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#0A0A0A] text-white whitespace-nowrap shrink-0">
        REVISION
      </span>
    );
  }
  if (type === 'paper_discussion') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#0A0A0A] text-[#0A0A0A] bg-white whitespace-nowrap shrink-0">
        PAPER DISCUSSION
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#E4E4E7] text-neutral-700 bg-[#F7F7F6] whitespace-nowrap shrink-0">
      REGULAR
    </span>
  );
}

export function LiveStatusTag({ status }: { status: LiveClassStatus }) {
  if (status === 'rescheduled') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-bold tracking-wide uppercase bg-[#D81B60] text-white whitespace-nowrap shrink-0">
        RESCHEDULED
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-neutral-200 text-neutral-700 whitespace-nowrap shrink-0">
        CANCELLED
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#E4E4E7] text-neutral-500 bg-white whitespace-nowrap shrink-0">
        COMPLETED
      </span>
    );
  }
  return null;
}

export function CardStatusTag({ status }: { status: MonthlyCardStatus }) {
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#0A0A0A] text-[#F4C400] whitespace-nowrap shrink-0">
        Paid
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#F4C400] text-[#0A0A0A] whitespace-nowrap shrink-0">
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#D81B60] text-[#D81B60] bg-white whitespace-nowrap shrink-0">
      Unpaid
    </span>
  );
}

export function PaymentStatusTag({ status }: { status: PaymentStatus }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#0A0A0A] text-white whitespace-nowrap shrink-0">
        Approved
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#F4C400] text-[#0A0A0A] whitespace-nowrap shrink-0">
        Pending Verification
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#D81B60] text-white whitespace-nowrap shrink-0">
      Rejected
    </span>
  );
}

export function AccountStatusTag({ status }: { status: 'active' | 'blocked' | 'pending' }) {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#0A0A0A] text-[#0A0A0A] bg-white whitespace-nowrap shrink-0">
        Active
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#F4C400] text-[#0A0A0A] whitespace-nowrap shrink-0">
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#D81B60] text-white whitespace-nowrap shrink-0">
      Blocked
    </span>
  );
}

export function TuteDispatchTag({ status }: { status: TuteDispatchStatus }) {
  if (status === 'dispatched') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase bg-[#0A0A0A] text-[#F4C400] whitespace-nowrap shrink-0">
        Dispatched
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[11px] font-semibold tracking-wide uppercase border border-[#E4E4E7] text-neutral-600 bg-[#F7F7F6] whitespace-nowrap shrink-0">
      Not Dispatched
    </span>
  );
}
