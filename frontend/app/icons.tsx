import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Line({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const CortexMark = (props: IconProps) => (
  <Line strokeWidth={2.2} {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
  </Line>
);

export const ChatIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
  </Line>
);

export const LibraryIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M4 4h6v16H4zM14 4l6 1.5-3.5 14.5-6-1.5z" />
  </Line>
);

export const PlusIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M12 5v14M5 12h14" />
  </Line>
);

export const ArrowUpIcon = (props: IconProps) => (
  <Line strokeWidth={2.4} {...props}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </Line>
);

export const StopIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <rect x="7" y="7" width="10" height="10" rx="2" />
  </svg>
);

export const CheckIcon = (props: IconProps) => (
  <Line strokeWidth={3.2} {...props}>
    <path d="m5 12 5 5 9-10" />
  </Line>
);

export const CrossIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Line>
);

export const ChevronIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="m6 9 6 6 6-6" />
  </Line>
);

export const CopyIcon = (props: IconProps) => (
  <Line {...props}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
  </Line>
);

export const RetryIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
  </Line>
);

export const KeyIcon = (props: IconProps) => (
  <Line {...props}>
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2 20 3M16 7l3 3" />
  </Line>
);

export const UploadIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </Line>
);

export const SearchIcon = (props: IconProps) => (
  <Line {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Line>
);

export const TrashIcon = (props: IconProps) => (
  <Line {...props}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Line>
);

export const TagIcon = (props: IconProps) => (
  <Line strokeWidth={2.4} {...props}>
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
  </Line>
);

/** Real provider marks live in /public/icons; the free tier has no brand, so it gets ours. */
const PROVIDER_ICONS: Record<string, string> = {
  anthropic: "/icons/anthropic.svg",
  openai: "/icons/openai.svg",
  google: "/icons/google.svg",
};

export function ProviderTile({ provider, label }: { provider: string; label: string }) {
  const src = PROVIDER_ICONS[provider];
  if (!src) {
    return (
      <span className="tile tile--free" title={label}>
        <CortexMark />
      </span>
    );
  }
  return (
    <span className="tile" title={label}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} />
    </span>
  );
}

/** The coloured page glyph used for a document everywhere it appears. */
export function FileIcon({ filename, small }: { filename: string | null; small?: boolean }) {
  const ext = (filename?.split(".").pop() ?? "").toLowerCase();
  const kind = ext === "pdf" ? "pdf" : ext === "md" || ext === "markdown" ? "md" : "txt";
  const label = kind === "pdf" ? "PDF" : kind === "md" ? "MD" : "TXT";
  return (
    <span className={`file-ico file-ico--${kind}${small ? " file-ico--sm" : ""}`} aria-hidden="true">
      {small ? null : label}
    </span>
  );
}
