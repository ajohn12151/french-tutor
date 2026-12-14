/** Small stroke icons, drawn for this app (24px grid, currentColor). */
const P = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const Flame = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12 2c1 3.5 5 6 5 11a5 5 0 0 1-10 0c0-2.4 1.2-4 2.5-5.2.2 1.8 1 3 2.2 3.4C11 8.6 11.2 5 12 2Z"
    />
  </svg>
);

export const Bolt = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6L13.5 2Z" />
  </svg>
);

export const Gear = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
  </svg>
);

export const Close = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P} strokeWidth={3}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const Target = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </svg>
);

export const Ear = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M7 9.5a5.5 5.5 0 0 1 11 0c0 3.2-3 4-3 7a3 3 0 0 1-5.6 1.5" />
    <path d="M10 10a2.5 2.5 0 0 1 5 0c0 1.4-1.3 1.8-1.3 3" />
  </svg>
);

export const Book = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M3.5 5.5C6 4.5 9 4.6 12 6.5v13c-3-1.9-6-2-8.5-1Z" />
    <path d="M20.5 5.5C18 4.5 15 4.6 12 6.5v13c3-1.9 6-2 8.5-1Z" />
  </svg>
);

export const Chat = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.2A2.5 2.5 0 0 1 4 13.5Z" />
    <path d="M8.5 10h.01M12 10h.01M15.5 10h.01" strokeWidth={3.2} />
  </svg>
);

export const Cards = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <rect x="3.5" y="7" width="12" height="14" rx="2.5" />
    <path d="M8.5 3.5h9A2.5 2.5 0 0 1 20 6v11" />
  </svg>
);

export const Repeat = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M4 11a7 7 0 0 1 12.5-4.3L19 9" />
    <path d="M19 4v5h-5" />
    <path d="M20 13a7 7 0 0 1-12.5 4.3L5 15" />
    <path d="M5 20v-5h5" />
  </svg>
);

export const Wave = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0" />
  </svg>
);

export const Trophy = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
    <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8" />
  </svg>
);

export const Lock = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </svg>
);

export const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P} strokeWidth={3.4}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const Speaker = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" fill="currentColor" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
);

export const Mic = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...P}>
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </svg>
);
