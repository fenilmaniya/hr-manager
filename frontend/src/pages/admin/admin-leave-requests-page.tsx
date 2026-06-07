import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { format, parseISO } from "date-fns"
import { useAdminLeaveRequests, useOverrideApprove, useOverrideReject } from "@/hooks/use-admin"
import { useDepartments } from "@/hooks/use-admin"
import { useLeaveTypes } from "@/hooks/use-leave-types"
import Avatar from "@/components/ui/avatar"
import StatusBadge from "@/components/ui/status-badge"
import Button from "@/components/ui/button"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"
import AdminLeaveRequestModal from "@/components/admin/admin-leave-request-modal"
import type { AdminLeaveRequest } from "@/hooks/use-admin"

function formatDate(d: string) { try { return format(parseISO(d), "MMM d") } catch { return d } }

export default function AdminLeaveRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedRequest, setSelectedRequest] = useState<AdminLeaveRequest | null>(null)

  const search = searchParams.get("search") || ""
  const departmentId = searchParams.get("departmentId") || ""
  const leaveTypeId = searchParams.get("leaveTypeId") || ""
  const status = searchParams.get("status") || "all"
  const page = parseInt(searchParams.get("page") || "1")

  const { data, isLoading } = useAdminLeaveRequests({ search, departmentId, leaveTypeId, status, page })
  const { data: departments = [] } = useDepartments()
  const { data: leaveTypes = [] } = useLeaveTypes()
  const approve = useOverrideApprove()
  const reject = useOverrideReject()
  const [acting, setActing] = useState<{ id: string; action: "approve" | "reject" } | null>(null)

  function handleApprove(id: string) {
    setActing({ id, action: "approve" })
    approve.mutate({ id }, { onSettled: () => setActing(null) })
  }
  function handleReject(id: string) {
    setActing({ id, action: "reject" })
    reject.mutate({ id }, { onSettled: () => setActing(null) })
  }

  const requests = data?.data ?? []
  const total = data?.totalCount ?? 0
  const totalPages = Math.ceil(total / 20)

  function setFilter(key: string, val: string) {
    const p = new URLSearchParams(searchParams); p.set(key, val); p.set("page", "1"); setSearchParams(p)
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-[#1a1814]">Leave Requests</h1>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <input value={search} onChange={e => setFilter("search", e.target.value)} placeholder="Search employee…"
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-44 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] bg-white" />
        <select value={departmentId} onChange={e => setFilter("departmentId", e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">All Departments</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={leaveTypeId} onChange={e => setFilter("leaveTypeId", e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          <option value="">All Types</option>{leaveTypes.map(lt => <option key={lt.id} value={lt.id}>{lt.name}</option>)}
        </select>
        <select value={status} onChange={e => setFilter("status", e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none">
          {["all","pending","approved","rejected","cancelled"].map(s => <option key={s} value={s} className="capitalize">{s === "all" ? "All Status" : s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </select>
      </div>

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : requests.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-12">No requests found</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    {["Employee","Dept","Type","From","To","Days","Status","Actions"].map(h => (
                      <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {requests.map(r => (
                    <tr key={r.id} onClick={() => setSelectedRequest(r)} className="hover:bg-gray-50/50 cursor-pointer">
                      <td className="px-4 py-3"><div className="flex items-center gap-2"><Avatar name={r.userName} color={r.avatarColor} size="sm"/><span className="font-medium text-gray-900">{r.userName}</span></div></td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{r.departmentName ?? "—"}</td>
                      <td className="px-4 py-3 text-gray-600">{r.leaveTypeName}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(r.startDate)}</td>
                      <td className="px-4 py-3 text-gray-600">{formatDate(r.endDate)}</td>
                      <td className="px-4 py-3 text-gray-600">{r.totalDays}</td>
                      <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(r)}>View</Button>
                          {r.status !== "approved" && r.status !== "cancelled" && (
                            <Button variant="success" size="sm" disabled={acting?.id === r.id}
                              onClick={() => handleApprove(r.id)}>
                              {acting?.id === r.id && acting.action === "approve" ? <Spinner size="sm" /> : "✓"}
                            </Button>
                          )}
                          {r.status !== "rejected" && r.status !== "cancelled" && (
                            <Button variant="danger" size="sm" disabled={acting?.id === r.id}
                              onClick={() => handleReject(r.id)}>
                              {acting?.id === r.id && acting.action === "reject" ? <Spinner size="sm" /> : "✗"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

      <AdminLeaveRequestModal request={selectedRequest} open={!!selectedRequest} onClose={() => setSelectedRequest(null)} />
    </div>
  )
}
