import { format } from "date-fns"

export function countWorkingDays(
  start: Date,
  end: Date,
  holidayDates?: string[],
): number {
  if (start > end) return 0

  const holidaySet = new Set(holidayDates ?? [])
  let count = 0
  const cur = new Date(start)
  cur.setHours(0, 0, 0, 0)

  const finish = new Date(end)
  finish.setHours(0, 0, 0, 0)

  while (cur <= finish) {
    const day = cur.getDay()
    const dateStr = format(cur, "yyyy-MM-dd")
    if (day !== 0 && day !== 6 && !holidaySet.has(dateStr)) count++
    cur.setDate(cur.getDate() + 1)
  }

  return count
}

function isWorkingDay(d: Date, holidaySet: Set<string>): boolean {
  const day = d.getDay()
  return day !== 0 && day !== 6 && !holidaySet.has(format(d, "yyyy-MM-dd"))
}

/**
 * Working-day count that supports half days on the first and/or last day.
 * - Single day + half → 0.5
 * - Multi-day with a half on either boundary → subtract 0.5 per half boundary
 *   (only when that boundary day is an actual working day).
 */
export function computeLeaveDays(
  start: Date,
  end: Date,
  holidayDates?: string[],
  startHalf = false,
  endHalf = false,
): number {
  const holidaySet = new Set(holidayDates ?? [])
  let days = countWorkingDays(start, end, holidayDates)
  if (days === 0) return 0

  const s = new Date(start); s.setHours(0, 0, 0, 0)
  const e = new Date(end); e.setHours(0, 0, 0, 0)

  // Single working day marked as half → 0.5
  if (s.getTime() === e.getTime()) {
    return (startHalf || endHalf) ? 0.5 : days
  }

  if (startHalf && isWorkingDay(s, holidaySet)) days -= 0.5
  if (endHalf && isWorkingDay(e, holidaySet)) days -= 0.5
  return days
}
