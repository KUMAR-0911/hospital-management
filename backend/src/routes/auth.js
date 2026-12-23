import cluster from 'node:cluster'
import { ClusterMemoryStoreWorker } from '@express-rate-limit/cluster-memory-store'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { timedMiddleware } from '../middleware/logger.js'
import { register, login } from '../controllers/auth.controller.js'

export const auth = Router()
const limit = timedMiddleware('Check existing request limit', rateLimit({
  store: cluster.isWorker ? new ClusterMemoryStoreWorker() : undefined,
  windowMs: 60000,
  limit: 15
}))

auth.post('/auth/register', limit, register)
auth.post('/auth/login', limit, login)
