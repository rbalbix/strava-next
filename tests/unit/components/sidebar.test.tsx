/* @vitest-environment jsdom */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import Sidebar from '../../../src/components/Sidebar';
import { AuthContext } from '../../../src/contexts/AuthContext';

vi.mock('next/link', () => ({
  default: ({ href, children, passHref: _passHref, ...props }: any) => (
    <a href={typeof href === 'string' ? href : '/'} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('../../../src/components/AthleteAvatar', () => ({
  default: () => <div>avatar</div>,
}));

function ctx(overrides: Record<string, unknown> = {}) {
  return {
    codeReturned: 'code',
    oauth_state: 'state',
    athlete: { id: 1 },
    athleteStats: null,
    codeError: null,
    activeModal: null,
    modalData: null,
    setAthleteInfo: vi.fn(),
    setAthleteInfoStats: vi.fn(),
    setErrorInfo: vi.fn(),
    signOut: vi.fn(),
    openModal: vi.fn(),
    closeModal: vi.fn(),
    ...overrides,
  } as any;
}

describe('Sidebar component', () => {
  it('focuses first focusable element and traps focus when open', () => {
    vi.useFakeTimers();
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    document.body.appendChild(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    act(() => {
      vi.runAllTimers();
    });

    const focusables = Array.from(
      container.querySelectorAll('a[href], button'),
    ) as HTMLElement[];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const sidebar = container.querySelector('#sidebar-menu') as HTMLElement;

    expect(document.activeElement).toBe(sidebar);

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    });
    expect(document.activeElement).toBe(first);

    last.focus();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    });
    expect(document.activeElement).toBe(first);

    first.focus();
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }),
      );
    });
    expect(document.activeElement).toBe(last);

    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('opens modal actions and closes sidebar', () => {
    const openModal = vi.fn();
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx({ openModal })}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    const stats = Array.from(container.querySelectorAll('button')).find((n) =>
      n.textContent?.includes('Estatísticas'),
    ) as HTMLButtonElement;
    act(() => stats.click());
    expect(openModal).toHaveBeenCalledWith('stats');
    expect(active).toHaveBeenCalledWith(false);

    const help = Array.from(container.querySelectorAll('button')).find((n) =>
      n.textContent?.includes('Como funciona'),
    ) as HTMLButtonElement;
    act(() => help.click());
    expect(openModal).toHaveBeenCalledWith('info');

    const components = Array.from(container.querySelectorAll('button')).find((n) =>
      n.textContent?.includes('Componentes'),
    ) as HTMLButtonElement;
    act(() => components.click());
    expect(openModal).toHaveBeenCalledWith('equipments');

    const averages = Array.from(container.querySelectorAll('button')).find((n) =>
      n.textContent?.includes('Médias de uso'),
    ) as HTMLButtonElement;
    act(() => averages.click());
    expect(openModal).toHaveBeenCalledWith('usage-averages');

    act(() => root.unmount());
  });

  it('closes on Escape when open and ignores Escape when closed', () => {
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(active).toHaveBeenCalledWith(false);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={false} />
        </AuthContext.Provider>,
      );
    });

    const callsAfterClose = active.mock.calls.length;
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(active.mock.calls.length).toBe(callsAfterClose);

    act(() => root.unmount());
  });

  it('closes on overlay click', () => {
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    const overlay = container.querySelector('[role="presentation"]') as HTMLDivElement;
    act(() => {
      overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(active).toHaveBeenCalledWith(false);

    act(() => root.unmount());
  });

  it('renderiza o menu deslogado com acesso ao Strava e à ajuda', () => {
    const active = vi.fn();
    const openModal = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    document.body.appendChild(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx({ codeReturned: null, openModal })}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    const entrar = container.querySelector(
      'a[href="/api/oauth/start"]',
    ) as HTMLAnchorElement;
    expect(entrar).not.toBeNull();
    expect(entrar.textContent).toContain('Entrar com Strava');
    act(() => {
      entrar.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(active).toHaveBeenCalledWith(false);

    // No menu deslogado o item de ajuda se chama "Ajuda" (o nome "Como
    // funciona" ficou só no menu de quem tem sessão).
    const help = Array.from(container.querySelectorAll('button')).find((n) =>
      n.textContent?.includes('Ajuda'),
    ) as HTMLButtonElement;
    act(() => help.click());
    expect(openModal).toHaveBeenCalledWith('info');
    expect(active).toHaveBeenCalledWith(false);

    act(() => root.unmount());
    container.remove();
  });

  it('fecha quando recebe o evento global gearlife:close-sidebar', () => {
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    document.body.appendChild(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    act(() => {
      window.dispatchEvent(new Event('gearlife:close-sidebar'));
    });
    expect(active).toHaveBeenCalledWith(false);

    act(() => root.unmount());
    container.remove();
  });

  it('prevents Tab when there are no focusable elements', () => {
    vi.useFakeTimers();
    const active = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    document.body.appendChild(container);

    act(() => {
      root.render(
        <AuthContext.Provider value={ctx()}>
          <Sidebar active={active} isOpen={true} />
        </AuthContext.Provider>,
      );
    });

    const sidebar = container.querySelector('#sidebar-menu') as HTMLElement;
    sidebar.querySelectorAll('button, a').forEach((el) => el.remove());

    act(() => {
      vi.runAllTimers();
    });
    expect(document.activeElement).toBe(sidebar);

    const event = new KeyboardEvent('keydown', { key: 'Tab' });
    Object.defineProperty(event, 'preventDefault', {
      value: vi.fn(),
      writable: true,
    });
    act(() => {
      document.dispatchEvent(event);
    });
    expect((event as unknown as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });
});
