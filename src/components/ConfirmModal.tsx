import React from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { PendingConfirmation } from '../types/workflow';

export function ConfirmModal({
  confirmation,
  onClose,
}: {
  confirmation: PendingConfirmation | null;
  onClose: () => void;
}) {
  if (!confirmation) return null;

  const handleDecision = (accepted: boolean) => {
    confirmation.resolve(accepted);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/35 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <h2 id="confirm-modal-title" className="text-base font-semibold text-[#0F172A]">
              {confirmation.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => handleDecision(false)}
            aria-label="Close confirmation dialog"
            className="text-[#64748B] hover:text-[#0F172A] p-1 rounded-md hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-[#475569] leading-relaxed mb-4">{confirmation.description}</p>

        {confirmation.details.length > 0 && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0] mb-6">
            {confirmation.details.map((row) => (
              <div key={row.label} className="px-3 py-2 flex items-start gap-3 text-xs">
                <span className="text-[#64748B] font-medium w-28 shrink-0">{row.label}</span>
                <span className="text-[#0F172A] font-mono break-all">{row.value}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleDecision(false)}
            className="px-4 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleDecision(true)}
            className="px-4 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
          >
            {confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
