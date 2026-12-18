import React, { useState } from 'react';

interface JewelleryImageProps {
  src?: string;
  alt: string;
  categoryName: string;
  productId?: string;
  className?: string;
}

export const JewelleryImage: React.FC<JewelleryImageProps> = ({
  src,
  alt,
  categoryName,
  productId,
  className = 'w-full h-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={`${alt} — ${categoryName} placeholder`}
        className="w-full h-full bg-gradient-to-br from-[#1B1510] via-[#120E0B] to-[#0A0807] border border-[#3E3124] flex flex-col items-center justify-center p-4 text-center"
      >
        <svg
          viewBox="0 0 64 64"
          className="w-10 h-10 text-[#C99E46] mb-2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        >
          <path d="M32 8 L44 20 L32 32 L20 20 Z" />
          <circle cx="32" cy="40" r="12" />
          <circle cx="32" cy="40" r="4" fill="currentColor" />
        </svg>
        <p className="text-[10px] uppercase tracking-[0.2em] text-[#C99E46]">{categoryName}</p>
        <p className="font-display text-sm text-[#FAF5EA] mt-0.5 line-clamp-1">{alt}</p>
        {productId && <p className="text-[10px] font-mono text-[#8A7B6A] mt-1">{productId}</p>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
