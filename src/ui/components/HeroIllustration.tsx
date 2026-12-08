import type { ReactElement } from 'react';

const INK = '#14212b';
const PRIMARY = '#1b5e9e';
const PAGE = '#f5f6f3';
// Status colors of the "valid" mark (Tailwind green-100 / green-800), used only for the check.
const VALID_BG = '#dcfce7';
const VALID_INK = '#166534';

/** Decorative QR modules (column, row) on a 7 × 7 grid; not a real code. */
const qrModules: readonly (readonly [number, number])[] = [
  [3, 0],
  [3, 1],
  [4, 2],
  [0, 3],
  [2, 3],
  [3, 3],
  [5, 3],
  [6, 3],
  [3, 4],
  [4, 4],
  [6, 4],
  [3, 5],
  [5, 5],
  [4, 6],
  [6, 6],
];

/** Finder squares in three corners of the decorative QR code. */
const qrFinders: readonly (readonly [number, number])[] = [
  [0, 0],
  [4, 0],
  [0, 4],
];

const QR_X = 336;
const QR_Y = 76;
const QR_CELL = 11;

/**
 * Hero picture of the home page (FE-27): a diploma with a check, a link to a QR code and a verification shield.
 * Purely decorative: hidden from screen readers and has no text inside.
 */
export function HeroIllustration(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 480 360"
      className="mx-auto h-auto w-full max-w-md"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="240" cy="180" r="170" fill={PRIMARY} fillOpacity="0.06" />

      {/* Diploma */}
      <rect
        x="48"
        y="58"
        width="208"
        height="256"
        rx="14"
        fill="#ffffff"
        stroke={INK}
        strokeOpacity="0.12"
        strokeWidth="2"
      />
      <rect x="64" y="74" width="176" height="224" rx="8" stroke={PRIMARY} strokeOpacity="0.35" strokeWidth="2" />
      <rect x="100" y="102" width="104" height="10" rx="5" fill={PRIMARY} />
      <rect x="88" y="132" width="128" height="8" rx="4" fill={INK} fillOpacity="0.18" />
      <rect x="96" y="152" width="112" height="8" rx="4" fill={INK} fillOpacity="0.18" />
      <rect x="108" y="172" width="88" height="8" rx="4" fill={INK} fillOpacity="0.18" />
      <path d="M140 246l-10 40 22-12 22 12-10-40z" fill={PRIMARY} fillOpacity="0.8" />
      <circle cx="152" cy="236" r="24" fill={PAGE} stroke={PRIMARY} strokeWidth="3" />
      <circle cx="152" cy="236" r="13" stroke={PRIMARY} strokeOpacity="0.5" strokeWidth="2" />

      {/* Check on the diploma */}
      <circle cx="248" cy="66" r="28" fill={VALID_BG} stroke={VALID_INK} strokeWidth="3" />
      <path d="M235 66l9 9 17-18" stroke={VALID_INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Link from the diploma to the QR code */}
      <path
        d="M258 186c40 0 40-56 70-56"
        stroke={PRIMARY}
        strokeWidth="3"
        strokeDasharray="8 8"
        strokeLinecap="round"
      />

      {/* QR code */}
      <rect
        x="322"
        y="62"
        width="105"
        height="105"
        rx="12"
        fill="#ffffff"
        stroke={INK}
        strokeOpacity="0.12"
        strokeWidth="2"
      />
      {qrFinders.map(([column, row]) => (
        <g key={`f${column}-${row}`}>
          <rect
            x={QR_X + column * QR_CELL + 1.5}
            y={QR_Y + row * QR_CELL + 1.5}
            width={QR_CELL * 3 - 3}
            height={QR_CELL * 3 - 3}
            rx="3"
            stroke={INK}
            strokeWidth="3"
          />
          <rect x={QR_X + column * QR_CELL + 9} y={QR_Y + row * QR_CELL + 9} width="15" height="15" rx="2" fill={INK} />
        </g>
      ))}
      {qrModules.map(([column, row]) => (
        <rect
          key={`m${column}-${row}`}
          x={QR_X + column * QR_CELL + 1}
          y={QR_Y + row * QR_CELL + 1}
          width={QR_CELL - 2}
          height={QR_CELL - 2}
          rx="2"
          fill={column + row > 6 ? PRIMARY : INK}
        />
      ))}

      {/* Link from the QR code to the verification */}
      <path d="M374 172v34" stroke={PRIMARY} strokeWidth="3" strokeDasharray="8 8" strokeLinecap="round" />

      {/* Verification shield */}
      <path
        d="M374 212l50 18v34c0 30-22 48-50 58-28-10-50-28-50-58v-34z"
        fill={PRIMARY}
        stroke={INK}
        strokeOpacity="0.15"
        strokeWidth="2"
      />
      <path d="M354 266l14 14 26-28" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
