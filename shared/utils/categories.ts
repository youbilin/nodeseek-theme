import type { NsCategory } from '../types/nodeseek';

export const DEFAULT_CATEGORIES: NsCategory[] = [
  { key: 'daily', cn_text: '日常' },
  { key: 'tech', cn_text: '技术' },
  { key: 'info', cn_text: '情报' },
  { key: 'review', cn_text: '测评' },
  { key: 'trade', cn_text: '交易' },
  { key: 'carpool', cn_text: '拼车' },
  { key: 'promotion', cn_text: '推广' },
  { key: 'life', cn_text: '生活' },
  { key: 'dev', cn_text: 'Dev' },
  { key: 'photo-share', cn_text: '贴图' },
  { key: 'expose', cn_text: '曝光' },
  { key: 'inside', cn_text: '内版' },
  { key: 'meaningless', cn_text: '无意义', adminOnly: true },
  { key: 'sandbox', cn_text: '沙盒' },
];

export interface NavCategoryOption {
  key: string;
  label: string;
  fullLabel: string;
}

export function getAllNavCategoryOptions(
  categories: NsCategory[],
  isAdmin?: boolean
): NavCategoryOption[] {
  const baseCats = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  const visible = baseCats.filter((c) => !c.adminOnly || isAdmin);
  const out: NavCategoryOption[] = [
    { key: 'all', label: '全部', fullLabel: '全部讨论' },
    { key: 'hot', label: '热榜', fullLabel: '热门榜单' },
    { key: 'lottery', label: '抽奖', fullLabel: '抽奖福利' },
    { key: 'award', label: '精品', fullLabel: '精品推荐' },
  ];
  const seen = new Set<string>(['all', 'hot', 'lottery', 'award']);
  for (const c of visible) {
    if (!c.key || seen.has(c.key)) continue;
    seen.add(c.key);
    out.push({ key: c.key, label: c.cn_text, fullLabel: c.cn_text });
  }
  return out;
}

export function getCategoryHref(key: string): string {
  if (key === 'all') return '/';
  if (key === 'hot') return '/#hot';
  if (key === 'lottery') return '/#lottery';
  if (key === 'award') return '/award';
  return `/categories/${key}`;
}
