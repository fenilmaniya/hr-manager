import { Link } from "react-router-dom"
import StatusBadge from "@/components/ui/status-badge"
import { format, parseISO } from "date-fns"
import type { LeaveRequestRow } from "@/hooks/use-leave-requests"

function formatDate(val: { _seconds: number } | string | undefined): string {
  if (!val) return "—"
  if (typeof val === "string") {
    try { return format(parseISO(val), "MMM d, yyyy") } catch { return val }
  }
  return format(new Date(val._seconds * 1000), "MMM d, yyyy")
}

interface Props {
  requests: LeaveRequestRow[]
  isLoading: boolean
}

export default function RecentRequestsTable({ requests, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="divide-y divide-gray-100">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex gap-4 py-3 px-4 animate-pulse">
            <div className="h-4 bg-gray-100 rounded w-1/4" />
            <div className="h-4 bg-gray-100 rounded w-1/4" />
            <div className="h-4 bg-gray-100 rounded w-1/4" />
            <div className="h-4 bg-gray-100 rounded w-1/6" />
          </div>
        ))}
      </div>
    )
  }

  if (requests.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-gray-400 mb-2">No leave requests yet</p>
        <Link to="/apply" className="text-sm font-medium text-[var(--accent-primary)] hover:underline">Apply for leave →</Link>
      </div>
    )
  }

  return (
    <div>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
            <th className="px-4 py-2.5 text-left font-medium">Type</th>
            <th className="px-4 py-2.5 text-left font-medium">From</th>
            <th className="px-4 py-2.5 text-left font-medium">To</th>
            <th className="px-4 py-2.5 text-left font-medium">Days</th>
            <th className="px-4 py-2.5 text-left font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {requests.map((r) => (
            <tr key={r.id} className="hover:bg-gray-50/50">
              <td className="px-4 py-3 font-medium text-gray-900">{r.leaveTypeName}</td>
              <td className="px-4 py-3 text-gray-600">{format(parseISO(r.startDate), "MMM d, yyyy")}</td>
              <td className="px-4 py-3 text-gray-600">{format(parseISO(r.endDate), "MMM d, yyyy")}</td>
              <td className="px-4 py-3 text-gray-600">{r.totalDays}</td>
              <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-4 py-3 border-t border-gray-100 text-right">
        <Link to="/my-leaves" className="text-sm font-medium text-[var(--accent-primary)] hover:underline">View all →</Link>
      </div>
    </div>
  )
}
