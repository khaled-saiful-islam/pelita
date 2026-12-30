import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MessageActions } from './MessageActions'

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand')

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', {
    value,
    configurable: true,
  })
}

function setExecCommand(value: unknown) {
  Object.defineProperty(document, 'execCommand', {
    value,
    configurable: true,
  })
}

function renderActions(content = '**Hello** markdown') {
  return render(
    <MessageActions
      content={content}
      rating={null}
      canRegenerate={false}
      onRate={vi.fn()}
      onRegenerate={vi.fn()}
    />,
  )
}

function deferred() {
  let resolve: () => void = () => {}
  let reject: (reason?: unknown) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = () => res()
    reject = rej
  })
  return { promise, resolve, reject }
}

async function clickCopy(label = 'Copy') {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: label }))
    await vi.advanceTimersByTimeAsync(0)
  })
}

afterEach(() => {
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  } else {
    delete (navigator as { clipboard?: Clipboard }).clipboard
  }
  if (originalExecCommand) {
    Object.defineProperty(document, 'execCommand', originalExecCommand)
  } else {
    delete (document as { execCommand?: Document['execCommand'] }).execCommand
  }
  vi.useRealTimers()
})

describe('MessageActions copy', () => {
  it('copies raw markdown with the Clipboard API when available', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    const execCommand = vi.fn().mockReturnValue(true)
    setClipboard({ writeText })
    setExecCommand(execCommand)

    renderActions('**Hello** markdown')
    await clickCopy()

    expect(writeText).toHaveBeenCalledWith('**Hello** markdown')
    expect(execCommand).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Copied' })).toHaveAttribute('aria-pressed', 'true')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600)
    })
    expect(screen.getByRole('button', { name: 'Copy' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('falls back to execCommand when navigator.clipboard is unavailable', async () => {
    vi.useFakeTimers()
    setClipboard(undefined)

    let copiedText = ''
    let selectionRange: [number, number] | null = null
    const execCommand = vi.fn((command: string) => {
      const active = document.activeElement
      if (command === 'copy' && active instanceof HTMLTextAreaElement) {
        copiedText = active.value
        selectionRange = [active.selectionStart, active.selectionEnd]
        return true
      }
      return false
    })
    setExecCommand(execCommand)

    renderActions('**Plain HTTP** answer')
    const button = screen.getByRole('button', { name: 'Copy' })
    button.focus()
    await act(async () => {
      fireEvent.click(button)
      // Must run synchronously inside the click handler to keep transient user activation.
      expect(execCommand).toHaveBeenCalledWith('copy')
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(copiedText).toBe('**Plain HTTP** answer')
    expect(selectionRange).toEqual([0, '**Plain HTTP** answer'.length])
    expect(document.querySelector('textarea')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copied' })).toHaveFocus()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600)
    })
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
  })

  it('restores an existing DOM selection range after fallback copy', async () => {
    vi.useFakeTimers()
    setClipboard(undefined)
    setExecCommand(vi.fn().mockReturnValue(true))

    const sample = document.createElement('p')
    sample.textContent = 'Select me'
    document.body.appendChild(sample)
    const selection = document.getSelection()
    if (!selection) {
      sample.remove()
      throw new Error('expected document.getSelection() to be available')
    }

    try {
      const range = document.createRange()
      range.selectNodeContents(sample)
      selection.removeAllRanges()
      selection.addRange(range)

      renderActions('**Markdown**')
      await clickCopy()

      expect(selection.rangeCount).toBe(1)
      expect(selection.getRangeAt(0).toString()).toBe('Select me')
    } finally {
      selection.removeAllRanges()
      sample.remove()
    }
  })

  it('falls back to execCommand when the navigator.clipboard getter throws', async () => {
    vi.useFakeTimers()
    Object.defineProperty(navigator, 'clipboard', {
      get() {
        throw new DOMException('Blocked', 'SecurityError')
      },
      configurable: true,
    })
    const execCommand = vi.fn().mockReturnValue(true)
    setExecCommand(execCommand)

    renderActions('**Restricted**')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      expect(execCommand).toHaveBeenCalledWith('copy')
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an inline error when navigator.clipboard is unavailable and execCommand returns false', async () => {
    vi.useFakeTimers()
    setClipboard(undefined)
    setExecCommand(vi.fn().mockReturnValue(false))

    renderActions()
    await clickCopy()

    const button = screen.getByRole('button', { name: 'Could not copy' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button.parentElement).toHaveClass('opacity-100')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not copy automatically — select the text and copy it.',
    )
    expect(document.querySelector('textarea')).toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000)
    })
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('falls back to execCommand when writeText rejects', async () => {
    vi.useFakeTimers()
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) })
    const execCommand = vi.fn().mockReturnValue(true)
    setExecCommand(execCommand)

    renderActions()
    await clickCopy()

    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an inline error and removes the textarea when both writeText and execCommand fail', async () => {
    vi.useFakeTimers()
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) })
    setExecCommand(
      vi.fn(() => {
        throw new Error('blocked')
      }),
    )

    renderActions()
    await clickCopy()

    expect(screen.getByRole('button', { name: 'Could not copy' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not copy automatically — select the text and copy it.',
    )
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('shows an inline error when navigator.clipboard is missing and execCommand is absent', async () => {
    vi.useFakeTimers()
    setClipboard(undefined)
    setExecCommand(undefined)

    renderActions()
    await clickCopy()

    expect(screen.getByRole('button', { name: 'Could not copy' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('resets the pending timer on repeated clicks and cleans up on unmount', async () => {
    vi.useFakeTimers()
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) })

    const { unmount } = renderActions()
    await clickCopy()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    await clickCopy('Copied')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600)
    })
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()

    await clickCopy()
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
  })

  it('ignores a stale copy attempt when a newer click settles first', async () => {
    vi.useFakeTimers()
    const first = deferred()
    const second = deferred()
    const writeText = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    setClipboard({ writeText })
    setExecCommand(undefined)

    renderActions()
    const button = screen.getByRole('button', { name: 'Copy' })
    act(() => {
      fireEvent.click(button)
      fireEvent.click(button)
    })

    await act(async () => {
      second.resolve()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    await act(async () => {
      first.reject(new Error('late failure'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('skips state updates and timers when unmounted while writeText is pending', async () => {
    vi.useFakeTimers()
    const pending = deferred()
    setClipboard({ writeText: vi.fn().mockReturnValue(pending.promise) })

    const { unmount } = renderActions()
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    })
    unmount()

    await act(async () => {
      pending.resolve()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(vi.getTimerCount()).toBe(0)
  })
})
