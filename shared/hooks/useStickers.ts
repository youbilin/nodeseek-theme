import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { CustomStickerItem, ThemeBaseSettings } from '../types/nodeseek';
import {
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
  subscribeCustomStickers,
  syncLocalStickerToNodeImage,
} from '../services/stickers';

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
    return subscribeCustomStickers(() => {
      setCustomStickers(loadCustomStickers());
    });
  }, []);

  const enabledThemeGroups = useMemo(
    () => getEnabledThemeStickerGroups(settings.enabledThemeStickerGroups),
    [settings.enabledThemeStickerGroups]
  );

  const addFromText = useCallback((rawText: string, defaultName?: string) => {
    return addCustomStickersFromText(rawText, defaultName);
  }, []);

  const addFromFiles = useCallback(
    async (
      files: File[],
      options?: { allowLocalFallback?: boolean; customName?: string }
    ): Promise<{
      uploadedCount: number;
      localCount: number;
      errors: string[];
    }> => {
      let uploadedCount = 0;
      let localCount = 0;
      const errors: string[] = [];
      for (const file of files) {
        try {
          const res = await addCustomStickerFromFile(file, settings, {
            customName: files.length === 1 ? options?.customName : undefined,
            onSaveNodeImageKey,
            allowLocalFallback: options?.allowLocalFallback ?? true,
          });
          if (res.item) {
            if (res.uploaded) uploadedCount += 1;
            else localCount += 1;
          }
        } catch (err) {
          errors.push(err instanceof Error ? err.message : '添加失败');
        }
      }
      return { uploadedCount, localCount, errors };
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
    clearAll,
    exportJson,
    importJson,
  };
}
