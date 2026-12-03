import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './Layout.jsx'
import { request, postJson, patchJson, putForm } from './api.js'
import { demoCollaborations, demoGuidance, demoPosts, demoUsers } from './demoData.js'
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
  const { user } = useCampusBridge()
  const location = useLocation()
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  if (allow && !allow.includes(user.role)) return <Navigate to="/" replace />
  if (requireVerified && user.role === 'faculty' && !user.verified) return <Navigate to="/schedule" replace />
  return children || <Layout />
}

export default function App() {
  const [demoCover] = useState(() => restore('cb.demo.profileCover', {}))
  const [user, setUser] = useState(() => restore('cb.user', null))
  const [token, setToken] = useState(localStorage.getItem('cb.token'))
  const [posts, setPosts] = useState(() => restore('cb.demo.posts', demoPosts))
  const [users, setUsers] = useState(() => restore('cb.demo.users', demoUsers))
  const [guidance, setGuidance] = useState(() => restore('cb.demo.guidance', demoGuidance))
  const [collaborations, setCollaborations] = useState(() => restore('cb.demo.collaborations', demoCollaborations))
  const [toast, setToast] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [feedRefreshing, setFeedRefreshing] = useState(false)
  const [profileCoverTheme, setProfileCoverTheme] = useState(() => demoCover.theme || localStorage.getItem('cb.demo.profileCoverTheme') || 'blue')
  const [profileCoverImageUrl, setProfileCoverImageUrl] = useState(() => demoCover.imageUrl || null)
  const [profileCoverWidth, setProfileCoverWidth] = useState(() => Number(demoCover.width) || 1600)
  const [profileCoverHeight, setProfileCoverHeight] = useState(() => Number(demoCover.height) || 177)
  const isLive = Boolean(token && token !== 'demo')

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
    const storedUser = localStorage.getItem('cb.user')
    if (storedUser && (!token || token === 'demo')) setUser(JSON.parse(storedUser))
    if (token && token !== 'demo') {
      request('/auth/me', {}, token).then(setUser).catch(() => { localStorage.removeItem('cb.token'); localStorage.removeItem('cb.user'); setToken(null); setUser(null) })
    }
  }, [])

  useEffect(() => {
    if (!isLive || !user) {
      if (!isLive) {
        const savedCover = restore('cb.demo.profileCover', {})
        setProfileCoverTheme(savedCover.theme || localStorage.getItem('cb.demo.profileCoverTheme') || 'blue')
        setProfileCoverImageUrl(savedCover.imageUrl || null)
        setProfileCoverWidth(Number(savedCover.width) || 1600)
        setProfileCoverHeight(Number(savedCover.height) || 177)
      }
      return
    }
    request('/profile-cover', {}, token).then(data => {
      setProfileCoverTheme(data.theme || 'blue')
      setProfileCoverImageUrl(data.image_url || null)
      setProfileCoverWidth(Number(data.width) || 1600)
      setProfileCoverHeight(Number(data.height) || 177)
    }).catch(() => {})
  }, [isLive, token, user?.id])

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

  useEffect(() => {
    if (isLive) return
    localStorage.setItem('cb.demo.posts', JSON.stringify(posts.map(post => ({ ...post, saved: false }))))
    localStorage.setItem('cb.demo.users', JSON.stringify(users))
    localStorage.setItem('cb.demo.guidance', JSON.stringify(guidance))
    localStorage.setItem('cb.demo.collaborations', JSON.stringify(collaborations))
  }, [isLive, posts, users, guidance, collaborations])

  const login = (nextUser, nextToken = null) => {
    setUser(nextUser)
    if (nextToken) setPosts([])
    else {
      const savedIds = restore(`cb.demo.savedPosts.${nextUser.id}`, []).map(String)
      setPosts(restore('cb.demo.posts', demoPosts).map(post => ({ ...post, saved: savedIds.includes(String(post.id)) })))
    }
    setUsers(items => items.some(person => String(person.id) === String(nextUser.id))
      ? items.map(person => String(person.id) === String(nextUser.id) ? nextUser : person)
      : [nextUser, ...items])
    setToken(nextToken || 'demo')
    if (nextToken) localStorage.setItem('cb.token', nextToken)
    else localStorage.removeItem('cb.token')
    localStorage.setItem('cb.user', JSON.stringify(nextUser))
  }

  const logout = () => {
    setUser(null); setToken(null)
    localStorage.removeItem('cb.token'); localStorage.removeItem('cb.user')
  }

  const createPost = async payload => {
    if (isLive) {
      try { const created = await postJson('/posts', payload, token); setPosts(items => [created, ...items]); notify('Your post is now live.'); return created }
      catch (error) { notify(error.message, 'error'); throw error }
    }
    const created = { ...payload, id: Date.now(), campus: payload.campus || user.campus, author: user, created_at: new Date().toISOString(), like_count: 0, comment_count: 0, liked: false, saved: false, comments: [] }
    setPosts(items => [created, ...items]); notify('Your post is now live.'); return created
  }

  const toggleLike = async postId => {
    const before = posts.find(item => item.id === postId)
    if (isLive) {
      try { const result = await postJson(`/posts/${postId}/like`, {}, token); setPosts(items => items.map(item => item.id === postId ? { ...item, liked: result.liked, like_count: result.like_count } : item)); return }
      catch (error) { notify(error.message, 'error'); return }
    }
    setPosts(items => items.map(item => item.id === postId ? { ...item, liked: !item.liked, like_count: Math.max(0, item.like_count + (item.liked ? -1 : 1)) } : item))
  }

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

  const updateGuidance = async (id, change) => {
    const payload = typeof change === 'string' ? { status: change } : change
    if (isLive) {
      try { const updated = await patchJson(`/guidance-requests/${id}`, payload, token); setGuidance(items => items.map(item => item.id === id ? updated : item)); notify(payload.status ? `Request ${payload.status}.` : 'Your updated preferred time was sent to the faculty member.'); return }
      catch (error) { notify(error.message, 'error'); return }
    }
    setGuidance(items => items.map(item => item.id === id ? { ...item, ...payload, status: payload.status || 'pending' } : item)); notify(payload.status ? `Request ${payload.status}.` : 'Your updated preferred time was sent to the faculty member.')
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
    setUser(updated); localStorage.setItem('cb.user', JSON.stringify(updated)); setUsers(items => items.map(item => item.id === updated.id ? updated : item)); notify('Profile updated.')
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
    localStorage.setItem('cb.user', JSON.stringify(updated))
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
    if (!['blue', 'violet', 'teal', 'sunset'].includes(theme)) throw new Error('Choose a supported profile background.')
    if (isLive) {
      try {
        const body = new FormData()
        body.append('theme', theme)
        body.append('width', String(width))
        body.append('height', String(height))
        body.append('remove_image', String(Boolean(removeImage)))
        if (image) body.append('image', image)
        const updated = await putForm('/admin/profile-cover', body, token)
        setProfileCoverTheme(updated.theme)
        setProfileCoverImageUrl(updated.image_url || null)
        setProfileCoverWidth(Number(updated.width) || 1600)
        setProfileCoverHeight(Number(updated.height) || 177)
        notify('Shared profile background updated for all users.')
        return updated
      } catch (error) {
        notify(error.message, 'error')
        throw error
      }
    }
    const imageUrl = image ? await fileToDataUrl(image) : removeImage ? null : profileCoverImageUrl
    const updated = { theme, width: Number(width), height: Number(height), imageUrl }
    localStorage.setItem('cb.demo.profileCover', JSON.stringify(updated))
    localStorage.setItem('cb.demo.profileCoverTheme', theme)
    setProfileCoverTheme(theme)
    setProfileCoverImageUrl(imageUrl)
    setProfileCoverWidth(updated.width)
    setProfileCoverHeight(updated.height)
    notify('Shared profile background updated for this demo session.')
    return updated
  }

  const value = useMemo(() => ({ user, token, isLive, posts, setPosts, users, guidance, collaborations, toast, clearToast: () => setToast(null), notify, searchQuery, setSearchQuery, feedRefreshing, refreshFeed, profileCoverTheme, profileCoverImageUrl, profileCoverWidth, profileCoverHeight, updateProfileCover, updateProfilePhoto, login, logout, createPost, toggleLike, toggleSave, addComment, createGuidance, updateGuidance, createCollaboration, respondCollaboration, updateProfile }), [user, token, isLive, posts, users, guidance, collaborations, toast, searchQuery, feedRefreshing, refreshFeed, notify, profileCoverTheme, profileCoverImageUrl, profileCoverWidth, profileCoverHeight, updateProfileCover, updateProfilePhoto])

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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  </Context.Provider>
}
