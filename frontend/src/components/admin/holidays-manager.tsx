import { useState } from "react"
import { format, parseISO } from "date-fns"
import { useHolidays, useDeleteHoliday } from "@/hooks/use-holidays"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import HolidayFormModal from "./holiday-form-modal"
import type { HolidayRow } from "@/hooks/use-holidays"

interface Props { regionId: string; regionName: string; year: number }

export default function HolidaysManager({ regionId, regionName, year }: Props) {
  const { data: holidays = [], isLoading } = useHolidays(regionId, year)
  const deleteMutation = useDeleteHoliday()
  const [addOpen, setAddOpen] = useState(false)
  const [editingHoliday, setEditingHoliday] = useState<HolidayRow | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  function handleDelete(h: HolidayRow) {
    if (!window.confirm(`Delete "${h.name}"?`)) return
    setDeleteError(null)
    deleteMutation.mutate({ id: h.id, regionId: h.regionId, year: h.year }, {
      onError: e => setDeleteError((e as Error).message),
    })
  }

  const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date))

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-gray-700">{regionName} — {year}</p>
        <Button variant="soft" size="sm" onClick={() => setAddOpen(true)}>+ Add Holiday</Button>
      </div>

      {deleteError && <p className="text-sm text-red-600 mb-2">{deleteError}</p>}

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">No holidays added for {year}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-xs text-gray-500 uppercase">
              <th className="px-3 py-2 text-left font-medium">Date</th>
              <th className="px-3 py-2 text-left font-medium">Name</th>
              <th className="px-3 py-2 text-left font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sorted.map(h => (
              <tr key={h.id} className="hover:bg-gray-50/50">
                <td className="px-3 py-2.5 text-gray-600 font-mono text-xs">
                  {format(parseISO(h.date), "EEE, MMM d")}
                </td>
                <td className="px-3 py-2.5 font-medium text-gray-900">{h.name}</td>
                <td className="px-3 py-2.5">
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditingHoliday(h)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600"
                      disabled={deleteMutation.isPending}
                      onClick={() => handleDelete(h)}>Delete</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <HolidayFormModal holiday={null} regionId={regionId} year={year} open={addOpen} onClose={() => setAddOpen(false)} />
      <HolidayFormModal holiday={editingHoliday} regionId={regionId} year={year} open={!!editingHoliday} onClose={() => setEditingHoliday(null)} />
    </div>
  )
}
