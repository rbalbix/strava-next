/* @vitest-environment jsdom */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EquipmentUsageAveragesModal from '../../../src/components/EquipmentUsageAveragesModal';
import { AuthContext } from '../../../src/contexts/AuthContext';

const mocks = vi.hoisted(() => ({ getAverages: vi.fn() }));

vi.mock('../../../src/lib/apiClient', () => ({
  apiClient: { getEquipmentUsageAverages: mocks.getAverages },
}));

const bikeResponse = {
  bikes: [
    {
      gearId: 'bike-1',
      gearName: 'Bicicleta urbana',
      equipments: [
        {
          equipmentId: 'chain',
          averageKm: 1234.5,
          averageHours: 62.25,
          lastRecordDate: '2026-01-04T00:00:00Z',
        },
        {
          equipmentId: 'lub',
          averageKm: null,
          averageHours: null,
          lastRecordDate: '2026-01-02',
        },
        {
          equipmentId: 'unknown-equipment',
          averageKm: 3,
          averageHours: 4,
          lastRecordDate: '2026-01-01',
        },
      ],
    },
    { gearId: 'bike-2', gearName: 'Bicicleta de trilha', equipments: [] },
  ],
};

function renderModal() {
  const closeModal = vi.fn();
  const context = {
    closeModal,
  } as never;

  const rendered = render(
    <SWRConfig
      value={{
        provider: () => new Map(),
        dedupingInterval: 0,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
      }}
    >
      <AuthContext.Provider value={context}>
        <EquipmentUsageAveragesModal />
      </AuthContext.Provider>
    </SWRConfig>,
  );
  return { ...rendered, closeModal };
}

describe('EquipmentUsageAveragesModal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads averages, expands a bike accessibly, and leaves unavailable values blank', async () => {
    mocks.getAverages.mockResolvedValueOnce(bikeResponse);
    renderModal();

    expect(
      await screen.findByRole('heading', { name: 'Médias de uso' }),
    ).toBeTruthy();
    expect(mocks.getAverages).toHaveBeenCalledTimes(1);

    const bikeButton = await screen.findByRole('button', {
      name: 'Bicicleta urbana',
    });
    expect(bikeButton.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bikeButton);

    expect(bikeButton.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('Corrente')).toBeTruthy();
    expect(screen.getByText('unknown-equipment')).toBeTruthy();
    expect(screen.getByText('1.234,50')).toBeTruthy();
    expect(screen.getByText('62,25')).toBeTruthy();
    expect(screen.getByText('04/01/2026')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Média (km)' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Média (h)' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Último' })).toBeTruthy();
    expect(
      screen.getByText(
        'As médias são calculadas com os valores de km e horas acumulados para o equipamento. As médias dos equipamentos que possuem apenas uma manutenção ficarão em branco.',
      ),
    ).toBeTruthy();
    expect(
      document.getElementById(bikeButton.getAttribute('aria-controls') ?? ''),
    ).toBeTruthy();
    expect(
      screen.getByRole('cell', {
        name: 'Média em quilômetros indisponível',
      }).textContent,
    ).toBe('');

    fireEvent.click(
      screen.getByRole('button', { name: 'Bicicleta de trilha' }),
    );
    await waitFor(() => {
      expect(screen.getByText(/Nenhum registro de componente/)).toBeTruthy();
    });
  });

  it('shows an error and retries when requested', async () => {
    mocks.getAverages
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(bikeResponse);
    const { closeModal } = renderModal();

    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Bicicleta urbana' })).toBeTruthy();
    });
    expect(mocks.getAverages).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar médias de uso' }));
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  it('shows loading and empty-result states', async () => {
    let resolveAverages: (value: typeof bikeResponse) => void = () => undefined;
    mocks.getAverages.mockReturnValueOnce(
      new Promise<typeof bikeResponse>((resolve) => {
        resolveAverages = resolve;
      }),
    );
    const { unmount } = renderModal();

    expect(screen.getByText('Carregando médias de uso…')).toBeTruthy();
    resolveAverages({ bikes: [] });
    expect(
      await screen.findByText('Nenhuma bicicleta com médias de uso disponível.'),
    ).toBeTruthy();
    unmount();
  });
});
