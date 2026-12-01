import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

export type InspectorTab = 'artifact' | 'context' | 'peek';

export interface UsePaneLayoutOptions {
  rootRef: RefObject<HTMLDivElement>;
  initialSidebarCollapsed: boolean;
  initialSidebarWidth: number;
  initialInspectorWidth: number;
  onPersist: (patch: {
    sidebarCollapsed?: boolean;
    sidebarWidth?: number;
    inspectorWidth?: number;
  }) => void;
}

/**
 * 60fps pane controller for Claude Code Desktop's 2+1 workspace:
 * - Updates `--cc-sidebar-w` and `--cc-inspector-w` via rAF-coalesced CSS vars
 *   during pointer drag so zero Preact re-renders fire per mousemove pixel.
 */
export function usePaneLayout(opts: UsePaneLayoutOptions) {
  const { rootRef, onPersist } = opts;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(opts.initialSidebarCollapsed);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('artifact');
  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | null>(null);

  const sidebarWidthRef = useRef(opts.initialSidebarWidth);
  const inspectorWidthRef = useRef(opts.initialInspectorWidth);
  const persistRef = useRef(onPersist);
  persistRef.current = onPersist;

  // Apply initial CSS variables once on mount
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty('--cc-sidebar-w', `${sidebarWidthRef.current}px`);
    el.style.setProperty('--cc-inspector-w', `${inspectorWidthRef.current}px`);
  }, [rootRef]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      persistRef.current({ sidebarCollapsed: next });
      return next;
    });
  }, []);

  const openInspector = useCallback((tab: InspectorTab = 'artifact') => {
    setInspectorTab(tab);
    setInspectorOpen(true);
  }, []);

  const closeInspector = useCallback(() => {
    setInspectorOpen(false);
  }, []);

  const toggleInspector = useCallback((tab?: InspectorTab) => {
    setInspectorOpen((prev) => {
      if (!prev && tab) setInspectorTab(tab);
      return !prev;
    });
  }, []);

  const startResize = useCallback(
    (side: 'left' | 'right', e: PointerEvent) => {
      e.preventDefault();
      const root = rootRef.current;
      if (!root) return;
      const startX = e.clientX;
      const startW = side === 'left' ? sidebarWidthRef.current : inspectorWidthRef.current;
      let latestW = startW;
      let rafId = 0;

      root.setAttribute('data-resizing', '1');
      setDraggingSide(side);

      const applyWidth = () => {
        rafId = 0;
        if (side === 'left') {
          root.style.setProperty('--cc-sidebar-w', `${latestW}px`);
        } else {
          root.style.setProperty('--cc-inspector-w', `${latestW}px`);
        }
      };

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (side === 'left') {
          latestW = Math.round(Math.max(210, Math.min(340, startW + dx)));
        } else {
          latestW = Math.round(Math.max(340, Math.min(720, startW - dx)));
        }
        if (!rafId) rafId = requestAnimationFrame(applyWidth);
      };

      const onUp = () => {
        if (rafId) cancelAnimationFrame(rafId);
        applyWidth();
        root.removeAttribute('data-resizing');
        setDraggingSide(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (side === 'left') {
          sidebarWidthRef.current = latestW;
          persistRef.current({ sidebarWidth: latestW });
        } else {
          inspectorWidthRef.current = latestW;
          persistRef.current({ inspectorWidth: latestW });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [rootRef]
  );

  return {
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,
    inspectorOpen,
    inspectorTab,
    setInspectorTab,
    openInspector,
    closeInspector,
    toggleInspector,
    draggingSide,
    startResize,
  };
}
