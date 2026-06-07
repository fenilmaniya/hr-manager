import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPatch } from "@/lib/api"

export interface AdminStats {
  totalEmployees: number
  onLeaveTodayCount: number
  pendingApprovalsCount: number
  leavesThisMonth: number
}

export interface OrgLeave {
  id: string; userId: string; userName: string; avatarColor: string
  departmentId?: string; leaveTypeName: string; startDate: string; endDate: string
  startHalf?: boolean; endHalf?: boolean
  startHalfPeriod?: "first" | "second"; endHalfPeriod?: "first" | "second"
}

export interface OrgHoliday { date: string; name: string; regionId: string; regionName: string }

export interface Activity {
  id: string; userId: string; userName: string; avatarColor: string
  status: string; leaveTypeName: string; updatedAt: unknown
}

export function useAdminStats() {
  const { user } = useAuth()
  return useQuery<AdminStats>({
    queryKey: ["admin-stats", user?.companyId],
    queryFn: () => apiGet<AdminStats>("/api/admin/stats"),
    enabled: !!user,
    staleTime: 30_000,
  })
}

export function useOrgCalendar(year: number, month: number, departmentId?: string) {
  const { user } = useAuth()
  const params = new URLSearchParams({ year: String(year), month: String(month) })
  if (departmentId) params.set("departmentId", departmentId)
  return useQuery<{ leaves: OrgLeave[]; holidays: OrgHoliday[] }>({
    queryKey: ["org-calendar", user?.companyId, year, month, departmentId],
    queryFn: () => apiGet(`/api/admin/org-calendar?${params}`),
    enabled: !!user,
  })
}

export function useRecentActivity() {
  const { user } = useAuth()
  return useQuery<{ activities: Activity[] }>({
    queryKey: ["admin-activity", user?.companyId],
    queryFn: () => apiGet("/api/admin/activity"),
    enabled: !!user,
    staleTime: 30_000,
  })
}

export function useDepartments() {
  const { user } = useAuth()
  return useQuery<{ id: string; name: string }[]>({
    queryKey: ["departments", user?.companyId],
    queryFn: () => apiGet("/api/departments"),
    enabled: !!user,
  })
}

export interface AdminLeaveRequest {
  id: string; userId: string; userName: string; avatarColor: string; email: string
  departmentName?: string; leaveTypeId: string; leaveTypeName: string
  startDate: string; endDate: string; totalDays: number
  startHalf?: boolean; endHalf?: boolean
  startHalfPeriod?: "first" | "second"; endHalfPeriod?: "first" | "second"
  reason?: string
  status: "pending"|"approved"|"rejected"|"cancelled"
  managerComment?: string; appliedAt: unknown; updatedAt: unknown
  approvedBy?: string; approvedByName?: string
}

export function useAdminLeaveRequests(filters: {
  search?: string; departmentId?: string; leaveTypeId?: string
  status?: string; startDate?: string; endDate?: string; page?: number
} = {}) {
  const { user } = useAuth()
  const params = new URLSearchParams()
  if (filters.search) params.set("search", filters.search)
  if (filters.departmentId) params.set("departmentId", filters.departmentId)
  if (filters.leaveTypeId) params.set("leaveTypeId", filters.leaveTypeId)
  if (filters.status && filters.status !== "all") params.set("status", filters.status)
  if (filters.startDate) params.set("startDate", filters.startDate)
  if (filters.endDate) params.set("endDate", filters.endDate)
  if (filters.page) params.set("page", String(filters.page))
  return useQuery<{ data: AdminLeaveRequest[]; totalCount: number }>({
    queryKey: ["admin-leave-requests", user?.companyId, filters],
    queryFn: () => apiGet(`/api/admin/leave-requests?${params}`),
    enabled: !!user,
  })
}

export function useOverrideApprove() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      apiPatch<void>(`/api/admin/leave-requests/${id}/override-approve`, { comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-leave-requests", user?.companyId] })
      queryClient.invalidateQueries({ queryKey: ["admin-stats", user?.companyId] })
      queryClient.invalidateQueries({ queryKey: ["pending-count", user?.companyId] })
    },
  })
}

export function useOverrideReject() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, comment }: { id: string; comment?: string }) =>
      apiPatch<void>(`/api/admin/leave-requests/${id}/override-reject`, { comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-leave-requests", user?.companyId] })
      queryClient.invalidateQueries({ queryKey: ["admin-stats", user?.companyId] })
      queryClient.invalidateQueries({ queryKey: ["pending-count", user?.companyId] })
    },
  })
}

export interface CompanySettings {
  workStartHour: number
  workEndHour: number
  timezone: string
}

export function useCompanySettings() {
  const { user } = useAuth()
  return useQuery<CompanySettings>({
    queryKey: ["company-settings", user?.companyId],
    queryFn: () => apiGet<CompanySettings>("/api/admin/settings"),
    enabled: !!user,
    staleTime: 300_000,
  })
}

export function useUpdateCompanySettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: Partial<CompanySettings>) =>
      apiPatch<void>("/api/admin/settings", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["company-settings", user?.companyId] })
    },
  })
}
