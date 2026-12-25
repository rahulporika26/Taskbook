import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSchema, validateSchema } from 'graphql'
import jwt from 'jsonwebtoken'
import { Task } from './models.js'
import { typeDefs, resolvers } from './tasks.js'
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
