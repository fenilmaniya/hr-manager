import { useState, useEffect } from "react"
import Modal from "@/components/ui/modal"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import { useCreateHoliday, useUpdateHoliday } from "@/hooks/use-holidays"
import type { HolidayRow } from "@/hooks/use-holidays"

interface RegionOption { id: string; name: string }

interface Props {
  holiday: HolidayRow | null
  regionId: string
  year: number
  open: boolean
  onClose: () => void
  regions?: RegionOption[]   // when provided, a region picker is shown for new holidays
}

export default function HolidayFormModal({ holiday, regionId, year, open, onClose, regions }: Props) {
  const create = useCreateHoliday()
  const update = useUpdateHoliday()
  const [name, setName] = useState("")
  const [date, setDate] = useState("")
  const [selectedRegionId, setSelectedRegionId] = useState(regionId)
  const [error, setError] = useState("")

  const minDate = `${year}-01-01`
  const maxDate = `${year}-12-31`
  const showRegionPicker = !holiday && regions && regions.length > 0

  useEffect(() => {
    if (open) {
      setName(holiday?.name ?? ""); setDate(holiday?.date ?? "")
      setSelectedRegionId(holiday?.regionId ?? regionId)
      setError(""); create.reset(); update.reset()
    }
  }, [open, holiday, regionId])

  const isPending = create.isPending || update.isPending

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError("")
    if (!name.trim() || !date) { setError("Name and date are required"); return }
    const targetRegionId = holiday ? holiday.regionId : selectedRegionId
    if (!targetRegionId) { setError("Please select a region"); return }
    const data = { name: name.trim(), date, regionId: targetRegionId, year }
    if (holiday) {
      update.mutate({ id: holiday.id, ...data }, { onSuccess: onClose, onError: e => setError((e as Error).message) })
    } else {
      create.mutate(data, { onSuccess: onClose, onError: e => setError((e as Error).message) })
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={holiday ? "Edit Holiday" : "Add Holiday"} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        {showRegionPicker && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Region</label>
            <select value={selectedRegionId} onChange={e => setSelectedRegionId(e.target.value)} required
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
              <option value="">Select a region…</option>
              {regions!.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Holiday Name</label>
          <input value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Independence Day"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date ({year})</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} required
            min={minDate} max={maxDate}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="md" className="flex-1" disabled={isPending}>
            {isPending ? <><Spinner size="sm" /> Saving…</> : holiday ? "Save" : "Add Holiday"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
