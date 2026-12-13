"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type InputProps = React.ComponentProps<"input"> & {
  showCount?: boolean
  containerClassName?: string
}

function Input({
  className,
  type,
  value,
  defaultValue,
  maxLength,
  showCount = true,
  containerClassName,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  ...props
}: InputProps) {
  const shouldShowCount = showCount && maxLength !== undefined
  const isComposingRef = React.useRef(false)
  const lastCompositionValueRef = React.useRef<string | null>(null)
  const [uncontrolledLength, setUncontrolledLength] = React.useState(
    () => String(defaultValue ?? "").length
  )
  const [compositionLength, setCompositionLength] = React.useState<
    number | null
  >(null)
  const count =
    compositionLength ??
    (value === undefined ? uncontrolledLength : String(value ?? "").length)
  // 不能使用原生 maxLength：它会在输入法候选词上屏前截断组合文本。
  const input = (
    <input
      type={type}
      data-slot="input"
      value={value}
      defaultValue={defaultValue}
      onCompositionStart={(event) => {
        isComposingRef.current = true
        if (shouldShowCount) setCompositionLength(count)
        onCompositionStart?.(event)
      }}
      onCompositionEnd={(event) => {
        isComposingRef.current = false
        const input = event.currentTarget
        const nextValue =
          maxLength === undefined
            ? input.value
            : input.value.slice(0, maxLength)
        const wasTruncated = nextValue !== input.value

        if (wasTruncated) {
          input.value = nextValue
          lastCompositionValueRef.current = nextValue
          onChange?.(event as unknown as React.ChangeEvent<HTMLInputElement>)
        }
        if (shouldShowCount) {
          setUncontrolledLength(nextValue.length)
          setCompositionLength(null)
        }
        onCompositionEnd?.(event)
      }}
      onChange={(event) => {
        const input = event.currentTarget
        if (lastCompositionValueRef.current === input.value) {
          lastCompositionValueRef.current = null
          return
        }

        if (
          !isComposingRef.current &&
          maxLength !== undefined &&
          input.value.length > maxLength
        ) {
          input.value = input.value.slice(0, maxLength)
        }
        if (shouldShowCount && value === undefined) {
          setUncontrolledLength(input.value.length)
        }
        onChange?.(event)
      }}
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50",
        shouldShowCount && "pr-24",
        className
      )}
      {...props}
    />
  )

  if (!shouldShowCount) return input

  return (
    <div className={cn("relative", containerClassName)}>
      {input}
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground tabular-nums">
        {count}/{maxLength}
      </span>
    </div>
  )
}

export { Input }
export type { InputProps }
