import { useState } from 'react';

interface MadrasahLogoProps {
  className?: string;
}

export default function MadrasahLogo({ className = '' }: MadrasahLogoProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`w-[88px] h-[88px] rounded-full border-4 border-gold bg-bg-surface overflow-hidden shrink-0 flex items-center justify-center shadow-[0_6px_18px_-6px_rgba(11,42,91,0.18)] ${className}`}
    >
      {!imgError ? (
        <img
          src="/logo-madrasah.png"
          alt="Logo MA Biharul Ulum Ma'arif"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover scale-[1.6] translate-x-[4%] translate-y-[5%]"
        />
      ) : (
        <div
          aria-label="Logo MA Biharul Ulum Ma'arif"
          className="w-full h-full bg-mint flex flex-col items-center justify-center text-on-mint select-none"
        >
          <span className="text-xl font-extrabold leading-none tracking-tight text-heading">
            MA
          </span>
          <span className="mt-0.5 text-[10px] font-extrabold tracking-wider uppercase text-on-mint">
            BUM
          </span>
        </div>
      )}
    </div>
  );
}
