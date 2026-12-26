import { clsx } from "clsx"
import { ArrowDown, ArrowUp, ChevronDown, Search } from "lucide-react"
import type { ComponentType, ReactNode } from "react"
import type { SearchMode, SearchScope } from "../search"
import type { RtkQueryDevtoolsClasses } from "../theme"

export interface SelectOption {
  value: string
  label: string
}

/** `1` ascending, `-1` descending. Multiplied into a tab's comparator. */
export type SortOrder = 1 | -1

export interface ToolbarProps {
  classes: RtkQueryDevtoolsClasses
  search: string
  onSearchChange: (value: string) => void
  searchPlaceholder?: string
  sortOptions?: SelectOption[]
  sortValue?: string
  onSortChange?: (value: string) => void
  sortOrder?: SortOrder
  onSortOrderChange?: (order: SortOrder) => void
  searchMode?: SearchMode
  onSearchModeChange?: (mode: SearchMode) => void
  /** Marks the regex toggle as errored when the pattern doesn't compile. */
  searchInvalid?: boolean
  searchScope?: SearchScope
  onSearchScopeChange?: (scope: SearchScope) => void
  /** What each scope searches, for the toggle's accessible name. */
  searchScopeDescriptions?: Record<SearchScope, string>
  apiOptions?: SelectOption[]
  activeApi?: string
  onApiChange?: (value: string) => void
  actions?: ReactNode
}

const SCOPE_LABELS: Record<SearchScope, string> = {
  key: "Key",
  data: "Data",
  all: "All",
}

const SCOPE_CYCLE: Record<SearchScope, SearchScope> = {
  key: "data",
  data: "all",
  all: "key",
}

export function Toolbar({
  classes,
  search,
  onSearchChange,
  searchPlaceholder,
  sortOptions,
  sortValue,
  onSortChange,
  sortOrder = 1,
  onSortOrderChange,
  searchMode = "fuzzy",
  onSearchModeChange,
  searchInvalid,
  searchScope = "key",
  onSearchScopeChange,
  searchScopeDescriptions,
  apiOptions,
  activeApi,
  onApiChange,
  actions,
}: ToolbarProps) {
  const nextScope = SCOPE_CYCLE[searchScope]
  const scopeDescription = searchScopeDescriptions?.[searchScope]
  return (
    <div
      className={clsx(
        "rtkq:flex rtkq:flex-wrap rtkq:items-center rtkq:gap-2 rtkq:px-3 rtkq:py-2 rtkq:border-b",
        classes.border
      )}
    >
      <div className="rtkq:relative rtkq:min-w-[120px] rtkq:max-w-80 rtkq:flex-1">
        <Search
          size={13}
          className={clsx(
            "rtkq:absolute rtkq:left-2 rtkq:top-1/2 rtkq:-translate-y-1/2 rtkq:pointer-events-none",
            classes.textMuted
          )}
        />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder ?? "Search…"}
          aria-label={scopeDescription ?? searchPlaceholder ?? "Search"}
          className={clsx(
            "rtkq:w-full rtkq:box-border rtkq:py-1 rtkq:pl-6 rtkq:rounded-md rtkq:border rtkq:text-xs rtkq:outline-none",
            onSearchScopeChange
              ? "rtkq:pr-[4.5rem]"
              : onSearchModeChange
                ? "rtkq:pr-8"
                : "rtkq:pr-2",
            classes.surface,
            searchInvalid ? classes.dangerBorder : classes.borderInput,
            classes.textPrimary
          )}
        />
        {onSearchScopeChange && (
          <button
            type="button"
            onClick={() => onSearchScopeChange(nextScope)}
            aria-label={`Search scope: ${SCOPE_LABELS[searchScope]}`}
            title={`${scopeDescription ?? `Searching ${SCOPE_LABELS[searchScope]}`}. Click to search ${SCOPE_LABELS[nextScope].toLowerCase()}.`}
            className={clsx(
              "rtkq:absolute rtkq:top-1/2 rtkq:-translate-y-1/2 rtkq:cursor-pointer rtkq:rounded rtkq:border-0 rtkq:bg-transparent rtkq:px-1 rtkq:text-[10px] rtkq:font-semibold",
              onSearchModeChange ? "rtkq:right-7" : "rtkq:right-1.5",
              searchScope === "key" ? classes.textDimmed : classes.accent
            )}
          >
            {SCOPE_LABELS[searchScope]}
          </button>
        )}
        {onSearchModeChange && (
          <button
            type="button"
            onClick={() =>
              onSearchModeChange(searchMode === "regex" ? "fuzzy" : "regex")
            }
            aria-pressed={searchMode === "regex"}
            aria-label={
              searchInvalid
                ? "Invalid regular expression provided"
                : "Use regular expression search"
            }
            title={
              searchInvalid
                ? "Invalid regular expression, showing everything"
                : searchMode === "regex"
                  ? "Searching by regular expression"
                  : "Search by regular expression"
            }
            className={clsx(
              "rtkq:absolute rtkq:right-1.5 rtkq:top-1/2 rtkq:-translate-y-1/2 rtkq:cursor-pointer rtkq:rounded rtkq:border-0 rtkq:bg-transparent rtkq:px-1 rtkq:font-mono rtkq:text-[10px] rtkq:font-semibold",
              searchInvalid
                ? classes.danger
                : searchMode === "regex"
                  ? classes.accent
                  : classes.textDimmed
            )}
          >
            .*
          </button>
        )}
      </div>

      {apiOptions && apiOptions.length > 1 && onApiChange && (
        <ToolbarSelect
          classes={classes}
          label="API"
          value={activeApi}
          options={apiOptions}
          onChange={onApiChange}
        />
      )}

      {sortOptions && sortOptions.length > 0 && onSortChange && (
        <ToolbarSelect
          classes={classes}
          label="Sort by"
          value={sortValue}
          options={sortOptions}
          onChange={onSortChange}
        />
      )}

      {onSortOrderChange && (
        <button
          type="button"
          onClick={() => onSortOrderChange(sortOrder === 1 ? -1 : 1)}
          aria-pressed={sortOrder === -1}
          aria-label={
            sortOrder === 1 ? "Sort order ascending" : "Sort order descending"
          }
          title={sortOrder === 1 ? "Sorting ascending" : "Sorting descending"}
          className={clsx(
            "rtkq:inline-flex rtkq:cursor-pointer rtkq:items-center rtkq:gap-1.5 rtkq:rounded-md rtkq:border rtkq:bg-transparent rtkq:px-2 rtkq:py-1 rtkq:text-xs",
            classes.borderInput,
            classes.textPrimary
          )}
        >
          {sortOrder === 1 ? "Asc" : "Desc"}
          {/* Trailing and muted, like the selects' chevrons beside it. */}
          {sortOrder === 1 ? (
            <ArrowUp size={12} className={classes.textMuted} />
          ) : (
            <ArrowDown size={12} className={classes.textMuted} />
          )}
        </button>
      )}

      {actions && (
        <div className="rtkq:ml-auto rtkq:flex rtkq:gap-1.5">{actions}</div>
      )}
    </div>
  )
}

export function ToolbarButton({
  classes,
  onClick,
  children,
  icon: Icon,
  variant = "default",
  disabled,
  pressed,
  title,
  iconOnly,
}: {
  classes: RtkQueryDevtoolsClasses
  onClick: () => void
  children: ReactNode
  icon?: ComponentType<{ size?: number; className?: string }>
  variant?: "default" | "danger" | "warning" | "success"
  disabled?: boolean
  /** Renders the button as a toggle, exposing `aria-pressed`. */
  pressed?: boolean
  title?: string
  /**
   * Shows just the icon. `children` stays as screen-reader text, so the
   * button keeps its accessible name, and `title` gives sighted users the
   * same thing on hover.
   */
  iconOnly?: boolean
}) {
  // Only the icon carries the variant's colour (accent/danger/warning/success)
  // — the button's own border and label text always stay neutral, so a row
  // of toolbar buttons reads as one consistent group rather than a mix of
  // differently-outlined pills.
  const iconColorClasses = disabled
    ? classes.textDimmed
    : variant === "danger"
      ? classes.danger
      : variant === "warning"
        ? classes.warning
        : variant === "success"
          ? classes.status.fresh.icon
          : classes.accent
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      title={title}
      className={clsx(
        iconOnly
          ? "rtkq:size-6 rtkq:justify-center"
          : "rtkq:gap-1 rtkq:px-2 rtkq:py-1",
        "rtkq:inline-flex rtkq:items-center rtkq:rounded-md rtkq:border rtkq:bg-transparent rtkq:text-[10px] rtkq:font-semibold rtkq:whitespace-nowrap",
        classes.borderInput,
        disabled
          ? clsx(classes.textDimmed, "rtkq:cursor-not-allowed")
          : clsx(classes.textPrimary, "rtkq:cursor-pointer")
      )}
    >
      {Icon && <Icon size={12} className={iconColorClasses} />}
      {iconOnly ? <span className="rtkq:sr-only">{children}</span> : children}
    </button>
  )
}

/**
 * A native `<select>`, kept for its keyboard and screen-reader behaviour, with
 * the platform's arrow swapped for the same chevron the rest of the panel
 * uses. Native arrows differ per OS and ignore the theme's text colour.
 */
function ToolbarSelect({
  classes,
  label,
  value,
  options,
  onChange,
}: {
  classes: RtkQueryDevtoolsClasses
  label: string
  value: string | undefined
  options: SelectOption[]
  onChange: (value: string) => void
}) {
  return (
    <div className="rtkq:relative rtkq:inline-flex rtkq:shrink-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={clsx(
          "rtkq:cursor-pointer rtkq:appearance-none rtkq:rounded-md rtkq:border rtkq:py-1 rtkq:pr-6 rtkq:pl-2 rtkq:text-xs rtkq:outline-none",
          classes.surface,
          classes.borderInput,
          classes.textPrimary
        )}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={12}
        aria-hidden
        className={clsx(
          "rtkq:pointer-events-none rtkq:absolute rtkq:right-1.5 rtkq:top-1/2 rtkq:-translate-y-1/2",
          classes.textMuted
        )}
      />
    </div>
  )
}
