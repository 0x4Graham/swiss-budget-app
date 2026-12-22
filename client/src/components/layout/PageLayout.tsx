import type { ReactNode } from 'react';

interface PageLayoutProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  eyebrow?: string;
}

export function PageLayout({
  title,
  description,
  actions,
  children,
  eyebrow = 'Personal finance command center',
}: PageLayoutProps) {
  return (
    <div className="flex-1">
      <div className="mx-auto w-full max-w-[96rem] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-white/70 bg-[linear-gradient(135deg,rgba(255,255,255,0.78)_0%,rgba(249,245,238,0.86)_56%,rgba(242,238,231,0.78)_100%)] p-5 shadow-[0_24px_80px_rgba(84,65,47,0.12)] backdrop-blur-xl sm:p-7 lg:p-8">
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 bg-[radial-gradient(circle_at_top_right,_rgba(69,111,108,0.18),_transparent_52%),radial-gradient(circle_at_center,_rgba(199,143,90,0.13),_transparent_44%)] lg:block" />
          <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <span className="inline-flex rounded-full border border-white/80 bg-white/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-stone-600 shadow-sm">
                {eyebrow}
              </span>
              <h1 className="mt-4 font-[var(--font-display)] text-4xl leading-none tracking-[-0.04em] text-stone-950 sm:text-5xl">
                {title}
              </h1>
              {description && (
                <p className="mt-4 max-w-2xl text-sm leading-7 text-stone-600 sm:text-[15px]">
                  {description}
                </p>
              )}
            </div>
            {actions && (
              <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">
                {actions}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-6">
          {children}
        </div>
      </div>
    </div>
  );
}
