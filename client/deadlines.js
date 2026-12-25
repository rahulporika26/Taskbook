const hour = 60 * 60 * 1000

export function localMinute(value) {
  if (!value) return ''
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset()*60000)
  return local.toISOString().slice(0,16)
}

export function toInstant(value, original) {
  if (!value) return null
  if (original && localMinute(original) === value) return original
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || localMinute(date) !== value)
    throw new Error('This time does not exist in your time zone. Choose another local time.')
  return date.toISOString()
}

export function phase(dueAt, now) {
  const remaining = Date.parse(dueAt) - now
  if (remaining <= 0) return 'Overdue'
  return remaining <= hour ? 'Due soon' : 'Upcoming'
}

export function formatDue(value) {
  return new Date(value).toLocaleString(undefined, {
    day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', timeZoneName:'short'
  })
}
