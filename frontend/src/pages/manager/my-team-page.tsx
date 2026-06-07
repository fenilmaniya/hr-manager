import { useMyTeam } from "@/hooks/use-my-team"
import Avatar from "@/components/ui/avatar"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"

function EmployeeStatusBadge({ status }: { status: "active" | "inactive" }) {
  const styles = status === "active"
    ? "bg-emerald-50 text-emerald-700"
    : "bg-gray-100 text-gray-500"
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${styles}`}>
      {status}
    </span>
  )
}

export default function MyTeamPage() {
  const { data, isLoading } = useMyTeam()
  const members = data?.data ?? []

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">My Team</h1>
        {!isLoading && (
          <p className="text-sm text-gray-500 mt-0.5">{members.length} team member{members.length !== 1 ? "s" : ""}</p>
        )}
      </div>

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : members.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-12">No team members assigned to you yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  {["Employee", "Email", "Department", "Region", "Status"].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {members.map(m => (
                  <tr key={m.id} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar name={m.name} color={m.avatarColor} size="sm" />
                        <span className="font-medium text-gray-900">{m.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{m.email}</td>
                    <td className="px-4 py-3 text-gray-600">{m.departmentName ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 text-gray-600">{m.regionName ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3"><EmployeeStatusBadge status={m.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
