import css from './home.module.css'

/** A paper slip with a torn edge and a warning mark. */
export function Logo() {
  return (
    <svg width="22" height="30" viewBox="6 2 20 27" aria-hidden="true">
      <path d="M6 2h20v27l-3.3-3-3.4 3-3.3-3-3.3 3-3.4-3L6 29z" fill="#0b5c48" />
      <path d="M16 7.5v9" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="16" cy="21.4" r="2" fill="#fff" />
    </svg>
  )
}

/** A toothed wheel: the teeth are the dashes of one thick line. */
function Gear({ x, y, r, teeth }: { x: number; y: number; r: number; teeth: number }) {
  const step = (2 * Math.PI * r) / teeth / 2
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke="currentColor">
      <circle r={r} strokeWidth={r * 0.2} strokeDasharray={`${step.toFixed(3)} ${step.toFixed(3)}`} />
      <circle r={r * 0.78} strokeWidth={r * 0.3} />
      <circle r={r * 0.2} strokeWidth={r * 0.16} />
      {[0, 60, 120].map((turn) => <path key={turn} d={`M${-r * 0.66} 0H${-r * 0.26}M${r * 0.26} 0H${r * 0.66}`} strokeWidth={r * 0.13} transform={`rotate(${turn})`} />)}
    </g>
  )
}

/** The timing chain from the story, hanging loose between its two wheels. */
export function TimingChain() {
  return (
    <svg className={css.chain} viewBox="0 0 1000 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <Gear x={270} y={330} r={210} teeth={30} />
      <Gear x={800} y={250} r={115} teeth={16} />
      <path d="M255 96 790 124M330 556C470 700 640 640 850 366" fill="none" stroke="currentColor" strokeWidth="26" strokeDasharray="30 12" />
    </svg>
  )
}

const ICONS = {
  Cars: 'M5 30v-7l4-2 5-9h18l7 9 4 2v7M5 30h5m9 0h11m9 0h4M14 12v9M24 12v9M9 21h29M10 30a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M30 30a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0',
  Phones: 'M15 5h18a2 2 0 0 1 2 2v34a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM13 35h22M22 39h4',
  Laptops: 'M10 9h28v21H10zM4 37h40l-6-7H10zM20 34h8',
  Generators: 'M6 40V14h36v26M4 40h40M12 9h20v10H12zM12 26h11v9H12zM28 25h9M28 30h9M28 35h9',
  ACs: 'M4 11h40v15H4zM9 21h30M34 16h4M13 31c0 4-4 3-4 7M24 31c0 4-3 3-3 7M35 31c0 4 4 3 4 7',
  Appliances: 'M13 4h22v39H13zM13 18h22M18 9v5M18 23v8M16 43v2M32 43v2',
}

export function Trades() {
  return (
    <ul className={css.trades}>
      {Object.entries(ICONS).map(([name, lines]) => (
        <li key={name}>
          <svg viewBox="0 0 48 48" aria-hidden="true"><path d={lines} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" /></svg>
          {name}
        </li>
      ))}
    </ul>
  )
}
