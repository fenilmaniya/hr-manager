import { useSearchParams } from "react-router-dom"
import { useTeamBalances } from "@/hooks/use-team-balances"
import Avatar from "@/components/ui/avatar"
import Button from "@/components/ui/button"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3001"

function balanceColor(val: number | null): string {
  if (val === null) return "text-gray-600"
  if (val === 0) return "text-red-600 font-semibold"
  if (val <= 2) return "text-orange-500 font-medium"
  return "text-gray-900"
}

export default function TeamBalancesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()))
  const search = searchParams.get("search") || ""
  const page = parseInt(searchParams.get("page") || "1")

  const { data, isLoading } = useTeamBalances({ search, year, page })
  const rows = data?.data ?? []
  const total = data?.totalCount ?? 0
  const totalPages = Math.ceil(total / 20)

  function setFilter(key: string, val: string) {
    const p = new URLSearchParams(searchParams)
    p.set(key, val); p.set("page", "1")
    setSearchParams(p)
  }

  const exportUrl = `${API_BASE}/api/leave-balances/team/export?year=${year}`

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-[#1a1814]">Team Balances</h1>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <input value={search} onChange={e => setFilter("search", e.target.value)}
            placeholder="Search employee…"
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] bg-white w-48" />
          <select value={year} onChange={e => setFilter("year", e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
            {[new Date().getFullYear(), new Date().getFullYear() - 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <a href={exportUrl} download>
          <Button variant="soft" size="sm">⬇ Export CSV</Button>
        </a>
      </div>

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : rows.length === 0 ? (
          <p className="text-center text-gray-400 text-sm py-12">No data found</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    {["Employee","Annual Remaining","Sick Remaining","Total Taken"].map(h => (
                      <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map(r => (
                    <tr key={r.userId} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={r.userName} color={r.avatarColor} size="sm" />
                          <span className="font-medium text-gray-900">{r.userName}</span>
                        </div>
                      </td>
                      <td className={`px-4 py-3 ${balanceColor(r.annualRemaining)}`}>
                        {r.annualRemaining !== null ? `${r.annualRemaining} / ${r.annualEntitled}` : "—"}
                      </td>
                      <td className={`px-4 py-3 ${balanceColor(r.sickRemaining)}`}>
                        {r.sickRemaining !== null ? `${r.sickRemaining} / ${r.sickEntitled}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{r.totalTaken}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  {page > 1 && <Button variant="ghost" size="sm" onClick={() => setFilter("page", String(page - 1))}>← Prev</Button>}
                  {page < totalPages && <Button variant="ghost" size="sm" onClick={() => setFilter("page", String(page + 1))}>Next →</Button>}
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  )
}
