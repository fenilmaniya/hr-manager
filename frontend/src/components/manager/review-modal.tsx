import { useState } from "react"
import { format, parseISO } from "date-fns"
import { useQuery } from "@tanstack/react-query"
import Modal from "@/components/ui/modal"
import Button from "@/components/ui/button"
import Avatar from "@/components/ui/avatar"
import Spinner from "@/components/ui/spinner"
import StatusBadge from "@/components/ui/status-badge"
import { useApproveRequest, useRejectRequest } from "@/hooks/use-team-requests"
import { apiGet } from "@/lib/api"
import type { TeamRequest } from "@/hooks/use-team-requests"

interface BalanceInfo {
  entitledDays: number | null
  usedDays: number
  remainingDays: number | null
}

interface ReviewModalProps {
  request: TeamRequest | null
  open: boolean
  onClose: () => void
}

export default function ReviewModal({ request, open, onClose }: ReviewModalProps) {
  const [comment, setComment] = useState("")
  const approve = useApproveRequest()
  const reject = useRejectRequest()
  const year = request ? new Date(request.startDate).getFullYear() : new Date().getFullYear()

  const { data: balance, isLoading: balanceLoading } = useQuery<BalanceInfo>({
    queryKey: ["leave-balance", request?.userId, request?.leaveTypeId, year],
    queryFn: () => apiGet<BalanceInfo>(`/api/leave-requests/balance?userId=${request!.userId}&leaveTypeId=${request!.leaveTypeId}&year=${year}`),
    enabled: open && !!request,
    staleTime: 30_000,
  })

  function handleApprove() {
    if (!request) return
    approve.mutate({ id: request.id, comment }, { onSuccess: () => { setComment(""); onClose() } })
  }

  function handleReject() {
    if (!request) return
    reject.mutate({ id: request.id, comment }, { onSuccess: () => { setComment(""); onClose() } })
  }

  if (!request) return null

  const isPending = request.status === "pending"
  const isBusy = approve.isPending || reject.isPending

  return (
    <Modal open={open} onClose={onClose} title="Review Request" size="lg">
      <div className="space-y-5">
        {/* Employee info */}
        <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
          <Avatar name={request.userName} color={request.avatarColor} size="lg" />
          <div>
            <p className="font-semibold text-gray-900">{request.userName}</p>
            <p className="text-sm text-gray-500">{request.email}</p>
          </div>
          <div className="ml-auto"><StatusBadge status={request.status} /></div>
        </div>

        {/* Leave details */}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><p className="text-gray-500 text-xs mb-0.5">Leave Type</p><p className="font-medium">{request.leaveTypeName}</p></div>
          <div><p className="text-gray-500 text-xs mb-0.5">Duration</p><p className="font-medium">{request.totalDays} working days{(request.startHalf || request.endHalf) && <span className="ml-1.5 inline-flex items-center rounded bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[10px] font-medium px-1.5 py-0.5">½ day</span>}</p></div>
          <div><p className="text-gray-500 text-xs mb-0.5">From</p><p className="font-medium">{format(parseISO(request.startDate), "MMM d, yyyy")}</p></div>
          <div><p className="text-gray-500 text-xs mb-0.5">To</p><p className="font-medium">{format(parseISO(request.endDate), "MMM d, yyyy")}</p></div>
          {request.reason && <div className="col-span-2"><p className="text-gray-500 text-xs mb-0.5">Reason</p><p className="text-gray-700">{request.reason}</p></div>}
        </div>

        {/* Balance */}
        <div className="bg-gray-50 rounded-lg p-3">
          <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Current Balance ({year})</p>
          {balanceLoading ? <Spinner size="sm" /> : balance ? (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-lg font-bold text-gray-900">{balance.entitledDays ?? "∞"}</p><p className="text-xs text-gray-500">Entitled</p></div>
              <div><p className="text-lg font-bold text-gray-900">{balance.usedDays}</p><p className="text-xs text-gray-500">Used</p></div>
              <div><p className={`text-lg font-bold ${(balance.remainingDays ?? Infinity) < request.totalDays ? "text-red-500" : "text-green-600"}`}>{balance.remainingDays ?? "∞"}</p><p className="text-xs text-gray-500">Remaining</p></div>
            </div>
          ) : <p className="text-sm text-gray-400">Balance not available</p>}
        </div>

        {/* Manager comment */}
        {isPending && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Comment <span className="text-gray-400 font-normal">(optional)</span></label>
            <textarea value={comment} onChange={e => setComment(e.target.value)} rows={2}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] resize-none"
              placeholder="Add a note for the employee…" />
          </div>
        )}

        {request.managerComment && !isPending && (
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-xs font-semibold text-gray-500 mb-1">Manager's comment</p>
            <p className="text-sm text-gray-700">{request.managerComment}</p>
          </div>
        )}

        {/* Error */}
        {(approve.isError || reject.isError) && (
          <p className="text-sm text-red-600">{((approve.error || reject.error) as Error)?.message}</p>
        )}

        {/* Actions */}
        {isPending && (
          <div className="flex gap-3 pt-2">
            <Button variant="success" size="md" disabled={isBusy} onClick={handleApprove} className="flex-1">
              {approve.isPending ? <><Spinner size="sm" /> Approving…</> : "Approve"}
            </Button>
            <Button variant="danger" size="md" disabled={isBusy} onClick={handleReject} className="flex-1">
              {reject.isPending ? <><Spinner size="sm" /> Rejecting…</> : "Reject"}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
