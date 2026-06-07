import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/api"

export interface RegionRow { id: string; name: string; country?: string }

export function useRegions() {
  const { user } = useAuth()
  return useQuery<RegionRow[]>({
    queryKey: ["regions", user?.companyId],
    queryFn: () => apiGet<RegionRow[]>("/api/regions"),
    enabled: !!user,
  })
}

export function useCreateRegion() {
  const queryClient = useQueryClient(); const { user } = useAuth()
  return useMutation({ mutationFn: (d: Omit<RegionRow,"id">) => apiPost<{id:string}>("/api/regions",d),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["regions", user?.companyId] }) })
}
export function useUpdateRegion() {
  const queryClient = useQueryClient(); const { user } = useAuth()
  return useMutation({ mutationFn: ({id,...d}: RegionRow) => apiPut<void>(`/api/regions/${id}`,d),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["regions", user?.companyId] }) })
}
export function useDeleteRegion() {
  const queryClient = useQueryClient(); const { user } = useAuth()
  return useMutation({ mutationFn: (id:string) => apiDelete<void>(`/api/regions/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["regions", user?.companyId] }) })
}
