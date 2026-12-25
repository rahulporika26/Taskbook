import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { createClient } from 'redis'
import mongoose from 'mongoose'
import { User, Task } from './models.js'

async function post(path, body, token) {
  const response = await fetch('http://127.0.0.1:4000/' + path, {
    method:'POST', headers:{'Content-Type':'application/json',authorization:'Bearer '+token},
    body:JSON.stringify(body)
  })
  return {status:response.status, retry:response.headers.get('retry-after'), ...await response.json()}
}
const graphql = (token, query, variables) => post('graphql',{query,variables},token)
const list = '{getTasks{id completed}}'
const search = (token, keywords) => graphql(token,
  'query($keywords:String!){searchTasks(keywords:$keywords){id}}',{keywords})
const edit = 'mutation($id:ID!){updateTask(id:$id,input:{title:"Revised",description:"",completed:true}){completed}}'
const remove = 'mutation($id:ID!){deleteTask(id:$id){id}}'

test('private tasks, cache and search', async t => {
  const users = []
  const redis = createClient({url:'redis://127.0.0.1:6379'})
  await mongoose.connect('mongodb://127.0.0.1:27017/taskbook')
  t.after(async () => {
    try {
      for (const email of users) {
        const user = await User.findOne({email})
        if (!user) continue
        for (const task of await Task.find({userId:user.id})) {
          await fetch('http://127.0.0.1:9200/taskbook/_doc/'+task.id,{method:'DELETE'})
          await task.deleteOne()
        }
        if (redis.isReady) await redis.del('taskbook:'+user.id)
        await user.deleteOne()
      }
    } finally {
      if (redis.isOpen) redis.destroy()
      await mongoose.disconnect()
    }
  })
  await redis.connect()
  async function account() {
    const body = {email:randomUUID()+'@example.test', password:randomUUID()}
    assert.equal((await post('api/register',body)).status,201)
    users.push(body.email)
    assert.equal((await post('api/register',body)).status,409)
    assert.equal((await post('api/login',{...body,password:'incorrect'})).status,401)
    const {token} = await post('api/login',body)
    assert.ok(token)
    const record = await User.findOne({email:body.email}).lean()
    assert.ok(!('password' in record) && record.passwordHash !== body.password)
    assert.ok(await bcrypt.compare(body.password,record.passwordHash))
    assert.equal(bcrypt.getRounds(record.passwordHash),12)
    const claims = jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256']})
    assert.equal(claims.sub,String(record._id))
    assert.equal(claims.exp-claims.iat,7200)
    return token
  }
  const a = await account(), b = await account()
  const key = 'taskbook:'+(await User.findOne({email:users[0]})).id
  assert.equal((await graphql('',list)).status,401)
  assert.equal((await graphql(a+'invalid',list)).status,401)
  const expired = jwt.sign({sub:jwt.decode(a).sub},process.env.JWT_SECRET,{expiresIn:-1})
  assert.equal((await graphql(expired,list)).status,401)
  for (const body of [{},{email:'a@@b.co',password:randomUUID()},{email:users[0],password:'short'}])
    assert.equal((await post('api/register',body)).status,400)
  assert.equal((await post('graphql',{query:'{invalidField}'},a)).status,400)
  assert.deepEqual((await graphql(a,list)).data.getTasks,[])
  assert.equal(await redis.get(key),'[]')
  const ttl = await redis.ttl(key)
  assert.ok(ttl > 0 && ttl <= 600)
  const create = 'mutation($input:TaskInput!){createTask(input:$input){id}}'
  const input = {title:'Orchid',description:'Lavender',completed:false}
  assert.ok((await graphql(a,create,{input:{...input,title:' '}})).errors)
  assert.ok((await graphql(a,create,{input:{...input,description:'x'.repeat(2001)}})).errors)
  assert.ok((await graphql(a,edit,{id:'invalid'})).errors)
  const {id} = (await graphql(a,create,{input})).data.createTask
  await mongoose.disconnect()
  await mongoose.connect('mongodb://127.0.0.1:27017/taskbook')
  const stored = await Task.findById(id)
  assert.equal(stored.userId.toString(),jwt.decode(a).sub)
  assert.ok(stored.createdAt instanceof Date && stored.updatedAt instanceof Date)
  assert.equal(stored.title,input.title)
  assert.equal(stored.priority,'Medium')
  assert.equal(await redis.get(key),null)
  for (const word of ['Orchid','Lavender'])
    assert.deepEqual((await search(a,word)).data.searchTasks,[{id}])
  assert.deepEqual((await search(b,'Orchid')).data.searchTasks,[])
  assert.deepEqual((await graphql(b,list)).data.getTasks,[])
  for (const mutation of [edit,remove]) assert.ok((await graphql(b,mutation,{id})).errors)
  for (let i=0;i<2;i++) assert.deepEqual((await graphql(a,list)).data.getTasks,[{id,completed:false}])
  // A changed test-only cache entry distinguishes a real hit from a database read.
  await redis.set(key,JSON.stringify([{id,completed:true}]),{PX:1500})
  assert.equal((await graphql(a,list)).data.getTasks[0].completed,true)
  await new Promise(resolve=>setTimeout(resolve,1600))
  assert.equal((await graphql(a,list)).data.getTasks[0].completed,false)
  assert.ok((await graphql(a,edit,{id})).data.updateTask.completed)
  assert.equal(await redis.get(key),null)
  assert.deepEqual((await search(a,'Orchid')).data.searchTasks,[])
  assert.deepEqual((await search(a,'Revised')).data.searchTasks,[{id}])
  assert.equal((await graphql(a,list)).data.getTasks[0].completed,true)
  assert.equal((await graphql(a,remove,{id})).data.deleteTask.id,id)
  assert.equal(await redis.get(key),null)
  assert.equal(await Task.findById(id),null)
  assert.ok((await graphql(a,remove,{id})).errors)
  assert.equal((await fetch('http://127.0.0.1:9200/taskbook/_doc/'+id)).status,404)
  assert.deepEqual((await graphql(a,list)).data.getTasks,[])
  await t.test('paged cache, priority, combined search and owner isolation', async ()=>{
    const query = 'query($p:Int!,$q:String!){taskPage(page:$p,pageSize:1,keywords:$q,completed:false,priority:High){items{id title description completed priority dueAt} page total}}'
    const read = async (token,p=1,q='') => (await graphql(token,query,{p,q})).data.taskPage
    assert.equal((await read(a)).total,0)
    // Insert a pre-upgrade document for the disposable owner only.
    const legacy = await Task.collection.insertOne({
      userId:new mongoose.Types.ObjectId(jwt.decode(a).sub),title:'Legacy',
      description:'',completed:false,createdAt:new Date(),updatedAt:new Date()
    })
    const medium = await graphql(a,'{taskPage(priority:Medium){items{id priority}}}')
    assert.deepEqual(medium.data.taskPage.items,[{id:String(legacy.insertedId),priority:'Medium'}])
    await Task.collection.deleteOne({_id:legacy.insertedId})
    assert.ok((await graphql(a,create,{input:{...input,priority:'Urgent'}})).errors)
    assert.ok((await graphql(a,'{taskPage(page:0){total}}')).errors)
    assert.ok((await graphql(a,'{taskPage(pageSize:51){total}}')).errors)
    for (const priority of ['Low','High','High'])
      assert.ok((await graphql(a,create,{input:{...input,priority}})).data.createTask.id)
    const first = await read(a)
    assert.equal(first.total,2)
    assert.equal(first.items[0].priority,'High')
    const version = await redis.get(key+':version')
    const cached = await redis.get(key+':'+version+':false:High:1:1')
    assert.deepEqual(JSON.parse(cached),first)
    assert.deepEqual(await read(a,1,'Lavender'),first)
    const second = await read(a,2,'Orchid')
    assert.notEqual(second.items[0].id,first.items[0].id)
    assert.equal((await read(b,1,'Orchid')).total,0)
    assert.equal((await read(b)).total,0)
    await graphql(a,edit,{id:first.items[0].id})
    const updated = await Task.findById(first.items[0].id)
    assert.equal(updated.priority,'High')
    const indexed = await (await fetch('http://127.0.0.1:9200/taskbook/_doc/'+updated.id)).json()
    assert.equal(indexed._source.priority,'High')
    assert.equal(indexed._source.completed,true)
    assert.equal((await read(a)).total,1)
    assert.equal((await read(a,2,'Orchid')).page,1)
    await graphql(a,remove,{id:second.items[0].id})
    assert.equal((await read(a)).total,0)
  })
  await t.test('private deadlines, reminders, cache and index lifecycle', async ()=>{
    const deadlines = async token => (await graphql(token,'{schedule{id dueAt}}')).data.schedule
    const change = 'mutation($id:ID!,$input:TaskInput!){updateTask(id:$id,input:$input){id dueAt}}'
    const page = '{taskPage{items{id dueAt}}}'
    const dueAt = '2030-06-01T04:30:00.000Z'
    assert.deepEqual(await deadlines(a),[])
    assert.ok((await graphql(a,create,{input:{...input,dueAt:'2030-02-30T12:00Z'}})).errors)
    const {id} = (await graphql(a,create,{input:{...input,dueAt:'2030-06-01T10:00+05:30'}})).data.createTask
    const cachedDue = async () => (await graphql(a,page)).data.taskPage.items.find(row=>row.id===id).dueAt
    assert.equal(await cachedDue(),dueAt)
    assert.equal((await Task.findById(id)).dueAt.toISOString(),dueAt)
    assert.deepEqual(await deadlines(a),[{id,dueAt}])
    assert.deepEqual(await deadlines(b),[])
    assert.ok((await graphql(b,change,{id,input:{...input,dueAt:null}})).errors)
    assert.equal((await graphql(a,change,{id,input:{...input,completed:true}})).data.updateTask.dueAt,dueAt)
    assert.deepEqual(await deadlines(a),[])
    await graphql(a,change,{id,input})
    assert.deepEqual(await deadlines(a),[{id,dueAt}])
    const past = '2020-01-01T00:00:00.000Z'
    const indexed = async () => (await (await fetch('http://127.0.0.1:9200/taskbook/_doc/'+id)).json())._source.dueAt
    await graphql(a,change,{id,input:{...input,dueAt:past}})
    assert.equal(await cachedDue(),past)
    assert.equal(await indexed(),past)
    assert.deepEqual(await deadlines(a),[{id,dueAt:past}])
    assert.ok((await search(a,'Lavender')).data.searchTasks.some(task=>task.id===id))
    await graphql(a,change,{id,input:{...input,dueAt:null}})
    assert.equal(await cachedDue(),null)
    assert.equal(await indexed(),null)
    assert.deepEqual(await deadlines(a),[])
    await graphql(a,change,{id,input:{...input,dueAt}})
    await graphql(a,remove,{id})
    assert.deepEqual(await deadlines(a),[])
  })
  await t.test('HTTP 429, Retry-After, separate users and reset', async ()=>{
    const counter = 'taskbook:rate:graphql:'+jwt.decode(a).sub
    assert.ok(await redis.ttl(counter)>0)
    await redis.set(counter,'99',{EX:60})
    assert.equal((await graphql(a,list)).status,200)
    const blocked = await graphql(a,list)
    assert.equal(blocked.status,429)
    assert.ok(Number(blocked.retry)>0 && Number(blocked.retry)<=60)
    assert.equal((await graphql(b,list)).status,200)
    await redis.pExpire(counter,100)
    await new Promise(resolve=>setTimeout(resolve,200))
    assert.equal((await graphql(a,list)).status,200)
  })
  await t.test('profile ownership, legacy users, credentials and token revocation', async ()=>{
    const email = randomUUID()+'@example.test'
    const nextEmail = randomUUID()+'@example.test'
    const password = randomUUID()
    const newPassword = randomUUID()
    // Reproduce a legacy record and JWT without updating any existing accounts.
    const {insertedId} = await User.collection.insertOne({email,passwordHash:await bcrypt.hash(password,12)})
    users.push(email,nextEmail)
    const legacy = jwt.sign({sub:String(insertedId)},process.env.JWT_SECRET,{expiresIn:300})
    const profile = async (token,body)=>{
      const response = await fetch('http://127.0.0.1:4000/api/profile',{
        method:body ? 'PATCH':'GET',
        headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify(body)
      })
      const result = await response.json()
      assert.ok(Object.keys(result).every(k=>['name','email','token','error'].includes(k)))
      return {status:response.status,...result}
    }
    assert.equal((await profile('')).status,401)
    assert.equal((await profile('invalid',{name:'Not permitted'})).status,401)
    assert.deepEqual(await profile(legacy),{status:200,name:'',email})
    const before = await profile(b)
    assert.equal((await profile(legacy,{userId:jwt.decode(b).sub,name:'Other'})).status,400)
    for (const change of [{name:'   '},{name:'a'.repeat(81)},{email:'not-an-email'},
      {sessionVersion:9},{passwordHash:'test'},{email:nextEmail},{newPassword:'short',currentPassword:password},
      {newPassword:password,currentPassword:password},{newPassword:'é'.repeat(37),currentPassword:password}])
      assert.equal((await profile(legacy,change)).status,400)
    assert.equal((await profile(legacy,{email:nextEmail,currentPassword:randomUUID()})).status,403)
    assert.equal((await profile(legacy,{newPassword,currentPassword:randomUUID()})).status,403)
    assert.equal((await profile(legacy,{email:before.email.toUpperCase(),currentPassword:password,name:'Rollback'})).status,409)
    assert.deepEqual(await profile(legacy),{status:200,name:'',email})
    assert.equal((await profile(legacy,{name:'  Mira  '})).name,'Mira')
    const task = (await graphql(legacy,create,{input})).data.createTask
    const changed = await profile(legacy,{email:nextEmail.toUpperCase(),currentPassword:password})
    assert.equal(changed.status,200)
    assert.equal(changed.email,nextEmail)
    assert.equal((await profile(legacy)).status,401)
    assert.equal((await graphql(legacy,list)).status,401)
    assert.equal((await post('api/login',{email,password})).status,401)
    const otherSession = (await post('api/login',{email:nextEmail,password})).token
    assert.ok(otherSession)
    const updated = await profile(changed.token,{currentPassword:password,newPassword})
    assert.equal(updated.status,200)
    assert.equal((await profile(otherSession)).status,401)
    assert.equal((await graphql(changed.token,list)).status,401)
    assert.equal((await post('api/login',{email:nextEmail,password})).status,401)
    const login = await post('api/login',{email:nextEmail,password:newPassword})
    assert.equal(login.status,200)
    assert.deepEqual(await profile(login.token),{status:200,name:'Mira',email:nextEmail})
    const record = await User.findById(insertedId).lean()
    assert.equal(bcrypt.getRounds(record.passwordHash),12)
    assert.ok(await bcrypt.compare(newPassword,record.passwordHash))
    assert.ok(!('password' in record || 'newPassword' in record || 'currentPassword' in record))
    assert.deepEqual((await graphql(updated.token,list)).data.getTasks,[{id:task.id,completed:false}])
    assert.deepEqual(await profile(b),before)
    assert.deepEqual((await graphql(b,list)).data.getTasks,[])
  })
})
