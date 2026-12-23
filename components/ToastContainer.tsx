import React from 'react';
import { ToastMessage } from '../types';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const STYLES: Record<ToastMessage['type'], { bg: string; icon: React.ReactNode }> = {
  success: {
    bg: 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100',
    icon: <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />,
  },
  error: {
    bg: 'bg-red-50/95 dark:bg-red-950/95 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100',
    icon: <AlertCircle size={18} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />,
  },
  warning: {
    bg: 'bg-amber-50/95 dark:bg-amber-950/95 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100',
    icon: <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />,
  },
  info: {
    bg: 'bg-indigo-50/95 dark:bg-indigo-950/95 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-100',
    icon: <Info size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />,
  },
};

const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-20 right-3 sm:right-5 z-[70] flex flex-col gap-2.5 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map(toast => {
        const style = STYLES[toast.type];
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-toast rounded-xl border shadow-lg backdrop-blur-md p-3.5 flex items-start gap-3 ${style.bg}`}
          >
            {style.icon}
            <div className="flex-1 min-w-0 text-sm">
              <p className="font-semibold leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="text-xs opacity-85 mt-0.5 leading-relaxed break-words">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-all shrink-0"
              aria-label="Đóng thông báo"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastContainer;
