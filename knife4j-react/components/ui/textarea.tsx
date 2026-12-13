"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type TextareaProps = React.ComponentProps<"textarea"> & {
  showCount?: boolean
  containerClassName?: string
}

function Textarea({
  className,
  value,
  defaultValue,
  maxLength,
  showCount = true,
  containerClassName,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  ...props
}: TextareaProps) {
  const shouldShowCount = showCount && maxLength !== undefined
  const [uncontrolledLength, setUncontrolledLength] = React.useState(
    () => String(defaultValue ?? "").length
  )
  const [compositionLength, setCompositionLength] = React.useState<
    number | null
  >(null)
  const count =
    compositionLength ??
    (value === undefined ? uncontrolledLength : String(value ?? "").length)
  const textarea = (
    <textarea
      data-slot="textarea"
      value={value}
      defaultValue={defaultValue}
      maxLength={maxLength}
      onCompositionStart={(event) => {
        if (shouldShowCount) setCompositionLength(count)
        onCompositionStart?.(event)
      }}
      onCompositionEnd={(event) => {
        if (shouldShowCount) {
          setUncontrolledLength(event.currentTarget.value.length)
          setCompositionLength(null)
        }
        onCompositionEnd?.(event)
      }}
      onChange={
        shouldShowCount
          ? (event) => {
              if (value === undefined) {
                setUncontrolledLength(event.target.value.length)
              }
              onChange?.(event)
            }
          : onChange
      }
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50",
        shouldShowCount && "pb-7",
        className
      )}
      {...props}
    />
  )

  if (!shouldShowCount) return textarea

  return (
    <div className={cn("relative", containerClassName)}>
      {textarea}
      <span className="pointer-events-none absolute right-3 bottom-2 text-xs text-muted-foreground tabular-nums">
        {count}/{maxLength}
      </span>
    </div>
  )
}

export { Textarea }
export type { TextareaProps }
