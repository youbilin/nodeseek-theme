import { useEffect, useState } from 'preact/hooks';
import type { NsVoteInfo } from '@ns-shared/types/nodeseek';
import { apiVoteInfo, apiVoteSubmit } from '@ns-shared/services/nodeseek-api';

export interface VoteCardProps {
  voteId: number;
  onToast: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function VoteCard({ voteId, onToast }: VoteCardProps) {
  const [vote, setVote] = useState<NsVoteInfo | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void apiVoteInfo(voteId)
      .then((info) => {
        if (!active || !info) return;
        setVote(info);
        setPicked(info.items.filter((i) => i.voted).map((i) => i.id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [voteId]);

  if (!vote) return null;

  const totalVotes = vote.items.reduce((sum, it) => sum + (it.count || 0), 0);
  const alreadyVoted = vote.items.some((it) => it.voted);

  const togglePick = (id: number) => {
    if (vote.locked || alreadyVoted) return;
    if (vote.multiple) {
      setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    } else {
      setPicked([id]);
    }
  };

  const submit = async () => {
    if (picked.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiVoteSubmit(picked);
      if (res.success) {
        onToast('投票已提交', 'success');
        const fresh = await apiVoteInfo(voteId);
        if (fresh) setVote(fresh);
      } else {
        onToast(res.message || '投票失败', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '投票失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ns-claude-code-vote-card">
      <div className="ns-claude-code-floor-head">
        <strong>{vote.title || `投票 #${vote.id}`}</strong>
        <span className="ns-claude-code-tag">
          {vote.multiple ? '多选' : '单选'} · {totalVotes} 票{vote.locked ? ' · 已结束' : ''}
        </span>
      </div>
      {vote.items.map((item) => {
        const pct = totalVotes > 0 ? Math.round((item.count / totalVotes) * 100) : 0;
        const isPicked = picked.includes(item.id);
        return (
          <button
            key={item.id}
            type="button"
            className={`ns-claude-code-vote-opt${isPicked ? ' is-picked' : ''}`}
            disabled={vote.locked || alreadyVoted}
            onClick={() => togglePick(item.id)}
          >
            <span className="ns-claude-code-vote-bar" style={{ width: `${pct}%` }} />
            <span className="ns-claude-code-vote-label">
              {item.voted ? '✓ ' : ''}
              {item.text}
            </span>
            <span className="ns-claude-code-vote-pct">
              {item.count} ({pct}%)
            </span>
          </button>
        );
      })}
      {!vote.locked && !alreadyVoted && (
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="ns-claude-code-btn is-primary is-sm"
            disabled={picked.length === 0 || submitting}
            onClick={() => void submit()}
          >
            {submitting ? '提交中…' : '提交投票'}
          </button>
        </div>
      )}
    </div>
  );
}
