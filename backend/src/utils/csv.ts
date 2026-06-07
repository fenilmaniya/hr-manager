export function arrayToCSV(headers: string[], rows: string[][]): string {
  const escape = (value: string): string => {
    if (value.includes(",") || value.includes('"') || value.includes("\n") || value.includes("\r")) {
      return `"${value.replace(/"/g, '""')}"`
    }
    return value
  }

  const lines: string[] = [
    headers.map(escape).join(","),
    ...rows.map((row) => row.map(escape).join(",")),
  ]

  return lines.join("\r\n")
}
