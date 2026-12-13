"use client"

import {
  Fragment,
  useLayoutEffect,
  useRef,
  type Key,
  type ReactNode,
} from "react"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ScrollArea,
  ScrollBar,
} from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

export type DataTableColumn<T> = {
  id: string
  header: ReactNode
  cell: (row: T, index: number) => ReactNode
  hidden?: boolean
  headerClassName?: string
  cellClassName?: string | ((row: T, index: number) => string | undefined)
}

export type DataTableProps<T> = {
  columns: DataTableColumn<T>[]
  data: T[]
  getRowKey: (row: T, index: number) => Key
  loading?: boolean
  loadingContent?: ReactNode
  emptyContent?: ReactNode
  className?: string
  containerClassName?: string
  tableClassName?: string
  headerClassName?: string
  showHeader?: boolean
  /** Keep the header outside the body's vertical scroll area. */
  fixedHeader?: boolean
  rowClassName?: string | ((row: T, index: number) => string | undefined)
  isRowSelected?: (row: T, index: number) => boolean
  renderExpandedContent?: (row: T, index: number) => ReactNode
  expandedRowClassName?:
    | string
    | ((row: T, index: number) => string | undefined)
  expandedCellClassName?:
    | string
    | ((row: T, index: number) => string | undefined)
  emptyCellClassName?: string
  loadingCellClassName?: string
  onRowClick?: (row: T, index: number) => void
}

/**
 * A presentation-only table for consistent list states and column rendering.
 * Data fetching, pagination, selection controls, and business actions stay with
 * the caller and can be composed through column headers and cells.
 */
export function DataTable<T>({
  columns,
  data,
  getRowKey,
  loading = false,
  loadingContent,
  emptyContent,
  className,
  containerClassName,
  tableClassName,
  headerClassName,
  showHeader = true,
  fixedHeader = false,
  rowClassName,
  isRowSelected,
  renderExpandedContent,
  expandedRowClassName,
  expandedCellClassName,
  emptyCellClassName,
  loadingCellClassName,
  onRowClick,
}: DataTableProps<T>) {
  const visibleColumns = columns.filter((column) => !column.hidden)
  const columnCount = Math.max(visibleColumns.length, 1)
  const containerRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const separateHeader = fixedHeader && showHeader

  useLayoutEffect(() => {
    if (!separateHeader) return
    const container = containerRef.current
    const header = headerRef.current
    const bodyScroller = container?.querySelector<HTMLDivElement>(
      '[data-slot="scroll-area-viewport"]'
    )
    const bodyTable = bodyScroller?.querySelector("table")
    if (!container || !header || !bodyScroller || !bodyTable) return

    const syncScroll = () => {
      header.scrollLeft = bodyScroller.scrollLeft
    }
    const sync = () => {
      const cells = bodyTable.querySelectorAll("thead th")
      const columns = header.querySelectorAll("col")
      cells.forEach((cell, index) => {
        const column = columns[index]
        if (column)
          column.style.width = `${cell.getBoundingClientRect().width}px`
      })
      const table = header.querySelector("table")
      if (table)
        table.style.width = `${bodyTable.getBoundingClientRect().width}px`
      header.style.marginRight = `${container.clientWidth - bodyScroller.clientWidth}px`
      syncScroll()
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(bodyTable)
    observer.observe(bodyScroller)
    bodyTable
      .querySelectorAll("thead th")
      .forEach((cell) => observer.observe(cell))
    bodyScroller.addEventListener("scroll", syncScroll, { passive: true })
    return () => {
      observer.disconnect()
      bodyScroller.removeEventListener("scroll", syncScroll)
    }
  })

  const bodyTable = (
    <Table className={tableClassName}>
      {showHeader ? (
        <TableHeader
          aria-hidden={separateHeader || undefined}
          inert={separateHeader || undefined}
          className={cn(
            headerClassName,
            separateHeader && "collapse [&_tr]:border-b-0"
          )}
        >
          <TableRow>
            {visibleColumns.map((column) => (
              <TableHead key={column.id} className={column.headerClassName}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
      ) : null}
      <TableBody>
        {loading && data.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={columnCount}
              className={cn(
                "h-32 text-center text-muted-foreground",
                loadingCellClassName
              )}
            >
              {loadingContent}
            </TableCell>
          </TableRow>
        ) : null}
        {!loading && data.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={columnCount}
              className={cn(
                "h-32 text-center text-muted-foreground",
                emptyCellClassName
              )}
            >
              {emptyContent}
            </TableCell>
          </TableRow>
        ) : null}
        {data.map((row, index) => {
          const rowKey = getRowKey(row, index)
          const resolvedRowClassName =
            typeof rowClassName === "function"
              ? rowClassName(row, index)
              : rowClassName
          const resolvedExpandedRowClassName =
            typeof expandedRowClassName === "function"
              ? expandedRowClassName(row, index)
              : expandedRowClassName
          const resolvedExpandedCellClassName =
            typeof expandedCellClassName === "function"
              ? expandedCellClassName(row, index)
              : expandedCellClassName
          const expandedContent = renderExpandedContent?.(row, index)
          const clickable = Boolean(onRowClick)

          return (
            <Fragment key={rowKey}>
              <TableRow
                data-state={
                  isRowSelected?.(row, index) ? "selected" : undefined
                }
                className={cn(
                  clickable &&
                    "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                  resolvedRowClassName
                )}
                tabIndex={clickable ? 0 : undefined}
                onClick={() => onRowClick?.(row, index)}
                onKeyDown={(event) => {
                  if (!onRowClick || event.target !== event.currentTarget)
                    return
                  if (event.key !== "Enter" && event.key !== " ") return
                  event.preventDefault()
                  onRowClick(row, index)
                }}
              >
                {visibleColumns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={
                      typeof column.cellClassName === "function"
                        ? column.cellClassName(row, index)
                        : column.cellClassName
                    }
                  >
                    {column.cell(row, index)}
                  </TableCell>
                ))}
              </TableRow>
              {expandedContent !== undefined && expandedContent !== null ? (
                <TableRow className={resolvedExpandedRowClassName}>
                  <TableCell
                    colSpan={columnCount}
                    className={resolvedExpandedCellClassName}
                  >
                    {expandedContent}
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          )
        })}
      </TableBody>
    </Table>
  )

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div
        ref={containerRef}
        className={cn(
          "min-h-0 flex-1 overflow-hidden",
          containerClassName,
          separateHeader && "flex flex-col overflow-hidden bg-background"
        )}
      >
        {separateHeader ? (
          <div className="shrink-0 border-b bg-background">
            <div ref={headerRef} className="overflow-hidden">
              <table
                className={cn("w-full table-fixed text-sm", tableClassName)}
              >
                <colgroup>
                  {visibleColumns.map((column) => (
                    <col key={column.id} />
                  ))}
                </colgroup>
                <TableHeader
                  className={cn(headerClassName, "[&_tr]:border-b-0")}
                >
                  <TableRow>
                    {visibleColumns.map((column) => (
                      <TableHead
                        key={column.id}
                        className={column.headerClassName}
                      >
                        {column.header}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
              </table>
            </div>
          </div>
        ) : null}
        {separateHeader ? (
          <ScrollArea
            className="min-h-0 flex-1 overflow-hidden pr-(--scrollbar-size) pb-(--scrollbar-size) [&_[data-slot=scroll-area-scrollbar]]:z-40 [&_[data-slot=table-container]]:overflow-visible"
            type="hover"
          >
            {bodyTable}
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        ) : (
          bodyTable
        )}
      </div>
    </div>
  )
}
