import { useState } from "react"
import { format, parseISO } from "date-fns"
import { Link } from "react-router-dom"
import Avatar from "@/components/ui/avatar"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import { useApproveRequest, useRejectRequest } from "@/hooks/use-team-requests"
import type { TeamRequest } from "@/hooks/use-team-requests"

export default function PendingApprovalsList({ requests, isLoading }: { requests: TeamRequest[]; isLoading: boolean }) {
  const approve = useApproveRequest()
  const reject = useRejectRequest()
  // Track which specific request is being acted on so only that row shows a loader.
  const [acting, setActing] = useState<{ id: string; action: "approve" | "reject" } | null>(null)

  if (isLoading) return <div className="flex items-center justify-center py-8"><Spinner /></div>
  if (requests.length === 0) return <p className="text-sm text-gray-400 text-center py-8">No pending approvals</p>

  function handleApprove(id: string) {
    setActing({ id, action: "approve" })
    approve.mutate({ id }, { onSettled: () => setActing(null) })
  }
  function handleReject(id: string) {
    setActing({ id, action: "reject" })
    reject.mutate({ id }, { onSettled: () => setActing(null) })
  }

  return (
    <div className="space-y-2">
      {requests.slice(0, 10).map(r => {
        const isActing = acting?.id === r.id
        return (
        <div key={r.id} className="flex items-center gap-3 px-4 py-3 bg-gray-50/60 rounded-lg hover:bg-gray-50">
          <Avatar name={r.userName} color={r.avatarColor} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">{r.userName}</p>
            <p className="text-xs text-gray-500">{r.leaveTypeName} · {format(parseISO(r.startDate), "MMM d")} – {format(parseISO(r.endDate), "MMM d")} ({r.totalDays}d)</p>
          </div>
          <div className="flex gap-1.5 shrink-0">
            <Button variant="success" size="sm"
              disabled={isActing}
              onClick={() => handleApprove(r.id)}>
              {isActing && acting?.action === "approve" ? <Spinner size="sm" /> : "✓"}
            </Button>
            <Button variant="danger" size="sm"
              disabled={isActing}
              onClick={() => handleReject(r.id)}>
              {isActing && acting?.action === "reject" ? <Spinner size="sm" /> : "✗"}
            </Button>
          </div>
        </div>
        )
      })}
      {requests.length >= 10 && (
        <Link to="/manager/team-requests" className="block text-center text-xs text-[var(--accent-primary)] hover:underline pt-1">
          View all {requests.length}+ requests →
        </Link>
      )}
    </div>
  )
}
