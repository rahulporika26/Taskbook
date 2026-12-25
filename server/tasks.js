import { createClient } from 'redis'
import { Task } from './models.js'
import { GraphQLError } from 'graphql'
import { randomUUID } from 'node:crypto'

export const cache = createClient({url:'redis://127.0.0.1:6379'})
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
const view = task => ({id:task.id, title:task.title, description:task.description, completed:task.completed, priority:task.priority ?? 'Medium'})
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

async function change(owner, id, input, remove = false) {
  if (input?.priority === null) throw new GraphQLError('Choose Low, Medium or High.')
  if (id !== undefined && !/^[a-f\d]{24}$/i.test(id)) throw new GraphQLError('Invalid task ID.')
  if (!remove && (!input.title.trim() || input.title.trim().length > 120 || input.description.length > 2000))
    throw new GraphQLError('Check the title and description lengths.')
  const filter = {_id:id, userId:owner}
  let task
  if (remove) task = await Task.findOneAndDelete(filter)
  else if (id) task = await Task.findOneAndUpdate(filter, input, {new:true, runValidators:true})
  else task = await Task.create({...input, userId:owner})
  if (!task) throw new GraphQLError('Task not found.')
  pending.delete(owner)
  try {
    await Promise.all([
      cache.del(key(owner)),
      cache.set(versionKey(owner),randomUUID(),{EX:1200}),
      elastic('/_doc/' + task.id + '?refresh=wait_for', remove ? 'DELETE':'PUT',
        remove ? undefined : {...view(task), userId:owner})
    ])
  } catch (err) {
    console.error(err.message)
    throw new GraphQLError('Database changed, but cache or search sync failed. Check services before retrying.', {extensions:{code:'SYNC_FAILED'}})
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
  type Task { id: ID!, title: String!, description: String!, completed: Boolean!, priority: Priority! }
  input TaskInput { title: String!, description: String!, completed: Boolean!, priority: Priority }
  type TaskPage { items: [Task!]!, total: Int!, page: Int! }
  type Query {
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
