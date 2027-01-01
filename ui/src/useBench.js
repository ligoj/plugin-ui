/*
 * The bench of the path from the browser to the database, shared by the Bench page and by the Metrics page: runs the
 * steps one after the other, and derives the diagnosis of benchTiming.js from the ones which are done.
 */
import { computed, ref } from 'vue'
import { APP_BASE } from '@ligoj/host'
import { diagnose, splitLayers, timedFetch } from './benchTiming.js'

const BENCH = `${APP_BASE}rest/system/bench/`
const MIB = 1024 * 1024
const DEFAULT_ENTRIES = 1000

/**
 * The steps. `prepare` is @Consumes(FORM_URLENCODED, MULTIPART) / @Produces(TEXT_HTML): send FormData and parse the text.
 * The API ping is warmed up once, unmeasured, then the fastest of 3 samples is kept: a single cold request pays the
 * connection setup and reads as latency.
 */
const STEPS = [
  { key: 'ping', path: 'ping', warmup: true, samples: 3 },
  { key: 'db-ping', path: 'ping/database?n=100' },
  { key: 'insert', path: 'prepare', method: 'POST', form: true, read: 'text' },
  { key: 'select', path: 'read' },
  { key: 'select-all', path: 'read/all' },
  { key: 'update', path: 'update', method: 'PUT' },
  { key: 'delete', path: 'delete', method: 'DELETE' },
  { key: 'download', path: 'download', read: 'arrayBuffer' },
]

/** The step feeding each card. */
const CARD_STEP = { latency: 'ping', hop: 'ping', bandwidth: 'download', database: 'db-ping', connection: 'db-ping' }

const newRow = ({ key }) => ({ key, status: 'idle', layers: null, result: null, browser: null, total: null, error: null })

/** INSERT answers its result as text: JSON, or a bare duration on very old servers. */
function parseText(text) {
  const trimmed = (text || '').trim()
  try { return JSON.parse(trimmed) } catch { /* not JSON */ }
  const n = Number(trimmed)
  return { duration: Number.isFinite(n) ? n : 0 }
}

/**
 * @param {{entries?: () => number, size?: () => number}} [options] The number of inserted entries, and the downloaded
 *   bytes: read at each run.
 */
export function useBench({ entries = () => DEFAULT_ENTRIES, size = () => MIB } = {}) {
  const rows = ref(STEPS.map(newRow))
  const running = ref(false)
  const hasRun = ref(false)
  /** The step which stopped the run, with its message. */
  const failed = ref(null)

  const done = computed(() => rows.value.filter((r) => r.status === 'done'))
  const cards = computed(() => diagnose(Object.fromEntries(done.value.map((r) => [r.key, r]))))

  /** The verdict of a card, `pending` when its step is still to run, or `unmeasured`. */
  function stateOf(card) {
    if (card.verdict) return card.verdict
    const source = rows.value.find((r) => r.key === CARD_STEP[card.key])
    return running.value && ['idle', 'running'].includes(source?.status) ? 'pending' : 'unmeasured'
  }

  function request(step) {
    if (step.form) {
      const body = new FormData()
      body.append('nb', String(entries()))
      return [`${BENCH}${step.path}`, { method: 'POST', body }]
    }
    // Binary body: a JSON Accept header would get a 406 from the octet-stream endpoint
    if (step.key === 'download') return [`${BENCH}${step.path}?size=${size()}`, { method: 'GET' }]
    return [`${BENCH}${step.path}`, { method: step.method || 'GET', headers: { Accept: 'application/json' } }]
  }

  /** Measure a step: the optional warm-up is not measured, the fastest sample is kept. */
  async function measure(step) {
    const read = step.read || 'json'
    if (step.warmup) await timedFetch(...request(step), { read })
    let best = null
    for (let i = step.samples || 1; i > 0; i--) {
      const sample = await timedFetch(...request(step), { read })
      if (!best || sample.browser.duration < best.browser.duration) best = sample
    }
    return best
  }

  /** Run these steps, all of them by default. A step this API does not have is passed, a failing one stops the run. */
  async function run(keys) {
    if (running.value) return
    const steps = STEPS.filter((s) => !keys || keys.includes(s.key))
    running.value = true
    hasRun.value = true
    failed.value = null
    rows.value = steps.map(newRow)
    try {
      for (const [i, step] of steps.entries()) {
        const row = rows.value[i]
        row.status = 'running'
        try {
          const { data, browser, proxy } = await measure(step)
          const result = step.key === 'download' ? null : step.read === 'text' ? parseText(data) : data
          Object.assign(row, { status: 'done', result, browser, total: browser.duration, layers: splitLayers({ browser: browser.duration, proxy, result }) })
        } catch (e) {
          if (e.status === 404) {
            // Older server: the step does not exist there
            row.status = 'na'
            continue
          }
          row.status = 'error'
          row.error = e.message || String(e)
          failed.value = { key: step.key, message: row.error }
          break
        }
      }
    } finally {
      running.value = false
    }
  }

  return { rows, running, hasRun, failed, done, cards, stateOf, run }
}
