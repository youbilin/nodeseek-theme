export interface NsCategory {
  key: string;
  cn_text: string;
  icon?: string;
  showInNav?: boolean;
  adminOnly?: boolean;
  customizable?: boolean;
  showInIndex?: boolean;
}

export interface NsUser {
  member_id: number;
  member_name: string;
  isAdmin?: boolean;
  rank: number;
  coin: number;
  stardust: number;
  bio?: string;
  created_at?: string;
  roles?: Array<{ name: string; display_text: string }>;
  nPost?: number;
  nComment?: number;
  follows?: number;
  fans?: number;
  collectionCount?: number;
  unViewedCount?: {
    message: number;
    atMe: number;
    reply: number;
    all: number;
  };
}

export interface NsUnreadCounts {
  message: number;
  atMe: number;
  reply: number;
  all: number;
}

export interface NsRotateTopic {
  op: { uid: number; name: string; avatar: string; profile: string };
  lastCommenter?: { uid: number; name: string; profile: string };
  titleText: string;
  titleLink: string;
  postId: number;
  views: string | number;
  comments: number;
  lastCommentDate?: string;
  lastCommentDateRel?: string;
  category: string;
  categoryWord: string;
  pined?: boolean;
  locked?: boolean;
  award?: boolean;
}

export interface NsPostListItem {
  postId: number;
  title: string;
  href: string;
  authorUid: number;
  authorName: string;
  authorAvatar: string;
  views: number;
  commentsCount: number;
  lastCommenterName?: string;
  lastCommenterUid?: number;
  lastActiveIso?: string;
  lastActiveRel: string;
  lastCommentLink?: string;
  categoryKey: string;
  categoryName: string;
  isPinned?: boolean;
  isAward?: boolean;
  isLocked?: boolean;
  isBlocked?: boolean;
  rankLimit?: number;
  isAnnouncement?: boolean;
}

export interface NsCommentPoster {
  name: string;
  uid: number;
  info?: string;
  avatar: string;
  profile: string;
  isOp?: boolean;
  isMe?: boolean;
  roles?: Array<{ name: string; display_text: string }>;
}

export interface NsCommentItem {
  commentId: number;
  hot?: boolean;
  pined?: boolean;
  floorIndex: number;
  poster: NsCommentPoster;
  time: {
    createdDate: string;
    createdDateFormated: string;
    editedDate?: string;
    editedDateFormated?: string;
    createdDateRel: string;
    editedDateRel?: string;
    editedBy?: string;
  };
  markdown: string;
  html: string;
  liked: boolean;
  disliked: boolean;
  upvoted: boolean;
  likeCount: number;
  dislikeCount: number;
  upvoteCount: number;
  signature?: string;
  blocked?: boolean;
}

export interface NsPostDetail {
  postId: number;
  title: string;
  category: string;
  categoryWord: string;
  categoryLink: string;
  postPage: number;
  postPageCount: number;
  commentsPerPage?: number;
  rank: number;
  views: number;
  collectionCount: number;
  collected: boolean;
  op: { uid: number; name: string };
  locked: number;
  award: number;
  comments: NsCommentItem[];
  hasVote?: boolean;
  voteIds?: number[];
}

export interface NsVoteItem {
  id: number;
  text: string;
  count: number;
  voted?: boolean;
}

export interface NsVoteInfo {
  id: number;
  title: string;
  uid: number;
  multiple: boolean;
  isPublic: boolean;
  locked: boolean;
  items: NsVoteItem[];
}

export interface NsNotificationItem {
  id: number;
  viewed: number;
  comment_id: number;
  floor_id: number;
  created_at: string;
  commenter_id: number;
  commenter_name: string;
  title: string;
  post_id: number;
  first_comment_id?: number;
}

export interface NsMessageSummary {
  receiver_id: number;
  sender_id: number;
  max_id: number;
  content: string;
  created_at: string;
  viewed: number;
  sender_name: string;
  receiver_name: string;
}

export interface NsDirectMessage {
  id?: number;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: string;
  viewed?: number;
  markdown?: boolean;
}

export interface NsTodayProgress {
  postBonusCount: number;
  maxPostBonusCount: number;
  commentBonusCount: number;
  maxCommentBonusCount: number;
  maxFreeLike: number;
  freeLikeUsed: number;
}

export interface NsCreditRow {
  delta: number;
  balance: number;
  reason: string;
  createdAt: string;
}

export interface NsStardustRow {
  id: number;
  amount: number;
  balance?: number;
  reason: string;
  type?: string;
  peerId?: number;
  refId?: number;
  commentId?: number;
  createdAt: string;
  raw?: Record<string, unknown>;
}

export interface NsFanMember {
  member_id: number;
  member_name: string;
  rank?: number;
  coin?: number;
  stardust?: number;
  bio?: string;
  nPost?: number;
  nComment?: number;
  follows?: number;
  fans?: number;
  followed?: boolean;
  created_at_str?: string;
}

export interface NsAttendanceBoardRow {
  id: number;
  member_id: number;
  member_name: string;
  gain: number;
  created_at: string;
}

export interface NsRulingItem {
  id: number;
  request: string;
  admin_member_id: number;
  admin_member_name: string;
  target_member_id: number;
  target_member_name: string;
  post_id: number;
  comment_id: number;
  floor_index: number;
  created_at: string;
}

export interface NsProviderItem {
  name: string;
  uid: number;
  logo: string;
  href: string;
}

export interface NsFriendItem {
  name: string;
  href: string;
  icon: string;
}

export interface NsMemberCardItem {
  uid: number;
  name: string;
  avatar: string;
  bio?: string;
  rank?: number;
  coin?: number;
  stardust?: number;
  nPost?: number;
  nComment?: number;
  follows?: number;
  fans?: number;
  followed?: boolean;
}

export interface NsSpaceDiscussionItem {
  post_id: number;
  title: string;
  rank?: number;
  category?: string;
  created_at?: string;
  views?: number;
  comments?: number;
}

export interface NsSpaceCommentItem {
  comment_id?: number;
  post_id: number;
  floor_id: number;
  title: string;
  text: string;
  rank?: number;
  created_at?: string;
}

export interface NsSpaceCollectionItem {
  post_id: number;
  title: string;
  rank?: number;
  category?: string;
  created_at?: string;
  author?: string;
  author_id?: number;
}

export interface NsSpaceProfile {
  member_id: number;
  member_name: string;
  rank: number;
  coin?: number;
  stardust?: number;
  bio?: string;
  readme?: string;
  created_at?: string;
  created_at_str?: string;
  nPost?: number;
  nComment?: number;
  follows?: number;
  fans?: number;
  collectionCount?: number;
  isAdmin?: boolean | number;
  roles?: Array<{ name: string; display_text: string }>;
  followed?: boolean;
}

export interface NsPageConfig {
  pageType?: string;
  user?: NsUser | null;
  allCategory?: NsCategory[];
  rotateTopics?: NsRotateTopic[];
  postData?: Omit<NsPostDetail, 'comments' | 'views'> & {
    views: string | number;
    comments: Array<Omit<NsCommentItem, 'html'>>;
  };
  commmentPerPage?: number;
  enableCustomedStyle?: boolean;
}

export type ThemeMode = 'auto' | 'light' | 'dark';
export type AutoCheckinMode = 'random' | 'fixed';
export type SortMode = 'replyTime' | 'postTime';
export type HotSortMode = 'composite' | 'comments' | 'views' | 'award';
export type HotTimeRange = '6h' | '24h' | '3d' | '7d' | 'all';
export type LotteryFilterMode = 'all' | 'active' | 'ended';
export type ExportMdMode = 'op' | 'op-replies' | 'all';
export type ReportRenderSize = 'auto' | 'compact' | 'standard' | 'large' | 'xlarge';
export type ReportDockWidth = 'compact' | 'standard' | 'wide';
export type MainViewKind = 'feed' | 'ruling' | 'providers' | 'friends' | 'members';
export type SpaceTab = 'discussions' | 'comments' | 'collections';
export type AssetTab = 'progress' | 'credit' | 'stardust' | 'fans' | 'board';

export interface NsUserBadgeInfo {
  uid: number;
  name?: string;
  rank: number;
  coin?: number;
  roles: Array<{ name: string; display_text: string }>;
  createdAt?: string;
  joinDays?: number;
  joinDateStr?: string | null;
  /** True once `/api/account/getInfo/<uid>` has actually responded (prevents infinite refetch on sparse accounts). */
  hydrated?: boolean;
  fetchedAt: number;
}

export interface NsHotPostItem extends NsPostListItem {
  heatScore: number;
  rankNo?: number;
}

export interface ReadingHistoryItem {
  postId: number;
  title: string;
  authorName: string;
  authorUid: number;
  categoryKey: string;
  categoryName: string;
  visitedAt: number;
}

export interface KeywordFilterRule {
  id: string;
  pattern: string;
  isRegex?: boolean;
  target: 'title' | 'author' | 'both';
  enabled: boolean;
}

export interface ThemeBaseSettings {
  enabled: boolean;
  theme: ThemeMode;
  primaryNavKeys: string[];
  adBlockEnabled: boolean;
  hidePromotionInAll: boolean;
  hideSoldPosts: boolean;
  hideReadPosts: boolean;
  showSignatures: boolean;
  autoFoldLongCode: boolean;
  showTopBarLevel: boolean;
  extendedLevelEnabled: boolean;
  /** Automatically perform daily check-in when logged in (Beijing UTC+8, once per day) */
  autoCheckinEnabled: boolean;
  /** Check-in reward mode when autoCheckinEnabled is true: 'random' or 'fixed' (+5) */
  autoCheckinMode: AutoCheckinMode;
  defaultMdExportMode: ExportMdMode;
  postSheetExpanded: boolean;
  /** Which edge the Apple UI post reading sheet slides in from. */
  postSheetSide: 'left' | 'right';
  /** Reduce GPU/VRAM & RAM usage by disabling backdrop blur and shrinking in-memory cache */
  lowMemoryMode: boolean;
  /** Automatically open left ReportDock on wide viewports when a post contains :::: tabs or ANSI reports */
  autoSplitReportTabs: boolean;
  /** Content render scale for tabs / NodeQuality / ANSI reports (both inline and in left ReportDock) */
  reportRenderSize: ReportRenderSize;
  /** Width preset for the left ReportDock panel on wide screens */
  reportDockWidth: ReportDockWidth;
  keywordFilters: KeywordFilterRule[];
  blockedUsersLocal: string[];
  nodeImageApiKey: string;
  nodeImageAutoFetchKey: boolean;
  nodeImageFormat: 'markdown' | 'direct';
  pollUnreadSeconds: number;
  /** Enabled official theme sticker pack IDs (e.g. ['lulu18']) */
  enabledThemeStickerGroups: string[];
}

/** Backwards-compatible alias used by apple-ui and shared services */
export type AppleUiSettings = ThemeBaseSettings;

export interface StickerGroup {
  group: string;
  cn_text: string;
  is_video?: boolean;
  files: string[];
}

export interface ThemeOfficialStickerGroup {
  /** Unique pack id, e.g. 'lulu18' */
  id: string;
  /** Display name shown in picker tabs and theme settings */
  name: string;
  /** Short description shown in settings */
  description: string;
  /** Relative asset folder inside repository, e.g. 'assets/stickers/lulu18' */
  basePath: string;
  /** Cover image filename used as pack thumbnail */
  coverFile: string;
  /** Ordered sticker filenames */
  files: string[];
  /** Optional per-file fast CDN / NodeImage URLs; falls back to repo GitHub raw + jsDelivr */
  hostedUrls?: Record<string, string>;
  /** Primary raw base URL (defaults to repo GitHub raw main) */
  rawBase?: string;
  /** Fallback CDN base URL (defaults to jsDelivr main) */
  cdnBase?: string;
}

export interface CustomStickerItem {
  id: string;
  name: string;
  url: string;
  addedAt: number;
  /** Optional custom group/category label (defaults to '默认') */
  group?: string;
  /** Optional SHA-256 hex digest of original image bytes for deduplication */
  sha256?: string;
  /** Original image MIME type (e.g. 'image/gif', 'image/png', 'image/webp') */
  mimeType?: string;
  /** Original image file size in bytes */
  size?: number;
  /** True when the original lossless image binary is cached in extension local backup vault */
  hasLocalBackup?: boolean;
  /** True when stored as a local Data URL (legacy/debug only) */
  localOnly?: boolean;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'default' | 'success' | 'error' | 'warning';
}

declare global {
  interface Window {
    __config__?: NsPageConfig;
  }
  // Provided by Tampermonkey / Violentmonkey / ScriptCat when @grant unsafeWindow is enabled
  // eslint-disable-next-line no-var
  var unsafeWindow: (Window & { __config__?: NsPageConfig }) | undefined;
}
