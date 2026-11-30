import { useState } from 'react';
import { Shield } from 'lucide-react';

interface GuardAvatarProps {
  name: string;
  initials: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function GuardAvatar({
  name,
  initials,
  avatarUrl,
  size = 'md',
}: GuardAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const sizeClasses = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-xs',
    lg: 'h-12 w-12 text-sm',
  }[size];

  if (avatarUrl && !imgError) {
    return (
      <img
        src={avatarUrl}
        alt={`Officer ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClasses} rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-200 dark:bg-slate-800`}
      />
    );
  }

  return (
    <div
      className={`${sizeClasses} rounded-lg shrink-0 flex items-center justify-center font-display font-semibold bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700`}
      aria-label={`Officer ${name}`}
    >
      {initials || <Shield className="h-4 w-4 text-slate-500" />}
    </div>
  );
}
