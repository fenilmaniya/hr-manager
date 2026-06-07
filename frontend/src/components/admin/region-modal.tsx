import { useState, useEffect } from "react"
import Modal from "@/components/ui/modal"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"
import { useCreateRegion, useUpdateRegion } from "@/hooks/use-regions"
import type { RegionRow } from "@/hooks/use-regions"

interface Props { region: RegionRow | null; open: boolean; onClose: () => void }

export default function RegionModal({ region, open, onClose }: Props) {
  const create = useCreateRegion()
  const update = useUpdateRegion()
  const [name, setName] = useState("")
  const [country, setCountry] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) {
      setName(region?.name ?? ""); setCountry(region?.country ?? "")
      setError(""); create.reset(); update.reset()
    }
  }, [open, region])

  const isPending = create.isPending || update.isPending

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError("")
    if (!name.trim()) { setError("Name is required"); return }
    const data = { name: name.trim(), country: country.trim() || undefined }
    if (region) {
      update.mutate({ id: region.id, ...data }, { onSuccess: onClose, onError: e => setError((e as Error).message) })
    } else {
      create.mutate(data, { onSuccess: onClose, onError: e => setError((e as Error).message) })
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={region ? "Edit Region" : "Add Region"} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Region Name</label>
          <input value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. India"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Country <span className="text-gray-400 font-normal">(optional)</span></label>
          <input value={country} onChange={e => setCountry(e.target.value)} placeholder="e.g. India"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="md" className="flex-1" disabled={isPending}>
            {isPending ? <><Spinner size="sm" /> Saving…</> : region ? "Save" : "Add Region"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
