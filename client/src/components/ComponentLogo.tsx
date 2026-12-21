import { useId } from 'react';
import type { TileIndex } from '@tm/shared';

/** Unique, role-accurate multi-color game-art SVG logo for each of the 24 components. */
export function ComponentLogo({
  index,
  size = 23,
}: {
  index: TileIndex;
  size?: number;
}): JSX.Element {
  const uid = useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={{ filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.58))' }}
      aria-hidden="true"
    >
      {renderLogo(index, uid)}
    </svg>
  );
}

function renderLogo(index: TileIndex, uid: string): JSX.Element {
  const g1 = `g1-${uid}`;
  const g2 = `g2-${uid}`;

  switch (index) {
    // 1: Student Sign-up — Sky-blue user + Emerald plus badge
    case 1:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="100%" stopColor="#16a34a" />
            </linearGradient>
          </defs>
          <circle cx="9.5" cy="7.5" r="4" fill={`url(#${g1})`} />
          <path d="M2.5 20.5c0-3.8 3.1-6.2 7-6.2s7 2.4 7 6.2H2.5Z" fill={`url(#${g1})`} />
          <circle cx="18.5" cy="10.5" r="4.2" fill={`url(#${g2})`} />
          <path d="M18.5 8.5v4M16.5 10.5h4" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
        </>
      );

    // 3: Student Profile — Indigo ID card + Warm cream avatar
    case 3:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#4338ca" />
            </linearGradient>
          </defs>
          <rect x="2.5" y="4" width="19" height="16" rx="3.5" fill={`url(#${g1})`} />
          <circle cx="8.8" cy="10.5" r="2.5" fill="#fef3c7" />
          <path d="M5 17.2c.5-2 2-3.2 3.8-3.2s3.3 1.2 3.8 3.2H5Z" fill="#fef3c7" />
          <rect x="13.8" y="8.8" width="5.2" height="2" rx="1" fill="#ffffff" />
          <rect x="13.8" y="12.8" width="4" height="2" rx="1" fill="#c7d2fe" />
        </>
      );

    // 4: Password Reset — Amber-gold padlock + Silver shackle + Mint arrow
    case 4:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <path d="M8 11V8a4 4 0 0 1 7.6-1.7" stroke={`url(#${g2})`} strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="18,3.2 18,8 13.2,7.2" fill="#34d399" />
          <rect x="5" y="10.5" width="14" height="10.5" rx="3" fill={`url(#${g1})`} />
          <circle cx="12" cy="15.5" r="1.7" fill="#1e1b18" />
        </>
      );

    // 6: Organiser Role — Royal gold crown + Ruby & Sapphire jewels
    case 6:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
          </defs>
          <path d="M3 17.5L4.8 7.5 9.5 11.5 12 5l2.5 6.5 4.7-4 1.8 10H3Z" fill={`url(#${g1})`} />
          <rect x="3.5" y="18.4" width="17" height="2.6" rx="1.3" fill="#eab308" />
          <circle cx="12" cy="14" r="1.5" fill="#f43f5e" />
          <circle cx="7.5" cy="14.5" r="1.2" fill="#38bdf8" />
          <circle cx="16.5" cy="14.5" r="1.2" fill="#38bdf8" />
        </>
      );

    // 7: College Sign-in — Warm sandstone/ivory classical campus building
    case 7:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
          </defs>
          <polygon points="12,3 2,9.5 22,9.5" fill={`url(#${g1})`} />
          <rect x="4.5" y="10" width="3" height="8" rx="0.8" fill={`url(#${g2})`} />
          <rect x="10.5" y="10" width="3" height="8" rx="0.8" fill={`url(#${g2})`} />
          <rect x="16.5" y="10" width="3" height="8" rx="0.8" fill={`url(#${g2})`} />
          <rect x="2.5" y="18.5" width="19" height="2.8" rx="1.2" fill={`url(#${g1})`} />
        </>
      );

    // 8: Privacy Controls — Cobalt-blue shield + Mint-green check
    case 8:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
          </defs>
          <path d="M12 2.5L20 6v5.8c0 5-3.4 8.7-8 10.4-4.6-1.7-8-5.4-8-10.4V6l8-3.5Z" fill={`url(#${g1})`} />
          <path d="M8.5 12.2l2.4 2.4 4.8-5" stroke="#86efac" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    // 9: Two-step Login — Warm brass key + Cyan security teeth
    case 9:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fcd34d" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <circle cx="8" cy="12" r="4.8" fill={`url(#${g1})`} />
          <circle cx="7.5" cy="12" r="1.7" fill="#0b141c" />
          <rect x="11.5" y="10.2" width="10" height="3.6" rx="1.5" fill={`url(#${g1})`} />
          <rect x="15.8" y="13.2" width="2.3" height="3.2" rx="0.8" fill="#22d3ee" />
          <rect x="19" y="13.2" width="2.3" height="2.4" rx="0.8" fill="#22d3ee" />
        </>
      );

    // 11: Create Event — Crisp white calendar + Coral-red header + Green plus
    case 11:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>
          <rect x="3" y="5" width="18" height="16" rx="3.2" fill={`url(#${g1})`} />
          <path d="M3 8.2A3.2 3.2 0 0 1 6.2 5h11.6A3.2 3.2 0 0 1 21 8.2V10H3V8.2Z" fill={`url(#${g2})`} />
          <rect x="7" y="2.8" width="2.4" height="4" rx="1.2" fill="#e2e8f0" />
          <rect x="14.6" y="2.8" width="2.4" height="4" rx="1.2" fill="#e2e8f0" />
          <path d="M12 12.5v5.5M9.2 15.2h5.6" stroke="#16a34a" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );

    // 13: Form Validation — Emerald green badge + Crisp white check
    case 13:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="100%" stopColor="#15803d" />
            </linearGradient>
          </defs>
          <rect x="3.5" y="3.5" width="17" height="17" rx="4.2" fill={`url(#${g1})`} />
          <path d="M8 12.2l2.8 2.8 5.4-5.8" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    // 14: Edit or Cancel — Amber-yellow pencil + Coral eraser + Silver tip
    case 14:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
          </defs>
          <path d="M14.5 4.5l5 5L8.6 20.4l-5.4.8.8-5.4L14.5 4.5Z" fill={`url(#${g1})`} />
          <path d="M16.5 2.5l5 5-2 2-5-5 2-2Z" fill="#fb7185" />
          <path d="M4 16.5l3.5 3.5" stroke="#e2e8f0" strokeWidth="2" />
        </>
      );

    // 16: Search and Filter — Sky-cyan glass lens + Slate-gold handle
    case 16:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <path d="M14.5 14.5l5.8 5.8" stroke="#f59e0b" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="10.2" cy="10.2" r="6.5" fill={`url(#${g1})`} />
          <circle cx="10.2" cy="10.2" r="3.6" fill="#0f172a" />
          <path d="M8.2 8.2a2.5 2.5 0 0 1 2.8-.6" stroke="#bae6fd" strokeWidth="1.4" strokeLinecap="round" />
        </>
      );

    // 17: Poster Upload — Vivid violet frame + Bright gold upload arrow
    case 17:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="100%" stopColor="#7e22ce" />
            </linearGradient>
          </defs>
          <rect x="3" y="4" width="18" height="16" rx="3.2" fill={`url(#${g1})`} />
          <path d="M12 16V8.5M8.5 11.5L12 8l3.5 3.5" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    // 18: Seat Booking — Crimson-rose ticket + Gold star
    case 18:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#be123c" />
            </linearGradient>
          </defs>
          <path d="M2.5 8.5A2.5 2.5 0 0 1 5 6h14a2.5 2.5 0 0 1 2.5 2.5V10a2 2 0 0 0 0 4v1.5A2.5 2.5 0 0 1 19 18H5a2.5 2.5 0 0 1-2.5-2.5V14a2 2 0 0 0 0-4V8.5Z" fill={`url(#${g1})`} />
          <rect x="9" y="8" width="1.6" height="8" rx="0.8" fill="#881337" />
          <circle cx="15.2" cy="12" r="2.3" fill="#fde047" />
        </>
      );

    // 19: Offline Check-in — Pearl cloud + Bright orange sync check
    case 19:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
          </defs>
          <path d="M6.5 18.5h11a4.2 4.2 0 0 0 .8-8.3A5.8 5.8 0 0 0 6.8 8.8 4 4 0 0 0 6.5 18.5Z" fill={`url(#${g1})`} />
          <path d="M9.5 13.5l2 2 3.8-4" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    // 21: Event Ratings — Rich golden-amber star
    case 21:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <path
            d="M12 2.6l2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 16.9l-5.7 2.9 1.1-6.2-4.5-4.4 6.3-.9L12 2.6Z"
            fill={`url(#${g1})`}
          />
        </>
      );

    // 23: Reminders — Warm gold bell + Crimson notification dot
    case 23:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          <path d="M18.5 16H5.5l1.6-2.4V9.5a4.9 4.9 0 0 1 9.8 0v4.1l1.6 2.4Z" fill={`url(#${g1})`} />
          <circle cx="12" cy="18.5" r="2.2" fill="#f59e0b" />
          <circle cx="17.5" cy="6.2" r="2.8" fill="#ef4444" stroke="#0b141c" strokeWidth="1.2" />
        </>
      );

    // 24: Share Event — Electric cyan & mint connected nodes
    case 24:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <path d="M7 12l10-6M7 12l10 6" stroke="#cbd5e1" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="18" cy="5.5" r="3.2" fill="#4ade80" />
          <circle cx="6" cy="12" r="3.2" fill={`url(#${g1})`} />
          <circle cx="18" cy="18.5" r="3.2" fill="#f472b6" />
        </>
      );

    // 26: QR Check-in — Crisp white QR blocks + Neon cyan scanner corner
    case 26:
      return (
        <>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.6" fill="#f8fafc" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" fill="#f8fafc" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" fill="#f8fafc" />
          <rect x="5" y="5" width="3.5" height="3.5" rx="0.6" fill="#0f172a" />
          <rect x="15.5" y="5" width="3.5" height="3.5" rx="0.6" fill="#0f172a" />
          <rect x="5" y="15.5" width="3.5" height="3.5" rx="0.6" fill="#0f172a" />
          <rect x="13.5" y="13.5" width="3.4" height="3.4" rx="0.8" fill="#22d3ee" />
          <rect x="17.6" y="17.6" width="3.4" height="3.4" rx="0.8" fill="#22d3ee" />
        </>
      );

    // 27: Event Chat — Bright teal-mint speech bubble + White message lines
    case 27:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2dd4bf" />
              <stop offset="100%" stopColor="#0f766e" />
            </linearGradient>
          </defs>
          <path d="M3.5 6.5A3 3 0 0 1 6.5 3.5h11a3 3 0 0 1 3 3v7.5a3 3 0 0 1-3 3H9l-4.8 4v-4A3 3 0 0 1 3.5 14V6.5Z" fill={`url(#${g1})`} />
          <rect x="7.5" y="8" width="9" height="2" rx="1" fill="#ffffff" />
          <rect x="7.5" y="11.5" width="6" height="2" rx="1" fill="#ccfbf1" />
        </>
      );

    // 28: Live Seat Count — Dark slate screen + Lime pulse + Live red dot
    case 28:
      return (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3.2" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
          <path d="M5.5 13h3.2l2-5 3 8 2-3h3" stroke="#4ade80" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="17.5" cy="7.5" r="1.6" fill="#ef4444" />
        </>
      );

    // 29: Test Payment — Royal blue card + Gold EMV chip
    case 29:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#1e40af" />
            </linearGradient>
          </defs>
          <rect x="2.5" y="5" width="19" height="14" rx="3" fill={`url(#${g1})`} />
          <rect x="2.5" y="8.5" width="19" height="3" fill="#0f172a" />
          <rect x="5.5" y="13.8" width="5" height="2.8" rx="0.8" fill="#fbbf24" />
        </>
      );

    // 31: Activity Log — Warm amber notebook + Colorful activity lines
    case 31:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          <rect x="3.5" y="3.5" width="17" height="17" rx="3.2" fill={`url(#${g1})`} />
          <rect x="7" y="7.5" width="10" height="2" rx="1" fill="#78350f" />
          <rect x="7" y="11" width="10" height="2" rx="1" fill="#78350f" />
          <rect x="7" y="14.5" width="7" height="2" rx="1" fill="#78350f" />
        </>
      );

    // 33: Organiser Dashboard — Multi-color analytics bars (Coral, Gold, Cyan)
    case 33:
      return (
        <>
          <rect x="4" y="13" width="4" height="7.5" rx="1.2" fill="#fb7185" />
          <rect x="10" y="8.5" width="4" height="12" rx="1.2" fill="#fbbf24" />
          <rect x="16" y="4" width="4" height="16.5" rx="1.2" fill="#38bdf8" />
        </>
      );

    // 34: Data Export — Silver tray + Emerald green upward arrow
    case 34:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4ade80" />
              <stop offset="100%" stopColor="#16a34a" />
            </linearGradient>
          </defs>
          <path d="M4 14v4a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 18v-4" stroke="#cbd5e1" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M12 15.5V5" stroke={`url(#${g1})`} strokeWidth="3.2" strokeLinecap="round" />
          <polygon points="12,3 7.3,8.8 16.7,8.8" fill={`url(#${g1})`} />
        </>
      );

    // 36: Attendance Reports — Teal clipboard + Gold clip + White lines
    case 36:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2dd4bf" />
              <stop offset="100%" stopColor="#0f766e" />
            </linearGradient>
          </defs>
          <rect x="4.5" y="4.5" width="15" height="16.5" rx="2.8" fill={`url(#${g1})`} />
          <rect x="8.5" y="2.8" width="7" height="3.2" rx="1.4" fill="#fbbf24" />
          <rect x="8" y="10" width="8" height="2" rx="1" fill="#ffffff" />
          <rect x="8" y="14" width="5.5" height="2" rx="1" fill="#ccfbf1" />
        </>
      );

    // 37: AI Help Desk — Futuristic silver-cyan bot + Glowing sky eyes
    case 37:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
          </defs>
          <rect x="11" y="3" width="2" height="4" rx="1" fill="#94a3b8" />
          <circle cx="12" cy="3" r="1.7" fill="#38bdf8" />
          <rect x="4" y="7" width="16" height="12.5" rx="3.8" fill={`url(#${g1})`} />
          <circle cx="9" cy="12.5" r="1.6" fill="#0284c7" />
          <circle cx="15" cy="12.5" r="1.6" fill="#0284c7" />
          <rect x="9" y="15.8" width="6" height="1.6" rx="0.8" fill="#1e293b" />
        </>
      );

    // 38: Event Suggestions — Pink-magenta primary sparkle + Gold secondary sparkle
    case 38:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#db2777" />
            </linearGradient>
          </defs>
          <path d="M11.5 2.5l2.2 6.2 6.2 2.2-6.2 2.2-2.2 6.2-2.2-6.2-6.2-2.2 6.2-2.2 2.2-6.2Z" fill={`url(#${g1})`} />
          <path d="M18.5 15l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" fill="#fde047" />
        </>
      );

    // 39: Fake Booking Check — Crimson-red alert shield + Crisp white !
    case 39:
      return (
        <>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f87171" />
              <stop offset="100%" stopColor="#b91c1c" />
            </linearGradient>
          </defs>
          <path d="M12 2.5L20 6v5.8c0 5-3.4 8.7-8 10.4-4.6-1.7-8-5.4-8-10.4V6l8-3.5Z" fill={`url(#${g1})`} />
          <rect x="11" y="7.5" width="2" height="5.5" rx="1" fill="#ffffff" />
          <circle cx="12" cy="15.8" r="1.3" fill="#ffffff" />
        </>
      );

    default:
      return <circle cx="12" cy="12" r="6" fill="#fbbf24" />;
  }
}

/** Custom SVG emblem for the 4 board corner tiles. */
export function CornerLogo({ corner }: { corner: string }): JSX.Element {
  const uid = useId().replace(/:/g, '');
  switch (corner) {
    case 'start':
      return (
        <svg width="42" height="24" viewBox="0 0 42 24" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={`st-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a3e635" />
              <stop offset="100%" stopColor="#4ade80" />
            </linearGradient>
          </defs>
          <path d="M4 3.5l14 8.5-14 8.5V3.5Z" fill={`url(#st-${uid})`} />
          <path d="M22 3.5l14 8.5-14 8.5V3.5Z" fill={`url(#st-${uid})`} />
        </svg>
      );

    case 'debug_jail':
      return (
        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 2.8c-3.4 0-6 2.5-6 5.6 0 1.8.8 3.2 2 4.1V14a1.5 1.5 0 0 0 1.5 1.5h5A1.5 1.5 0 0 0 16 14v-1.5c1.2-.9 2-2.3 2-4.1 0-3.1-2.6-5.6-6-5.6Z"
            stroke="#f8fafc"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <circle cx="9.8" cy="8.5" r="1.1" fill="#f8fafc" />
          <circle cx="14.2" cy="8.5" r="1.1" fill="#f8fafc" />
          <path d="M5 17.5l14 4M19 17.5l-14 4" stroke="#f8fafc" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );

    case 'hackathon':
      return (
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 2px 6px rgba(56, 189, 248, 0.38))' }} aria-hidden="true">
          <defs>
            <linearGradient id={`hk-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#2563eb" />
            </linearGradient>
            <linearGradient id={`hk2-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <rect x="4" y="4.5" width="16" height="11.5" rx="2" fill={`url(#hk-${uid})`} stroke={`url(#hk2-${uid})`} strokeWidth="1.4" />
          <path d="M9.5 8.5L7.3 10.2l2.2 1.8M14.5 8.5l2.2 1.7-2.2 1.8M12.8 8l-1.6 4.5" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M2 17.5h20l-1.4 2.3a1.5 1.5 0 0 1-1.3.7H4.7a1.5 1.5 0 0 1-1.3-.7L2 17.5Z" fill={`url(#hk2-${uid})`} />
        </svg>
      );

    case 'tax_audit':
    default:
      return (
        <svg width="38" height="38" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={`tx-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </linearGradient>
          </defs>
          <path d="M5 3.5h14v17l-2.3-1.6-2.3 1.6-2.4-1.6-2.4 1.6-2.3-1.6L5 20.5v-17Z" fill={`url(#tx-${uid})`} />
          <path d="M8.5 8.5h7M8.5 12h4.5" stroke="#0f172a" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="15.2" cy="14.5" r="1.4" fill="#0f172a" />
        </svg>
      );
  }
}

/** Custom glossy game-art icons for mystery tiles (Secret Mission keeps its crystal ball). */
export function MysteryLogo({ mystery }: { mystery: string }): JSX.Element | null {
  const uid = useId().replace(/:/g, '');
  switch (mystery) {
    case 'treasure':
      return (
        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 3px 8px rgba(245, 158, 11, 0.45))' }} aria-hidden="true">
          <defs>
            <linearGradient id={`tr1-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id={`tr2-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#78350f" />
            </linearGradient>
          </defs>
          <path d="M3 10.5C3 7.2 5.2 5 8.5 5h7C18.8 5 21 7.2 21 10.5V12H3v-1.5Z" fill={`url(#tr1-${uid})`} />
          <rect x="3" y="11.5" width="18" height="9" rx="2.4" fill={`url(#tr1-${uid})`} />
          <rect x="5" y="13.5" width="14" height="5" rx="1.2" fill={`url(#tr2-${uid})`} />
          <rect x="10.2" y="11.2" width="3.6" height="5.2" rx="1.6" fill="#fde047" />
          <circle cx="12" cy="13.5" r="0.9" fill="#451a03" />
        </svg>
      );

    case 'chance':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 3px 8px rgba(244, 114, 182, 0.45))' }} aria-hidden="true">
          <defs>
            <linearGradient id={`ch-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f9a8d4" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
          <path
            d="M8.5 8.2a3.8 3.8 0 0 1 7.3 1.4c0 2.2-2.6 2.8-3.4 4.2-.3.5-.4 1-.4 1.5"
            stroke={`url(#ch-${uid})`}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <circle cx="12" cy="19.2" r="2.1" fill={`url(#ch-${uid})`} />
        </svg>
      );

    case 'mystery_box':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 3px 6px rgba(245, 158, 11, 0.3))' }} aria-hidden="true">
          <defs>
            <linearGradient id={`mb-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fcd34d" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <polygon points="12,3 20.5,7.5 12,12 3.5,7.5" fill="#fde68a" />
          <polygon points="3.5,7.5 12,12 12,21 3.5,16.5" fill={`url(#mb-${uid})`} />
          <polygon points="20.5,7.5 12,12 12,21 20.5,16.5" fill="#92400e" />
        </svg>
      );

    case 'black_market':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2.5" y="8" width="8.5" height="6.5" rx="2.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.6" />
          <rect x="13" y="8" width="8.5" height="6.5" rx="2.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.6" />
          <path d="M11 10.5h2" stroke="#94a3b8" strokeWidth="1.8" />
        </svg>
      );

    case 'client_twist':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 2px 6px rgba(56, 189, 248, 0.4))' }} aria-hidden="true">
          <path
            d="M12 12c0-1.6 1.4-2.8 3-2.8 2.4 0 4 2 4 4.3 0 3.3-2.8 5.5-6.2 5.5-4.3 0-7.3-3.2-7.3-7.4C5.5 6.8 9.2 3.5 14 3.5"
            stroke="#38bdf8"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'hacker_attack':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 2px 6px rgba(248, 113, 113, 0.4))' }} aria-hidden="true">
          <path d="M12 3L20.5 7v5.5c0 4.6-3.3 8.1-8.5 9.8-5.2-1.7-8.5-5.2-8.5-9.8V7L12 3Z" fill="#dc2626" />
          <path d="M9 10l6 6M15 10l-6 6" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );

    case 'server_glitch':
      return (
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 3px 8px rgba(250, 204, 21, 0.45))' }} aria-hidden="true">
          <defs>
            <linearGradient id={`sg-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <polygon points="13.5,2.5 5.5,13.5 11.5,13.5 10,21.5 18.5,10.5 12.5,10.5" fill={`url(#sg-${uid})`} />
        </svg>
      );

    case 'secret_mission':
    default:
      return null;
  }
}

/**
 * High-craft glossy SVG crystal ball emblem for Secret Mission hero reveals.
 * Matches the board's violet orb while scaling crisply for cinematic landings.
 */
export function SecretMissionOrb({ size = 112 }: { size?: number }): JSX.Element {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className="sm-orb-svg"
    >
      <defs>
        <radialGradient id={`smo-outer-${uid}`} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#f5d0fe" stopOpacity="0.98" />
          <stop offset="28%" stopColor="#c084fc" />
          <stop offset="62%" stopColor="#7e22ce" />
          <stop offset="88%" stopColor="#3b0764" />
          <stop offset="100%" stopColor="#1e0633" />
        </radialGradient>
        <radialGradient id={`smo-core-${uid}`} cx="50%" cy="56%" r="44%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
          <stop offset="38%" stopColor="#e879f9" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#581c87" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`smo-rim-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="72%" stopColor="#e879f9" stopOpacity="0" />
          <stop offset="93%" stopColor="#f0abfc" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.25" />
        </radialGradient>
        <linearGradient id={`smo-sheen-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="48%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`smo-base-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5b4322" />
          <stop offset="28%" stopColor="#d4a652" />
          <stop offset="52%" stopColor="#f5d98e" />
          <stop offset="78%" stopColor="#a6752d" />
          <stop offset="100%" stopColor="#463118" />
        </linearGradient>
        <clipPath id={`smo-clip-${uid}`}>
          <circle cx="60" cy="54" r="40" />
        </clipPath>
      </defs>

      {/* Ornate brushed-gold cradle collar */}
      <ellipse cx="60" cy="96" rx="28" ry="8" fill="#180d22" fillOpacity="0.7" />
      <path
        d="M36 90 C36 84 44 82 60 82 C76 82 84 84 84 90 L88 97 C88 102 76 105 60 105 C44 105 32 102 32 97 Z"
        fill={`url(#smo-base-${uid})`}
        stroke="#2c1d0c"
        strokeWidth="1.5"
      />
      <ellipse cx="60" cy="87.5" rx="22" ry="4.5" fill="#2d1a0d" fillOpacity="0.7" />

      {/* Outer translucent crystal sphere */}
      <circle cx="60" cy="54" r="40" fill={`url(#smo-outer-${uid})`} />

      {/* Animated interior nebula wisps clipped to the glass */}
      <g clipPath={`url(#smo-clip-${uid})`}>
        <ellipse className="sm-orb-wisp-a" cx="56" cy="58" rx="30" ry="18" fill={`url(#smo-core-${uid})`} />
        <path
          className="sm-orb-wisp-b"
          d="M20 62 C36 42, 62 72, 98 46 L102 74 C76 92, 42 86, 18 76 Z"
          fill="#d8b4fe"
          fillOpacity="0.28"
        />
        <circle className="sm-orb-spark" cx="62" cy="52" r="4.5" fill="#ffffff" fillOpacity="0.82" />
        <circle cx="48" cy="64" r="2.2" fill="#f5d0fe" fillOpacity="0.78" />
        <circle cx="74" cy="44" r="1.8" fill="#fae8ff" fillOpacity="0.85" />
        {/* Diagonal glass sheen sweep */}
        <rect
          className="sm-orb-sheen"
          x="10"
          y="-10"
          width="24"
          height="140"
          transform="rotate(24 60 54)"
          fill={`url(#smo-sheen-${uid})`}
        />
      </g>

      {/* Soft rim light & curved primary glass reflection */}
      <circle cx="60" cy="54" r="40" fill={`url(#smo-rim-${uid})`} stroke="#e9d5ff" strokeOpacity="0.5" strokeWidth="1.2" />
      <path
        d="M36 40 C40 27, 51 22, 64 23"
        stroke="#ffffff"
        strokeOpacity="0.78"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <ellipse cx="42" cy="30" rx="5.5" ry="3.2" transform="rotate(-26 42 30)" fill="#ffffff" fillOpacity="0.82" />
      <circle cx="78" cy="70" r="3" fill="#e9d5ff" fillOpacity="0.48" />
    </svg>
  );
}
