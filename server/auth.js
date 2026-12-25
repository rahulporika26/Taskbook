import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Router } from 'express'
import { User } from './models.js'

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32) throw Error('Set JWT_SECRET in .env')
export const auth = Router()

export function issueToken(user) {
  return jwt.sign({sub:user.id, version:user.sessionVersion ?? 0}, secret, {expiresIn:'2h'})
}

export function validEmail(email) {
  return typeof email === 'string' && email.length <= 254 &&
    /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim())
}

export function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72
}

auth.post(['/register', '/login'], async (req, res) => {
  const { email, password } = req.body ?? {}
  if (!validEmail(email) || !validPassword(password))
    return res.status(400).json({error:'Enter a valid email and a password of at least 8 characters (maximum 72 bytes).'})
  const address = email.trim().toLowerCase()
  if (req.path.replace(/\/$/, '').toLowerCase() === '/register') {
    try {
      await User.create({email:address, passwordHash:await bcrypt.hash(password, 12)})
      return res.status(201).json({registered:true})
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({error:'Email already registered.'})
      throw err
    }
  }
  const user = await User.findOne({email:address})
  if (!user || !await bcrypt.compare(password, user.passwordHash))
    return res.status(401).json({error:'Email or password incorrect.'})
  res.set('Cache-Control','no-store').json({token:issueToken(user),email:user.email})
})

export function requireLogin(req, res, next) {
  try {
    const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
    const claims = jwt.verify(token, secret, {algorithms:['HS256']})
    req.owner = claims.sub
    req.sessionVersion = claims.version ?? 0
    next()
  } catch {
    res.status(401).json({error:'Sign in again.'})
  }
}

// Accounts and JWTs created before profile support both start at version zero.
export async function currentSession(req, res, next) {
  if (!/^[a-f\d]{24}$/i.test(req.owner)) return res.status(401).json({error:'Sign in again.'})
  const user = await User.findById(req.owner).select('name email sessionVersion')
  if (!user || user.sessionVersion !== req.sessionVersion)
    return res.status(401).json({error:'Session expired. Sign in again.'})
  req.account = user
  next()
}
