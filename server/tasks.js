import { createClient } from 'redis'
import { Task } from './models.js'
import { GraphQLError } from 'graphql'

export const cache = createClient({url:'redis://127.0.0.1:6379'})
cache.on('error', err => console.error(err.message))
const index = 'http://127.0.0.1:9200/taskbook'
async function elastic(path, method, data) {
  const response = await fetch(index + path, {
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
const view = task => ({id:task.id, title:task.title, description:task.description, completed:task.completed})
// Only cache a read if no mutation invalidated it while MongoDB was responding.
const pending = new Map()
async function list(owner) {
  const hit = await cache.get(key(owner))
  if (hit) return JSON.parse(hit)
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

async function search(owner, words) {
  if (!words.trim()) return list(owner)
  const result = await elastic('/_search','POST',{
    size:1000, _source:false, query:{bool:{
      filter:[{term:{userId:owner}}],
      must:[{multi_match:{query:words, fields:['title','description']}}]
    }}
  })
  const ids = result.hits.hits.map(hit => hit._id)
  return (await Task.find({userId:owner, _id:{$in:ids}}).sort({createdAt:-1})).map(view)
}

async function change(owner, id, input, remove = false) {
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
      elastic('/_doc/' + task.id + '?refresh=wait_for', remove ? 'DELETE':'PUT',
        remove ? undefined : {...view(task), userId:owner})
    ])
  } catch (err) {
    console.error(err.message)
    throw new GraphQLError('Database changed, but cache or search sync failed. Check services before retrying.', {extensions:{code:'SYNC_FAILED'}})
  }
  return view(task)
}

export const typeDefs = `
  type Task { id: ID!, title: String!, description: String!, completed: Boolean! }
  input TaskInput { title: String!, description: String!, completed: Boolean! }
  type Query { getTasks: [Task!]!, searchTasks(keywords: String!): [Task!]! }
  type Mutation {
    createTask(input: TaskInput!): Task!
    updateTask(id: ID!, input: TaskInput!): Task!
    deleteTask(id: ID!): Task!
  }`
export const resolvers = {
  Query:{
    getTasks: (_, args, {owner}) => list(owner),
    searchTasks: (_, {keywords}, {owner}) => search(owner, keywords)
  },
  Mutation:{
    createTask: (_, {input}, {owner}) => change(owner, undefined, input),
    updateTask: (_, {id,input}, {owner}) => change(owner, id, input),
    deleteTask: (_, {id}, {owner}) => change(owner, id, null, true)
  }
}
