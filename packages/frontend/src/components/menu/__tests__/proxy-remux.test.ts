import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  enabled: true,
  proxy: {} as Record<string, unknown>,
  selects: [] as {
    label: string;
    value: string;
    disabled: boolean;
    options: { label: string; value: string }[];
    onValueChange: (value: string) => void;
  }[],
  setUserData: vi.fn(),
}));

vi.mock('@/context/status', () => ({
  useStatus: () => ({
    status: {
      settings: {
        builtInRemuxEnabled: state.enabled,
        forced: { proxy: { id: null } },
      },
    },
  }),
}));
vi.mock('@/context/userData', () => ({
  useUserData: () => ({
    userData: { proxy: state.proxy, presets: [] },
    setUserData: state.setUserData,
  }),
}));
vi.mock('@/context/mode', () => ({ useMode: () => ({ mode: 'basic' }) }));
vi.mock('@aiostreams/ui/switch', () => ({ Switch: () => null }));
vi.mock('@aiostreams/ui/select', () => ({
  Select: (props: (typeof state.selects)[number]) => {
    state.selects.push(props);
    return null;
  },
}));
vi.mock('@/components/shared/settings-card', () => ({
  SettingsCard: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@aiostreams/ui/combobox', () => ({ Combobox: () => null }));
vi.mock('@aiostreams/ui/text-input', () => ({ TextInput: () => null }));
vi.mock('@aiostreams/ui/password-input', () => ({ PasswordInput: () => null }));
vi.mock('@aiostreams/ui/button', () => ({ Button: () => null }));
vi.mock('@/components/shared/markdown-lite', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import { ProxyContent } from '../proxy';

beforeEach(() => {
  state.enabled = true;
  state.proxy = {};
  state.selects = [];
  state.setUserData.mockReset();
});

function render() {
  renderToStaticMarkup(React.createElement(ProxyContent));
  return state.selects.find((item) => item.label === 'Safari Stream Output');
}

describe('Safari stream output menu', () => {
  it('is hidden when remux is disabled by the instance', () => {
    state.proxy = { remuxForSafari: true };
    state.enabled = false;
    expect(render()).toBeUndefined();
  });

  it('defaults to off and offers the three output modes', () => {
    const menu = render();
    expect(menu?.value).toBe('off');
    expect(menu?.options.map((option) => option.value)).toEqual([
      'off',
      'hls',
      'direct',
    ]);
  });

  it.each([
    ['off', false, true],
    ['hls', true, true],
    ['direct', true, false],
  ])('persists %s without enabling the main proxy', (value, remux, hls) => {
    state.proxy = {
      remuxForSafari: true,
      sendRemuxedHlsToSafari: false,
      enabled: false,
    };
    const menu = render();
    menu?.onValueChange(String(value));
    const update = state.setUserData.mock.calls[0][0];
    expect(update({ proxy: state.proxy }).proxy).toEqual({
      remuxForSafari: remux,
      enabled: false,
      sendRemuxedHlsToSafari: hls,
    });
  });

  it('preserves saved direct output with the main proxy enabled', () => {
    state.proxy = {
      enabled: true,
      id: 'builtin',
      remuxForSafari: true,
      sendRemuxedHlsToSafari: false,
    };
    expect(render()?.value).toBe('direct');
  });

  it('preserves HLS output for existing remux-enabled settings', () => {
    state.proxy = { remuxForSafari: true, enabled: false };
    expect(render()?.value).toBe('hls');
    expect(
      state.selects.find((item) => item.label === 'Proxy Service')?.disabled
    ).toBe(false);
  });

  it('disables the menu when another proxy service is active', () => {
    state.proxy = { enabled: true, id: 'mediaflow' };
    expect(render()?.disabled).toBe(true);
  });
});
