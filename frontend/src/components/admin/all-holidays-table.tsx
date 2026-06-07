import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { format, parseISO } from "date-fns"
import { useAuth } from "@/contexts/auth-context"
import { apiGet } from "@/lib/api"
import Spinner from "@/components/ui/spinner"

interface HolidayRow { id: string; regionId: string; date: string; name: string; year: number }
interface Region { id: string; name: string; country?: string }

const CURRENT_YEAR = new Date().getFullYear()

export default function AllHolidaysTable() {
  const { user } = useAuth()
  const [year, setYear] = useState(CURRENT_YEAR)

  const { data, isLoading } = useQuery<{ holidays: HolidayRow[]; regions: Region[] }>({
    queryKey: ["holidays-all", user?.companyId, year],
    queryFn: () => apiGet(`/api/holidays/all?year=${year}`),
    enabled: !!user,
  })

  const holidays = data?.holidays ?? []
  const regions = data?.regions ?? []

  // Build map: date -> { regionId -> holidayName }
  const dateMap = new Map<string, Map<string, string>>()
  for (const h of holidays) {
    if (!dateMap.has(h.date)) dateMap.set(h.date, new Map())
    dateMap.get(h.date)!.set(h.regionId, h.name)
  }

  // Sort dates
  const sortedDates = Array.from(dateMap.keys()).sort()

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-gray-900">All Holidays — {year}</h2>
        <select value={year} onChange={e => setYear(parseInt(e.target.value))}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
          {[CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : sortedDates.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No holidays added for {year}. Go to Regions to add holidays.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="px-3 py-2.5 text-left font-medium">Date</th>
                {regions.map(r => (
                  <th key={r.id} className="px-3 py-2.5 text-left font-medium">{r.name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sortedDates.map(date => {
                const regionHolidays = dateMap.get(date)!
                return (
                  <tr key={date} className="hover:bg-gray-50/50">
                    <td className="px-3 py-2.5 text-gray-600 font-mono text-xs whitespace-nowrap">
                      {format(parseISO(date), "EEE, MMM d")}
                    </td>
                    {regions.map(r => {
                      const name = regionHolidays.get(r.id)
                      return (
                        <td key={r.id} className="px-3 py-2.5">
                          {name ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 rounded-full px-2 py-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                              {name}
                            </span>
                          ) : (
                            <span className="text-gray-200">—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
