import { useState } from 'react';

interface MadrasahLogoProps {
  compact?: boolean;
  className?: string;
}

export default function MadrasahLogo({
  compact = false,
  className = '',
}: MadrasahLogoProps) {
  const [imgError, setImgError] = useState(false);
  const sizeClasses = compact
    ? 'w-11 h-11 sm:w-12 sm:h-12'
    : 'w-16 h-16 sm:w-[72px] sm:h-[72px]';

  if (imgError) {
    return (
      <div
        aria-label="Logo Yayasan Biharul Ulum Ma'arif"
        className={`${sizeClasses} rounded-full bg-mint border border-border-card flex items-center justify-center text-heading shrink-0 select-none ${className}`}
      >
        <span className="text-sm font-extrabold leading-none tracking-tight">
          BU
        </span>
      </div>
    );
  }

  return (
    <img
      src="/assets/aistudio/Logo_YAYASAN_38a984e2.jpg"
      alt="Logo Yayasan Biharul Ulum Ma'arif Indonesia"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${sizeClasses} rounded-full bg-bg-surface object-contain shadow-xs shrink-0 ${className}`}
    />
  );
}
