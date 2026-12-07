import type { AiReviewConfig } from './ai-review.config.js';
import { AiReviewScheduler, MAX_JOBS_PER_TICK } from './ai-review.scheduler.js';
import type { AiReviewService } from './ai-review.service.js';

describe('AiReviewScheduler', () => {
  const service = { processNextJob: vi.fn() };
  const config: AiReviewConfig = {
    enabled: true,
    intervalMs: 1000,
    retryBaseMs: 30_000,
    llmTimeoutMs: 10_000,
  };

  function scheduler(enabled = true): AiReviewScheduler {
    return new AiReviewScheduler(service as unknown as AiReviewService, { ...config, enabled });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts no timer when disabled', async () => {
    const worker = scheduler(false);
    worker.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(5000);
    expect(service.processNextJob).not.toHaveBeenCalled();
    worker.onModuleDestroy();
  });

  it('runs on the interval and stops on destroy', async () => {
    service.processNextJob.mockResolvedValue(false);
    const worker = scheduler();
    worker.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(999);
    expect(service.processNextJob).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(service.processNextJob).toHaveBeenCalledTimes(1);
    worker.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(5000);
    expect(service.processNextJob).toHaveBeenCalledTimes(1);
  });

  it('takes jobs one by one until the queue is empty', async () => {
    service.processNextJob
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await scheduler().tick();
    expect(service.processNextJob).toHaveBeenCalledTimes(3);
  });

  it('stops after the per-tick limit', async () => {
    service.processNextJob.mockResolvedValue(true);
    await scheduler().tick();
    expect(service.processNextJob).toHaveBeenCalledTimes(MAX_JOBS_PER_TICK);
  });

  it('does not start a tick while the previous one runs', async () => {
    let release: (value: boolean) => void = () => undefined;
    service.processNextJob.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        release = resolve;
      }),
    );
    const worker = scheduler();
    const first = worker.tick();
    await worker.tick();
    expect(service.processNextJob).toHaveBeenCalledTimes(1);
    release(false);
    await first;
  });

  it('survives an error and runs again next time', async () => {
    service.processNextJob.mockRejectedValueOnce(new Error('db down')).mockResolvedValue(false);
    const worker = scheduler();
    await expect(worker.tick()).resolves.toBeUndefined();
    await worker.tick();
    expect(service.processNextJob).toHaveBeenCalledTimes(2);
  });
});
