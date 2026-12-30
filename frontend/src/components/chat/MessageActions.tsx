import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Copy, RefreshCw, ThumbsDown, ThumbsUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Rating } from '@/hooks/useChat'

type CopyState = 'idle' | 'copied' | 'failed'

const COPY_RESET_MS = 1600
const COPY_ERROR_RESET_MS = 4000
const COPY_ERROR_MESSAGE = 'Could not copy automatically — select the text and copy it.'

/**
 * Copy raw text, falling back to `document.execCommand('copy')` when the async
 * Clipboard API is missing (plain http on a non-localhost origin) or refused.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Restricted getter, permission denied, or blocked policy; try fallback.
  }
  return fallbackCopy(text)
}

function fallbackCopy(text: string): boolean {
  if (typeof document.execCommand !== 'function') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('aria-hidden', 'true')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  textarea.style.top = '0'

  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null
  const selection = document.getSelection()
  const previousRanges =
    selection && selection.rangeCount > 0
      ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange())
      : []

  document.body.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, textarea.value.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    if (selection) {
      try {
        selection.removeAllRanges()
        for (const range of previousRanges) selection.addRange(range)
      } catch {
        // A copy listener may have detached or invalidated a saved range.
      }
    }
    if (previousFocus?.isConnected) {
      try {
        previousFocus.focus({ preventScroll: true })
      } catch {
        // Restoring focus is best-effort after clipboard fallback.
      }
    }
  }
}

/**
 * Hover actions under an assistant message.
 *
 * Visible on hover and on keyboard focus — `focus-within` is what keeps them
 * reachable without a mouse, which is easy to lose when actions are hover-only.
 */
export function MessageActions({
  content,
  rating,
  canRegenerate,
  onRate,
  onRegenerate,
}: {
  content: string
  rating: Rating | null
  canRegenerate: boolean
  onRate: (rating: Rating | null, reason?: string) => void
  onRegenerate: () => void
}) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const [askingWhy, setAskingWhy] = useState(false)
  const resetTimer = useRef<number | null>(null)
  const mounted = useRef(true)
  const copyAttempt = useRef(0)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current)
        resetTimer.current = null
      }
    }
  }, [])

  function scheduleReset(delayMs: number) {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => {
      resetTimer.current = null
      setCopyState('idle')
    }, delayMs)
  }

  async function copy() {
    const attempt = ++copyAttempt.current
    const ok = await copyText(content)
    if (!mounted.current || attempt !== copyAttempt.current) return
    setCopyState(ok ? 'copied' : 'failed')
    scheduleReset(ok ? COPY_RESET_MS : COPY_ERROR_RESET_MS)
  }

  function rate(next: Rating) {
    if (rating === next) {
      onRate(null) // Clicking the active thumb clears it.
      setAskingWhy(false)
      return
    }
    onRate(next)
    setAskingWhy(next === 'down')
  }

  const copyLabel =
    copyState === 'copied'
      ? 'Copied'
      : copyState === 'failed'
        ? 'Could not copy'
        : 'Copy'

  return (
    <div className="mt-2">
      <div
        className={cn(
          'reveal-on-hover flex items-center gap-0.5 transition-opacity',
          'opacity-0 group-hover/message:opacity-100 focus-within:opacity-100',
          (rating || copyState !== 'idle') && 'opacity-100',
        )}
      >
        <ActionButton
          label={copyLabel}
          onClick={() => void copy()}
          active={copyState === 'copied'}
          tone={copyState === 'failed' ? 'error' : undefined}
        >
          {copyState === 'copied' ? (
            <Check className="size-3.5" />
          ) : copyState === 'failed' ? (
            <AlertCircle className="size-3.5" />
          ) : (
            <Copy className="size-3.5" />
          )}
        </ActionButton>

        {canRegenerate && (
          <ActionButton label="Regenerate" onClick={onRegenerate}>
            <RefreshCw className="size-3.5" />
          </ActionButton>
        )}

        <ActionButton
          label="Good response"
          onClick={() => rate('up')}
          active={rating === 'up'}
        >
          <ThumbsUp className="size-3.5" />
        </ActionButton>

        <ActionButton
          label="Bad response"
          onClick={() => rate('down')}
          active={rating === 'down'}
        >
          <ThumbsDown className="size-3.5" />
        </ActionButton>
      </div>

      {copyState === 'failed' && (
        <p role="alert" className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-destructive">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden />
          {COPY_ERROR_MESSAGE}
        </p>
      )}

      {askingWhy && (
        <ReasonBox
          onSubmit={(reason) => {
            onRate('down', reason)
            setAskingWhy(false)
          }}
          onDismiss={() => setAskingWhy(false)}
        />
      )}
    </div>
  )
}

function ActionButton({
  label,
  onClick,
  active,
  tone,
  children,
}: {
  label: string
  onClick: () => void
  active?: boolean
  tone?: 'error'
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'grid size-7 place-items-center rounded-md transition-colors',
        active
          ? 'text-primary'
          : tone === 'error'
            ? 'text-destructive hover:bg-hover'
            : 'text-muted-foreground hover:bg-hover hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

/** Optional "what went wrong?" — the reasons are the point, not the counts. */
function ReasonBox({
  onSubmit,
  onDismiss,
}: {
  onSubmit: (reason: string) => void
  onDismiss: () => void
}) {
  const [reason, setReason] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])

  return (
    <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-surface p-2">
      <input
        ref={input}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSubmit(reason)
          if (e.key === 'Escape') onDismiss()
        }}
        placeholder="What was wrong? (optional)"
        aria-label="Reason for the rating"
        maxLength={2000}
        className="min-w-0 flex-1 bg-transparent px-1 text-sm placeholder:text-muted-foreground focus:outline-none"
      />
      <button
        type="button"
        onClick={() => onSubmit(reason)}
        className="rounded px-2 py-1 text-xs font-medium text-primary hover:bg-hover"
      >
        Send
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-hover"
      >
        Skip
      </button>
    </div>
  )
}
