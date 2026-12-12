import type { ReactNode } from "react";
const shapes: Record<string, ReactNode> = {
  record: (
    <>
      <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />
    </>
  ),
  rank: (
    <>
      <path d="M4 20h16M6 16v-5h4v5M10 16V5h4v11M14 16V9h4v7" />
    </>
  ),
  passport: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <circle cx="12" cy="10" r="3" />
      <path d="M8 17h8M9 3v3" />
    </>
  ),
  wallet: (
    <>
      <path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7M20 12h-5v5h5" />
      <path d="M17 14.5h.01" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h14m-5-5 5 5-5 5" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6M20 4 10 14M10 5H5v14h14v-5" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),
  signal: (
    <>
      <path d="M3 15v-4m4 8V7m5 14V3m5 14V7m4 8v-4" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 4 4L19 6" />
    </>
  ),
  link: (
    <>
      <path
        d="m10 14 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 1 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"
        transform="translate(1 0)"
      />
    </>
  ),
};
export function Icon({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg
      className={"icon " + className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[name] || shapes.record}
    </svg>
  );
}
export function SignalGraphic({ programId }: { programId?: string }) {
  return (
    <div className="signal-art">
      <svg
        viewBox="0 0 460 250"
        role="img"
        aria-label="The commit, reveal, and resolve prediction lifecycle"
      >
        <defs>
          <radialGradient id="orb-fill">
            <stop stopColor="#ff5263" stopOpacity=".18" />
            <stop offset="1" stopColor="#ff5263" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="orbit-stroke" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#ff5263" />
            <stop offset=".5" stopColor="#3c2026" />
            <stop offset="1" stopColor="#b92a3c" />
          </linearGradient>
        </defs>
        <circle cx="238" cy="122" r="116" fill="url(#orb-fill)" />
        <g className="signal-rings" fill="none">
          <circle cx="238" cy="122" r="99" stroke="#302327" />
          <circle
            cx="238"
            cy="122"
            r="77"
            stroke="url(#orbit-stroke)"
            strokeWidth="1.3"
          />
          <circle
            cx="238"
            cy="122"
            r="54"
            stroke="#553038"
            strokeDasharray="2 6"
          />
          <ellipse
            cx="238"
            cy="122"
            rx="121"
            ry="38"
            transform="rotate(-28 238 122)"
            stroke="#4a242c"
          />
        </g>
        <g stroke="#ff5263" strokeWidth="7" strokeLinecap="round">
          <path d="m218 124 8-22M235 140l13-38M254 133l7-22" />
        </g>
        <g fill="#ff5263">
          <circle cx="168" cy="91" r="4" />
          <circle cx="306" cy="87" r="4" />
        </g>
        <circle cx="258" cy="196" r="4" fill="#ff8a95" />
        <g className="signal-labels" fontSize="11" fill="#b9a7ac">
          <text x="82" y="85">
            Commit
          </text>
          <text x="332" y="83">
            Reveal
          </text>
          <text x="273" y="219">
            Resolve
          </text>
        </g>
        <g stroke="#5a3039" fill="none">
          <path d="M128 87h24l12 3M310 87h16M259 200l7 10" />
        </g>
        <text
          className="signal-address"
          x="238"
          y="248"
          textAnchor="middle"
          fontSize="9"
          fill="#9c848b"
        >
          {programId
            ? programId.slice(0, 8) + "…" + programId.slice(-8)
            : "Commit · Reveal · Resolve"}
        </text>
      </svg>
    </div>
  );
}
export function AssetMark({ asset }: { asset?: string }) {
  return (
    <span className={"asset-mark " + (asset || "sealed")}>
      {asset === "solana" ? (
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path
            d="m9 8 3-3h15l-3 3Zm0 9-3-3h15l3 3Zm0 9 3-3h15l-3 3Z"
            fill="currentColor"
          />
        </svg>
      ) : asset ? (
        asset.slice(0, 2).toUpperCase()
      ) : (
        <Icon name="lock" />
      )}
    </span>
  );
}
