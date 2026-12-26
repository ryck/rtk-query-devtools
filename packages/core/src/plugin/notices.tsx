import { clsx } from "clsx"
import { CircleAlert, CircleCheck, X } from "lucide-react"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type { RefetchResult } from "../types"
import { describeError } from "./format"
import type { RtkQueryDevtoolsClasses } from "./theme"

export interface Notice {
  tone: "error" | "success"
  title: string
  detail?: string
}

interface ShownNotice extends Notice {
  id: number
}

/** Errors stay long enough to read the detail; confirmations just flash. */
const DURATION_MS: Record<Notice["tone"], number> = {
  error: 8000,
  success: 2500,
}
const MAX_SHOWN = 3

type Notify = (notice: Notice) => void

// A no-op default, so a component rendered outside the panel (a test) can
// still report without a provider.
const NoticesContext = createContext<Notify>(() => {})

/**
 * Reports what the panel's actions did, where it isn't otherwise visible: a
 * refetch that failed (the row only changes once the error lands, and the
 * request may not even be for the row in view), or an action that threw.
 */
export function NoticesProvider({
  classes,
  children,
}: {
  classes: RtkQueryDevtoolsClasses
  children: ReactNode
}) {
  const [notices, setNotices] = useState<ShownNotice[]>([])
  const nextId = useRef(0)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setNotices((shown) => shown.filter((n) => n.id !== id))
  }, [])

  const notify = useCallback<Notify>(
    (notice) => {
      const id = nextId.current++
      // Newest last, nearest the corner; the oldest falls off past the cap.
      setNotices((shown) => [...shown, { ...notice, id }].slice(-MAX_SHOWN))
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), DURATION_MS[notice.tone])
      )
    },
    [dismiss]
  )

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending.values()) clearTimeout(timer)
    }
  }, [])

  return (
    <NoticesContext.Provider value={notify}>
      {children}
      {/* Always mounted, so screen readers have the live region before the
          first notice is added to it. */}
      <div
        aria-live="polite"
        className="rtkq:pointer-events-none rtkq:absolute rtkq:right-2 rtkq:bottom-2 rtkq:z-10 rtkq:flex rtkq:max-w-[min(360px,calc(100%-1rem))] rtkq:flex-col rtkq:gap-1.5"
      >
        {notices.map((notice) => (
          <NoticeView
            key={notice.id}
            classes={classes}
            notice={notice}
            onDismiss={() => dismiss(notice.id)}
          />
        ))}
      </div>
    </NoticesContext.Provider>
  )
}

function NoticeView({
  classes,
  notice,
  onDismiss,
}: {
  classes: RtkQueryDevtoolsClasses
  notice: Notice
  onDismiss: () => void
}) {
  const Icon = notice.tone === "error" ? CircleAlert : CircleCheck
  return (
    <div
      role={notice.tone === "error" ? "alert" : "status"}
      className={clsx(
        "rtkq:pointer-events-auto rtkq:flex rtkq:items-start rtkq:gap-2 rtkq:rounded-md rtkq:border rtkq:px-2.5 rtkq:py-2 rtkq:text-xs",
        classes.notice,
        notice.tone === "error" ? classes.dangerBorder : classes.border
      )}
    >
      <Icon
        size={14}
        aria-hidden="true"
        className={clsx(
          "rtkq:mt-px rtkq:shrink-0",
          notice.tone === "error" ? classes.danger : classes.status.fresh.icon
        )}
      />
      <div className="rtkq:min-w-0 rtkq:flex-1">
        <div className={clsx("rtkq:font-semibold", classes.textPrimary)}>
          {notice.title}
        </div>
        {notice.detail && (
          <div
            className={clsx(
              "rtkq:mt-0.5 rtkq:font-mono rtkq:break-words",
              classes.textSecondary
            )}
          >
            {notice.detail}
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={onDismiss}
        className={clsx(
          "rtkq:shrink-0 rtkq:cursor-pointer rtkq:border-0 rtkq:bg-transparent rtkq:p-0",
          classes.textMuted
        )}
      >
        <X size={12} />
      </button>
    </div>
  )
}

export function useNotify(): Notify {
  return useContext(NoticesContext)
}

/**
 * Runs the panel's actions so a failure is never silent: `run` reports one
 * that throws, and `reportRequest` waits on a request one started and
 * reports it if it fails.
 */
export function useActionReporter() {
  const notify = useNotify()
  return useMemo(
    () => ({
      run<T>(label: string, action: () => T): T | undefined {
        try {
          return action()
        } catch (error) {
          notify({
            tone: "error",
            title: `${label} failed`,
            detail: describeError(error),
          })
          return undefined
        }
      },
      reportRequest(label: string, result: RefetchResult | undefined) {
        if (!result) return
        if (!result.ok) {
          notify({
            tone: "error",
            title: `${label} failed`,
            detail: "Pass `apis: [api]` to createRtkQueryDevtools() first.",
          })
          return
        }
        void result.settled.then((outcome) => {
          if (outcome.ok) return
          notify({
            tone: "error",
            title: `${label} failed`,
            detail: describeError(outcome.error),
          })
        })
      },
      notify,
    }),
    [notify]
  )
}
