import type { Agendamento } from '@/integrations/firebase/types';
import { diasTour, temVariosTrechos, type TrechoAgendamento } from '@/utils/financeiro/agendamento';

export type Passo = 'questionario' | 'lembrete' | 'contrato' | 'enviar' | 'confirmar' | 'avaliacao';

export interface Pendencia {
  passo: Passo;
  texto: string;
  leg?: TrechoAgendamento;
}

export const LEMBRETE_DIAS = 2;
export const CONFIRMAR_HORAS = 48;
export const AVALIACAO_DIAS = 7;

const HORA = 3600 * 1000;
const DIA = 24 * HORA;

export interface TrechoDoAgendamento {
  leg: TrechoAgendamento;
  data: string;
  hora: string;
}

export function trechosDoAgendamento(a: Agendamento): TrechoDoAgendamento[] {
  const lista: TrechoDoAgendamento[] = [{ leg: temVariosTrechos(a) ? 'ida' : undefined, data: a.data, hora: a.hora }];
  a.trechos_extras?.forEach((t, i) => lista.push({ leg: `extra-${i}`, data: t.data, hora: t.hora }));
  diasTour(a).forEach((t, i) => { if (t.data) lista.push({ leg: `tour-${i}`, data: t.data, hora: t.hora }); });
  if (a.ida_e_volta && a.data_volta) lista.push({ leg: 'volta', data: a.data_volta, hora: a.hora_volta ?? '' });
  return lista;
}

export function chaveTrecho(leg: TrechoAgendamento) {
  return leg ?? 'principal';
}

function momento(data: string, hora?: string) {
  return new Date(`${data}T${hora || '00:00'}:00`).getTime();
}

export function confirmado(a: Agendamento, leg: TrechoAgendamento) {
  return !!a.confirmacoes?.[chaveTrecho(leg)];
}

export function pendencias(a: Agendamento, agora = Date.now()): Pendencia[] {
  if (a.status === 'cancelado') return [];
  const trechos = trechosDoAgendamento(a);
  const ultimo = trechos.reduce((m, t) => Math.max(m, momento(t.data, t.hora || '23:59')), 0);
  const ultimoDia = trechos.reduce((m, t) => (t.data > m ? t.data : m), '');
  const lista: Pendencia[] = [];
  const ativo = a.status === 'agendado' || a.status === 'confirmado';

  if (ativo && ultimo > agora) {
    if (!a.questionario_enviado) {
      lista.push({ passo: 'questionario', texto: 'Enviar questionário' });
    } else if (!a.questionario_respondido) {
      const base = a.lembrete_questionario_em ?? a.questionario_enviado_em ?? a.created_at;
      if (!base || agora - new Date(base).getTime() >= LEMBRETE_DIAS * DIA) {
        lista.push({ passo: 'lembrete', texto: 'Lembrar o cliente do questionário' });
      }
    } else if (!a.questionario_edicao_habilitada) {
      if (!a.contrato_assinado) lista.push({ passo: 'contrato', texto: 'Conferir e assinar o contrato' });
      else if (!a.contrato_enviado_em) lista.push({ passo: 'enviar', texto: 'Enviar contrato e voucher' });
    }
    for (const t of trechos) {
      const falta = momento(t.data, t.hora) - agora;
      if (falta > 0 && falta <= CONFIRMAR_HORAS * HORA && !confirmado(a, t.leg)) {
        lista.push({ passo: 'confirmar', texto: 'Confirmar com o cliente', leg: t.leg });
      }
    }
  }

  if (ultimoDia && !a.avaliacao_pedida) {
    const depois = momento(ultimoDia) + DIA;
    if (agora >= depois && agora < depois + AVALIACAO_DIAS * DIA) lista.push({ passo: 'avaliacao', texto: 'Pedir avaliação' });
  }
  return lista;
}

export function pendenciasDoCard(a: Agendamento, leg: TrechoAgendamento, agora = Date.now()): Pendencia[] {
  const principal = !leg || leg === 'ida';
  return pendencias(a, agora).filter(p => (p.passo === 'confirmar' ? p.leg === leg : principal));
}

export function aguardandoCliente(a: Agendamento) {
  if (a.status !== 'agendado' && a.status !== 'confirmado') return false;
  return (!!a.questionario_enviado && !a.questionario_respondido) || !!a.questionario_edicao_habilitada;
}
