import { Link } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { useLeaveBalances } from "@/hooks/use-leave-balances"
import { useRecentRequests } from "@/hooks/use-leave-requests"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import BalanceCard from "@/components/employee/balance-card"
import RecentRequestsTable from "@/components/employee/recent-requests-table"

export default function DashboardPage() {
  const { user } = useAuth()
  const { data: balances = [], isLoading: balancesLoading } = useLeaveBalances()
  const { data: recentRequests = [], isLoading: requestsLoading } = useRecentRequests()

  const firstName = user?.name?.split(" ")[0] ?? "there"

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1a1814]">Welcome back, {firstName}!</h1>
          <p className="text-sm text-gray-500 mt-0.5">Here's your leave overview</p>
        </div>
        <Link to="/apply">
          <Button variant="primary" size="md">+ Apply for Leave</Button>
        </Link>
      </div>

      {/* Balance Cards */}
      <section>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Leave Balance</h2>
        {balancesLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-white rounded-[18px] h-32 animate-pulse border border-black/5" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {balances.map((b) => (
              <BalanceCard
                key={b.id}
                leaveTypeName={b.leaveTypeName}
                remainingDays={b.remainingDays}
                entitledDays={b.entitledDays}
                usedDays={b.usedDays}
                color={b.leaveTypeColor}
              />
            ))}
          </div>
        )}
      </section>

      {/* Recent Requests */}
      <Card className="p-0 overflow-hidden">
        <div className="px-4 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Recent Leave Requests</h2>
        </div>
        <RecentRequestsTable requests={recentRequests} isLoading={requestsLoading} />
      </Card>
    </div>
  )
}
