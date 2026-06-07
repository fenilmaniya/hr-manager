import { eachDayOfInterval, format, getDay, startOfMonth, endOfMonth, parseISO } from "date-fns"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

interface MiniCalendarProps {
  year: number
  month: number
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
}

export default function MiniCalendar({ year, month, leaves, holidays }: MiniCalendarProps) {
  const monthDate = new Date(year, month - 1, 1)
  const days = eachDayOfInterval({ start: startOfMonth(monthDate), end: endOfMonth(monthDate) })
  const startBlank = getDay(days[0])

  // Build day maps
  const leaveMap = new Map<string, TeamLeave[]>()
  const holidayMap = new Map<string, RegionHoliday[]>()

  for (const leave of leaves) {
    const interval = eachDayOfInterval({ start: parseISO(leave.startDate), end: parseISO(leave.endDate) })
    for (const d of interval) {
      const key = format(d, "yyyy-MM-dd")
      if (!leaveMap.has(key)) leaveMap.set(key, [])
      leaveMap.get(key)!.push(leave)
    }
  }

  for (const h of holidays) {
    if (!holidayMap.has(h.date)) holidayMap.set(h.date, [])
    holidayMap.get(h.date)!.push(h)
  }

  const today = format(new Date(), "yyyy-MM-dd")

  return (
    <div>
      <p className="text-sm font-semibold text-gray-700 mb-3">{format(monthDate, "MMMM yyyy")}</p>
      <div className="grid grid-cols-7 gap-px text-xs">
        {["S","M","T","W","T","F","S"].map((d, i) => (
          <div key={i} className="text-center text-gray-400 font-medium pb-1">{d}</div>
        ))}
        {[...Array(startBlank)].map((_, i) => <div key={`b${i}`} />)}
        {days.map(day => {
          const key = format(day, "yyyy-MM-dd")
          const dayLeaves = leaveMap.get(key) ?? []
          const dayHolidays = holidayMap.get(key) ?? []
          const isToday = key === today
          return (
            <div key={key} className={`relative min-h-[40px] p-0.5 rounded text-center ${isToday ? "bg-[var(--accent-tint)] ring-1 ring-[var(--accent-primary)]" : ""}`}>
              <span className={`text-xs ${isToday ? "text-[var(--accent-primary)] font-semibold" : "text-gray-600"}`}>{day.getDate()}</span>
              {/* Holiday banner */}
              {dayHolidays.length > 0 && (
                <div className="mt-0.5 bg-amber-100 border-l-2 border-amber-400 text-amber-700 text-[9px] px-0.5 rounded truncate"
                     title={dayHolidays.map(h => h.name).join(", ")}>
                  {dayHolidays[0].name}
                </div>
              )}
              {/* Leave dots */}
              {dayLeaves.length > 0 && (
                <div className="flex flex-wrap gap-0.5 justify-center mt-0.5">
                  {dayLeaves.slice(0, 3).map(l => (
                    <span key={l.userId} className="w-2 h-2 rounded-full" style={{ backgroundColor: l.avatarColor }}
                          title={l.userName} />
                  ))}
                  {dayLeaves.length > 3 && <span className="text-[9px] text-gray-400">+{dayLeaves.length - 3}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
