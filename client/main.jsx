import React, {createContext, useContext, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ApolloClient, ApolloProvider, InMemoryCache, gql, useQuery, useApolloClient} from '@apollo/client'
import './style.css'

const Auth = createContext(null)
function App() {
  const [session, setSession] = useState(null)
  function signIn(token, email) {
    const client = new ApolloClient({
      uri:'/graphql', cache:new InMemoryCache(), headers:{authorization:'Bearer ' + token}
    })
    setSession({client, email})
  }
  return <Auth.Provider value={{signIn, signOut:()=>setSession(null), email:session?.email}}>
    {session ? <ApolloProvider client={session.client}><Board/></ApolloProvider> : <Login/>}
  </Auth.Provider>
}

function Login() {
  const {signIn} = useContext(Auth)
  const [register, toggle] = useState(false)
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    wait(true)
    report('')
    try {
      for (const path of register ? ['register','login'] : ['login']) {
        const response = await fetch('/api/' + path, {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
        })
        const result = await response.json()
        if (!response.ok) throw Error(result.error)
        if (result.token) signIn(result.token, data.email)
      }
    } catch (err) { report(err.message) }
    finally { wait(false) }
  }
  return <main className="login"><small>✓ TASKBOOK</small>
    <h1>{register ? 'Create account' : 'Welcome back'}</h1>
    <form onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="email" maxLength="254" required/></label>
      <label>Password<input name="password" type="password" minLength="8" required placeholder="At least 8 characters"/></label>
      <button disabled={busy}>{register ? 'Register' : 'Sign in'}</button>
      <button className="light" type="button" disabled={busy} onClick={()=>{toggle(!register); report('')}}>
        {register ? 'Already registered? Sign in' : 'Create an account'}
      </button>
    </form><p role="alert">{error}</p></main>
}

const list = gql`query { tasks:getTasks { id title description completed } }`
const search = gql`query Search($words:String!) { tasks:searchTasks(keywords:$words) { id title description completed } }`
const add = gql`mutation Add($input:TaskInput!) { createTask(input:$input) { id } }`
const edit = gql`mutation Edit($id:ID!, $input:TaskInput!) { updateTask(id:$id,input:$input) { id } }`
const remove = gql`mutation Remove($id:ID!) { deleteTask(id:$id) { id } }`

function Board() {
  const {email, signOut} = useContext(Auth)
  const client = useApolloClient()
  const [words, find] = useState('')
  const [filter, select] = useState('All')
  const [draft, setDraft] = useState(null)
  const [message, report] = useState('')
  const [busy, wait] = useState(false)
  const {data, loading, error, refetch} = useQuery(words ? search : list, {
    variables:words ? {words} : {}, fetchPolicy:'no-cache'
  })
  const tasks = (data?.tasks || []).filter(t=>filter==='All' || t.completed === (filter==='Completed'))
  async function save(mutation, variables) {
    wait(true)
    report('')
    try {
      await client.mutate({mutation,variables})
      setDraft(null)
      await refetch()
    } catch (err) { report(err.message) }
    finally { wait(false) }
  }
  function submit(event) {
    event.preventDefault()
    const input = {...Object.fromEntries(new FormData(event.currentTarget)), completed:draft.completed}
    save(draft.id ? edit : add, {id:draft.id, input})
  }
  return <main>
    <header><small>✓ TASKBOOK</small><span>{email}</span><button className="light" onClick={signOut}>Sign out</button></header>
    <header><h1>My tasks</h1><button disabled={busy || !!draft} onClick={()=>setDraft({completed:false})}>+ New task</button></header>
    {draft && <form onSubmit={submit}>
      <label>Title<input autoFocus name="title" required pattern=".*\S.*" maxLength="120" defaultValue={draft.title}/></label>
      <label>Description<textarea name="description" maxLength="2000" defaultValue={draft.description}/></label>
      <header><button disabled={busy}>Save task</button><button type="button" className="light" onClick={()=>setDraft(null)}>Cancel</button></header>
    </form>}
    <header><form className="search" onSubmit={e=>{e.preventDefault(); const term=e.target.elements.term.value.trim(); if(term===words) refetch(); else find(term)}}>
      <input type="search" name="term" aria-label="Search tasks" placeholder="Title or description" onChange={e=>{if (!e.target.value) find('')}}/>
      <button>Search</button></form>
      <select aria-label="Completion status" value={filter} onChange={e=>select(e.target.value)}>
        <option>All</option><option>Open</option><option>Completed</option>
      </select>
    </header>
    <p role="alert">{message || (error?.networkError?.statusCode===401 ? 'Session expired. Sign out and back in.' : error?.message)}</p>
    {loading ? <p>Loading…</p> : !tasks.length && !error && <p>No tasks here yet. Add a task or change your filters.</p>}
    {tasks.map(({id,title,description,completed})=><article key={id}>
      <input type="checkbox" aria-label={'Complete '+title} checked={completed} disabled={busy || !!draft}
        onChange={()=>save(edit,{id,input:{title,description,completed:!completed}})}/>
      <section><strong>{completed ? <s>{title}</s> : title}</strong><div>{description}</div></section>
      <button className="light" disabled={busy || !!draft} onClick={()=>setDraft({id,title,description,completed})}>Edit</button>
      <button className="danger" disabled={busy || !!draft} onClick={()=>{if(confirm('Delete this task?')) save(remove,{id})}}>Delete</button>
    </article>)}
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
