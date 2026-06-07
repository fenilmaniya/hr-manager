type Status = "pending" | "approved" | "rejected" | "cancelled"

const styles: Record<Status, { bg: string; text: string }> = {
  pending:   { bg: "#FEF9C3", text: "#854D0E" },
  approved:  { bg: "#DCFCE7", text: "#166534" },
  rejected:  { bg: "#FEE2E2", text: "#991B1B" },
  cancelled: { bg: "#F3F4F6", text: "#374151" },
}

export default function StatusBadge({ status }: { status: Status }) {
  const { bg, text } = styles[status] ?? styles.cancelled
  return (
    <span
      style={{ backgroundColor: bg, color: text }}
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
    >
      {status}
    </span>
  )
}
