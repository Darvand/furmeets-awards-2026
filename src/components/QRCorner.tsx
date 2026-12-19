import { QRCodeSVG } from 'qrcode.react';
import { QrCode, Users } from 'lucide-react';

interface QRCornerProps {
  joinUrl: string;
  roomCode: string;
  visible: boolean;
  size: 'sm' | 'md' | 'lg';
  connectedCount: number;
  highlight?: boolean;
}

const PIXEL_MAP = {
  sm: 74,
  md: 102,
  lg: 142,
};

export function QRCorner({
  joinUrl,
  roomCode,
  visible,
  size,
  connectedCount,
  highlight = false,
}: QRCornerProps) {
  if (!visible) return null;

  const px = PIXEL_MAP[size];

  return (
    <div
      className={`fixed bottom-4 right-4 z-40 transition-all duration-500 ${
        highlight ? 'scale-105' : 'scale-100'
      }`}
    >
      <div
        className={`glass rounded-2xl p-2.5 flex flex-col items-center gap-1.5 shadow-2xl border ${
          highlight
            ? 'border-amber-400/70 shadow-[0_0_40px_rgba(251,191,36,0.35)]'
            : 'border-white/15'
        }`}
      >
        <div className="bg-white rounded-xl p-1.5 shadow-inner">
          <QRCodeSVG
            value={joinUrl}
            size={px}
            level="M"
            includeMargin={false}
            bgColor="#ffffff"
            fgColor="#0a0816"
          />
        </div>
        <div className="flex items-center justify-between w-full px-1 gap-2">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase text-amber-300">
            <QrCode className="w-3 h-3" />
            {roomCode}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-200/90">
            <Users className="w-3 h-3" />
            {connectedCount}
          </span>
        </div>
        <p className="text-[9px] text-white/60 font-medium tracking-wide uppercase -mt-1">
          Escanea para votar
        </p>
      </div>
    </div>
  );
}
