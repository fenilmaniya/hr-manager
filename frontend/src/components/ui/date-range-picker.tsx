import { useState } from "react";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  addMonths,
  subMonths,
  parseISO,
  isToday,
} from "date-fns";

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
  minDate?: string;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function ChevronLeft() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}
function ChevronRight() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  minDate,
}: DateRangePickerProps) {
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const effectiveMin = minDate ?? todayStr;

  const [viewDate, setViewDate] = useState<Date>(() => {
    if (startDate) return parseISO(startDate);
    return new Date();
  });
  const [hoverDate, setHoverDate] = useState<string | null>(null);

  const start = startDate || null;
  const end = endDate || null;

  // Derive the "live" end for range highlighting (hover preview while picking end)
  const liveEnd = end ?? hoverDate;

  function handleDayClick(dayStr: string) {
    if (dayStr < effectiveMin) return;

    if (!start || (start && end)) {
      // Starting fresh — set start, clear end
      onChange(dayStr, "");
    } else {
      // Have start, no end yet — pick end
      if (dayStr < start) {
        // Clicked before start → becomes new start
        onChange(dayStr, "");
      } else {
        onChange(start, dayStr);
      }
    }
  }

  function handleDayHover(dayStr: string) {
    if (start && !end) setHoverDate(dayStr);
  }

  function handleMouseLeave() {
    setHoverDate(null);
  }

  // Calendar grid helpers
  const monthStart = startOfMonth(viewDate);
  const monthEnd = endOfMonth(viewDate);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  // Padding so month starts on Monday (0=Mon … 6=Sun)
  const leadingPad = (getDay(monthStart) + 6) % 7;

  function getDayState(dayStr: string) {
    const isDisabled = dayStr < effectiveMin;
    const isStart = !!start && dayStr === start;
    const isEnd = !!liveEnd && dayStr === liveEnd;
    const isHoverEnd = !end && !!hoverDate && dayStr === hoverDate;
    const isSingleDay = isStart && isEnd;

    const inRange = (() => {
      if (!start || !liveEnd) return false;
      const s = start <= liveEnd ? start : liveEnd;
      const e = start <= liveEnd ? liveEnd : start;
      return dayStr > s && dayStr < e;
    })();

    const hasRange = !!(start && liveEnd && start !== liveEnd);
    const isRangeStart = isStart && hasRange && start <= (liveEnd ?? "");
    const isRangeEnd = isEnd && hasRange && start <= (liveEnd ?? "");

    return {
      isDisabled,
      isStart,
      isEnd,
      isHoverEnd,
      isSingleDay,
      inRange,
      isRangeStart,
      isRangeEnd,
      hasRange,
    };
  }

  // Chip display
  const startLabel = start ? format(parseISO(start), "dd MMM yyyy") : null;
  const endLabel = end ? format(parseISO(end), "dd MMM yyyy") : null;
  const pickingEnd = !!(start && !end);

  return (
    <div className="select-none" onMouseLeave={handleMouseLeave}>
      {/* Selected range display */}
      <div className="flex items-center gap-2 mb-3">
        <button
          type="button"
          onClick={() => onChange("", "")}
          className={`flex-1 flex flex-col items-start px-3 py-2 rounded-xl border transition-all ${
            !start
              ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20 bg-white"
              : "border-gray-200 bg-gray-50 hover:border-gray-300"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 mb-0.5">
            From
          </span>
          <span
            className={`text-sm font-medium ${start ? "text-gray-900" : "text-gray-400"}`}
          >
            {startLabel ?? "Select date"}
          </span>
        </button>

        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0"
        >
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>

        <button
          type="button"
          onClick={() => {
            if (start) onChange(start, "");
          }}
          className={`flex-1 flex flex-col items-start px-3 py-2 rounded-xl border transition-all ${
            pickingEnd
              ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20 bg-white"
              : start && !end
                ? "border-dashed border-[var(--accent-primary)] bg-white"
                : end
                  ? "border-gray-200 bg-gray-50 hover:border-gray-300"
                  : "border-gray-200 bg-gray-50"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 mb-0.5">
            To
          </span>
          <span
            className={`text-sm font-medium ${end ? "text-gray-900" : "text-gray-400"}`}
          >
            {endLabel ?? (pickingEnd ? "Pick end date…" : "Select date")}
          </span>
        </button>
      </div>

      {/* Calendar */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
        {/* Month navigation */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <button
            type="button"
            onClick={() => setViewDate((d) => subMonths(d, 1))}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
          >
            <ChevronLeft />
          </button>
          <span className="text-sm font-semibold text-gray-900">
            {format(viewDate, "MMMM yyyy")}
          </span>
          <button
            type="button"
            onClick={() => setViewDate((d) => addMonths(d, 1))}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
          >
            <ChevronRight />
          </button>
        </div>

        {/* Weekday headers */}
        <div className="grid grid-cols-7 px-3 pt-3 pb-1">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="text-center text-[11px] font-semibold text-gray-400 py-1"
            >
              {d}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 px-3 pb-3">
          {/* Leading empty cells */}
          {Array.from({ length: leadingPad }).map((_, i) => (
            <div key={`pad-${i}`} />
          ))}

          {days.map((day) => {
            const dayStr = format(day, "yyyy-MM-dd");
            const {
              isDisabled,
              isStart,
              isEnd,
              isSingleDay,
              inRange,
              isRangeStart,
              isRangeEnd,
            } = getDayState(dayStr);
            const todayDay = isToday(day);

            // Background style for range band
            let bandStyle: React.CSSProperties = {};
            if (!isSingleDay) {
              if (isRangeStart)
                bandStyle = {
                  background: `linear-gradient(to right, transparent 50%, var(--accent-tint) 50%)`,
                };
              else if (isRangeEnd)
                bandStyle = {
                  background: `linear-gradient(to left, transparent 50%, var(--accent-tint) 50%)`,
                };
              else if (inRange)
                bandStyle = { background: "var(--accent-tint)" };
            }

            const isSelected = isStart || isEnd;

            return (
              <div
                key={dayStr}
                style={bandStyle}
                className="h-10 flex items-center justify-center"
              >
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleDayClick(dayStr)}
                  onMouseEnter={() => handleDayHover(dayStr)}
                  className={`
                    w-9 h-9 rounded-full flex items-center justify-center text-sm transition-colors
                    ${
                      isSelected
                        ? "bg-[var(--accent-primary)] text-white font-semibold shadow-sm"
                        : isDisabled
                          ? "text-gray-300 cursor-not-allowed"
                          : inRange
                            ? "text-[var(--accent-primary)] font-medium hover:bg-[var(--accent-primary)]/10"
                            : "text-gray-700 hover:bg-gray-100 cursor-pointer"
                    }
                    ${todayDay && !isSelected ? "font-bold ring-1 ring-[var(--accent-primary)]/40" : ""}
                  `}
                >
                  {format(day, "d")}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Instruction hint */}
      {start && !end && (
        <p className="mt-2 text-xs text-gray-400 text-center">
          {hoverDate && hoverDate >= start
            ? `${format(parseISO(start), "dd MMM")} → ${format(parseISO(hoverDate), "dd MMM")} · click to confirm`
            : "Now click an end date"}
        </p>
      )}
    </div>
  );
}
