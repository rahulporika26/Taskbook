import React, {useEffect, useRef, useState} from 'react'

async function request(token, changes, signal) {
  const response = await fetch('/api/profile', {
    method:changes ? 'PATCH' : 'GET', signal,
    headers:{authorization:'Bearer '+token, 'Content-Type':'application/json'},
    body:JSON.stringify(changes)
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status})
  return result
}

export default function Profile({token,signIn,signOut,close}) {
  const dialog = useRef(null)
  const [profile,setProfile] = useState(null)
  const [error,report] = useState(null)
  const [notice,announce] = useState('')
  const [busy,wait] = useState(false)
  const [passwordMode,toggle] = useState(false)
  const [email,setEmail] = useState('')
  const initialToken = useRef(token)
  useEffect(()=>{
    const controller = new AbortController()
    dialog.current.showModal()
    request(initialToken.current,undefined,controller.signal).then(data=>{
      setProfile(data)
      setEmail(data.email)
    }).catch(err=>{if (!controller.signal.aborted) report(err)})
    return ()=>controller.abort()
  },[])

  function switchMode() {
    toggle(!passwordMode)
    setEmail(profile.email)
    report(null)
    announce('')
  }
  const changingEmail = profile && email.trim().toLowerCase() !== profile.email
  async function save(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    report(null)
    announce('')
    if (passwordMode && values.newPassword !== values.confirm)
      return report(new Error('New passwords do not match.'))
    delete values.confirm
    if (!passwordMode) {
      if (values.name === profile.name) delete values.name
      if (!changingEmail) delete values.email
    }
    wait(true)
    try {
      const result = await request(token,values)
      setProfile({name:result.name,email:result.email})
      setEmail(result.email)
      if (result.token) signIn(result.token,result.email)
      if (passwordMode) form.reset()
      announce((passwordMode ? 'Password changed.' : 'Profile saved.') +
        (result.token ? ' Other sessions have been signed out.' : ''))
    } catch (err) { report(err) }
    finally { wait(false) }
  }

  return <dialog ref={dialog} className="profile" aria-labelledby="profile-title"
    onCancel={e=>{if(busy)e.preventDefault()}} onClose={close}>
    <header><small>✓ TASKBOOK</small>
      <button className="light" disabled={busy} onClick={()=>dialog.current.close()}>Back to tasks</button>
    </header>
    <h1 id="profile-title">{passwordMode ? 'Change password' : 'My profile'}</h1>
    {!profile && !error && <p>Loading profile…</p>}
    {profile && error?.status!==401 && <form onSubmit={save} key={passwordMode ? 'password' : 'profile:'+profile.name}>
      <fieldset disabled={busy}>
        {!passwordMode && <>
          <label>Name<input name="name" autoComplete="name" defaultValue={profile.name}
            placeholder="Add your name" maxLength={80} required={!!profile.name}/></label>
          <label>Email<input type="email" name="email" autoComplete="email" required maxLength={254}
            value={email} onChange={e=>setEmail(e.target.value)}/></label>
        </>}
        {(changingEmail || passwordMode) && <>
          <p>Confirm your current password. Saving will sign out your other sessions.</p>
          <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required/></label>
        </>}
        {passwordMode && <>
          <label>New password<input type="password" name="newPassword" autoComplete="new-password" minLength={8} required/></label>
          <small>At least 8 characters, up to 72 bytes.</small>
          <label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" required/></label>
        </>}
        <button>{busy ? 'Saving…' : passwordMode ? 'Save password' : 'Save profile'}</button>
        <button type="button" className="light" onClick={switchMode}>{passwordMode ? 'Back to profile' : 'Change password'}</button>
      </fieldset>
    </form>}
    {error && <p role="alert">{error.message}</p>}
    {error?.status===401 && <button onClick={signOut}>Return to sign in</button>}
    {notice && <p role="status">{notice}</p>}
  </dialog>
}
