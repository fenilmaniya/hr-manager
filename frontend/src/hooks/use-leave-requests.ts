import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPatch } from "@/lib/api"

export interface LeaveRequestRow {
  id: string
  leaveTypeName: string
  startDate: string
  endDate: string
  totalDays: number
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
  status: "pending" | "approved" | "rejected" | "cancelled"
  reason?: string
  appliedAt: { _seconds: number } | string
  managerComment?: string
}

export interface PaginatedRequests {
  data: LeaveRequestRow[]
  totalCount: number
}

export function useRecentRequests() {
  const { user } = useAuth()
  return useQuery<LeaveRequestRow[]>({
    queryKey: ["leave-requests", "recent", user?.uid],
    queryFn: () => apiGet<LeaveRequestRow[]>("/api/leave-requests/recent"),
    enabled: !!user,
  })
}

export function useLeaveRequests(filters: { status?: string; year?: number; page?: number }) {
  const { user } = useAuth()
  const params = new URLSearchParams()
  if (filters.status) params.set("status", filters.status)
  if (filters.year) params.set("year", String(filters.year))
  if (filters.page) params.set("page", String(filters.page))

  return useQuery<PaginatedRequests>({
    queryKey: ["leave-requests", user?.uid, filters],
    queryFn: () => apiGet<PaginatedRequests>(`/api/leave-requests?${params}`),
    enabled: !!user,
  })
}

export function useCancelLeaveRequest() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (requestId: string) =>
      apiPatch<void>(`/api/leave-requests/${requestId}/cancel`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leave-requests", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["leave-balances", user?.uid] })
    },
  })
}
