import React, {useEffect, useState} from 'react'
import {gql, useQuery} from '@apollo/client'
import {formatDue, localMinute, phase, toInstant} from './deadlines.js'

export const scheduleQuery = gql`query Schedule { schedule { id title dueAt } }`

export function DueInput({original}) {
  const [value,setValue] = useState(()=>localMinute(original))
  let preview
  try {
    if (value) preview = formatDue(toInstant(value, original))
  } catch (error) { preview = error.message }
  return <div className="date-field">
    <label>Due date and time (optional)
      <input type="datetime-local" name="dueAt" value={value} min="0001-01-01T00:00"
        max="9999-12-31T23:59" onChange={e=>setValue(e.target.value)}/>
    </label>
    <div>{Intl.DateTimeFormat().resolvedOptions().timeZone} {preview && ' · '+preview}</div>
    {value && <button type="button" className="light" onClick={()=>setValue('')}>Remove due date</button>}
  </div>
}

export function DueLabel({dueAt,completed,now}) {
  if (!dueAt) return null
  const label = completed ? 'Completed' : phase(dueAt,now)
  return <time className="deadline" data-phase={label} dateTime={dueAt}>
    {completed ? 'Due date' : label} · {formatDue(dueAt)}
  </time>
}

export function Reminders({now}) {
  const {data,error,refetch} = useQuery(scheduleQuery,{fetchPolicy:'no-cache',pollInterval:30000})
  const [dismissed,dismiss] = useState([])
  const rows = data?.schedule
  useEffect(()=>{
    const refresh = ()=>{if (!document.hidden) refetch().catch(()=>{})}
    document.addEventListener('visibilitychange',refresh)
    return ()=>document.removeEventListener('visibilitychange',refresh)
  },[refetch])
  useEffect(()=>{
    if (!rows) return
    const active = new Set(rows.map(item=>item.id+'@'+item.dueAt))
    dismiss(old=>old.filter(key=>active.has(key.split('|')[0])))
  },[rows])
  if (error) return <p role="alert">Reminders unavailable. Check your connection or sign in again.</p>
  if (!rows?.length) return null
  const items = rows.map(item=>{
    const status = phase(item.dueAt,now)
    return {...item,status,key:item.id+'@'+item.dueAt+'|'+status}
  })
  const overdue = items.filter(item=>item.status==='Overdue').length
  const alerts = items.filter(item=>item.status!=='Upcoming' && !dismissed.includes(item.key))
  return <aside aria-label="Reminders">
    <div role="status" aria-live="polite">
      {alerts.map(item=><div key={item.key} className="notification" data-phase={item.status}>
        <span><strong>{item.status} · {item.title}</strong><br/>{formatDue(item.dueAt)}</span>
        <button className="light" aria-label={'Dismiss reminder for '+item.title}
          onClick={()=>dismiss(old=>[...old,item.key])}>Dismiss</button>
      </div>)}
    </div>
    <details>
      <summary>Schedule · {items.length-overdue} upcoming · {overdue} overdue</summary>
      <ul>{items.map(item=><li key={item.id}>
        <strong>{item.title}</strong>
        <DueLabel dueAt={item.dueAt} now={now}/>
      </li>)}</ul>
    </details>
  </aside>
}
