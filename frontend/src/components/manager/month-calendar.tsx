import { eachDayOfInterval, format, getDay, startOfMonth, endOfMonth, parseISO } from "date-fns"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

interface Props {
  year: number
  month: number
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
}

export default function MonthCalendar({ year, month, leaves, holidays }: Props) {
  const monthDate = new Date(year, month - 1, 1)
  const days = eachDayOfInterval({ start: startOfMonth(monthDate), end: endOfMonth(monthDate) })
  const startBlank = getDay(days[0])
  const today = format(new Date(), "yyyy-MM-dd")

  // Build day-keyed maps
  const leaveMap = new Map<string, TeamLeave[]>()
  const holidayMap = new Map<string, RegionHoliday[]>()

  for (const leave of leaves) {
    try {
      const interval = eachDayOfInterval({ start: parseISO(leave.startDate), end: parseISO(leave.endDate) })
      for (const d of interval) {
        const key = format(d, "yyyy-MM-dd")
        if (!leaveMap.has(key)) leaveMap.set(key, [])
        leaveMap.get(key)!.push(leave)
      }
    } catch { /* skip malformed dates */ }
  }

  for (const h of holidays) {
    if (!holidayMap.has(h.date)) holidayMap.set(h.date, [])
    holidayMap.get(h.date)!.push(h)
  }

  return (
    <div>
      {/* Day headers */}
      <div className="grid grid-cols-7 mb-1">
        {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => (
          <div key={d} className="text-center text-xs font-medium text-gray-400 py-1">{d}</div>
        ))}
      </div>
      {/* Day cells */}
      <div className="grid grid-cols-7 gap-px bg-gray-100 border border-gray-100 rounded-lg overflow-hidden">
        {[...Array(startBlank)].map((_, i) => (
          <div key={`b${i}`} className="bg-white min-h-[80px] p-1" />
        ))}
        {days.map(day => {
          const key = format(day, "yyyy-MM-dd")
          const dayLeaves = leaveMap.get(key) ?? []
          const dayHolidays = holidayMap.get(key) ?? []
          const isToday = key === today
          const isWeekend = [0, 6].includes(day.getDay())
          return (
            <div key={key} className={`bg-white min-h-[80px] p-1 ${isToday ? "ring-2 ring-inset ring-[var(--accent-primary)]" : ""} ${isWeekend ? "bg-gray-50/50" : ""}`}>
              <div className={`text-xs mb-1 font-medium ${isToday ? "text-[var(--accent-primary)]" : "text-gray-600"}`}>{day.getDate()}</div>
              {/* Holiday banners */}
              {dayHolidays.map((h, i) => (
                <div key={i} className="bg-amber-50 border-l-2 border-amber-400 text-amber-700 text-[10px] px-1 py-0.5 rounded-sm mb-0.5 truncate"
                     title={`${h.regionName}: ${h.name}`}>
                  {h.name}
                </div>
              ))}
              {/* Leave chips */}
              {dayLeaves.slice(0, 3).map(l => (
                <div key={l.userId} className="text-[10px] text-white px-1 py-0.5 rounded mb-0.5 truncate font-medium"
                     style={{ backgroundColor: l.avatarColor }}
                     title={`${l.userName} — ${l.leaveTypeName} (${l.startDate} – ${l.endDate})`}>
                  {l.userName.split(" ")[0]}
                </div>
              ))}
              {dayLeaves.length > 3 && (
                <div className="text-[10px] text-gray-400 px-1">+{dayLeaves.length - 3} more</div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
