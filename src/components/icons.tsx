import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Base({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function SparkIcon({
  filled = true,
  ...props
}: IconProps & { filled?: boolean }) {
  return (
    <Base
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={filled ? 0 : 1.8}
      {...props}
    >
      <path d="M12 2.4l2.55 7.05L21.6 12l-7.05 2.55L12 21.6l-2.55-7.05L2.4 12l7.05-2.55z" />
    </Base>
  );
}

export function RelicIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="m12 2.8 6.3 6.8L12 21.2 5.7 9.6z" />
      <path d="m5.7 9.6 6.3 2.9 6.3-2.9M12 2.8v18.4" />
    </Base>
  );
}

export function HeartIcon({
  filled = true,
  ...props
}: IconProps & { filled?: boolean }) {
  return (
    <Base
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.8}
      {...props}
    >
      <path d="M12 20.4S4 15.2 4 9.7A4.6 4.6 0 0 1 12 6.3a4.6 4.6 0 0 1 8 3.4c0 5.5-8 10.7-8 10.7z" />
    </Base>
  );
}

export function BoltIcon(props: IconProps) {
  return (
    <Base fill="currentColor" stroke="none" {...props}>
      <path d="M13.4 2 4.6 13.6h6l-1 8.4L19 9.6h-6.4z" />
    </Base>
  );
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 19.5V5" />
      <path d="M5.5 11.5 12 5l6.5 6.5" />
    </Base>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 12h15" />
      <path d="M13 6l6 6-6 6" />
    </Base>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M20 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </Base>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5V12l3 2" />
    </Base>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <Base fill="currentColor" stroke="none" {...props}>
      <rect x="6.5" y="5" width="3.8" height="14" rx="1.4" />
      <rect x="13.7" y="5" width="3.8" height="14" rx="1.4" />
    </Base>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <Base fill="currentColor" stroke="none" {...props}>
      <path d="M8 5.6v12.8a1 1 0 0 0 1.55.83l9.2-6.4a1 1 0 0 0 0-1.66l-9.2-6.4A1 1 0 0 0 8 5.6z" />
    </Base>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    </Base>
  );
}

export function SoundOnIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none" />
      <path d="M15.5 9a4.4 4.4 0 0 1 0 6" />
      <path d="M18.3 6.4a8 8 0 0 1 0 11.2" />
    </Base>
  );
}

export function SoundOffIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none" />
      <path d="M16 9.5l5 5" />
      <path d="M21 9.5l-5 5" />
    </Base>
  );
}

export function ExpandIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M8.5 3.5H5A1.5 1.5 0 0 0 3.5 5v3.5" />
      <path d="M15.5 3.5H19A1.5 1.5 0 0 1 20.5 5v3.5" />
      <path d="M8.5 20.5H5A1.5 1.5 0 0 1 3.5 19v-3.5" />
      <path d="M20.5 15.5V19a1.5 1.5 0 0 1-1.5 1.5h-3.5" />
    </Base>
  );
}

export function GiftIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="8.5" width="17" height="4" rx="1.2" />
      <path d="M5.2 12.5v6.2a1.8 1.8 0 0 0 1.8 1.8h10a1.8 1.8 0 0 0 1.8-1.8v-6.2" />
      <path d="M12 8.5v12" />
      <path d="M12 8.5C10.8 5.4 8.8 4.3 7.2 5.1 5.6 5.9 6 8.5 12 8.5z" />
      <path d="M12 8.5c1.2-3.1 3.2-4.2 4.8-3.4 1.6.8 1.2 3.4-4.8 3.4z" />
    </Base>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="18" cy="5.2" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="18.8" r="2.6" />
      <path d="M8.3 10.8l7.4-4.3" />
      <path d="M8.3 13.2l7.4 4.3" />
    </Base>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="5.5" width="17" height="15" rx="3" />
      <path d="M3.5 10.5h17" />
      <path d="M8 3.5v4" />
      <path d="M16 3.5v4" />
      <circle cx="8.5" cy="15" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="15" r="1" fill="currentColor" stroke="none" />
    </Base>
  );
}

export function FlameIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path
        d="M12.3 2.6c1.3 3.4 5 5 5 9.5a5.3 5.3 0 0 1-10.6 0c0-1.6.7-2.7 1.8-3.8.8 1 1 1.8 1.3 2.9 1.5-2 3.1-5.3 2.5-8.6z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M12 20.4c-1.9 0-3.2-1.2-3.2-2.9 0-1.9 2-2.6 3.2-5 1.2 2.4 3.2 3.1 3.2 5 0 1.7-1.3 2.9-3.2 2.9z" fill="#fff" opacity=".35" stroke="none" />
    </Base>
  );
}

export function TrophyIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M8 4h8v5.2a4 4 0 0 1-8 0z" />
      <path d="M8 5.5H5.2v1.6a3 3 0 0 0 3 3" />
      <path d="M16 5.5h2.8v1.6a3 3 0 0 1-3 3" />
      <path d="M12 13.2v3.3" />
      <path d="M8.4 20.2h7.2" />
      <path d="M10 16.5h4l.8 3.7h-5.6z" />
    </Base>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </Base>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4.5 12.5l5 5 10-11" />
    </Base>
  );
}

export function RestartIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M20 11a8 8 0 1 0-2.3 6.3" />
      <path d="M20 4v7h-7" />
    </Base>
  );
}

export function MapIcon(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M9 4 3.5 6.4v12.8L9 16.8l6 2.4 5.5-2.4V4L15 6.4 9 4z" />
      <path d="M9 4v12.8" />
      <path d="M15 6.4v12.8" />
    </Base>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6" />
      <circle cx="12" cy="7.6" r="1.05" fill="currentColor" stroke="none" />
    </Base>
  );
}

/** Small four-point star used as decorative dust. */
export function DustIcon(props: IconProps) {
  return (
    <Base fill="currentColor" stroke="none" {...props}>
      <path d="M12 3l1.7 6.3L20 12l-6.3 1.7L12 20l-1.7-6.3L4 12l6.3-1.7z" />
    </Base>
  );
}
