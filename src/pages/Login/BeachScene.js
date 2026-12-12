// Illustration of the login page (design system: LoginScreen): mountains, the sea with a
// sailboat, the beach with the clinic building, umbrellas and palms. Pure SVG, no image files.
// Two versions: day (blue sea, green palms) and night (navy sea, setting sun, dark palms, lit windows).
//
// The drawing is extra wide (1400 units): the important part (clinic, boat, umbrellas, palms)
// sits in the middle 660 units, the sides are only sea, sand and more palms. With "slice"
// a short, wide panel trims the sides instead of the palm tops or the clinic roof.

const W = 1400;
const MID = 370; // left edge of the centre part

const DAY = {
  mountains: '#b8c8dd', seaTop: '#5d9bd3', seaBottom: '#2f78b9', waves: 0.35, glint: '#ffffff',
  sand: '#efdcb0', foam: null, trunk: '#3b4a2f', leaves: '#2f6b3a', leavesLight: '#3f8a4b',
  walls: '#f4f7fb', windows: '#c5d8ef', door: '#24395e', sun: null,
};
const NIGHT = {
  mountains: '#2a3f66', seaTop: '#2c4c82', seaBottom: '#1b3263', waves: 0.22, glint: '#d9b26a',
  sand: '#d8c49c', foam: '#e9eef6', trunk: '#15213a', leaves: '#15213a', leavesLight: '#1c2b49',
  walls: '#f4f1ea', windows: '#f2cc7a', door: '#1d3566', sun: '#efbf6a',
};

function Palm({ x, flip = false, scale = 1, c }) {
  return (
    <g transform={`translate(${x} 0) scale(${flip ? -scale : scale} ${scale})`}>
      <path d="M0 330 C 6 260, 14 200, 34 140" fill="none" stroke={c.trunk} strokeWidth="7" strokeLinecap="round" />
      <g fill={c.leaves}>
        <path d="M34 140 C 0 120, -30 128, -52 150 C -22 136, 4 138, 34 144 Z" />
        <path d="M34 140 C 10 104, -16 96, -40 100 C -10 110, 12 124, 34 144 Z" />
        <path d="M34 140 C 52 104, 82 96, 104 104 C 76 110, 54 124, 36 144 Z" />
        <path d="M34 140 C 70 128, 98 140, 112 166 C 88 146, 62 142, 36 146 Z" />
        <path d="M34 140 C 30 108, 40 84, 58 70 C 50 96, 44 118, 38 142 Z" />
      </g>
      <g fill={c.leavesLight}>
        <path d="M34 142 C 10 140, -8 150, -20 170 C 0 156, 16 150, 34 148 Z" />
        <path d="M36 142 C 60 146, 76 160, 82 182 C 68 164, 52 154, 36 150 Z" />
      </g>
    </g>
  );
}

function Umbrella({ x, color }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <line x1="0" y1="268" x2="0" y2="318" stroke="#6b4a2b" strokeWidth="3" />
      <path d="M-28 270 Q 0 238 28 270 Z" fill={color} />
    </g>
  );
}

const wave = (y) => `M0 ${y}` + ' q 15 -6 30 0 t 30 0'.repeat(W / 60);

export default function BeachScene({ night = false }) {
  const c = night ? NIGHT : DAY;
  return (
    <svg className="beach-scene" viewBox={`0 60 ${W} 270`} preserveAspectRatio="xMidYMax slice"
         aria-hidden="true" data-scene={night ? 'night' : 'day'}>
      <defs>
        <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.seaTop} />
          <stop offset="1" stopColor={c.seaBottom} />
        </linearGradient>
      </defs>

      {/* mountains far away */}
      <path d="M0 112 L120 96 L240 110 L360 94 L450 100 L520 112 L630 86 L730 108 L820 96 L930 110 L1030 98 L1140 108 L1260 92 L1400 104 V140 H0 Z" fill={c.mountains} />
      {/* setting sun on the horizon (night only), in front of the mountains, half hidden by the sea */}
      {c.sun && <circle cx={MID + 470} cy="130" r="40" fill={c.sun} />}
      {/* sea */}
      <rect y="128" width={W} height="150" fill="url(#sea)" />
      <g fill="none" stroke="#ffffff" strokeOpacity={c.waves} strokeWidth="2">
        <path d={wave(150)} />
        <path d={wave(236)} />
      </g>
      <g stroke={c.glint} strokeOpacity="0.7" strokeWidth="3" strokeLinecap="round">
        <path d="M120 176 H230" />
        <path d="M1180 168 H1300" />
      </g>
      {/* beach, with a line of foam at night */}
      <path d={`M0 266 Q ${W / 2} 244 ${W} 266 V330 H0 Z`} fill={c.sand} />
      {c.foam && <path d={`M0 266 Q ${W / 2} 244 ${W} 266`} fill="none" stroke={c.foam} strokeWidth="3" />}

      {/* palms on the far sides (only seen on wide screens) */}
      <Palm x={110} scale={0.95} c={c} />
      <Palm x={250} scale={0.75} c={c} />
      <Palm x={1290} flip scale={0.95} c={c} />
      <Palm x={1160} flip scale={0.75} c={c} />

      {/* the centre: always visible */}
      <g transform={`translate(${MID} 0)`}>
        {/* light on the water (the sun's reflection at night) */}
        <g stroke={c.glint} strokeOpacity={night ? 0.8 : 0.7} strokeWidth="3" strokeLinecap="round">
          <path d="M410 160 H560" />
          <path d="M430 178 H540" />
          <path d="M440 210 H520" />
          <path d="M60 196 H130" />
        </g>

        {/* sailboat */}
        <g transform="translate(368 108)">
          <path d="M-20 34 H22 L14 42 H-12 Z" fill="#ffffff" />
          <path d="M0 0 V32 H-16 Z" fill="#d9ac62" />
          <path d="M2 4 V32 H18 Z" fill="#ffffff" />
        </g>

        {/* clinic building */}
        <g transform="translate(250 162)">
          <rect x="28" y="6" width="108" height="34" fill="#ffffff" />
          <rect x="22" y="0" width="120" height="8" rx="2" fill="#2b4a7a" />
          <rect x="0" y="38" width="164" height="10" rx="3" fill="#2b4a7a" />
          <rect x="6" y="46" width="152" height="68" fill={c.walls} />
          <rect x="70" y="10" width="24" height="24" rx="4" fill="#c64a3d" />
          <path d="M79 14h6v7h7v6h-7v7h-6v-7h-7v-6h7z" fill="#ffffff" transform="translate(0 -1) scale(1 0.9)" />
          <g fill={c.windows}>
            <rect x="20" y="58" width="20" height="22" rx="2" />
            <rect x="50" y="58" width="20" height="22" rx="2" />
            <rect x="100" y="58" width="20" height="22" rx="2" />
            <rect x="130" y="58" width="20" height="22" rx="2" />
          </g>
          <rect x="72" y="76" width="22" height="38" rx="3" fill={c.door} />
        </g>

        <Umbrella x={215} color="#5b8fd6" />
        <Umbrella x={444} color="#d9ac62" />

        <Palm x={30} scale={1.05} c={c} />
        <Palm x={150} scale={0.8} c={c} />
        <Palm x={630} flip scale={1.05} c={c} />
      </g>
    </svg>
  );
}
