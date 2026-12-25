import React, {createContext, useContext, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ApolloClient, ApolloProvider, InMemoryCache, gql, useQuery, useApolloClient} from '@apollo/client'
import './style.css'
import Profile from './Profile.jsx'
import {DueInput, DueLabel, Reminders, scheduleQuery} from './Reminders.jsx'
import {toInstant} from './deadlines.js'

const Auth = createContext(null)
function App() {
  const [session, setSession] = useState(null)
  function signIn(token, email) {
    const client = new ApolloClient({
      uri:'/graphql', cache:new InMemoryCache(), headers:{authorization:'Bearer ' + token}
    })
    setSession({client, email, token})
  }
  return <Auth.Provider value={{signIn, signOut:()=>setSession(null), email:session?.email, token:session?.token}}>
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
        if (result.token) signIn(result.token, result.email)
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

const pageQuery = gql`
  query Page($words:String!, $completed:Boolean, $priority:Priority, $page:Int!, $size:Int!) {
    tasks:searchTasks(keywords:$words, completed:$completed, priority:$priority, page:$page, pageSize:$size) {
      id title description completed priority dueAt
    }
    info:taskPage(keywords:$words, completed:$completed, priority:$priority, page:$page, pageSize:$size) {
      page total
    }
  }`
const priorities = ['Low','Medium','High']
const size = 10
function explain(error) {
  if (error?.networkError?.statusCode === 401) return 'Session expired. Sign out and back in.'
  return error?.networkError?.result?.error || error?.message
}
const add = gql`mutation Add($input:TaskInput!) { createTask(input:$input) { id } }`
const edit = gql`mutation Edit($id:ID!, $input:TaskInput!) { updateTask(id:$id,input:$input) { id } }`
const remove = gql`mutation Remove($id:ID!) { deleteTask(id:$id) { id } }`

function Board() {
  const [now,setNow] = useState(Date.now)
  React.useEffect(()=>{
    const update = ()=>setNow(Date.now())
    const timer = setInterval(update,5000)
    document.addEventListener('visibilitychange',update)
    return ()=>{
      clearInterval(timer)
      document.removeEventListener('visibilitychange',update)
    }
  },[])
  const {email, token, signIn, signOut} = useContext(Auth)
  const [showProfile, openProfile] = useState(false)
  const client = useApolloClient()
  const [words, find] = useState('')
  const searchForm = React.useRef(null)
  const [filter, select] = useState('All')
  const [priorityFilter, setPriority] = useState('')
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState(null)
  const [message, report] = useState('')
  const [busy, wait] = useState(false)
  const {data, loading, error, refetch} = useQuery(pageQuery, {
    variables:{words, page, size, priority:priorityFilter || null, completed:filter==='All' ? null : filter==='Completed'},
    fetchPolicy:'no-cache', notifyOnNetworkStatusChange:true
  })
  const tasks = data?.tasks || []
  const total = data?.info.total || 0
  const pages = Math.max(1,Math.ceil(total/size))
  React.useEffect(()=>{
    if (!loading && data && data.info.page !== page) setPage(data.info.page)
  },[loading,data,page])
  async function save(mutation, variables) {
    wait(true)
    report('')
    try {
      try {
        await client.mutate({mutation,variables})
      } catch (err) {
        if (!err.graphQLErrors?.some(e=>e.extensions?.code==='SYNC_FAILED')) throw err
        // MongoDB already committed. Close the editor to prevent a duplicate create.
        report(explain(err))
      }
      setNow(Date.now())
      setDraft(null)
      await client.refetchQueries({include:[scheduleQuery]}).catch(()=>{
        report('Task saved. Unable to refresh reminders. Check your connection.')
      })
      if (mutation === add) {
        find('')
        select('All')
        setPriority('')
        setPage(1)
        searchForm.current?.reset()
        if (words || filter!=='All' || priorityFilter || page!==1) return
      }
      await refetch()
    } catch (err) { report(explain(err)) }
    finally { wait(false) }
  }
  function submit(event) {
    event.preventDefault()
    const input = {...Object.fromEntries(new FormData(event.currentTarget)), completed:draft.completed}
    try { input.dueAt = toInstant(input.dueAt,draft.dueAt) }
    catch (error) { report(error.message); return }
    save(draft.id ? edit : add, {id:draft.id, input})
  }
  return <main>
    <header><small>✓ TASKBOOK</small><span>{email}</span>
      <button className="light" disabled={busy} onClick={()=>openProfile(true)}>My profile</button>
      <button className="light" onClick={signOut}>Sign out</button>
    </header>
    {showProfile && <Profile token={token} signIn={signIn} signOut={signOut} close={()=>openProfile(false)}/>}
    <header><h1>My tasks</h1><button disabled={busy || !!draft} onClick={()=>setDraft({completed:false})}>+ New task</button></header>
    <Reminders now={now}/>
    {draft && <form onSubmit={submit} className="task-editor">
      <label>Title<input autoFocus name="title" required pattern=".*\S.*" maxLength="120" defaultValue={draft.title}/></label>
      <label>Description<textarea name="description" maxLength="2000" defaultValue={draft.description}/></label>
      <label>Priority <select name="priority" defaultValue={draft.priority || 'Medium'}>
        {priorities.map(p=><option key={p}>{p}</option>)}
      </select></label>
      <DueInput original={draft.dueAt}/>
      <header><button disabled={busy}>Save task</button><button type="button" disabled={busy} className="light" onClick={()=>{setDraft(null);report('')}}>Cancel</button></header>
    </form>}
    <header><form ref={searchForm} className="search" onSubmit={e=>{e.preventDefault(); const term=e.target.elements.term.value.trim(); if(term===words && page===1) refetch(); else {setPage(1); find(term)}}}>
      <input type="search" name="term" aria-label="Search tasks" placeholder="Title or description" onChange={e=>{if (!e.target.value) {find(''); setPage(1)}}}/>
      <button>Search</button></form>
      <select aria-label="Completion status" value={filter} onChange={e=>{select(e.target.value); setPage(1)}}>
        <option>All</option><option>Open</option><option>Completed</option>
      </select>
      <select aria-label="Filter priority" value={priorityFilter} onChange={e=>{setPriority(e.target.value);setPage(1)}}>
        <option value="">All priorities</option>
        {priorities.map(p=><option key={p}>{p}</option>)}
      </select>
    </header>
    <p role="alert">{message || explain(error)}</p>
    {loading ? <p>Loading…</p> : !tasks.length && !error && <p>No tasks here yet. Add a task or change your filters.</p>}
    {tasks.map(({id,title,description,completed,priority,dueAt})=><article key={id}>
      <input type="checkbox" aria-label={'Complete '+title} checked={completed} disabled={busy || !!draft}
        onChange={()=>save(edit,{id,input:{title,description,priority,completed:!completed}})}/>
      <section><strong>{completed ? <s>{title}</s> : title}</strong><div>{description}</div>
        <span className={'badge '+priority}>{priority}</span>
        <DueLabel dueAt={dueAt} completed={completed} now={now}/>
      </section>
      <button className="light" disabled={busy || !!draft} onClick={()=>setDraft({id,title,description,completed,priority,dueAt})}>Edit</button>
      <button className="danger" disabled={busy || !!draft} onClick={()=>{if(confirm('Delete this task?')) save(remove,{id})}}>Delete</button>
    </article>)}
    {!!total && <nav aria-label="Task pages">
      <button className="light" disabled={loading || busy || !!draft || page<=1} onClick={()=>setPage(page-1)}>Previous</button>
      <span aria-live="polite">Page {data.info.page} of {pages} · {total} {total===1?'task':'tasks'}</span>
      <button className="light" disabled={loading || busy || !!draft || page>=pages} onClick={()=>setPage(page+1)}>Next</button>
    </nav>}
  </main>
}
createRoot(document.getElementById('root')).render(<App/>)
