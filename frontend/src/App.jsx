import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './Layout.jsx'
import SportsDepartmentPage from './SportsDepartmentPage.jsx'
import { request, postJson, patchJson, putForm, setAccessToken, clearAccessToken, refreshSession, logoutSession } from './api.js'
import { demoCollaborations, demoGuidance, demoPosts, demoUsers } from './demoData.js'
import { defaultDirectoryFilters } from './directoryFilters.js'
import { buildNotificationItems } from './notifications.js'
import { AdminPage, CollaborationPage, CreatePostPage, DirectoryPage, FeedPage, FacultyPage, LoginPage, NotificationsPage, ProfilePage, PublicProfilePage, RequestsPage, SavedPage, SchedulePage, SettingsPage } from './pages.jsx'

const Context = createContext(null)
export const useCampusBridge = () => useContext(Context)
const restore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback } catch { return fallback } }
const fileToDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(new Error('Unable to read the selected image.'))
  reader.readAsDataURL(file)
})

function Protected({ children, allow, requireVerified = false }) {
  const { user, authReady } = useCampusBridge()
  const location = useLocation()
  if (!authReady) return <div className="empty-state">Restoring your session…</div>
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  if (allow && !allow.includes(user.role)) return <Navigate to="/" replace />
  if (requireVerified && user.role === 'faculty' && !user.verified) return <Navigate to="/schedule" replace />
  return children || <Layout />
}

export default function App() {
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [token, setToken] = useState(null)
  const [posts, setPosts] = useState([])
  const [users, setUsers] = useState([])
  const [guidance, setGuidance] = useState([])
  const [collaborations, setCollaborations] = useState([])
  const [notificationReads, setNotificationReads] = useState({ userId: null, keys: [], ready: false })
  const [notificationDismissed, setNotificationDismissed] = useState({ userId: null, keys: [], ready: false })
  const [toast, setToast] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [directoryFilters, setDirectoryFilters] = useState(defaultDirectoryFilters)
  const [feedRefreshing, setFeedRefreshing] = useState(false)
  const isLive = Boolean(token && token !== 'demo')
  const notificationUserId = user?.id
  const allNotificationItems = useMemo(() => buildNotificationItems(user, guidance, collaborations), [user, guidance, collaborations])
  const notificationDismissedKeys = useMemo(() => notificationDismissed.userId === notificationUserId ? notificationDismissed.keys : [], [notificationDismissed, notificationUserId])
  const notificationItems = useMemo(() => allNotificationItems.filter(item => !notificationDismissedKeys.includes(item.key)), [allNotificationItems, notificationDismissedKeys])
  const notificationReadKeys = useMemo(() => notificationReads.userId === notificationUserId ? notificationReads.keys : [], [notificationReads, notificationUserId])
  const notificationReadReady = notificationReads.userId === notificationUserId && notificationReads.ready && notificationDismissed.userId === notificationUserId && notificationDismissed.ready
  const unreadNotificationCount = notificationReadReady ? notificationItems.filter(item => !notificationReadKeys.includes(item.key)).length : 0

  useEffect(() => {
    if (!notificationUserId) { setNotificationReads({ userId: null, keys: [], ready: false }); return }
    let cancelled = false
    setNotificationReads({ userId: notificationUserId, keys: [], ready: false })
    if (isLive) {
      request('/notifications/read', {}, token)
        .then(data => { if (!cancelled) setNotificationReads(current => ({ userId: notificationUserId, keys: [...new Set([...(current.userId === notificationUserId ? current.keys : []), ...data.keys])], ready: true })) })
        .catch(() => { if (!cancelled) setNotificationReads(current => ({ userId: notificationUserId, keys: current.userId === notificationUserId ? current.keys : [], ready: true })) })
    } else {
      const stored = restore(`cb.demo.notificationReads.${notificationUserId}`, [])
      setNotificationReads({ userId: notificationUserId, keys: Array.isArray(stored) ? stored : [], ready: true })
    }
    return () => { cancelled = true }
  }, [notificationUserId, isLive, token])

  useEffect(() => {
    if (!notificationUserId) { setNotificationDismissed({ userId: null, keys: [], ready: false }); return }
    let cancelled = false
    setNotificationDismissed({ userId: notificationUserId, keys: [], ready: false })
    if (isLive) {
      request('/notifications/dismissed', {}, token)
        .then(data => { if (!cancelled) setNotificationDismissed(current => ({ userId: notificationUserId, keys: [...new Set([...(current.userId === notificationUserId ? current.keys : []), ...data.keys])], ready: true })) })
        .catch(() => { if (!cancelled) setNotificationDismissed(current => ({ userId: notificationUserId, keys: current.userId === notificationUserId ? current.keys : [], ready: true })) })
    } else {
      const stored = restore(`cb.demo.notificationDismissed.${notificationUserId}`, [])
      setNotificationDismissed({ userId: notificationUserId, keys: Array.isArray(stored) ? stored : [], ready: true })
    }
    return () => { cancelled = true }
  }, [notificationUserId, isLive, token])

  const markNotificationsRead = useCallback(async keys => {
    if (!notificationUserId) return
    const unique = [...new Set(keys)].filter(Boolean)
    if (!unique.length) return
    if (isLive) await postJson('/notifications/read', { keys: unique }, token)
    else {
      const storageKey = `cb.demo.notificationReads.${notificationUserId}`
      const stored = restore(storageKey, [])
      localStorage.setItem(storageKey, JSON.stringify([...new Set([...(Array.isArray(stored) ? stored : []), ...unique])]))
    }
    setNotificationReads(current => ({ userId: notificationUserId, keys: [...new Set([...(current.userId === notificationUserId ? current.keys : []), ...unique])], ready: true }))
  }, [notificationUserId, isLive, token])

  const dismissNotifications = useCallback(async keys => {
    if (!notificationUserId) return
    const unique = [...new Set(keys)].filter(Boolean)
    if (!unique.length) return
    if (isLive) {
      for (let index = 0; index < unique.length; index += 500) {
        const batch = unique.slice(index, index + 500)
        await postJson('/notifications/dismissed', { keys: batch }, token)
        setNotificationDismissed(current => ({ userId: notificationUserId, keys: [...new Set([...(current.userId === notificationUserId ? current.keys : []), ...batch])], ready: true }))
      }
    } else {
      const storageKey = `cb.demo.notificationDismissed.${notificationUserId}`
      const stored = restore(storageKey, [])
      localStorage.setItem(storageKey, JSON.stringify([...new Set([...(Array.isArray(stored) ? stored : []), ...unique])]))
      setNotificationDismissed(current => ({ userId: notificationUserId, keys: [...new Set([...(current.userId === notificationUserId ? current.keys : []), ...unique])], ready: true }))
    }
  }, [notificationUserId, isLive, token])

  const refreshDirectoryFilters = useCallback(async () => {
    const options = await request('/directory-filters')
    setDirectoryFilters(options)
    return options
  }, [])

  useEffect(() => { refreshDirectoryFilters().catch(() => {}) }, [refreshDirectoryFilters])

  const notify = useCallback((message, kind = 'success') => {
    setToast({ message, kind })
    window.clearTimeout(window.__cbToastTimer)
    window.__cbToastTimer = window.setTimeout(() => setToast(null), 3800)
  }, [])

  const refreshFeed = useCallback(async () => {
    if (feedRefreshing) return
    setFeedRefreshing(true)
    try {
      if (isLive) setPosts(await request('/posts', {}, token))
      else setPosts(restore('cb.demo.posts', demoPosts))
      notify('Feed refreshed with the latest posts.')
    } catch (error) {
      notify(error.message || 'Could not refresh the feed.', 'error')
    } finally {
      setFeedRefreshing(false)
    }
  }, [feedRefreshing, isLive, token, notify])

  useEffect(() => {
    let active = true
    localStorage.removeItem('cb.token')
    localStorage.removeItem('cb.user')
    const ended = () => { clearAccessToken(); setUser(null); setToken(null); setPosts([]); setUsers([]); setGuidance([]); setCollaborations([]) }
    const otherTab = event => { if (event.key === 'cb.logout') ended() }
    window.addEventListener('cb-session-ended', ended)
    window.addEventListener('storage', otherTab)
    refreshSession().then(data => { if (active) { setUser(data.user); setToken(data.access_token) } })
      .catch(() => {}).finally(() => { if (active) setAuthReady(true) })
    return () => { active = false; window.removeEventListener('cb-session-ended', ended); window.removeEventListener('storage', otherTab) }
  }, [])

  useEffect(() => {
    if (!user || !isLive) return
    let cancelled = false
    const load = async () => {
      const tasks = [request('/posts', {}, token), request('/users?role=faculty', {}, token)]
      if (user.role === 'faculty') tasks.push(request('/guidance-requests', {}, token), request('/collaborations', {}, token))
      if (user.role === 'student' || user.role === 'alumni') tasks.push(request('/guidance-requests', {}, token))
      const results = await Promise.allSettled(tasks)
      if (cancelled) return
      if (results[0].status === 'fulfilled') setPosts(results[0].value)
      if (results[1].status === 'fulfilled') setUsers([user, ...results[1].value.filter(item => item.id !== user.id)])
      if (results[2]?.status === 'fulfilled') setGuidance(results[2].value)
      if (user.role === 'faculty' && results[3]?.status === 'fulfilled') setCollaborations(results[3].value)
    }
    load()
    return () => { cancelled = true }
  }, [user, token])

  const login = (nextUser, nextToken) => {
    if (!nextToken) throw new Error('A server-authenticated session is required.')
    setAccessToken(nextToken)
    setUser(nextUser)
    setToken(nextToken)
    setPosts([]); setUsers([nextUser]); setGuidance([]); setCollaborations([])
  }

  const logout = async () => {
    try {
      await logoutSession()
      setUser(null); setToken(null); setPosts([]); setUsers([]); setGuidance([]); setCollaborations([])
    } catch (error) { notify('Sign out could not be confirmed. Please retry while connected.', 'error'); throw error }
  }

  const createPost = async payload => {
    if (isLive) {
      try { const created = await postJson('/posts', payload, token); setPosts(items => [created, ...items]); notify('Your post is now live.'); return created }
      catch (error) { notify(error.message, 'error'); throw error }
    }
    const created = { ...payload, id: Date.now(), campus: payload.campus || user.campus, author: user, created_at: new Date().toISOString(), like_count: 0, comment_count: 0, views: 0, viewed: false, liked: false, reaction: null, saved: false, comments: [] }
    setPosts(items => [created, ...items]); notify('Your post is now live.'); return created
  }

  const deletePost = async postId => {
    if (isLive) {
      try { await request(`/posts/${postId}`, { method: 'DELETE' }, token) }
      catch (error) { notify(error.message || 'Could not delete the post.', 'error'); throw error }
    }
    setPosts(items => items.filter(item => item.id !== postId))
    notify('Post deleted.')
  }

  const setReaction = async (postId, reaction) => {
    if (isLive) {
      try { const result = await postJson(`/posts/${postId}/reaction`, { reaction: reaction || 'none' }, token); setPosts(items => items.map(item => item.id === postId ? { ...item, liked: result.liked, reaction: result.reaction, like_count: result.like_count } : item)); return true }
      catch (error) { notify(error.message, 'error'); return false }
    }
    setPosts(items => items.map(item => item.id === postId ? { ...item, liked: Boolean(reaction), reaction, like_count: Math.max(0, (item.like_count || 0) + (reaction && !item.reaction ? 1 : !reaction && item.reaction ? -1 : 0)) } : item))
    return true
  }

  const toggleLike = postId => {
    const current = posts.find(item => item.id === postId)
    return setReaction(postId, current?.reaction || current?.liked ? null : 'like')
  }

  const recordView = useCallback(async postId => {
    if (!user?.id) return
    if (isLive) {
      try { const result = await postJson(`/posts/${postId}/view`, {}, token); setPosts(items => items.map(item => item.id === postId ? { ...item, views: result.views, viewed: result.viewed } : item)) }
      catch { /* A failed view count must not interrupt reading the feed. */ }
      return
    }
    const storageKey = 'cb.demo.postViews'
    const stored = restore(storageKey, {})
    const viewers = [...new Set([...(stored[postId] || []), String(user.id)])]
    localStorage.setItem(storageKey, JSON.stringify({ ...stored, [postId]: viewers }))
    setPosts(items => items.map(item => item.id === postId ? { ...item, views: viewers.length, viewed: true } : item))
  }, [isLive, token, user?.id])

  const toggleSave = async postId => {
    if (isLive) {
      try { const result = await postJson(`/posts/${postId}/save`, {}, token); setPosts(items => items.map(item => item.id === postId ? { ...item, saved: result.saved } : item)); notify(result.saved ? 'Saved to your discussions.' : 'Removed from saved discussions.'); return }
      catch (error) { notify(error.message, 'error'); return }
    }
    const key = `cb.demo.savedPosts.${user?.id ?? 'guest'}`
    const savedIds = restore(key, []).map(String)
    const targetId = String(postId)
    const nextSavedIds = savedIds.includes(targetId) ? savedIds.filter(id => id !== targetId) : [...savedIds, targetId]
    localStorage.setItem(key, JSON.stringify(nextSavedIds))
    setPosts(items => items.map(item => String(item.id) === targetId ? { ...item, saved: nextSavedIds.includes(targetId) } : item))
  }

  const addComment = async (postId, content) => {
    if (isLive) {
      try { const updated = await postJson(`/posts/${postId}/comments`, { content }, token); setPosts(items => items.map(item => item.id === postId ? updated : item)); return }
      catch (error) { notify(error.message, 'error'); return }
    }
    const comment = { id: Date.now(), content, created_at: new Date().toISOString(), author: user }
    setPosts(items => items.map(item => item.id === postId ? { ...item, comments: [...(item.comments || []), comment], comment_count: item.comment_count + 1 } : item))
  }

  const createGuidance = async payload => {
    if (isLive) {
      try { const item = await postJson('/guidance-requests', payload, token); setGuidance(items => [item, ...items]); notify('Your consultation request was sent.'); return item }
      catch (error) { notify(error.message, 'error'); throw error }
    }
    const item = { ...payload, id: Date.now(), topic: payload.topic, message: payload.message, status: 'pending', created_at: new Date().toISOString(), requester: user, faculty: users.find(person => person.id === payload.faculty_id) || users[1] }
    setGuidance(items => [item, ...items]); notify('Your consultation request was sent.'); return item
  }

  const refreshGuidance = useCallback(async (showToast = false) => {
    if (!isLive || !['faculty', 'student'].includes(user?.role)) return null
    try {
      const latest = await request('/guidance-requests', {}, token)
      setGuidance(latest)
      if (showToast) notify('Consultation requests refreshed.')
      return latest
    } catch (error) {
      if (showToast) notify(error.message || 'Could not refresh requests.', 'error')
      return null
    }
  }, [isLive, user?.role, token, notify])

  const updateGuidance = async (id, change) => {
    const payload = typeof change === 'string' ? { status: change } : change
    if (isLive) {
      try { const updated = await patchJson(`/guidance-requests/${id}`, payload, token); setGuidance(items => items.map(item => item.id === id ? updated : item)); notify(payload.status === 'rescheduled' ? 'Your proposed time was sent to the student.' : payload.status ? `Request ${payload.status}.` : 'Your updated preferred time was sent to the faculty member.'); return updated }
      catch (error) { notify(error.message, 'error'); return null }
    }
    const updated = guidance.find(item => item.id === id)
    if (!updated) return null
    const next = { ...updated, ...payload, status: payload.status || 'pending' }
    setGuidance(items => items.map(item => item.id === id ? next : item)); notify(payload.status ? `Request ${payload.status}.` : 'Your updated preferred time was sent to the faculty member.'); return next
  }

  const deleteGuidance = async id => {
    if (isLive) {
      try { await request(`/guidance-requests/${id}`, { method: 'DELETE' }, token) }
      catch (error) { notify(error.message || 'Could not remove the request.', 'error'); return false }
    }
    setGuidance(items => items.filter(item => item.id !== id))
    notify('Consultation removed from your history.')
    return true
  }

  const clearGuidanceHistory = async () => {
    const isMine = item => item.requester?.id === user.id || item.faculty?.id === user.id
    const isClosed = item => ['cancelled', 'declined', 'completed'].includes(item.status)
    try {
      if (isLive) await request('/guidance-history', { method: 'DELETE' }, token)
      setGuidance(items => items.filter(item => !(isMine(item) && isClosed(item))))
      notify('Closed consultation history cleared.')
      return true
    } catch (error) {
      notify(error.message || 'Could not clear consultation history.', 'error')
      return false
    }
  }

  const createCollaboration = async payload => {
    if (isLive) {
      try { const item = await postJson('/collaborations', payload, token); setCollaborations(items => [item, ...items]); notify('Collaboration request published.'); return }
      catch (error) { notify(error.message, 'error'); throw error }
    }
    const item = { ...payload, id: Date.now(), author: user, status: 'active', interested_count: 0, accepted: false, created_at: new Date().toISOString() }
    setCollaborations(items => [item, ...items]); notify('Collaboration request published.')
  }

  const respondCollaboration = async id => {
    if (isLive) {
      try { const updated = await postJson(`/collaborations/${id}/respond`, {}, token); setCollaborations(items => items.map(item => item.id === id ? updated : item)); notify('You are connected to this opportunity.'); return }
      catch (error) { notify(error.message, 'error'); return }
    }
    setCollaborations(items => items.map(item => item.id === id ? { ...item, accepted: true, interested_count: item.interested_count + 1 } : item)); notify('You are connected to this opportunity.')
  }

  const updateProfile = async changes => {
    let updated = { ...user, ...changes }
    if (isLive) {
      try { updated = await patchJson('/auth/me', changes, token) }
      catch (error) { notify(error.message, 'error'); throw error }
    }
    setUser(updated); setUsers(items => items.map(item => item.id === updated.id ? updated : item)); notify('Profile updated.')
    return updated
  }

  const updateProfilePhoto = useCallback(async (image, removeImage = false) => {
    let updated
    if (isLive) {
      const body = new FormData()
      body.append('remove_image', String(Boolean(removeImage)))
      if (image) body.append('image', image)
      try { updated = await putForm('/profile/avatar', body, token) }
      catch (error) { notify(error.message, 'error'); throw error }
    } else {
      const profileImageUrl = image ? await fileToDataUrl(image) : removeImage ? null : user.profile_image_url || null
      updated = { ...user, profile_image_url: profileImageUrl }
    }

    const updateAvatar = person => person?.id === updated.id ? { ...person, profile_image_url: updated.profile_image_url } : person
    setUser(updated)
    setUsers(items => items.map(updateAvatar))
    setPosts(items => items.map(post => ({
      ...post,
      author: updateAvatar(post.author),
      comments: (post.comments || []).map(comment => ({ ...comment, author: updateAvatar(comment.author) })),
    })))
    setGuidance(items => items.map(item => ({ ...item, requester: updateAvatar(item.requester), faculty: updateAvatar(item.faculty) })))
    setCollaborations(items => items.map(item => ({ ...item, author: updateAvatar(item.author) })))
    notify(removeImage ? 'Profile photo removed.' : 'Profile photo updated.')
    return updated
  }, [isLive, token, user, notify])

  const updateProfileCover = async ({ theme, width, height, image, removeImage }) => {
    try {
      let cover
      if (isLive) {
        const body = new FormData()
        body.append('theme', theme)
        body.append('width', String(width))
        body.append('height', String(height))
        body.append('remove_image', String(Boolean(removeImage)))
        if (image) body.append('image', image)
        cover = await putForm('/auth/me/profile-cover', body, token)
      } else {
        cover = { theme, width: Number(width), height: Number(height),
          image_url: image ? await fileToDataUrl(image) : removeImage ? null : user.profile_cover?.image_url || null }
        localStorage.setItem(`cb.demo.profileCover.${user.id}`, JSON.stringify(cover))
      }
      const updated = { ...user, profile_cover: cover }
      setUser(updated)
        setUsers(items => items.map(person => person.id === user.id ? updated : person))
      notify('Your profile banner has been updated.')
      return cover
    } catch (error) {
      notify(error.message, 'error')
      throw error
    }
  }

  const value = useMemo(() => ({ user, token, isLive, authReady, posts, setPosts, users, guidance, collaborations, notificationItems, notificationReadKeys, notificationReadReady, unreadNotificationCount, markNotificationsRead, dismissNotifications, toast, clearToast: () => setToast(null), notify, searchQuery, setSearchQuery, directoryFilters, refreshDirectoryFilters, feedRefreshing, refreshFeed, refreshGuidance, updateProfileCover, updateProfilePhoto, login, logout, createPost, deletePost, toggleLike, setReaction, recordView, toggleSave, addComment, createGuidance, updateGuidance, deleteGuidance, clearGuidanceHistory, createCollaboration, respondCollaboration, updateProfile }), [user, token, isLive, authReady, posts, users, guidance, collaborations, notificationItems, notificationReadKeys, notificationReadReady, unreadNotificationCount, markNotificationsRead, dismissNotifications, toast, searchQuery, directoryFilters, refreshDirectoryFilters, feedRefreshing, refreshFeed, refreshGuidance, notify, updateProfileCover, updateProfilePhoto, recordView])

  return <Context.Provider value={value}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<FeedPage />} />
        <Route path="directory" element={<DirectoryPage />} />
        <Route path="create" element={<CreatePostPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="users/:id" element={<PublicProfilePage />} />
        <Route path="faculty/:id" element={<FacultyPage />} />
        <Route path="requests" element={<RequestsPage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="schedule" element={<Protected allow={['faculty']}><SchedulePage /></Protected>} />
        <Route path="collaborations" element={<Protected allow={['faculty']} requireVerified><CollaborationPage /></Protected>} />
        <Route path="admin" element={<Protected allow={['admin', 'system_admin']}><AdminPage /></Protected>} />
        <Route path="sports-department" element={<Protected allow={['sports_hod']}><SportsDepartmentPage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  </Context.Provider>
}
