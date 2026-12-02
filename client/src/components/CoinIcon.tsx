import { useId } from 'react';

/** Crisp golden coin SVG icon used across balances, prices, trades, and board tiles. */
export function CoinIcon({ size = 14 }: { size?: number }): JSX.Element {
  const uid = useId().replace(/:/g, '');
  const gOuter = `cgO-${uid}`;
  const gInner = `cgI-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className="coin-svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gOuter} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id={gInner} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.5" fill={`url(#${gOuter})`} />
      <circle cx="12" cy="12" r="7.5" fill={`url(#${gInner})`} stroke="#fef9c3" strokeWidth="1" strokeOpacity="0.6" />
      <path
        d="M12 7.2v9.6M14.3 9.4c0-1.1-1-1.9-2.3-1.9s-2.3.8-2.3 1.8c0 2.3 4.6 1.6 4.6 4.1 0 1.1-1 1.9-2.3 1.9s-2.3-.8-2.3-1.9"
        stroke="#78350f"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Inline coin amount badge with golden coin icon. */
export function Coins({
  value,
  size = 13,
}: {
  value: React.ReactNode;
  size?: number;
}): JSX.Element {
  return (
    <span className="coins-amount">
      <CoinIcon size={size} />
      <span>{value}</span>
    </span>
  );
}
