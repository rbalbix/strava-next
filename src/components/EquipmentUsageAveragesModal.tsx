import { useContext, useState } from 'react';
import useSWR from 'swr';
import { parseISO } from 'date-fns';
import { FaChartLine } from 'react-icons/fa';
import { MdClose, MdExpandLess, MdExpandMore } from 'react-icons/md';
import type { EquipmentUsageAveragesResponse } from '../contracts/api';
import { apiClient } from '../lib/apiClient';
import { AuthContext } from '../contexts/AuthContext';
import { orderedEquipments } from '../services/equipment';
import { formatDate, formatNumber } from '../utils/format';
import styles from '../styles/components/EquipmentUsageAveragesModal.module.css';

const ISO_ZULU_RE = /Z$/;

function getEquipmentName(equipmentId: string): string {
  return (
    orderedEquipments.find((equipment) => equipment.id === equipmentId)?.show ??
    equipmentId
  );
}

function formatAverage(value: number | null): string {
  return value === null ? '' : formatNumber(value);
}

function formatLastRecordDate(value: string): string {
  return formatDate(parseISO(value.replace(ISO_ZULU_RE, '')));
}

export default function EquipmentUsageAveragesModal() {
  const { closeModal } = useContext(AuthContext);
  const [expandedBike, setExpandedBike] = useState<string | null>(null);
  const { data, error, isLoading, mutate } = useSWR<EquipmentUsageAveragesResponse>(
    '/api/app/equipment-usage-averages',
    apiClient.getEquipmentUsageAverages,
    { refreshInterval: 0 },
  );

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <div>
          <div className={styles.titleRow}>
            <FaChartLine
              className={styles.titleIcon}
              aria-hidden='true'
              focusable='false'
            />
            <h2 id='modal-title-usage-averages' className={styles.title}>
              Médias de uso
            </h2>
          </div>
          <p id='modal-desc-usage-averages' className={styles.description}>
            As médias são calculadas com os valores de km e horas acumulados
            para o equipamento. As médias dos equipamentos que possuem apenas
            uma manutenção ficarão em branco.
          </p>
        </div>
        <button
          type='button'
          className={styles.closeButton}
          onClick={closeModal}
          aria-label='Fechar médias de uso'
        >
          <MdClose aria-hidden='true' focusable='false' />
        </button>
      </header>

      <div className={styles.content} aria-live='polite' aria-busy={isLoading}>
        {isLoading ? (
          <p className={styles.status}>Carregando médias de uso…</p>
        ) : error ? (
          <div className={styles.error} role='alert'>
            <p>Não foi possível carregar as médias de uso.</p>
            <button type='button' className={styles.retryButton} onClick={() => void mutate()}>
              Tentar novamente
            </button>
          </div>
        ) : data?.bikes.length ? (
          <ul className={styles.bikeList}>
            {data.bikes.map((bike, index) => {
              const isExpanded = expandedBike === bike.gearId;
              const panelId = `usage-averages-panel-${index}`;

              return (
                <li className={styles.bikeCard} key={bike.gearId}>
                  <h3 className={styles.bikeHeading}>
                    <button
                      type='button'
                      className={styles.expandButton}
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      onClick={() =>
                        setExpandedBike(isExpanded ? null : bike.gearId)
                      }
                    >
                      <span>{bike.gearName}</span>
                      {isExpanded ? (
                        <MdExpandLess aria-hidden='true' focusable='false' />
                      ) : (
                        <MdExpandMore aria-hidden='true' focusable='false' />
                      )}
                    </button>
                  </h3>
                  <div
                    className={styles.tableWrap}
                    id={panelId}
                    hidden={!isExpanded}
                  >
                    {isExpanded ? (
                      bike.equipments.length ? (
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th scope='col'>Componente</th>
                              <th scope='col'>Média (km)</th>
                              <th scope='col'>Média (h)</th>
                              <th scope='col'>Último</th>
                            </tr>
                          </thead>
                          <tbody>
                            {bike.equipments.map((equipment) => (
                              <tr key={equipment.equipmentId}>
                                <th scope='row'>
                                  {getEquipmentName(equipment.equipmentId)}
                                </th>
                                <td
                                  aria-label={
                                    equipment.averageKm === null
                                      ? 'Média em quilômetros indisponível'
                                      : undefined
                                  }
                                >
                                  {formatAverage(equipment.averageKm)}
                                </td>
                                <td
                                  aria-label={
                                    equipment.averageHours === null
                                      ? 'Média em horas indisponível'
                                      : undefined
                                  }
                                >
                                  {formatAverage(equipment.averageHours)}
                                </td>
                                <td>
                                  {formatLastRecordDate(equipment.lastRecordDate)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className={styles.emptyBike}>
                          Nenhum registro de componente ou serviço para esta
                          bicicleta.
                        </p>
                      )
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.status}>
            Nenhuma bicicleta com médias de uso disponível.
          </p>
        )}
      </div>
    </section>
  );
}
