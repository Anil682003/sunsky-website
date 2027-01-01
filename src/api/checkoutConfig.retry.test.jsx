import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// One dropped connection left the payment step without "pay a deposit" for the whole visit
// (seen live, 1 Jan 2027): the settings call must be asked again. That an old copy never answers is
// in sharedGet.test.js.
const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('../services/axiosInstance', () => {
  const instance = (cfg) => call(cfg.url);
  instance.get = (url) => call(url);
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});

import { useCheckoutConfig } from './index';
import { clearSharedGet } from './sharedGet';

const CONFIG = { deposit: { enabled: true, type: 'percent', percent: 40, products: { hotel: true } } };
const dropped = () => Promise.reject(new Error('Network Error'));
const answers = () => Promise.resolve({ data: { success: true, data: CONFIG } });

describe('useCheckoutConfig', () => {
  beforeEach(() => { call.mockReset(); clearSharedGet(); localStorage.clear(); });

  it('asks again after a dropped connection and then holds the deposit rule', async () => {
    call.mockImplementationOnce(dropped).mockImplementation(answers);
    const { result } = renderHook(() => useCheckoutConfig());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.data?.deposit?.percent).toBe(40), { timeout: 3000 });
    expect(result.current.error).toBeNull();
  });

  it('asks once when the first call answers', async () => {
    call.mockImplementation(answers);
    const { result } = renderHook(() => useCheckoutConfig());
    await waitFor(() => expect(result.current.data).toEqual(CONFIG));
    await new Promise((r) => setTimeout(r, 1300));
    expect(call).toHaveBeenCalledTimes(1);
  });
});
