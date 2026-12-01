import { useEffect, useState } from 'preact/hooks';
import type {
  MainViewKind,
  NsCategory,
  NsFriendItem,
  NsMemberCardItem,
  NsProviderItem,
  NsRulingItem,
} from '@ns-shared/types/nodeseek';
import {
  apiRulingById,
  apiRulingList,
  apiSearchMemberCards,
  fetchFriendsPage,
  fetchProvidersPage,
  formatRelativeTime,
  formatRulingAction,
} from '@ns-shared/services/nodeseek-api';
import { IconDrumstick, IconExternal, IconSearch } from './Icons';

export interface CommunityStageProps {
  view: Exclude<MainViewKind, 'feed'>;
  categories: NsCategory[];
  initialMemberQuery?: string;
  initialRulingId?: number | null;
  onOpenPostById: (postId: number) => void;
  onPeekUser: (uid: number) => void;
}

export function CommunityStage(props: CommunityStageProps) {
  const { view, categories, initialMemberQuery = '', initialRulingId = null, onOpenPostById, onPeekUser } = props;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rulings, setRulings] = useState<NsRulingItem[]>([]);
  const [rulingPage, setRulingPage] = useState(1);
  const [rulingTotalPages, setRulingTotalPages] = useState(1);
  const [rulingSearchInput, setRulingSearchInput] = useState('');
  const [rulingSearch, setRulingSearch] = useState('');
  const [providers, setProviders] = useState<NsProviderItem[]>([]);
  const [friends, setFriends] = useState<NsFriendItem[]>([]);
  const [memberInput, setMemberInput] = useState(initialMemberQuery);
  const [memberQuery, setMemberQuery] = useState(initialMemberQuery);
  const [members, setMembers] = useState<NsMemberCardItem[]>([]);

  useEffect(() => {
    const t = window.setTimeout(() => setRulingSearch(rulingSearchInput), 300);
    return () => window.clearTimeout(t);
  }, [rulingSearchInput]);

  useEffect(() => {
    const t = window.setTimeout(() => setMemberQuery(memberInput), 320);
    return () => window.clearTimeout(t);
  }, [memberInput]);

  useEffect(() => {
    let active = true;
    setError(null);
    setLoading(true);
    const run = async () => {
      try {
        if (view === 'ruling') {
          if (initialRulingId) {
            const list = await apiRulingById(initialRulingId);
            if (active) {
              setRulings(list);
              setRulingTotalPages(1);
            }
          } else {
            const res = await apiRulingList(rulingPage, rulingSearch);
            if (active) {
              setRulings(res.items);
              setRulingTotalPages(res.totalPages);
            }
          }
        } else if (view === 'providers') {
          const list = await fetchProvidersPage();
          if (active) setProviders(list);
        } else if (view === 'friends') {
          const list = await fetchFriendsPage();
          if (active) setFriends(list);
        } else if (view === 'members' && memberQuery.trim()) {
          const list = await apiSearchMemberCards(memberQuery);
          if (active) setMembers(list);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : '加载失败');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [view, rulingPage, rulingSearch, initialRulingId, memberQuery]);

  const title =
    view === 'ruling'
      ? '管理记录'
      : view === 'providers'
        ? '合作商家'
        : view === 'friends'
          ? '友情链接'
          : '查找坛友';

  return (
    <section className="ns-claude-code-feed-wrap">
      <div className="ns-claude-code-feed-hero">
        <h1 className="ns-claude-code-feed-greeting">{title}</h1>
      </div>

      {view === 'ruling' && (
        <div className="ns-claude-code-launcher-card">
          <div className="ns-claude-code-launcher-input-row">
            <IconSearch size={15} />
            <input
              type="text"
              className="ns-claude-code-launcher-input"
              placeholder="按用户名、理由或关键字筛选管理记录…"
              value={rulingSearchInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setRulingPage(1);
                  setRulingSearch((e.target as HTMLInputElement).value);
                }
              }}
              onInput={(e) => {
                setRulingPage(1);
                setRulingSearchInput((e.target as HTMLInputElement).value);
              }}
            />
          </div>
        </div>
      )}

      {view === 'members' && (
        <div className="ns-claude-code-launcher-card">
          <div className="ns-claude-code-launcher-input-row">
            <IconSearch size={15} />
            <input
              type="text"
              className="ns-claude-code-launcher-input"
              placeholder="输入用户名关键词查找坛友，回车查询…"
              value={memberInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setMemberQuery((e.target as HTMLInputElement).value);
              }}
              onInput={(e) => setMemberInput((e.target as HTMLInputElement).value)}
            />
          </div>
        </div>
      )}

      {loading && <div className="ns-claude-code-state">正在加载…</div>}
      {error && <div className="ns-claude-code-state">{error}</div>}

      {!loading && view === 'ruling' && (
        <>
          {rulings.map((r) => (
            <div key={r.id} className="ns-claude-code-notif-item" style={{ cursor: 'default' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4, fontSize: 13 }}>
                  <span className="ns-claude-code-tag">#{r.id}</span>
                  <button
                    type="button"
                    className="ns-claude-code-author-trigger"
                    onClick={() => onPeekUser(r.target_member_id)}
                  >
                    <strong>{r.target_member_name}</strong>
                  </button>
                  <span style={{ color: 'var(--cc-ink-3)' }}>由 {r.admin_member_name} 处理</span>
                  <span style={{ color: 'var(--cc-ink-3)' }}>· {formatRelativeTime(r.created_at)}</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--cc-ink-2)' }}>
                  {formatRulingAction(r.request, categories).join(' · ')}
                </div>
              </div>
              {r.post_id > 0 && (
                <button
                  type="button"
                  className="ns-claude-code-btn is-sm"
                  onClick={() => onOpenPostById(r.post_id)}
                >
                  查看帖子
                </button>
              )}
            </div>
          ))}
          {rulingTotalPages > 1 && (
            <div className="ns-claude-code-pager">
              <button
                type="button"
                className="ns-claude-code-btn is-sm"
                disabled={rulingPage <= 1}
                onClick={() => setRulingPage((p) => p - 1)}
              >
                上一页
              </button>
              <span className="ns-claude-code-feed-sub">
                {rulingPage} / {rulingTotalPages}
              </span>
              <button
                type="button"
                className="ns-claude-code-btn is-sm"
                disabled={rulingPage >= rulingTotalPages}
                onClick={() => setRulingPage((p) => p + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}

      {!loading && view === 'providers' && (
        <div className="ns-claude-code-community-grid">
          {providers.map((p) => (
            <button
              key={`${p.uid}-${p.name}`}
              type="button"
              className="ns-claude-code-community-card"
              style={{ textAlign: 'left', cursor: 'pointer' }}
              onClick={() => (p.uid ? onPeekUser(p.uid) : window.open(p.href, '_blank', 'noopener,noreferrer'))}
            >
              {p.logo && <img src={p.logo} alt={p.name} className="ns-claude-code-avatar" />}
              <strong style={{ fontSize: 13.5 }}>{p.name}</strong>
            </button>
          ))}
        </div>
      )}

      {!loading && view === 'friends' && (
        <div className="ns-claude-code-community-grid">
          {friends.map((f) => (
            <a
              key={f.href}
              href={f.href}
              target="_blank"
              rel="noopener noreferrer"
              className="ns-claude-code-community-card"
            >
              {f.icon && <img src={f.icon} alt="" className="ns-claude-code-avatar is-sm" />}
              <span style={{ flex: 1, fontWeight: 550, fontSize: 13.5 }}>{f.name}</span>
              <IconExternal size={13} />
            </a>
          ))}
        </div>
      )}

      {!loading && view === 'members' && (
        <div className="ns-claude-code-community-grid">
          {members.map((m) => (
            <button
              key={m.uid}
              type="button"
              className="ns-claude-code-community-card"
              style={{ textAlign: 'left', cursor: 'pointer' }}
              onClick={() => onPeekUser(m.uid)}
            >
              <img src={m.avatar} alt={m.name} className="ns-claude-code-avatar" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.name}</div>
                <div className="ns-claude-code-feed-sub" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span>Lv{m.rank ?? 0}</span>
                  <span>·</span>
                  <span className="ns-claude-code-inline-stat">
                    <IconDrumstick size={11} />
                    {m.coin ?? '-'}
                  </span>
                  <span>·</span>
                  <span>帖{m.nPost ?? '-'}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
