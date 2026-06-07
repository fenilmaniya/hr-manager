import { Link } from "react-router-dom"
import { ReactNode } from "react"

export interface Column {
  key: string
  label: string
  className?: string
}

interface DataTableProps {
  columns: Column[]
  data: Record<string, unknown>[]
  renderCell?: (key: string, row: Record<string, unknown>) => ReactNode
  page: number
  totalCount: number
  pageSize?: number
  buildPageUrl: (page: number) => string
}

export default function DataTable({
  columns,
  data,
  renderCell,
  page,
  totalCount,
  pageSize = 20,
  buildPageUrl,
}: DataTableProps) {
  const totalPages = Math.ceil(totalCount / pageSize)
  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, totalCount)

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 text-left font-medium ${col.className ?? ""}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-10 text-center text-sm text-gray-400"
                >
                  No records found
                </td>
              </tr>
            ) : (
              data.map((row, i) => (
                <tr key={i} className="hover:bg-gray-50/50 transition-colors">
                  {columns.map((col) => (
                    <td key={col.key} className={`px-4 py-3 ${col.className ?? ""}`}>
                      {renderCell
                        ? renderCell(col.key, row)
                        : String(row[col.key] ?? "")}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalCount > pageSize && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-sm text-gray-500">
          <span>
            Showing {start}–{end} of {totalCount}
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link
                to={buildPageUrl(page - 1)}
                className="px-3 py-1 rounded border border-gray-200 hover:bg-gray-50"
              >
                ← Prev
              </Link>
            ) : (
              <span className="px-3 py-1 rounded border border-gray-100 text-gray-300 cursor-not-allowed">
                ← Prev
              </span>
            )}
            {page < totalPages ? (
              <Link
                to={buildPageUrl(page + 1)}
                className="px-3 py-1 rounded border border-gray-200 hover:bg-gray-50"
              >
                Next →
              </Link>
            ) : (
              <span className="px-3 py-1 rounded border border-gray-100 text-gray-300 cursor-not-allowed">
                Next →
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
