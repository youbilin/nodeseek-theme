import type { ToastMessage } from '@ns-shared/types/nodeseek';

interface ToastStackProps {
  toasts: ToastMessage[];
}

export function ToastStack({ toasts }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div class="ns-toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          class={`ns-toast${t.tone === 'error' ? ' is-error' : t.tone === 'success' ? ' is-success' : ''}`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
