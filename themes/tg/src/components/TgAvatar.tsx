import { useEffect, useState } from 'preact/hooks';

const TG_AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #ff7b7b 0%, #e15058 100%)',
  'linear-gradient(135deg, #ffbe5c 0%, #e88e25 100%)',
  'linear-gradient(135deg, #9d8cff 0%, #6f5ce2 100%)',
  'linear-gradient(135deg, #6ad77c 0%, #37a44d 100%)',
  'linear-gradient(135deg, #59cde8 0%, #2196be 100%)',
  'linear-gradient(135deg, #64b5f6 0%, #2a85e0 100%)',
  'linear-gradient(135deg, #ff85c0 0%, #d14c90 100%)',
];

interface TgAvatarProps {
  uid: number;
  name: string;
  src?: string;
  class?: string;
  onClick?: (e: MouseEvent) => void;
}

export function TgAvatar({ uid, name, src, class: cls = 'tg-chat-avatar', onClick }: TgAvatarProps) {
  const resolvedSrc = src || (uid > 0 ? `/avatar/${uid}.png` : '');
  const [failed, setFailed] = useState(!resolvedSrc);

  useEffect(() => {
    setFailed(!resolvedSrc);
  }, [resolvedSrc]);

  if (failed || !resolvedSrc) {
    const initial = (name || '?').trim().slice(0, 1).toUpperCase() || '?';
    const bg = TG_AVATAR_GRADIENTS[Math.abs(uid || 0) % TG_AVATAR_GRADIENTS.length];
    return (
      <span
        class={`${cls} tg-avatar-fallback`}
        style={{ background: bg }}
        aria-hidden="true"
        onClick={onClick}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={name}
      class={cls}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      onClick={onClick}
    />
  );
}
