/** The roof plane, siding and panels use local coordinates on the same pitched face. */
export function SampleRoofDrawing({ count }: { count: number }) {
  return (
    <svg viewBox="0 0 540 316" className="block w-full" role="img"
      aria-label={`Illustration of a house with ${count} solar panels`}>
      <defs>
        <linearGradient id="sample-facade" x2="0.25" y2="1">
          <stop stopColor="#35516a" /><stop offset="1" stopColor="#192d43" />
        </linearGradient>
        <linearGradient id="sample-glass" x2="0.3" y2="1">
          <stop stopColor="#286795" /><stop offset="0.46" stopColor="#16446b" />
          <stop offset="1" stopColor="#071e38" />
        </linearGradient>
        <linearGradient id="sample-evening" x2="0" y2="1">
          <stop stopColor="#fdd591" /><stop offset="1" stopColor="#d88345" />
        </linearGradient>
        <pattern id="sample-shingles" width="26" height="14" patternUnits="userSpaceOnUse">
          <rect width="26" height="14" fill="#38516a" />
          <path d="M0 0H26M0 7H26M13 0V7M0 7V14" stroke="#243a4e" strokeWidth="1" />
        </pattern>
        <g id="sample-module">
          <rect y="2" width="33" height="49" rx="1" fill="#081626" />
          <rect width="33" height="49" rx="1" fill="url(#sample-glass)" stroke="#a5dafa" strokeWidth="1.2" />
          <path d="M11 1V48M22 1V48M1 10H32M1 20H32M1 30H32M1 40H32" stroke="#89d4fa" strokeOpacity=".4" strokeWidth=".8" />
          <path d="M1 1H32L1 32Z" fill="#b7e3ff" opacity=".07" />
        </g>
        <g id="sample-window" stroke="#101f2f" strokeWidth="3">
          <rect width="39" height="37" fill="url(#sample-evening)" />
          <path d="M19 0V37M0 12H39" />
          <path d="M-3 39H42" stroke="#8aa5bc" />
        </g>
      </defs>
      <path d="M14 229L204 175L530 231L335 302Z" fill="#040f1b" opacity=".78" />
      <path d="M24 224L219 177L512 231L332 284Z" fill="#385065" stroke="#516e87" />
      <g transform="matrix(1 .16 0 1 64 140)">
        <path d="M0 0H268V84H0Z" fill="url(#sample-facade)" />
        <path d="M0 0H268V30L0 13Z" fill="#051629" opacity=".4" />
        <use href="#sample-window" x="18" y="28" />
        <use href="#sample-window" x="212" y="28" />
        <rect x="76" y="24" width="32" height="60" fill="#102234" stroke="#718ea1" strokeWidth="2" />
        <path d="M82 29H102V47H82Z" fill="url(#sample-evening)" />
        <circle cx="101" cy="57" r="1.8" fill="#f3cc92" />
        <path d="M61 84H111L98 97H48Z" fill="#809bb2" />
        <path d="M121 84V24H196V84" fill="#365167" stroke="#0b1d32" strokeWidth="4" />
        <path d="M123 35H194M123 48H194M123 61H194M123 74H194" stroke="#718da5" strokeWidth="1.5" />
        <path d="M123 84H194L171 107H100Z" fill="#839bad" />
      </g>
      <path d="M332 184L423 82L493 146V224L332 267Z" fill="#1b3148" />
      <path d="M332 184L423 82L493 146V157L332 200Z" fill="#25405a" />
      <path d="M401 145L432 137V148L401 156Z" fill="#11263b" stroke="#597890" />
      <g transform="matrix(1 -.265 0 1 359 201)">
        <use href="#sample-window" /><use href="#sample-window" x="67" />
      </g>
      <path d="M26 220L54 212V151L145 39L424 84L507 148V155L494 157L423 98L334 201L46 155V218Z"
        fill="#12273a" />
      <path d="M329 194L423 80L507 148" fill="none" stroke="#99aec2" strokeWidth="6" strokeLinejoin="round" />
      <g transform="matrix(.86 .138 -.54 .665 140 35)">
        <rect width="332" height="170" fill="url(#sample-shingles)" stroke="#8ca8bf" strokeWidth="3" />
        <path d="M0 0H332V6H0Z" fill="#b0bec7" />
        <path d="M0 168H332" stroke="#9fb7c8" strokeWidth="4" />
        {Array.from({ length: count }, (_, index) => (
          <use key={index} href="#sample-module" x={20 + index % 8 * 37} y={9 + Math.floor(index / 8) * 52} />
        ))}
      </g>
    </svg>
  );
}
