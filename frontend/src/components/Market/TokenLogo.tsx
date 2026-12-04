'use client';

import React, { useState } from 'react';

export default function TokenLogo({ mint, symbol, imageUrl, size = 40 }: { mint: string; symbol?: string; imageUrl?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const safeUrl = typeof imageUrl === 'string' && /^https:\/\//i.test(imageUrl) ? imageUrl : null;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-violet-400/25 bg-gradient-to-br from-violet-500/20 via-cyan-500/10 to-[#10091f]"
      style={{ width: size, height: size }} title={symbol || mint}>
      {safeUrl && !failed ? <img src={safeUrl} alt={symbol ? `${symbol} token logo` : 'Token logo'} loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFailed(true)} className="h-full w-full object-cover" /> :
        <span className="select-none text-sm font-black text-cyan">{(symbol || mint.slice(0, 2) || '◈').slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}
