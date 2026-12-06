/* Shared class names for the admin console (server and client components). */

export const card = "rounded-[20px] border border-a-line bg-a-card p-5 sm:p-6";
export const raised = "rounded-2xl border border-a-line bg-a-raised";

export const input =
  "w-full rounded-xl border border-a-line bg-a-raised px-3.5 py-2.5 text-[15px] text-white placeholder:text-a-fg3 outline-none transition-colors focus-visible:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/35 aria-[invalid=true]:border-crimson disabled:opacity-50";

const btnBase =
  "inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export const btn = {
  primary: `${btnBase} bg-crimson text-white hover:bg-crimson-deep active:bg-crimson-deep`,
  secondary: `${btnBase} border border-a-line bg-a-raised text-white hover:border-[#3a3a44] hover:bg-[#24242a]`,
  ghost: `${btnBase} text-a-fg2 hover:bg-a-raised hover:text-white`,
  danger: `${btnBase} border border-crimson/45 bg-crimson-deep/35 text-crimson-soft hover:bg-crimson-deep/70 hover:text-white`,
} as const;
export type BtnVariant = keyof typeof btn;

export const smallBtn = (v: BtnVariant) => btn[v].replace("min-h-10", "min-h-8").replace("px-4 py-2", "px-3 py-1.5").replace("text-sm", "text-[13px]");

export const label = "mb-1.5 block text-[13px] font-medium text-a-fg2";
export const hint = "mt-1.5 text-[12.5px] leading-5 text-a-fg3";
export const errorText = "mt-1.5 text-[12.5px] font-medium text-crimson-soft";

export const th = "px-4 py-3 text-start text-[12px] font-medium text-a-fg3";
export const td = "px-4 py-3 align-middle text-[14px]";
export const link = "text-white underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson";
