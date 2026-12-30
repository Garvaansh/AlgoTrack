import { useNow } from '@/hooks/useNow'
import { formatExactTimestamp, formatRelative } from '@/lib/format'
import { Tooltip } from '@/components/ui/primitives'

/**
 * Relative time that refreshes periodically and shows the exact local timestamp
 * with timezone on hover or keyboard focus.
 */
export function RelativeTime({
  iso,
  className
}: {
  iso: string | null | undefined
  className?: string
}): React.JSX.Element {
  const now = useNow()
  const exact = formatExactTimestamp(iso)
  return (
    <Tooltip content={exact} side="top">
      <span className={className}>{formatRelative(iso, now)}</span>
    </Tooltip>
  )
}
