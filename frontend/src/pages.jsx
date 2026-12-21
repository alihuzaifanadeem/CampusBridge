import AnnualParticipationEditor from './AnnualParticipationEditor'
import AdminUsersPanel from './AdminUsersPanel.jsx'
import ReactionButton from './ReactionButton.jsx'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Activity, ArrowDownUp, ArrowLeft, ArrowRight, BadgeCheck, Bell, Bookmark, BookOpen, BriefcaseBusiness, CalendarDays, Camera, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, Clock3, Copy, Eye, FileText, Filter, FlaskConical, GraduationCap, Heart, Link2, Mail, MapPin, Medal, MessageCircle, MoreHorizontal, Pencil, Plus, RefreshCw, Search, Send, Settings, Share2, ShieldCheck, SlidersHorizontal, Sparkles, ThumbsUp, Trash2, Trophy, UsersRound, Waves, X } from 'lucide-react'
import { request, postJson, postForm, patchJson } from './api.js'
import { demoAccounts, demoEvents } from './demoData.js'
import { Avatar, CampusMark, EventIcon, FacultyIcon, Metric, RoleBadge, SectionTitle, StatusPill, Toast, initials } from './components.jsx'
import { useCampusBridge } from './App.jsx'

const categories = ['Academic Help', 'Faculty Guidance', 'Alumni Insights', 'Research Discussions', 'Final Year Project', 'Career Advice', 'Study Resources']
const profileCoverOptions = [{ theme: 'blue', label: 'Campus blue' }, { theme: 'violet', label: 'Violet' }, { theme: 'teal', label: 'Ocean teal' }, { theme: 'sunset', label: 'Sunset' }]
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const scheduleStartMinutes = 8 * 60 + 30
const scheduleEndMinutes = 18 * 60
const scheduleHourHeight = 48
const scheduleMinutes = value => {
  if (!value) return null
  const normalized = String(value).trim()
  const meridiem = normalized.match(/\s*(AM|PM)$/i)?.[1]?.toUpperCase()
  const clock = normalized.replace(/\s*(AM|PM)$/i, '')
  const match = clock.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  let hours = Number(match[1])
  if (meridiem) hours = (hours % 12) + (meridiem === 'PM' ? 12 : 0)
  return hours * 60 + Number(match[2])
}
const scheduleTimeLabel = value => {
  const minutes = scheduleMinutes(value)
  if (minutes == null) return value || ''
  const hours = Math.floor(minutes / 60)
  return `${String(hours % 12 || 12).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${hours === 24 || (hours > 0 && hours < 12) ? 'AM' : 'PM'}`
}
const preferredSlotLabel = value => {
  const match = String(value || '').match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) at (\d{2}:\d{2})$/)
  return match ? `${match[1]} at ${scheduleTimeLabel(match[2])}` : value || 'Flexible'
}
const requestedSlotPreference = value => {
  const match = String(value || '').trim().match(/^(Flexible|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s*(?:·|at|,)\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?))?/i)
  return {
    day: match && match[1].toLowerCase() !== 'flexible' ? weekdays.find(day => day.toLowerCase() === match[1].toLowerCase()) : null,
    time: match?.[2] ? scheduleMinutes(match[2]) : null,
  }
}
const scheduleBlockTimes = slot => ({ start: slot.start_time || slot.time || '', end: slot.end_time || '' })
const consultationWindows = schedule => {
  const blocks = schedule || []
  const daysOff = new Set(blocks.filter(slot => slot.off).map(slot => slot.day))
  return blocks.filter(slot => slot.kind === 'consultation' && !slot.off && !daysOff.has(slot.day)).map(slot => {
    const start = scheduleMinutes(slot.start_time || slot.time)
    const end = scheduleMinutes(slot.end_time) ?? (start == null ? null : start + 60)
    return { day: slot.day, start, end, label: slot.label || 'Consultation hours' }
  }).filter(slot => slot.start != null && slot.end != null && slot.end - slot.start >= 30)
    .sort((first, second) => weekdays.indexOf(first.day) - weekdays.indexOf(second.day) || first.start - second.start)
}
const facultyApprovalWindows = schedule => {
  if (schedule?.length) return consultationWindows(schedule)
  return weekdays.slice(0, 5).map(day => ({ day, start: scheduleStartMinutes, end: scheduleEndMinutes, label: 'Working day' }))
}
function WeeklySchedule({ schedule = [], onRemove, compact = false }) {
  const events = schedule.map((item, index) => ({ item, index })).filter(event => !event.item.off)
  const timeValues = events.flatMap(({ item }) => {
    const { start, end } = scheduleBlockTimes(item)
    const startMinutes = scheduleMinutes(start)
    const endMinutes = scheduleMinutes(end)
    return [startMinutes, endMinutes ?? (startMinutes == null ? null : startMinutes + 60)].filter(value => value != null)
  })
  const rangeStart = compact && timeValues.length ? Math.max(0, Math.floor((Math.min(...timeValues) - 30) / 30) * 30) : scheduleStartMinutes
  const rangeEnd = compact ? (timeValues.length ? Math.min(24 * 60, Math.ceil((Math.max(...timeValues) + 30) / 30) * 30) : scheduleStartMinutes + 60) : scheduleEndMinutes
  const chartHeight = (rangeEnd - rangeStart) / 60 * scheduleHourHeight
  const hourLabels = [rangeStart, ...Array.from({ length: 24 }, (_, index) => index * 60).filter(value => value > rangeStart && value < rangeEnd), rangeEnd]
  const daysOff = new Set(schedule.filter(item => item.off).map(item => item.day))
  return <div className="week-grid-scroll"><div className="week-grid">
    <div className="week-time-col"><strong>Time</strong><div className="week-time-canvas" style={{ height: `${chartHeight}px` }}>{hourLabels.map((minutes, index) => <span key={`${minutes}-${index}`} style={{ top: `${(minutes - rangeStart) / 60 * scheduleHourHeight}px` }}>{scheduleTimeLabel(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`)}</span>)}</div></div>
    {weekdays.map(weekDay => <div className={`week-day-col${daysOff.has(weekDay) ? ' week-day-off' : ''}`} key={weekDay}><strong>{weekDay}</strong><div className="week-day-canvas" style={{ height: `${chartHeight}px` }}>{daysOff.has(weekDay) && <span className="week-day-off-label">Day off</span>}{events.map(({ item, index }) => item.day === weekDay ? (() => {
      const { start, end } = scheduleBlockTimes(item)
      const startMinutes = scheduleMinutes(start)
      const endMinutes = scheduleMinutes(end)
      const top = startMinutes == null ? 0 : (startMinutes - rangeStart) / 60 * scheduleHourHeight
      const duration = startMinutes != null && endMinutes != null && endMinutes > startMinutes ? endMinutes - startMinutes : 60
      const boundedTop = Math.max(0, Math.min(top, chartHeight - 20))
      const height = Math.max(20, Math.min(duration / 60 * scheduleHourHeight, chartHeight - boundedTop))
      const title = item.course ? `${item.course} · ${item.label}` : item.label
      return <article className={`calendar-block calendar-${item.kind || 'consultation'}${duration <= 45 ? ' calendar-short-block' : ''}`} key={`${item.day}-${index}`} style={{ top: `${boundedTop}px`, height: `${height}px` }} title={`${title} · ${scheduleTimeLabel(start)}${end ? `–${scheduleTimeLabel(end)}` : ''}`}>
        <strong>{title}</strong><small>{scheduleTimeLabel(start)}{end ? ` – ${scheduleTimeLabel(end)}` : ''}</small>{item.room && <small className="calendar-room">{item.room}</small>}{onRemove && <button type="button" onClick={() => onRemove(index)} aria-label={`Remove ${item.label}`}><X size={11} /></button>}
      </article>
    })() : null)}</div></div>)}
  </div></div>
}
const formatDate = value => {
  if (!value) return 'Recently'
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 60) return `${minutes || 1} min ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ago`
  return `${Math.floor(minutes / 1440)} day${minutes >= 2880 ? 's' : ''} ago`
}
const labelRole = role => ({ student: 'Student', faculty: 'Faculty', alumni: 'Alumni', admin: 'Admin', system_admin: 'System admin' }[role] || role)

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="page-heading-action">{action}</div>}</div>
}

function ProfileCover({ className, label, cover = {}, imageUrl, width, height }) {
  const coverImage = imageUrl === undefined ? cover.image_url : imageUrl
  const coverWidth = width ?? cover.width ?? 1600
  const coverHeight = height ?? cover.height ?? 177
  return <div className={`${className} profile-cover-${cover.theme || 'blue'}`} style={{ height: `${coverHeight}px`, '--shared-profile-cover-width': `${coverWidth}px` }}>
    {coverImage ? <img className="shared-profile-cover-image" src={coverImage} alt="" /> : <div className="cover-grid" />}
    <span>{label}</span>
  </div>
}

function SignupRequestsPanel({ isLive, token, notify, onApproved }) {
  const [requests, setRequests] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const loadRequests = async () => {
    if (!isLive) return
    try { setRequests(await request('/admin/account-requests?status=pending', {}, token)) }
    catch (error) { notify(error.message, 'error') }
  }
  useEffect(() => { loadRequests() }, [isLive, token])
  const openRequest = async item => {
    setSelectedId(item.id); setDetail(null)
    try { setDetail(await request(`/admin/account-requests/${item.id}`, {}, token)) }
    catch (error) { notify(error.message, 'error') }
  }
  const reviewRequest = async (item, decision) => {
    setBusyId(item.id)
    try {
      await request(`/admin/account-requests/${item.id}/${decision}`, { method: 'POST' }, token)
      setRequests(current => current.filter(requestItem => requestItem.id !== item.id))
      setSelectedId(null); setDetail(null)
      notify(decision === 'approve' ? `${item.full_name}'s account is approved and ready to sign in.` : `${item.full_name}'s signup request was rejected.`)
      if (decision === 'approve') await onApproved()
    } catch (error) { notify(error.message, 'error') }
    finally { setBusyId(null) }
  }
  const selectedRequest = requests.find(item => item.id === selectedId)
  return <>
    <div className="admin-toolbar"><div><h2>Review signup requests</h2><p>Verify student university cards before approving a new account.</p></div><button className="button button-secondary button-small" onClick={loadRequests} disabled={!isLive}><Activity size={13} />Refresh</button></div>
    {!isLive ? <div className="empty-state">Sign in with a live admin account to review university signup requests.</div> : !requests.length ? <div className="empty-state"><CheckCircle2 size={24} /><strong>No pending signup requests</strong><p>New requests will appear here for review.</p></div> : <div className="signup-review-layout">
      <div className="signup-request-list">{requests.map(item => <button type="button" key={item.id} className={`signup-request-item ${selectedId === item.id ? 'signup-request-selected' : ''}`} onClick={() => openRequest(item)}><strong>{item.full_name}</strong><span>{item.email}</span><small>{labelRole(item.role)} · {item.campus}</small>{item.role === 'student' && <small>Student ID · {item.student_id || 'Not provided'}</small>}<small>{new Date(item.created_at).toLocaleString()}</small></button>)}</div>
      <div className="signup-request-detail">
        {!selectedId && <div className="empty-state">Select a request to review the account details and card images.</div>}
        {selectedId && !detail && <div className="empty-state">Loading request details…</div>}
        {detail && <>
          <div className="signup-detail-heading"><div><h3>{detail.full_name}</h3><p>{detail.email}</p></div><span className="signup-detail-role">{labelRole(detail.role)}</span></div>
          <div className="signup-detail-meta">{detail.role === 'student' && <span>Student ID<strong>{detail.student_id || 'Not provided'}</strong></span>}<span>Campus<strong>{detail.campus}</strong></span><span>Department<strong>{detail.department || 'Not provided'}</strong></span><span>Submitted<strong>{new Date(detail.created_at).toLocaleString()}</strong></span></div>
          <div className="signup-card-images"><div><strong>University card · front</strong>{detail.card_front_image ? <a href={detail.card_front_image} target="_blank" rel="noreferrer"><img src={detail.card_front_image} alt={`${detail.full_name}'s university card front`} /><small>Open full size</small></a> : <p className="muted-small">No front image supplied.</p>}</div><div><strong>University card · back</strong>{detail.card_back_image ? <a href={detail.card_back_image} target="_blank" rel="noreferrer"><img src={detail.card_back_image} alt={`${detail.full_name}'s university card back`} /><small>Open full size</small></a> : <p className="muted-small">No back image supplied.</p>}</div></div>
          <div className="signup-review-actions"><button className="button button-danger-soft" disabled={!selectedRequest || busyId === selectedId} onClick={() => selectedRequest && reviewRequest(selectedRequest, 'reject')}><X size={14} />Reject</button><button className="button button-primary" disabled={!selectedRequest || busyId === selectedId} onClick={() => selectedRequest && reviewRequest(selectedRequest, 'approve')}><Check size={14} />{busyId === selectedId ? 'Reviewing…' : 'Approve account'}</button></div>
        </>}
      </div>
    </div>}
  </>
}

export function LoginPage() {
  const { user, login, notify, toast, clearToast, authReady, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses]
  const location = useLocation()
  const [providers, setProviders] = useState([])
  useEffect(() => { request('/auth/providers', {}, null).then(data => setProviders(data.providers)).catch(() => {}) }, [])
  const [register, setRegister] = useState(false)
  const [registrationMessage, setRegistrationMessage] = useState('')
  const [authError, setAuthError] = useState(() => new URLSearchParams(location.search).get('oauth_error') === 'link_required' ? 'Sign in with your password first, then link your university account in Settings.' : new URLSearchParams(location.search).has('oauth_error') ? 'University sign-in failed. Please try again.' : '')
  const [cardFront, setCardFront] = useState(null)
  const [cardBack, setCardBack] = useState(null)
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'student', campus: 'Main Campus', student_id: '' })
  useEffect(() => { setForm(current => directoryFilters.campuses.includes(current.campus) ? current : { ...current, campus: directoryFilters.campuses[0] || '' }) }, [directoryFilters.campuses])
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const clearAuthFields = () => {
    setForm({ full_name: '', email: '', password: '', role: 'student', campus: directoryFilters.campuses[0] || '', student_id: '' })
    setCardFront(null); setCardBack(null); setShowPassword(false)
  }
  const selectCardImage = (event, setImage) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { notify('Choose a PNG, JPG, or WebP image.', 'error'); event.target.value = ''; return }
    if (file.size > 2 * 1024 * 1024) { notify('Each university card image must be 2 MB or smaller.', 'error'); event.target.value = ''; return }
    setImage(file)
  }
  const submit = async event => {
    event.preventDefault(); setLoading(true)
    try {
      if (register) {
        const payload = new FormData()
        payload.append('full_name', form.full_name.trim())
        payload.append('email', form.email.trim())
        payload.append('password', form.password)
        payload.append('role', form.role)
        payload.append('campus', form.campus)
        payload.append('student_id', form.role === 'student' ? form.student_id.trim() : '')
        payload.append('department', '')
        if (cardFront) payload.append('card_front', cardFront)
        if (cardBack) payload.append('card_back', cardBack)
        const data = await postForm('/auth/register', payload, null)
        setRegistrationMessage(`${data.message || 'Your request was received. You can sign in after university review and admin approval.'} Request submitted for ${form.email.trim()}.`)
        setRegister(false)
        setAuthError('')
        clearAuthFields()
        notify('Signup request received. Your account is waiting for university approval.')
        return
      } else {
        const data = await postJson('/auth/login', { email: form.email, password: form.password, remember }, null)
        clearAuthFields()
        setAuthError('')
        login(data.user, data.access_token)
      }
    } catch (error) {
      if (register) {
        const message = error.message || 'Could not submit your signup request. Please try again.'
        setAuthError(message)
        notify(message, 'error')
      }
      else {
        const message = error.message || 'Could not connect to CampusBridge.'
        setAuthError(message)
        notify(message, 'error')
      }
    } finally { setLoading(false) }
  }
  if (!authReady) return <div className="empty-state">Restoring your session…</div>
  if (user) return <Navigate to={location.state?.from || '/'} replace />
  return <><div className="login-screen">
    <section className="login-story">
      <div className="login-brand"><CampusMark /><strong>CampusBridge</strong></div>
      <div className="login-story-content"><div className="eyebrow eyebrow-light">A connected academic community</div><h1>Welcome to<br />CampusBridge</h1><p className="login-intro">A central place for university collaboration, mentorship, academic discussions, and professional networking.</p>
        <div className="story-points"><div><span><GraduationCap /></span><div><strong>Academic collaboration</strong><p>Connect with students, faculty, and alumni through meaningful discussions.</p></div></div><div><span><UsersRound /></span><div><strong>Faculty mentorship</strong><p>Find professors, request consultations, and get expert guidance.</p></div></div><div><span><BriefcaseBusiness /></span><div><strong>Professional networking</strong><p>Build relationships with graduates and industry professionals.</p></div></div></div>
        <div className="story-metrics"><div><strong>10,000+</strong><span>Students</span></div><div><strong>500+</strong><span>Faculty members</span></div><div><strong>2,000+</strong><span>Alumni</span></div><div><strong>50,000+</strong><span>Discussions</span></div></div>
        <span className="story-orbit orbit-one" /><span className="story-orbit orbit-two" />
      </div><p className="story-footnote">Demo figures from the design mockup</p>
    </section>
    <section className="login-form-side"><div className="login-form-wrap">
      <div className="login-title"><div className="login-mark-mobile"><CampusMark /></div><h2>{register ? 'Create your account' : 'Welcome back'}</h2><p>{register ? 'Join your university community.' : 'Sign in to continue your academic journey.'}</p></div>
      <div className="auth-tabs"><button className={!register ? 'selected' : ''} onClick={() => { setRegister(false); setAuthError('') }}>Sign in</button><button className={register ? 'selected' : ''} onClick={() => { setRegister(true); setRegistrationMessage(''); setAuthError('') }}>Create account</button></div>
      {registrationMessage && <div className="registration-status" role="status"><CheckCircle2 size={18} /><div><strong>Signup request received</strong><p>{registrationMessage}</p></div><button type="button" aria-label="Dismiss message" onClick={() => setRegistrationMessage('')}><X size={15} /></button></div>}
      {authError && <div className="auth-error-message" role="alert"><CircleHelp size={16} /><span>{authError}</span></div>}
      <form onSubmit={submit} onInvalidCapture={() => setAuthError(register ? (form.role === 'student' ? 'Enter your student ID and complete all fields, including both sides of your university card.' : 'Complete all required fields to submit your request.') : 'Enter your university email and password.')} onChangeCapture={() => authError && setAuthError('')} className="auth-form">
        {register && <label>Full name<input required minLength="2" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} placeholder="Your name" /></label>}
        <label>University email address<input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@university.edu" autoComplete="email" /><small>Use your official university email address.</small></label>
        <label>Password<div className="password-field"><input required type={showPassword ? 'text' : 'password'} minLength={register ? 10 : 1} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder={register ? 'At least 10 characters' : 'Enter your password'} autoComplete={register ? 'new-password' : 'current-password'} /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>
        {register && <><label>Your role<select value={form.role} onChange={e => { setForm({ ...form, role: e.target.value }); if (e.target.value !== 'student') { setCardFront(null); setCardBack(null) } }}><option value="student">Student</option><option value="faculty">Faculty</option><option value="alumni">Alumni</option></select></label><label>Campus<select value={form.campus} onChange={e => setForm({ ...form, campus: e.target.value })}>{campuses.filter(item => item !== 'All Campuses').map(item => <option key={item}>{item}</option>)}</select></label>{form.role === 'student' && <><label>Student ID / university roll number<input required maxLength="80" value={form.student_id} onChange={e => setForm({ ...form, student_id: e.target.value })} placeholder="Enter the ID shown on your university card" autoComplete="off" /></label><div className="university-card-fields"><p>Upload both sides of your university card so an admin can verify your student request.</p><label className="university-card-upload">University card · front side<input required type="file" accept="image/png,image/jpeg,image/webp" onChange={event => selectCardImage(event, setCardFront)} /><small>{cardFront?.name || 'PNG, JPG, or WebP · up to 2 MB'}</small></label><label className="university-card-upload">University card · back side<input required type="file" accept="image/png,image/jpeg,image/webp" onChange={event => selectCardImage(event, setCardBack)} /><small>{cardBack?.name || 'PNG, JPG, or WebP · up to 2 MB'}</small></label></div></>}</>}
        {!register && <div className="auth-options"><label className="check-inline"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />Remember me</label><button type="button" className="text-button" onClick={() => notify('Password recovery needs a university email service connection.', 'info')}>Forgot password?</button></div>}
        <button className="button button-primary auth-submit" disabled={loading}>{loading ? 'Please wait…' : register ? 'Create account' : 'Sign in'}<ArrowRight size={16} /></button>
      </form>
      {!register && <>{providers.length > 0 && <><div className="auth-divider"><span>or continue with</span></div><div className="external-auth">{providers.map(provider => <a key={provider} className="button button-secondary" href={`/api/auth/oauth/${provider}/login`}>{provider === 'google' ? 'Google' : 'Microsoft'}</a>)}</div></>}
        <div className="security-note"><ShieldCheck size={18} /><div><strong>Secure academic authentication</strong><p>Passwords are stored as salted hashes. Faculty accounts require verification.</p></div></div>
      </>}
    </div><div className="login-footer">CampusBridge · University collaboration, in one place</div></section>
  </div><Toast toast={toast} onClose={clearToast} /></>
}

function PresentationPreview({ resource }) {
  const url = typeof resource === 'string' ? resource : resource.url
  const name = typeof resource === 'string' ? 'Presentation' : resource.name || 'Presentation'
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setPages(0)
    setPage(1)
    setError(false)
    fetch(`${url}/preview`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('Preview unavailable'); return response.json() })
      .then(data => { if (Number.isInteger(data.pages) && data.pages > 0) setPages(data.pages); else setError(true) })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [url])
  return <section className="presentation-preview" aria-label={`Slides from ${name}`}>
    <div className="presentation-preview-heading"><div><FileText size={18} /><strong>{name}</strong>{!!pages && !error && <span className="presentation-slide-count">{page} / {pages}</span>}</div><a href={url} download={name}>Download presentation</a></div>
    {error ? <div className="presentation-preview-message">Slides could not be displayed. You can still download the presentation.</div> : pages ? <div className="presentation-slide"><img src={`${url}/slides/${page}`} alt={`${name}, slide ${page} of ${pages}`} loading="lazy" onError={() => setError(true)} />{page > 1 && <button className="presentation-slide-previous" type="button" onClick={() => setPage(current => current - 1)} aria-label="Previous slide"><ArrowLeft size={18} /></button>}{page < pages && <button className="presentation-slide-next" type="button" onClick={() => setPage(current => current + 1)} aria-label="Next slide"><ArrowRight size={18} /></button>}</div> : <div className="presentation-preview-message">Preparing slide preview…</div>}
  </section>
}

function PostCard({ post, compact = false }) {
  const { setReaction, recordView, toggleSave, addComment, deletePost, user, notify } = useCampusBridge()
  const [showComments, setShowComments] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showPostMenu, setShowPostMenu] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const postMenuRef = useRef(null)
  const cardRef = useRef(null)
  const [viewerImageIndex, setViewerImageIndex] = useState(null)
  const viewerTriggerRef = useRef(null)
  const viewerModalRef = useRef(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const [comment, setComment] = useState('')
  const shareUrl = new URL('/', window.location.origin)
  shareUrl.searchParams.set('post', post.id)
  const shareLink = shareUrl.toString()
  const shareText = `${post.title} · CampusBridge`
  const authorHref = post.author?.id ? (String(post.author.id) === String(user?.id) ? '/profile' : `/users/${post.author.id}`) : null
  const canDelete = user?.id != null && String(post.author?.id) === String(user.id)
  const isImage = resource => typeof resource === 'object' && resource?.content_type?.startsWith('image/') || /\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(typeof resource === 'string' ? resource : resource?.url || '')
  const images = (post.resources || []).filter(isImage)
  const documents = (post.resources || []).filter(resource => !isImage(resource))
  const isPresentation = resource => /^\/api\/posts\/resources\/[a-f0-9]{32}\.pptx?$/.test(typeof resource === 'string' ? resource : resource?.url || '')
  const presentations = documents.filter(isPresentation)
  const otherDocuments = documents.filter(resource => !isPresentation(resource))
  useEffect(() => {
    if (post.viewed || !cardRef.current) return
    if (!('IntersectionObserver' in window)) { recordView(post.id); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); recordView(post.id) }
    }, { threshold: 0.15 })
    observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [post.id, post.viewed, recordView])
  const closeImageViewer = () => {
    setViewerImageIndex(null)
    requestAnimationFrame(() => viewerTriggerRef.current?.focus())
  }
  useEffect(() => {
    if (!showPostMenu) return
    const onPointerDown = event => { if (!postMenuRef.current?.contains(event.target)) setShowPostMenu(false) }
    const onKeyDown = event => { if (event.key === 'Escape') setShowPostMenu(false) }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown); window.removeEventListener('keydown', onKeyDown) }
  }, [showPostMenu])
  useEffect(() => {
    if (!confirmDelete) return
    const onKeyDown = event => { if (event.key === 'Escape' && !deleting) setConfirmDelete(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmDelete, deleting])
  const submitDelete = async () => {
    if (deleting) return
    setDeleting(true)
    try { await deletePost(post.id) }
    catch { setDeleting(false) }
  }
  useEffect(() => {
    if (viewerImageIndex === null) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = event => {
      if (event.key === 'Escape') closeImageViewer()
      if (event.key === 'Tab') {
        const focusable = Array.from(viewerModalRef.current?.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)') || [])
        if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable[focusable.length - 1]?.focus() }
        else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) { event.preventDefault(); focusable[0]?.focus() }
      }
      if (['INPUT', 'TEXTAREA'].includes(event.target?.tagName)) return
      if (event.key === 'ArrowRight') setViewerImageIndex(index => Math.min(index + 1, images.length - 1))
      if (event.key === 'ArrowLeft') setViewerImageIndex(index => Math.max(index - 1, 0))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown) }
  }, [viewerImageIndex, images.length])
  useEffect(() => {
    if (!showShare) return
    const onKeyDown = event => { if (event.key === 'Escape') setShowShare(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showShare])
  const submitComment = async event => { event.preventDefault(); if (!comment.trim()) return; await addComment(post.id, comment.trim()); setComment('') }
  const copyShareLink = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareLink)
      else {
        const input = document.createElement('textarea')
        input.value = shareLink
        input.style.position = 'fixed'
        input.style.opacity = '0'
        document.body.appendChild(input)
        input.select()
        const copied = document.execCommand('copy')
        input.remove()
        if (!copied) throw new Error('Copy is unavailable')
      }
      setCopiedLink(true)
      notify('Discussion link copied.')
      window.setTimeout(() => setCopiedLink(false), 2200)
    } catch { notify('Could not copy the discussion link.', 'error') }
  }
  const shareWithDevice = () => {
    if (navigator.share) navigator.share({ title: shareText, text: shareText, url: shareLink }).catch(() => {})
    else window.location.href = `mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareLink)}`
  }
  return <article ref={cardRef} id={`post-${post.id}`} className={`post-card ${compact ? 'post-card-compact' : ''}`}>
    <div className="post-author-row">{authorHref ? <Link to={authorHref} className="post-author-link" aria-label={`View ${post.author?.full_name || 'author'} profile`}><Avatar user={post.author} /><span className="post-author-copy"><span className="author-name-row"><strong>{post.author?.full_name}</strong><RoleBadge user={post.author} /></span><span className="post-meta"><span>{formatDate(post.created_at)}</span><i /> <span>{post.campus || post.author?.campus}</span></span></span></Link> : <><Avatar user={post.author} /><div className="post-author-copy"><div className="author-name-row"><strong>{post.author?.full_name}</strong><RoleBadge user={post.author} /></div><div className="post-meta"><span>{formatDate(post.created_at)}</span><i /> <span>{post.campus || post.author?.campus}</span></div></div></>}<button className={`icon-button save-button ${post.saved ? 'is-saved' : ''}`} onClick={() => toggleSave(post.id)} aria-label={post.saved ? 'Remove saved post' : 'Save post'}><Bookmark size={18} fill={post.saved ? 'currentColor' : 'none'} /></button>{canDelete && <div className="post-menu-wrap" ref={postMenuRef}><button type="button" className="icon-button post-menu-trigger" onClick={() => setShowPostMenu(value => !value)} aria-label="Post options" aria-expanded={showPostMenu} aria-haspopup="menu"><MoreHorizontal size={19} /></button>{showPostMenu && <div className="post-menu" role="menu"><button type="button" role="menuitem" onClick={() => { setShowPostMenu(false); setConfirmDelete(true) }}><Trash2 size={16} />Delete post</button></div>}</div>}</div>
    <h3 className="post-title">{post.title}</h3><p className="post-content">{post.content}</p>
    {!!post.tags?.length && <div className="tag-row">{post.tags.map(tag => <span className={`topic-tag ${String(tag).startsWith('@') ? 'mention-tag' : ''}`} key={tag}>{String(tag).startsWith('@') ? tag : `#${String(tag).replace(/^#/, '')}`}</span>)}</div>}
    {!!images.length && <div className={`post-image-gallery ${images.length > 1 ? 'post-image-gallery-multiple' : ''}`}>{images.map((resource, index) => { const url = typeof resource === 'string' ? resource : resource.url; const name = typeof resource === 'string' ? `${post.title} image ${index + 1}` : resource.name; return <button key={url} type="button" onClick={event => { viewerTriggerRef.current = event.currentTarget; setViewerImageIndex(index) }} aria-label={`View ${name} in this post`}><img src={url} alt={name || `${post.title} image ${index + 1}`} loading="lazy" /></button> })}</div>}
    {presentations.map(resource => <PresentationPreview key={typeof resource === 'string' ? resource : resource.url} resource={resource} />)}
    {!!otherDocuments.length && <div className="post-resources">{otherDocuments.map(resource => { const url = typeof resource === 'string' ? resource : resource.url; const name = typeof resource === 'string' ? url.replace(/^https?:\/\//, '').slice(0, 38) : resource.name; return <a key={url} href={url} target="_blank" rel="noreferrer" title={name}><Link2 size={13} />{name}</a> })}</div>}
    <div className="post-actions"><ReactionButton post={post} onReact={setReaction} /><button onClick={() => setShowComments(!showComments)} aria-label={showComments ? 'Hide comments' : 'Show comments'}><MessageCircle size={16} />{post.comment_count || post.comments?.length || 0}</button><button onClick={() => setShowShare(true)}><Share2 size={16} /><span className="action-long">Share</span></button><span className="post-views"><Eye size={16} />{post.views ?? 0} {(post.views ?? 0) === 1 ? 'view' : 'views'}</span></div>
    {showComments && <div className="comments-panel"><div className="comments-list">{(post.comments || []).map(item => <div className="comment-row" key={item.id}><Avatar user={item.author} size="xs" /><div><strong>{item.author?.full_name}</strong><RoleBadge user={item.author} /><p>{item.content}</p></div></div>)}{!post.comments?.length && <p className="muted-small">Start the academic discussion with a thoughtful comment.</p>}</div><form className="comment-form" onSubmit={submitComment}><Avatar user={user} size="xs" /><input value={comment} onChange={e => setComment(e.target.value)} placeholder="Add a helpful comment…" maxLength={500} /><button aria-label="Send comment" className="icon-button"><Send size={16} /></button></form></div>}
    {viewerImageIndex !== null && <div className="post-image-modal-backdrop" onMouseDown={event => event.target === event.currentTarget && closeImageViewer()}>
      <div className="post-image-modal" ref={viewerModalRef} role="dialog" aria-modal="true" aria-labelledby={`post-image-title-${post.id}`}>
        <div className="post-image-modal-stage">
          <img src={typeof images[viewerImageIndex] === 'string' ? images[viewerImageIndex] : images[viewerImageIndex].url} alt={typeof images[viewerImageIndex] === 'string' ? `${post.title} image ${viewerImageIndex + 1}` : images[viewerImageIndex].name || `${post.title} image ${viewerImageIndex + 1}`} />
          {images.length > 1 && <><button type="button" className="post-image-modal-previous" onClick={() => setViewerImageIndex(index => Math.max(0, index - 1))} disabled={viewerImageIndex === 0} aria-label="Previous image"><ArrowLeft size={20} /></button><button type="button" className="post-image-modal-next" onClick={() => setViewerImageIndex(index => Math.min(images.length - 1, index + 1))} disabled={viewerImageIndex === images.length - 1} aria-label="Next image"><ArrowRight size={20} /></button><span className="post-image-modal-count">{viewerImageIndex + 1} / {images.length}</span></>}
        </div>
        <aside className="post-image-modal-panel">
          <div className="post-image-modal-author">{authorHref ? <Link to={authorHref} onClick={closeImageViewer}><Avatar user={post.author} size="sm" /><span><strong>{post.author?.full_name}</strong><small>{formatDate(post.created_at)} · {post.campus || post.author?.campus}</small></span></Link> : <><Avatar user={post.author} size="sm" /><span><strong>{post.author?.full_name}</strong><small>{formatDate(post.created_at)} · {post.campus || post.author?.campus}</small></span></>}</div>
          <div className="post-image-modal-scroll"><h2 id={`post-image-title-${post.id}`}>{post.title}</h2><p>{post.content}</p>{!!post.tags?.length && <div className="tag-row">{post.tags.map(tag => <span className="topic-tag" key={tag}>{String(tag).startsWith('@') ? tag : `#${String(tag).replace(/^#/, '')}`}</span>)}</div>}
            <div className="post-image-modal-actions"><ReactionButton post={post} onReact={setReaction} /><span><MessageCircle size={17} />{post.comment_count || post.comments?.length || 0}</span><button type="button" onClick={() => { setViewerImageIndex(null); setShowShare(true) }}><Share2 size={17} />Share</button></div>
            <div className="post-image-modal-comments"><strong>Discussion</strong>{(post.comments || []).map(item => <div className="post-image-modal-comment" key={item.id}><Avatar user={item.author} size="xs" /><div><strong>{item.author?.full_name}</strong><p>{item.content}</p></div></div>)}{!post.comments?.length && <p className="post-image-modal-empty">No comments yet. Start the discussion.</p>}</div>
          </div>
          <form className="post-image-modal-form" onSubmit={submitComment}><Avatar user={user} size="xs" /><input value={comment} onChange={event => setComment(event.target.value)} placeholder="Add a comment…" aria-label="Add a comment" maxLength={500} /><button type="submit" aria-label="Send comment" disabled={!comment.trim()}><Send size={18} /></button></form>
        </aside>
        <button type="button" className="post-image-modal-close" onClick={closeImageViewer} aria-label="Close image viewer" autoFocus><X size={21} /></button>
      </div>
    </div>}
    {confirmDelete && <div className="post-delete-backdrop" onMouseDown={event => event.target === event.currentTarget && !deleting && setConfirmDelete(false)}><section className="post-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby={`delete-post-title-${post.id}`} aria-describedby={`delete-post-description-${post.id}`}><span className="post-delete-icon"><Trash2 size={23} /></span><h2 id={`delete-post-title-${post.id}`}>Delete this post?</h2><p id={`delete-post-description-${post.id}`}>Your post and its comments will be removed from CampusBridge.</p><div className="post-delete-actions"><button type="button" className="button button-secondary" onClick={() => setConfirmDelete(false)} disabled={deleting} autoFocus>Keep post</button><button type="button" className="button post-delete-confirm" onClick={submitDelete} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete post'}</button></div></section></div>}
    {showShare && <div className="share-modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setShowShare(false)}><section className="share-modal" role="dialog" aria-modal="true" aria-labelledby={`share-title-${post.id}`}><div className="share-modal-heading"><div><span className="eyebrow">CampusBridge discussion</span><h2 id={`share-title-${post.id}`}>Share this post</h2><p>{post.title}</p></div><button type="button" className="icon-button" onClick={() => setShowShare(false)} aria-label="Close share dialog"><X size={18} /></button></div><div className="share-options"><a className="share-option" href={`https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareLink}`)}`} target="_blank" rel="noreferrer"><span className="share-option-icon share-whatsapp"><MessageCircle size={23} /></span><span>WhatsApp</span></a><a className="share-option" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareLink)}`} target="_blank" rel="noreferrer"><span className="share-option-icon share-facebook">f</span><span>Facebook</span></a><a className="share-option" href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareLink)}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"><span className="share-option-icon share-x">X</span><span>Post on X</span></a><button type="button" className="share-option" onClick={shareWithDevice}><span className="share-option-icon share-device"><Share2 size={21} /></span><span>More options</span></button><a className="share-option" href={`mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareLink)}`}><span className="share-option-icon share-email"><Mail size={21} /></span><span>Email</span></a></div><div className="share-link-label">Post link</div><div className="share-link-field"><input aria-label="Post link" readOnly value={shareLink} onFocus={event => event.target.select()} /><button type="button" className="button button-primary" onClick={copyShareLink}>{copiedLink ? <Check size={16} /> : <Copy size={16} />}{copiedLink ? 'Copied' : 'Copy link'}</button></div><p className="share-dialog-note">People may need to sign in to view this university discussion.</p></section></div>}
  </article>
}

function FeedAside() {
  const { users, setSearchQuery } = useCampusBridge()
  const faculty = users.filter(item => item.role === 'faculty' && item.verified).slice(0, 3)
  return <aside className="feed-aside">
    <section className="aside-section"><SectionTitle icon={Activity} title="Active faculty" /><div className="active-list">{faculty.map(person => <Link to={`/faculty/${person.id}`} className="active-person" key={person.id}><span className="online-avatar"><Avatar user={person} size="sm" /><i className={`presence presence-${person.availability}`} /></span><span><strong>{person.full_name}</strong><small>{person.department}</small></span></Link>)}</div></section>
    <section className="aside-section"><SectionTitle icon={CalendarDays} title="Upcoming events" aside={<span className="sample-label">Examples</span>} /><div className="event-list">{demoEvents.map(item => <div className="event-card" key={item.title}><div className="event-date"><strong>{item.day}</strong><span>{item.month}</span></div><div><strong>{item.title}</strong><small><Clock3 size={12} />{item.time}</small><small><MapPin size={12} />{item.location}</small></div></div>)}</div></section>
    <section className="aside-section"><SectionTitle icon={Activity} title="Trending topics" aside={<span className="sample-label">Examples</span>} /><div className="trend-list">{[['Artificial intelligence', '2.4k'], ['Final year projects', '1.8k'], ['Research collaboration', '1.2k'], ['Career development', '956'], ['Software engineering', '847']].map(([topic, count]) => <button key={topic} onClick={() => setSearchQuery(topic)}><span><strong>{topic}</strong><small>Example activity</small></span><b>{count}</b></button>)}</div></section>
    <div className="aside-footer">CampusBridge is a university community. Share with care and keep discussions constructive.</div>
  </aside>
}

export function FeedPage() {
  const { posts, searchQuery, users, refreshFeed, feedRefreshing, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses]
  const location = useLocation()
  const postToOpen = new URLSearchParams(location.search).get('post')
  const [campus, setCampus] = useState('All Campuses')
  const [category, setCategory] = useState('All posts')
  const [sortMode, setSortMode] = useState('Latest')
  const [sortMenu, setSortMenu] = useState(false)
  const handleRefresh = () => { void refreshFeed() }
  const visible = useMemo(() => { const matches = posts.filter(post => (campus === 'All Campuses' || post.campus === campus || post.campus === 'All Campuses') && (category === 'All posts' || post.category?.toLowerCase().includes(category.toLowerCase())) && (!searchQuery || `${post.title} ${post.content} ${(post.tags || []).join(' ')}`.toLowerCase().includes(searchQuery.toLowerCase()))); return sortMode === 'Popular' ? matches.sort((a, b) => (b.like_count || 0) - (a.like_count || 0)) : matches.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) }, [posts, campus, category, searchQuery, sortMode])
  useEffect(() => {
    if (!postToOpen) return
    const post = visible.find(item => String(item.id) === postToOpen)
    if (!post) return
    const element = document.getElementById(`post-${post.id}`)
    if (!element) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    element.classList.add('post-share-target')
    const timer = window.setTimeout(() => element.classList.remove('post-share-target'), 2600)
    return () => window.clearTimeout(timer)
  }, [postToOpen, visible])
  return <div className="feed-layout"><section className="feed-main"><div className="feed-toolbar"><label className="select-with-icon"><MapPin size={15} /><select value={campus} onChange={e => setCampus(e.target.value)}>{campuses.map(item => <option key={item}>{item}</option>)}</select><ChevronDown size={14} /></label><div className="feed-toolbar-actions"><button className="filter-button" onClick={() => setSortMenu(!sortMenu)}><SlidersHorizontal size={15} />Sort: {sortMode}</button><button className="filter-button feed-refresh-button" onClick={handleRefresh} disabled={feedRefreshing}><RefreshCw size={15} className={feedRefreshing ? 'feed-refresh-spinning' : ''} />{feedRefreshing ? 'Refreshing…' : 'Refresh feed'}</button></div></div>{sortMenu && <div className="feed-sort-menu"><span>Sort discussions</span>{['Latest', 'Popular'].map(item => <button key={item} className={sortMode === item ? 'sort-selected' : ''} onClick={() => { setSortMode(item); setSortMenu(false) }}>{item}{sortMode === item && <Check size={14} />}</button>)}</div>}<div className="feed-tabs">{['All posts', 'Faculty Guidance', 'Alumni Insights', 'Research Discussions'].map(item => <button key={item} className={category === item ? 'tab-active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
    <div className="feed-intro"><div><span className="eyebrow">Your academic community</span><h1>Home feed</h1><p>Ideas, guidance, and opportunities from across your university.</p></div><Link className="button button-primary" to="/create"><Plus size={17} />Create a post</Link></div>
    <div className="post-list">{visible.map(post => <PostCard key={post.id} post={post} />)}{!visible.length && <div className="empty-state"><Search size={24} /><strong>No discussions found</strong><p>Try a different search, category, or campus.</p></div>}</div>
  </section><FeedAside /></div>
}

function FilterSection({ title, children }) {
  const [expanded, setExpanded] = useState(true)
  const panelId = useId()
  return <section className={`filter-card${expanded ? '' : ' filter-card-collapsed'}`}><button type="button" className="filter-card-toggle" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(current => !current)}><span>{title}</span><ChevronDown size={15} aria-hidden="true" /></button><div id={panelId} className="filter-card-body" hidden={!expanded}>{children}</div></section>
}

function FilterGroup({ title, options, values, onChange }) {
  return <FilterSection title={title}>{options.map(option => <label key={option} className="filter-option"><input type="checkbox" checked={values.includes(option)} onChange={() => onChange(values.includes(option) ? values.filter(item => item !== option) : [...values, option])} /><span>{option}</span></label>)}</FilterSection>
}

function CampusFilterGroup({ options, value, onChange }) {
  return <FilterSection title="Campus location">{[['', 'All campuses'], ...options.map(option => [option, option])].map(([campus, label]) => <label key={label} className="filter-option"><input type="radio" name="faculty-campus" checked={value === campus} onChange={() => onChange(campus)} /><span>{label}</span></label>)}</FilterSection>
}

function FacultySearchPicker({ users, token, isLive, onSelect }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const localMatches = users.filter(person => person.role === 'faculty' && person.verified && (!query.trim() || [person.full_name, person.department, person.campus, person.designation, ...(person.expertise || [])].join(' ').toLowerCase().includes(query.trim().toLowerCase())))
  const matches = (query.trim() && isLive ? results : localMatches).slice(0, 8)

  useEffect(() => {
    if (!isLive || !query.trim()) { setResults([]); setLoading(false); setSearchError(false); return }
    let cancelled = false
    setLoading(true)
    setSearchError(false)
    const timer = window.setTimeout(() => {
      request(`/users?role=faculty&q=${encodeURIComponent(query.trim())}`, {}, token)
        .then(data => { if (!cancelled) setResults(data.filter(person => person.role === 'faculty' && person.verified)) })
        .catch(() => { if (!cancelled) setSearchError(true) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, 220)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [query, isLive, token])

  return <div className="faculty-picker">
    <label htmlFor={listId}>Faculty member</label>
    <div className="faculty-picker-search"><Search size={17} aria-hidden="true" /><input id={listId} type="search" autoFocus value={query} role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls={`${listId}-results`} aria-activedescendant={highlighted >= 0 ? `${listId}-option-${highlighted}` : undefined} placeholder="Search teacher, department, or campus" onChange={event => { setQuery(event.target.value); setHighlighted(-1) }} onKeyDown={event => {
      if (event.key === 'ArrowDown' && matches.length) { event.preventDefault(); setHighlighted(index => (index + 1) % matches.length) }
      if (event.key === 'ArrowUp' && matches.length) { event.preventDefault(); setHighlighted(index => index <= 0 ? matches.length - 1 : index - 1) }
      if (event.key === 'Enter' && highlighted >= 0 && matches[highlighted]) { event.preventDefault(); onSelect(matches[highlighted]) }
    }} /></div>
    <div className="faculty-picker-results" id={`${listId}-results`} role="listbox" aria-label="Matching faculty members">
      {loading && <p className="faculty-picker-note" role="status">Searching faculty…</p>}
      {!loading && searchError && <p className="faculty-picker-note" role="alert">Search is unavailable. Try again in a moment.</p>}
      {!loading && !searchError && matches.map((person, index) => <button type="button" role="option" aria-selected={highlighted === index} id={`${listId}-option-${index}`} className={highlighted === index ? 'faculty-picker-option faculty-picker-option-active' : 'faculty-picker-option'} key={person.id} onMouseEnter={() => setHighlighted(index)} onClick={() => onSelect(person)}><Avatar user={person} size="sm" /><span><strong>{person.full_name}</strong><small>{person.department} · {person.campus}</small></span><ChevronRight size={15} aria-hidden="true" /></button>)}
      {!loading && !searchError && !matches.length && <p className="faculty-picker-note">{query.trim() ? 'No verified faculty found. Try a different name or department.' : 'Type to find a verified faculty member.'}</p>}
    </div>
    <small className="faculty-picker-hint">{query.trim() ? 'Keep typing to narrow the results.' : 'Search all verified faculty by name, department, or campus.'}</small>
  </div>
}

function ConsultationRequestDialog({ faculty, onClose }) {
  const { createGuidance, users, token, isLive } = useCampusBridge()
  const [pickedFaculty, setPickedFaculty] = useState(null)
  const [form, setForm] = useState({ topic: '', message: '', preferred_day: faculty?.schedule?.length ? '' : 'Flexible', preferred_time: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selectedFaculty = faculty || pickedFaculty
  const hasPublishedSchedule = Boolean(selectedFaculty?.schedule?.length)
  const windows = facultyApprovalWindows(selectedFaculty?.schedule)
  const facultyWorkingDays = [...new Set(windows.map(slot => slot.day))]
  const dayWindows = windows.filter(slot => slot.day === form.preferred_day)
  const startTimes = [...new Set(dayWindows.flatMap(slot => {
    const times = []
    for (let start = slot.start; start + 30 <= slot.end; start += 15) times.push(start)
    return times
  }))].sort((a, b) => a - b)
  const timeValue = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  useEffect(() => {
    const closeOnEscape = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  const submit = async event => {
    event.preventDefault()
    if (busy || !selectedFaculty) return
    const start = scheduleMinutes(form.preferred_time)
    if (hasPublishedSchedule && !windows.length) {
      setError('This faculty member has no published consultation hours. Choose another faculty member or try again after their schedule is updated.')
      return
    }
    if ((hasPublishedSchedule || form.preferred_day !== 'Flexible') && (start == null || !dayWindows.some(slot => start >= slot.start && start + 30 <= slot.end))) {
      setError('Choose a 30-minute start time within the faculty member’s consultation hours.')
      return
    }
    if (!hasPublishedSchedule && form.preferred_day === 'Flexible' && form.preferred_time && (start < scheduleStartMinutes || start + 30 > scheduleEndMinutes)) {
      setError('Choose a time between 8:30 AM and 5:30 PM, or leave it flexible.')
      return
    }
    setBusy(true)
    try {
      const requested_slot = form.preferred_day === 'Flexible'
        ? `Flexible${form.preferred_time ? ` · ${form.preferred_time}` : ''}`
        : `${form.preferred_day} at ${form.preferred_time}`
      await createGuidance({ topic: form.topic, message: form.message, requested_slot, faculty_id: selectedFaculty.id })
      onClose()
    } catch {
      setBusy(false)
    }
  }
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="consultation-dialog-title">
      <div className="modal-heading"><div><span className="eyebrow">Academic guidance</span><h2 id="consultation-dialog-title">Request a consultation</h2></div><button type="button" className="icon-button" aria-label="Close consultation form" onClick={onClose}><X size={18} /></button></div>
      {!selectedFaculty && <FacultySearchPicker users={users} token={token} isLive={isLive} onSelect={person => { setPickedFaculty(person); setForm(current => ({ ...current, preferred_day: person.schedule?.length ? '' : 'Flexible', preferred_time: '' })); setError('') }} />}
      {selectedFaculty && <form onSubmit={submit} className="stack-form">
        <div className="modal-person"><Avatar user={selectedFaculty} size="sm" /><div><strong>{selectedFaculty.full_name}</strong><small>{selectedFaculty.department} · {selectedFaculty.campus}</small></div>{!faculty && <button type="button" className="faculty-picker-change" onClick={() => { setPickedFaculty(null); setForm(current => ({ ...current, preferred_day: 'Flexible', preferred_time: '' })); setError('') }}>Change</button>}</div>
        <label>Topic<input autoFocus={Boolean(faculty)} required minLength="3" maxLength="160" value={form.topic} onChange={event => setForm({ ...form, topic: event.target.value })} placeholder="e.g. Final year project proposal" /></label>
        <label>What would you like to discuss?<textarea required minLength="10" maxLength="1000" rows="4" value={form.message} onChange={event => setForm({ ...form, message: event.target.value })} placeholder="Share a few details so the faculty member can prepare…" /></label>
        <label>Preferred day<select required value={hasPublishedSchedule && !facultyWorkingDays.includes(form.preferred_day) ? '' : form.preferred_day} onChange={event => { setForm({ ...form, preferred_day: event.target.value, preferred_time: '' }); setError('') }}><option value="">Choose a consultation day</option>{!hasPublishedSchedule && <option value="Flexible">Flexible</option>}{facultyWorkingDays.map(day => <option key={day}>{day}</option>)}</select></label>
        {hasPublishedSchedule && !windows.length && <small className="consultation-time-help">No consultation hours are published for this faculty member yet.</small>}
        {!hasPublishedSchedule && <small className="consultation-time-help">No weekly schedule is published. Choose a flexible day or a weekday; the faculty member will confirm a free 30-minute time.</small>}
        {form.preferred_day !== 'Flexible' && <label>Preferred timing<select required value={form.preferred_time} onChange={event => { setForm({ ...form, preferred_time: event.target.value }); setError('') }}><option value="">Choose a start time</option>{startTimes.map(minutes => <option key={minutes} value={timeValue(minutes)}>{scheduleTimeLabel(timeValue(minutes))}</option>)}</select></label>}
        {form.preferred_day === 'Flexible' && <label>Preferred timing (optional)<input type="time" min="08:30" max="17:30" value={form.preferred_time} onChange={event => { setForm({ ...form, preferred_time: event.target.value }); setError('') }} /></label>}
        {hasPublishedSchedule && dayWindows.length > 0 && <small className="consultation-time-help">Consultation hours: {dayWindows.map(slot => `${scheduleTimeLabel(timeValue(slot.start))}–${scheduleTimeLabel(timeValue(slot.end))}`).join(', ')}. Only 30-minute meeting starts are listed.</small>}
        {error && <p className="schedule-form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={busy || (hasPublishedSchedule && !windows.length)}><Send size={15} />{busy ? 'Sending…' : 'Send request'}</button></div>
      </form>}
    </section>
  </div>
}

function FacultyCard({ person, availabilityOptions, onConsult, canConsult }) {
  return <article className="faculty-card"><div className="faculty-card-top"><Avatar user={person} size="lg" /><div className="faculty-card-name"><div className="author-name-row"><strong>{person.full_name}</strong>{person.verified && <BadgeCheck className="verified-icon" size={16} />}</div><span>{person.designation || 'Faculty member'}</span><small>{person.department}</small></div><StatusPill status={person.availability} label={availabilityOptions.find(item => item.value === person.availability)?.label} /></div><div className="tag-row faculty-tags">{person.expertise?.slice(0, 3).map(item => <span className="topic-tag" key={item}>{item}</span>)}</div><div className="faculty-details"><div><GraduationCap size={14} /><span>{person.qualifications || person.program || 'Academic profile'}</span></div><div><Clock3 size={14} /><span>{person.years_experience ? `${person.years_experience} years experience` : person.semester || 'University community'}</span></div><div><FlaskConical size={14} /><span>Research: {person.expertise?.[0] || person.department}</span></div></div><div className="faculty-place"><div><MapPin size={14} /><span>{person.room ? `${person.room}, ` : ''}{person.campus}</span></div><div><Clock3 size={14} /><span>{person.availability === 'available' ? 'Consultation hours available' : 'View schedule'}</span></div></div><div className="faculty-card-actions"><Link className="button button-primary button-small" to={`/faculty/${person.id}`}>View profile</Link>{canConsult && <button type="button" className="button button-secondary button-small" onClick={() => onConsult(person)}><MessageCircle size={14} />Consult</button>}</div></article>
}

export function DirectoryPage() {
  const { user, users, searchQuery, setSearchQuery, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses]
  const faculty = users.filter(person => person.role === 'faculty' && person.verified)
  const [query, setQuery] = useState(searchQuery)
  const [departments, setDepartments] = useState([])
  const [expertise, setExpertise] = useState([])
  const [campusFilter, setCampusFilter] = useState('')
  const [availability, setAvailability] = useState('')
  const [selectedFaculty, setSelectedFaculty] = useState(null)
  useEffect(() => setQuery(searchQuery), [searchQuery])
  const departmentsList = directoryFilters.departments
  const filtered = faculty.filter(person => (!query || `${person.full_name} ${person.department} ${person.designation} ${(person.expertise || []).join(' ')}`.toLowerCase().includes(query.toLowerCase())) && (!departments.length || departments.includes(person.department)) && (!expertise.length || expertise.some(item => person.expertise?.includes(item))) && (!campusFilter || person.campus === campusFilter) && (!availability || person.availability === availability))
  const setAndShareSearch = value => { setQuery(value); setSearchQuery(value) }
  return <div className="directory-page"><PageHeading eyebrow="Find your next mentor" title="Faculty directory" description="Search verified faculty by name, department, expertise, campus, or availability." action={<button className="button button-secondary" onClick={() => { setDepartments([]); setExpertise([]); setCampusFilter(''); setAvailability(''); setAndShareSearch('') }}><X size={15} />Clear filters</button>} />
    <div className="directory-search"><Search size={18} /><input value={query} onChange={e => setAndShareSearch(e.target.value)} placeholder="Search faculty by name, department, specialization, course, or research area…" /></div>
    <div className="directory-metrics"><Metric icon={UsersRound} value={faculty.length} label="Faculty profiles" tone="blue" /><Metric icon={FlaskConical} value={faculty.filter(item => item.expertise?.length).length} label="Profiles with expertise" tone="violet" /><Metric icon={MapPin} value={new Set(faculty.map(item => item.campus).filter(Boolean)).size} label="Campuses represented" tone="green" /><Metric icon={Activity} value={faculty.filter(item => item.availability === 'available').length} label="Available now" tone="teal" /></div>
    <div className="directory-content"><aside className="filters-column"><FilterGroup title="Department" options={departmentsList} values={departments} onChange={setDepartments} /><FilterGroup title="Areas of expertise" options={directoryFilters.expertise} values={expertise} onChange={setExpertise} /><CampusFilterGroup options={campuses.filter(item => item !== 'All Campuses')} value={campusFilter} onChange={setCampusFilter} /><FilterSection title="Faculty availability">{[{ value: '', label: 'All faculty' }, ...directoryFilters.availability].map(({ value, label }) => <label key={label} className="radio-option"><input type="radio" name="availability" checked={availability === value} onChange={() => setAvailability(value)} /><span className={`radio-dot radio-${['available', 'busy', 'away'].includes(value) ? value : value ? 'custom' : 'all'}`} /><span>{label}</span></label>)}</FilterSection></aside>
      <section className="faculty-results"><div className="results-heading"><div><h2>Showing {filtered.length} faculty members</h2><span>Profiles are managed by verified faculty members.</span></div></div><div className="faculty-grid">{filtered.map(person => <FacultyCard key={person.id} person={person} availabilityOptions={directoryFilters.availability} canConsult={user.role === 'student'} onConsult={setSelectedFaculty} />)}</div>{!filtered.length && <div className="empty-state"><UsersRound size={25} /><strong>No faculty match these filters</strong><p>Clear a filter or try another research area.</p></div>}</section></div>
    {selectedFaculty && <ConsultationRequestDialog key={selectedFaculty.id} faculty={selectedFaculty} onClose={() => setSelectedFaculty(null)} />}
  </div>
}

export function FacultyPage() {
  const { id } = useParams()
  const location = useLocation()
  const { users, user, directoryFilters } = useCampusBridge()
  const faculty = users.find(person => String(person.id) === id) || users.find(person => person.role === 'faculty')
  const cameFromSchedule = location.state?.returnTo === 'schedule'
  const returnPath = cameFromSchedule ? '/schedule' : '/directory'
  const returnLabel = cameFromSchedule ? 'Back to schedule' : 'Back to directory'
  const [requestOpen, setRequestOpen] = useState(false)
  if (!faculty) return <div className="empty-state"><UsersRound size={28} /><strong>Faculty profile unavailable</strong><Link to="/directory">Return to the directory</Link></div>
  const isFaculty = user.role === 'faculty'
  return <div className="profile-detail-page"><Link to={returnPath} className="back-link"><ArrowLeft size={16} />{returnLabel}</Link><div className="faculty-hero"><ProfileCover cover={faculty.profile_cover} className="faculty-hero-cover" label="Faculty profile" /><div className="faculty-hero-main"><Avatar user={faculty} size="xl" /><div className="faculty-hero-copy"><div className="faculty-hero-name"><h1>{faculty.full_name}</h1>{faculty.verified && <span className="verified-chip"><BadgeCheck size={14} />Verified faculty</span>}</div><p>{faculty.designation || 'Faculty member'} · {faculty.department}</p><div className="tag-row">{faculty.expertise?.map(item => <span className="topic-tag" key={item}>{item}</span>)}</div></div><StatusPill status={faculty.availability} label={directoryFilters.availability.find(item => item.value === faculty.availability)?.label} /></div></div>
    <div className="faculty-profile-grid"><div className="profile-main-column"><section className="panel profile-about"><SectionTitle icon={GraduationCap} title="Academic profile" /><p>{faculty.bio || 'Faculty profile information will be added by the member.'}</p><div className="credential-grid"><div><span>Qualifications</span><strong>{faculty.qualifications || 'Not provided'}</strong></div><div><span>Teaching experience</span><strong>{faculty.years_experience ? `${faculty.years_experience} years` : 'Not provided'}</strong></div><div><span>Department</span><strong>{faculty.department}</strong></div><div><span>Campus</span><strong>{faculty.campus}</strong></div></div></section>
      <section className="panel faculty-weekly-schedule"><SectionTitle icon={CalendarDays} title="Weekly semester schedule" />{(faculty.schedule || []).length ? <WeeklySchedule schedule={faculty.schedule} compact /> : <p className="muted-small">This faculty member has not published a schedule yet.</p>}</section>
      <section className="panel"><SectionTitle icon={FlaskConical} title="Research & expertise" /><div className="research-grid">{(faculty.expertise || []).map(item => <div className="research-card" key={item}><span className="research-symbol"><FlaskConical size={16} /></span><strong>{item}</strong><small>Research interest</small></div>)}</div></section></div>
      <aside className="profile-side-column"><section className="panel consultation-panel"><div className="consultation-status"><span><i />Consultation status</span><strong>{faculty.availability === 'available' ? 'Accepting requests' : 'View upcoming hours'}</strong><p>Faculty members confirm a suitable time after reviewing your request.</p></div><div className="consultation-stat"><span>Weekly office hours</span><strong>{faculty.availability === 'available' ? '12 hours' : 'Schedule varies'}</strong></div><div className="consultation-stat"><span>Average response</span><strong>{faculty.response_time || 'Within 24 hours'}</strong></div>{user.role === 'student' ? <button className="button button-primary full-width" onClick={() => setRequestOpen(true)}><MessageCircle size={16} />Request consultation</button> : <p className="muted-small">Consultation requests are available to student accounts.</p>}</section>
        <section className="panel contact-panel"><SectionTitle icon={MapPin} title="Contact & location" /><div><MapPin size={15} /><span>{faculty.room ? `${faculty.room}, ` : ''}{faculty.campus}</span></div><div><GraduationCap size={15} /><span>{faculty.building || faculty.department}</span></div><div><MessageCircle size={15} /><span>{faculty.office_extension || 'Contact details shared after a request is accepted.'}</span></div></section>
        {isFaculty && faculty.id !== user.id && <section className="panel"><strong>Faculty network</strong><p className="muted-small">Connect through a cross-department collaboration request.</p><Link to="/collaborations" className="button button-secondary full-width">Browse collaborations</Link></section>}
      </aside></div>
    {requestOpen && <ConsultationRequestDialog faculty={faculty} onClose={() => setRequestOpen(false)} />}
  </div>
}

function AthleteAnalytics({ athlete }) {
  const sports = athlete.sports || []
  const annual = [...(athlete.annual_competitions || [])].sort((a, b) => a.year - b.year)
  const medalTypes = [
    { key: 'gold', label: 'Gold', color: '#e7ad36' },
    { key: 'silver', label: 'Silver', color: '#9ba9bd' },
    { key: 'bronze', label: 'Bronze', color: '#c9875c' },
  ]
  const medalsFor = sport => medalTypes.reduce((result, item) => ({ ...result, [item.key]: Number(sport.medals?.[item.key]) || 0 }), {})
  const totals = sports.reduce((result, sport) => {
    const medals = medalsFor(sport)
    return {
      gold: result.gold + medals.gold,
      silver: result.silver + medals.silver,
      bronze: result.bronze + medals.bronze,
      competitions: result.competitions + (Number(sport.competitions) || 0),
    }
  }, { gold: 0, silver: 0, bronze: 0, competitions: 0 })
  const medalCount = totals.gold + totals.silver + totals.bronze
  let angle = 0
  const donutStops = medalTypes.map(item => {
    const end = angle + (medalCount ? (totals[item.key] / medalCount) * 100 : 0)
    const stop = `${item.color} ${angle}% ${end}%`
    angle = end
    return stop
  })
  const maxYearCount = Math.max(1, ...annual.map(item => Number(item.count) || 0))

  return <section className="panel athlete-dashboard">
    <div className="athlete-dashboard-heading"><div><span className="eyebrow">Student-entered data</span><h2>Sports & competition record</h2><p>University representation in {sports.map(item => item.name).join(' and ')}.</p></div><span className="athlete-status"><Trophy size={15} />University athlete</span></div>
    <div className="athlete-metrics">
      <div><span className="athlete-metric-icon athlete-icon-blue"><Waves size={18} /></span><strong>{sports.length}</strong><small>Sports represented</small></div>
      <div><span className="athlete-metric-icon athlete-icon-violet"><CalendarDays size={18} /></span><strong>{totals.competitions}</strong><small>Competition entries</small></div>
      <div><span className="athlete-metric-icon athlete-icon-gold"><Medal size={18} /></span><strong>{medalCount}</strong><small>Medals earned</small></div>
      <div><span className="athlete-metric-icon athlete-icon-green"><Activity size={18} /></span><strong>{annual.filter(item => Number(item.count) > 0).length}</strong><small>Years participated</small></div>
    </div>
    <div className="athlete-chart-grid">
      <section className="athlete-chart-card"><div className="athlete-chart-heading"><div><h3>Medals by sport</h3><p>Competition podium finishes</p></div><Trophy size={17} /></div><div className="athlete-sport-list">{sports.map(sport => {
        const medals = medalsFor(sport)
        const sportMedals = medals.gold + medals.silver + medals.bronze
        return <div className="athlete-sport-row" key={sport.name}><div className="athlete-sport-label"><div><strong>{sport.name}</strong><small>{sport.competitions} competitions · {sport.disciplines?.join(', ')}</small></div><b>{sportMedals} medals</b></div><div className="athlete-stacked-bar" role="img" aria-label={`${sport.name}: ${medals.gold} gold, ${medals.silver} silver, ${medals.bronze} bronze`}>{medalTypes.map(item => medals[item.key] > 0 && <i key={item.key} className={`medal-segment medal-${item.key}`} style={{ width: `${(medals[item.key] / Math.max(1, sportMedals)) * 100}%` }} />)}</div><div className="athlete-sport-detail"><span>{sport.personal_best || sport.record || 'University competition team'}</span><div>{medalTypes.map(item => <small key={item.key}><i className={`medal-dot medal-${item.key}`} />{medals[item.key]} {item.label}</small>)}</div></div></div>
      })}</div></section>
      <section className="athlete-chart-card athlete-medal-summary"><div className="athlete-chart-heading"><div><h3>Medal breakdown</h3><p>All recorded sports</p></div><Medal size={17} /></div><div className="athlete-donut" role="img" aria-label={`${totals.gold} gold, ${totals.silver} silver, ${totals.bronze} bronze medals`} style={{ background: medalCount ? `conic-gradient(${donutStops.join(', ')})` : 'conic-gradient(#e7edf5 0 100%)' }}><span>{medalCount}<small>medals</small></span></div><div className="athlete-donut-legend">{medalTypes.map(item => <div key={item.key}><span><i className={`medal-dot medal-${item.key}`} />{item.label}</span><strong>{totals[item.key]}</strong></div>)}</div></section>
      <section className="athlete-chart-card athlete-year-card"><div className="athlete-chart-heading"><div><h3>Competition entries by year</h3><p>Annual university representation</p></div><Activity size={17} /></div>{!annual.length ? <p className="annual-participation-empty">No yearly participation records added yet.</p> : <div className="athlete-year-chart" role="img" aria-label={annual.map(item => `${item.year}: ${item.count} competitions`).join(', ')}>{annual.map(item => <div className="athlete-year-column" key={item.year}><strong>{item.count}</strong><div className="athlete-year-track"><i style={{ height: `${((Number(item.count) || 0) / maxYearCount) * 100}%` }} /></div><span>{item.year}</span></div>)}</div>}</section>
    </div>
    {!!athlete.achievements?.length && <div className="athlete-results"><div className="athlete-results-heading"><h3>Competition highlights</h3><span>Sample records</span></div><div className="athlete-result-list">{athlete.achievements.map((item, index) => <article className="athlete-result" key={`${item.year}-${item.event}-${index}`}><span className={`athlete-result-medal medal-${item.medal || 'gold'}`}><Medal size={16} /></span><div><strong>{item.event}</strong><small>{item.sport} · {item.year}</small></div><b>{item.result}</b></article>)}</div></div>}
  </section>
}

function AcademicProgressPanel({ progress = {} }) {
  progress = progress || {}
  const cgpa = Number(progress.current_cgpa ?? 0)
  const completed = Number(progress.credits_completed ?? 0)
  const total = Number(progress.total_credits ?? 0)
  const remaining = Math.max(0, total - completed)
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0
  return <section className="panel student-academic-progress"><div className="progress-section"><div className="progress-heading"><strong>Academic progress</strong><span>Student-entered transcript data</span></div><div className="progress-metrics"><div><strong>{Number.isFinite(cgpa) ? cgpa.toFixed(2) : '0.00'}</strong><small>Current CGPA</small></div><div><strong>{completed}</strong><small>Credits completed</small></div><div><strong>{remaining}</strong><small>Credits remaining</small></div><div><strong>{percent}%</strong><small>Degree progress</small></div></div><div className="progress-track"><i style={{ width: `${percent}%` }} /></div></div></section>
}

export function PublicProfilePage() {
  const { id } = useParams()
  const { user, users, posts, token, isLive } = useCampusBridge()
  const [profile, setProfile] = useState(() => users.find(person => String(person.id) === id) || null)
  const [loading, setLoading] = useState(!profile)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const localProfile = users.find(person => String(person.id) === id)
    if (localProfile) {
      setProfile(localProfile)
      setError('')
      setLoading(false)
      return () => { cancelled = true }
    }
    if (!isLive) {
      setProfile(null)
      setError('This profile is not available in the demo community.')
      setLoading(false)
      return () => { cancelled = true }
    }
    setLoading(true)
    setError('')
    request(`/users/${encodeURIComponent(id)}`, {}, token).then(result => {
      if (!cancelled) setProfile(result)
    }).catch(fetchError => {
      if (!cancelled) {
        setProfile(null)
        setError(fetchError.message || 'This profile could not be loaded.')
      }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [id, isLive, token, users])

  if (loading) return <div className="empty-state panel"><UsersRound size={28} /><strong>Loading profile…</strong></div>
  if (!profile) return <div className="empty-state panel"><UsersRound size={28} /><strong>Profile unavailable</strong><p>{error || 'This account may no longer be active.'}</p><Link className="button button-secondary button-small" to="/">Back to home feed</Link></div>

  const subtitle = profile.role === 'student'
    ? [profile.program, profile.semester].filter(Boolean).join(' · ') || 'Student'
    : profile.role === 'alumni'
      ? `Alumni${profile.passing_year ? ` · Class of ${profile.passing_year}` : ''}`
      : profile.designation || labelRole(profile.role)
  const authoredPosts = posts.filter(post => String(post.author?.id) === String(profile.id))
  const academicItems = profile.role === 'student'
    ? [['Degree program', profile.program], ['Department', profile.department], ['Current semester', profile.semester], ['Campus', profile.campus]]
    : profile.role === 'faculty'
      ? [['Designation', profile.designation], ['Department', profile.department], ['Qualifications', profile.qualifications], ['Campus', profile.campus]]
      : [['Class year', profile.passing_year ? `Class of ${profile.passing_year}` : 'Not provided'], ['Department', profile.department], ['Program', profile.program], ['Campus', profile.campus]]

  return <div className="public-profile-page">
    <Link to="/" className="back-link"><ArrowLeft size={16} />Back to home feed</Link>
    <section className="public-profile-hero">
      <ProfileCover cover={profile.profile_cover} className="public-profile-cover" label="CampusBridge · Academic community" />
      <div className="public-profile-identity"><Avatar user={profile} size="xxl" /><div className="public-profile-heading"><h1>{profile.full_name}</h1><p>{subtitle}</p><div className="public-profile-tags"><RoleBadge user={profile} />{profile.verified && profile.role === 'faculty' && <span className="verified-chip"><BadgeCheck size={14} />Verified faculty</span>}</div></div></div>
    </section>
    <div className="public-profile-grid">
      <div className="profile-main-column">
         <section className="panel profile-about"><SectionTitle icon={GraduationCap} title="About" /><p>{profile.bio || 'This member has not added an introduction yet.'}</p><div className="credential-grid">{academicItems.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value || 'Not provided'}</strong></div>)}</div>{!!profile.expertise?.length && <div className="public-profile-interests"><strong>Skills and interests</strong><div className="tag-row">{profile.expertise.map(item => <span className="topic-tag" key={item}>{item}</span>)}</div></div>}</section>
         {profile.role === 'student' && <AcademicProgressPanel progress={profile.academic_progress} />}
        {profile.athletics?.university_representative && <AthleteAnalytics athlete={profile.athletics} />}
        <section className="public-profile-posts"><div className="public-profile-section-title"><div><span className="eyebrow">Community activity</span><h2>Posts by {profile.full_name.split(' ')[0]}</h2></div><span>{authoredPosts.length} {authoredPosts.length === 1 ? 'post' : 'posts'}</span></div><div className="post-list">{authoredPosts.map(post => <PostCard key={post.id} post={post} />)}{!authoredPosts.length && <div className="empty-state panel"><MessageCircle size={25} /><strong>No posts yet</strong><p>Posts from this member will appear here.</p></div>}</div></section>
      </div>
      <aside className="profile-side-column"><section className="panel public-profile-community"><SectionTitle icon={UsersRound} title="University profile" /><div className="public-profile-fact"><span>Role</span><strong>{labelRole(profile.role)}</strong></div><div className="public-profile-fact"><span>Campus</span><strong>{profile.campus || 'Not provided'}</strong></div><div className="public-profile-fact"><span>Department</span><strong>{profile.department || 'Not provided'}</strong></div>{String(profile.id) === String(user?.id) && <Link className="button button-secondary full-width" to="/settings"><Settings size={15} />Edit your profile</Link>}</section></aside>
    </div>
  </div>
}

export function CreatePostPage() {
  const { user, users, posts, token, isLive, createPost, notify, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses]
  const navigate = useNavigate()
  const [form, setForm] = useState({ title: '', content: '', category: 'Academic Help', campus: user.campus || 'Main Campus', visibility: 'all' })
  const [tags, setTags] = useState([])
  const [tagInput, setTagInput] = useState('')
  const [resources, setResources] = useState([])
  const [attachments, setAttachments] = useState([])
  const [busy, setBusy] = useState(false)
  const categoriesForPost = ['Academic Help', 'Research Collaboration', 'Final Year Project', 'Faculty Consultation', 'Career Advice', 'Internships', 'Scholarships', 'Study Resources', 'Technical Support']
  const trendingTags = useMemo(() => {
    const counts = new Map()
    posts.forEach(post => (post.tags || []).forEach(tag => { if (!String(tag).startsWith('@')) { const clean = String(tag).replace(/^#/, ''); if (clean) counts.set(clean, (counts.get(clean) || 0) + 1) } }))
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag)
    return [...new Set([...ranked, 'Research', 'FYP', 'ArtificialIntelligence', 'MachineLearning', 'CareerAdvice'])].slice(0, 8)
  }, [posts])
  const trigger = tagInput.match(/(?:^|\s)([@#])(.*)$/)
  const marker = trigger?.[1] || ''
  const suggestionQuery = (trigger?.[2] || '').trim().toLowerCase()
  const tagSuggestions = marker === '@'
    ? users.filter(person => ['faculty', 'student', 'alumni'].includes(person.role) && (person.role !== 'faculty' || person.verified) && person.full_name?.toLowerCase().startsWith(suggestionQuery)).slice(0, 6).map(person => ({ value: `@${person.full_name}`, label: person.full_name, detail: `${labelRole(person.role)} · ${person.designation || person.department || person.campus}` }))
    : marker === '#'
      ? trendingTags.filter(tag => tag.toLowerCase().includes(suggestionQuery)).slice(0, 6).map(tag => ({ value: `#${tag}`, label: `#${tag}`, detail: 'Trending topic' }))
      : []
  const addTag = value => {
    const typed = value.trim()
    const isMention = typed.startsWith('@')
    const clean = typed.replace(/^[@#]/, '').trim()
    const tag = isMention ? `@${clean}` : `#${clean.replace(/\s+/g, '')}`
    if (clean && !tags.includes(tag) && tags.length < 8) setTags(current => [...current, tag])
    setTagInput('')
  }
  const selectAttachments = event => {
    const selected = Array.from(event.target.files || [])
    event.target.value = ''
    const allowedExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.csv']
    const available = Math.max(0, 5 - resources.length - attachments.length)
    const accepted = []
    selected.forEach(file => {
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      if (!allowedExtensions.includes(extension)) { notify(`${file.name}: choose an image, PDF, Office, TXT, or CSV file.`, 'error'); return }
      if (!file.size || file.size > 20 * 1024 * 1024) { notify(`${file.name}: files must be non-empty and 20 MB or smaller.`, 'error'); return }
      if (accepted.length < available) accepted.push(file)
    })
    if (selected.length > available && available >= 0) notify('A post can include up to five links or files.', 'error')
    setAttachments(current => [...current, ...accepted])
  }
  const publish = async event => {
    event.preventDefault()
    setBusy(true)
    try {
      const uploadedResources = []
      if (attachments.length && !isLive) throw new Error('Connect to the CampusBridge API to upload post attachments.')
      for (const file of attachments) { const body = new FormData(); body.append('file', file); uploadedResources.push(await postForm('/posts/resources/upload', body, token)) }
      await createPost({ ...form, title: form.title.trim(), content: form.content.trim(), tags, resources: [...resources, ...uploadedResources], visibility: form.campus === 'All Campuses' ? 'all' : 'campus' })
      navigate('/')
    } catch {} finally { setBusy(false) }
  }
  return <div className="create-page"><div className="create-top"><Link to="/" className="brand-compact"><CampusMark small /><strong>CampusBridge</strong></Link><div><div className="eyebrow">Share with your academic community</div><h1>Create academic post</h1></div><button className="button button-secondary" onClick={() => navigate('/')}><X size={16} />Close</button></div>
    <form className="create-layout" onSubmit={publish}><div className="create-main"><section className="panel author-preview"><Avatar user={user} size="md" /><div><div className="author-name-row"><strong>{user.full_name}</strong><RoleBadge user={user} /></div><small>{user.campus}</small></div><div className="role-notice"><ShieldCheck size={15} />Your role badge is visible to everyone who views this post.</div></section>
      <section className="panel post-editor"><label>Post title<input required minLength={4} maxLength={140} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="What is your question, research topic, or discussion subject?" /><small>Examples: Need guidance for final year topic selection · Seeking collaborators for an AI project</small></label><label>Post content<textarea required minLength={10} maxLength={500} rows={8} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} placeholder="Describe your academic question, research idea, or discussion topic in detail…" /><span className="char-count">{form.content.length} / 500 characters</span></label>
        <div className="field-label">Select discussion category</div><div className="category-pills">{categoriesForPost.map(item => <button type="button" key={item} className={`category-pill ${form.category === item ? 'category-selected' : ''}`} onClick={() => setForm({ ...form, category: item })}>{item}</button>)}</div>
        <label>Post visibility<select value={form.campus} onChange={e => setForm({ ...form, campus: e.target.value })}>{campuses.map(item => <option key={item}>{item}</option>)}</select><small>Choose All Campuses to include the wider university network.</small></label>
        <div className="tag-suggestion-wrap"><label>Tags and people to mention<input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(tagSuggestions[0]?.value || tagInput) } }} placeholder="Type # for trending topics or @ for faculty and students" aria-autocomplete="list" aria-expanded={tagSuggestions.length > 0} /></label>{tagSuggestions.length > 0 && <div className="tag-suggestions" role="listbox">{tagSuggestions.map(item => <button type="button" key={item.value} role="option" onClick={() => addTag(item.value)}><strong>{item.label}</strong><small>{item.detail}</small></button>)}</div>}</div><div className="tag-edit-row">{tags.map(tag => <button type="button" key={tag} className={`topic-tag removable-tag ${tag.startsWith('@') ? 'mention-tag' : ''}`} onClick={() => setTags(tags.filter(item => item !== tag))}>{tag.startsWith('@') ? tag : `#${tag.replace(/^#/, '')}`}<X size={12} /></button>)}</div>
        <div className="field-label">Attachments & resources</div><div className="resource-entry"><div className="resource-tile"><FileText size={17} /><span><strong>Images and documents</strong><small>Upload image, PDF, Word, PowerPoint, Excel, TXT, or CSV files · up to 20 MB each</small></span></div><label className="resource-file-picker"><span><Plus size={15} />Choose files</span><input type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv" onChange={selectAttachments} disabled={attachments.length >= 5} /></label><small className="resource-limit-note">Up to five files per post.</small></div>{attachments.map((file, index) => <div className="added-resource" key={`${file.name}-${file.lastModified}-${index}`}><FileText size={14} /><span>{file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB</span><button type="button" onClick={() => setAttachments(current => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove ${file.name}`}><X size={14} /></button></div>)}
      </section></div>
      <aside className="create-side"><section className="panel tips-panel"><div className="tips-heading"><span><Sparkles size={16} /></span><h2>Tips for better discussions</h2></div><ul><li>Be specific when asking a question.</li><li>Include relevant details and context.</li><li>Use a clear category and a few helpful tags.</li><li>Keep communication professional.</li><li>Tag relevant faculty to help your post reach them.</li></ul></section><section className="panel posting-note"><ShieldCheck size={17} /><strong>Academic community guidelines</strong><p>Share respectful, relevant content. Use university contact details responsibly.</p></section></aside>
      <div className="create-actionbar"><button type="button" className="button button-secondary" onClick={() => navigate('/')}>Cancel</button><button className="button button-primary" disabled={busy}><Send size={15} />{busy ? 'Publishing…' : 'Publish post'}</button></div>
    </form></div>
}

function ProfileThreadCard({ post }) {
  const resources = post.resources || []
  const image = resources.find(resource => {
    const url = typeof resource === 'string' ? resource : resource?.url || ''
    return (typeof resource === 'object' && resource?.content_type?.startsWith('image/')) || /\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(url)
  })
  const imageUrl = typeof image === 'string' ? image : image?.url
  const tags = (post.tags || []).slice(0, 2)
  return <Link to={`/?post=${post.id}`} className="profile-post-row" aria-label={`Open discussion: ${post.title}`}>
    <span className={`profile-post-thumbnail${imageUrl ? ' profile-post-thumbnail-image' : ''}`} aria-hidden="true">{imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : resources.length ? <FileText size={27} /> : <MessageCircle size={27} />}</span>
    <span className="profile-post-body">
      <span className="profile-post-meta"><span className="profile-post-category">{post.category || 'Discussion'}</span><span>{formatDate(post.created_at)}{post.campus ? ` · ${post.campus}` : ''}</span></span>
      <strong className="profile-post-title">{post.title}</strong>
      <span className="profile-post-excerpt">{post.content}</span>
      <span className="profile-post-footer"><span className="profile-post-details">{tags.map(tag => <span className="profile-post-tag" key={tag}>{String(tag).startsWith('@') ? tag : `#${String(tag).replace(/^#/, '')}`}</span>)}{resources.length > 0 && <span className="profile-post-resource"><FileText size={14} />{resources.length} {resources.length === 1 ? 'attachment' : 'attachments'}</span>}</span><span className="profile-post-engagement"><span><ThumbsUp size={15} />{post.like_count || 0}</span><span><MessageCircle size={15} />{post.comment_count || 0}</span><span className="profile-post-open">Open discussion <ArrowRight size={15} /></span></span></span>
    </span>
  </Link>
}

export function ProfilePage() {
  const { user, posts, users, guidance, collaborations } = useCampusBridge()
  const [activityTab, setActivityTab] = useState('My posted threads')
  const mine = posts.filter(post => post.author?.id === user.id)
  const myComments = posts.reduce((count, post) => count + (post.comments || []).filter(comment => String(comment.author?.id) === String(user.id)).length, 0)
  const myGuidance = guidance.filter(item => String(item.requester?.id) === String(user.id) || String(item.faculty?.id) === String(user.id)).length
  const myCollaborations = collaborations.filter(item => String(item.author?.id) === String(user.id)).length
  const myResources = mine.reduce((count, post) => count + (post.resources || []).length, 0)
  const savedCount = posts.filter(post => post.saved).length
  const shownPosts = activityTab === 'Saved discussions' ? posts.filter(post => post.saved) : activityTab === 'Research contributions' ? mine.filter(post => /research/i.test(post.category || '')) : activityTab === 'Activity history' ? posts.slice(0, 4) : mine
  const subtitle = user.role === 'student' ? [user.program, user.semester].filter(Boolean).join(' · ') || 'Student' : user.role === 'alumni' ? `Alumni${user.passing_year ? ` · Class of ${user.passing_year}` : ''}` : user.designation || labelRole(user.role)
  return <div className="profile-page"><ProfileCover cover={user.profile_cover} className="profile-cover" label="CampusBridge · Your academic journey" /><div className="profile-overlap"><Avatar user={user} size="xxl" /><div className="profile-identity"><div className="author-name-row"><h1>{user.full_name}</h1>{user.verified && user.role === 'faculty' && <BadgeCheck size={18} className="verified-icon" />}</div><p>{subtitle}</p><p className="profile-bio">{user.bio || 'Add a short introduction to help your university community connect with you.'}</p></div><Link className="button button-primary" to="/settings"><Settings size={15} />Edit profile</Link></div>
    <div className="profile-content-grid"><div className="profile-main-column"><section className="panel"><SectionTitle icon={GraduationCap} title={user.role === 'faculty' ? 'Professional information' : 'Academic information'} /><div className="credential-grid">{user.role === 'student' ? <><div><span>Degree program</span><strong>{user.program || 'Not provided'}</strong></div><div><span>Department</span><strong>{user.department || 'Not provided'}</strong></div><div><span>Current semester</span><strong>{user.semester || 'Not provided'}</strong></div><div><span>Campus</span><strong>{user.campus || 'Not provided'}</strong></div></> : <><div><span>Role</span><strong>{labelRole(user.role)}</strong></div><div><span>Department</span><strong>{user.department || 'Not provided'}</strong></div><div><span>Campus</span><strong>{user.campus || 'Not provided'}</strong></div><div><span>Academic standing</span><strong>{user.role === 'faculty' ? user.qualifications || 'Not provided' : user.passing_year ? `Class of ${user.passing_year}` : 'Not provided'}</strong></div></>}</div>{user.role === 'student' && !!user.expertise?.length && <div className="tag-row interest-tags">{user.expertise.map(item => <span className="topic-tag" key={item}>{item}</span>)}</div>}</section>
      {user.role === 'student' && <AcademicProgressPanel progress={user.academic_progress} />}
      {user.athletics?.university_representative && <AthleteAnalytics athlete={user.athletics} />}
      <section className="panel"><SectionTitle icon={Activity} title="Activity statistics" /><div className="profile-stat-grid"><div><strong>{mine.length}</strong><small>Posts created</small></div><div><strong>{myComments}</strong><small>Comments</small></div><div><strong>{myGuidance}</strong><small>Faculty interactions</small></div><div><strong>{myCollaborations}</strong><small>Collaborations created</small></div><div><strong>{myResources}</strong><small>Resources shared</small></div><div><strong>{savedCount}</strong><small>Saved posts</small></div></div></section>
      <section className="panel profile-activity"><div className="profile-activity-heading"><div><span className="eyebrow">Community activity</span><h2>Posts & discussions</h2><p>Revisit the conversations and resources you shared.</p></div><Link className="button button-secondary button-small" to="/create"><Plus size={15} />New post</Link></div><div className="profile-tabs">{['My posted threads', 'Saved discussions', 'Research contributions', 'Activity history'].map(item => <button key={item} type="button" className={activityTab === item ? 'profile-tab-active' : ''} aria-pressed={activityTab === item} onClick={() => setActivityTab(item)}>{item}</button>)}</div><div className="profile-post-list">{shownPosts.map(post => <ProfileThreadCard key={post.id} post={post} />)}{!shownPosts.length && <div className="profile-post-empty"><MessageCircle size={22} /><strong>Nothing here yet</strong><span>Your discussions will appear here when you contribute.</span></div>}</div></section></div>
      <aside className="profile-side-column"><section className="panel"><SectionTitle icon={UsersRound} title="Community members" /><div className="connection-line"><span>Faculty</span><strong>{users.filter(item => item.role === 'faculty').length}</strong><div className="avatar-stack">{users.filter(item => item.role === 'faculty').slice(0, 4).map(person => <Avatar user={person} size="xs" key={person.id} />)}</div></div><div className="connection-line"><span>Students</span><strong>{users.filter(item => item.role === 'student').length}</strong><div className="avatar-stack">{users.filter(item => item.role === 'student').slice(0, 3).map(person => <Avatar user={person} size="xs" key={person.id} />)}</div></div><div className="connection-line"><span>Alumni</span><strong>{users.filter(item => item.role === 'alumni').length}</strong><div className="avatar-stack">{users.filter(item => item.role === 'alumni').map(person => <Avatar user={person} size="xs" key={person.id} />)}</div></div></section><section className="panel"><SectionTitle icon={Sparkles} title="Skills & interests" /><div className="tag-row">{(user.expertise || []).length ? user.expertise.map(item => <span className="topic-tag" key={item}>{item}</span>) : <span className="muted-small">Add interests in your profile settings.</span>}</div></section></aside></div>
  </div>
}

function RescheduleDialog({ requestItem, faculty, onClose, onSuggest, mode = 'suggest', onSuggestAnother }) {
  const timeValue = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const publishedWindows = consultationWindows(faculty.schedule)
  const allWindows = facultyApprovalWindows(faculty.schedule)
  const preference = requestedSlotPreference(requestItem.requested_slot)
  const approving = mode === 'approve'
  const windows = approving ? allWindows.filter(slot => !preference.day || slot.day === preference.day) : allWindows
  const approvalDays = [...new Set(windows.map(slot => slot.day))]
  const previous = scheduleMinutes(requestItem.suggested_time)
  const previousIndex = windows.findIndex(slot => previous != null && slot.day === requestItem.suggested_day && previous >= slot.start && previous + 30 <= slot.end)
  const [selectedIndex, setSelectedIndex] = useState(approving ? '' : Math.max(0, previousIndex))
  const [time, setTime] = useState(approving ? preference.time != null ? timeValue(preference.time) : '' : previousIndex >= 0 ? requestItem.suggested_time : windows[0] ? timeValue(windows[0].start) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = windows[selectedIndex]
  const selectedDayWindows = selected ? windows.map((slot, index) => ({ slot, index })).filter(({ slot }) => slot.day === selected.day) : []
  const proposedTime = scheduleMinutes(time)
  const timeFits = Boolean(selected && proposedTime != null && proposedTime >= selected.start && proposedTime + 30 <= selected.end)
  const sameCurrentTime = !approving && ['approved', 'rescheduled'].includes(requestItem.status) && selected?.day === requestItem.suggested_day && time === requestItem.suggested_time
  useEffect(() => {
    const closeOnEscape = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  const submit = async event => {
    event.preventDefault()
    if (!selected || busy) return
    if (!timeFits) {
      setError('Choose a 30-minute start time within the selected consultation block.')
      return
    }
    if (sameCurrentTime) {
      setError('Choose a different time from the confirmed consultation.')
      return
    }
    setBusy(true)
    const updated = await onSuggest(requestItem.id, { status: approving ? 'approved' : 'rescheduled', suggested_day: selected.day, suggested_time: time })
    if (updated) onClose()
    else setBusy(false)
  }
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="reschedule-dialog-title">
      <div className="modal-heading"><div><span className="eyebrow">Consultation request</span><h2 id="reschedule-dialog-title">{approving ? requestItem.status === 'approved' ? 'Set confirmed time' : 'Confirm consultation time' : requestItem.status === 'approved' ? 'Reschedule approved consultation' : 'Suggest a new time'}</h2></div><button type="button" className="icon-button" aria-label="Close time selection" onClick={onClose}><X size={18} /></button></div>
      <div className="modal-person"><Avatar user={requestItem.requester} size="sm" /><div><strong>{requestItem.requester?.full_name}</strong><small>{requestItem.topic}</small></div></div>
      {approving && <div className="request-proposal request-proposal-dialog"><Clock3 size={17} /><span><strong>Student prefers</strong>{preferredSlotLabel(requestItem.requested_slot)}</span></div>}
      {!approving && requestItem.status === 'approved' && requestItem.suggested_day && <div className="request-proposal request-proposal-dialog"><CalendarDays size={17} /><span><strong>Current confirmed time</strong>{requestItem.suggested_day} at {scheduleTimeLabel(requestItem.suggested_time)}</span></div>}
      {windows.length ? <form className="stack-form" onSubmit={submit}>
        <p className="reschedule-help">{approving ? faculty.schedule?.length ? 'Choose a consultation day from your published schedule. The meeting must fit inside a 30-minute consultation slot.' : 'No weekly schedule is published yet. Choose a working day and confirm a 30-minute meeting between 8:30 AM and 6:00 PM.' : faculty.schedule?.length ? 'Choose from your published consultation hours. Sending a new time replaces the current approval until the student accepts.' : 'Choose a working day between 8:30 AM and 6:00 PM. The student must accept your new time.'}</p>
        {approving ? <>
          <label>{faculty.schedule?.length ? 'Consultation day' : 'Working day'}<select required value={selected?.day || ''} onChange={event => { const day = event.target.value; const match = windows.findIndex(slot => slot.day === day && preference.time != null && preference.time >= slot.start && preference.time + 30 <= slot.end); const index = match >= 0 ? match : windows.findIndex(slot => slot.day === day); setSelectedIndex(index < 0 ? '' : String(index)); setTime(preference.time != null ? timeValue(preference.time) : index < 0 ? '' : timeValue(windows[index].start)); setError('') }}><option value="">Choose a day</option>{approvalDays.map(day => <option key={day} value={day}>{day}</option>)}</select></label>
          {selected && <p className="reschedule-help">{faculty.schedule?.length ? 'Consultation hours' : 'Working hours'} on {selected.day}: {selectedDayWindows.map(({ slot }) => `${scheduleTimeLabel(timeValue(slot.start))}–${scheduleTimeLabel(timeValue(slot.end))}`).join(', ')}</p>}
          {selectedDayWindows.length > 1 && preference.time == null && <label>Consultation hours<select value={selectedIndex} onChange={event => { const index = Number(event.target.value); setSelectedIndex(event.target.value); setTime(timeValue(windows[index].start)); setError('') }}>{selectedDayWindows.map(({ slot, index }) => <option value={index} key={`${slot.day}-${slot.start}-${index}`}>{scheduleTimeLabel(timeValue(slot.start))}–{scheduleTimeLabel(timeValue(slot.end))}</option>)}</select></label>}
        </> : <label>Available consultation block<select required value={selectedIndex} onChange={event => { const index = Number(event.target.value); setSelectedIndex(event.target.value); setTime(timeValue(windows[index].start)); setError('') }}>{windows.map((slot, index) => <option value={index} key={`${slot.day}-${slot.start}-${index}`}>{slot.day} · {scheduleTimeLabel(timeValue(slot.start))}–{scheduleTimeLabel(timeValue(slot.end))}</option>)}</select></label>}
        {selected && <label>{approving ? 'Confirmed start time' : 'Proposed start time'}<input type="time" required min={timeValue(selected.start)} max={timeValue(selected.end - 30)} readOnly={approving && preference.time != null} value={time} onChange={event => { setTime(event.target.value); setError('') }} /></label>}
        {approving && preference.time != null && selected && !timeFits && <p className="schedule-form-error" role="alert">{scheduleTimeLabel(timeValue(preference.time))} does not fit a 30-minute consultation on {selected.day}. Choose another day or suggest a new time.</p>}
        {approving && preference.time != null && selected && timeFits && <small className="consultation-time-help">The student requested this start time. Choose a different day if needed.</small>}
        {sameCurrentTime && <small className="consultation-time-help">Choose a different start time before sending a new proposal.</small>}
        {error && <p className="schedule-form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>{approving && !timeFits && requestItem.status === 'pending' && publishedWindows.length > 0 && <button type="button" className="button button-secondary" onClick={onSuggestAnother}>Suggest new time</button>}<button type="submit" className="button button-primary" disabled={busy || approving && !timeFits || sameCurrentTime}><CalendarDays size={15} />{busy ? 'Saving…' : approving ? requestItem.status === 'approved' ? 'Save confirmed time' : 'Approve at this time' : 'Send suggested time'}</button></div>
      </form> : <div className="reschedule-empty">
        <p>{approving && faculty.schedule?.length ? preference.day ? `No published consultation hours are available on ${preference.day}. Update your schedule or suggest another day and time.` : 'No consultation hours are published in your weekly schedule. Add a consultation block before approving.' : 'Publish consultation hours before choosing a meeting time.'}</p>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Close</button>{approving && requestItem.status === 'pending' && publishedWindows.length ? <button type="button" className="button button-primary" onClick={onSuggestAnother}>Suggest another time</button> : <Link className="button button-primary" to="/schedule" onClick={onClose}>Edit availability</Link>}</div>
      </div>}
    </section>
  </div>
}

function StudentTimeDialog({ requestItem, onClose, onUpdate }) {
  const windows = facultyApprovalWindows(requestItem.faculty?.schedule)
  const days = [...new Set(windows.map(slot => slot.day))]
  const timeValue = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const hasSuggestion = Boolean(requestItem.suggested_day && requestItem.suggested_time)
  const [day, setDay] = useState('')
  const [windowIndex, setWindowIndex] = useState(0)
  const [time, setTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dayWindows = windows.filter(slot => slot.day === day)
  const selected = dayWindows[windowIndex]
  useEffect(() => {
    const closeOnEscape = event => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  const submit = async event => {
    event.preventDefault()
    if (busy) return
    const proposed = scheduleMinutes(time)
    if (!selected || proposed == null || proposed < selected.start || proposed + 30 > selected.end) {
      setError('Choose a 30-minute start time within the selected consultation block.')
      return
    }
    if (day === requestItem.suggested_day && time === requestItem.suggested_time) {
      setError('Choose a different time. To accept the faculty time, use the button on your request card.')
      return
    }
    setBusy(true)
    const updated = await onUpdate(requestItem.id, { preferred_day: day, preferred_time: time })
    if (updated) onClose()
    else setBusy(false)
  }
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="student-time-dialog-title">
      <div className="modal-heading"><div><span className="eyebrow">Academic guidance</span><h2 id="student-time-dialog-title">{requestItem.status === 'approved' ? 'Reschedule consultation' : 'Request another time'}</h2></div><button type="button" className="icon-button" aria-label="Close time request" onClick={onClose}><X size={18} /></button></div>
      <div className="modal-person"><Avatar user={requestItem.faculty} size="sm" /><div><strong>{requestItem.faculty?.full_name}</strong><small>{requestItem.topic}</small></div></div>
      {hasSuggestion ? <div className="request-proposal request-proposal-dialog"><CalendarDays size={18} /><span><strong>{requestItem.status === 'approved' ? 'Current confirmed time' : 'Faculty suggested'}</strong>{requestItem.suggested_day} at {scheduleTimeLabel(requestItem.suggested_time)}</span></div> : requestItem.status === 'rescheduled' && <p className="reschedule-help request-missing-time">This older request was marked Rescheduled without a specific faculty time. You can send a preferred time, or wait for faculty to propose one.</p>}
      {windows.length ? <form className="stack-form student-time-form" onSubmit={submit}>
        <p className="reschedule-help">{requestItem.faculty?.schedule?.length ? 'Choose a 30-minute time within the faculty member’s published consultation hours.' : 'No weekly schedule is published. Choose a weekday between 8:30 AM and 6:00 PM.'}{requestItem.status === 'approved' ? ' Your current appointment will become pending while faculty reviews the new time.' : ''}</p>
        <label>Preferred day<select required value={day} onChange={event => { setDay(event.target.value); setWindowIndex(0); setTime(''); setError('') }}><option value="">Choose a consultation day</option>{days.map(option => <option key={option} value={option}>{option}</option>)}</select></label>
        {day && <label>Consultation hours<select value={windowIndex} onChange={event => { setWindowIndex(Number(event.target.value)); setTime(''); setError('') }}>{dayWindows.map((slot, index) => <option value={index} key={`${slot.start}-${index}`}>{scheduleTimeLabel(timeValue(slot.start))}–{scheduleTimeLabel(timeValue(slot.end))}</option>)}</select></label>}
        {selected && <label>Preferred start time<input required type="time" min={timeValue(selected.start)} max={timeValue(selected.end - 30)} step="300" value={time} onChange={event => { setTime(event.target.value); setError('') }} /></label>}
        {error && <p className="schedule-form-error" role="alert">{error}</p>}
        <div className="modal-actions student-time-actions"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={busy || !selected}><Send size={15} />{busy ? 'Sending…' : 'Request another time'}</button></div>
      </form> : <div className="reschedule-empty"><p>No consultation hours are currently published. Ask the faculty member to update their schedule before requesting another time.</p><div className="modal-actions"><button type="button" className="button button-secondary" onClick={onClose}>Close</button></div></div>}
    </section>
  </div>
}

export function RequestsPage() {
  const location = useLocation()
  const { user, guidance, isLive, updateGuidance, deleteGuidance, clearGuidanceHistory, refreshGuidance } = useCampusBridge()
  const [modal, setModal] = useState(false)
  const [approvalRequest, setApprovalRequest] = useState(null)
  const [rescheduleRequest, setRescheduleRequest] = useState(null)
  const [studentTimeRequest, setStudentTimeRequest] = useState(null)
  const [confirmCancelId, setConfirmCancelId] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [confirmCompleteId, setConfirmCompleteId] = useState(null)
  const [confirmClearHistory, setConfirmClearHistory] = useState(false)
  const [clearingHistory, setClearingHistory] = useState(false)
  const [actionBusyId, setActionBusyId] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const isFaculty = user.role === 'faculty'
  const list = guidance.filter(item => isFaculty ? item.faculty?.id === user.id : item.requester?.id === user.id)
  const closedCount = list.filter(item => ['cancelled', 'declined', 'completed'].includes(item.status)).length
  useEffect(() => {
    if (!isLive) return
    const refresh = () => { if (document.visibilityState === 'visible') refreshGuidance() }
    refresh()
    const timer = window.setInterval(refresh, 20000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [isLive, refreshGuidance])
  useEffect(() => { const targetId = decodeURIComponent(location.hash.slice(1)); if (targetId) requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }, [location.hash, list.length])
  const refreshRequests = async () => { setRefreshing(true); await refreshGuidance(true); setRefreshing(false) }
  const cancelConsultation = async id => { setActionBusyId(id); const updated = await updateGuidance(id, 'cancelled'); setActionBusyId(null); if (updated) setConfirmCancelId(null) }
  const removeHistory = async id => { setActionBusyId(id); const removed = await deleteGuidance(id); setActionBusyId(null); if (removed) setConfirmDeleteId(null) }
  const completeConsultation = async id => { setActionBusyId(id); const updated = await updateGuidance(id, 'completed'); setActionBusyId(null); if (updated) setConfirmCompleteId(null) }
  const clearHistory = async () => { setClearingHistory(true); const cleared = await clearGuidanceHistory(); setClearingHistory(false); if (cleared) setConfirmClearHistory(false) }
  return <div className="requests-page"><PageHeading eyebrow="Academic guidance" title={isFaculty ? 'Consultation requests' : 'Assistance requests'} description={isFaculty ? 'Review and respond to student requests for your guidance.' : 'Keep track of mentorship and consultation requests you have sent.'} action={user.role === 'student' && <button className="button button-primary" onClick={() => setModal(true)}><Plus size={16} />New request</button>} />
    <div className="request-summary"><Metric icon={CircleHelp} value={list.length} label="Total requests" tone="blue" /><Metric icon={Clock3} value={list.filter(item => item.status === 'pending').length} label="Awaiting response" tone="amber" /><Metric icon={CheckCircle2} value={list.filter(item => item.status === 'approved').length} label="Approved" tone="green" /></div>
    <section className="panel request-list-panel"><div className="list-heading"><div><h2>{isFaculty ? 'Your incoming requests' : 'Your requests'}</h2><p>Request details are shared only with the student and faculty member.</p></div><div className="request-list-heading-actions"><button className="sort-control" type="button" onClick={() => setConfirmClearHistory(true)} disabled={!closedCount || clearingHistory}><Trash2 size={14} />Clear history{closedCount ? ` (${closedCount})` : ''}</button><button className="sort-control" type="button" onClick={refreshRequests} disabled={refreshing || !isLive}><RefreshCw size={14} />{refreshing ? 'Refreshing…' : 'Refresh requests'}</button></div></div>
      {confirmClearHistory && closedCount > 0 && <div className="request-clear-confirm"><div><strong>Clear {closedCount} closed {closedCount === 1 ? 'consultation' : 'consultations'}?</strong><p>Cancelled, declined, and completed requests will disappear from your history. The other person keeps their copy.</p></div><div><button className="button button-secondary button-small" onClick={() => setConfirmClearHistory(false)} disabled={clearingHistory}>Keep history</button><button className="button button-danger-soft button-small" onClick={clearHistory} disabled={clearingHistory}>{clearingHistory ? 'Clearing…' : 'Clear history'}</button></div></div>}
      <div className="request-list">{list.map(item => {
        const other = isFaculty ? item.requester : item.faculty
        const hasSuggestion = Boolean(item.suggested_day && item.suggested_time)
        return <article id={`consultation-${item.id}`} className="request-card" key={item.id}>
          <Avatar user={other} />
          <div className="request-card-body">
            <div className="request-card-title"><div><strong>{item.topic}</strong><small>{isFaculty ? 'From' : 'To'} {other?.full_name} · {other?.department || labelRole(other?.role)}</small></div><div className="request-card-header-controls"><StatusPill status={item.status} /></div></div>
            <p>{item.message}</p>
            <div className="request-card-meta"><span><CalendarDays size={14} />{isFaculty ? 'Student prefers' : 'Your preferred time'}: {preferredSlotLabel(item.requested_slot)}</span><span><Clock3 size={14} />{formatDate(item.created_at)}</span></div>
            {hasSuggestion && ['pending', 'rescheduled', 'approved', 'completed'].includes(item.status) && <div className="request-proposal"><CalendarDays size={16} /><span><strong>{item.status === 'completed' ? 'Completed consultation time' : item.status === 'approved' ? 'Confirmed faculty time' : item.status === 'pending' ? 'Faculty previously suggested' : 'Faculty suggested'}</strong>{item.suggested_day} at {scheduleTimeLabel(item.suggested_time)}</span></div>}
            {!isFaculty && item.status === 'pending' && !hasSuggestion && <p className="request-pending-note">Waiting for a faculty response. If a new time is suggested, it will appear here with an Accept button.</p>}
            {item.status === 'rescheduled' && !hasSuggestion && <div className="request-proposal request-proposal-missing"><CalendarDays size={16} /><span><strong>No faculty time recorded</strong>This request was rescheduled before a specific time was saved.</span></div>}
            {isFaculty && item.status === 'pending' && <div className="request-card-actions"><button className="button button-success button-small" onClick={() => setApprovalRequest(item)}><Check size={14} />Approve</button><button className="button button-secondary button-small" onClick={() => setRescheduleRequest(item)}><CalendarDays size={14} />Suggest new time</button><button className="button button-danger-soft button-small" onClick={() => updateGuidance(item.id, 'declined')}><X size={14} />Decline</button></div>}
            {isFaculty && item.status === 'approved' && <div className="request-card-actions">{!hasSuggestion && <button className="button button-secondary button-small" onClick={() => setApprovalRequest(item)}><CalendarDays size={14} />Set meeting time</button>}<button className="button button-secondary button-small" onClick={() => setRescheduleRequest(item)}><CalendarDays size={14} />Suggest new time</button><button className="button button-success button-small" onClick={() => { setConfirmCompleteId(item.id); setConfirmCancelId(null) }}><Check size={14} />Mark completed</button><button className="button button-danger-soft button-small" onClick={() => { setConfirmCancelId(item.id); setConfirmDeleteId(null); setConfirmCompleteId(null) }}><X size={14} />Cancel consultation</button></div>}
            {isFaculty && item.status === 'rescheduled' && <div className="request-card-actions"><button className="button button-secondary button-small" onClick={() => setRescheduleRequest(item)}><CalendarDays size={14} />{hasSuggestion ? 'Change suggested time' : 'Set suggested time'}</button><button className="button button-danger-soft button-small" onClick={() => { setConfirmCancelId(item.id); setConfirmDeleteId(null) }}><X size={14} />Cancel consultation</button></div>}
            {!isFaculty && item.status === 'rescheduled' && <div className="request-card-actions">{hasSuggestion && <button className="button button-success button-small" onClick={() => updateGuidance(item.id, 'approved')}><Check size={14} />Accept faculty time</button>}<button className="button button-secondary button-small" onClick={() => setStudentTimeRequest(item)}><CalendarDays size={14} />Request another time</button><button className="button button-danger-soft button-small" onClick={() => updateGuidance(item.id, 'cancelled')}>Cancel request</button></div>}
            {!isFaculty && item.status === 'pending' && <div className="request-card-actions"><button className="button button-danger-soft button-small" onClick={() => updateGuidance(item.id, 'cancelled')}>Cancel request</button></div>}
            {!isFaculty && item.status === 'approved' && <div className="request-card-actions"><button className="button button-secondary button-small" onClick={() => setStudentTimeRequest(item)}><CalendarDays size={14} />Request new time</button><button className="button button-success button-small" onClick={() => { setConfirmCompleteId(item.id); setConfirmCancelId(null) }}><Check size={14} />Mark completed</button><button className="button button-danger-soft button-small" onClick={() => { setConfirmCancelId(item.id); setConfirmDeleteId(null); setConfirmCompleteId(null) }}><X size={14} />Cancel consultation</button></div>}
            {['cancelled', 'declined', 'completed'].includes(item.status) && <div className="request-card-actions"><button className="button button-secondary button-small" onClick={() => { setConfirmDeleteId(item.id); setConfirmCancelId(null); setConfirmCompleteId(null) }}><Trash2 size={14} />Remove from history</button></div>}
            {confirmCompleteId === item.id && <div className="request-action-confirm request-complete-confirm"><div><strong>Mark this consultation completed?</strong><p>Use this after the meeting has taken place. Both people will see it as completed.</p></div><div><button className="button button-secondary button-small" onClick={() => setConfirmCompleteId(null)} disabled={actionBusyId === item.id}>Keep approved</button><button className="button button-success button-small" onClick={() => completeConsultation(item.id)} disabled={actionBusyId === item.id}>{actionBusyId === item.id ? 'Saving…' : 'Mark completed'}</button></div></div>}
            {confirmCancelId === item.id && <div className="request-action-confirm"><div><strong>Cancel this consultation?</strong><p>The meeting time will no longer be confirmed for either person.</p></div><div><button className="button button-secondary button-small" onClick={() => setConfirmCancelId(null)} disabled={actionBusyId === item.id}>Keep meeting</button><button className="button button-danger-soft button-small" onClick={() => cancelConsultation(item.id)} disabled={actionBusyId === item.id}>{actionBusyId === item.id ? 'Cancelling…' : 'Yes, cancel'}</button></div></div>}
            {confirmDeleteId === item.id && <div className="request-action-confirm"><div><strong>Remove from your history?</strong><p>This removes the request from your list only. The other person can still see their copy.</p></div><div><button className="button button-secondary button-small" onClick={() => setConfirmDeleteId(null)} disabled={actionBusyId === item.id}>Keep it</button><button className="button button-danger-soft button-small" onClick={() => removeHistory(item.id)} disabled={actionBusyId === item.id}>{actionBusyId === item.id ? 'Removing…' : 'Remove'}</button></div></div>}
          </div>
        </article>
      })}
        {!list.length && <div className="empty-state"><CircleHelp size={27} /><strong>No requests yet</strong><p>{isFaculty ? 'New student requests will appear here.' : user.role === 'student' ? 'Browse the faculty directory to request academic guidance.' : 'Student consultation requests are available to student accounts.'}</p>{user.role === 'student' && <Link className="button button-primary button-small" to="/directory">Browse faculty</Link>}</div>}
      </div></section>
    {approvalRequest && <RescheduleDialog key={`approve-${approvalRequest.id}`} mode="approve" requestItem={approvalRequest} faculty={user} onClose={() => setApprovalRequest(null)} onSuggest={updateGuidance} onSuggestAnother={() => { setRescheduleRequest(approvalRequest); setApprovalRequest(null) }} />}
    {rescheduleRequest && <RescheduleDialog key={rescheduleRequest.id} requestItem={rescheduleRequest} faculty={user} onClose={() => setRescheduleRequest(null)} onSuggest={updateGuidance} />}
    {studentTimeRequest && <StudentTimeDialog key={studentTimeRequest.id} requestItem={studentTimeRequest} onClose={() => setStudentTimeRequest(null)} onUpdate={updateGuidance} />}
    {modal && <ConsultationRequestDialog onClose={() => setModal(false)} />}
  </div>
}

export function SavedPage() {
  const { posts } = useCampusBridge()
  const saved = posts.filter(item => item.saved)
  return <div className="saved-page"><PageHeading eyebrow="Your library" title="Saved discussions" description="Keep useful questions, guidance, and research opportunities close at hand." /><div className="post-list">{saved.map(post => <PostCard key={post.id} post={post} />)}{!saved.length && <div className="empty-state panel"><Bookmark size={27} /><strong>No saved discussions</strong><p>Use the bookmark on any post to save it for later.</p><Link className="button button-primary button-small" to="/">Explore the feed</Link></div>}</div></div>
}

export function NotificationsPage() {
  const { notificationItems, notificationReadKeys, notificationReadReady, markNotificationsRead, dismissNotifications, notify } = useCampusBridge()
  const [confirmClear, setConfirmClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const readKeys = new Set(notificationReadKeys)
  const icons = { guidance: CircleHelp, collaboration: BriefcaseBusiness, welcome: GraduationCap }
  const markRead = keys => markNotificationsRead(keys).catch(error => notify(error.message || 'Could not mark notifications as read.', 'error'))
  const dismiss = async keys => {
    setBusy(true)
    try {
      await dismissNotifications(keys)
      setConfirmClear(false)
      notify(keys.length === 1 ? 'Notification removed from your inbox.' : 'Notification inbox cleared.')
    } catch (error) {
      notify(error.message || 'Could not clear notifications.', 'error')
    } finally {
      setBusy(false)
    }
  }
  return <div className="notifications-page">
    <PageHeading eyebrow="Stay in the loop" title="Notifications" description="Updates about consultations, academic discussions, and collaboration." action={<div className="notification-heading-actions"><button type="button" className="button button-secondary" disabled={!notificationReadReady || busy || !notificationItems.some(item => !readKeys.has(item.key))} onClick={() => markRead(notificationItems.filter(item => !readKeys.has(item.key)).map(item => item.key))}><Check size={15} />Mark all as read</button><button type="button" className="button button-secondary notification-clear-button" disabled={!notificationReadReady || busy || !notificationItems.length} onClick={() => setConfirmClear(true)}><Trash2 size={15} />Clear all</button></div>} />
    {confirmClear && <div className="notification-clear-confirm" role="group" aria-label="Clear notification inbox"><div><strong>Clear your notification inbox?</strong><p>This removes notifications from your inbox. Your requests and posts stay available.</p></div><div className="notification-clear-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={() => setConfirmClear(false)}>Keep notifications</button><button type="button" className="button button-danger-soft" disabled={busy} onClick={() => dismiss(notificationItems.map(item => item.key))}>Clear {notificationItems.length} {notificationItems.length === 1 ? 'notification' : 'notifications'}</button></div></div>}
    <section className="panel notification-list">{notificationItems.length ? notificationItems.map(item => { const Icon = icons[item.kind]; return <div className="notification-row" key={item.key}><Link to={item.to} className="notification-item" onClick={() => { if (!readKeys.has(item.key)) markRead([item.key]) }}><span className="notification-icon"><Icon size={17} /></span><div><strong>{item.title}</strong><p>{item.text}</p><small>{formatDate(item.time)}</small></div>{notificationReadReady && !readKeys.has(item.key) && <i className="notification-unread" />}</Link><button type="button" className="notification-delete" aria-label={`Delete notification: ${item.title}`} title="Delete notification" disabled={busy} onClick={() => dismiss([item.key])}><Trash2 size={16} /></button></div> }) : <div className="notification-empty"><span className="notification-empty-icon"><Bell size={22} /></span><strong>Your inbox is clear</strong><p>New updates will appear here when there is something to see.</p></div>}</section>
  </div>
}

function OAuthConnections() {
  const { notify } = useCampusBridge()
  const [providers, setProviders] = useState([])
  useEffect(() => { request('/auth/providers', {}, null).then(data => setProviders(data.providers)).catch(() => {}) }, [])
  const connect = async provider => {
    try { const data = await postJson(`/auth/oauth/${provider}/link`, {}); window.location.assign(data.url) }
    catch (error) { notify(error.message, 'error') }
  }
  if (!providers.length) return null
  return <section className="academic-edit-section"><strong>University sign-in</strong><p>Link your own university account to sign in with Google or Microsoft. Linking does not change your role or approval status.</p>{new URLSearchParams(window.location.search).get('oauth') === 'linked' && <p role="status">University account linked successfully.</p>}<div className="external-auth">{providers.map(provider => <button type="button" className="button button-secondary" key={provider} onClick={() => connect(provider)}>Link {provider === 'google' ? 'Google' : 'Microsoft'}</button>)}</div></section>
}

function ProfileBannerEditor() {
  const { user, notify, updateProfileCover } = useCampusBridge()
  const profileCoverTheme = user.profile_cover?.theme || 'blue'
  const profileCoverImageUrl = user.profile_cover?.image_url || null
  const profileCoverWidth = user.profile_cover?.width || 1600
  const profileCoverHeight = user.profile_cover?.height || 177
  const [coverDraftTheme, setCoverDraftTheme] = useState(profileCoverTheme)
  const [coverDraftWidth, setCoverDraftWidth] = useState(String(profileCoverWidth))
  const [coverDraftHeight, setCoverDraftHeight] = useState(String(profileCoverHeight))
  const [coverDraftImageFile, setCoverDraftImageFile] = useState(null)
  const [coverDraftImageUrl, setCoverDraftImageUrl] = useState(profileCoverImageUrl)
  const [coverRemoveImage, setCoverRemoveImage] = useState(false)
  const [coverSaving, setCoverSaving] = useState(false)
  const saveProfileCover = async () => {
    const width = Number(coverDraftWidth)
    const height = Number(coverDraftHeight)
    if (!Number.isInteger(width) || width < 320 || width > 2400 || !Number.isInteger(height) || height < 100 || height > 500) {
      notify('Set a width from 320 to 2400 px and a height from 100 to 500 px.', 'error')
      return
    }
    setCoverSaving(true)
    try { await updateProfileCover({ theme: coverDraftTheme, width, height, image: coverDraftImageFile, removeImage: coverRemoveImage }) } catch {} finally { setCoverSaving(false) }
  }
  const coverHasChanges = coverDraftTheme !== profileCoverTheme || Number(coverDraftWidth) !== profileCoverWidth || Number(coverDraftHeight) !== profileCoverHeight || Boolean(coverDraftImageFile) || coverRemoveImage
  const selectCoverImage = event => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) { notify('Choose an image no larger than 2 MB.', 'error'); event.target.value = ''; return }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { notify('Choose a PNG, JPG, or WebP image.', 'error'); event.target.value = ''; return }
    setCoverDraftImageFile(file)
    setCoverDraftImageUrl(URL.createObjectURL(file))
    setCoverRemoveImage(false)
    event.target.value = ''
  }
  useEffect(() => {
    setCoverDraftTheme(profileCoverTheme)
    setCoverDraftWidth(String(profileCoverWidth))
    setCoverDraftHeight(String(profileCoverHeight))
    setCoverDraftImageFile(null)
    setCoverDraftImageUrl(profileCoverImageUrl)
    setCoverRemoveImage(false)
  }, [profileCoverTheme, profileCoverImageUrl, profileCoverWidth, profileCoverHeight])
  useEffect(() => () => { if (coverDraftImageUrl?.startsWith('blob:')) URL.revokeObjectURL(coverDraftImageUrl) }, [coverDraftImageUrl])
  return (
    <section className="academic-edit-section profile-banner-editor">
      <div className="admin-toolbar"><div><h2>Profile banner</h2><p>Choose a background for your own profile. Other users keep their own banners.</p></div></div>
      <div className="cover-editor-grid">
        <div className="cover-editor-controls">
          <div className="cover-theme-grid" role="group" aria-label="Choose your profile background">
            {profileCoverOptions.map(({ theme, label }) => <button type="button" key={theme} className={`cover-theme-choice ${coverDraftTheme === theme ? 'cover-theme-selected' : ''}`} aria-pressed={coverDraftTheme === theme} onClick={() => setCoverDraftTheme(theme)}><span className={`cover-theme-swatch profile-cover-${theme}`} /><span className="cover-theme-label">{label}</span></button>)}
          </div>
          <label className="cover-upload-field">Cover image <input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectCoverImage} /><small>PNG, JPG, or WebP · up to 2 MB. Recommended image size: 1600 × 300 px.</small></label>
          <div className="cover-size-fields">
            <label>Width (px)<input type="number" min="320" max="2400" step="1" value={coverDraftWidth} onChange={event => setCoverDraftWidth(event.target.value)} /></label>
            <label>Height (px)<input type="number" min="100" max="500" step="1" value={coverDraftHeight} onChange={event => setCoverDraftHeight(event.target.value)} /></label>
          </div>
          {coverDraftImageUrl && <button type="button" className="text-button text-danger cover-remove-button" onClick={() => { setCoverDraftImageFile(null); setCoverDraftImageUrl(null); setCoverRemoveImage(Boolean(profileCoverImageUrl)) }}>Remove uploaded image</button>}
        </div>
        <div className="cover-theme-preview-wrap">
          <ProfileCover cover={{ theme: coverDraftTheme }} className="profile-cover admin-cover-preview" label="CampusBridge · Your academic journey" imageUrl={coverDraftImageUrl} width={Number(coverDraftWidth) || profileCoverWidth} height={Math.min(Number(coverDraftHeight) || profileCoverHeight, 180)} />
          <span className="cover-size-caption">Displays up to {coverDraftWidth || '—'} × {coverDraftHeight || '—'} px</span>
          <button type="button" className="button button-primary" onClick={saveProfileCover} disabled={coverSaving || !coverHasChanges}><Check size={15} />{coverSaving ? 'Saving…' : 'Save banner'}</button>
        </div>
      </div>
    </section>
  )
}

export function SettingsPage() {
  const { user, updateProfile, updateProfilePhoto, notify, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses, ...(user.campus && !directoryFilters.campuses.includes(user.campus) ? [user.campus] : [])]
  const [form, setForm] = useState({ full_name: user.full_name || '', campus: user.campus || 'Main Campus', department: user.department || '', bio: user.bio || '', program: user.program || '', semester: user.semester || '', passing_year: user.passing_year || '', expertise: (user.expertise || []).join(', ') })
  const [academicForm, setAcademicForm] = useState({ current_cgpa: user.academic_progress?.current_cgpa ?? '', credits_completed: user.academic_progress?.credits_completed ?? '', total_credits: user.academic_progress?.total_credits ?? '' })
  const [athleteEnabled, setAthleteEnabled] = useState(Boolean(user.athletics?.university_representative))
  const [sportsForm, setSportsForm] = useState(() => (user.athletics?.sports?.length ? user.athletics.sports : [{ name: '', competitions: 0, medals: { gold: 0, silver: 0, bronze: 0 }, record: '' }]).map(item => ({ name: item.name || '', competitions: item.competitions ?? 0, medals: { gold: item.medals?.gold ?? 0, silver: item.medals?.silver ?? 0, bronze: item.medals?.bronze ?? 0 }, record: item.personal_best || item.record || '' })))
  const [annualForm, setAnnualForm] = useState(() => (user.athletics?.annual_competitions || []).map(item => ({ year: item.year, count: item.count })))
  const updateSport = (index, key, value) => setSportsForm(rows => rows.map((sport, row) => row === index ? { ...sport, [key]: value } : sport))
  const updateSportMedal = (index, medal, value) => setSportsForm(rows => rows.map((sport, row) => row === index ? { ...sport, medals: { ...sport.medals, [medal]: value } } : sport))
  const [saving, setSaving] = useState(false)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  useEffect(() => {
    if (!photoFile) { setPhotoPreview(''); return }
    const previewUrl = URL.createObjectURL(photoFile)
    setPhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [photoFile])
  const selectProfilePhoto = event => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { notify('Choose a PNG, JPG, or WebP profile photo.', 'error'); event.target.value = ''; return }
    if (file.size > 10 * 1024 * 1024) { notify('Profile photos must be 10 MB or smaller.', 'error'); event.target.value = ''; return }
    setPhotoFile(file)
    event.target.value = ''
  }
  const savePhoto = async () => {
    if (!photoFile) return
    setPhotoBusy(true)
    try { await updateProfilePhoto(photoFile); setPhotoFile(null) } catch {} finally { setPhotoBusy(false) }
  }
  const removePhoto = async () => {
    setPhotoBusy(true)
    try { await updateProfilePhoto(null, true) } catch {} finally { setPhotoBusy(false) }
  }
const save = async event => { event.preventDefault(); if (new Set(annualForm.map(row => Number(row.year))).size !== annualForm.length) { notify('Enter each participation year only once.', 'error'); return } setSaving(true); try { await updateProfile({ ...form, expertise: form.expertise.split(',').map(item => item.trim()).filter(Boolean), ...(user.role === 'student' ? { academic_progress: Object.fromEntries(Object.entries(academicForm).map(([key, value]) => [key, value === '' ? null : Number(value)])), athletics: { ...user.athletics, annual_competitions: annualForm.map(row => ({ year: Number(row.year), count: Number(row.count) })).sort((a, b) => a.year - b.year), years_active: annualForm.filter(row => Number(row.count) > 0).length, university_representative: athleteEnabled, sports: athleteEnabled ? sportsForm.filter(sport => sport.name.trim()).map(sport => ({ name: sport.name.trim(), competitions: Number(sport.competitions) || 0, medals: { gold: Number(sport.medals.gold) || 0, silver: Number(sport.medals.silver) || 0, bronze: Number(sport.medals.bronze) || 0 }, record: sport.record.trim() })) : (user.athletics?.sports || []) } } : {}) }) } catch {} finally { setSaving(false) } }
  return <div className="settings-page"><PageHeading eyebrow="Account preferences" title="Profile settings" description="Keep your academic identity and contact information up to date." /><form className="settings-grid" onSubmit={save}><section className="panel settings-main"><SectionTitle icon={UsersRound} title="Public profile" /><div className="settings-avatar"><Avatar user={photoPreview ? { ...user, profile_image_url: photoPreview } : user} size="lg" /><div className="settings-avatar-copy"><strong>{user.full_name}</strong><small><RoleBadge user={user} /></small><small className="profile-photo-hint">PNG, JPG, or WebP · maximum 10 MB.</small></div><div className="settings-avatar-actions"><div className="profile-photo-controls"><label className="button button-secondary button-small profile-photo-picker"><Camera size={13} />Choose photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={selectProfilePhoto} aria-label="Choose a profile photo" /></label>{photoFile && <><button type="button" className="button button-primary button-small" onClick={savePhoto} disabled={photoBusy}>{photoBusy ? 'Uploading…' : 'Upload photo'}</button><button type="button" className="text-button" onClick={() => setPhotoFile(null)} disabled={photoBusy}>Cancel</button></>}{user.profile_image_url && !photoFile && <button type="button" className="text-button text-danger" onClick={removePhoto} disabled={photoBusy}>{photoBusy ? 'Removing…' : 'Remove photo'}</button>}</div></div></div><div className="stack-form"><label>Full name<input required value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} /></label><label>University email<input value={user.email} readOnly /><small>Contact an administrator to change your university email.</small></label><label>Campus<select value={form.campus} onChange={e => setForm({ ...form, campus: e.target.value })}>{campuses.filter(item => item !== 'All Campuses').map(item => <option key={item}>{item}</option>)}</select></label><label>Department<input list="directory-departments" value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} placeholder="Your department" /><datalist id="directory-departments">{directoryFilters.departments.map(item => <option key={item} value={item} />)}</datalist></label>{user.role === 'student' && <><label>Degree program<input value={form.program} onChange={e => setForm({ ...form, program: e.target.value })} /></label><label>Current semester<input value={form.semester} onChange={e => setForm({ ...form, semester: e.target.value })} placeholder="Semester 7" /></label></>}{user.role === 'alumni' && <label>Passing year<input value={form.passing_year} onChange={e => setForm({ ...form, passing_year: e.target.value })} /></label>}<label>About you<textarea rows="5" maxLength={600} value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} placeholder="Share your academic interests and what you are looking to connect about…" /></label><label>Skills and research interests<input value={form.expertise} onChange={e => setForm({ ...form, expertise: e.target.value })} placeholder="Machine Learning, Data Science" /><small>Separate interests with commas.</small></label></div>{user.role === 'student' && <section className="academic-edit-section"><div><strong>Academic progress</strong><small>Enter figures from your latest unofficial transcript. Saving updates this semester’s record; update it after each semester.</small></div><div className="academic-edit-grid"><label>Current CGPA<input type="number" min="0" max="10" step="0.01" value={academicForm.current_cgpa} onChange={e => setAcademicForm({ ...academicForm, current_cgpa: e.target.value })} placeholder="0.00" /></label><label>Credits completed<input type="number" min="0" max="1000" step="1" value={academicForm.credits_completed} onChange={e => setAcademicForm({ ...academicForm, credits_completed: e.target.value })} placeholder="0" /></label><label>Total degree credits<input type="number" min="0" max="1000" step="1" value={academicForm.total_credits} onChange={e => setAcademicForm({ ...academicForm, total_credits: e.target.value })} placeholder="0" /></label></div></section>}<section className="academic-edit-section athlete-edit-section"><div><strong>Sports participation</strong><small>Enable this only if you represent your university. Enter your sports; competition and medal counts start at zero and can be updated as records are earned.</small></div><label className="setting-toggle"><span><strong>University athlete</strong><small>Display sports analytics on your profile</small></span><input type="checkbox" checked={athleteEnabled} onChange={e => setAthleteEnabled(e.target.checked)} /></label>{athleteEnabled && <div className="athlete-sports-editor">{sportsForm.map((sport, index) => <div className="athlete-sport-edit-row" key={index}><label>Sport<input value={sport.name} onChange={e => updateSport(index, 'name', e.target.value)} placeholder="Swimming" /></label><label>Competitions<input type="number" min="0" value={sport.competitions} onChange={e => updateSport(index, 'competitions', e.target.value)} /></label>{['gold', 'silver', 'bronze'].map(medal => <label key={medal}>{medal[0].toUpperCase() + medal.slice(1)} medals<input type="number" min="0" value={sport.medals[medal]} onChange={e => updateSportMedal(index, medal, e.target.value)} /></label>)}<label className="athlete-record-input">Competition / performance record<input value={sport.record} onChange={e => updateSport(index, 'record', e.target.value)} placeholder="Event, result, or personal best" /></label><button type="button" className="text-button text-danger" onClick={() => setSportsForm(rows => rows.filter((_, row) => row !== index))}>Remove sport</button></div>)}<button type="button" className="button button-secondary button-small" onClick={() => setSportsForm(rows => [...rows, { name: '', competitions: 0, medals: { gold: 0, silver: 0, bronze: 0 }, record: '' }])}><Plus size={14} />Add sport</button><AnnualParticipationEditor rows={annualForm} onChange={setAnnualForm} /></div>}</section><ProfileBannerEditor /><OAuthConnections /><div className="settings-actions"><button className="button button-primary" disabled={saving}><Check size={15} />{saving ? 'Saving…' : 'Save changes'}</button></div></section>
      <aside className="settings-side"><section className="panel"><SectionTitle icon={ShieldCheck} title="Account security" /><p className="muted-small">Passwords use salted hashes. Access tokens expire after 15 minutes; refresh sessions rotate securely and end when you sign out.</p><div className="security-row"><span>Account role</span><strong>{labelRole(user.role)}</strong></div><div className="security-row"><span>Account status</span><strong className="status-ok">Active</strong></div>{user.role === 'faculty' && <div className="security-row"><span>Faculty profile</span><strong className={user.verified ? 'status-ok' : 'status-pending'}>{user.verified ? 'Verified' : 'Pending review'}</strong></div>}</section><section className="panel"><SectionTitle icon={Bell} title="Notifications" /><label className="setting-toggle"><span><strong>Consultation updates</strong><small>When a request is approved or rescheduled</small></span><input type="checkbox" defaultChecked /></label><label className="setting-toggle"><span><strong>Discussion activity</strong><small>Comments on your academic posts</small></span><input type="checkbox" defaultChecked /></label></section></aside></form></div>
}

export function SchedulePage() {
  const { user, guidance, updateProfile, updateGuidance, directoryFilters } = useCampusBridge()
  const [approvalRequest, setApprovalRequest] = useState(null)
  const [rescheduleRequest, setRescheduleRequest] = useState(null)
  const campuses = ['All Campuses', ...directoryFilters.campuses, ...(user.campus && !directoryFilters.campuses.includes(user.campus) ? [user.campus] : [])]
  const [status, setStatus] = useState(user.availability || 'busy')
  const availabilityOptions = directoryFilters.availability.some(item => item.value === status) ? directoryFilters.availability : [{ value: status, label: status.replace(/^custom-/, '').replace(/-/g, ' ') }, ...directoryFilters.availability]
  const [room, setRoom] = useState(user.room || '')
  const [building, setBuilding] = useState(user.building || '')
  const [officeExtension, setOfficeExtension] = useState(user.office_extension || '')
  const [campus, setCampus] = useState(user.campus || 'Main Campus')
  const [preferences, setPreferences] = useState(user.consultation_preferences || ['student_consultations', 'fyp_supervision'])
  const [responseTime, setResponseTime] = useState(user.response_time || 'Within 24 hours')
  const [day, setDay] = useState('Monday')
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('11:00')
  const [label, setLabel] = useState('Office hours')
  const [kind, setKind] = useState('consultation')
  const [course, setCourse] = useState('')
  const [blockRoom, setBlockRoom] = useState('')
  const [blockError, setBlockError] = useState('')
  const [dayOffError, setDayOffError] = useState('')
  const [saving, setSaving] = useState(false)
  const schedule = user.schedule || []
  const days = weekdays
  const daysOff = new Set(schedule.filter(item => item.off).map(item => item.day))
  const requests = guidance.filter(item => item.faculty?.id === user.id && item.status === 'pending')
  const save = async () => { setSaving(true); try { await updateProfile({ availability: status, room, building, office_extension: officeExtension, campus, schedule, consultation_preferences: preferences, response_time: responseTime }) } catch {} finally { setSaving(false) } }
  const togglePreference = (key, checked) => { const next = checked ? [...new Set([...preferences, key])] : preferences.filter(item => item !== key); setPreferences(next); updateProfile({ consultation_preferences: next }).catch(() => {}) }
  const toggleDayOff = async (weekDay, checked) => {
    setDayOffError('')
    if (checked && schedule.some(item => item.day === weekDay && !item.off)) { setDayOffError(`Remove ${weekDay}'s schedule blocks before marking it as a day off.`); return }
    const next = checked ? [...schedule, { day: weekDay, off: true }] : schedule.filter(item => !(item.day === weekDay && item.off))
    try { await updateProfile({ schedule: next }); if (checked && day === weekDay) setDay(days.find(item => !next.some(slot => slot.day === item && slot.off)) || weekDay) }
    catch {}
  }
  const addBlock = async () => {
    setBlockError('')
    const start = scheduleMinutes(startTime)
    const end = scheduleMinutes(endTime)
    if (!label.trim()) { setBlockError('Enter a name for this schedule block.'); return }
    if (daysOff.has(day)) { setBlockError('Choose a working day before adding a schedule block.'); return }
    if (start == null || end == null || start < scheduleStartMinutes || end > scheduleEndMinutes || end <= start) { setBlockError('Choose times between 8:30 AM and 6:00 PM, with the end later than the start.'); return }
    const next = [...schedule, { day, start_time: startTime, end_time: endTime, label: label.trim(), kind, ...(course.trim() ? { course: course.trim() } : {}), ...(blockRoom.trim() ? { room: blockRoom.trim() } : {}) }]
    try { await updateProfile({ schedule: next }); setCourse(''); setBlockRoom('') }
    catch {}
  }
  const removeBlock = index => updateProfile({ schedule: schedule.filter((_, itemIndex) => itemIndex !== index) }).catch(() => {})
  return <div className="schedule-page"><PageHeading eyebrow="Faculty workspace" title="Availability & schedule" description={user.verified ? 'Keep your office hours current and manage student consultation requests.' : 'Your faculty profile is awaiting verification. You can prepare your schedule while it is reviewed.'} action={<span className={`availability-switch availability-${status}`}><span><i />{availabilityOptions.find(item => item.value === status)?.label || status}</span><select aria-label="Update availability" value={status} onChange={e => setStatus(e.target.value)}>{availabilityOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></span>} />
    <div className="schedule-metrics"><Metric icon={Clock3} value={schedule.filter(item => item.kind === 'consultation').length} label="Office hour blocks" tone="blue" /><Metric icon={CircleHelp} value={requests.length} label="Pending consultations" tone="violet" /><Metric icon={BookOpen} value={schedule.filter(item => item.kind === 'lecture').length} label="Lecture blocks" tone="green" /><Metric icon={FlaskConical} value={schedule.filter(item => item.kind === 'research').length} label="Research blocks" tone="amber" /></div>
    <div className="schedule-workspace"><aside className="schedule-sidebar"><section className="panel"><SectionTitle icon={MapPin} title="Office location" /><label className="compact-label">Room number<input value={room} onChange={e => setRoom(e.target.value)} placeholder="e.g. Room 304" /></label><label className="compact-label">Building<input value={building} onChange={e => setBuilding(e.target.value)} placeholder="Faculty building" /></label><label className="compact-label">Office extension<input value={officeExtension} onChange={e => setOfficeExtension(e.target.value)} placeholder="Official extension" /></label><label className="compact-label">Campus<select value={campus} onChange={e => setCampus(e.target.value)}>{campuses.filter(item => item !== 'All Campuses').map(item => <option key={item}>{item}</option>)}</select></label><button className="button button-primary full-width" onClick={save} disabled={saving}><Check size={15} />{saving ? 'Saving…' : 'Save office details'}</button></section><section className="panel"><SectionTitle icon={Settings} title="Consultation preferences" /><label className="setting-toggle"><span><strong>Student consultations</strong><small>Academic guidance requests</small></span><input type="checkbox" checked={preferences.includes('student_consultations')} onChange={e => togglePreference('student_consultations', e.target.checked)} /></label><label className="setting-toggle"><span><strong>FYP supervision</strong><small>Final year project support</small></span><input type="checkbox" checked={preferences.includes('fyp_supervision')} onChange={e => togglePreference('fyp_supervision', e.target.checked)} /></label><label className="setting-toggle"><span><strong>Research collaboration</strong><small>Cross-department requests</small></span><input type="checkbox" checked={preferences.includes('research_collaboration')} onChange={e => togglePreference('research_collaboration', e.target.checked)} /></label><label className="setting-toggle"><span><strong>Alumni networking</strong><small>Professional and career guidance</small></span><input type="checkbox" checked={preferences.includes('alumni_networking')} onChange={e => togglePreference('alumni_networking', e.target.checked)} /></label><label className="compact-label">Typical response time<select value={responseTime} onChange={e => { setResponseTime(e.target.value); updateProfile({ response_time: e.target.value }).catch(() => {}) }}><option>Within 24 hours</option><option>Within 2 days</option><option>Within a week</option></select></label></section><section className="panel student-preview"><SectionTitle icon={Eye} title="Student-facing preview" /><div className="preview-mini"><Avatar user={user} size="sm" /><div><strong>{user.full_name}</strong><small>{user.designation || 'Faculty member'} · {user.department}</small></div><StatusPill status={status} label={availabilityOptions.find(item => item.value === status)?.label} /></div><p><MapPin size={13} />{room ? `${room}, ` : ''}{campus} · responds {responseTime.toLowerCase()}</p><Link to={`/faculty/${user.id}`} state={{ returnTo: 'schedule' }} className="button button-secondary full-width">View your profile</Link></section></aside>
      <div className="schedule-main"><section className="panel calendar-panel"><div className="calendar-heading"><div><h2>Weekly availability & teaching schedule</h2><p>The editor shows 8:30 AM–6:00 PM across all seven days.</p></div><span className="calendar-range"><CalendarDays size={14} />Weekly schedule</span></div><div className="calendar-legend"><span><i className="legend-lecture" />Lecture / teaching</span><span><i className="legend-consult" />Consultation</span><span><i className="legend-research" />Research meeting</span></div><div className="weekly-days-off"><div><strong>Weekly days off</strong><small>Mark non-working days. Remove their schedule blocks first.</small></div><div className="days-off-options">{days.map(weekDay => <label key={weekDay} className={daysOff.has(weekDay) ? 'day-off-selected' : ''}><input type="checkbox" checked={daysOff.has(weekDay)} onChange={e => toggleDayOff(weekDay, e.target.checked)} /><span>{weekDay.slice(0, 3)}</span></label>)}</div></div>{dayOffError && <p className="schedule-form-error days-off-error" role="alert">{dayOffError}</p>}<WeeklySchedule schedule={schedule} onRemove={removeBlock} />
      <div className="add-block-form"><div className="add-block-title"><Plus size={16} /><strong>Add a time block</strong></div><div className="add-block-controls"><label>Day<select value={day} onChange={e => setDay(e.target.value)}>{days.filter(item => !daysOff.has(item)).map(item => <option key={item}>{item}</option>)}</select></label><label>Start time<input type="time" min="08:30" max="18:00" value={startTime} onChange={e => setStartTime(e.target.value)} /></label><label>End time<input type="time" min="08:30" max="18:00" value={endTime} onChange={e => setEndTime(e.target.value)} /></label><label>Event name<input value={label} onChange={e => setLabel(e.target.value)} placeholder="Office hours, lecture, counselling…" /></label><label>Event type<select value={kind} onChange={e => setKind(e.target.value)}><option value="consultation">Office hours / consultation</option><option value="lecture">Lecture / teaching</option><option value="research">Research meeting</option></select></label><label>Course name (optional)<input value={course} onChange={e => setCourse(e.target.value)} placeholder="e.g. CS 401" /></label><label>Classroom / location (optional)<input value={blockRoom} onChange={e => setBlockRoom(e.target.value)} placeholder="e.g. Room 401, Block C" /></label><button className="button button-primary button-small add-schedule-block" onClick={addBlock} disabled={days.every(item => daysOff.has(item))}><Plus size={14} />Add block</button></div>{blockError && <p className="schedule-form-error" role="alert">{blockError}</p>}</div><div className="calendar-footer"><span><i />Schedule changes are saved to your faculty profile.</span><button className="button button-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Publish schedule'}</button></div></section>
        <section className="panel queue-panel"><div className="list-heading"><div><SectionTitle icon={CircleHelp} title="Upcoming consultation requests" /><p>{requests.length} pending approval</p></div><Link to="/requests" className="text-button">View all</Link></div>{requests.length ? requests.map(item => <div className="queue-row" key={item.id}><Avatar user={item.requester} size="sm" /><div><strong>{item.requester?.full_name}</strong><small>{item.topic}</small><span><Clock3 size={12} />{item.requested_slot}</span></div><div className="queue-actions"><button className="button button-success button-small" onClick={() => setApprovalRequest(item)}><Check size={13} />Approve</button><button className="button button-danger-soft button-small" onClick={() => updateGuidance(item.id, 'declined')}><X size={13} />Decline</button></div></div>) : <div className="empty-inline">No pending requests. New student requests will appear here.</div>}</section></div></div>
    {approvalRequest && <RescheduleDialog key={`schedule-approve-${approvalRequest.id}`} mode="approve" requestItem={approvalRequest} faculty={user} onClose={() => setApprovalRequest(null)} onSuggest={updateGuidance} onSuggestAnother={() => { setRescheduleRequest(approvalRequest); setApprovalRequest(null) }} />}
    {rescheduleRequest && <RescheduleDialog key={`schedule-suggest-${rescheduleRequest.id}`} requestItem={rescheduleRequest} faculty={user} onClose={() => setRescheduleRequest(null)} onSuggest={updateGuidance} />}
  </div>
}

function CollaborationCard({ item, user, respondCollaboration }) {
  const isOwnRequest = item.author?.id === user.id
  return <article id={`collaboration-${item.id}`} className={`collab-card priority-border-${item.priority}`}>
    <div className="collab-author"><Avatar user={item.author} size="sm" /><div><strong>{item.author?.full_name}</strong><small>{item.author?.designation || 'Faculty'} · {item.author?.department}</small></div><span className={`priority-badge priority-badge-${item.priority}`}>{item.priority} priority</span></div>
    <span className="collab-type">{item.category}</span>
    <h3>{item.title}</h3>
    <p className="collab-summary">{item.description}</p>
    <div className="collab-info-grid"><div><small>Department</small><strong>{item.department || item.author?.department}</strong></div><div><small>Research area</small><strong>{item.research_area || 'Interdisciplinary'}</strong></div><div><small>Required expertise</small><strong>{item.expertise_needed || 'Open to discussion'}</strong></div><div><small>Duration</small><strong>{item.duration || 'To be agreed'}</strong></div></div>
    <div className="collab-card-footer"><span><MapPin size={13} />{item.campus}</span><span><Clock3 size={13} />Posted {formatDate(item.created_at)}</span><span><UsersRound size={13} />{item.interested_count || 0} interested</span>{item.deadline && <span><CalendarDays size={13} />Deadline {item.deadline}</span>}</div>
    {(!isOwnRequest || item.author?.email) && <div className="collab-actions">{!isOwnRequest && <button className="button button-primary button-small" disabled={item.accepted} onClick={() => respondCollaboration(item.id)}><MessageCircle size={14} />{item.accepted ? 'Connected' : 'Accept & connect'}</button>}{item.author?.email && <a className="button button-secondary button-small" href={`mailto:${item.author.email}?subject=${encodeURIComponent(item.title)}`}><Mail size={14} />Email faculty</a>}</div>}
  </article>
}

export function CollaborationPage() {
  const { user, collaborations, createCollaboration, respondCollaboration, directoryFilters } = useCampusBridge()
  const campuses = ['All Campuses', ...directoryFilters.campuses]
  const location = useLocation()
  const [form, setForm] = useState({ title: '', description: '', category: 'Research Collaboration', department: user.department || '', research_area: '', expertise_needed: '', duration: '', priority: 'standard', deadline: '', campus: 'All Campuses' })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const active = collaborations.filter(item => item.status !== 'closed' && (!category || item.category.toLowerCase().includes(category.toLowerCase())) && (!query || `${item.title} ${item.description} ${item.department} ${item.expertise_needed}`.toLowerCase().includes(query.toLowerCase())))
  useEffect(() => { const targetId = decodeURIComponent(location.hash.slice(1)); if (targetId) requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }, [location.hash, active.length])
  const submit = async event => { event.preventDefault(); setBusy(true); try { await createCollaboration(form); setForm({ ...form, title: '', description: '', research_area: '', expertise_needed: '' }) } catch {} finally { setBusy(false) } }
  const types = ['Research Collaboration', 'External FYP Evaluation', 'Guest Lecture Request', 'Journal Review Support', 'Co-Teaching Opportunity', 'Departmental Partnership', 'Multi-Campus Initiative']
  return <div className="collaboration-page"><div className="collab-head"><div><span className="eyebrow">Verified faculty members</span><h1>Faculty collaboration network</h1><p>Find research partners, evaluators, guest lecturers, and colleagues with complementary expertise.</p></div><span className="verified-chip"><ShieldCheck size={14} />Faculty only</span></div>
    <div className="collab-metrics"><Metric icon={UsersRound} value={collaborations.length} label="Active requests" tone="blue" /><Metric icon={GraduationCap} value={collaborations.filter(item => /fyp/i.test(item.category)).length} label="FYP evaluations" tone="violet" /><Metric icon={BriefcaseBusiness} value={collaborations.filter(item => /guest lecture/i.test(item.category)).length} label="Guest lectures" tone="amber" /><Metric icon={CheckCircle2} value={collaborations.reduce((sum, item) => sum + (item.interested_count || 0), 0)} label="Faculty responses" tone="green" /></div>
    <div className="your-activity"><span>Your activity</span><strong>12 Collaborations completed</strong><strong>5 Research projects joined</strong><strong>3 Evaluations accepted</strong><strong>2 Guest lectures hosted</strong></div>
    <div className="collab-layout"><aside className="collab-sidebar"><section className="panel"><div className="collab-form-heading"><div><strong>Draft collaboration request</strong><small>Share an opportunity with faculty colleagues.</small></div></div><form className="stack-form" onSubmit={submit}><label>Request title<input required minLength={5} maxLength={180} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="What expertise do you need?" /></label><label>Description<textarea required minLength={20} maxLength={1600} rows={4} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Describe the opportunity, requirements, and expected contribution…" /></label><label>Request category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{types.map(item => <option key={item}>{item}</option>)}</select></label><label>Research area<input value={form.research_area} onChange={e => setForm({ ...form, research_area: e.target.value })} placeholder="e.g. Machine learning" /></label><label>Required expertise<input value={form.expertise_needed} onChange={e => setForm({ ...form, expertise_needed: e.target.value })} placeholder="e.g. Systems design" /></label><div className="form-two-col"><label>Duration<input value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} placeholder="e.g. 6 weeks" /></label><label>Deadline<input type="date" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })} /></label></div><label>Department<select value={form.department} onChange={e => setForm({ ...form, department: e.target.value })}><option value="">Select department</option>{['Computer Science', 'Software Engineering', 'Data Science', 'Cyber Security', 'Business School', 'Electrical Engineering'].map(item => <option key={item}>{item}</option>)}</select></label><div className="field-label">Priority</div><div className="priority-options">{[['high', 'High'], ['medium', 'Medium'], ['standard', 'Standard']].map(([value, label]) => <button type="button" className={`priority-choice priority-${value} ${form.priority === value ? 'priority-selected' : ''}`} aria-pressed={form.priority === value} onClick={() => setForm({ ...form, priority: value })} key={value}>{label}</button>)}</div><label>Who should see this?<select value={form.campus} onChange={e => setForm({ ...form, campus: e.target.value })}>{campuses.map(item => <option key={item}>{item}</option>)}</select></label><button className="button button-primary full-width" disabled={busy}><Send size={14} />{busy ? 'Publishing…' : 'Publish request'}</button></form></section><section className="panel recommendation-panel"><SectionTitle icon={Sparkles} title="Recommended for you" />{collaborations.slice(0, 3).map(item => <div className="recommended-item" key={item.id}><Avatar user={item.author} size="xs" /><div><strong>{item.title}</strong><small>{item.department} · {item.priority} priority</small></div></div>)}</section></aside>
      <section className="collab-feed"><div className="collab-feed-tools"><div><h2>Active faculty collaboration requests</h2><span>{active.length} opportunities in your network</span></div><div className="collab-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search requests, topics, expertise…" /></div></div><div className="collab-filter-row"><div className="category-pills">{['', 'Research Collaboration', 'External FYP Evaluation', 'Guest Lecture Request'].map(item => <button key={item} className={`category-pill ${category === item ? 'category-selected' : ''}`} onClick={() => setCategory(item)}>{item || 'All opportunities'}</button>)}</div><button className="sort-control"><Filter size={14} />Filters</button></div>
        <div className="collab-card-list">{active.map(item => <CollaborationCard key={item.id} item={item} user={user} respondCollaboration={respondCollaboration} />)}</div>{!active.length && <div className="empty-state"><BriefcaseBusiness size={27} /><strong>No matching opportunities</strong><p>Try another category or search term.</p></div>}</section></div>
  </div>
}

function DirectoryFiltersAdminPanel() {
  const { directoryFilters, refreshDirectoryFilters, token, notify } = useCampusBridge()
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState('')
  const [editing, setEditing] = useState(null)
  const sections = [
    ['departments', 'Departments', 'Add departments that faculty can choose for their profiles.'],
    ['expertise', 'Areas of expertise', 'Add research areas for faculty directory searches.'],
    ['campuses', 'Campus locations', 'New campuses also appear in account and profile forms.'],
    ['availability', 'Faculty availability', 'Faculty can select new statuses on their schedule page.'],
  ]
  const addOption = async (event, category) => {
    event.preventDefault()
    const label = (drafts[category] || '').trim()
    if (label.length < 2) return
    setSaving(category)
    try {
      await postJson('/admin/directory-filters', { category, label }, token)
      await refreshDirectoryFilters()
      setDrafts(current => ({ ...current, [category]: '' }))
      notify('Directory option added.')
    } catch (error) { notify(error.message, 'error') }
    finally { setSaving('') }
  }
  const optionPath = (category, value) => `/admin/directory-filters?category=${encodeURIComponent(category)}&value=${encodeURIComponent(value)}`
  const saveEdit = async event => {
    event.preventDefault()
    if (!editing) return
    const { category, value, label } = editing
    setSaving(category)
    try {
      await patchJson(optionPath(category, value), { label: label.trim() }, token)
      await refreshDirectoryFilters()
      setEditing(null)
      notify('Directory option updated.')
    } catch (error) { notify(error.message, 'error') }
    finally { setSaving('') }
  }
  const removeOption = async (category, value, label) => {
    if (!window.confirm(`Remove “${label}” from this filter? Existing profile data will remain saved.`)) return
    setSaving(category)
    try {
      await request(optionPath(category, value), { method: 'DELETE' }, token)
      await refreshDirectoryFilters()
      if (editing?.category === category && editing.value === value) setEditing(null)
      notify('Directory option removed.')
    } catch (error) { notify(error.message, 'error') }
    finally { setSaving('') }
  }
  return <div className="admin-directory-filters"><div className="admin-toolbar"><div><h2>Faculty directory filters</h2><p>Add, rename, or remove options. Renames update matching records; removing an option keeps existing profile data.</p></div></div><div className="admin-filter-grid">{sections.map(([category, title, description]) => <section className="admin-filter-card" key={category}><h3>{title}</h3><p>{description}</p><div className="admin-filter-options">{directoryFilters[category].map(item => { const value = typeof item === 'string' ? item : item.value; const label = typeof item === 'string' ? item : item.label; const isEditing = editing?.category === category && editing.value === value; return <div className={`admin-filter-item${isEditing ? ' admin-filter-item-editing' : ''}`} key={value}>{isEditing ? <form className="admin-filter-edit" onSubmit={saveEdit}><input autoFocus aria-label={`Rename ${label}`} maxLength={80} minLength={2} required value={editing.label} onChange={event => setEditing({ ...editing, label: event.target.value })} /><button type="submit" className="admin-filter-icon" aria-label={`Save ${label}`} disabled={Boolean(saving)}><Check size={15} /></button><button type="button" className="admin-filter-icon" aria-label={`Cancel editing ${label}`} onClick={() => setEditing(null)}><X size={15} /></button></form> : <><span>{label}</span><button type="button" className="admin-filter-icon" aria-label={`Edit ${label}`} title={`Edit ${label}`} disabled={Boolean(saving)} onClick={() => setEditing({ category, value, label })}><Pencil size={14} /></button><button type="button" className="admin-filter-icon admin-filter-remove" aria-label={`Remove ${label}`} title={`Remove ${label}`} disabled={Boolean(saving)} onClick={() => removeOption(category, value, label)}><Trash2 size={14} /></button></>}</div> })}</div><form onSubmit={event => addOption(event, category)}><label htmlFor={`admin-filter-${category}`}>New option</label><div><input id={`admin-filter-${category}`} value={drafts[category] || ''} onChange={event => setDrafts(current => ({ ...current, [category]: event.target.value }))} maxLength={80} placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}`} required minLength={2} /><button className="button button-primary button-small" disabled={Boolean(saving)}><Plus size={14} />{saving === category ? 'Adding…' : 'Add'}</button></div></form></section>)}</div></div>
}

export function AdminPage() {
  const { user, token, isLive, users, posts, setPosts, setUsers, notify } = useCampusBridge()
  const [search, setSearch] = useState('')
  const [overview, setOverview] = useState({ users: users.length, students: users.filter(item => item.role === 'student').length, faculty: users.filter(item => item.role === 'faculty').length, pending_faculty: users.filter(item => item.role === 'faculty' && !item.verified).length, posts: posts.length, pending_requests: 1 })
  const [adminUsers, setAdminUsers] = useState(users)
  const [tab, setTab] = useState('Users')
  const loadAdmin = async () => {
    if (!isLive) return
      try { const [stats, records] = await Promise.all([request('/admin/overview', {}, token), request('/admin/users', {}, token)]); setOverview(stats); setAdminUsers(records) } catch (error) { notify(error.message, 'error') }
  }
  const updateAdminUser = async (person, change) => {
    if (isLive) { try { const updated = await patchJson(`/admin/users/${person.id}`, change, token); setAdminUsers(items => items.map(item => item.id === person.id ? updated : item)); notify('Account updated.') } catch (error) { notify(error.message, 'error') }; return }
    setAdminUsers(items => items.map(item => item.id === person.id ? { ...item, ...change } : item)); setUsers(items => items.map(item => item.id === person.id ? { ...item, ...change } : item)); notify('Account updated in the demo session.')
  }
  const removePost = async post => {
    if (isLive) { try { await request(`/admin/posts/${post.id}`, { method: 'DELETE' }, token); setPosts(items => items.filter(item => item.id !== post.id)); notify('Post removed.') } catch (error) { notify(error.message, 'error') }; return }
    setPosts(items => items.filter(item => item.id !== post.id)); notify('Post removed from demo feed.')
  }
  useEffect(() => { if (isLive) loadAdmin(); else { setAdminUsers(users); setOverview({ users: users.length, students: users.filter(item => item.role === 'student').length, faculty: users.filter(item => item.role === 'faculty').length, pending_faculty: users.filter(item => item.role === 'faculty' && !item.verified).length, posts: posts.length, pending_requests: 1 }) } }, [isLive, token])
  return <div className="admin-page"><PageHeading eyebrow="Platform management" title={user.role === 'system_admin' ? 'System administration' : 'Admin console'} description="Review accounts, verify faculty profiles, and moderate academic content." action={<button className="button button-secondary" onClick={loadAdmin}><Activity size={15} />Refresh overview</button>} />
    <div className="admin-metrics"><Metric icon={UsersRound} value={overview.users} label="Total accounts" tone="blue" /><Metric icon={GraduationCap} value={overview.students} label="Students" tone="violet" /><Metric icon={BriefcaseBusiness} value={overview.faculty} label="Faculty" tone="green" /><Metric icon={Clock3} value={overview.pending_faculty} label="Faculty pending review" tone="amber" /></div>
    <section className="panel admin-panel"><div className="admin-tabs">{['Users', 'Signup requests', 'Directory filters', 'Content moderation'].map(item => <button key={item} className={tab === item ? 'profile-tab-active' : ''} onClick={() => setTab(item)}>{item}</button>)}</div>
      <div className={tab === 'Signup requests' ? 'admin-panel-content-hidden' : ''}>
      {tab === 'Users' ? <AdminUsersPanel users={adminUsers} viewerId={user.id} search={search} onSearchChange={setSearch} onRefresh={loadAdmin} onUpdateUser={updateAdminUser} /> : tab === 'Directory filters' ? <DirectoryFiltersAdminPanel /> : <><div className="admin-toolbar"><div><h2>Moderate academic posts</h2><p>Remove content that violates university community guidelines.</p></div><span className="muted-small">{posts.length} posts in feed</span></div><div className="moderation-list">{posts.map(post => <div className="moderation-row" key={post.id}><Avatar user={post.author} size="sm" /><div><strong>{post.title}</strong><small>{post.author?.full_name} · {formatDate(post.created_at)}</small><p>{post.content}</p></div><button className="button button-danger-soft button-small" onClick={() => removePost(post)}><X size={13} />Remove</button></div>)}{!posts.length && <div className="empty-state">There are no posts to review.</div>}</div></>}
      </div>
    </section>
    {tab === 'Signup requests' && <section className="panel signup-review-panel"><SignupRequestsPanel isLive={isLive} token={token} notify={notify} onApproved={loadAdmin} /></section>}

  </div>
}
