type SpinnerSize = "sm" | "md" | "lg"

const sizeClasses: Record<SpinnerSize, string> = {
  sm: "w-4 h-4 border-2",
  md: "w-6 h-6 border-2",
  lg: "w-8 h-8 border-2",
}

export default function Spinner({
  size = "md",
  className = "",
}: {
  size?: SpinnerSize
  className?: string
}) {
  return (
    <div
      className={`rounded-full border-[var(--accent-primary)] border-t-transparent animate-spin ${sizeClasses[size]} ${className}`}
    />
  )
}
