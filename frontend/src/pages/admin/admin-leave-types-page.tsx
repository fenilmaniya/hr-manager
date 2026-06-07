import { useState } from "react"
import { useLeaveTypes, useDeleteLeaveType } from "@/hooks/use-leave-types"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import LeaveTypeModal from "@/components/admin/leave-type-modal"
import type { LeaveTypeRow } from "@/hooks/use-leave-types"

export default function AdminLeaveTypesPage() {
  const { data: leaveTypes = [], isLoading } = useLeaveTypes()
  const deleteMutation = useDeleteLeaveType()
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingType, setEditingType] = useState<LeaveTypeRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  function handleDelete(lt: LeaveTypeRow) {
    if (!window.confirm(`Delete "${lt.name}"? This cannot be undone.`)) return
    setDeleteError(null)
    deleteMutation.mutate(lt.id, {
      onError: (e) => setDeleteError((e as Error).message),
    })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#1a1814]">Leave Types</h1>
        <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>+ Add Leave Type</Button>
      </div>

      {deleteError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">{deleteError}</div>
      )}

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : leaveTypes.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-gray-400 mb-3">No leave types configured yet</p>
            <Button variant="soft" size="sm" onClick={() => setAddModalOpen(true)}>Add first leave type</Button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                {["Name","Default Days","Color","Actions"].map(h => (
                  <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {leaveTypes.map(lt => (
                <tr key={lt.id} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3 font-medium text-gray-900">{lt.name}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {lt.defaultDays !== null ? `${lt.defaultDays} days` : <span className="text-gray-400 italic">Unlimited</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full" style={{ backgroundColor: lt.color }} />
                      <span className="text-xs text-gray-500 font-mono">{lt.color}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setEditingType(lt)}>Edit</Button>
                      <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600"
                        disabled={deleteMutation.isPending}
                        onClick={() => handleDelete(lt)}>
                        {deleteMutation.isPending ? <Spinner size="sm" /> : "Delete"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* Add modal */}
      <LeaveTypeModal leaveType={null} open={addModalOpen} onClose={() => setAddModalOpen(false)} />

      {/* Edit modal */}
      <LeaveTypeModal leaveType={editingType} open={!!editingType} onClose={() => setEditingType(null)} />
    </div>
  )
}
