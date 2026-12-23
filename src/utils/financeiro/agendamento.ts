import type { Agendamento, AgendamentoCityTour, Lead, LeadVoo, TipoAgendamento, TrechoExtra } from '@/integrations/firebase/types';

export type LayoutAgendamento = 'transfer' | 'passeio' | 'outro';

export const TIPOS_AGENDAMENTO: TipoAgendamento[] = ['transfer', 'passeio', 'outro'];

export const ROTEIROS = ['Gramado', 'Canela', 'Gramado + Canela', 'Vale dos Vinhedos'];

export function layoutTipo(tipo: string): LayoutAgendamento {
  if (tipo === 'transfer' || tipo === 'transfer_poa' || tipo === 'transfer_caxias') return 'transfer';
  if (tipo === 'passeio' || tipo === 'fretamento') return 'passeio';
  return 'outro';
}

export function isTransfer(tipo: string) {
  return layoutTipo(tipo) === 'transfer';
}

export function labelRota(tipo: string) {
  const layout = layoutTipo(tipo);
  return layout === 'transfer' ? 'Rota' : layout === 'passeio' ? 'Roteiro' : 'Descrição';
}

export function labelOrigem(tipo: string) {
  return layoutTipo(tipo) === 'passeio' ? 'Embarque' : 'Local';
}

export function montarRota(origem?: string, destino?: string) {
  return [origem, destino].map(s => s?.trim()).filter(Boolean).join(' → ');
}

export const EU = 'eu';

export type TrechoAgendamento = 'ida' | 'volta' | `tour-${number}` | `extra-${number}` | undefined;

export function diasTour(a: Partial<Agendamento>): AgendamentoCityTour[] {
  if (a.city_tours) return a.city_tours;
  return a.city_tour ? [{ ...a.city_tour, motoristas: a.motoristas_tour }] : [];
}

export function indiceTour(trecho: TrechoAgendamento) {
  return trecho?.startsWith('tour-') ? Number(trecho.slice(5)) : -1;
}

export function diaTour(a: Partial<Agendamento>, trecho: TrechoAgendamento): AgendamentoCityTour | undefined {
  const i = indiceTour(trecho);
  return i >= 0 ? diasTour(a)[i] : undefined;
}

export function diasDoServico(a: Partial<Agendamento>): AgendamentoCityTour[] {
  const layout = layoutTipo(a.tipo ?? '');
  if (layout === 'transfer') return diasTour(a);
  if (layout !== 'passeio') return [];
  const principal: AgendamentoCityTour = {
    data: a.data ?? '', hora: a.hora ?? '', hora_fim: a.hora_fim, embarque: a.origem, roteiro: a.destino,
    valor: a.city_tours?.length ? valorTransfer(a) : undefined, motoristas: motoristasDoTrecho(a),
  };
  return [principal, ...diasTour(a)];
}

export function trechoDoDia(a: Partial<Agendamento>, i: number): TrechoAgendamento {
  if (layoutTipo(a.tipo ?? '') === 'transfer') return `tour-${i}`;
  if (i === 0) return temVariosTrechos(a) ? 'ida' : undefined;
  return `tour-${i - 1}`;
}

export function diaDoTrecho(a: Partial<Agendamento>, trecho: TrechoAgendamento): number {
  const i = indiceTour(trecho);
  if (layoutTipo(a.tipo ?? '') === 'transfer') return i;
  return i >= 0 ? i + 1 : 0;
}

export function valorDosTours(a: Partial<Agendamento>): number | undefined {
  const valores = diasTour(a).map(d => d.valor).filter((v): v is number => v !== undefined);
  return valores.length ? valores.reduce((s, v) => s + v, 0) : undefined;
}

export function trechoExtra(a: Partial<Agendamento>, trecho: TrechoAgendamento): TrechoExtra | undefined {
  return trecho?.startsWith('extra-') ? a.trechos_extras?.[Number(trecho.slice(6))] : undefined;
}

export function extraComoTransfer(a: Agendamento, t: TrechoExtra): Agendamento {
  return {
    ...a, tipo: 'transfer', data: t.data, hora: t.hora, hora_fim: undefined, origem: t.origem,
    destino: montarRota(t.origem, t.destino), ida_e_volta: false, direcao: undefined, voo_ida: undefined, voo_volta: undefined,
    ida_aeroporto: undefined, volta_aeroporto: undefined,
  };
}

export function temVariosTrechos(a: Partial<Agendamento>) {
  return !!a.ida_e_volta || diasTour(a).length > 0 || !!a.trechos_extras?.length;
}

export function motoristasDoTrecho(a: Partial<Agendamento>, trecho?: TrechoAgendamento): string[] {
  const lista = trecho?.startsWith('extra-')
    ? trechoExtra(a, trecho)?.motoristas ?? []
    : trecho?.startsWith('tour-')
    ? diaTour(a, trecho)?.motoristas ?? []
    : trecho === 'volta'
    ? a.motoristas_volta ?? (a.motorista_volta_id ? [a.motorista_volta_id] : [])
    : a.motoristas_ida ?? (a.motorista_id ? [a.motorista_id] : []);
  return lista.length ? lista : [EU];
}

export const ANTECEDENCIA_VOO_MIN = 4 * 60 + 40;

export function horaSaidaParaVoo(horarioVoo: string): string {
  const [h, m] = horarioVoo.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const total = (((h * 60 + m - ANTECEDENCIA_VOO_MIN) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function valorTransfer(a: Partial<Agendamento>): number | undefined {
  if (a.valorCombinado === undefined) return undefined;
  return a.valorCombinado - (valorDosTours(a) ?? 0);
}

export function formatarRota(rota?: string) {
  return rota?.replace(/\s*(?:->|>)\s*/g, ' → ');
}

export function separarRota(rota?: string, origem?: string): [string, string] {
  rota = formatarRota(rota);
  if (!rota) return [origem ?? '', ''];
  if (origem && rota === origem) return [origem, ''];
  if (origem && rota.startsWith(`${origem} → `)) return [origem, rota.slice(origem.length + 3)];
  const i = rota.indexOf('→');
  if (i >= 0) return [rota.slice(0, i).trim(), rota.slice(i + 1).trim()];
  return [origem ?? '', rota];
}

export function formatarVoo(voo?: LeadVoo) {
  if (!voo) return '';
  return [voo.companhia, voo.numero, voo.horario].filter(Boolean).join(' · ');
}

export function formatarPassageiros(adultos?: number, criancas?: number) {
  const partes: string[] = [];
  if (adultos) partes.push(`${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`);
  if (criancas) partes.push(`${criancas} ${criancas === 1 ? 'criança' : 'crianças'}`);
  return partes.join(', ');
}

export function leadParaAgendamento(lead: Lead): Partial<Agendamento> {
  const base: Partial<Agendamento> = {
    clienteNome: lead.nome,
    clienteTelefone: lead.telefone,
    adultos: lead.adultos || undefined,
    criancas: lead.criancas || undefined,
    observacao: [
      lead.idades_criancas ? `Idade das crianças: ${lead.idades_criancas}` : '',
      lead.mensagem ?? '',
    ].filter(Boolean).join(' · ') || undefined,
  };

  const tour = lead.city_tour;
  const dataTour = tour?.data ?? lead.data_desejada;

  if (lead.transfer) {
    const t = lead.transfer;
    return {
      ...base,
      tipo: 'transfer',
      data: t.data ?? lead.data_desejada,
      hora: t.hora,
      origem: t.origem,
      destino: montarRota(t.origem, t.destino) || undefined,
      ida_e_volta: t.ida_volta,
      data_volta: t.data_volta,
      voo_ida: lead.voo_ida,
      voo_volta: lead.voo_volta?.horario || !t.hora_volta ? lead.voo_volta : { ...lead.voo_volta, horario: t.hora_volta },
      city_tours: tour && dataTour ? [{ data: dataTour, hora: '', embarque: tour.embarque, roteiro: tour.roteiro }] : undefined,
    };
  }

  if (tour) {
    return { ...base, tipo: 'passeio', data: dataTour, origem: tour.embarque, destino: tour.roteiro };
  }

  const passeio = lead.servico === 'city_tour' || lead.servico === 'passeio' || lead.servico === 'vinicola';
  return { ...base, tipo: passeio ? 'passeio' : 'transfer', data: lead.data_desejada, destino: lead.destino };
}
