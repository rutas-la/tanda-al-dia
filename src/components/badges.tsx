import React from 'react';
import { formatDateShort } from '../domain/dates';
import { DueStatus, RoundState } from '../domain/types';
import { Badge } from './ui';

export function DueBadge({ status, date }: { status: DueStatus; date?: string }) {
  switch (status) {
    case 'paid':
      return <Badge text="Pagó ✓" tone="ok" />;
    case 'late':
      return <Badge text="Atrasado" tone="danger" />;
    case 'due_today':
      return <Badge text="Vence hoy" tone="warn" />;
    case 'partial':
      return <Badge text="Pago parcial" tone="warn" />;
    case 'none':
      return <Badge text="Cobra este turno" tone="muted" />;
    default:
      return <Badge text={date ? `Para el ${formatDateShort(date)}` : 'Pendiente'} tone="muted" />;
  }
}

export function RoundBadge({ state, date, today }: { state: RoundState; date: string; today: string }) {
  switch (state) {
    case 'delivered':
      return <Badge text="Entregado ✓" tone="ok" />;
    case 'ready':
      return <Badge text="Listo para entregar" tone="warn" />;
    case 'collecting':
      return date < today ? <Badge text="Faltan aportes" tone="danger" /> : date === today ? <Badge text="Se entrega hoy" tone="warn" /> : <Badge text="Juntando" tone="warn" />;
    default:
      return <Badge text="Próximo" tone="muted" />;
  }
}
