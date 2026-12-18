import React from 'react';
import { cn } from '@/src/utils/cn';

interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export function StatCard({ label, value, subtext, icon, onClick, className }: StatCardProps) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex h-full min-h-[92px] w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-start transition-[transform,colors,border-color] duration-150 sm:min-h-[106px] sm:p-4 dark:border-slate-800 dark:bg-slate-900',
        onClick &&
          'cursor-pointer touch-manipulation hover:border-blue-300 hover:bg-slate-50/70 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:border-blue-700 dark:hover:bg-slate-800/60',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <span className="min-w-0 text-[11px] leading-snug font-medium text-slate-500 sm:text-xs dark:text-slate-400">
          {label}
        </span>
        {icon && (
          <span className="shrink-0 rounded-lg bg-slate-100 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl dark:text-slate-50">
        {value}
      </div>
      {subtext && (
        <p className="mt-1 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">{subtext}</p>
      )}
    </Wrapper>
  );
}
