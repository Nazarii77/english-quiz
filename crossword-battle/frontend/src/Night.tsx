// A fixed seed keeps the constellations still between renders.
function stars() {
  let seed = 1823
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: 320 }, (_, i) => {
    const x = rand() * 1600,
      y = rand() * 960
    const opacity = 0.18 + rand() * 0.64
    return i % 16 === 0 ? (
      <path
        key={i}
        d="M0 -7 Q.5 -.6 5 0 Q.5 .6 0 7 Q-.5 .6 -5 0 Q-.5 -.6 0 -7"
        transform={`translate(${x} ${y}) scale(${0.45 + rand() * 0.8})`}
        opacity={opacity}
      />
    ) : (
      <circle key={i} cx={x} cy={y} r={0.45 + rand() * 1.15} opacity={opacity} />
    )
  })
}

const dots = stars()
function trees(side: number) {
  return Array.from({ length: 95 }, (_, i) => {
    const x = (i * 71) % 520
    const y = 921 + x * 0.14 + 20 * Math.sin(x * 0.016 + side)
    const size = Math.max(0.08, (1 - x / 600) * (0.09 + ((i * 31 + side * 15) % 61) / 90))
    return <use key={i} href="#pine" transform={`translate(${x} ${y}) scale(${size})`} />
  })
}
const woods = [trees(0), trees(1)]

export function Night() {
  return (
    <div className="night" aria-hidden="true">
      <svg viewBox="0 0 1600 1000" preserveAspectRatio="none">
        <defs>
          <linearGradient id="peak" x2=".1" y2="1">
            <stop stopColor="#6946ae" />
            <stop offset="1" stopColor="#312968" />
          </linearGradient>
          <linearGradient id="hill" x2="0" y2="1">
            <stop stopColor="#372e78" />
            <stop offset="1" stopColor="#191a46" />
          </linearGradient>
          <linearGradient id="comet">
            <stop stopColor="#c8bfff" stopOpacity="0" />
            <stop offset="1" stopColor="#e2deff" />
          </linearGradient>
          <path
            id="pine"
            d="M0-162L-12-119L-6-123L-21-90L-13-95L-32-54L-20-60L-43-12L-6-19V15H6V-19L43-12L20-60L32-54L13-95L21-90L6-123L12-119Z"
          />
        </defs>
        <g fill="#c7ceff">{dots}</g>
        <g fill="url(#comet)" opacity=".55">
          <path d="M0 0L100 -1Q106 0 100 1Z" transform="translate(450 110) rotate(154)" />
          <path d="M0 0L155 -1.35Q162 0 155 1.35Z" transform="translate(1480 385) rotate(154)" />
          <path d="M0 0L85 -1Q88 0 85 1Z" transform="translate(280 545) rotate(154)" />
        </g>
        <path
          fill="url(#peak)"
          opacity=".56"
          d="M0 683L45 714L63 710L130 757L177 741L250 789L320 754L371 801L412 785L529 870L620 836L714 892L902 867L957 836L1012 854L1142 772L1185 807L1295 716L1340 746L1374 735L1428 759L1503 689L1525 699L1600 629V1000H0Z"
        />
        <path
          fill="#9070db"
          opacity=".18"
          d="M0 683L45 714L63 710L130 757L59 729L67 743L35 720L41 745L0 710ZM320 754L371 801L352 797L344 810L320 782L301 790ZM1295 716L1279 750L1270 746L1233 781ZM1600 629L1580 681L1567 677L1557 710L1553 687L1500 736Z"
        />
        <path
          fill="url(#hill)"
          d="M0 726L30 742L67 737L139 805L194 818L206 811L290 850L375 814L402 831L452 845L535 891L702 910L971 906L1100 886L1212 839L1262 850L1355 795L1418 815L1500 758L1557 739L1600 693V1000H0Z"
        />
        <g fill="#17183e">
          <path d="M0 808Q71 805 152 861T353 907L659 976L810 942L941 974L1262 916L1470 848L1600 785V1000H0Z" />
          <g transform="translate(0 -66) scale(1 .99)">{woods[1]}</g>
          <g transform="translate(1600 -76) scale(-1 .99)">{woods[0]}</g>
        </g>
        <g fill="#0e1030">
          <path d="M0 927Q97 890 222 940T558 970L660 1000H0ZM1600 902Q1510 895 1420 933T1040 1000H1600Z" />
          {woods[0]}
          <g transform="translate(1600 0) scale(-1 1)">{woods[1]}</g>
          <use href="#pine" transform="translate(34 948) scale(1.1)" />
          <use href="#pine" transform="translate(1565 929) scale(1.23)" />
          <use href="#pine" transform="translate(1509 947) scale(.87)" />
        </g>
      </svg>
      <svg className="planet" viewBox="0 0 240 148">
        <defs>
          <linearGradient id="saturn" x1=".3" x2=".68" y2="1">
            <stop stopColor="#9782ff" />
            <stop offset=".55" stopColor="#5a4fb9" />
            <stop offset="1" stopColor="#252360" />
          </linearGradient>
          <clipPath id="orbit">
            <circle cx="120" cy="74" r="58" />
          </clipPath>
        </defs>
        <g transform="rotate(-24 120 74)">
          <ellipse cx="120" cy="74" rx="108" ry="15" stroke="#7c71d5" strokeWidth="8" fill="none" />
          <circle cx="120" cy="74" r="58" fill="url(#saturn)" />
          <g clipPath="url(#orbit)" fill="none" stroke="#a997fc" opacity=".34">
            <path d="M50 25Q115 60 190 26M50 48Q115 77 190 46" strokeWidth="9" />
            <path d="M50 56Q115 85 190 54M50 90Q115 126 190 89" strokeWidth="4" />
          </g>
          <path d="M12 74a108 15 0 0 0 216 0" stroke="#b4a0ff" strokeWidth="8" fill="none" />
        </g>
      </svg>
      <div className="moon" />
    </div>
  )
}
