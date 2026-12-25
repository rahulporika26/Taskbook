import { createClient } from 'redis'
import { Task } from './models.js'
import { GraphQLError } from 'graphql'
import { randomUUID } from 'node:crypto'

export const cache = createClient({url:'redis://127.0.0.1:6379',disableOfflineQueue:true})
cache.on('error', err => console.error(err.message))
const index = 'http://127.0.0.1:9200/taskbook'
async function elastic(path, method, data) {
  const response = await fetch((path === '/_search/scroll' ? new URL(index).origin : index) + path, {
    method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(data),
    signal:AbortSignal.timeout(10000)
  })
  if (!response.ok && !(method === 'DELETE' && response.status === 404))
    throw Error('Search service error ' + response.status)
  return response.json()
}

export async function prepareIndex() {
  const response = await fetch(index, {method:'HEAD'})
  if (response.status === 404) {
    await elastic('', 'PUT', {settings:{number_of_replicas:0}, mappings:{properties:{
      userId:{type:'keyword'}, title:{type:'text'}, description:{type:'text'}
    }}})
  } else if (!response.ok) throw Error('Cannot open search index')
  else await elastic('/_settings','PUT',{number_of_replicas:0})
}

const key = owner => 'taskbook:' + owner
const view = task => ({
  id:task.id, title:task.title, description:task.description, completed:task.completed,
  priority:task.priority ?? 'Medium', dueAt:task.dueAt ? new Date(task.dueAt).toISOString() : null
})

// Require an explicit zone and reject calendar overflow before Date normalizes it.
export function parseDueAt(value) {
  if (value === null) return null
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(value)
  const instant = new Date(value)
  if (!match || match[1].startsWith('0000') || !Number.isFinite(instant.getTime()) ||
      new Date(match[1]).toISOString().slice(0,10) !== match[1] ||
      instant.getUTCFullYear() < 1 || instant.getUTCFullYear() > 9999)
    throw new GraphQLError('Enter a valid due date and time with Z or a UTC offset.')
  return instant
}
// Only cache a read if no mutation invalidated it while MongoDB was responding.
const pending = new Map()
async function list(owner) {
  const hit = await cache.get(key(owner))
  if (hit) return JSON.parse(hit).map(view)
  if (pending.has(owner)) return pending.get(owner)
  const read = Task.find({userId:owner}).sort({createdAt:-1}).then(async rows => {
    const tasks = rows.map(view)
    if (pending.get(owner) === read) await cache.set(key(owner), JSON.stringify(tasks), {EX:600})
    return tasks
  }).finally(() => {
    if (pending.get(owner) === read) pending.delete(owner)
  })
  pending.set(owner, read)
  return read
}

// Read matching IDs in batches so a result beyond the first 1,000 can still
// appear after MongoDB applies ownership, priority and completion filters.
async function matchingIds(owner, words) {
  let result = await elastic('/_search?scroll=1m','POST',{
    size:1000, sort:['_doc'], track_total_hits:true, _source:false, query:{bool:{
      filter:[{term:{userId:owner}}],
      must:[{multi_match:{query:words, fields:['title','description']}}]
    }}
  })
  const ids = []
  try {
    while (result.hits.hits.length) {
      ids.push(...result.hits.hits.map(hit=>hit._id))
      if (ids.length >= result.hits.total.value) break
      result = await elastic('/_search/scroll','POST',{scroll:'1m',scroll_id:result._scroll_id})
    }
    return ids
  } finally {
    if (result._scroll_id) await elastic('/_search/scroll','DELETE',{scroll_id:[result._scroll_id]})
  }
}

const versionKey = owner => key(owner) + ':version'
async function taskPage(owner, {keywords='', completed, priority, page, pageSize}) {
  if (page < 1 || pageSize < 1 || pageSize > 50)
    throw new GraphQLError('Use a positive page and a page size from 1 to 50.')
  const words = keywords.trim()
  const filter = {userId:owner}
  if (completed != null) filter.completed = completed
  if (priority === 'Medium') filter.$or = [{priority}, {priority:{$exists:false}}]
  else if (priority) filter.priority = priority
  let pageKey
  if (words) filter._id = {$in:await matchingIds(owner, words)}
  else {
    const version = await cache.get(versionKey(owner)) || 'initial'
    pageKey = [key(owner),version,completed ?? 'all',priority || 'all',page,pageSize].join(':')
    const cached = await cache.get(pageKey)
    if (cached) return JSON.parse(cached)
  }
  const total = await Task.countDocuments(filter)
  const current = Math.min(page, Math.max(1, Math.ceil(total/pageSize)))
  const rows = await Task.find(filter).sort({createdAt:-1,_id:-1}).skip((current-1)*pageSize).limit(pageSize)
  const result = {items:rows.map(view), total, page:current}
  if (pageKey && current === page) await cache.set(pageKey,JSON.stringify(result),{EX:600})
  return result
}

async function search(owner, words) {
  if (!words.trim()) return list(owner)
  const ids = await matchingIds(owner, words)
  return (await Task.find({userId:owner, _id:{$in:ids}}).sort({createdAt:-1})).map(view)
}

// Serialize writes per document. Re-read the source record so a delayed retry
// never recreates a deleted task or restores an older title or deadline.
const syncing = new Map()
const retries = new Map()
function syncTask(owner, id) {
  clearTimeout(retries.get(id))
  retries.delete(id)
  const previous = syncing.get(id) || Promise.resolve()
  const work = previous.catch(()=>{}).then(async ()=>{
    const latest = await Task.findOne({_id:id,userId:owner})
    pending.delete(owner)
    await Promise.all([
      cache.multi().del(key(owner)).set(versionKey(owner),randomUUID(),{EX:1200}).exec(),
      elastic('/_doc/' + id + '?refresh=wait_for', latest ? 'PUT':'DELETE',
        latest ? {...view(latest), userId:owner} : undefined)
    ])
  }).catch(err=>{
    if (syncing.get(id) === work) {
      const timer = setTimeout(()=>syncTask(owner,id).catch(()=>{}),15000)
      retries.set(id,timer.unref())
    }
    throw err
  }).finally(()=>{
    if (syncing.get(id) === work) syncing.delete(id)
  })
  syncing.set(id,work)
  return work
}

async function change(owner, id, input, remove = false) {
  if (input && Object.hasOwn(input,'dueAt')) input = {...input,dueAt:parseDueAt(input.dueAt)}
  if (input?.priority === null) throw new GraphQLError('Choose Low, Medium or High.')
  if (id !== undefined && !/^[a-f\d]{24}$/i.test(id)) throw new GraphQLError('Invalid task ID.')
  if (!remove && (!input.title.trim() || input.title.trim().length > 120 || input.description.length > 2000))
    throw new GraphQLError('Check the title and description lengths.')
  const filter = {_id:id, userId:owner}
  let task
  if (remove) task = await Task.findOneAndDelete(filter)
  else if (id) task = await Task.findOneAndUpdate(filter, input, {returnDocument:'after', runValidators:true})
  else task = await Task.create({...input, userId:owner})
  if (!task) throw new GraphQLError('Task not found.')
  pending.delete(owner)
  try {
    await syncTask(owner,task.id)
  } catch (err) {
    console.error(err.message)
    throw new GraphQLError('Change saved. Cache or search sync is delayed and will retry automatically.', {extensions:{code:'SYNC_FAILED'}})
  }
  return view(task)
}

// Share one read between paginated list fields and page metadata per request.
function pageFor(context, args) {
  context.pages ??= new Map()
  const id = JSON.stringify([args.keywords || '',args.completed,args.priority,args.page,args.pageSize])
  if (!context.pages.has(id)) context.pages.set(id,taskPage(context.owner,args))
  return context.pages.get(id)
}

export const typeDefs = `
  enum Priority { Low Medium High }
  type Task { id: ID!, title: String!, description: String!, completed: Boolean!, priority: Priority!, dueAt: String }
  input TaskInput { title: String!, description: String!, completed: Boolean!, priority: Priority, dueAt: String }
  type Deadline { id: ID!, title: String!, dueAt: String! }
  type TaskPage { items: [Task!]!, total: Int!, page: Int! }
  type Query {
    schedule: [Deadline!]!
    getTasks: [Task!]!
    searchTasks(keywords: String!, completed: Boolean, priority: Priority, page: Int, pageSize: Int! = 10): [Task!]!
    taskPage(keywords: String! = "", completed: Boolean, priority: Priority, page: Int! = 1, pageSize: Int! = 10): TaskPage!
  }
  type Mutation {
    createTask(input: TaskInput!): Task!
    updateTask(id: ID!, input: TaskInput!): Task!
    deleteTask(id: ID!): Task!
  }`
export const resolvers = {
  Query:{
    schedule: async (_, args, {owner}) => {
      const rows = await Task.find({userId:owner,completed:false,dueAt:{$type:'date'}})
        .select('title dueAt').sort({dueAt:1,_id:1})
      return rows.map(task=>({id:task.id,title:task.title,dueAt:task.dueAt.toISOString()}))
    },
    taskPage: (_, args, context) => pageFor(context,args),
    getTasks: (_, args, {owner}) => list(owner),
    searchTasks: async (_, args, context) => {
      if (args.page != null) return (await pageFor(context,args)).items
      if (args.completed != null || args.priority) throw new GraphQLError('Provide a page when filtering search results.')
      return search(context.owner,args.keywords)
    }
  },
  Mutation:{
    createTask: (_, {input}, {owner}) => change(owner, undefined, input),
    updateTask: (_, {id,input}, {owner}) => change(owner, id, input),
    deleteTask: (_, {id}, {owner}) => change(owner, id, null, true)
  }
}
