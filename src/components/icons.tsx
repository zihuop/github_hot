type P = { size?: number; className?: string };

const base = (size = 14) => ({
  width: size,
  height: size,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export function IconSearch({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5 14 14" />
    </svg>
  );
}

export function IconRefresh({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.9-4.2" />
      <path d="M13.8 1.8v3.1h-3.1" />
    </svg>
  );
}

export function IconSliders({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2 5h7M12 5h2M2 11h3M8 11h6" />
      <circle cx="10.5" cy="5" r="1.6" />
      <circle cx="6.5" cy="11" r="1.6" />
    </svg>
  );
}

export function IconBookmark({ size, className, filled }: P & { filled?: boolean }) {
  return (
    <svg {...base(size)} className={className} fill={filled ? "currentColor" : "none"}>
      <path d="M4 2.6h8a1 1 0 0 1 1 1v9.8l-5-3.2-5 3.2V3.6a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function IconStar({ size, className, filled }: P & { filled?: boolean }) {
  return (
    <svg {...base(size)} className={className} fill={filled ? "currentColor" : "none"}>
      <path d="M8 1.9l1.9 3.9 4.3.6-3.1 3 .7 4.2L8 11.6l-3.8 2 .7-4.2-3.1-3 4.3-.6z" />
    </svg>
  );
}

export function IconCopy({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.6" />
      <path d="M10.5 3.2A1.7 1.7 0 0 0 8.8 2H4a2 2 0 0 0-2 2v4.8c0 .8.5 1.4 1.2 1.6" />
    </svg>
  );
}

export function IconBlock({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M4.3 11.7 11.7 4.3" />
    </svg>
  );
}

export function IconSimilar({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="4" cy="4" r="1.8" />
      <circle cx="12" cy="4.8" r="1.8" />
      <circle cx="7.4" cy="12" r="1.8" />
      <path d="M5.6 4.4 10.2 4.7M4.8 5.5l1.9 5M11.3 6.3l-2.4 4.2" />
    </svg>
  );
}

export function IconBook({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2.5 3.2c1.6-.6 3.3-.6 4.9.2v9.4c-1.6-.8-3.3-.8-4.9-.2z" />
      <path d="M13.5 3.2c-1.6-.6-3.3-.6-4.9.2v9.4c1.6-.8 3.3-.8 4.9-.2z" />
    </svg>
  );
}

export function IconGithub({ size, className }: P) {
  return (
    <svg width={size ?? 16} height={size ?? 16} viewBox="0 0 16 16" fill="currentColor" className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function IconClose({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function IconInbox({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M2 9.5 4 3h8l2 6.5V13H2z" />
      <path d="M2 9.5h3.2l.8 1.6h4l.8-1.6H14" />
    </svg>
  );
}

export function IconFire({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M8 1.8c2.2 2 3.4 3.7 3.4 5.5 0 .7-.2 1.3-.5 1.9.9-.2 1.6-.7 2-1.4.3 1 .4 1.9.4 2.6A5.3 5.3 0 0 1 8 15.5a5.3 5.3 0 0 1-5.3-5.1c0-2 1-3.6 2.5-5.1 1.3-1.3 2.2-2.2 2.8-3.5z" />
    </svg>
  );
}

export function IconList({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M6 3.6h8M6 8h8M6 12.4h8" />
      <circle cx="2.6" cy="3.6" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="2.6" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="2.6" cy="12.4" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconMoon({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <path d="M13.2 9.4A5.6 5.6 0 0 1 6.6 2.8a5.6 5.6 0 1 0 6.6 6.6z" />
    </svg>
  );
}

export function IconSun({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <circle cx="8" cy="8" r="3.2" />
      <path d="M8 1.4v1.6M8 13v1.6M1.4 8H3M13 8h1.6M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" />
    </svg>
  );
}

export function IconGrid({ size, className }: P) {
  return (
    <svg {...base(size)} className={className}>
      <rect x="2" y="2" width="5" height="5" rx="1.2" />
      <rect x="9" y="2" width="5" height="5" rx="1.2" />
      <rect x="2" y="9" width="5" height="5" rx="1.2" />
      <rect x="9" y="9" width="5" height="5" rx="1.2" />
    </svg>
  );
}
