import { useTeamStats, useTeamRequests, useTeamCalendar } from "@/hooks/use-team-requests"
import StatCard from "@/components/ui/stat-card"
import Card from "@/components/ui/card"
import PendingApprovalsList from "@/components/manager/pending-approvals-list"
import MiniCalendar from "@/components/manager/mini-calendar"

export default function ManagerDashboardPage() {
  const { data: stats, isLoading: statsLoading } = useTeamStats()
  const { data: teamData, isLoading: requestsLoading } = useTeamRequests({ status: "pending" })
  const now = new Date()
  const { data: calendarData } = useTeamCalendar(now.getFullYear(), now.getMonth() + 1)

  const pendingRequests = teamData?.data ?? []
  const calLeaves = calendarData?.leaves ?? []
  const calHolidays = calendarData?.holidays ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-[#1a1814]">Team Dashboard</h1>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {statsLoading ? (
          [...Array(5)].map((_, i) => <div key={i} className="bg-white rounded-[18px] h-28 animate-pulse border border-black/5" />)
        ) : (
          <>
            <StatCard label="Team Members" value={stats?.teamSize ?? 0} />
            <StatCard label="Pending Approvals" value={stats?.pendingCount ?? 0} />
            <StatCard label="On Leave Today" value={stats?.onLeaveTodayCount ?? 0} />
            <StatCard label="Approved This Month" value={stats?.approvedThisMonth ?? 0} />
            <StatCard label="Rejected This Month" value={stats?.rejectedThisMonth ?? 0} />
          </>
        )}
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Pending approvals */}
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-gray-900 mb-4">Pending Approvals</h2>
          <PendingApprovalsList requests={pendingRequests} isLoading={requestsLoading} />
        </Card>

        {/* Mini calendar */}
        <Card>
          <MiniCalendar
            year={now.getFullYear()}
            month={now.getMonth() + 1}
            leaves={calLeaves}
            holidays={calHolidays}
          />
        </Card>
      </div>
    </div>
  )
}
