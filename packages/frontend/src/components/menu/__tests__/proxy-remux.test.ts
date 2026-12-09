import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  enabled: true,
  proxy: {} as Record<string, unknown>,
  switches: [] as {
    label: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
  }[],
  setUserData: vi.fn(),
}));

vi.mock('@/context/status', () => ({
  useStatus: () => ({
    status: { settings: { builtInRemuxEnabled: state.enabled, forced: {} } },
  }),
}));
vi.mock('@/context/userData', () => ({
  useUserData: () => ({
    userData: { proxy: state.proxy, presets: [] },
    setUserData: state.setUserData,
  }),
}));
vi.mock('@/context/mode', () => ({ useMode: () => ({ mode: 'basic' }) }));
vi.mock('@aiostreams/ui/switch', () => ({
  Switch: (props: (typeof state.switches)[number]) => {
    state.switches.push(props);
    return null;
  },
}));
vi.mock('@/components/shared/settings-card', () => ({
  SettingsCard: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@aiostreams/ui/select', () => ({ Select: () => null }));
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
  state.switches = [];
  state.setUserData.mockReset();
});

function render() {
  renderToStaticMarkup(React.createElement(ProxyContent));
  return state.switches.find(
    (item) => item.label === 'Send Remuxed HLS to Safari'
  );
}

describe('Safari remux output toggle', () => {
  it('is hidden when remux is disabled by the instance or user', () => {
    expect(render()).toBeUndefined();
    state.proxy = { remuxForSafari: true };
    state.enabled = false;
    state.switches = [];
    expect(render()).toBeUndefined();
  });

  it('defaults to on and persists changes without enabling the main proxy', () => {
    state.proxy = { remuxForSafari: true, enabled: false };
    const toggle = render();
    expect(toggle?.value).toBe(true);
    toggle?.onValueChange(false);
    const update = state.setUserData.mock.calls[0][0];
    expect(update({ proxy: state.proxy }).proxy).toEqual({
      remuxForSafari: true,
      enabled: false,
      sendRemuxedHlsToSafari: false,
    });
  });

  it('shows a saved off value with the main proxy enabled', () => {
    state.proxy = {
      enabled: true,
      id: 'builtin',
      remuxForSafari: true,
      sendRemuxedHlsToSafari: false,
    };
    expect(render()?.value).toBe(false);
  });
});
