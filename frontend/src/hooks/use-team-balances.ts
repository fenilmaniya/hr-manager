import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet } from "@/lib/api"

export interface TeamBalanceRow {
  userId: string
  userName: string
  avatarColor: string
  annualRemaining: number | null
  annualEntitled: number | null
  sickRemaining: number | null
  sickEntitled: number | null
  totalTaken: number
}

export function useTeamBalances(filters: { search?: string; year?: number; page?: number } = {}) {
  const { user } = useAuth()
  const params = new URLSearchParams()
  if (filters.search) params.set("search", filters.search)
  if (filters.year) params.set("year", String(filters.year))
  if (filters.page) params.set("page", String(filters.page))

  return useQuery<{ data: TeamBalanceRow[]; totalCount: number }>({
    queryKey: ["team-balances", user?.uid, filters],
    queryFn: () => apiGet(`/api/leave-balances/team?${params}`),
    enabled: !!user,
  })
}
