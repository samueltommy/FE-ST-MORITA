import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

export type CalendarEventTone =
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'blue'
  | 'indigo'
  | 'purple'
  | 'teal'
  | 'slate';

export interface CalendarEventItem {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string;  // YYYY-MM-DD (opsional, default = startDate)
  title: string;
  subtitle?: string;
  tone?: CalendarEventTone;
  onClick?: () => void;
}

export interface CalendarLegendItem {
  label: string;
  tone: CalendarEventTone;
}

interface Props {
  title: string;
  subtitle?: string;
  events: CalendarEventItem[];
  legend?: CalendarLegendItem[];
  initialYear?: number;
  initialMonth?: number; // 1-12
  controlledYear?: number;
  controlledMonth?: number; // 1-12
  onMonthChange?: (year: number, month: number) => void;
  emptyText?: string;
  compact?: boolean;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const TONE_CHIP: Record<CalendarEventTone, string> = {
  emerald: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100',
  amber: 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100',
  rose: 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100',
  blue: 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100',
  indigo: 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100',
  purple: 'bg-purple-50 border-purple-200 text-purple-800 hover:bg-purple-100',
  teal: 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100',
  slate: 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200',
};

const TONE_DOT: Record<CalendarEventTone, string> = {
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  blue: 'bg-blue-500',
  indigo: 'bg-indigo-500',
  purple: 'bg-purple-500',
  teal: 'bg-teal-500',
  slate: 'bg-slate-500',
};

function toDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseYmd(str?: string): Date | null {
  if (!str) return null;
  const clean = str.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export const MonthlyCalendarView: React.FC<Props> = ({
  title,
  subtitle,
  events,
  legend = [],
  initialYear,
  initialMonth,
  controlledYear,
  controlledMonth,
  onMonthChange,
  emptyText,
  compact = false,
}) => {
  const now = new Date();
  const [innerYear, setInnerYear] = useState(initialYear || now.getFullYear());
  const [innerMonth, setInnerMonth] = useState(initialMonth || now.getMonth() + 1);
  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(null);

  const year = controlledYear ?? innerYear;
  const month = controlledMonth ?? innerMonth;

  const setYearMonth = (nextY: number, nextM: number) => {
    setExpandedDayKey(null);
    if (onMonthChange) {
      onMonthChange(nextY, nextM);
    } else {
      setInnerYear(nextY);
      setInnerMonth(nextM);
    }
  };

  const handlePrev = () => {
    if (month === 1) setYearMonth(year - 1, 12);
    else setYearMonth(year, month - 1);
  };

  const handleNext = () => {
    if (month === 12) setYearMonth(year + 1, 1);
    else setYearMonth(year, month + 1);
  };

  const handleToday = () => {
    setYearMonth(now.getFullYear(), now.getMonth() + 1);
  };

  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());

  // Map tanggal YYYY-MM-DD -> daftar event pada bulan aktif
  const { cells, eventsByDate, monthEventCount } = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Monday-first index (0 = Mon ... 6 = Sun)
    const startWeekday = (firstDay.getDay() + 6) % 7;

    const monthStart = new Date(year, month - 1, 1);
    const monthEnd = new Date(year, month - 1, daysInMonth);

    const map: Record<string, CalendarEventItem[]> = {};
    const uniqueEventIds = new Set<string>();

    events.forEach((ev) => {
      const s = parseYmd(ev.startDate);
      if (!s) return;
      const eRaw = parseYmd(ev.endDate || ev.startDate);
      const e = eRaw && eRaw >= s ? eRaw : s;

      if (e < monthStart || s > monthEnd) return;
      uniqueEventIds.add(ev.id);

      const cur = new Date(Math.max(s.getTime(), monthStart.getTime()));
      const last = new Date(Math.min(e.getTime(), monthEnd.getTime()));

      // Batasi maksimal 31 iterasi per event dalam 1 bulan
      let guard = 0;
      while (cur <= last && guard < 35) {
        const key = toDateKey(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
        if (!map[key]) map[key] = [];
        map[key].push(ev);
        cur.setDate(cur.getDate() + 1);
        guard++;
      }
    });

    const gridCells: Array<{ day: number | null; dateKey: string | null; isWeekend: boolean }> = [];
    for (let i = 0; i < startWeekday; i++) {
      gridCells.push({ day: null, dateKey: null, isWeekend: i >= 5 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const col = (startWeekday + d - 1) % 7;
      gridCells.push({
        day: d,
        dateKey: toDateKey(year, month, d),
        isWeekend: col >= 5,
      });
    }
    while (gridCells.length % 7 !== 0) {
      const col = gridCells.length % 7;
      gridCells.push({ day: null, dateKey: null, isWeekend: col >= 5 });
    }

    return {
      cells: gridCells,
      eventsByDate: map,
      monthEventCount: uniqueEventIds.size,
    };
  }, [year, month, events]);

  const maxVisiblePerCell = compact ? 2 : 3;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-violet-600" />
            <h3 className="text-sm font-black text-slate-900">{title}</h3>
            <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[11px] font-bold">
              {monthEventCount} Data di {MONTH_NAMES_ID[month - 1]} {year}
            </span>
          </div>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!onMonthChange && (
            <button
              type="button"
              onClick={handleToday}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Hari Ini
            </button>
          )}
          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={handlePrev}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Bulan Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-black text-slate-900 min-w-[130px] text-center">
              {MONTH_NAMES_ID[month - 1]} {year}
            </span>
            <button
              type="button"
              onClick={handleNext}
              className="p-1.5 hover:bg-slate-100 text-slate-700 cursor-pointer"
              title="Bulan Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      {legend.length > 0 && (
        <div className="px-4 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
          {legend.map((lg) => (
            <span key={lg.label} className="inline-flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${TONE_DOT[lg.tone]}`} />
              <span>{lg.label}</span>
            </span>
          ))}
        </div>
      )}

      {/* Calendar Grid */}
      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-100/80">
            {DAY_HEADERS.map((dayName, idx) => (
              <div
                key={dayName}
                className={`py-2 px-2 text-center text-[11px] font-black uppercase border-r last:border-r-0 border-slate-200 ${
                  idx >= 5 ? 'text-rose-600' : 'text-slate-600'
                }`}
              >
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((cell, idx) => {
              const dayEvents = cell.dateKey ? eventsByDate[cell.dateKey] || [] : [];
              const isToday = cell.dateKey === todayKey;
              const isExpanded = cell.dateKey && expandedDayKey === cell.dateKey;
              const visibleEvents = isExpanded
                ? dayEvents
                : dayEvents.slice(0, maxVisiblePerCell);
              const hiddenCount = dayEvents.length - visibleEvents.length;

              return (
                <div
                  key={idx}
                  className={`border-r border-b border-slate-200 last:border-r-0 p-1.5 transition-colors ${
                    compact ? 'min-h-[84px]' : 'min-h-[108px]'
                  } ${
                    cell.day === null
                      ? 'bg-slate-50/70'
                      : cell.isWeekend
                        ? 'bg-rose-50/25'
                        : 'bg-white'
                  }`}
                >
                  {cell.day !== null && (
                    <>
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                            isToday
                              ? 'bg-blue-600 text-white'
                              : cell.isWeekend
                                ? 'text-rose-600'
                                : 'text-slate-700'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-bold text-slate-400">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {visibleEvents.map((ev) => {
                          const tone = ev.tone || 'slate';
                          return (
                            <button
                              key={`${cell.dateKey}-${ev.id}`}
                              type="button"
                              onClick={ev.onClick}
                              title={`${ev.title}${ev.subtitle ? ` — ${ev.subtitle}` : ''}`}
                              className={`w-full text-left px-1.5 py-1 rounded-md border text-[11px] leading-tight transition-colors ${
                                TONE_CHIP[tone]
                              } ${ev.onClick ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <div className="font-bold truncate">{ev.title}</div>
                              {ev.subtitle && (
                                <div className="text-[10px] opacity-80 truncate">
                                  {ev.subtitle}
                                </div>
                              )}
                            </button>
                          );
                        })}

                        {hiddenCount > 0 && cell.dateKey && (
                          <button
                            type="button"
                            onClick={() => setExpandedDayKey(cell.dateKey)}
                            className="w-full text-center text-[10px] font-bold text-violet-700 hover:underline py-0.5 cursor-pointer"
                          >
                            +{hiddenCount} lainnya
                          </button>
                        )}

                        {isExpanded && dayEvents.length > maxVisiblePerCell && (
                          <button
                            type="button"
                            onClick={() => setExpandedDayKey(null)}
                            className="w-full text-center text-[10px] font-bold text-slate-500 hover:underline py-0.5 cursor-pointer"
                          >
                            Ringkas
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {monthEventCount === 0 && emptyText && (
        <div className="px-4 py-3 text-center text-xs text-slate-400 border-t border-slate-100">
          {emptyText}
        </div>
      )}
    </div>
  );
};
