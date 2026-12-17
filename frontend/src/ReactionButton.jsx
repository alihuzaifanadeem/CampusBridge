import { useEffect, useRef, useState } from 'react'
import { ThumbsUp } from 'lucide-react'

const reactions = [
  { id: 'like', label: 'Like', emoji: '👍' },
  { id: 'celebrate', label: 'Celebrate', emoji: '👏' },
  { id: 'support', label: 'Support', emoji: '🫶' },
  { id: 'love', label: 'Love', emoji: '❤️' },
  { id: 'insightful', label: 'Insightful', emoji: '💡' },
  { id: 'funny', label: 'Funny', emoji: '😄' },
]

export default function ReactionButton({ post, onReact }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [burst, setBurst] = useState(null)
  const closeTimer = useRef(null)
  const current = reactions.find(item => item.id === post.reaction) || null

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  const openPicker = () => { window.clearTimeout(closeTimer.current); setOpen(true) }
  const closePicker = () => { closeTimer.current = window.setTimeout(() => setOpen(false), 150) }
  const choose = async reaction => {
    if (busy) return
    window.clearTimeout(closeTimer.current)
    setOpen(false)
    setBusy(true)
    const saved = await onReact(post.id, reaction)
    setBusy(false)
    if (saved && reaction) setBurst({ ...reactions.find(item => item.id === reaction), token: Date.now() })
  }

  return <span className="post-reaction-control" onMouseEnter={openPicker} onMouseLeave={closePicker} onFocus={openPicker} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closePicker() }} onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}>
    {open && <span className="post-reaction-picker" role="group" aria-label="Choose a reaction">{reactions.map(item => <button key={item.id} type="button" className={`post-reaction-choice post-reaction-${item.id}`} aria-label={`React with ${item.label}`} title={item.label} disabled={busy} onClick={() => choose(item.id)}><span aria-hidden="true">{item.emoji}</span></button>)}</span>}
    <button type="button" className={`post-reaction-main ${current ? `post-reaction-selected post-reaction-text-${current.id}` : ''}`} aria-label={current ? `${current.label} reaction. Click to remove.` : 'Like post'} aria-pressed={Boolean(current)} disabled={busy} onClick={() => choose(current ? null : 'like')}><span className="post-reaction-current" key={current?.id || 'none'} aria-hidden="true">{current ? current.emoji : <ThumbsUp size={16} />}</span>{post.like_count || 0}</button>
    {burst && <span className="post-reaction-burst" key={burst.token} aria-hidden="true" onAnimationEnd={() => setBurst(null)}>{burst.emoji}</span>}
  </span>
}
