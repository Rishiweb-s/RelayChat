import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, className, ...props }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

export function AlertCircle(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5" />
      <path d="M12 16.5v.01" strokeWidth={2.2} />
    </IconBase>
  );
}

export function AlertTriangle(props: IconProps) {
  return (
    <IconBase {...props}>
      <polygon points="12,3 22,20 2,20" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17v.01" strokeWidth={2.2} />
    </IconBase>
  );
}

export function Archive(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="4" width="18" height="4.5" />
      <path d="M4.5 8.5V20h15V8.5" />
      <path d="M9.5 13h5" />
    </IconBase>
  );
}

export function ArchiveRestore(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="4" width="18" height="4.5" />
      <path d="M4.5 8.5V20h15V8.5" />
      <path d="M12 17v-5.5" />
      <path d="M9 14l3-3 3 3" />
    </IconBase>
  );
}

export function ArrowLeft(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </IconBase>
  );
}

export function ArrowRight(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </IconBase>
  );
}

export function Bell(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 17V10a6 6 0 0 1 12 0v7" />
      <path d="M4 17h16" />
      <path d="M10 20h4" />
    </IconBase>
  );
}

export function Check(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 12.5l5 5 10-11" />
    </IconBase>
  );
}

export function CheckCheck(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 12.5l4.5 4.5 9.5-10" />
      <path d="M9.5 14l2.5 2.5L21 7" />
    </IconBase>
  );
}

export function CheckCircle2(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.2l2.8 2.8L16.5 9" />
    </IconBase>
  );
}

export function Clock(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </IconBase>
  );
}

export function Database(props: IconProps) {
  return (
    <IconBase {...props}>
      <ellipse cx="12" cy="6" rx="8" ry="2.8" />
      <path d="M4 6v12c0 1.55 3.58 2.8 8 2.8s8-1.25 8-2.8V6" />
      <path d="M4 12c0 1.55 3.58 2.8 8 2.8s8-1.25 8-2.8" />
    </IconBase>
  );
}

export function ExternalLink(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 4h6v6" />
      <path d="M20 4l-9 9" />
      <path d="M18 14v6H4V6h6" />
    </IconBase>
  );
}

export function FileCode2(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
      <path d="M10 13l-2 2 2 2" />
      <path d="M14 13l2 2-2 2" />
    </IconBase>
  );
}

export function FileText(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 3h10l4 4v14H5z" />
      <path d="M15 3v4h4" />
      <path d="M9 12h6" />
      <path d="M9 16h6" />
    </IconBase>
  );
}

export function Layers(props: IconProps) {
  return (
    <IconBase {...props}>
      <polygon points="12,4 21,8.5 12,13 3,8.5" />
      <path d="M3 13l9 4.5 9-4.5" />
      <path d="M3 17.5l9 4.5 9-4.5" />
    </IconBase>
  );
}

export function Lock(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="10.5" width="16" height="10" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </IconBase>
  );
}

export function LogOut(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 4H4v16h6" />
      <path d="M10 12h10" />
      <path d="M16 8l4 4-4 4" />
    </IconBase>
  );
}

export function MessageSquare(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5h16v11H9l-5 4z" />
    </IconBase>
  );
}

export function Paperclip(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19 11l-7.5 7.5a4.5 4.5 0 0 1-6.36-6.36L13.5 3.78a3 3 0 0 1 4.24 4.24L9.5 16.26a1.5 1.5 0 0 1-2.12-2.12L14.5 7" />
    </IconBase>
  );
}

export function Pencil(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 20h4l11.5-11.5-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </IconBase>
  );
}

export function Radio(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none" />
      <path d="M7.5 7.5a6.5 6.5 0 0 0 0 9" />
      <path d="M16.5 7.5a6.5 6.5 0 0 1 0 9" />
      <path d="M4.5 4.5a10.5 10.5 0 0 0 0 15" />
      <path d="M19.5 4.5a10.5 10.5 0 0 1 0 15" />
    </IconBase>
  );
}

export function RefreshCw(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 5v5h-5" />
      <path d="M4 19v-5h5" />
      <path d="M19.2 10A7.5 7.5 0 0 0 6.5 7L4 9.5" />
      <path d="M4.8 14A7.5 7.5 0 0 0 17.5 17L20 14.5" />
    </IconBase>
  );
}

export function RotateCcw(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5v5h5" />
      <path d="M4.8 10A7.5 7.5 0 1 1 5.5 16" />
    </IconBase>
  );
}

export function Route(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <path d="M8.2 18H12V6h3.8" />
    </IconBase>
  );
}

export function Search(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20 20" />
    </IconBase>
  );
}

export function Send(props: IconProps) {
  return (
    <IconBase {...props}>
      <polygon points="3,4 21,12 3,20 6,12" />
      <path d="M6 12h15" />
    </IconBase>
  );
}

export function Settings(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </IconBase>
  );
}

export function ShieldAlert(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" />
      <path d="M12 8v4.5" />
      <path d="M12 15.5v.01" strokeWidth={2.2} />
    </IconBase>
  );
}

export function ShieldCheck(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" />
      <path d="M8.5 12l2.5 2.5 4.8-5" />
    </IconBase>
  );
}

export function Trash2(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3" />
      <path d="M6.5 7l1 13h9l1-13" />
      <path d="M10.5 11v5M13.5 11v5" />
    </IconBase>
  );
}

export function User(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </IconBase>
  );
}

export function UserPlus(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9.5" cy="8" r="3.6" />
      <path d="M3 20a6.5 6.5 0 0 1 13 0" />
      <path d="M19 8v6M16 11h6" />
    </IconBase>
  );
}

export function WifiOff(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 3l18 18" />
      <path d="M2 8.5a15 15 0 0 1 7.2-3.3M14.8 5.2A15 15 0 0 1 22 8.5" />
      <path d="M5.5 12.5a10 10 0 0 1 4.2-2.2M14.5 10.3a10 10 0 0 1 4 2.2" />
      <path d="M9 16a5 5 0 0 1 6 0" />
      <path d="M12 19.5v.01" strokeWidth={2.4} />
    </IconBase>
  );
}

export function X(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </IconBase>
  );
}
