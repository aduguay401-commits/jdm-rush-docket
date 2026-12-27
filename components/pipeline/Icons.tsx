import Image from "next/image";

interface IconProps {
  name: string;
  className?: string;
}
export function Icon({ name, className = "" }: IconProps) {
  return (
    <svg className={`i ${className}`} aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

export function Rush({ active, label }: { active: boolean; label?: string }) {
  return (
    <span
      className={["rush", !active && "paused", label && "said"]
        .filter(Boolean)
        .join(" ")}
    >
      <Image
        src="/pipeline/rush-bubble.png"
        alt=""
        width={26}
        height={26}
        unoptimized
      />
      <span>{label ?? `Rush ${active ? "active" : "paused"}`}</span>
    </span>
  );
}

export function IconSprite() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
    >
      <defs>
        <symbol id="i-search" viewBox="0 0 24 24">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </symbol>
        <symbol id="i-plus" viewBox="0 0 24 24">
          <path d="M12 5v14M5 12h14" />
        </symbol>
        <symbol id="i-pin" viewBox="0 0 24 24">
          <path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.800 12 21 12 21z" />
          <circle cx="12" cy="9.500" r="2.500" />
        </symbol>
        <symbol id="i-wa" viewBox="0 0 24 24">
          <path d="M4 20l1.300-4.200A8.300 8.300 0 1 1 8.400 18.900z" />
          <path d="M9.300 8.800c0 3.300 2.600 5.900 5.900 5.900l.6-1.800-2-.9-.8.9a4.600 4.600 0 0 1-1.900-1.900l.9-.8-.9-2z" />
        </symbol>
        <symbol id="i-sms" viewBox="0 0 24 24">
          <path d="M4 5h16v11.500h-9L6.500 20v-3.500H4zM8.500 10.800h.1M12 10.800h.1M15.500 10.800h.1" />
        </symbol>
        <symbol id="i-mail" viewBox="0 0 24 24">
          <path d="M3.500 6h17v12.500h-17z" />
          <path d="m4 6.500 8 6.500 8-6.500" />
        </symbol>
        <symbol id="i-lock" viewBox="0 0 24 24">
          <path d="M5.500 11h13v9h-13zM8.500 11V7.500a3.500 3.500 0 0 1 7 0V11" />
        </symbol>
        <symbol id="i-check" viewBox="0 0 24 24">
          <path d="m5 12.500 4.500 4.500L19 7.500" />
        </symbol>
        <symbol id="i-alert" viewBox="0 0 24 24">
          <path d="M12 4 2.800 20h18.400zM12 10.500v4M12 17.200v.1" />
        </symbol>
        <symbol id="i-move" viewBox="0 0 24 24">
          <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4 4-4-4 4-4" />
        </symbol>
        <symbol id="i-x" viewBox="0 0 24 24">
          <path d="M6 6l12 12M18 6 6 18" />
        </symbol>
        <symbol id="i-chev" viewBox="0 0 24 24">
          <path d="m6 9 6 6 6-6" />
        </symbol>
        <symbol id="i-send" viewBox="0 0 24 24">
          <path d="M4 12 20 4.500 15.500 20l-3.800-6.300zM11.700 13.700 20 4.500" />
        </symbol>
        <symbol id="i-cust" viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="4" />
          <path d="M4.500 20.500c.8-4 3.800-6 7.500-6s6.700 2 7.500 6" />
        </symbol>
        <symbol id="i-veh" viewBox="0 0 24 24">
          <path d="M3.500 17.500v-5l2-1.500 2-5h9l2 5 2 1.500v5zM5.500 11h13M6.500 17.500V20M17.500 17.500V20M7 14.300h1.500M15.500 14.300H17" />
        </symbol>
        <symbol id="i-budget" viewBox="0 0 24 24">
          <path d="M3.500 6h17v12.500h-17zM3.500 10h17M7 14.500h3.500" />
        </symbol>
        <symbol id="i-deliv" viewBox="0 0 24 24">
          <path d="M2.500 6h11.500v10.500H2.500zM14 10h4l3.500 3.500v3H14" />
          <circle cx="7" cy="17.500" r="2" />
          <circle cx="17.500" cy="17.500" r="2" />
        </symbol>
        <symbol id="i-add" viewBox="0 0 24 24">
          <path d="M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.1M4.500 12h.1M4.500 17.500h.1" />
        </symbol>
        <symbol id="i-sel" viewBox="0 0 24 24">
          <path d="M6 3.500h12v17l-6-4.500-6 4.500z" />
        </symbol>
        <symbol id="i-money" viewBox="0 0 24 24">
          <path d="M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M9 13h6.500M9 16.500h4" />
        </symbol>
        <symbol id="i-files" viewBox="0 0 24 24">
          <path d="M3.500 5.500h6l2 2.500h9v11h-17z" />
        </symbol>
      </defs>
    </svg>
  );
}
