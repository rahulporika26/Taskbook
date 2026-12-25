import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import mongoose from 'mongoose'
import { createClient } from 'redis'
import { User, Task } from './models.js'

test('Chrome desktop and phone task workflow', async t => {
  const originalEmail = randomUUID() + '@example.test'
  const nextEmail = randomUUID() + '@example.test'
  let email = originalEmail
  let password = randomUUID()
  const browser = await chromium.launch({channel:'chrome', headless:true})
  t.after(async () => {
    await browser.close()
    await mongoose.connect('mongodb://127.0.0.1:27017/taskbook')
    const redis = createClient({url:'redis://127.0.0.1:6379'})
    try {
      const user = await User.findOne({email:{$in:[originalEmail,nextEmail]}})
      if (!user) return
      await redis.connect()
      for (const task of await Task.find({userId:user.id})) {
        await fetch('http://127.0.0.1:9200/taskbook/_doc/'+task.id,{method:'DELETE'})
        await task.deleteOne()
      }
      await redis.del('taskbook:'+user.id)
      await user.deleteOne()
    } finally {
      if (redis.isOpen) redis.destroy()
      await mongoose.disconnect()
    }
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', dialog => dialog.accept())
  const click = name => page.getByRole('button',{name,exact:true}).click()
  const visible = text => page.getByText(text,{exact:true}).waitFor()
  async function login(action) {
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await click(action)
    await visible('My tasks')
  }
  async function fits(width) {
    await page.setViewportSize({width,height:800})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
  }
  await page.goto('http://localhost:5173')
  await click('Create an account')
  await login('Register')
  await click('+ New task')
  const title = page.locator('input[name=title]')
  await title.fill('   ')
  assert.equal(await title.evaluate(el=>el.checkValidity()),false)
  await title.fill('Orchid')
  await page.locator('select[name=priority]').selectOption('High')
  await page.locator('textarea').fill('Lavender')
  await click('Save task')
  await visible('Orchid')
  await fits(1280)
  await click('My profile')
  const dialog = page.getByRole('dialog')
  const field = label => dialog.getByLabel(label,{exact:true})
  assert.equal(await field('Email').inputValue(),email)
  await field('Name').fill('Mira')
  await click('Save profile')
  await visible('Profile saved.')
  await field('Email').fill(nextEmail)
  await field('Current password').fill('incorrect')
  await click('Save profile')
  await visible('Current password is incorrect.')
  await field('Current password').fill(password)
  await click('Save profile')
  await visible('Profile saved. Other sessions have been signed out.')
  email = nextEmail
  await click('Change password')
  await fits(320)
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  const replacement = randomUUID()
  await field('Current password').fill(password)
  await field('New password').fill(replacement)
  await field('Confirm new password').fill('different')
  await click('Save password')
  await visible('New passwords do not match.')
  await field('Confirm new password').fill(replacement)
  await click('Save password')
  await visible('Password changed. Other sessions have been signed out.')
  password = replacement
  await click('Back to tasks')
  await visible(email)
  await visible('Orchid')
  await page.reload()
  await login('Sign in')
  await click('My profile')
  assert.equal(await field('Name').inputValue(),'Mira')
  assert.equal(await field('Email').inputValue(),email)
  await click('Back to tasks')
  await visible('Orchid')
  await fits(320)
  await page.locator('.badge.High').waitFor()
  const search = page.getByRole('searchbox')
  for (const word of ['Absent','Lavender','Orchid']) {
    await search.fill(word)
    const response = page.waitForResponse(r=>r.url().endsWith('/graphql') && r.request().postData()?.includes('searchTasks'))
    await click('Search')
    const result = await (await response).json()
    assert.equal(result.data.tasks.length,word==='Absent'?0:1)
    if (word==='Absent') await page.getByText(/No tasks here/).waitFor()
    else await visible('Orchid')
  }
  await search.fill('')
  await click('Edit')
  await title.fill('Revised')
  await page.locator('select[name=priority]').selectOption('Low')
  await click('Save task')
  await visible('Revised')
  const box = page.getByRole('checkbox')
  await box.click()
  await page.locator('s').waitFor()
  await page.locator('.badge.Low').waitFor()
  const filter = page.getByLabel('Completion status')
  await filter.selectOption('Open')
  await page.getByText(/No tasks here/).waitFor()
  await filter.selectOption('Completed')
  await visible('Revised')
  await fits(375)
  await box.click()
  await page.getByText(/No tasks here/).waitFor()
  await filter.selectOption('All')
  await click('Delete')
  await page.getByText(/No tasks here/).waitFor()
  // Seed a second page through the real API, using this browser's temporary account.
  const auth = await page.request.post('http://localhost:5173/api/login',{data:{email,password}})
  const {token} = await auth.json()
  await Promise.all(Array.from({length:13},async (_, i)=>{
    const response = await page.request.post('http://localhost:5173/graphql',{
      headers:{authorization:'Bearer '+token},
      data:{query:'mutation($input:TaskInput!){createTask(input:$input){id}}',
        variables:{input:{title:'Sample '+i,description:'Flowers',priority:i===12?'Low':'High',completed:i===11}}}
    })
    assert.ok((await response.json()).data?.createTask.id)
  }))
  await search.fill('Flowers')
  await click('Search')
  await visible('Page 1 of 2 · 13 tasks')
  await filter.selectOption('Open')
  await visible('Page 1 of 2 · 12 tasks')
  await page.getByLabel('Filter priority').selectOption('High')
  await visible('Page 1 of 2 · 11 tasks')
  assert.equal(await page.locator('article').count(),10)
  await click('Next')
  await visible('Page 2 of 2 · 11 tasks')
  assert.equal(await page.locator('article').count(),1)
  await fits(320)
  await click('Previous')
  await visible('Page 1 of 2 · 11 tasks')
  await click('Next')
  await visible('Page 2 of 2 · 11 tasks')
  await click('Delete')
  await visible('Page 1 of 1 · 10 tasks')
  await click('Sign out')
  await visible('Welcome back')
  assert.deepEqual(errors,[])
})
