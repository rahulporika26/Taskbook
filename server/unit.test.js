import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSchema, validateSchema } from 'graphql'
import jwt from 'jsonwebtoken'
import { Task } from './models.js'
import { typeDefs, resolvers, parseDueAt } from './tasks.js'
import { phase, localMinute, toInstant } from '../client/deadlines.js'

test('deadline offsets, validation, local round trip and reminder boundaries', ()=>{
  const due = '2028-02-29T04:30:00.000Z'
  assert.equal(parseDueAt('2028-02-29T10:00+05:30').toISOString(),due)
  assert.equal(parseDueAt('2028-02-28T23:30:00-05:00').toISOString(),due)
  assert.equal(parseDueAt(null),null)
  for (const invalid of ['','0000-12-31T23:30-03:00','2027-02-29T10:00Z','2028-02-29T24:00Z','2028-02-29T12:00','2028-02-29T11:00+15:00'])
    assert.throws(()=>parseDueAt(invalid),/valid due date/)
  assert.equal(toInstant(localMinute(due)),due)
  const original = '2030-11-03T06:30:17.345Z'
  assert.equal(toInstant(localMinute(original),original),original)
  assert.equal(toInstant(''),null)
  const time = Date.parse(due)
  assert.equal(phase(due,time-3600001),'Upcoming')
  assert.equal(phase(due,time-3600000),'Due soon')
  assert.equal(phase(due,time),'Overdue')
})
import { requireLogin } from './auth.js'

test('GraphQL contract has a resolver for each operation', () => {
  const schema = buildSchema(typeDefs)
  assert.deepEqual(validateSchema(schema), [])
  for (const type of ['Query','Mutation'])
    for (const name of Object.keys(schema.getType(type).getFields()))
      assert.equal(typeof resolvers[type][name], 'function')
})

test('task defaults and validation', async () => {
  const task = new Task({title:'   '})
  assert.equal(task.completed, false)
  assert.equal(task.description,'')
  await assert.rejects(task.validate(), error => Boolean(error.errors.title && error.errors.userId))
})

test('reject blank title and invalid ID before writing', async () => {
  const {createTask, deleteTask} = resolvers.Mutation
  await assert.rejects(createTask(null,{input:{title:' '}},{owner:'test'}), /title/)
  await assert.rejects(deleteTask(null,{id:'abc'},{owner:'test'}), /ID/)
})

test('only a valid login token supplies identity', () => {
  const check = token => {
    const req = {get:()=> 'Bearer '+token}
    const res = {status(code){this.code=code;return this},json(){}}
    requireLogin(req,res,()=>{})
    return req.owner || res.code
  }
  const sign = expiresIn => jwt.sign({sub:'alice'}, process.env.JWT_SECRET, {expiresIn})
  assert.equal(check('bad'),401)
  assert.equal(check(sign(-1)),401)
  assert.equal(check(sign(60)),'alice')
})
