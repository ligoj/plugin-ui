/*
 * Formats and highlights shared by the actuator metrics and by the Metrics page.
 */
import { describe, it, expect, vi } from 'vitest'
import { formatBytes, formatNumber, formatSpan, loadHighlights, primaryValue } from '../metricFormat.js'

const GB = 1024 ** 3
const value = (v) => ({ measurements: [{ statistic: 'VALUE', value: v }] })
const t = (key, params) => [key, ...Object.values(params ?? {})].join(' ')

describe('formats', () => {
  it('formats sizes in the units of the language', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(9309402803)).toBe('8.7 GB')
    expect(formatBytes(9309402803, 'fr')).toBe('8,7 Go')
    expect(formatBytes(null)).toBe('—')
  })

  it('formats numbers', () => {
    expect(formatNumber(23958228, 'en')).toBe('23,958,228')
    expect(formatNumber(0.12345, 'en')).toBe('0.123')
    expect(formatNumber(undefined)).toBe('—')
  })

  it('formats durations with their two largest units', () => {
    expect(formatSpan(0, 'en')).toBe('0s')
    expect(formatSpan(59.9, 'en')).toBe('59s')
    expect(formatSpan(3600, 'en')).toBe('1h')
    expect(formatSpan(3 * 86400 + 4 * 3600 + 59 * 60, 'en')).toBe('3d 4h')
    expect(formatSpan(3 * 86400 + 59, 'fr')).toBe('3j')
    expect(formatSpan(null)).toBe('—')
  })
})

describe('primaryValue', () => {
  it('prefers the value, then the count, then the first measurement', () => {
    expect(primaryValue({ measurements: [{ statistic: 'MAX', value: 1 }, { statistic: 'VALUE', value: 2 }] })).toBe(2)
    expect(primaryValue({ measurements: [{ statistic: 'MAX', value: 1 }, { statistic: 'COUNT', value: 3 }] })).toBe(3)
    expect(primaryValue({ measurements: [{ statistic: 'MAX', value: 1 }] })).toBe(1)
    expect(primaryValue({ measurements: [] })).toBeNull()
    expect(primaryValue(null)).toBeNull()
  })
})

describe('loadHighlights', () => {
  const METRICS = {
    'jvm.memory.used': value(3 * GB), 'jvm.memory.max': value(4 * GB), 'system.cpu.usage': value(0.234), 'system.cpu.count': value(12),
    'process.cpu.usage': value(0.05), 'process.uptime': value(90000), 'jvm.threads.live': value(87), 'disk.free': value(25 * GB), 'disk.total': value(100 * GB),
  }
  const fetcher = (metrics) => vi.fn(async (path) => metrics[path.replace('metrics/', '')] ?? null)

  it('shows the usage, its maximum and its rate', async () => {
    const cards = await loadHighlights(fetcher(METRICS), t, 'en')
    expect(cards.map((c) => [c.name, c.display, c.sub, c.pct])).toEqual([
      ['jvm.memory.used', '3 GB', '/ 4 GB', 75],
      ['system.cpu.usage', '23.4%', 'system.metrics.processors 12', 23],
      ['process.cpu.usage', '5.0%', '', 5],
      ['process.uptime', '1d 1h', '', undefined],
      ['jvm.threads.live', '87', '', undefined],
      ['disk.free', '75 GB', '/ 100 GB', 75],
    ])
    expect(cards[0]).toMatchObject({ label: 'system.metrics.hlMemory', tip: 'system.metrics.hlMemoryTip', icon: 'mdi-memory' })
  })

  it('leaves out the metrics this API does not have, and their maximum', async () => {
    const cards = await loadHighlights(fetcher({ 'jvm.memory.used': value(GB), 'disk.free': value(GB) }), t, 'en')
    expect(cards.map((c) => [c.name, c.display, c.sub, c.pct])).toEqual([
      ['jvm.memory.used', '1 GB', '', undefined], ['disk.free', '1 GB', 'system.metrics.free', undefined],
    ])
  })

  it('asks only for the known metrics', async () => {
    const fetch = fetcher(METRICS)
    await loadHighlights(fetch, t, 'en', ['process.uptime', 'jvm.memory.used'])
    expect(fetch.mock.calls.map(([path]) => path).sort()).toEqual(['metrics/jvm.memory.used', 'metrics/process.uptime'])
  })

  it('ignores a failing metric', async () => {
    const fetch = vi.fn(async (path) => { if (path.includes('uptime')) return value(10); throw new Error('refused') })
    expect((await loadHighlights(fetch, t, 'en')).map((c) => c.name)).toEqual(['process.uptime'])
  })
})
