import { useState, useEffect } from "react"
import Modal from "@/components/ui/modal"
import Button from "@/components/ui/button"
import Toggle from "@/components/ui/toggle"
import Spinner from "@/components/ui/spinner"
import { useCreateLeaveType, useUpdateLeaveType } from "@/hooks/use-leave-types"
import type { LeaveTypeRow } from "@/hooks/use-leave-types"

const COLOR_OPTIONS = [
  "#3B82F6","#6366F1","#EC4899","#F59E0B","#10B981",
  "#EF4444","#8B5CF6","#14B8A6","#6B7280","#F97316",
]

interface Props {
  leaveType: LeaveTypeRow | null
  open: boolean
  onClose: () => void
}

export default function LeaveTypeModal({ leaveType, open, onClose }: Props) {
  const create = useCreateLeaveType()
  const update = useUpdateLeaveType()
  const isEdit = !!leaveType

  const [name, setName] = useState("")
  const [defaultDays, setDefaultDays] = useState("")
  const [color, setColor] = useState(COLOR_OPTIONS[0])
  const [error, setError] = useState("")

  useEffect(() => {
    if (open) {
      setName(leaveType?.name ?? "")
      setDefaultDays(leaveType?.defaultDays !== null && leaveType?.defaultDays !== undefined ? String(leaveType.defaultDays) : "")
      setColor(leaveType?.color ?? COLOR_OPTIONS[0])
      setError("")
      create.reset()
      update.reset()
    }
  }, [open, leaveType])

  const isPending = create.isPending || update.isPending

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!name.trim()) { setError("Name is required"); return }

    const parsedDays = defaultDays.trim() === "" || defaultDays === "0" ? null : parseInt(defaultDays)
    const data = { name: name.trim(), defaultDays: parsedDays, color }

    if (isEdit) {
      update.mutate({ id: leaveType!.id, ...data }, {
        onSuccess: () => onClose(),
        onError: (e) => setError((e as Error).message),
      })
    } else {
      create.mutate(data, {
        onSuccess: () => onClose(),
        onError: (e) => setError((e as Error).message),
      })
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? "Edit Leave Type" : "Add Leave Type"} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
          <input value={name} onChange={e => setName(e.target.value)} required
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            placeholder="e.g. Annual Leave" />
        </div>

        {/* Quota */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Leave Quota (days) <span className="text-gray-400 font-normal">— leave blank for unlimited</span>
          </label>
          <input type="number" min="1" value={defaultDays} onChange={e => setDefaultDays(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            placeholder="e.g. 20 (blank = unlimited)" />
        </div>

        {/* Color */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Color</label>
          <div className="flex flex-wrap gap-2">
            {COLOR_OPTIONS.map(c => (
              <button key={c} type="button" onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? "ring-2 ring-offset-2 ring-gray-400 scale-110" : "hover:scale-105"}`}
                style={{ backgroundColor: c }} />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="w-4 h-4 rounded-full" style={{ backgroundColor: color }} />
            <span className="text-xs text-gray-500">{color}</span>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        {isEdit && (
          <p className="text-xs text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
            Editing a leave type does not change existing balances.
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="md" className="flex-1" disabled={isPending}>
            {isPending ? <><Spinner size="sm" /> Saving…</> : isEdit ? "Save Changes" : "Create"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
