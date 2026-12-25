import { cache } from './tasks.js'

// One atomic operation so a counter cannot be left without an expiration.
const countRequest = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], 60) end
  return {count, redis.call('TTL', KEYS[1])}
`

export function limit(scope, maximum) {
  return async (req, res, next) => {
    const key = 'taskbook:rate:' + scope + ':' + (req.owner || req.ip)
    let result
    try {
      result = await cache.eval(countRequest, {keys:[key], arguments:[]})
    } catch {
      return res.status(503).set('Retry-After','5').json({error:'Request limits unavailable. Try again shortly.'})
    }
    const [count, ttl] = result
    const wait = Math.max(1, ttl)
    res.set('RateLimit-Limit', String(maximum))
    res.set('RateLimit-Remaining', String(Math.max(0,maximum-count)))
    if (count <= maximum) return next()
    res.set('Retry-After', String(wait))
    res.status(429).json({error:'Too many requests. Try again in ' + wait + ' seconds.'})
  }
}
