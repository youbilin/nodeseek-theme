import { useEffect, useRef } from 'preact/hooks';

/** True when keyboard input should be left to a form control or editable node. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export type HotkeyHandler = (event: KeyboardEvent) => void;

export interface UseHotkeysOptions {
  enabled?: boolean;
  /** Ignore keystrokes when focus is inside inputs/textareas/contenteditable (default true). */
  ignoreEditable?: boolean;
}

/**
 * Declarative window keydown listener that ignores modifier combos and form
 * inputs unless explicitly handled.
 *
 * Keys are matched against `event.key` (case-insensitive for single letters) or
 * modifier combos like `mod+k` (`Meta`/`Ctrl` + `k`).
 */
export function useHotkeys(
  bindings: Record<string, HotkeyHandler>,
  options: UseHotkeysOptions = {}
): void {
  const { enabled = true, ignoreEditable = true } = options;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent) => {
      const hasMod = event.metaKey || event.ctrlKey;
      const keyLower = event.key.length === 1 ? event.key.toLowerCase() : event.key;

      if (hasMod && !event.altKey) {
        const combo = `mod+${keyLower}`;
        const handler = bindingsRef.current[combo];
        if (handler) {
          handler(event);
        }
        return;
      }

      if (event.altKey) return;
      if (ignoreEditable && isEditableTarget(event.target)) return;

      const exact = bindingsRef.current[event.key];
      if (exact) {
        exact(event);
        return;
      }
      const lower = bindingsRef.current[keyLower];
      if (lower) {
        lower(event);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, ignoreEditable]);
}
