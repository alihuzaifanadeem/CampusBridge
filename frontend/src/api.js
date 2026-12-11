const API = '/api'
let accessToken = null
let refreshPromise = null
let generation = 0
export const setAccessToken = token => { accessToken = token }
export const clearAccessToken = () => { generation += 1; accessToken = null }
const csrfToken = () => document.cookie.split('; ').find(value => value.startsWith('cb_csrf='))?.slice(8) || ''

async function readResponse(response) {
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    const detail = Array.isArray(data.detail) ? data.detail.map(item => item.msg).filter(Boolean).join(' ') : data.detail
    const error = new Error(detail || `Request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return response.status === 204 ? null : response.json()
}

export function refreshSession() {
  if (refreshPromise) return refreshPromise
  const started = generation
  const refresh = async () => {
    if (!csrfToken()) throw Object.assign(new Error('Sign in to continue.'), { status: 401 })
    const data = await readResponse(await fetch(`${API}/auth/refresh`, {
      method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken() },
    }))
    if (started !== generation) throw new Error('Session ended.')
    accessToken = data.access_token
    return data
  }
  // Serialize rotation across tabs to avoid reusing a refresh token concurrently.
  refreshPromise = (navigator.locks ? navigator.locks.request('campusbridge-refresh', refresh) : refresh())
    .finally(() => { refreshPromise = null })
  return refreshPromise
}

export async function request(path, options = {}, token = undefined) {
  const send = () => {
    const headers = new Headers(options.headers || {})
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
    if (token !== null && accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    if (options.method && options.method !== 'GET') headers.set('X-CSRF-Token', csrfToken())
    return fetch(`${API}${path}`, { ...options, headers, credentials: 'same-origin' })
  }
  let response = await send()
  if (response.status === 401 && token !== null && !['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'].includes(path)) {
    try { await refreshSession(); response = await send() }
    catch (error) { if (error.status === 401) { clearAccessToken(); window.dispatchEvent(new Event('cb-session-ended')) } throw error }
  }
  return readResponse(response)
}

export async function logoutSession() {
  if (refreshPromise) await refreshPromise.catch(() => {})
  await request('/auth/logout', { method: 'POST' })
  clearAccessToken()
  localStorage.setItem('cb.logout', String(Date.now()))
}

export const postJson = (path, body, token) => request(path, { method: 'POST', body: JSON.stringify(body) }, token)
export const postForm = (path, body, token) => request(path, { method: 'POST', body }, token)
export const patchJson = (path, body, token) => request(path, { method: 'PATCH', body: JSON.stringify(body) }, token)
export const putJson = (path, body, token) => request(path, { method: 'PUT', body: JSON.stringify(body) }, token)
export const putForm = (path, body, token) => request(path, { method: 'PUT', body }, token)
