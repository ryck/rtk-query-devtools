import { clsx } from "clsx"
import type { ReactNode } from "react"
import type { RtkQueryDevtoolsClasses } from "../theme"

export interface EntryRowProps {
  classes: RtkQueryDevtoolsClasses
  statusNode: ReactNode
  /** The api's `reducerPath`, shown as a small fixed-width pill on the right, just before `badges` (e.g. right before a query row's subscriber count). Only passed in "All APIs" mode — with a single api it's redundant. */
  apiLabel?: string
  title: string
  /**
   * Rendered inline right after `title` on the same line (e.g. a cache key,
   * request id, or kind label) rather than stacked on a second line, so a row
   * never grows past a single line no matter how many fields it carries.
   */
  subtitle?: string
  /**
   * Indicators that belong to the entry itself (polling, say), shown right
   * after the subtitle. Kept out of `badges` so that, present or not, they
   * never shift the right-hand columns out of line with the other rows.
   */
  indicators?: ReactNode
  /** Tab-specific indicators (polling pill, subscriber count, "forced", …), rendered before the timestamp/duration columns. */
  badges?: ReactNode
  /**
   * Preformatted (e.g. via `formatTimestamp`), fixed-width column. Passing
   * the same format from every row list keeps this column aligned and
   * reading as "the same kind of data" across Queries/Mutations/Timeline,
   * even though each entry type sources it from a different timestamp field.
   */
  timestamp?: string
  /** Preformatted (e.g. via `formatDuration`), fixed-width column, always the row's rightmost element. */
  duration?: string
  selected: boolean
  /** Set when selecting the row expands its detail beneath it. */
  expanded?: boolean
  onSelect: () => void
}

export function EntryRow({
  classes,
  statusNode,
  apiLabel,
  title,
  subtitle,
  indicators,
  badges,
  timestamp,
  duration,
  selected,
  expanded,
  onSelect,
}: EntryRowProps) {
  return (
    <div
      className={clsx(
        "rtkq:flex rtkq:items-center rtkq:gap-2 rtkq:px-3 rtkq:py-1.5 rtkq:cursor-pointer rtkq:border-b rtkq:box-border rtkq:w-full",
        classes.border,
        selected
          ? classes.surfaceSelected
          : clsx("rtkq:bg-transparent", classes.surfaceHover)
      )}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onSelect()
      }}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
    >
      {statusNode}
      <div className="rtkq:flex rtkq:flex-1 rtkq:min-w-0 rtkq:items-baseline rtkq:gap-1.5">
        <span
          className={clsx(
            "rtkq:shrink-0 rtkq:truncate rtkq:text-xs",
            classes.textPrimary
          )}
        >
          {title}
        </span>
        {subtitle && (
          <span
            className={clsx(
              "rtkq:min-w-0 rtkq:truncate rtkq:font-mono rtkq:text-[10px]",
              classes.textMuted
            )}
          >
            {subtitle}
          </span>
        )}
        {indicators && (
          <span className="rtkq:inline-flex rtkq:shrink-0 rtkq:self-center">
            {indicators}
          </span>
        )}
      </div>
      {apiLabel && (
        <span
          title={apiLabel}
          className={clsx(
            "rtkq:w-20 rtkq:shrink-0 rtkq:truncate rtkq:rounded rtkq:border rtkq:px-1 rtkq:py-0.5 rtkq:text-center rtkq:font-mono rtkq:text-[9px]",
            classes.border,
            classes.textMuted
          )}
        >
          {apiLabel}
        </span>
      )}
      {badges}
      {timestamp !== undefined && (
        <span
          className={clsx(
            // A minimum, not a fixed width: 12-hour locales add " PM", which
            // would otherwise wrap. Every row uses the same format, so the
            // column still lines up.
            "rtkq:min-w-14 rtkq:shrink-0 rtkq:whitespace-nowrap rtkq:text-right rtkq:text-[10px] rtkq:tabular-nums",
            classes.textDimmed
          )}
        >
          {timestamp}
        </span>
      )}
      {duration !== undefined && (
        <span
          className={clsx(
            "rtkq:w-12 rtkq:shrink-0 rtkq:text-right rtkq:text-[10px] rtkq:tabular-nums",
            classes.textMuted
          )}
        >
          {duration}
        </span>
      )}
    </div>
  )
}
