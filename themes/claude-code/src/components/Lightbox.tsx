import { useEffect } from 'preact/hooks';

export interface LightboxProps {
  src: string | null;
  onClose: () => void;
}

export function Lightbox({ src, onClose }: LightboxProps) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div className="ns-claude-code-backdrop" onClick={onClose} role="dialog" aria-label="图片预览">
      <img src={src} alt="图片放大预览" className="ns-claude-code-lightbox-img" onClick={onClose} />
    </div>
  );
}
