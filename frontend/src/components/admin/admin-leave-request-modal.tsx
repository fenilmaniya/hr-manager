import { useState } from "react"
import { format, parseISO } from "date-fns"
import Modal from "@/components/ui/modal"
import Button from "@/components/ui/button"
import Avatar from "@/components/ui/avatar"
import StatusBadge from "@/components/ui/status-badge"
import Spinner from "@/components/ui/spinner"
import { useOverrideApprove, useOverrideReject } from "@/hooks/use-admin"
import type { AdminLeaveRequest } from "@/hooks/use-admin"

function formatDate(d: string) { try { return format(parseISO(d), "MMM d, yyyy") } catch { return d } }
function formatTs(val: unknown): string {
  try {
    if (val && typeof val === "object" && "_seconds" in (val as any))
      return format(new Date((val as any)._seconds * 1000), "MMM d, yyyy 'at' h:mm a")
    if (typeof val === "string") return format(parseISO(val), "MMM d, yyyy")
  } catch { /* noop */ }
  return "—"
}

interface Props { request: AdminLeaveRequest | null; open: boolean; onClose: () => void }

export default function AdminLeaveRequestModal({ request, open, onClose }: Props) {
  const [comment, setComment] = useState("")
  const approve = useOverrideApprove()
  const reject = useOverrideReject()

  if (!request) return null

  const canApprove = request.status !== "approved" && request.status !== "cancelled"
  const canReject = request.status !== "rejected" && request.status !== "cancelled"
  const isBusy = approve.isPending || reject.isPending

  function handleApprove() {
    approve.mutate({ id: request!.id, comment }, { onSuccess: () => { setComment(""); onClose() } })
  }
  function handleReject() {
    reject.mutate({ id: request!.id, comment }, { onSuccess: () => { setComment(""); onClose() } })
  }

  return (
    <Modal open={open} onClose={onClose} title="Leave Request Details" size="lg">
      <div className="space-y-5">
        {/* Employee info */}
        <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
          <Avatar name={request.userName} color={request.avatarColor} size="lg" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-gray-900">{request.userName}</p>
            <p className="text-sm text-gray-500">{request.email}</p>
            {request.departmentName && <p className="text-xs text-gray-400">{request.departmentName}</p>}
          </div>
          <StatusBadge status={request.status} />
        </div>

        {/* Leave details */}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><p className="text-gray-400 text-xs mb-0.5">Leave Type</p><p className="font-medium">{request.leaveTypeName}</p></div>
          <div><p className="text-gray-400 text-xs mb-0.5">Duration</p><p className="font-medium">{request.totalDays} working days</p></div>
          <div><p className="text-gray-400 text-xs mb-0.5">From</p><p className="font-medium">{formatDate(request.startDate)}</p></div>
          <div><p className="text-gray-400 text-xs mb-0.5">To</p><p className="font-medium">{formatDate(request.endDate)}</p></div>
          {request.reason && <div className="col-span-2"><p className="text-gray-400 text-xs mb-0.5">Reason</p><p className="text-gray-700">{request.reason}</p></div>}
        </div>

        {/* Approval trail */}
        <div className="bg-gray-50 rounded-lg p-4 space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase">Approval Trail</p>
          <div className="flex items-center gap-2 text-sm">
            <div className="w-2 h-2 rounded-full bg-blue-400" />
            <span className="text-gray-600">Applied by <strong>{request.userName}</strong> on {formatTs(request.appliedAt)}</span>
          </div>
          {request.approvedByName ? (
            <div className="flex items-center gap-2 text-sm">
              <div className={`w-2 h-2 rounded-full ${request.status === "approved" ? "bg-green-500" : "bg-red-400"}`} />
              <span className="text-gray-600">
                {request.status === "approved" ? "Approved" : "Rejected"} by <strong>{request.approvedByName}</strong> on {formatTs(request.updatedAt)}
              </span>
            </div>
          ) : request.status === "pending" ? (
            <div className="flex items-center gap-2 text-sm">
              <div className="w-2 h-2 rounded-full bg-yellow-400" />
              <span className="text-gray-500">Awaiting manager approval</span>
            </div>
          ) : null}
        </div>

        {/* Manager comment */}
        {request.managerComment && (
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-xs font-semibold text-gray-500 mb-1">Manager's comment</p>
            <p className="text-sm text-gray-700">{request.managerComment}</p>
          </div>
        )}

        {/* Admin override comment */}
        {(canApprove || canReject) && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Admin comment <span className="text-gray-400 font-normal">(optional)</span></label>
            <textarea value={comment} onChange={e => setComment(e.target.value)} rows={2}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] resize-none"
              placeholder="Reason for override…" />
          </div>
        )}

        {(approve.isError || reject.isError) && (
          <p className="text-sm text-red-600">{((approve.error || reject.error) as Error)?.message}</p>
        )}

        {/* Override actions */}
        {(canApprove || canReject) && (
          <div className="flex gap-3 pt-2">
            {canApprove && (
              <Button variant="success" size="md" disabled={isBusy} onClick={handleApprove} className="flex-1">
                {approve.isPending ? <><Spinner size="sm"/> Approving…</> : "Override Approve"}
              </Button>
            )}
            {canReject && (
              <Button variant="danger" size="md" disabled={isBusy} onClick={handleReject} className="flex-1">
                {reject.isPending ? <><Spinner size="sm"/> Rejecting…</> : "Override Reject"}
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
