import { eachDayOfInterval, format, parseISO, startOfWeek, endOfWeek } from "date-fns"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

interface Props {
  year: number
  month: number
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
}

export default function WeekCalendar({ leaves, holidays }: Props) {
  const today = new Date()
  const weekStart = startOfWeek(today, { weekStartsOn: 1 })
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 })
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd })
  const todayStr = format(today, "yyyy-MM-dd")

  // Build day maps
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
    } catch { /* skip */ }
  }

  for (const h of holidays) {
    if (!holidayMap.has(h.date)) holidayMap.set(h.date, [])
    holidayMap.get(h.date)!.push(h)
  }

  return (
    <div className="overflow-x-auto">
      <div className="grid grid-cols-7 gap-px bg-gray-100 border border-gray-100 rounded-lg overflow-hidden min-w-[600px]">
        {days.map(day => {
          const key = format(day, "yyyy-MM-dd")
          const dayLeaves = leaveMap.get(key) ?? []
          const dayHolidays = holidayMap.get(key) ?? []
          const isToday = key === todayStr
          return (
            <div key={key} className={`bg-white min-h-[120px] p-2 ${isToday ? "ring-2 ring-inset ring-[var(--accent-primary)]" : ""}`}>
              <div className="text-center mb-1">
                <p className="text-xs text-gray-500">{format(day, "EEE")}</p>
                <p className={`text-sm font-semibold ${isToday ? "text-[var(--accent-primary)]" : "text-gray-700"}`}>{format(day, "d")}</p>
              </div>
              {/* Holiday badges */}
              {dayHolidays.map((h, i) => (
                <span key={i} className="block text-[10px] bg-amber-100 text-amber-700 rounded px-1 py-0.5 mb-0.5 truncate" title={h.name}>{h.name}</span>
              ))}
              {/* Leave chips */}
              {dayLeaves.map(l => (
                <div key={l.userId} className="text-[10px] text-white px-1.5 py-0.5 rounded mb-0.5 truncate"
                     style={{ backgroundColor: l.avatarColor }}
                     title={`${l.userName} — ${l.leaveTypeName}`}>
                  {l.userName.split(" ")[0]}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
