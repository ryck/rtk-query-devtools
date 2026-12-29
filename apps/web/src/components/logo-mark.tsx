import type { SVGProps } from "react"

/**
 * The project mark: the family's rounded frame as a devtools panel, a cache
 * entry picked (the amber dot) beside its data. Same as public/logo.svg, on
 * semantic tokens so it follows the page's theme rather than the OS one.
 */
export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" {...props}>
      <g
        stroke="var(--foreground)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="6" y="10" width="52" height="44" rx="10" />
        <path d="M26 10 V54" />
        <path d="M34 25 H48" />
        <path d="M34 39 H43" />
      </g>
      <circle cx="16" cy="32" r="5" fill="var(--primary)" />
    </svg>
  )
}
