/*
 * The bench shared by the Bench page and by the Metrics page: chosen steps, their state while they run, the diagnosis.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useBench } from '../useBench.js'

const RESULT = { duration: 5, entries: 100, server: 6, database: 3, connection: 0.5, statements: 100, connections: 1, fromRequest: true }
const response = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'proxy;dur=8' }, json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(1048576) })
const paths = () => globalThis.fetch.mock.calls.map(([url]) => String(url).split('/bench/')[1].split(/[?&]/)[0])

beforeEach(() => { globalThis.fetch = vi.fn(async () => response(RESULT)) })
afterEach(() => { vi.restoreAllMocks() })

describe('useBench', () => {
  it('runs the chosen steps only', async () => {
    const bench = useBench()
    expect(bench.hasRun.value).toBe(false)
    await bench.run(['ping', 'db-ping'])
    // One warm-up and three samples of the ping
    expect(paths()).toEqual(['ping', 'ping', 'ping', 'ping', 'ping/database'])
    expect(bench.rows.value.map((r) => [r.key, r.status])).toEqual([['ping', 'done'], ['db-ping', 'done']])
    expect(bench.hasRun.value).toBe(true)
    const state = Object.fromEntries(bench.cards.value.map((c) => [c.key, bench.stateOf(c)]))
    expect(state.database).toBe('good')
    expect(state.bandwidth).toBe('unmeasured')
  })

  it('runs all the steps without choice', async () => {
    const bench = useBench()
    await bench.run()
    expect(bench.rows.value).toHaveLength(8)
  })

  it('tells what is being measured', async () => {
    const bench = useBench()
    const running = bench.run(['ping', 'download'])
    expect(bench.running.value).toBe(true)
    const latency = bench.cards.value.find((c) => c.key === 'latency')
    const database = bench.cards.value.find((c) => c.key === 'database')
    expect(bench.stateOf(latency)).toBe('pending')
    expect(bench.stateOf(database)).toBe('unmeasured')
    await bench.run(['ping']) // ignored while running
    await running
    expect(bench.rows.value.map((r) => r.key)).toEqual(['ping', 'download'])
  })

  it('stops on a failure, and goes on without the steps of a newer API', async () => {
    globalThis.fetch = vi.fn(async (url) => (String(url).includes('ping/database') ? response({}, 500) : response({}, 404)))
    const bench = useBench()
    await bench.run(['ping', 'db-ping', 'download'])
    expect(bench.rows.value.map((r) => r.status)).toEqual(['na', 'error', 'idle'])
    expect(bench.failed.value).toEqual({ key: 'db-ping', message: 'HTTP 500' })
    expect(bench.running.value).toBe(false)
  })
})
