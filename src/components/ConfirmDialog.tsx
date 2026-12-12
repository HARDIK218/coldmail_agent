import React from 'react';
import { X, AlertTriangle, Send, FileText } from 'lucide-react';

export interface ConfirmDialogItem {
  primary: string;
  secondary?: string;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  items?: ConfirmDialogItem[];
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  icon?: 'send' | 'draft' | 'warning';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  items,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'primary',
  icon = 'send',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                variant === 'danger'
                  ? 'border-red-200 bg-red-50 text-red-600'
                  : 'border-blue-200 bg-blue-50 text-blue-700'
              }`}
            >
              {icon === 'warning' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : icon === 'draft' ? (
                <FileText className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </div>
            <h2
              id="confirm-dialog-title"
              className="text-base font-semibold text-slate-900"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <p className="text-sm leading-relaxed text-slate-600">{description}</p>

          {items && items.length > 0 && (
            <div className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50">
              {items.map((item, idx) => (
                <div key={idx} className="px-4 py-2.5 text-sm">
                  <div className="font-medium text-slate-900 truncate">{item.primary}</div>
                  {item.secondary && (
                    <div className="mt-0.5 text-xs text-slate-500 truncate">{item.secondary}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
              variant === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-700 hover:bg-blue-800'
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
