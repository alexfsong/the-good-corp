import { useId } from "react";
import { APP_NAME } from "@/lib/brand";

/** One ellipse turned many times draws the rosettes printed on real money. */
function Rosette({ x, y, petals }: { x: number; y: number; petals: { rx: number; ry: number; count: number }[] }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke="var(--green)" strokeWidth="0.55">
      {petals.map(({ rx, ry, count }) =>
        Array.from({ length: count }, (_, i) => (
          <ellipse key={`${rx}-${i}`} rx={rx} ry={ry} transform={`rotate(${(180 / count) * i})`} />
        )),
      )}
    </g>
  );
}

const CORNER = [
  { rx: 62, ry: 34, count: 18 },
  { rx: 40, ry: 30, count: 12 },
];

/** The $1,000 every player starts with. */
export function Banknote({ className }: { className?: string }) {
  const id = useId();
  const waves = `${id}waves`;
  const shade = `${id}shade`;
  const ball = `${id}ball`;
  const oval = `${id}oval`;

  return (
    <svg
      viewBox="0 0 640 280"
      role="img"
      aria-label="A paper $1,000 note with a basketball where the president would be"
      className={className}
    >
      <defs>
        <pattern id={waves} width="24" height="7" patternUnits="userSpaceOnUse">
          <path
            d="M0 3.5Q6 -1 12 3.5T24 3.5M0 5.5Q6 1 12 5.5T24 5.5"
            fill="none"
            stroke="var(--green)"
            strokeWidth="0.5"
          />
        </pattern>
        <pattern id={shade} width="3" height="3" patternUnits="userSpaceOnUse">
          <path d="M0 1.5H3" stroke="var(--green)" strokeWidth="0.9" />
        </pattern>
        <clipPath id={ball}>
          <circle cx="320" cy="126" r="48" />
        </clipPath>
        <clipPath id={oval}>
          <ellipse cx="320" cy="126" rx="72" ry="78" />
        </clipPath>
      </defs>

      <rect x="0.5" y="0.5" width="639" height="279" rx="5" fill="var(--card)" stroke="var(--edge)" />
      <rect x="12" y="12" width="616" height="256" fill={`url(#${waves})`} opacity="0.55" />
      <rect x="28" y="28" width="584" height="224" fill="var(--card)" stroke="var(--green)" strokeWidth="1.6" />
      <rect x="12" y="12" width="616" height="256" fill="none" stroke="var(--green)" strokeWidth="1.6" />
      <rect x="33" y="33" width="574" height="214" fill="none" stroke="var(--green)" strokeWidth="0.6" />
      <rect x="33" y="33" width="574" height="214" fill={`url(#${waves})`} opacity="0.16" />

      <Rosette x={122} y={140} petals={CORNER} />
      <Rosette x={518} y={140} petals={CORNER} />
      {[122, 518].map((x) => (
        <g key={x}>
          <circle cx={x} cy="140" r="33" fill="var(--card)" stroke="var(--green)" strokeWidth="1.2" />
          <text
            x={x}
            y="149"
            textAnchor="middle"
            fontSize="26"
            fontWeight="850"
            fill="var(--green)"
            style={{ fontStretch: "75%" }}
          >
            1000
          </text>
        </g>
      ))}

      {/* The portrait */}
      <ellipse cx="320" cy="126" rx="78" ry="84" fill="var(--card)" stroke="var(--green)" strokeWidth="2.2" />
      <g clipPath={`url(#${oval})`}>
        <rect x="248" y="48" width="144" height="156" fill={`url(#${shade})`} opacity="0.5" />
      </g>
      <ellipse cx="320" cy="126" rx="72" ry="78" fill="none" stroke="var(--green)" strokeWidth="0.8" />
      <circle cx="320" cy="126" r="48" fill="var(--card)" />
      <g clipPath={`url(#${ball})`}>
        <g transform="rotate(-24 320 126)">
          {/* Engraved shading on the side away from the light */}
          <path d="M320 174A48 48 0 0 0 368 126A74 74 0 0 1 320 174Z" fill={`url(#${shade})`} />
          <path d="M320 174A48 48 0 0 0 368 126A60 60 0 0 1 320 174Z" fill={`url(#${shade})`} />
          <g fill="none" stroke="var(--green)" strokeWidth="3">
            <path d="M272 126H368M320 78V174" />
            <path d="M286 84C310 108 310 144 286 168M354 84C330 108 330 144 354 168" />
          </g>
        </g>
      </g>
      <circle cx="320" cy="126" r="48" fill="none" stroke="var(--green)" strokeWidth="3" />

      <g fill="var(--green)" textAnchor="middle">
        <text x="122" y="62" fontSize="13" fontWeight="750" style={{ fontStretch: "118%" }}>
          {APP_NAME}
        </text>
        <text x="320" y="230" fontSize="15" fontWeight="800" style={{ fontStretch: "122%" }}>
          One thousand paper dollars
        </text>
        <text x="518" y="230" fontSize="9.5" fontWeight="550">
          Not legal tender
        </text>
      </g>
      <g fill="var(--red)" fontSize="13" fontWeight="700" textAnchor="middle">
        <text x="518" y="62">G 00001000 C</text>
        <text x="122" y="230">G 00001000 C</text>
      </g>
    </svg>
  );
}
