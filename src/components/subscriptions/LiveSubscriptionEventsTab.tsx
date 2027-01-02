import { useMemo, useState } from 'react';
import { FileClock, Search } from 'lucide-react';
import type {
  SubscriptionEventRecord,
  SubscriptionTableStatus,
} from '@/src/types/subscriptionIntegration';
import { formatDateTime } from '@/src/utils/formatters';

interface LiveSubscriptionEventsTabProps {
  events: SubscriptionEventRecord[];
  tableStatus?: SubscriptionTableStatus;
  language: 'ar' | 'en';
}

export function LiveSubscriptionEventsTab({
  events,
  tableStatus,
  language,
}: LiveSubscriptionEventsTabProps) {
  const isAr = language === 'ar';
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.eventType.toLowerCase().includes(q) ||
        (ev.restaurantId ?? '').toLowerCase().includes(q) ||
        (ev.actorLabel ?? '').toLowerCase().includes(q) ||
        (ev.actorId ?? '').toLowerCase().includes(q),
    );
  }, [events, search]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#b89024]/30 bg-white p-4 dark:border-[#D4AF37]/25 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <FileClock className="h-4 w-4 text-[#9f7b16] dark:text-[#E2C15A]" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F5E9C6]">
            {isAr
              ? 'سجل أحداث الاشتراكات (subscription_events)'
              : 'Subscription Events Log (subscription_events)'}
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {isAr
            ? 'عرض نوع العملية وتاريخها والبيانات المتاحة للمستخدم المصرح له بصلاحية subscriptions.manage.'
            : 'Operation type, timestamp, and available payload for users holding subscriptions.manage.'}
        </p>
      </div>

      {tableStatus && !tableStatus.ok && (
        <div className="rounded-xl border border-red-300/70 bg-red-50/90 p-4 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-200">
          <p className="font-semibold">
            {isAr
              ? 'تعذر قراءة جدول subscription_events من Supabase:'
              : 'Failed to read subscription_events from Supabase:'}
          </p>
          <p className="mt-1 font-mono break-all">
            {tableStatus.errorCode ? `[${tableStatus.errorCode}] ` : ''}
            {tableStatus.error}
          </p>
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isAr
              ? 'ابحث بنوع العملية أو معرّف المطعم أو المنفّذ...'
              : 'Search by event type, restaurant ID, or actor...'
          }
          className="w-full rounded-lg border border-[#b89024]/30 bg-white py-2.5 pe-3 ps-9 text-xs text-slate-900 focus:border-[#D4AF37] focus:outline-none dark:border-[#D4AF37]/25 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>

      {(!tableStatus || tableStatus.ok) && filtered.length === 0 ? (
        <div className="rounded-xl border border-[#b89024]/25 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-[#D4AF37]/20 dark:bg-slate-900 dark:text-slate-400">
          {isAr
            ? 'لا توجد أحداث مسجلة في subscription_events.'
            : 'No events recorded in subscription_events.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl border border-[#b89024]/25 bg-white p-4 text-xs dark:border-[#D4AF37]/20 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded border border-[#b89024]/40 bg-[#D4AF37]/10 px-2 py-0.5 font-mono font-semibold text-[#9f7b16] dark:border-[#D4AF37]/35 dark:text-[#E2C15A]">
                  {ev.eventType}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {ev.createdAt ? formatDateTime(ev.createdAt, language) : '—'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {ev.restaurantId && (
                  <span className="font-mono">restaurant_id: {ev.restaurantId}</span>
                )}
                {ev.subscriptionId && (
                  <span className="font-mono">subscription_id: {ev.subscriptionId}</span>
                )}
                {ev.planId && <span className="font-mono">plan_id: {ev.planId}</span>}
                {(ev.actorLabel || ev.actorId) && (
                  <span className="font-mono">
                    {isAr ? 'المنفّذ:' : 'actor:'} {ev.actorLabel ?? ev.actorId}
                  </span>
                )}
              </div>
              {ev.payload && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                  {JSON.stringify(ev.payload, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
