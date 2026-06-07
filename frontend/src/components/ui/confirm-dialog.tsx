import Modal from "./modal"
import Button from "./button"
import Spinner from "./spinner"

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "danger" | "primary"
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-5">
        <p className="text-sm text-gray-600 leading-relaxed">{message}</p>
        <div className="flex gap-3">
          <Button type="button" variant="ghost" size="md" className="flex-1" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button type="button" variant={variant} size="md" className="flex-1" onClick={onConfirm} disabled={loading}>
            {loading ? <><Spinner size="sm" /> Please wait…</> : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
