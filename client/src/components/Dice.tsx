const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Die({ value }: { value: number }): JSX.Element {
  const pips = PIPS[value] ?? [];
  return (
    <div className="die" role="img" aria-label={`Die showing ${value}`}>
      {Array.from({ length: 9 }, (_, cell) => (
        <span key={cell}>{pips.includes(cell) ? <span className="pip" /> : null}</span>
      ))}
    </div>
  );
}

export function Dice({ dice }: { dice: [number, number] | null }): JSX.Element {
  const pair = dice ?? [1, 1];
  return (
    <div className="dice">
      <Die value={pair[0]} />
      <Die value={pair[1]} />
    </div>
  );
}
