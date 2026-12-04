import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { CustomStickerItem, ThemeBaseSettings } from '../types/nodeseek';
import {
  CUSTOM_STICKERS_MUTATED_EVENT,
  STICKER_GROUPS,
  THEME_OFFICIAL_STICKER_GROUPS,
  addCustomStickerFromFile,
  addCustomStickersFromText,
  clearCustomStickers,
  exportCustomStickersJson,
  getEnabledThemeStickerGroups,
  importCustomStickersJson,
  loadCustomStickers,
  pinCustomSticker,
  removeCustomSticker,
  renameCustomSticker,
  setCustomStickerGroup,
  subscribeCustomStickers,
  syncLocalStickerToNodeImage,
} from '../services/stickers';
import {
  maybeAutoPullStickersFromWebDav,
  scheduleAutoPushStickersToWebDav,
} from '../services/webdav-sync';

export interface UseStickersOptions {
  settings: ThemeBaseSettings;
  onSaveNodeImageKey?: (key: string) => void;
}

export function useStickers({ settings, onSaveNodeImageKey }: UseStickersOptions) {
  const [customStickers, setCustomStickers] = useState<CustomStickerItem[]>(() =>
    loadCustomStickers()
  );

  useEffect(() => {
    setCustomStickers(loadCustomStickers());
    maybeAutoPullStickersFromWebDav();
    const unsub = subscribeCustomStickers(() => {
      setCustomStickers(loadCustomStickers());
    });
    const onMutated = () => scheduleAutoPushStickersToWebDav();
    window.addEventListener(CUSTOM_STICKERS_MUTATED_EVENT, onMutated);
    return () => {
      unsub();
      window.removeEventListener(CUSTOM_STICKERS_MUTATED_EVENT, onMutated);
    };
  }, []);

  const enabledThemeGroups = useMemo(
    () => getEnabledThemeStickerGroups(settings.enabledThemeStickerGroups),
    [settings.enabledThemeStickerGroups]
  );

  const addFromText = useCallback((rawText: string, defaultName?: string, group?: string) => {
    return addCustomStickersFromText(rawText, defaultName, group);
  }, []);

  const addFromFiles = useCallback(
    async (
      files: File[],
      options?: {
        allowLocalFallback?: boolean;
        customName?: string;
        group?: string;
        compressLargeStatic?: boolean;
        onProgress?: (done: number, total: number, currentName: string) => void;
      }
    ): Promise<{
      uploadedCount: number;
      deduplicatedCount: number;
      localCount: number;
      errors: string[];
    }> => {
      let uploadedCount = 0;
      let deduplicatedCount = 0;
      let localCount = 0;
      const errors: string[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        options?.onProgress?.(i, files.length, file.name || `图片 ${i + 1}`);
        try {
          const res = await addCustomStickerFromFile(file, settings, {
            customName: files.length === 1 ? options?.customName : undefined,
            group: options?.group,
            compressLargeStatic: options?.compressLargeStatic,
            onSaveNodeImageKey,
            allowLocalFallback: options?.allowLocalFallback ?? false,
          });
          if (res.deduplicated) {
            deduplicatedCount += 1;
          } else if (res.item) {
            if (res.uploaded) uploadedCount += 1;
            else localCount += 1;
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : '上传 NodeImage 失败');
        }
      }
      options?.onProgress?.(files.length, files.length, '');
      return { uploadedCount, deduplicatedCount, localCount, errors };
    },
    [settings, onSaveNodeImageKey]
  );

  const syncLocalItem = useCallback(
    async (item: CustomStickerItem) => {
      return syncLocalStickerToNodeImage(item, settings, onSaveNodeImageKey);
    },
    [settings, onSaveNodeImageKey]
  );

  const remove = useCallback((id: string) => removeCustomSticker(id), []);
  const pin = useCallback((id: string) => pinCustomSticker(id), []);
  const rename = useCallback((id: string, name: string) => renameCustomSticker(id, name), []);
  const setGroup = useCallback((id: string, group: string) => setCustomStickerGroup(id, group), []);
  const clearAll = useCallback(() => clearCustomStickers(), []);
  const exportJson = useCallback(() => exportCustomStickersJson(), []);
  const importJson = useCallback((raw: string) => importCustomStickersJson(raw), []);

  return {
    officialGroups: STICKER_GROUPS,
    allThemeGroups: THEME_OFFICIAL_STICKER_GROUPS,
    enabledThemeGroups,
    customStickers,
    addFromText,
    addFromFiles,
    syncLocalItem,
    remove,
    pin,
    rename,
    setGroup,
    clearAll,
    exportJson,
    importJson,
  };
}
