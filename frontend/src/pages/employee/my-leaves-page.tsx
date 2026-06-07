import { useState } from "react"
import { useSearchParams, Link } from "react-router-dom"
import { format, parseISO } from "date-fns"
import { useLeaveRequests, useCancelLeaveRequest } from "@/hooks/use-leave-requests"
import StatusBadge from "@/components/ui/status-badge"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import Card from "@/components/ui/card"
import ConfirmDialog from "@/components/ui/confirm-dialog"

const STATUS_TABS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
]

const CURRENT_YEAR = new Date().getFullYear()
const YEAR_OPTIONS = [CURRENT_YEAR + 1, CURRENT_YEAR, CURRENT_YEAR - 1, CURRENT_YEAR - 2]

export default function MyLeavesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = searchParams.get("status") || "all"
  const yearParam = searchParams.get("year") || "all"
  const page = parseInt(searchParams.get("page") || "1")
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const { data, isLoading } = useLeaveRequests({
    status,
    year: yearParam === "all" ? undefined : parseInt(yearParam),
    page,
  })
  const cancelMutation = useCancelLeaveRequest()

  const requests = data?.data ?? []
  const totalCount = data?.totalCount ?? 0
  const pageSize = 20
  const totalPages = Math.ceil(totalCount / pageSize)

  function setFilter(key: string, value: string) {
    const p = new URLSearchParams(searchParams)
    p.set(key, value)
    p.set("page", "1")
    setSearchParams(p)
  }

  function confirmCancel() {
    if (!cancelTarget) return
    const id = cancelTarget
    setCancelError(null)
    setCancellingId(id)
    cancelMutation.mutate(id, {
      onError: (e) => setCancelError((e as Error).message),
      onSettled: () => { setCancellingId(null); setCancelTarget(null) },
    })
  }

  function formatDate(d: string) {
    try { return format(parseISO(d), "MMM d, yyyy") } catch { return d }
  }

  function formatApplied(val: { _seconds: number } | string | undefined) {
    if (!val) return "—"
    if (typeof val === "string") {
      try { return format(parseISO(val), "MMM d, yyyy") } catch { return val }
    }
    return format(new Date((val as { _seconds: number })._seconds * 1000), "MMM d, yyyy")
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-[#1a1814]">My Leaves</h1>

      {/* Filters */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        {/* Status tabs */}
        <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg p-1">
          {STATUS_TABS.map(tab => (
            <button key={tab.value} onClick={() => setFilter("status", tab.value)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${status === tab.value ? "bg-[var(--accent-primary)] text-white" : "text-gray-600 hover:bg-gray-100"}`}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Year select */}
        <select value={yearParam} onChange={e => setFilter("year", e.target.value)}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] bg-white">
          <option value="all">All Years</option>
          {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {cancelError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">{cancelError}</div>
      )}

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16"><Spinner size="lg" /></div>
        ) : requests.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-gray-400 mb-2">No leave requests found</p>
            <Link to="/apply" className="text-sm font-medium text-[var(--accent-primary)] hover:underline">Apply for leave →</Link>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    {["Type", "Applied On", "From", "To", "Days", "Status", "Action"].map(h => (
                      <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {requests.map(r => (
                    <tr key={r.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 font-medium text-gray-900">{r.leaveTypeName}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{formatApplied(r.appliedAt as { _seconds: number } | string)}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(r.startDate)}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(r.endDate)}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {r.totalDays}
                        {(r.startHalf || r.endHalf) && (
                          <span className="ml-1.5 inline-flex items-center rounded bg-[var(--accent-tint)] text-[var(--accent-primary)] text-[10px] font-medium px-1.5 py-0.5">½ day</span>
                        )}
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3">
                        {r.status === "pending" && (
                          <Button variant="ghost" size="sm"
                            disabled={cancellingId === r.id}
                            onClick={() => setCancelTarget(r.id)}>
                            {cancellingId === r.id ? <Spinner size="sm" /> : "Cancel"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  {page > 1 && <Button variant="ghost" size="sm" onClick={() => setFilter("page", String(page - 1))}>← Prev</Button>}
                  {page < totalPages && <Button variant="ghost" size="sm" onClick={() => setFilter("page", String(page + 1))}>Next →</Button>}
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel Leave Request"
        message="Are you sure you want to cancel this leave request? This cannot be undone."
        confirmLabel="Cancel Request"
        cancelLabel="Keep"
        variant="danger"
        loading={!!cancellingId}
        onConfirm={confirmCancel}
        onClose={() => { if (!cancellingId) setCancelTarget(null) }}
      />
    </div>
  )
}
