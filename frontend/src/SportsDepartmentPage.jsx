import { useEffect, useMemo, useState } from 'react'
import { Medal, Plus, Search, Trophy, UsersRound, X } from 'lucide-react'
import { request } from './api.js'
import { useCampusBridge } from './App.jsx'
import AnnualParticipationEditor from './AnnualParticipationEditor'
import { Avatar, Metric } from './components.jsx'

const emptySport = () => ({ name: '', competitions: 0, medals: { gold: 0, silver: 0, bronze: 0 }, record: '' })
const readRecord = student => ({ enabled: Boolean(student.athletics?.university_representative), sports: (student.athletics?.sports || []).map(item => ({ ...emptySport(), ...item, medals: { ...emptySport().medals, ...item.medals } })), annual: student.athletics?.annual_competitions || [] })

export default function SportsDepartmentPage() {
  const { token, notify } = useCampusBridge()
  const [students, setStudents] = useState([])
  const [report, setReport] = useState(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const load = async () => {
    try {
      const [people, summary] = await Promise.all([request('/sports/students', {}, token), request('/sports/report', {}, token)])
      setStudents(people); setReport(summary)
      if (selected) { const updated = people.find(item => item.id === selected.id); if (updated) setSelected(updated) }
    } catch (error) { notify(error.message, 'error') }
  }
  useEffect(() => { load() }, [token])
  const visible = useMemo(() => students.filter(item => `${item.full_name} ${item.email}`.toLowerCase().includes(search.toLowerCase())), [students, search])
  const choose = student => { setSelected(student); setDraft(readRecord(student)) }
  const editSport = (index, key, value) => setDraft(current => ({ ...current, sports: current.sports.map((item, row) => row === index ? { ...item, [key]: value } : item) }))
  const editMedal = (index, color, value) => setDraft(current => ({ ...current, sports: current.sports.map((item, row) => row === index ? { ...item, medals: { ...item.medals, [color]: value } } : item) }))
  const save = async event => {
    event.preventDefault()
    if (!selected) return
    setSaving(true)
    try {
      const updated = await request(`/sports/students/${selected.id}/athletics`, { method: 'PUT', body: JSON.stringify({
        university_representative: draft.enabled,
        sports: draft.enabled ? draft.sports.filter(item => item.name.trim()).map(item => ({ name: item.name.trim(), competitions: Number(item.competitions) || 0, medals: Object.fromEntries(['gold', 'silver', 'bronze'].map(color => [color, Number(item.medals[color]) || 0])), record: item.record || '' })) : [],
        annual_competitions: draft.enabled ? draft.annual.map(item => ({ year: Number(item.year), count: Number(item.count) })) : [],
      }) }, token)
      setStudents(items => items.map(item => item.id === updated.id ? updated : item))
      setSelected(updated); setDraft(readRecord(updated))
      setReport(await request('/sports/report', {}, token))
      notify('Athlete record saved.')
    } catch (error) { notify(error.message, 'error') } finally { setSaving(false) }
  }
  const maxSport = Math.max(1, ...(report?.sports || []).map(item => item.competitions))
  const maxYear = Math.max(1, ...(report?.years || []).map(item => item.count))
  return <div className="sports-department">
    <div className="sports-department-head"><span className="eyebrow">Sports Department</span><h1>Athlete records & analytics</h1><p>Verify university athletes, maintain competition results, and review department participation.</p></div>
    <div className="sports-report-metrics"><Metric icon={UsersRound} value={report?.athletes ?? '—'} label="University athletes" tone="blue" /><Metric icon={Trophy} value={report?.competitions ?? '—'} label="Competition entries" tone="violet" /><Metric icon={Medal} value={report?.medals ?? '—'} label="Medals awarded" tone="green" /></div>
    <div className="sports-report-grid">
      <section className="panel sports-report-card"><h2>Competitions by sport</h2><p>Recorded entries across all verified athletes</p>{report?.sports?.length ? report.sports.map(item => <div className="sports-bar-row" key={item.name}><div><strong>{item.name}</strong><span>{item.athletes} athletes · {item.medals} medals</span></div><div className="sports-bar-track"><i style={{ width: `${100 * item.competitions / maxSport}%` }} /></div><b>{item.competitions}</b></div>) : <div className="sports-empty">No sport records yet.</div>}</section>
      <section className="panel sports-report-card"><h2>Entries by year</h2><p>Annual university participation</p>{report?.years?.length ? <div className="sports-year-chart">{report.years.map(item => <div key={item.year}><b>{item.count}</b><i style={{ height: `${Math.max(5, 100 * item.count / maxYear)}%` }} /><span>{item.year}</span></div>)}</div> : <div className="sports-empty">No yearly entries yet.</div>}</section>
    </div>
    <div className="sports-report-grid"><section className="panel sports-report-card"><h2>Athletes by campus</h2><p>Representation across university locations</p>{report?.campuses?.length ? report.campuses.map(item => <div className="sports-summary-row" key={item.name}><span>{item.name}</span><strong>{item.athletes}</strong></div>) : <div className="sports-empty">No verified athletes yet.</div>}</section><section className="panel sports-report-card"><h2>Top athletes</h2><p>Ranked by medals, then competition entries</p>{report?.top_athletes?.length ? report.top_athletes.map((item, index) => <div className="sports-summary-row" key={item.id}><span><b>{index + 1}.</b> {item.name}<small> · {item.campus}</small></span><strong>{item.medals} medals</strong></div>) : <div className="sports-empty">No athlete results yet.</div>}</section></div>
    <div className="sports-management-grid"><section className="panel sports-students"><h2>Student athletes</h2><label className="sports-search"><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search student name or email" /></label><div className="sports-student-list">{visible.map(student => <button type="button" key={student.id} onClick={() => choose(student)} className={selected?.id === student.id ? 'selected' : ''}><Avatar user={student} size="sm" /><span><strong>{student.full_name}</strong><small>{student.email}</small></span><em>{student.athletics?.university_representative ? 'Athlete' : 'Student'}</em></button>)}{!visible.length && <div className="sports-empty">No matching students.</div>}</div></section>
      <section className="panel sports-editor">{!selected ? <div className="sports-empty">Select a student to verify athlete status and add sports records.</div> : <form onSubmit={save}><div className="sports-editor-heading"><div><h2>{selected.full_name}</h2><p>{selected.program || selected.department} · {selected.campus}</p></div><span className="sports-hod-chip">HOD managed</span></div><label className="setting-toggle"><span><strong>University athlete</strong><small>Show verified sports analytics on this student's profile</small></span><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /></label>{draft.enabled && <><h3>Sports and medals</h3>{draft.sports.map((item, index) => <div className="sports-edit-row" key={index}><label>Sport<input required value={item.name} onChange={event => editSport(index, 'name', event.target.value)} /></label><label>Competitions<input type="number" min="0" value={item.competitions} onChange={event => editSport(index, 'competitions', event.target.value)} /></label>{['gold', 'silver', 'bronze'].map(color => <label key={color}>{color} medals<input type="number" min="0" value={item.medals[color]} onChange={event => editMedal(index, color, event.target.value)} /></label>)}<label className="sports-record-label">Result or performance record<input value={item.record} onChange={event => editSport(index, 'record', event.target.value)} /></label><button type="button" className="button button-danger-soft button-small" onClick={() => setDraft(current => ({ ...current, sports: current.sports.filter((_, row) => row !== index) }))}><X size={14} />Remove</button></div>)}<button type="button" className="button button-secondary button-small" onClick={() => setDraft(current => ({ ...current, sports: [...current.sports, emptySport()] }))}><Plus size={14} />Add sport</button><h3>Participation by year</h3><AnnualParticipationEditor rows={draft.annual} onChange={annual => setDraft(current => ({ ...current, annual }))} /></>}<div className="sports-save"><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save athlete record'}</button></div></form>}</section></div>
  </div>
}
