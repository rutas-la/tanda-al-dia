import { formatDateHuman, formatDateShort } from './dates';
import { formatMoney } from './money';
import { frequencyLabel } from './schedule';
import { groupByPerson, PersonGroup } from './tanda';
import { Cents, ISODate, PayMethod, RoundSummary, TandaSummary } from './types';

export type TemplateKey = 'late' | 'upcoming' | 'collect' | 'thanks';

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  late: 'Aporte atrasado',
  upcoming: 'Próximo aporte',
  collect: 'Te toca cobrar',
  thanks: 'Gracias por el pago',
};

export interface MessageContext {
  summary: TandaSummary;
  group: PersonGroup;
  organizer: string;
  currency: string;
  today: ISODate;
}

function joinEs(parts: string[]): string {
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

const GROUP_WORD = /^(tanda|junta|pandero|pasanaku|natillera|cundina|vaquita|cadena|c[ií]rculo|rosca|polla|san)\b/i;

/** "la tanda «Oficina»", or just "«Tanda de la oficina»" when the name already says what it is. */
export function tandaRef(name: string): string {
  const n = name.trim();
  return GROUP_WORD.test(n) ? `«${n}»` : `la tanda «${n}»`;
}

/** Title for headers: "Tanda «Oficina»" or "«Junta familiar»". */
export function tandaTitle(name: string): string {
  const n = name.trim();
  return GROUP_WORD.test(n) ? `«${n}»` : `Tanda «${n}»`;
}

export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] || '';
}

/** "del turno 3", "de los turnos 2 y 3" */
export function turnsLabel(rounds: number[]): string {
  if (!rounds.length) return '';
  return rounds.length === 1 ? `del turno ${rounds[0]}` : `de los turnos ${joinEs(rounds.map(String))}`;
}

/** The next turn this person still owes that is not late yet (date and amount across all their numbers). */
export function nextShare(group: PersonGroup): { round: number; date: ISODate; amount: Cents } | null {
  let best: { round: number; date: ISODate; amount: Cents } | null = null;
  for (const s of group.slots)
    for (const r of s.rounds) {
      if (r.remaining <= 0 || r.status === 'late') continue;
      if (!best || r.round < best.round) best = { round: r.round, date: r.date, amount: 0 };
      break;
    }
  if (!best) return null;
  for (const s of group.slots) best.amount += s.rounds[best.round - 1]?.remaining ?? 0;
  return best;
}

/** Next turn in which this person collects and has not been paid yet. */
export function nextCollect(summary: TandaSummary, personId: string): RoundSummary | null {
  return summary.rounds.find((r) => r.slot?.person_id === personId && !r.payout) ?? null;
}

export function availableTemplates(ctx: MessageContext): TemplateKey[] {
  const out: TemplateKey[] = [];
  if (ctx.group.late > 0) out.push('late');
  if (nextShare(ctx.group)) out.push('upcoming');
  if (nextCollect(ctx.summary, ctx.group.personId)) out.push('collect');
  if (ctx.group.slots.some((s) => s.lastPayment)) out.push('thanks');
  return out;
}

export function suggestTemplate(ctx: MessageContext): TemplateKey {
  const avail = availableTemplates(ctx);
  return avail[0] ?? 'upcoming';
}

export function renderMessage(key: TemplateKey, ctx: MessageContext): string {
  const { summary, group, currency, today } = ctx;
  const money = (c: Cents) => formatMoney(c, currency);
  const name = firstName(group.person?.name);
  const from = ctx.organizer.trim() ? `te escribe ${ctx.organizer.trim()} ` : 'te escribo ';
  const tanda = tandaRef(summary.tanda.name);
  const intro = `Hola ${name} 👋, ${from}por ${tanda}.`;
  const numbers = group.slots.length > 1 ? ` (tienes ${group.slots.length} números)` : '';
  switch (key) {
    case 'late': {
      const days = group.maxDaysLate;
      // once those pots were handed over (the organizer covered the gap), "so the pot is complete" no longer applies
      const potsPending = group.lateRounds.some((n) => !summary.rounds[n - 1]?.payout);
      return `${intro} Está pendiente tu aporte ${turnsLabel(group.lateRounds)} por ${money(group.late)}${numbers}${
        days > 0 ? `, con ${days === 1 ? '1 día' : `${days} días`} de atraso` : ''
      }. ¿Me lo puedes pasar hoy?${potsPending ? ' Así le entregamos el pozo completo a quien le toca.' : ''} Si ya pagaste, avísame y lo corrijo. ¡Gracias!`;
    }
    case 'upcoming': {
      const n = nextShare(group);
      if (!n) return `${intro} Estás al día con tus aportes. ¡Gracias!`;
      const r = summary.rounds[n.round - 1];
      const who = r?.person ? (r.person.id === group.personId ? 'te toca a ti' : `cobra ${firstName(r.person.name)}`) : '';
      const when = n.date === today ? 'hoy' : `el ${formatDateShort(n.date)}`;
      return `${intro} Te recuerdo tu aporte del turno ${n.round}: ${money(n.amount)}${numbers}, ${when}${who ? ` (${who})` : ''}. ¡Gracias!`;
    }
    case 'collect': {
      const r = nextCollect(summary, group.personId);
      if (!r) return `${intro} ¡Gracias por participar!`;
      const when = r.date === today ? 'hoy' : `el ${formatDateShort(r.date)}`;
      return `¡Hola ${name}! 🎉 En ${tanda} te toca cobrar el turno ${r.round} ${when}: ${money(r.pot)}. Te aviso cuando esté completo para entregártelo.`;
    }
    case 'thanks': {
      const pending = group.dueNow;
      return `Hola ${name}, ${ctx.organizer.trim() ? `${ctx.organizer.trim()} te confirma que recibió` : 'te confirmo que recibí'} tu aporte para ${tanda}. ${
        pending > 0 ? `Queda pendiente ${money(pending)}.` : '¡Estás al día, gracias!'
      }`;
    }
  }
}

const METHOD_LABEL: Record<PayMethod, string> = { cash: 'efectivo', transfer: 'transferencia', other: 'otro medio' };

export function methodLabel(m: PayMethod): string {
  return METHOD_LABEL[m];
}

/** Receipt to send by WhatsApp right after recording a payment. */
export function receiptText(opts: {
  tandaName: string;
  personName: string;
  amount: Cents;
  date: ISODate;
  method: PayMethod;
  rounds: number[];
  /** Still owed today after this payment; null leaves the line out. */
  dueAfter: Cents | null;
  currency: string;
  receiptNo?: string;
  organizer?: string;
}): string {
  const money = (c: Cents) => formatMoney(c, opts.currency);
  const lines = [
    `🧾 Recibo${opts.receiptNo ? ` N.º ${opts.receiptNo}` : ''} · ${tandaTitle(opts.tandaName)}`,
    `Recibí ${money(opts.amount)} de ${opts.personName.trim()} (${METHOD_LABEL[opts.method]}) el ${formatDateHuman(opts.date)}.`,
  ];
  if (opts.rounds.length) lines.push(`Aporte ${turnsLabel(opts.rounds)}.`);
  if (opts.dueAfter !== null) lines.push(opts.dueAfter > 0 ? `Pendiente a hoy: ${money(opts.dueAfter)}.` : 'Al día. ¡Gracias!');
  if (opts.organizer?.trim()) lines.push(`— ${opts.organizer.trim()}`);
  return lines.join('\n');
}

/** Message for the WhatsApp group: who paid this turn and who is missing. */
export function groupStatusText(summary: TandaSummary, round: RoundSummary, currency: string, today: ISODate): string {
  const money = (c: Cents) => formatMoney(c, currency);
  const t = summary.tanda;
  const lines = [`📋 ${tandaTitle(t.name)} · Turno ${round.round} de ${summary.size}`];
  const when = round.date === today ? 'hoy' : formatDateShort(round.date);
  if (round.person) lines.push(`💰 Cobra: ${round.person.name.trim()} (${when}) · ${money(round.pot)}`);
  lines.push(`Aporte: ${money(t.amount)} por número`);
  lines.push('');
  const groups = groupByPerson(summary.slots);
  const paid: string[] = [];
  const missing: string[] = [];
  for (const g of groups) {
    let owed = 0;
    let due = 0;
    for (const s of g.slots) {
      const r = s.rounds[round.round - 1];
      if (!r) continue;
      owed += r.remaining;
      due += r.due;
    }
    if (due === 0) continue;
    const label = g.person?.name.trim() || 'Sin nombre';
    if (owed === 0) paid.push(label);
    else missing.push(`${label} (${money(owed)})`);
  }
  if (paid.length) lines.push(`✅ Pagaron (${paid.length}): ${paid.join(', ')}`);
  if (missing.length) lines.push(`⏳ Faltan (${missing.length}): ${missing.join(', ')}`);
  else lines.push('🎉 ¡Están todos los aportes!');
  if (round.payout) lines.push(`\n✔️ Pozo entregado el ${formatDateHuman(round.payout.date)}.`);
  return lines.join('\n');
}

/** The whole calendar, to pin in the group when the tanda starts. */
export function calendarText(summary: TandaSummary, currency: string): string {
  const money = (c: Cents) => formatMoney(c, currency);
  const t = summary.tanda;
  const lines = [
    `🗓️ ${tandaTitle(t.name)}`,
    `${summary.size} números · ${frequencyLabel(t.frequency).toLowerCase()} · aporte ${money(t.amount)} · pozo ${money(summary.rounds[0]?.pot ?? 0)}`,
    '',
  ];
  for (const r of summary.rounds) lines.push(`${r.payout ? '✔️' : `${r.round}.`} ${formatDateShort(r.date)} · ${r.person?.name.trim() ?? '—'}`);
  return lines.join('\n');
}

export function payoutText(opts: { tandaName: string; round: number; personName: string; amount: Cents; date: ISODate; currency: string; next?: { personName: string; date: ISODate } | null }): string {
  const lines = [
    `✔️ ${tandaTitle(opts.tandaName)}: el ${formatDateHuman(opts.date)} se entregó el pozo del turno ${opts.round} a ${opts.personName.trim()} (${formatMoney(opts.amount, opts.currency)}).`,
  ];
  if (opts.next) lines.push(`Próximo turno: ${opts.next.personName.trim()}, ${formatDateShort(opts.next.date)}.`);
  return lines.join('\n');
}

/** Normalizes a phone to international digits for wa.me. Returns null when it cannot. */
export function normalizePhone(raw: string | null | undefined, defaultCountryCode: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (trimmed.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else {
    const cc = defaultCountryCode.replace(/\D/g, '');
    digits = digits.replace(/^0+/, '');
    if (cc && !digits.startsWith(cc)) digits = cc + digits;
    else if (cc && digits.startsWith(cc) && digits.length <= 10) digits = cc + digits; // local number that happens to start with cc digits
  }
  if (digits.startsWith('54')) digits = argentinaMobile(digits);
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

/**
 * Argentine mobiles on WhatsApp are 54 9 + area code + number (10 digits, no "15").
 * Locally people write "011 15 1234-5678" or "11 1234-5678".
 */
function argentinaMobile(digits: string): string {
  let national = digits.slice(2);
  if (national.startsWith('9') && national.length === 11) return digits;
  national = national.replace(/^0/, '');
  if (national.length === 12) {
    // remove the "15" mobile prefix that follows a 2-4 digit area code
    for (const areaLen of [2, 3, 4]) {
      if (national.slice(areaLen, areaLen + 2) === '15') {
        national = national.slice(0, areaLen) + national.slice(areaLen + 2);
        break;
      }
    }
  }
  return national.length === 10 ? `549${national}` : digits;
}

export function whatsappUrl(phoneDigits: string | null, text: string): string {
  const encoded = encodeURIComponent(text);
  return phoneDigits ? `https://wa.me/${phoneDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function smsUrl(phone: string | null, text: string): string {
  return `sms:${phone ?? ''}?body=${encodeURIComponent(text)}`;
}
