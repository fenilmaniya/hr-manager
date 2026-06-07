interface AvatarProps {
  name: string
  color: string
  size?: "sm" | "md" | "lg"
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

const sizeMap = { sm: 28, md: 36, lg: 48 }
const fontSizeMap = { sm: "10px", md: "13px", lg: "17px" }

export default function Avatar({ name, color, size = "md" }: AvatarProps) {
  const px = sizeMap[size]
  return (
    <div
      style={{
        width: px,
        height: px,
        backgroundColor: color,
        fontSize: fontSizeMap[size],
        borderRadius: "9999px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontWeight: 600,
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {getInitials(name)}
    </div>
  )
}
