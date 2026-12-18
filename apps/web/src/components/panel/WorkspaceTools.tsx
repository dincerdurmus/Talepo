import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

// Shared by the company, team, stock and offer-draft tools only.
export const toolCard = "min-w-0 rounded-[20px] border border-[#d9e6e2] bg-white p-4 text-[#102c2a] [overflow-wrap:anywhere] sm:rounded-[22px] sm:p-6";
export const toolTitle = "text-xl font-[470] leading-tight tracking-[-0.04em] text-[#102c2a] sm:text-[23px]";
export const toolText = "text-sm leading-[1.55] text-[#4b6863] sm:text-[15px]";
export const toolField = "min-h-12 w-full min-w-0 rounded-xl border border-[#cfded9] bg-white px-3 py-2.5 text-base font-normal text-[#102c2a] placeholder:text-[#607974] focus:border-[#006b5d] focus:outline-2 focus:outline-offset-1 focus:outline-[#00877355]";
export const toolGlyph = "grid size-11 shrink-0 place-items-center rounded-2xl bg-[#dff2ec] text-[#006b5d]";
export const toolColumns = "grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-6 [&>*:only-child]:col-span-full";
const action = "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-[475] transition-colors disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#006b5d] sm:text-[15px]";
export const toolAction = `${action} bg-[#006b5d] text-white enabled:hover:bg-[#005346]`;
export const toolSecondary = `${action} border border-[#b8d2cb] bg-white text-[#006b5d] enabled:hover:bg-[#e6f4f0]`;

export function WorkspaceHeading({
  title,
  link,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 min-w-0 [overflow-wrap:anywhere] sm:mb-7">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h1 className="text-[clamp(32px,4vw,44px)] font-[355] leading-[1.15] tracking-[-0.055em] text-[#102c2a]">
          {title}
        </h1>
        {link && (
          <Link
            href={link.href}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#006b5d] hover:underline"
          >
            {link.label}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        )}
      </div>
      {children && <p className={`mt-2 max-w-2xl ${toolText}`}>{children}</p>}
    </div>
  );
}
