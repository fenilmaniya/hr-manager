import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet } from "@/lib/api"

export interface BalanceRow {
  id: string
  leaveTypeId: string
  leaveTypeName: string
  leaveTypeColor: string
  year: number
  entitledDays: number | null
  usedDays: number
  remainingDays: number | null
}

export function useLeaveBalances(year?: number) {
  const { user } = useAuth()
  const y = year ?? new Date().getFullYear()

  return useQuery<BalanceRow[]>({
    queryKey: ["leave-balances", user?.uid, y],
    queryFn: () => apiGet<BalanceRow[]>(`/api/leave-balances?year=${y}`),
    enabled: !!user,
  })
}
