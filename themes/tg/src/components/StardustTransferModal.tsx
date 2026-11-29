import { useEffect, useRef, useState } from 'preact/hooks';
import type { NsUser } from '@ns-shared/types/nodeseek';
import { apiStardustPrepare, apiStardustSend } from '@ns-shared/services/nodeseek-api';
import { IconClose, IconExchange, IconSparkles } from './Icons';

interface StardustTransferModalProps {
  open: boolean;
  initialUid?: number | null;
  initialName?: string;
  initialAmount?: number;
  initialRefId?: number;
  user: NsUser | null;
  onClose: () => void;
  onUpdateUser: (patch: Partial<NsUser>) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function StardustTransferModal({
  open,
  initialUid = null,
  initialName = '',
  initialAmount = 1,
  initialRefId,
  user,
  onClose,
  onUpdateUser,
  onToast,
}: StardustTransferModalProps) {
  const [uidInput, setUidInput] = useState('');
  const [amountInput, setAmountInput] = useState('1');
  const [verifiedReceiver, setVerifiedReceiver] = useState<{ uid: number; name: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const verifyReqIdRef = useRef(0);

  const verifyUid = async (targetUid?: number) => {
    const uid = targetUid ?? parseInt(uidInput.trim(), 10);
    if (!uid || uid <= 0) {
      onToast('请输入有效的收款人 UID', 'warning');
      return null;
    }
    if (user && uid === user.member_id) {
      onToast('不能给自己转账', 'warning');
      return null;
    }
    const reqId = ++verifyReqIdRef.current;
    setVerifying(true);
    try {
      const res = await apiStardustPrepare(uid);
      if (reqId !== verifyReqIdRef.current) return null;
      if (res.success && res.receiver_name) {
        const info = { uid, name: res.receiver_name };
        setVerifiedReceiver(info);
        return info;
      }
      setVerifiedReceiver(null);
      onToast(res.message || '未找到该用户，请核对 UID', 'error');
      return null;
    } catch (e) {
      if (reqId !== verifyReqIdRef.current) return null;
      setVerifiedReceiver(null);
      onToast(e instanceof Error ? e.message : '核验用户失败', 'error');
      return null;
    } finally {
      if (reqId === verifyReqIdRef.current) setVerifying(false);
    }
  };

  useEffect(() => {
    if (!open) {
      verifyReqIdRef.current++;
      return;
    }
    setUidInput(initialUid ? String(initialUid) : '');
    setAmountInput(String(Math.max(1, initialAmount || 1)));
    setVerifiedReceiver(initialUid && initialName ? { uid: initialUid, name: initialName } : null);
    if (initialUid && !initialName) {
      void verifyUid(initialUid);
    }
    return () => {
      verifyReqIdRef.current++;
    };
  }, [open, initialUid, initialName, initialAmount]);

  if (!open) return null;

  const handleSubmit = async () => {
    if (!user || sending) return;
    const uid = parseInt(uidInput.trim(), 10);
    const diff = parseInt(amountInput.trim(), 10);
    if (!uid || uid <= 0) {
      onToast('请输入有效的收款人 UID', 'warning');
      return;
    }
    if (!diff || diff <= 0) {
      onToast('请输入大于 0 的星辰数量', 'warning');
      return;
    }
    if (diff > user.stardust) {
      onToast(`星辰余额不足（当前 ${user.stardust}）`, 'error');
      return;
    }

    let receiver = verifiedReceiver;
    if (!receiver || receiver.uid !== uid) {
      receiver = await verifyUid(uid);
      if (!receiver) return;
    }

    if (!confirm(`确认转账 ${diff} 颗星辰给「${receiver.name}」(UID ${receiver.uid})？\n转账后不可退回。`)) {
      return;
    }

    setSending(true);
    try {
      const res = await apiStardustSend(receiver.uid, diff, initialRefId);
      if (res.success) {
        onUpdateUser({ stardust: Math.max(0, user.stardust - diff) });
        onToast(`已向 ${receiver.name} 转账 ${diff} 星辰`, 'success');
        onClose();
      } else {
        onToast(res.message || '转账失败', 'error');
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '转账失败', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      class="ns-modal-layer"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
        backdropMouseDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label="星辰转账"
    >
      <div class="ns-modal-card" style={{ maxWidth: '460px' }}>
        <div class="ns-sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" class="ns-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px', fontWeight: 600 }}>星辰转账</strong>
          </div>
          {user && (
            <span class="ns-micro-badge is-pin ns-num">
              <IconSparkles size={12} />
              <span style={{ marginLeft: '4px' }}>余额 {user.stardust}</span>
            </span>
          )}
        </div>

        <div class="ns-settings-body" style={{ gap: '14px' }}>
          <div class="ns-settings-group" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label
                for="ns-transfer-uid"
                style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--ns-text-secondary)', marginBottom: '6px' }}
              >
                收款人 UID
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  id="ns-transfer-uid"
                  type="number"
                  min={1}
                  class="ns-input"
                  style={{ flex: 1 }}
                  value={uidInput}
                  placeholder="输入目标用户 UID（例如 9）"
                  onInput={(e) => {
                    verifyReqIdRef.current++;
                    setUidInput((e.target as HTMLInputElement).value);
                    setVerifiedReceiver(null);
                  }}
                />
                <button
                  type="button"
                  class="ns-btn ns-btn-secondary ns-btn-sm"
                  style={{ height: '34px' }}
                  disabled={verifying}
                  onClick={() => void verifyUid()}
                >
                  {verifying ? '核验中…' : '核验'}
                </button>
              </div>
            </div>

            {verifiedReceiver && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: 'var(--ns-accent-soft)',
                }}
              >
                <img
                  class="ns-avatar"
                  src={`/avatar/${verifiedReceiver.uid}.png`}
                  alt={verifiedReceiver.name}
                  width={32}
                  height={32}
                />
                <div style={{ fontSize: '13px' }}>
                  <div style={{ fontWeight: 600, color: 'var(--ns-text-primary)' }}>{verifiedReceiver.name}</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--ns-text-secondary)' }} class="ns-num">
                    UID {verifiedReceiver.uid} · 已核验收款账户
                  </div>
                </div>
              </div>
            )}

            <div>
              <label
                for="ns-transfer-amount"
                style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--ns-text-secondary)', marginBottom: '6px' }}
              >
                转账数量（星辰）
              </label>
              <input
                id="ns-transfer-amount"
                type="number"
                min={1}
                max={user?.stardust || 99999}
                class="ns-input"
                style={{ width: '100%' }}
                value={amountInput}
                onInput={(e) => setAmountInput((e.target as HTMLInputElement).value)}
              />
              <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
                {[1, 5, 10, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    class={`ns-chip-btn ns-num${amountInput === String(amt) ? ' is-active' : ''}`}
                    style={{ height: '26px', fontSize: '12px' }}
                    onClick={() => setAmountInput(String(amt))}
                  >
                    {amt} 星辰
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ fontSize: '12px', color: 'var(--ns-text-tertiary)', padding: '0 4px' }}>
            星辰转账由官方接口直接执行，发送后不可撤销，请确认收款人信息无误。
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" class="ns-btn ns-btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              class="ns-btn ns-btn-primary"
              disabled={sending || !uidInput.trim()}
              onClick={() => void handleSubmit()}
            >
              <IconExchange size={14} />
              <span>{sending ? '发送中…' : '确认转账'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
