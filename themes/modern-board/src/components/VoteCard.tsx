import { useEffect, useRef, useState } from 'preact/hooks';
import type { NsUser, NsVoteInfo } from '@ns-shared/types/nodeseek';
import { apiVoteInfo, apiVoteSubmit } from '@ns-shared/services/nodeseek-api';
import { IconCheck } from './Icons';

interface VoteCardProps {
  voteId: number;
  user: NsUser | null;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function VoteCard({ voteId, user, onToast }: VoteCardProps) {
  const [vote, setVote] = useState<NsVoteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const reqIdRef = useRef(0);

  const load = async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const info = await apiVoteInfo(voteId);
      if (reqId !== reqIdRef.current) return;
      setVote(info);
      if (info) {
        const pre = info.items.filter((it) => it.voted).map((it) => it.id);
        setSelected(pre);
      }
    } catch {
      if (reqId === reqIdRef.current) setVote(null);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    setVote(null);
    setSelected([]);
    void load();
    return () => {
      reqIdRef.current++;
    };
  }, [voteId]);

  const activeVote = vote && vote.id === voteId ? vote : null;

  if (loading || !activeVote) {
    if (!loading && !activeVote) return null;
    return (
      <div class="ns-vote-card">
        <div class="ns-skel" style={{ width: '48%', height: '16px', marginBottom: '10px' }} />
        <div class="ns-skel" style={{ width: '100%', height: '34px', marginBottom: '6px' }} />
        <div class="ns-skel" style={{ width: '100%', height: '34px' }} />
      </div>
    );
  }

  const alreadyVoted = activeVote.items.some((it) => it.voted);
  const totalVotes = activeVote.items.reduce((acc, it) => acc + (it.count || 0), 0);
  const canSubmit = Boolean(user && !alreadyVoted && !activeVote.locked && selected.length > 0);

  const toggleItem = (id: number) => {
    if (alreadyVoted || activeVote.locked) return;
    if (!activeVote.multiple) {
      setSelected([id]);
    } else {
      setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    if (!confirm('确认提交投票？提交后不可修改。')) return;
    setSubmitting(true);
    try {
      const res = await apiVoteSubmit(selected);
      if (res.success) {
        onToast('投票成功', 'success');
        await load();
      } else {
        onToast(res.message || '提交投票失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '提交投票失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="ns-vote-card">
      <div class="ns-vote-head">
        <div>
          <div class="ns-vote-title">{activeVote.title}</div>
          <div class="ns-vote-sub ns-num">
            {activeVote.multiple ? '多选投票' : '单选投票'} · 共 {totalVotes} 票
            {activeVote.locked ? ' · 已结束' : alreadyVoted ? ' · 已投票' : ''}
          </div>
        </div>
      </div>

      <div class="ns-vote-options">
        {activeVote.items.map((item) => {
          const pct = totalVotes > 0 ? Math.round((item.count / totalVotes) * 100) : 0;
          const isPicked = selected.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              class={`ns-vote-option${isPicked ? ' is-selected' : ''}${alreadyVoted || activeVote.locked ? ' is-result' : ''}`}
              onClick={() => toggleItem(item.id)}
              disabled={alreadyVoted || activeVote.locked}
            >
              {(alreadyVoted || activeVote.locked) && (
                <div class="ns-vote-bar" style={{ width: `${pct}%` }} />
              )}
              <span class="ns-vote-opt-label">
                <span class={`ns-vote-check${isPicked ? ' is-checked' : ''}`}>
                  {isPicked && <IconCheck size={11} />}
                </span>
                <span>{item.text}</span>
              </span>
              {(alreadyVoted || activeVote.locked) && (
                <span class="ns-vote-stat ns-num">
                  {item.count} 票 ({pct}%)
                </span>
              )}
            </button>
          );
        })}
      </div>

      {!alreadyVoted && !activeVote.locked && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
          {user ? (
            <button
              type="button"
              class="ns-btn ns-btn-primary ns-btn-sm"
              disabled={!canSubmit || submitting}
              onClick={() => void handleSubmit()}
            >
              {submitting ? '提交中…' : '提交投票'}
            </button>
          ) : (
            <a href="/signIn.html" class="ns-btn ns-btn-secondary ns-btn-sm">
              登录后参与投票
            </a>
          )}
        </div>
      )}
    </div>
  );
}
