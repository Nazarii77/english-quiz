import { useId } from 'react'

// All portraits share the same lighting, but have distinct silhouettes.
function Eyes({ y = 57, x = 18 }: { y?: number; x?: number }) {
  return (
    <g>
      {[50 - x, 50 + x].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={y} rx="4.1" ry="5.2" fill="#241b38" />
          <circle cx={cx - 1} cy={y - 1.7} r="1.45" fill="white" />
        </g>
      ))}
    </g>
  )
}

function Smile({ y = 64 }: { y?: number }) {
  return (
    <g transform={`translate(50 ${y})`}>
      <path
        d="M-7 5 Q-3 9 0 4 Q4 9 7 5 M0 4v-3"
        stroke="#342038"
        strokeWidth="2.3"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M-5-1C-5-4 5-4 5-1Q0 6-5-1" fill="#291c31" />
      <ellipse cx="-1.5" cy="-1.1" rx="1.7" ry=".8" fill="white" opacity=".55" />
    </g>
  )
}

function Fox({ fur }: { fur: string }) {
  return (
    <>
      <path d="M28 104Q25 77 50 74T73 104" fill="#e56b26" />
      <path d="M35 100Q48 66 65 100" fill="#fff4dd" />
      <path d="M13 52Q4 -2 18 8 Q35 17 40 30H61Q86 -4 89 14Q93 34 86 54" fill={fur} />
      <path d="M19 42Q11 4 32 30M81 42Q88 5 68 30" fill="#9b382f" />
      <path d="M21 39Q16 17 29 32M79 39Q84 17 71 32" fill="#f7997e" />
      <path
        d="M8 59Q13 26 43 26L39 20Q46 20 52 25L58 20L58 26Q88 30 92 59L97 65Q81 85 50 86Q18 85 3 65Z"
        fill={fur}
      />
      <path
        d="M10 61Q28 57 40 69Q50 58 60 69Q76 56 90 61L97 65L87 68L90 72Q50 105 10 72L13 68L3 65Z"
        fill="#fff6df"
      />
      <path d="M26 46l6-3m36 0 6 3" stroke="#ffe3ad" strokeWidth="3.6" strokeLinecap="round" />
      <Eyes x={19} />
      <Smile y={66} />
    </>
  )
}

function Bunny({ fur }: { fur: string }) {
  return (
    <>
      <path d="M26 103Q25 75 50 75T74 103" fill="#edc9d8" />
      <path d="M23 48C-5 -3 30 -20 42 41M57 39C64 -12 99 -5 77 50" fill={fur} />
      <path d="M28 39C9 3 26 -4 36 38M63 37C70 1 88 0 72 41" fill="#ff97ac" />
      <path d="M10 66Q13 31 45 32L41 27Q51 27 54 33Q85 31 90 66C95 99 5 99 10 66" fill={fur} />
      <Eyes y={60} x={17} />
      <g fill="#ff94ad">
        <ellipse cx="23" cy="69" rx="6" ry="3.7" />
        <ellipse cx="77" cy="69" rx="6" ry="3.7" />
      </g>
      <Smile y={67} />
    </>
  )
}

function Frog({ fur }: { fur: string }) {
  return (
    <>
      <path d="M20 106Q23 71 50 71T80 106" fill="#5fbe43" />
      <path d="M31 100Q49 71 69 100" fill="#f8fdad" />
      <path d="M10 49C3 13 41 7 47 33H53C63 4 97 20 90 49C114 104 -14 104 10 49" fill={fur} />
      <ellipse cx="50" cy="72" rx="34" ry="16" fill="#e2ff9e" />
      {[29, 71].map((x) => (
        <circle key={x} cx={x} cy="39" r="12" fill="#fffde9" />
      ))}
      <Eyes y={39} x={21} />
      <path d="M35 58Q50 79 65 58Z" fill="#342038" />
      <path d="M42 65Q48 60 58 65Q50 72 42 65" fill="#ff8192" />
      <g fill="#ff9c75">
        <ellipse cx="21" cy="56" rx="7" ry="3.7" />
        <ellipse cx="79" cy="56" rx="7" ry="3.7" />
      </g>
      <path
        d="M15 34q2-7 10-9M62 29q4-5 10-5"
        stroke="white"
        opacity=".55"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </>
  )
}

function Cat({ fur }: { fur: string }) {
  return (
    <>
      <path d="M26 104Q26 72 50 74T74 104" fill="#cc8536" />
      <path d="M12 47Q7 -4 20 10L37 27Q50 24 63 27L80 10Q94 -2 88 48C103 106 -3 106 12 47" fill={fur} />
      <path d="M18 37L17 17L31 30M82 37L83 17L69 30" fill="#f68a6e" />
      <path
        d="M41 27l1 9M50 26v13M59 27l-1 9M11 52l8 3M11 62l8 1M89 52l-8 3M89 62l-8 1"
        stroke="#c87726"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <ellipse cx="50" cy="70" rx="19" ry="14" fill="#fff2cf" />
      <path
        d="M6 64l16 3M8 75l15-4M94 64l-16 3M92 75l-15-4"
        stroke="#69402f"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Eyes y={55} x={17} />
      <Smile />
      <path d="M30 86Q50 92 70 86" stroke="#a65afa" strokeWidth="6" />
      <circle cx="50" cy="92" r="6" fill="#ffed78" />
    </>
  )
}

const colors = [
  ['#ffcb65', '#ff7625', '#427dff', '#84dcff'],
  ['#fffdfd', '#f9dce5', '#dc4181', '#ff9ec8'],
  ['#c6fa69', '#77ce44', '#068f80', '#70f0b9'],
  ['#ffe486', '#ffac3e', '#dd6728', '#ffca68'],
]
export function Avatar({ seat }: { seat: number }) {
  const id = useId()
  const [light, dark, bg, edge] = colors[seat]
  const Animal = [Fox, Bunny, Frog, Cat][seat]
  return (
    <svg viewBox="0 0 100 100" className="avatar" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'fur'} x2="0" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={id + 'sky'} x2="0.6" y2="1">
          <stop stopColor={bg} />
          <stop offset="1" stopColor={edge} />
        </linearGradient>
        <clipPath id={id + 'disc'}>
          <circle cx="50" cy="50" r="49" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="49" fill={`url(#${id}sky)`} />
      <g clipPath={`url(#${id}disc)`}>
        <g transform="translate(3 5) scale(.94)">
          <Animal fur={`url(#${id}fur)`} />
        </g>
      </g>
      <circle cx="50" cy="50" r="49" stroke="white" strokeOpacity=".45" strokeWidth="2" fill="none" />
    </svg>
  )
}
