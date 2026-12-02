const PIP_COORDS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-0.24, 0.24], [0.24, -0.24]],
  3: [[-0.24, 0.24], [0, 0], [0.24, -0.24]],
  4: [[-0.24, 0.24], [0.24, 0.24], [-0.24, -0.24], [0.24, -0.24]],
  5: [[-0.24, 0.24], [0.24, 0.24], [0, 0], [-0.24, -0.24], [0.24, -0.24]],
  6: [[-0.24, 0.25], [0.24, 0.25], [-0.24, 0], [0.24, 0], [-0.24, -0.25], [0.24, -0.25]],
};

/** Lightweight SVG die for the Join hero card (avoids bundling Three.js on Join). */
export function Die({ value }: { value: number }): JSX.Element {
  const coords = PIP_COORDS[value] ?? PIP_COORDS[5]!;
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" role="img" aria-label={`Die showing ${value}`}>
      <defs>
        <linearGradient id="dieIvory" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e5e2d9" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="13" fill="url(#dieIvory)" stroke="#c7c2b6" strokeWidth="2" />
      {coords.map(([u, v], idx) => (
        <circle key={idx} cx={32 + u * 52} cy={32 + v * 52} r="4.6" fill="#111827" />
      ))}
    </svg>
  );
}
