import { useEffect } from 'preact/hooks';
import { IconChevronLeft, IconChevronRight, IconClose, IconExternal } from './Icons';

interface LightboxProps {
  images: string[];
  index: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

export function Lightbox({ images, index, onChangeIndex, onClose }: LightboxProps) {
  const src = images[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        onChangeIndex(index - 1);
      } else if (e.key === 'ArrowRight' && index < images.length - 1) {
        onChangeIndex(index + 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, images.length, onChangeIndex, onClose]);

  if (!src) return null;

  return (
    <div class="ns-lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="图片预览">
      <div class="ns-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && (
          <span
            class="ns-num"
            style={{
              color: '#f5f5f7',
              fontSize: '13px',
              padding: '0 10px',
              display: 'inline-flex',
              alignItems: 'center',
              background: 'rgba(255,255,255,0.12)',
              borderRadius: '999px',
            }}
          >
            {index + 1} / {images.length}
          </span>
        )}
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          class="ns-icon-btn"
          style={{ color: '#fff', background: 'rgba(255,255,255,0.14)' }}
          aria-label="在新标签打开原图"
          title="在新标签打开原图"
        >
          <IconExternal />
        </a>
        <button
          type="button"
          class="ns-icon-btn"
          style={{ color: '#fff', background: 'rgba(255,255,255,0.14)' }}
          onClick={onClose}
          aria-label="关闭预览"
        >
          <IconClose />
        </button>
      </div>

      {images.length > 1 && index > 0 && (
        <button
          type="button"
          class="ns-icon-btn"
          style={{
            position: 'fixed',
            left: '20px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '42px',
            height: '42px',
            color: '#fff',
            background: 'rgba(255,255,255,0.14)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index - 1);
          }}
          aria-label="上一张"
        >
          <IconChevronLeft size={20} />
        </button>
      )}

      <img src={src} alt="预览图片" onClick={(e) => e.stopPropagation()} />

      {images.length > 1 && index < images.length - 1 && (
        <button
          type="button"
          class="ns-icon-btn"
          style={{
            position: 'fixed',
            right: '20px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '42px',
            height: '42px',
            color: '#fff',
            background: 'rgba(255,255,255,0.14)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index + 1);
          }}
          aria-label="下一张"
        >
          <IconChevronRight size={20} />
        </button>
      )}
    </div>
  );
}
