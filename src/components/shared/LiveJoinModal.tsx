import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Radio, Video, X } from 'lucide-react';
import { LiveClass } from '../../types/lms';
import { formatDateTimeIST, sanitizeExternalUrl } from '../../lib/urlSafety';
import { LiveIndicator, LiveStatusTag, SessionTypeTag } from './StatusBadge';
import { useAuth } from '../../context/AuthContext';

interface LiveJoinModalProps {
  session: LiveClass | null;
  onClose: () => void;
}

export function LiveJoinModal({ session, onClose }: LiveJoinModalProps) {
  const { user, pushToast } = useAuth();
  const [copied, setCopied] = useState(false);

  if (!session) return null;

  const safeMeetingUrl = sanitizeExternalUrl(session.meeting_url);

  const handleCopyLink = () => {
    if (!safeMeetingUrl) return;
    navigator.clipboard?.writeText(safeMeetingUrl).catch(() => {});
    setCopied(true);
    pushToast('Meeting URL copied to clipboard');
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Session Access"
    >
      <div className="w-full max-w-lg bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
        <div className="bg-[#0A0A0A] text-white px-5 py-4 flex items-start justify-between gap-4 border-l-4 border-[#D81B60]">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              {session.is_live_now && session.status !== 'cancelled' && (
                <LiveIndicator label="LIVE NOW" />
              )}
              <SessionTypeTag type={session.session_type} />
              <LiveStatusTag status={session.status} />
              <span className="text-xs text-neutral-300">{session.batch_name}</span>
            </div>
            <h3 className="text-base font-semibold leading-snug text-white">
              {session.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {session.status === 'rescheduled' && session.original_scheduled_at && (
            <div className="p-3 bg-[#F7F7F6] border-l-2 border-[#D81B60] text-xs space-y-1">
              <p className="font-semibold text-[#D81B60]">Schedule Updated</p>
              <p className="text-neutral-500 line-through tabular-nums">
                Previous: {formatDateTimeIST(session.original_scheduled_at)}
              </p>
              <p className="font-semibold text-[#0A0A0A] tabular-nums">
                New Time: {formatDateTimeIST(session.scheduled_at)}
              </p>
              {session.change_note && (
                <p className="text-neutral-700 pt-0.5">{session.change_note}</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs border border-[#E4E4E7] p-3.5 bg-[#F7F7F6] rounded-sm">
            <div>
              <p className="text-neutral-500">Scheduled Time</p>
              <p className="font-semibold text-[#0A0A0A] mt-0.5 tabular-nums">
                {formatDateTimeIST(session.scheduled_at)}
              </p>
            </div>
            <div>
              <p className="text-neutral-500">Duration</p>
              <p className="font-semibold text-[#0A0A0A] mt-0.5 tabular-nums">
                {session.duration_minutes} minutes
              </p>
            </div>
            <div>
              <p className="text-neutral-500">Platform</p>
              <p className="font-semibold text-[#0A0A0A] mt-0.5 flex items-center gap-1.5">
                {session.platform === 'Zoom' ? (
                  <Video className="w-3.5 h-3.5 text-[#D81B60]" />
                ) : (
                  <Radio className="w-3.5 h-3.5 text-[#D81B60]" />
                )}
                <span>{session.platform}</span>
              </p>
            </div>
            <div>
              <p className="text-neutral-500">Attendee</p>
              <p className="font-mono font-medium text-[#0A0A0A] mt-0.5 truncate">
                {user?.full_name} ({user?.student_code || user?.id.slice(0, 8)})
              </p>
            </div>
          </div>

          {safeMeetingUrl && (
            <div className="border border-[#E4E4E7] rounded-sm p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-neutral-500 font-medium">
                  {session.platform} Meeting Link
                </p>
                <p className="text-xs font-mono text-[#0A0A0A] truncate mt-0.5">
                  {safeMeetingUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-[#0A0A0A] transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#D81B60]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#E4E4E7] text-neutral-700 hover:border-[#0A0A0A] hover:text-[#0A0A0A] rounded-sm transition-colors cursor-pointer"
            >
              Close
            </button>
            {safeMeetingUrl && session.status !== 'cancelled' && (
              <a
                href={safeMeetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors whitespace-nowrap"
              >
                <span>Open {session.platform}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
