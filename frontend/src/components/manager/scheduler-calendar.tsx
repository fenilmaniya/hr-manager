import { useMemo } from "react"
import { Calendar, dateFnsLocalizer, Views } from "react-big-calendar"
import { format, parse, startOfWeek, getDay, parseISO, eachDayOfInterval } from "date-fns"
import { enUS } from "date-fns/locale/en-US"
import "react-big-calendar/lib/css/react-big-calendar.css"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 0 }),
  getDay,
  locales: { "en-US": enUS },
})

interface CalendarEvent {
  id: string
  title: string
  start: Date
  end: Date
  allDay?: boolean
  resource?: {
    avatarColor?: string
    status?: "approved" | "pending"
    isHoliday?: boolean
  }
}

export interface SchedulerCalendarProps {
  leaves: TeamLeave[]
  holidays: RegionHoliday[]
  workStartHour: number
  workEndHour: number
  timezone: string
  view: "week" | "day"
  date: Date
  onNavigate: (date: Date) => void
  onView: (view: "week" | "day") => void
}

/**
 * Convert a date string + hour-in-company-timezone into a Date (UTC internally)
 * that react-big-calendar will display at the correct local time for each viewer.
 *
 * Example: dateStr="2025-06-08", hour=9, timezone="Europe/London" (BST = UTC+1)
 *   → returns a Date whose UTC value is 2025-06-08T08:00:00Z (= 9am London = 2:30pm IST)
 *   → react-big-calendar shows 2:30pm for an IST viewer, 9am for a London viewer.
 */
function companyHourToDate(dateStr: string, hour: number, timezone: string): Date {
  // Step 1: create a candidate Date treating `hour` as UTC
  const candidate = new Date(`${dateStr}T${String(hour).padStart(2, "00")}:00:00Z`)

  // Step 2: format that UTC instant into its local representation in the company timezone
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
    hour12: false,
  }).formatToParts(candidate)

  const get = (type: string) => {
    const val = parts.find(p => p.type === type)?.value ?? "0"
    return parseInt(val === "24" ? "0" : val) // Intl occasionally gives "24" for midnight
  }

  // Step 3: compute offset = (candidate as UTC) − (what the timezone shows for that instant)
  const tzEquivalentMs = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"))
  const offsetMs = candidate.getTime() - tzEquivalentMs

  // Step 4: build the desired UTC time = (target local time in company TZ) + offset
  const targetMs = Date.UTC(
    parseInt(dateStr.slice(0, 4)),
    parseInt(dateStr.slice(5, 7)) - 1,
    parseInt(dateStr.slice(8, 10)),
    hour, 0, 0,
  )

  return new Date(targetMs + offsetMs)
}

function getEventHours(
  isFirst: boolean,
  isLast: boolean,
  leave: TeamLeave,
  workStartHour: number,
  workEndHour: number,
): [number, number] {
  const midHour = workStartHour + 4

  if (isFirst && isLast) {
    if (leave.startHalf) {
      const p = leave.startHalfPeriod ?? "first"
      return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
    }
    return [workStartHour, workEndHour]
  }
  if (isFirst && leave.startHalf) {
    const p = leave.startHalfPeriod ?? "first"
    return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
  }
  if (isLast && leave.endHalf) {
    const p = leave.endHalfPeriod ?? "first"
    return p === "first" ? [workStartHour, midHour] : [midHour, workEndHour]
  }
  return [workStartHour, workEndHour]
}

function leaveToEvents(
  leave: TeamLeave,
  workStartHour: number,
  workEndHour: number,
  timezone: string,
): CalendarEvent[] {
  const start = parseISO(leave.startDate)
  const end = parseISO(leave.endDate)
  const days = eachDayOfInterval({ start, end })

  return days.map((day, i) => {
    const dateStr = format(day, "yyyy-MM-dd")
    const isFirst = i === 0
    const isLast = i === days.length - 1
    const [sh, eh] = getEventHours(isFirst, isLast, leave, workStartHour, workEndHour)
    return {
      id: `${leave.id}-${dateStr}`,
      title: `${leave.userName} · ${leave.leaveTypeName}`,
      start: companyHourToDate(dateStr, sh, timezone),
      end: companyHourToDate(dateStr, eh, timezone),
      allDay: false,
      resource: {
        avatarColor: leave.avatarColor,
        status: leave.status,
        isHoliday: false,
      },
    }
  })
}

function eventPropGetter(event: CalendarEvent) {
  const r = event.resource
  if (!r) return {}
  if (r.isHoliday) {
    return {
      style: {
        backgroundColor: "#F59E0B", borderColor: "#D97706",
        color: "#fff", borderRadius: "4px", fontSize: "0.75rem",
      },
    }
  }
  const bg = r.avatarColor ?? "#6366f1"
  const isPending = r.status === "pending"
  return {
    style: {
      backgroundColor: bg, borderColor: bg, color: "#fff",
      opacity: isPending ? 0.6 : 1, borderRadius: "4px", fontSize: "0.75rem",
      ...(isPending ? {
        backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(255,255,255,0.25) 4px, rgba(255,255,255,0.25) 8px)",
      } : {}),
    },
  }
}

export default function SchedulerCalendar({
  leaves, holidays, workStartHour, workEndHour, timezone, view, date, onNavigate, onView,
}: SchedulerCalendarProps) {
  const scrollToTime = useMemo(
    () => companyHourToDate(format(new Date(), "yyyy-MM-dd"), workStartHour, timezone),
    [workStartHour, timezone],
  )

  const leaveEvents = useMemo(
    () => leaves.flatMap(l => leaveToEvents(l, workStartHour, workEndHour, timezone)),
    [leaves, workStartHour, workEndHour, timezone],
  )

  const holidayEvents: CalendarEvent[] = useMemo(
    () => holidays.map(h => ({
      id: `holiday-${h.date}-${h.regionId}`,
      title: `🎉 ${h.name}`,
      start: parseISO(h.date),
      end: parseISO(h.date),
      allDay: true,
      resource: { isHoliday: true, avatarColor: "#F59E0B" },
    })),
    [holidays],
  )

  return (
    <div style={{ height: 600 }}>
      <Calendar<CalendarEvent>
        localizer={localizer}
        events={[...holidayEvents, ...leaveEvents]}
        date={date}
        view={view}
        views={[Views.WEEK, Views.DAY]}
        onNavigate={onNavigate}
        onView={(v) => onView(v as "week" | "day")}
        eventPropGetter={eventPropGetter}
        scrollToTime={scrollToTime}
        style={{ height: "100%" }}
      />
    </div>
  )
}
