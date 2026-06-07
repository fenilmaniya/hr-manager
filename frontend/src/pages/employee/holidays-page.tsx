import { useAuth } from "@/contexts/auth-context"
import { useQuery } from "@tanstack/react-query"
import { apiGet } from "@/lib/api"
import { format, parseISO } from "date-fns"
import Card from "@/components/ui/card"
import Spinner from "@/components/ui/spinner"

interface Holiday { id: string; name: string; date: string; year: number; regionId: string }

export default function HolidaysPage() {
  const { user } = useAuth()
  const year = new Date().getFullYear()

  const { data: holidays = [], isLoading } = useQuery<Holiday[]>({
    queryKey: ["my-holidays", user?.regionId, year],
    queryFn: () => apiGet(`/api/holidays?regionId=${user!.regionId}&year=${year}`),
    enabled: !!user?.regionId,
  })

  const { data: regions = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["regions", user?.companyId],
    queryFn: () => apiGet("/api/regions"),
    enabled: !!user,
  })

  const regionName = regions.find(r => r.id === user?.regionId)?.name

  const today = format(new Date(), "yyyy-MM-dd")
  const upcoming = holidays.filter(h => h.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  const past = holidays.filter(h => h.date < today).sort((a, b) => b.date.localeCompare(a.date))

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[#1a1814]">Public Holidays</h1>
        {regionName && <p className="text-sm text-gray-500 mt-0.5">Holidays for {regionName} region — {year}</p>}
      </div>

      {!user?.regionId ? (
        <Card>
          <p className="text-sm text-gray-500 text-center py-6">No region assigned to your account. Contact your administrator.</p>
        </Card>
      ) : isLoading ? (
        <div className="flex justify-center py-12"><Spinner size="lg" /></div>
      ) : holidays.length === 0 ? (
        <Card>
          <p className="text-sm text-gray-400 text-center py-6">No holidays configured for your region in {year}.</p>
        </Card>
      ) : (
        <>
          {upcoming.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Upcoming</h2>
              <Card className="p-0 overflow-hidden">
                <ul className="divide-y divide-gray-100">
                  {upcoming.map(h => {
                    const isToday = h.date === today
                    return (
                      <li key={h.id} className={`flex items-center gap-4 px-5 py-3.5 ${isToday ? "bg-[var(--accent-tint)]" : ""}`}>
                        <div className={`w-10 h-10 rounded-lg flex flex-col items-center justify-center shrink-0 ${isToday ? "bg-[var(--accent-primary)] text-white" : "bg-gray-100 text-gray-600"}`}>
                          <span className="text-[10px] font-medium uppercase leading-none">{format(parseISO(h.date), "MMM")}</span>
                          <span className="text-base font-bold leading-tight">{format(parseISO(h.date), "d")}</span>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-900">{h.name}</p>
                          <p className="text-xs text-gray-400">{format(parseISO(h.date), "EEEE, MMMM d, yyyy")}</p>
                        </div>
                        {isToday && <span className="ml-auto text-xs font-medium text-[var(--accent-primary)] bg-white rounded-full px-2 py-0.5 border border-[var(--accent-primary)]">Today</span>}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            </section>
          )}

          {past.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">Past</h2>
              <Card className="p-0 overflow-hidden opacity-60">
                <ul className="divide-y divide-gray-100">
                  {past.map(h => (
                    <li key={h.id} className="flex items-center gap-4 px-5 py-3">
                      <div className="w-10 h-10 rounded-lg bg-gray-100 flex flex-col items-center justify-center shrink-0 text-gray-400">
                        <span className="text-[10px] font-medium uppercase leading-none">{format(parseISO(h.date), "MMM")}</span>
                        <span className="text-base font-bold leading-tight">{format(parseISO(h.date), "d")}</span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-600 line-through">{h.name}</p>
                        <p className="text-xs text-gray-400">{format(parseISO(h.date), "EEEE, MMMM d, yyyy")}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  )
}
