type Props = {
  cases: number;
  passed: number;
  /** Number of the broken rule, or 0. The broken case is the one after the last pass. */
  broke: number;
  sealed: boolean;
  running?: boolean;
  picked?: number | null;
  onPick?: (i: number) => void;
};

/** A repeatable wobble, so that every streak looks hand made but never changes between visits. */
const wobble = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function Streak({ i, state }: { i: number; state: 'gold' | 'base' | 'blank' }) {
  const [a, b, c] = [wobble(i, 1), wobble(i, 2), wobble(i, 3)];
  const line = `M${5 + a * 4} ${23 + b * 3} Q${20 + c * 8} ${20 + a * 5} ${42 + b * 4} ${22 + c * 3}`;
  if (state === 'blank') return <path d={line} class="streak blank" />;
  if (state === 'base') {
    return (
      <>
        <path d={line} class="streak base" />
        <path d="M16 23 H32 M24 15 V31" class="cross" />
      </>
    );
  }
  return (
    <>
      <path d={line} class="streak gold" pathLength={1} />
      <path d={line} class="streak shine" pathLength={1} transform="translate(1 -1.6)" />
    </>
  );
}

/**
 * Assayers rub metal on a dark stone and read the streak it leaves. Here every hidden test is one
 * streak: gold when the code passed it, dull and crossed when it did not.
 */
export function Stone({ cases, passed, broke, sealed, running, picked, onPick }: Props) {
  const tested = passed + (broke ? 1 : 0);
  return (
    <div class="stone" data-running={running ? '' : undefined}>
      <svg width="0" height="0" aria-hidden="true">
        <filter id="rubbed" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035 0.42" numOctaves="3" seed="7" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="5" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -6 4.7" result="gaps" />
          <feComposite in="rough" in2="gaps" operator="in" />
        </filter>
      </svg>
      <ol class="streaks" aria-label="Hidden tests">
        {Array.from({ length: cases }, (_, i) => {
          const state = i < passed ? 'gold' : broke && i === passed ? 'base' : 'blank';
          const word = state === 'gold' ? 'passed' : state === 'base' ? 'failed' : sealed ? 'not run yet' : 'does not exist yet';
          return (
            <li key={i} style={{ '--n': i % 10 }}>
              <button
                type="button"
                class="slot"
                aria-label={`Test ${i + 1}: ${word}`}
                aria-pressed={picked === i}
                disabled={i >= tested || !onPick}
                onClick={() => onPick?.(i)}
              >
                <svg viewBox="0 0 48 46" aria-hidden="true" style={{ rotate: `${-38 + wobble(i, 4) * 12}deg` }}>
                  <Streak i={i} state={state} />
                </svg>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
