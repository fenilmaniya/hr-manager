import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPost, apiPut, apiPatch } from "@/lib/api"
import { getAuthToken } from "@/lib/firebase"

export interface EmployeeRow {
  id: string; name: string; email: string; avatarColor: string
  role: "employee"|"manager"|"admin"; status: "active"|"inactive"
  departmentId?: string; departmentName?: string
  managerId?: string; managerName?: string
  regionId?: string; regionName?: string
}

export function useEmployees(filters: { search?: string; departmentId?: string; role?: string; status?: string; page?: number } = {}) {
  const { user } = useAuth()
  const params = new URLSearchParams()
  if (filters.search) params.set("search", filters.search)
  if (filters.departmentId) params.set("departmentId", filters.departmentId)
  if (filters.role && filters.role !== "all") params.set("role", filters.role)
  if (filters.status && filters.status !== "all") params.set("status", filters.status)
  if (filters.page) params.set("page", String(filters.page))
  return useQuery<{ data: EmployeeRow[]; totalCount: number }>({
    queryKey: ["employees", user?.companyId, filters],
    queryFn: () => apiGet(`/api/employees?${params}`),
    enabled: !!user,
  })
}

export function useCreateEmployee() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: Partial<EmployeeRow> & { name: string; email: string; password?: string }) => apiPost<{ id: string; message: string; tempPassword: string }>("/api/employees", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employees", user?.companyId] }),
  })
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<EmployeeRow> & { id: string }) => apiPut<void>(`/api/employees/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employees", user?.companyId] }),
  })
}

export function useDeactivateEmployee() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (id: string) => apiPatch<void>(`/api/employees/${id}/deactivate`, {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employees", user?.companyId] }),
  })
}

export function useImportCSV() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3001"
  return useMutation({
    mutationFn: async (file: File) => {
      const token = await getAuthToken()
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch(`${API_BASE}/api/employees/import-csv`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData,
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.error || "Import failed") }
      return res.json() as Promise<{ imported: number; skipped: number; errors: { row: number; reason: string }[] }>
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["employees", user?.companyId] }),
  })
}
