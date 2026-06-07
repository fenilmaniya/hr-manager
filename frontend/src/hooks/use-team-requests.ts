import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPatch } from "@/lib/api"

export interface TeamRequest {
  id: string
  userId: string
  userName: string
  avatarColor: string
  email: string
  leaveTypeId: string
  leaveTypeName: string
  startDate: string
  endDate: string
  totalDays: number
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
  reason?: string
  status: "pending" | "approved" | "rejected" | "cancelled"
  appliedAt: unknown
  managerComment?: string
}

export interface TeamStats {
  teamSize: number
  pendingCount: number
  onLeaveTodayCount: number
  approvedThisMonth: number
  rejectedThisMonth: number
}

export interface TeamLeave {
  id: string
  userId: string
  userName: string
  avatarColor: string
  leaveTypeName: string
  startDate: string
  endDate: string
  status?: "approved" | "pending"
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
}

export interface RegionHoliday {
  date: string
  name: string
  regionId: string
  regionName: string
}

export function useTeamStats() {
  const { user } = useAuth()
  return useQuery<TeamStats>({
    queryKey: ["team-stats", user?.uid],
    queryFn: () => apiGet<TeamStats>("/api/leave-requests/team/stats"),
    enabled: !!user,
    staleTime: 30_000,
  })
}

export function useTeamRequests(filters: { search?: string; leaveTypeId?: string; status?: string; page?: number } = {}) {
  const { user } = useAuth()
  const params = new URLSearchParams()
  if (filters.search) params.set("search", filters.search)
  if (filters.leaveTypeId) params.set("leaveTypeId", filters.leaveTypeId)
  if (filters.status && filters.status !== "all") params.set("status", filters.status)
  if (filters.page) params.set("page", String(filters.page))

  return useQuery<{ data: TeamRequest[]; totalCount: number }>({
    queryKey: ["team-requests", user?.uid, filters],
    queryFn: () => apiGet(`/api/leave-requests/team?${params}`),
    enabled: !!user,
  })
}

export function useTeamCalendar(year: number, month: number) {
  const { user } = useAuth()
  return useQuery<{ leaves: TeamLeave[]; holidays: RegionHoliday[] }>({
    queryKey: ["team-calendar", user?.uid, year, month],
    queryFn: () => apiGet(`/api/leave-requests/team/calendar?year=${year}&month=${month}`),
    enabled: !!user,
  })
}

export function useApproveRequest() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      apiPatch<void>(`/api/leave-requests/${id}/approve`, { comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-requests", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["team-stats", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["pending-count", user?.companyId] })
    },
  })
}

export function useRejectRequest() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      apiPatch<void>(`/api/leave-requests/${id}/reject`, { comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-requests", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["team-stats", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["pending-count", user?.companyId] })
    },
  })
}
