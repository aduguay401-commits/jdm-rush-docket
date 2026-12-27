const focus =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E55125]";
const button = `inline-flex min-h-12 items-center justify-center px-5 text-[13px] font-black transition disabled:cursor-not-allowed disabled:opacity-40 ${focus}`;

export const primaryButton = `${button} bg-[#E55125] uppercase text-white enabled:hover:brightness-110`;
export const secondaryButton = `${button} border border-white/[0.14] text-white/80 hover:border-white/30 hover:text-white`;
export const quietButton = `inline-flex min-h-11 items-center text-[13px] font-bold text-white/60 underline-offset-4 transition hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-40 ${focus}`;
export const card = "border border-white/[0.08] bg-black";
export const eyebrow =
  "text-[11px] font-black uppercase tracking-[0.12em] text-[#E55125]";
export const sectionTitle = "text-[20px] font-black leading-tight text-white";
export const bodyText = "text-[13px] leading-relaxed text-white/60";
