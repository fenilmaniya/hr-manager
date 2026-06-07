import { useState } from "react"
import { useAdminStats, useOrgCalendar, useRecentActivity, useDepartments } from "@/hooks/use-admin"
import StatCard from "@/components/ui/stat-card"
import Card from "@/components/ui/card"
import ActivityFeed from "@/components/admin/activity-feed"
import MonthCalendar from "@/components/manager/month-calendar"
import type { TeamLeave, RegionHoliday } from "@/hooks/use-team-requests"

export default function AdminDashboardPage() {
  const now = new Date()
  const year = now.getFullYear(), month = now.getMonth() + 1
  const [deptFilter, setDeptFilter] = useState("")

  const { data: stats } = useAdminStats()
  const { data: calData } = useOrgCalendar(year, month, deptFilter || undefined)
  const { data: activityData, isLoading: actLoading } = useRecentActivity()
  const { data: departments = [] } = useDepartments()

  // Adapt OrgLeave to TeamLeave shape for MonthCalendar reuse
  const leaves: TeamLeave[] = (calData?.leaves ?? []).map(l => ({
    id: l.id, userId: l.userId, userName: l.userName, avatarColor: l.avatarColor,
    leaveTypeName: l.leaveTypeName, startDate: l.startDate, endDate: l.endDate,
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
            <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
              <option value="">All Departments</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <MonthCalendar year={year} month={month} leaves={leaves} holidays={holidays} />
        </Card>
        <Card>
          <h2 className="font-semibold text-gray-900 mb-4">Recent Activity</h2>
          <ActivityFeed activities={activityData?.activities ?? []} isLoading={actLoading} />
        </Card>
      </div>
    </div>
  )
}
