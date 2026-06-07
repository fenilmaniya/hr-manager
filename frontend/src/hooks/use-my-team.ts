import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/contexts/auth-context"
import { apiGet } from "@/lib/api"

export interface TeamMemberRow {
  id: string
  name: string
  email: string
  avatarColor: string
  role: "employee" | "manager" | "admin"
  status: "active" | "inactive"
  departmentName: string | null
  regionName: string | null
}

export function useMyTeam() {
  const { user } = useAuth()
  return useQuery<{ data: TeamMemberRow[] }>({
    queryKey: ["my-team", user?.uid],
    queryFn: () => apiGet("/api/employees/my-team"),
    enabled: !!user,
  })
}
