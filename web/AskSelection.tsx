// Highlight any text in the brief and an "Ask about this" button floats above it; a click puts the quote in the chat box.
import { useEffect, useState, type RefObject } from 'react'
import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Puts text in the chat's input as if typed, so he can add his question and send. */
export function fillChat(text: string) {
  const box = document.querySelector<HTMLTextAreaElement>('#chat textarea')
  if (!box) return
  // shortcut: CopilotChat keeps its input state private, so set the value the way typing does and let React's onChange pick it up; switch to a prop if CopilotKit adds one
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text)
  box.dispatchEvent(new Event('input', { bubbles: true }))
  box.focus()
  box.setSelectionRange(text.length, text.length)
}

/** The quote and where it sits, as the text that goes in the chat box. */
export function askText(quote: string, section?: string) {
  const q = quote.replace(/\s+/g, ' ').trim()
  return `About "${q.length > 300 ? q.slice(0, 300) + '…' : q}"${section ? ` (${section})` : ''}: `
}

export default function AskSelection({ root, onAsk }: { root: RefObject<HTMLElement | null>; onAsk: () => void }) {
  const [at, setAt] = useState<{ x: number; y: number; text: string; section?: string } | null>(null)

  useEffect(() => {
    const update = () => {
      const sel = document.getSelection()
      const text = sel?.toString().trim() ?? ''
      const node = sel?.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null
      const el = node instanceof Element ? node : node?.parentElement
      if (!text || !el || !root.current?.contains(el)) return setAt(null)
      const r = sel!.getRangeAt(0).getBoundingClientRect()
      const section = el.closest('section')?.querySelector('h2, h3')?.textContent?.trim()
      setAt({ x: r.left + r.width / 2, y: r.top, text, section })
    }
    const hide = () => setAt(null)
    document.addEventListener('selectionchange', update)
    root.current?.addEventListener('scroll', hide, { passive: true })
    window.addEventListener('scroll', hide, { passive: true })
    const main = root.current
    return () => {
      document.removeEventListener('selectionchange', update)
      main?.removeEventListener('scroll', hide)
      window.removeEventListener('scroll', hide)
    }
  }, [root])

  if (!at) return null
  return (
    <Button
      size="sm"
      className="fixed z-50 -translate-x-1/2 -translate-y-full shadow-lg"
      style={{ left: Math.max(70, Math.min(at.x, window.innerWidth - 70)), top: Math.max(44, at.y - 6) }}
      onMouseDown={(e) => e.preventDefault()} // keep the highlight while clicking
      onClick={() => {
        onAsk()
        // the chat may have just been shown (phone): fill it on the next frame
        requestAnimationFrame(() => fillChat(askText(at.text, at.section)))
        document.getSelection()?.removeAllRanges()
      }}
    >
      <MessageCircle aria-hidden="true" className="size-4" /> Ask about this
    </Button>
  )
}
