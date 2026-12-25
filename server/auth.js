import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Router } from 'express'
import { User } from './models.js'

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32) throw Error('Set JWT_SECRET in .env')
export const auth = Router()

auth.post(['/register', '/login'], async (req, res) => {
  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim()) ||
      typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72)
    return res.status(400).json({error:'Enter a valid email and a password of 8 to 72 bytes.'})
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
  res.json({token:jwt.sign({sub:user.id}, secret, {expiresIn:'2h'})})
})

export function requireLogin(req, res, next) {
  try {
    const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
    req.owner = jwt.verify(token, secret, {algorithms:['HS256']}).sub
    next()
  } catch {
    res.status(401).json({error:'Sign in again.'})
  }
}
