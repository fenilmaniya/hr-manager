import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import Modal from "@/components/ui/modal"
import Spinner from "@/components/ui/spinner"

interface Department { id: string; name: string; companyId: string }

function DepartmentModal({ dept, open, onClose }: { dept: Department | null; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [name, setName] = useState(dept?.name ?? "")
  const [error, setError] = useState("")

  const create = useMutation({
    mutationFn: (n: string) => apiPost<{ id: string }>("/api/departments", { name: n }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["departments", user?.companyId] }); onClose() },
    onError: (e) => setError((e as Error).message),
  })
  const update = useMutation({
    mutationFn: (n: string) => apiPut<void>(`/api/departments/${dept!.id}`, { name: n }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["departments", user?.companyId] }); onClose() },
    onError: (e) => setError((e as Error).message),
  })

  const isPending = create.isPending || update.isPending

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError("")
    if (!name.trim()) { setError("Name is required"); return }
    dept ? update.mutate(name.trim()) : create.mutate(name.trim())
  }

  return (
    <Modal open={open} onClose={onClose} title={dept ? "Edit Department" : "Add Department"} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Department Name</label>
          <input value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Engineering"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="md" className="flex-1" disabled={isPending}>
            {isPending ? <><Spinner size="sm" /> Saving…</> : dept ? "Save" : "Add"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export default function AdminDepartmentsPage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [editingDept, setEditingDept] = useState<Department | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const { data: departments = [], isLoading } = useQuery<Department[]>({
    queryKey: ["departments", user?.companyId],
    queryFn: () => apiGet("/api/departments"),
    enabled: !!user,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/api/departments/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["departments", user?.companyId] }),
    onError: (e) => setDeleteError((e as Error).message),
  })

  function handleDelete(dept: Department) {
    if (!window.confirm(`Delete "${dept.name}"?`)) return
    setDeleteError(null)
    deleteMutation.mutate(dept.id)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#1a1814]">Departments</h1>
        <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>+ Add Department</Button>
      </div>

      {deleteError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">{deleteError}</div>
      )}

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : departments.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-gray-400 mb-3">No departments yet</p>
            <Button variant="soft" size="sm" onClick={() => setAddOpen(true)}>Add first department</Button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="px-4 py-3 text-left font-medium">Name</th>
                <th className="px-4 py-3 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {departments.map(dept => (
                <tr key={dept.id} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3 font-medium text-gray-900">{dept.name}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setEditingDept(dept)}>Edit</Button>
                      <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600"
                        disabled={deleteMutation.isPending} onClick={() => handleDelete(dept)}>Delete</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <DepartmentModal dept={null} open={addOpen} onClose={() => setAddOpen(false)} />
      <DepartmentModal dept={editingDept} open={!!editingDept} onClose={() => setEditingDept(null)} />
    </div>
  )
}
