import { useContext, useEffect, useRef } from 'react';
import { AuthContext } from '../contexts/AuthContext';
import type { ThresholdUnit } from '../contracts/api';
import { GearStats } from '../services/gear';
import styles from '../styles/components/ModalContainer.module.css';
import AthleteStats from './AthleteStats';
import CardDetailModal from './CardDetailModal';
import ComponentInfo from './ComponentInfo';
import InitialInfoModal from './InitialInfoModal';
import ThresholdAlertModal from './ThresholdAlertModal';
import EquipmentUsageAveragesModal from './EquipmentUsageAveragesModal';

/* P4: switch de string puro no módulo — o useMemo custava mais que o
   valor memoizado (derivado de uma string). */
function resolveModalLabelId(activeModal: string | null): string {
  switch (activeModal) {
    case 'stats':
      return 'modal-title-stats';
    case 'equipments':
      return 'modal-title-equipments';
    case 'info':
      return 'modal-title-info';
    case 'card-detail':
      return 'modal-title-card-detail';
    case 'threshold-alert':
      return 'modal-title-threshold-alert';
    case 'usage-averages':
      return 'modal-title-usage-averages';
    default:
      return 'modal-title';
  }
}

function resolveModalDescriptionId(
  activeModal: string | null,
): string | undefined {
  switch (activeModal) {
    case 'equipments':
      return 'modal-desc-equipments';
    case 'info':
      return 'modal-desc-info';
    case 'threshold-alert':
      return 'modal-desc-threshold-alert';
    case 'usage-averages':
      return 'modal-desc-usage-averages';
    default:
      return undefined;
  }
}

export default function ModalContainer() {
  const { activeModal, modalData, closeModal, openModal } =
    useContext(AuthContext);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const lastActiveElementRef = useRef<HTMLElement | null>(null);

  const modalLabelId = resolveModalLabelId(activeModal);
  const modalDescriptionId = resolveModalDescriptionId(activeModal);

  const getFocusableElements = () => {
    if (!modalRef.current) return [];
    const elements = Array.from(
      modalRef.current.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
    return elements.filter(
      (el) =>
        !el.hasAttribute('disabled') &&
        el.getAttribute('aria-hidden') !== 'true',
    );
  };

  useEffect(() => {
    if (activeModal) {
      lastActiveElementRef.current =
        document.activeElement as HTMLElement | null;

      // Salva a posição atual do scroll
      const scrollY = window.scrollY;

      // Calcula a largura da barra de rolagem para compensar
      const scrollbarWidth =
        window.innerWidth - document.documentElement.clientWidth;

      // Aplica estilos para prevenir o deslocamento
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = 'hidden';
    } else {
      // Restaura os estilos quando o modal fecha
      const scrollY = document.body.style.top;
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.paddingRight = '';
      document.body.style.overflow = '';

      // Restaura a posição do scroll
      window.scrollTo(0, parseInt(scrollY || '0') * -1);

      if (lastActiveElementRef.current) {
        lastActiveElementRef.current.focus();
      }
    }

    return () => {
      // Cleanup para garantir que o scroll seja restaurado
      if (!activeModal) {
        const scrollY = document.body.style.top;
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.paddingRight = '';
        document.body.style.overflow = '';
        window.scrollTo(0, parseInt(scrollY || '0') * -1);

        if (lastActiveElementRef.current) {
          lastActiveElementRef.current.focus();
        }
      }
    };
  }, [activeModal]);

  useEffect(() => {
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeModal();
      }
    };

    if (!activeModal) return;

    document.addEventListener('keydown', handleEscKey);
    return () => document.removeEventListener('keydown', handleEscKey);
  }, [activeModal, closeModal]);

  useEffect(() => {
    if (!activeModal) return;

    const focusFirst = () => {
      const focusable = getFocusableElements();
      if (focusable.length > 0) {
        focusable[0].focus();
      } else if (modalRef.current) {
        modalRef.current.focus();
      }
    };

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;

      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (active === first || !modalRef.current?.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const focusTimer = window.setTimeout(focusFirst, 0);
    document.addEventListener('keydown', handleTab);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleTab);
    };
  }, [activeModal]);

  if (!activeModal) return null;

  let modalContent = null;

  switch (activeModal) {
    case 'stats':
      modalContent = <AthleteStats />;
      break;
    case 'usage-averages':
      modalContent = <EquipmentUsageAveragesModal />;
      break;
    case 'equipments':
      modalContent = <ComponentInfo />;
      break;
    case 'info':
      modalContent = <InitialInfoModal />;
      break;
    case 'card-detail':
      modalContent = (
        <CardDetailModal
          gearStat={modalData as GearStats}
          onClose={closeModal}
        />
      );
      break;
    case 'threshold-alert': {
      const payload = modalData as {
        items?: Array<{
          gearId: string;
          gearName: string;
          equipmentId: string;
          label: string;
          current: number;
          limit: number;
          unit: ThresholdUnit;
          state: 'normal' | 'warning' | 'overdue';
        }>;
        gearStats?: GearStats[];
      };

      modalContent = (
        <ThresholdAlertModal
          key={JSON.stringify(payload.items)}
          items={payload.items ?? []}
          onClose={closeModal}
          onViewEquipment={(gearId) => {
            const selectedGear = payload.gearStats?.find(
              (gear) => gear.id === gearId,
            );
            closeModal();
            if (selectedGear) {
              openModal('card-detail', selectedGear);
            }
          }}
        />
      );
      break;
    }
    default:
      return null;
  }

  return (
    <div className={styles.modalOverlay} onClick={closeModal}>
      <div
        className={`${styles.modalContent} glass-effect ${
          activeModal === 'usage-averages' ? styles.modalContentWide : ''
        }`}
        onClick={(e) => e.stopPropagation()}
        role='dialog'
        aria-modal='true'
        aria-labelledby={modalLabelId}
        aria-describedby={modalDescriptionId}
        tabIndex={-1}
        ref={modalRef}
      >
        {modalContent}
      </div>
    </div>
  );
}
