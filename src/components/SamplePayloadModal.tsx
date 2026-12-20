import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export function SamplePayloadModal({
  open,
  payload,
  onClose,
  onSave,
}: {
  open: boolean;
  payload: Record<string, unknown>;
  onClose: () => void;
  onSave: (nextPayload: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setText(JSON.stringify(payload ?? {}, null, 2));
      setError(null);
    }
  }, [open, payload]);

  if (!open) return null;

  const handleSave = () => {
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Trigger payload must be a JSON object ({ ... }).');
        return;
      }
      onSave(parsed as Record<string, unknown>);
      onClose();
    } catch {
      setError('Invalid JSON syntax. Please check quotes and commas.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/35 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payload-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-xl p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 mb-2">
          <h2 id="payload-modal-title" className="font-display text-base font-semibold text-[#0F172A]">
            Test trigger payload
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payload editor"
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs text-[#64748B] mb-3">
          This JSON object is passed into your trigger node during real-time test runs. Reference fields downstream via{' '}
          <code className="font-mono text-[#0F172A]">&#123;&#123;trigger_1.field&#125;&#125;</code>.
        </p>

        <textarea
          rows={10}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          className="w-full p-3 text-xs font-mono leading-relaxed bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] mb-3"
        />

        {error && (
          <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 mb-3">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
          >
            Save payload
          </button>
        </div>
      </div>
    </div>
  );
}
