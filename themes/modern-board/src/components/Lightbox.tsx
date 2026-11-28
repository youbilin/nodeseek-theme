import { useEffect, useRef, useState } from 'preact/hooks';
import { IconChevronLeft, IconChevronRight, IconClose, IconExternal } from './Icons';

interface LightboxProps {
  images: string[];
  index: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

type ZoomMode = 'fit' | 'width' | 'actual';

export function Lightbox({ images, index, onChangeIndex, onClose }: LightboxProps) {
  const src = images[index];
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setZoomMode('fit');
    setNaturalSize(null);
    if (stageRef.current) stageRef.current.scrollTop = 0;
  }, [src]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        onChangeIndex(index - 1);
      } else if (e.key === 'ArrowRight' && index < images.length - 1) {
        onChangeIndex(index + 1);
      } else if (e.key === '1') {
        setZoomMode('width');
      } else if (e.key === '0') {
        setZoomMode('fit');
      } else if (e.key === '2') {
        setZoomMode('actual');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, images.length, onChangeIndex, onClose]);

  if (!src) return null;

  const handleImageLoad = (e: Event) => {
    const img = e.currentTarget as HTMLImageElement;
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    setNaturalSize(w && h ? { w, h } : null);
    // Tall report images (e.g. NodeQuality 回程路由 / TcpQuality charts) auto-switch to readable full-width scroll mode!
    if (w > 0 && h > 0 && (h / w >= 1.35 || h > window.innerHeight * 1.35)) {
      setZoomMode('width');
      if (stageRef.current) stageRef.current.scrollTop = 0;
    }
  };

  const cycleZoom = () => {
    setZoomMode((prev) => (prev === 'fit' ? 'width' : prev === 'width' ? 'actual' : 'fit'));
  };

  const isScrollable = zoomMode === 'width' || zoomMode === 'actual';

  return (
    <div class="ns-lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="图片预览">
      <div class="ns-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && (
          <span class="ns-lightbox-pill ns-num">
            {index + 1} / {images.length}
          </span>
        )}
        <div class="ns-lightbox-zoom-seg" role="group" aria-label="缩放模式">
          {(
            [
              { id: 'fit', label: '整图' },
              { id: 'width', label: '适宽滚动' },
              { id: 'actual', label: '1:1 原尺寸' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              class={`ns-lightbox-zoom-btn${zoomMode === m.id ? ' is-active' : ''}`}
              onClick={() => {
                setZoomMode(m.id);
                if (stageRef.current) stageRef.current.scrollTop = 0;
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
        {naturalSize && (
          <span class="ns-lightbox-pill ns-num" style={{ fontSize: '12px', opacity: 0.85 }}>
            {naturalSize.w}×{naturalSize.h}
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
          class="ns-icon-btn ns-lightbox-nav is-prev"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index - 1);
          }}
          aria-label="上一张"
        >
          <IconChevronLeft size={20} />
        </button>
      )}

      <div
        ref={stageRef}
        class={`ns-lightbox-stage${isScrollable ? ' is-scrollable' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={src}
          alt="预览图片"
          class={`ns-lightbox-img is-mode-${zoomMode}`}
          onLoad={handleImageLoad}
          onClick={(e) => {
            e.stopPropagation();
            cycleZoom();
          }}
          title="点击切换：整图 / 适宽滚动 / 1:1 原尺寸"
        />
      </div>

      {images.length > 1 && index < images.length - 1 && (
        <button
          type="button"
          class="ns-icon-btn ns-lightbox-nav is-next"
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
