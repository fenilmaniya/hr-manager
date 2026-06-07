import { useState } from "react"
import { useAdminStats, useOrgCalendar, useRecentActivity, useDepartments, useCompanySettings } from "@/hooks/use-admin"
import StatCard from "@/components/ui/stat-card"
import Card from "@/components/ui/card"
import ActivityFeed from "@/components/admin/activity-feed"
import MonthCalendar from "@/components/manager/month-calendar"
import SchedulerCalendar from "@/components/manager/scheduler-calendar"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

type CalView = "month" | "week" | "day"

export default function AdminDashboardPage() {
  const now = new Date()
  const [deptFilter, setDeptFilter] = useState("")
  const [calView, setCalView] = useState<CalView>("month")
  const [calDate, setCalDate] = useState<Date>(now)

  const year = calDate.getFullYear()
  const month = calDate.getMonth() + 1

  const { data: stats } = useAdminStats()
  const { data: calData } = useOrgCalendar(year, month, deptFilter || undefined)
  const { data: activityData, isLoading: actLoading } = useRecentActivity()
  const { data: departments = [] } = useDepartments()
  const { data: companySettings } = useCompanySettings()

  const workStartHour = companySettings?.workStartHour ?? 9
  const workEndHour = companySettings?.workEndHour ?? 17
  const timezone = companySettings?.timezone ?? "UTC"

  const leaves: TeamLeave[] = (calData?.leaves ?? []).map(l => ({
    id: l.id, userId: l.userId, userName: l.userName, avatarColor: l.avatarColor,
    leaveTypeName: l.leaveTypeName, startDate: l.startDate, endDate: l.endDate,
    startHalf: l.startHalf, endHalf: l.endHalf,
    startHalfPeriod: l.startHalfPeriod, endHalfPeriod: l.endHalfPeriod,
  }))
  const holidays: RegionHoliday[] = calData?.holidays ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#1a1814]">Dashboard</h1>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Employees" value={stats?.totalEmployees ?? "—"} />
        <StatCard label="On Leave Today" value={stats?.onLeaveTodayCount ?? "—"} />
        <StatCard label="Pending Approvals" value={stats?.pendingApprovalsCount ?? "—"} />
        <StatCard label="Leaves This Month" value={stats?.leavesThisMonth ?? "—"} />
      </div>

      {/* Calendar + Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-gray-900">Org Calendar</h2>
            <div className="flex items-center gap-2">
              {calView === "month" && (
                <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
                  <option value="">All Departments</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
              <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1">
                {(["month", "week", "day"] as const).map(v => (
                  <button
                    key={v}
                    onClick={() => setCalView(v)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${
                      calView === v
                        ? "bg-white shadow-sm text-gray-900"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {calView === "month" ? (
            <MonthCalendar year={year} month={month} leaves={leaves} holidays={holidays} />
          ) : (
            <SchedulerCalendar
              leaves={leaves}
              holidays={holidays}
              workStartHour={workStartHour}
              workEndHour={workEndHour}
              timezone={timezone}
              view={calView}
              date={calDate}
              onNavigate={setCalDate}
              onView={setCalView}
            />
          )}
        </Card>
        <Card>
          <h2 className="font-semibold text-gray-900 mb-4">Recent Activity</h2>
          <ActivityFeed activities={activityData?.activities ?? []} isLoading={actLoading} />
        </Card>
      </div>
    </div>
  )
}
