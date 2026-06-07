import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api"

export interface HolidayRow {
  id: string
  regionId: string
  date: string
  name: string
  year: number
}

export function useHolidays(regionId: string | null | undefined, year: number) {
  const { user } = useAuth()
  return useQuery<HolidayRow[]>({
    queryKey: ["holidays", user?.companyId, regionId, year],
    queryFn: () => apiGet<HolidayRow[]>(`/api/holidays?regionId=${regionId}&year=${year}`),
    enabled: !!user && !!regionId,
  })
}

export function useCreateHoliday() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (data: Omit<HolidayRow, "id">) => apiPost<{ id: string }>("/api/holidays", data),
    onSuccess: (_, vars) => queryClient.invalidateQueries({ queryKey: ["holidays", user?.companyId, vars.regionId, vars.year] }),
  })
}

export function useUpdateHoliday() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, ...data }: HolidayRow) => apiPut<void>(`/api/holidays/${id}`, data),
    onSuccess: (_, vars) => queryClient.invalidateQueries({ queryKey: ["holidays", user?.companyId, vars.regionId, vars.year] }),
  })
}

export function useDeleteHoliday() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: ({ id, regionId, year }: { id: string; regionId: string; year: number }) =>
      apiDelete<void>(`/api/holidays/${id}`),
    onSuccess: (_, vars) => queryClient.invalidateQueries({ queryKey: ["holidays", user?.companyId, vars.regionId, vars.year] }),
  })
}
