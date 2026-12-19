interface AvatarProps {
  name: string;
  avatarUrl?: string;
  emoji?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  glow?: boolean;
  crown?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-8 h-8 text-base',
  sm: 'w-11 h-11 text-xl',
  md: 'w-16 h-16 text-3xl',
  lg: 'w-24 h-24 text-5xl',
  xl: 'w-32 h-32 text-6xl',
  '2xl': 'w-44 h-44 text-8xl',
};

export function Avatar({
  name,
  avatarUrl,
  emoji = '🐾',
  color = '#a855f7',
  size = 'md',
  glow = false,
  crown = false,
  className = '',
}: AvatarProps) {
  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {crown && (
        <span
          className="absolute -top-6 left-1/2 -translate-x-1/2 text-4xl drop-shadow-[0_4px_12px_rgba(251,191,36,0.75)] animate-bounce z-10"
          aria-hidden="true"
        >
          👑
        </span>
      )}
      <div
        className={`${SIZE_MAP[size]} rounded-full flex items-center justify-center overflow-hidden border-2 select-none relative transition-all duration-300`}
        style={{
          background: `radial-gradient(circle at 30% 25%, ${color}ee, ${color}55 70%, #0d0a1f)`,
          borderColor: glow ? '#fbbf24' : 'rgba(255,255,255,0.28)',
          boxShadow: glow
            ? `0 0 38px rgba(251,191,36,0.6), 0 0 70px ${color}66`
            : `0 10px 26px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.35)`,
        }}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name}
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <span className="leading-none drop-shadow">{emoji}</span>
        )}
      </div>
    </div>
  );
}
