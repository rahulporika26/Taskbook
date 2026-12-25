import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { User } from './models.js'
import { issueToken, validEmail, validPassword } from './auth.js'

export const profile = Router()
const details = user => ({name:user.name ?? '', email:user.email})
const fields = new Set(['name','email','currentPassword','newPassword'])

profile.use((req,res,next)=>{
  res.set('Cache-Control','no-store')
  next()
})

profile.get('/', (req,res)=>res.json(details(req.account)))

profile.patch('/', async (req,res)=>{
  const body = req.body ?? {}
  const invalid = error => res.status(400).json({error})
  if (Object.keys(body).some(key=>!fields.has(key))) return invalid('Unsupported profile field.')
  const changes = {}
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 80 ||
        /[\u0000-\u001f\u007f]/.test(body.name))
      return invalid('Use a name of 1 to 80 characters on one line.')
    changes.name = body.name.trim()
  }
  if ('email' in body) {
    if (!validEmail(body.email)) return invalid('Enter a valid email address.')
    const email = body.email.trim().toLowerCase()
    if (email !== req.account.email) changes.email = email
  }
  const changingPassword = 'newPassword' in body
  const sensitive = Boolean(changes.email || changingPassword)
  if (sensitive) {
    if (!validPassword(body.currentPassword)) return invalid('Enter your current password.')
    const account = await User.findById(req.owner).select('passwordHash')
    if (!account || !await bcrypt.compare(body.currentPassword,account.passwordHash))
      return res.status(403).json({error:'Current password is incorrect.'})
    if (changingPassword) {
      if (!validPassword(body.newPassword)) return invalid('Use at least 8 characters and at most 72 bytes.')
      if (body.currentPassword === body.newPassword) return invalid('Choose a different password.')
      changes.passwordHash = await bcrypt.hash(body.newPassword,12)
    }
  }
  if (!Object.keys(changes).length) return invalid('No changes to save.')

  // Match the original version atomically so two sensitive edits cannot reuse a stale token.
  const filter = {_id:req.owner, sessionVersion:req.sessionVersion || {$in:[null,0]}}
  const update = {$set:changes}
  if (sensitive) update.$inc = {sessionVersion:1}
  try {
    const user = await User.findOneAndUpdate(filter,update,{returnDocument:'after',runValidators:true})
      .select('name email sessionVersion')
    if (!user) return res.status(401).json({error:'Session expired. Sign in again.'})
    res.json({...details(user), ...(sensitive ? {token:issueToken(user)} : {})})
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({error:'Email already registered.'})
    throw error
  }
})
