import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api"

export interface LeaveTypeRow {
  id: string
  name: string
  defaultDays: number | null
  color: string
}

export function useLeaveTypes() {
  const { user } = useAuth()
  return useQuery<LeaveTypeRow[]>({
    queryKey: ["leave-types", user?.companyId],
    queryFn: () => apiGet<LeaveTypeRow[]>("/api/leave-types"),
    enabled: !!user,
  })
}

export function useCreateLeaveType() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: Omit<LeaveTypeRow, "id">) => apiPost<{ id: string }>("/api/leave-types", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leave-types", user?.companyId] }),
  })
}

export function useUpdateLeaveType() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, ...data }: LeaveTypeRow) => apiPut<void>(`/api/leave-types/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leave-types", user?.companyId] }),
  })
}

export function useDeleteLeaveType() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (id: string) => apiDelete<void>(`/api/leave-types/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leave-types", user?.companyId] }),
  })
}
