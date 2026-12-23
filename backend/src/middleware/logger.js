import { AsyncLocalStorage } from 'node:async_hooks'
import { logRequest } from '../telemetry.js'
import { randomUUID } from 'node:crypto'

const requests = new AsyncLocalStorage()
// Charge each interval once, to the innermost active operation.
function checkpoint(request) {
  const now = performance.now()
  const current = request.active.at(-1) ?? request.other
  current.duration += now - request.last
  request.last = now
  return now
}

function startStep(name) {
  const request = requests.getStore()
  if (!request) return () => {}
  checkpoint(request)
  const step = { name, duration: 0 }
  request.steps.push(step)
  request.active.push(step)
  return failed => {
    checkpoint(request)
    request.active.splice(request.active.indexOf(step), 1)
    step.failed = failed
  }
}

export function timedSync(name, work) {
  const stop = startStep(name)
  try {
    const result = work()
    stop(false)
    return result
  } catch (error) {
    stop(true)
    throw error
  }
}

export async function timed(name, work) {
  const stop = startStep(name)
  try {
    const result = await work()
    stop(false)
    return result
  } catch (error) {
    stop(true)
    throw error
  }
}

export function timedMiddleware(name, handler) {
  return (req, res, next) => {
    const stop = startStep(name)
    return handler(req, res, error => {
      stop(Boolean(error))
      next(error)
    })
  }
}

// Checkout duration overlaps query steps. Report it separately from total time.
export function trackCheckout() {
  const request = requests.getStore()
  if (!request) return () => {}
  const start = performance.now()
  request.checkouts++
  return () => { request.heldMs += performance.now() - start }
}

export function requestLogger(req, res, next) {
  const start = performance.now()
  const context = {
    steps: [], active: [], last: start, checkouts: 0, heldMs: 0,
    other: { name: 'Other request work', duration: 0 }
  }
  const json = res.json
  res.json = function (body) {
    return timedSync('Prepare JSON response', () => json.call(this, body))
  }
  const sendEnd = res.end
  res.end = function (...args) {
    startStep('Finish sending response')
    return sendEnd.apply(this, args)
  }
  const id = randomUUID()
  function complete() {
    res.off('finish', complete)
    res.off('close', complete)
    const end = checkpoint(context)
    // Route templates omit patient identifiers and query strings.
    const route = req.route ? req.baseUrl + req.route.path : 'unmatched or early response'
    context.steps.push(context.other)
    const slowest = context.steps.reduce((a, b) => a.duration >= b.duration ? a : b)
    logRequest({
      requestId: id, workerPid: process.pid, method: req.method, route,
      status: res.writableFinished ? res.statusCode : 0,
      durationMs: end - start, checkouts: context.checkouts, heldMs: context.heldMs,
      slowestStep: slowest.name, slowestMs: slowest.duration,
      failedSteps: context.steps.filter(step => step.failed).map(step => step.name).join(', ')
    })
  }
  res.once('finish', complete)
  res.once('close', complete)
  requests.run(context, next)
}
