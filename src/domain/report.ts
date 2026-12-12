import { formatDateHuman } from './dates';
import { currencyDecimals, formatMoney } from './money';
import { tandaTitle } from './reminders';
import { frequencyLabel } from './schedule';
import { TandaSummary } from './types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Spreadsheet-safe cell: quotes, and neutralizes formulas (=, +, -, @) that Excel would run. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Plain number a spreadsheet can add up: 1500.5 -> "1500.50", COP 15000 -> "15000". */
function plain(cents: number, currency: string): string {
  const d = currencyDecimals(currency);
  return (cents / 10 ** d).toFixed(d);
}

export function tandaCsv(summary: TandaSummary, currency: string): string {
  const head = ['Turno', 'Fecha', 'Cobra', 'Teléfono', `Recaudado (${currency})`, `Esperado (${currency})`, `Pozo entregado (${currency})`, 'Fecha de entrega'];
  const money = (c: number) => plain(c, currency);
  const rows = summary.rounds.map((r) => [
    r.round,
    r.date,
    r.person?.name ?? '',
    r.person?.phone ?? '',
    money(r.collected),
    money(r.expected),
    r.payout ? money(r.payout.amount) : '',
    r.payout?.date ?? '',
  ]);
  const people = [['Número', 'Participante', 'Teléfono', `Aportado (${currency})`, `Total a aportar (${currency})`, `Atrasado (${currency})`, 'Turnos atrasados']];
  for (const s of summary.slots)
    people.push([String(s.slot.position), s.person?.name ?? '', s.person?.phone ?? '', money(s.paid), money(s.totalDue), money(s.late), s.lateRounds.join(' ')]);
  const lines = [head, ...rows, [], ...people].map((r) => r.map((c) => csvCell(c as string | number)).join(','));
  return '﻿' + lines.join('\r\n');
}

export function tandaReportHtml(summary: TandaSummary, currency: string, organizer: string, today: string): string {
  const money = (c: number) => formatMoney(c, currency);
  const t = summary.tanda;
  const rounds = summary.rounds
    .map(
      (r) =>
        `<tr><td>${r.round}</td><td>${esc(formatDateHuman(r.date))}</td><td>${esc(r.person?.name ?? '—')}</td><td class="n">${money(r.collected)} / ${money(
          r.expected,
        )}</td><td>${r.payout ? `✔ ${money(r.payout.amount)} · ${esc(formatDateHuman(r.payout.date))}` : r.state === 'ready' ? 'Listo para entregar' : 'Pendiente'}</td></tr>`,
    )
    .join('');
  const slots = summary.slots
    .map(
      (s) =>
        `<tr><td>${s.slot.position}</td><td>${esc(s.person?.name ?? '—')}</td><td class="n">${money(s.paid)}</td><td class="n">${money(s.totalDue)}</td><td class="n ${
          s.late ? 'late' : ''
        }">${s.late ? money(s.late) : '—'}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><style>
body{font-family:-apple-system,Roboto,Arial,sans-serif;color:#1b1530;margin:28px;font-size:12px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:22px 0 6px}
.muted{color:#6b6480}.kpi{display:flex;gap:18px;margin:12px 0}.kpi div{border:1px solid #ddd;border-radius:8px;padding:8px 12px}
.kpi b{display:block;font-size:15px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e5e1ee;padding:5px 6px;text-align:left}
th{background:#f3f0f9}.n{text-align:right;white-space:nowrap}.late{color:#b42318;font-weight:600}
</style></head><body>
<h1>${esc(tandaTitle(t.name))}</h1>
<div class="muted">${summary.size} números · ${esc(frequencyLabel(t.frequency))} · aporte ${money(t.amount)} por número · pozo ${money(
    summary.rounds[0]?.pot ?? 0,
  )}${t.commission ? ` (comisión ${money(t.commission)})` : ''}</div>
<div class="kpi"><div>Recaudado<b>${money(summary.collected)}</b></div><div>Entregado<b>${money(summary.delivered)}</b></div><div>En mano<b>${money(
    summary.onHand,
  )}</b></div><div>Atrasado<b>${money(summary.lateTotal)}</b></div></div>
<h2>Turnos</h2><table><tr><th>#</th><th>Fecha</th><th>Cobra</th><th class="n">Recaudado</th><th>Pozo</th></tr>${rounds}</table>
<h2>Participantes</h2><table><tr><th>N.º</th><th>Nombre</th><th class="n">Aportado</th><th class="n">Total</th><th class="n">Atrasado</th></tr>${slots}</table>
<p class="muted" style="margin-top:24px">Estado al ${esc(formatDateHuman(today))}${organizer.trim() ? ` · Organiza: ${esc(organizer.trim())}` : ''} · Generado con Tanda al Día</p>
</body></html>`;
}
