import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createTwoslasherAsyncMock } = vi.hoisted(() => {
  const createTwoslasherAsyncMock = vi.fn(() => {
    const run = vi.fn(async (code: string) => ({
      code,
      nodes: [],
      meta: { extension: 'ts' },
    }))
    return Object.assign(run, {
      close: vi.fn(async () => {}),
    })
  })
  return { createTwoslasherAsyncMock }
})

vi.mock('twoslash', async (importOriginal) => {
  const actual = await importOriginal<typeof import('twoslash')>()
  return {
    ...actual,
    createTwoslasherAsync: createTwoslasherAsyncMock,
  }
})

// eslint-disable-next-line import/first
import { transformerTwoslashAsync } from '../src'

describe('transformerTwoslashAsync: tsPackageDirectory forwarding', () => {
  beforeEach(() => {
    createTwoslasherAsyncMock.mockClear()
  })

  it('forwards top-level tsPackageDirectory to createTwoslasherAsync', async () => {
    await using _transformer = transformerTwoslashAsync({
      tsPackageDirectory: '/path/to/ts7-top',
    })

    expect(createTwoslasherAsyncMock).toHaveBeenCalledTimes(1)
    expect(createTwoslasherAsyncMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tsPackageDirectory: '/path/to/ts7-top',
      }),
    )
  })

  it('forwards twoslashOptions.tsPackageDirectory as fallback', async () => {
    await using _transformer = transformerTwoslashAsync({
      twoslashOptions: {
        tsPackageDirectory: '/path/to/ts7-nested',
      },
    })

    expect(createTwoslasherAsyncMock).toHaveBeenCalledTimes(1)
    expect(createTwoslasherAsyncMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tsPackageDirectory: '/path/to/ts7-nested',
      }),
    )
  })

  it('prefers top-level tsPackageDirectory over twoslashOptions.tsPackageDirectory', async () => {
    await using _transformer = transformerTwoslashAsync({
      tsPackageDirectory: '/path/to/ts7-top',
      twoslashOptions: {
        tsPackageDirectory: '/path/to/ts7-nested',
      },
    })

    expect(createTwoslasherAsyncMock).toHaveBeenCalledTimes(1)
    expect(createTwoslasherAsyncMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tsPackageDirectory: '/path/to/ts7-top',
      }),
    )
  })

  it('omits tsPackageDirectory when undefined and skips createTwoslasherAsync when custom twoslasher is provided', async () => {
    await using _t1 = transformerTwoslashAsync()
    expect(createTwoslasherAsyncMock).toHaveBeenCalledTimes(1)
    expect('tsPackageDirectory' in (createTwoslasherAsyncMock.mock.calls[0] as any)[0]).toBe(false)

    createTwoslasherAsyncMock.mockClear()
    const customTwoslasher = Object.assign(
      vi.fn(async (code: string) => ({ code, nodes: [] })),
      {
        close: vi.fn(async () => {}),
      },
    )
    await using _t2 = transformerTwoslashAsync({ twoslasher: customTwoslasher })
    expect(createTwoslasherAsyncMock).not.toHaveBeenCalled()
  })
})
