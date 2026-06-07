import { useState } from "react"
import { useRegions, useDeleteRegion } from "@/hooks/use-regions"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import RegionModal from "@/components/admin/region-modal"
import HolidaysManager from "@/components/admin/holidays-manager"
import AllHolidaysTable from "@/components/admin/all-holidays-table"
import HolidayFormModal from "@/components/admin/holiday-form-modal"
import type { RegionRow } from "@/hooks/use-regions"

const CURRENT_YEAR = new Date().getFullYear()
const YEAR_OPTIONS = [CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1]

export default function AdminRegionsPage() {
  const { data: regions = [], isLoading } = useRegions()
  const deleteMutation = useDeleteRegion()
  const [addOpen, setAddOpen] = useState(false)
  const [editingRegion, setEditingRegion] = useState<RegionRow | null>(null)
  const [selectedRegion, setSelectedRegion] = useState<RegionRow | null>(null)
  const [selectedYear, setSelectedYear] = useState(CURRENT_YEAR)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<"all" | "region">("all")
  const [addHolidayOpen, setAddHolidayOpen] = useState(false)

  function handleDeleteRegion(r: RegionRow) {
    if (!window.confirm(`Delete region "${r.name}"? This will fail if users are assigned to it.`)) return
    setDeleteError(null)
    deleteMutation.mutate(r.id, {
      onError: e => setDeleteError((e as Error).message),
    })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#1a1814]">Regions & Holidays</h1>
        <div className="flex gap-2">
          <Button variant="soft" size="sm" onClick={() => setAddHolidayOpen(true)} disabled={regions.length === 0}>+ Add Holiday</Button>
          <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>+ Add Region</Button>
        </div>
      </div>

      {deleteError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">{deleteError}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Regions list */}
        <Card className="p-0 overflow-hidden self-start">
          <div className="px-4 py-3 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900">Regions</h2>
          </div>
          {isLoading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : regions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-gray-400 mb-3">No regions added yet</p>
              <Button variant="soft" size="sm" onClick={() => setAddOpen(true)}>Add first region</Button>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {regions.map(r => (
                <div key={r.id}
                  onClick={() => setSelectedRegion(r)}
                  className={`flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors ${selectedRegion?.id === r.id ? "bg-[var(--accent-tint)]" : ""}`}>
                  <div>
                    <p className={`text-sm font-medium ${selectedRegion?.id === r.id ? "text-[var(--accent-primary)]" : "text-gray-900"}`}>{r.name}</p>
                    {r.country && <p className="text-xs text-gray-400">{r.country}</p>}
                  </div>
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" onClick={() => setEditingRegion(r)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600"
                      onClick={() => handleDeleteRegion(r)}>Delete</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Holidays panel */}
        <Card>
          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-gray-100 rounded-lg p-1 w-fit">
            <button onClick={() => setRightTab("all")}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${rightTab === "all" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
              All Holidays
            </button>
            <button onClick={() => setRightTab("region")}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${rightTab === "region" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
              By Region
            </button>
          </div>

          {rightTab === "all" ? (
            <AllHolidaysTable />
          ) : selectedRegion ? (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900">Public Holidays</h2>
                <select value={selectedYear} onChange={e => setSelectedYear(parseInt(e.target.value))}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]">
                  {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <HolidaysManager regionId={selectedRegion.id} regionName={selectedRegion.name} year={selectedYear} />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-sm text-gray-400">Select a region from the left to manage its holidays</p>
            </div>
          )}
        </Card>
      </div>

      <RegionModal region={null} open={addOpen} onClose={() => setAddOpen(false)} />
      <RegionModal region={editingRegion} open={!!editingRegion} onClose={() => setEditingRegion(null)} />

      {/* Add holiday with region picker */}
      <HolidayFormModal
        holiday={null}
        regionId={selectedRegion?.id ?? ""}
        year={selectedYear}
        open={addHolidayOpen}
        onClose={() => setAddHolidayOpen(false)}
        regions={regions.map(r => ({ id: r.id, name: r.name }))}
      />
    </div>
  )
}
