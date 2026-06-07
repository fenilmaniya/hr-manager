import { useState } from "react"
import { Calendar, dateFnsLocalizer, Views } from "react-big-calendar"
import { format, parse, startOfWeek, getDay, addDays, parseISO } from "date-fns"
import { enUS } from "date-fns/locale/en-US"
import "react-big-calendar/lib/css/react-big-calendar.css"
import { useTeamCalendar } from "@/hooks/use-team-requests"
import { useCompanySettings } from "@/hooks/use-admin"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"
import CalendarLegend from "@/components/manager/calendar-legend"
import SchedulerCalendar from "@/components/manager/scheduler-calendar"

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 0 }),
  getDay,
  locales: { "en-US": enUS },
})

type CalendarView = "month" | "week" | "day"

interface CalendarEvent {
  id: string
  title: string
  start: Date
  end: Date
  allDay?: boolean
  resource?: {
    avatarColor?: string
    status?: "approved" | "pending"
    userName?: string
    leaveTypeName?: string
    isHoliday?: boolean
  }
}

export default function CalendarPage() {
  const now = new Date()
  const [date, setDate] = useState<Date>(now)
  const [view, setView] = useState<CalendarView>("month")

  const year = date.getFullYear()
  const month = date.getMonth() + 1

  const { data, isLoading } = useTeamCalendar(year, month)
  const leaves = data?.leaves ?? []
  const holidays = data?.holidays ?? []

  const { data: companySettings } = useCompanySettings()
  const workStartHour = companySettings?.workStartHour ?? 9
  const workEndHour = companySettings?.workEndHour ?? 17
  const timezone = companySettings?.timezone ?? "UTC"

  // Build holiday date set for dayPropGetter
  const holidayDates = new Set(holidays.map(h => h.date))

  // Convert leaves to calendar events
  const leaveEvents: CalendarEvent[] = leaves.map(leave => ({
    id: leave.id,
    title: `${leave.userName} · ${leave.leaveTypeName}`,
    start: parseISO(leave.startDate),
    // react-big-calendar end is exclusive for all-day events, add 1 day.
    // parseISO gives local midnight so addDays produces local midnight of the
    // next day — preventing UTC+ timezones from leaking into the following day.
    end: addDays(parseISO(leave.endDate), 1),
    allDay: true,
    resource: {
      avatarColor: leave.avatarColor,
      status: leave.status,
      userName: leave.userName,
      leaveTypeName: leave.leaveTypeName,
      isHoliday: false,
    },
  }))

  // Convert holidays to events
  const holidayEvents: CalendarEvent[] = holidays.map(h => ({
    id: `holiday-${h.date}-${h.regionId}`,
    title: `🎉 ${h.name}`,
    start: parseISO(h.date),
    end: parseISO(h.date),
    allDay: true,
    resource: {
      avatarColor: "#F59E0B",
      isHoliday: true,
    },
  }))

  const events: CalendarEvent[] = [...holidayEvents, ...leaveEvents]

  const uniqueEmployees = Array.from(
    new Map(leaves.map(l => [l.userId, { userId: l.userId, userName: l.userName, avatarColor: l.avatarColor }])).values()
  )

  function eventPropGetter(event: CalendarEvent) {
    const resource = event.resource
    if (!resource) return {}

    if (resource.isHoliday) {
      return {
        style: {
          backgroundColor: "#F59E0B",
          borderColor: "#D97706",
          color: "#fff",
          borderRadius: "4px",
          fontSize: "0.75rem",
        },
      }
    }

    const isPending = resource.status === "pending"
    const bg = resource.avatarColor ?? "#6366f1"

    if (isPending) {
      return {
        style: {
          backgroundColor: bg,
          borderColor: bg,
          color: "#fff",
          opacity: 0.6,
          borderRadius: "4px",
          fontSize: "0.75rem",
          backgroundImage: `repeating-linear-gradient(
            45deg,
            transparent,
            transparent 4px,
            rgba(255,255,255,0.25) 4px,
            rgba(255,255,255,0.25) 8px
          )`,
        },
      }
    }

    return {
      style: {
        backgroundColor: bg,
        borderColor: bg,
        color: "#fff",
        borderRadius: "4px",
        fontSize: "0.75rem",
      },
    }
  }

  function dayPropGetter(day: Date) {
    const dateStr = format(day, "yyyy-MM-dd")
    if (holidayDates.has(dateStr)) {
      return {
        className: "rbc-holiday-day",
        style: { background: "#FFFBEB" },
      }
    }
    return {}
  }

  return (
    <div className="space-y-5">
      <style>{`
        .rbc-calendar {
          font-family: inherit;
          border-radius: 0.5rem;
          overflow: hidden;
        }
        .rbc-toolbar {
          flex-wrap: wrap;
          gap: 0.5rem;
          margin-bottom: 1rem;
        }
        .rbc-toolbar button {
          border-radius: 0.375rem;
          border: 1px solid #e5e7eb;
          background: #fff;
          color: #374151;
          padding: 0.375rem 0.75rem;
          font-size: 0.875rem;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }
        .rbc-toolbar button:hover {
          background: #f3f4f6;
        }
        .rbc-toolbar button.rbc-active {
          background: var(--accent-primary, #6366f1);
          border-color: var(--accent-primary, #6366f1);
          color: #fff;
        }
        .rbc-toolbar button.rbc-active:hover {
          background: var(--accent-primary, #6366f1);
          color: #fff;
        }
        .rbc-header {
          font-weight: 600;
          font-size: 0.8125rem;
          color: #6b7280;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          padding: 0.5rem 0;
        }
        .rbc-today {
          background-color: #eef2ff !important;
        }
        .rbc-holiday-day {
          background: #FFFBEB !important;
        }
        .rbc-event {
          padding: 2px 4px;
        }
        .rbc-event-label {
          display: none;
        }
        .rbc-show-more {
          color: var(--accent-primary, #6366f1);
          font-weight: 500;
          font-size: 0.75rem;
        }
        .rbc-month-row {
          min-height: 5rem;
        }
        .rbc-off-range-bg {
          background: #f9fafb;
        }
        .rbc-date-cell {
          font-size: 0.8125rem;
          font-weight: 500;
          color: #374151;
          padding: 0.25rem 0.375rem;
        }
        .rbc-date-cell.rbc-off-range {
          color: #d1d5db;
        }
      `}</style>

      <h1 className="text-2xl font-bold text-[#1a1814]">Team Calendar</h1>

      <div className="flex gap-5">
        <div className="flex-1 min-w-0">
          <Card className="p-4">
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1 mb-4 self-start w-fit">
              {(["month", "week", "day"] as const).map(v => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${
                    view === v
                      ? "bg-white shadow-sm text-gray-900"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-16">
                <Spinner size="lg" />
              </div>
            ) : view === "month" ? (
              <div style={{ height: 650 }}>
                <Calendar<CalendarEvent>
                  localizer={localizer}
                  events={events}
                  date={date}
                  view={Views.MONTH}
                  views={[Views.MONTH]}
                  onNavigate={setDate}
                  onView={() => {}}
                  eventPropGetter={eventPropGetter}
                  dayPropGetter={dayPropGetter}
                  style={{ height: "100%" }}
                />
              </div>
            ) : (
              <SchedulerCalendar
                leaves={leaves}
                holidays={holidays}
                workStartHour={workStartHour}
                workEndHour={workEndHour}
                timezone={timezone}
                view={view}
                date={date}
                onNavigate={setDate}
                onView={setView}
              />
            )}
          </Card>
        </div>

        {uniqueEmployees.length > 0 && (
          <Card className="w-44 shrink-0 self-start p-4">
            <CalendarLegend employees={uniqueEmployees} />
            <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Legend</p>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: "#6366f1" }} />
                  <span className="text-xs text-gray-600">Approved</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-sm shrink-0 opacity-60" style={{
                    backgroundColor: "#6366f1",
                    backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.4) 2px, rgba(255,255,255,0.4) 4px)"
                  }} />
                  <span className="text-xs text-gray-600">Pending</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: "#F59E0B" }} />
                  <span className="text-xs text-gray-600">Holiday</span>
                </div>
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}
