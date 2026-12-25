import express from 'express'
import mongoose from 'mongoose'
import { ApolloServer } from '@apollo/server'
import { expressMiddleware } from '@as-integrations/express5'
import { auth, requireLogin, currentSession } from './auth.js'
import { profile } from './profile.js'
import { cache, prepareIndex, typeDefs, resolvers } from './tasks.js'
import { User } from './models.js'
import { limit } from './limits.js'

await mongoose.connect('mongodb://127.0.0.1:27017/taskbook')
await User.init()
await cache.connect()
await prepareIndex()
const api = new ApolloServer({
  typeDefs, resolvers, includeStacktraceInErrorResponses:false,
  formatError: error => error.extensions?.code === 'INTERNAL_SERVER_ERROR'
    ? {message:'Unable to process this task. Check the local services.'} : error
})
await api.start()
const app = express()
app.use('/api/login', limit('login',30))
app.use('/api/register', limit('register',30))
app.use('/api', express.json(), auth)
app.use('/api/profile', requireLogin, limit('profile',30), currentSession, profile)
app.use('/graphql', limit('ip',500), requireLogin, limit('graphql',100), currentSession, express.json(), expressMiddleware(api, {
  context:async ({req}) => ({owner:req.owner})
}))
app.use((err, req, res, next) => {
  console.error('Request failed', err.status || 500)
  res.status(err.status || 500).json({error:'Could not process request.'})
})
app.listen(4000,'127.0.0.1', () => console.log('Taskbook API ready on port 4000'))
