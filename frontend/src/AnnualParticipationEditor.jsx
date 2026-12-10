import { Plus, Trash2 } from 'lucide-react'

export default function AnnualParticipationEditor({ rows, onChange }) {
  const currentYear = new Date().getFullYear()
  const update = (index, field, value) => onChange(rows.map((row, i) => i === index ? { ...row, [field]: value } : row))
  return <section className="annual-participation-editor" aria-labelledby="annual-participation-title">
    <div className="annual-participation-heading">
      <div><h3 id="annual-participation-title">Competition entries by year</h3><p>Enter the total competitions you represented your university in across all sports for each year. These records update your profile chart.</p></div>
      <button type="button" className="button button-secondary button-small" onClick={() => onChange([...rows, { year: '', count: '' }])}><Plus size={15} />Add year</button>
    </div>
    {!rows.length && <p className="annual-participation-empty">No years added yet. Choose Add year to record your participation.</p>}
    {rows.map((row, index) => <div className="annual-participation-row" key={index}>
      <label>Year<input aria-label={`Participation year ${index + 1}`} type="number" required min="1900" max={currentYear} step="1" placeholder={String(currentYear)} value={row.year} onChange={e => update(index, 'year', e.target.value)} /></label>
      <label>Competition entries<input aria-label={`Competition entries ${index + 1}`} type="number" required min="0" max="10000" step="1" placeholder="0" value={row.count} onChange={e => update(index, 'count', e.target.value)} /></label>
      <button type="button" className="button button-secondary button-small text-danger" aria-label={`Remove participation year ${row.year || index + 1}`} onClick={() => onChange(rows.filter((_, i) => i !== index))}><Trash2 size={15} />Remove</button>
    </div>)}
    <small>Years participated counts years with at least one competition. Select Save changes below to save your records.</small>
  </section>
}
