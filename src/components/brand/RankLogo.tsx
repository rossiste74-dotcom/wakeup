import rankappLogo from '../../assets/brand/logo-rankapp.png';
import type { BrandId, ThemeMode } from '../../types/domain';
import { cn } from '../../utils/cn';

/**
 * Logo adattivo su sfondo trasparente:
 * - WakeUp (tema scuro): Arancio Intenso #EA4C00 + Oro Ambra #FBBF24 (trasparente)
 * - WakeUp (tema chiaro): Arancio Intenso #EA4C00 + Verde Militare #4B5D3B (trasparente)
 * - RankApp: logo classico configurabile
 */
export function RankLogo({
  brandId = 'wakeup',
  theme = 'dark',
  className = 'h-10 w-10',
}: {
  brandId?: BrandId;
  theme?: ThemeMode;
  className?: string;
}) {
  if (brandId === 'rankapp') {
    return (
      <img
        src={rankappLogo}
        alt="Logo RankApp"
        className={cn(
          'rounded-xl bg-white object-contain p-0.5 shadow-sm ring-1 ring-zinc-800/40',
          className,
        )}
      />
    );
  }

  const isLight = theme === 'light';
  const wColor = '#EA4C00';
  const arrowColor = isLight ? '#4B5D3B' : '#FBBF24';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="4 10 112 92"
      fill="none"
      role="img"
      aria-label="Logo WakeUp"
      className={cn('shrink-0', className)}
    >
      {/* Struttura W ingrandita (Arancio Intenso #EA4C00) */}
      <path d="M16 37 H41 L50 54 L42 61 L35 46 H28 L37 64 L30 70 Z" fill={wColor} />
      <path
        d="M36 79 L46 98 L60 76 L74 98 L98 44 L89 49 L73 82 L60 62 L47 82 L43 74 Z"
        fill={wColor}
      />
      {/* Chevron + Freccia ascendente (Oro Ambra su scuro / Verde Militare su chiaro) */}
      <path d="M51 37 L60 25 L69 37 L69 47 L60 36 L51 47 Z" fill={arrowColor} />
      <path
        d="M8 94 L60 45 L74 59 L89 23 L114 14 L94 56 L84 52 L96 29 L91 31 L76 72 L60 56 L8 94 Z"
        fill={arrowColor}
      />
    </svg>
  );
}
