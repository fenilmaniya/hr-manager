import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet } from "@/lib/api"

export function useHolidayDates(regionId: string | undefined | null, year: number) {
  const { user } = useAuth()
  return useQuery<string[]>({
    queryKey: ["holiday-dates", user?.companyId, regionId, year],
    queryFn: () => apiGet<string[]>(`/api/holidays/dates?regionId=${regionId}&year=${year}`),
    enabled: !!user && !!regionId,
    staleTime: 5 * 60_000,
  })
}
