import type { ReactElement } from 'react';

/** Small decorative picture for empty lists on the home page (FE-27): an empty sheet in a tray. */
export function EmptyIllustration(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 96 72"
      className="mx-auto h-16 w-auto"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="28" y="6" width="40" height="48" rx="4" fill="#ffffff" stroke="#1b5e9e" strokeWidth="2" />
      <path
        d="M36 18h24M36 26h24M36 34h14"
        stroke="#14212b"
        strokeOpacity="0.2"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8 44h20l6 10h28l6-10h20v20a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z"
        fill="#f5f6f3"
        stroke="#1b5e9e"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
