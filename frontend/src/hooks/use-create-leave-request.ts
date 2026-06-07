import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiPost } from "@/lib/api"

interface CreateLeaveRequestInput {
  leaveTypeId: string
  startDate: string
  endDate: string
  reason?: string
  startHalf?: boolean
  endHalf?: boolean
  startHalfPeriod?: "first" | "second"
  endHalfPeriod?: "first" | "second"
}

export function useCreateLeaveRequest() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: CreateLeaveRequestInput) =>
      apiPost<{ id: string; totalDays: number }>("/api/leave-requests", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leave-requests", user?.uid] })
      queryClient.invalidateQueries({ queryKey: ["leave-balances", user?.uid] })
    },
  })
}
