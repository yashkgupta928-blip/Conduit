import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { APP_CATALOG, AppCatalogEntry } from '../lib/catalog';
import { AppIcon } from './AppIcon';

export function NodeCatalogModal({
  open,
  onClose,
  onAddNode,
}: {
  open: boolean;
  onClose: () => void;
  onAddNode: (entry: AppCatalogEntry, actionId: string) => void;
}) {
  const [search, setSearch] = useState('');

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = APP_CATALOG.filter(
      (item) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.actions.some((a) => a.label.toLowerCase().includes(q))
    );
    const map = new Map<string, AppCatalogEntry[]>();
    for (const item of filtered) {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [search]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/35 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="catalog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[82vh] bg-white border border-[#E2E8F0] rounded-xl flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <div>
            <h2 id="catalog-title" className="font-display text-base font-semibold text-[#0F172A]">
              Add workflow step
            </h2>
            <p className="text-xs text-[#64748B]">
              Choose a trigger, AI transform, logic check, or app integration to place on the canvas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close catalog"
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#E2E8F0]">
          <div className="relative">
            <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Gmail, Sheets, GitHub, Slack, HTTP, AI..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-6">
          {grouped.length === 0 ? (
            <p className="text-sm text-[#64748B] text-center py-8">No matching integrations found.</p>
          ) : (
            grouped.map(([category, items]) => (
              <div key={category}>
                <h3 className="text-xs font-semibold text-[#475569] mb-2.5">{category}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onAddNode(item, item.actions[0].id);
                        onClose();
                      }}
                      className="text-left p-3 rounded-lg border border-[#E2E8F0] bg-white hover:border-[#2563EB] hover:bg-[#F8FAFC] transition-colors flex items-start gap-3 cursor-pointer"
                    >
                      <AppIcon app={item.id} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A] truncate">{item.name}</p>
                        <p className="text-xs text-[#64748B] line-clamp-2 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
