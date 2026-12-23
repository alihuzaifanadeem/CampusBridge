import { useState } from 'react'
import { BadgeCheck, BriefcaseBusiness, GraduationCap, Mail, MapPin, RefreshCw, Search, ShieldCheck, UserRound, UsersRound, X } from 'lucide-react'
import { Avatar, RoleBadge } from './components.jsx'
import { Link } from 'react-router-dom'

const accountFilters = [
  { value: 'all', label: 'All accounts', icon: UsersRound },
  { value: 'student', label: 'Students', icon: GraduationCap },
  { value: 'faculty', label: 'Faculty', icon: BriefcaseBusiness },
  { value: 'sports_hod', label: 'Sports HOD', icon: ShieldCheck },
  { value: 'alumni', label: 'Alumni', icon: UserRound },
  { value: 'admin', label: 'Admins', icon: ShieldCheck },
]

export default function AdminUsersPanel({ users, viewerId, search, onSearchChange, onRefresh, onUpdateUser }) {
  const [roleFilter, setRoleFilter] = useState('all')
  const query = search.trim().toLowerCase()
  const visibleUsers = users.filter(person => {
    const matchingRole = roleFilter === 'all' || (roleFilter === 'admin' ? ['admin', 'system_admin'].includes(person.role) : person.role === roleFilter)
    const matchingQuery = !query || [person.full_name, person.email, person.role, person.campus, person.department].some(value => String(value || '').toLowerCase().includes(query))
    return matchingRole && matchingQuery
  })

  return <div className="admin-users-panel">
    <div className="admin-users-heading">
      <div><span className="admin-users-eyebrow">Account directory</span><h2>University members</h2><p>Open profiles, manage account status, and verify members.</p></div>
      <span className="admin-users-total"><UsersRound size={16} />{users.length} accounts</span>
    </div>
    <div className="admin-users-toolbar">
      <label className="admin-users-search"><Search size={17} /><input value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Search name, email, campus, or department" aria-label="Search university accounts" />{search && <button type="button" onClick={() => onSearchChange('')} aria-label="Clear account search"><X size={15} /></button>}</label>
      <button type="button" className="admin-users-refresh" onClick={onRefresh}><RefreshCw size={16} />Refresh</button>
    </div>
    <div className="admin-users-filters" role="group" aria-label="Filter accounts by role">
      {accountFilters.map(({ value, label, icon: Icon }) => <button type="button" key={value} className={roleFilter === value ? 'admin-users-filter-active' : ''} aria-pressed={roleFilter === value} onClick={() => setRoleFilter(value)}><Icon size={15} />{label}</button>)}
    </div>
    <div className="admin-users-count">Showing <strong>{visibleUsers.length}</strong> of {users.length} accounts</div>
    {visibleUsers.length ? <div className="admin-users-grid">{visibleUsers.map(person => {
      const isSelf = person.id === viewerId
      const inactive = person.active === false
      const profileHref = isSelf ? '/profile' : person.role === 'faculty' && !inactive ? `/faculty/${person.id}` : `/users/${person.id}`
      return <article className={`admin-user-card admin-user-${person.role}`} key={person.id}>
        <Link className="admin-user-profile-link" to={profileHref} aria-label={`View ${person.full_name}'s profile`}>
          <div className="admin-user-head"><Avatar user={person} size="sm" /><div className="admin-user-identity"><h3>{person.full_name}</h3><span><Mail size={13} />{person.email}</span></div>{isSelf && <span className="admin-user-self">You</span>}</div>
          <div className="admin-user-badges"><RoleBadge user={person} /><span className={`admin-user-status ${inactive ? 'admin-user-status-inactive' : 'admin-user-status-active'}`}><i />{inactive ? 'Inactive' : 'Active'}</span><span className={`admin-user-status ${person.verified ? 'admin-user-status-verified' : 'admin-user-status-pending'}`}><BadgeCheck size={13} />{person.verified ? 'Verified' : 'Unverified'}</span></div>
          <div className="admin-user-details"><div><BriefcaseBusiness size={15} /><span><small>Department</small><strong>{person.department || 'Not provided'}</strong></span></div><div><MapPin size={15} /><span><small>Campus</small><strong>{person.campus || 'Not provided'}</strong></span></div></div>
        </Link>
        <div className="admin-user-actions"><button type="button" className="admin-user-verify" onClick={() => onUpdateUser(person, { verified: !person.verified })}><BadgeCheck size={16} />{person.verified ? 'Unverify' : 'Verify'}</button>{!isSelf && <button type="button" className={`admin-user-state-button${inactive ? ' admin-user-reactivate' : ''}`} onClick={() => onUpdateUser(person, { active: inactive })}>{inactive ? 'Reactivate' : 'Deactivate'}</button>}</div>
      </article>
    })}</div> : <div className="admin-users-empty"><Search size={24} /><strong>No accounts match these filters</strong><p>Try another role or search term.</p><button type="button" onClick={() => { setRoleFilter('all'); onSearchChange('') }}>Clear filters</button></div>}
  </div>
}
