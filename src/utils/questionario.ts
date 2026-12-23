import type { Agendamento, HotelCidade, LeadVoo, QuestionarioResposta, RespostaDia } from '@/integrations/firebase/types';
import { diasDoServico, formatarRota, horaSaidaParaVoo, isTransfer, layoutTipo, montarRota, separarRota, trechoDoDia, type TrechoAgendamento } from '@/utils/financeiro/agendamento';

type DadosViagem = Partial<Pick<QuestionarioResposta, 'hotel' | 'hoteis' | 'ponto_embarque'
  | 'num_voo' | 'num_voo_ida' | 'num_voo_volta' | 'horario_voo' | 'horario_voo_ida' | 'horario_voo_volta'
  | 'voo_pendente' | 'voo_ida_pendente' | 'voo_volta_pendente'>>;

export function chaveLugar(s = '') {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function ehAeroporto(lugar?: string) {
  const k = chaveLugar(lugar);
  return /aeroporto/.test(k) || (/\bpoa\b|\bcxj\b/.test(k) && !ehEndereco(k));
}

export function ehEndereco(lugar: string) {
  return /\b(hotel|pousada|resort|hostel|airbnb|rua|av|avenida)\b/.test(chaveLugar(lugar));
}

export function sugereAeroporto(origem: string, destino: string) {
  const pontas = [origem, destino].map(p => p.trim());
  return pontas.some(p => !p || ehAeroporto(p) || (/porto alegre|caxias/.test(chaveLugar(p)) && !ehEndereco(p)));
}

export function nomeAeroporto(lugar: string) {
  return /caxias/.test(chaveLugar(lugar)) ? 'Aeroporto Caxias do Sul' : 'Aeroporto POA';
}

export type PontaAeroporto = 'origem' | 'destino' | null;

export function pontaAeroporto(a: Partial<Agendamento>, volta = false): PontaAeroporto {
  const marcado = volta ? a.volta_aeroporto : a.ida_aeroporto;
  if (marcado === false) return null;
  const [origem, destino] = volta ? separarRota(a.destino_volta, a.origem_volta) : separarRota(a.destino, a.origem);
  if (ehAeroporto(origem)) return 'origem';
  if (ehAeroporto(destino)) return 'destino';
  const voo = volta ? a.voo_volta : a.voo_ida;
  if (!marcado && !voo?.numero && !voo?.horario) return null;
  return volta || (!a.ida_e_volta && a.direcao === 'out') ? 'destino' : 'origem';
}

export interface EtapaViagem {
  titulo: string;
  emoji: string;
  data: string;
  hora: string;
  hora_fim?: string;
  rotulo: 'Rota' | 'Roteiro';
  origem?: string;
  destino?: string;
  texto: string;
  embarque?: string;
  aeroportoOrigem?: boolean;
  aeroportoDestino?: boolean;
  leg: TrechoAgendamento;
  dia?: number;
}

function etapasTour(a: Agendamento): EtapaViagem[] {
  return diasDoServico(a).map((t, dia) => ({
    titulo: layoutTipo(a.tipo) === 'passeio' ? 'Passeio' : 'City Tour', emoji: '🗺️', data: t.data, hora: t.hora, hora_fim: t.hora_fim,
    rotulo: 'Roteiro', texto: t.roteiro ?? '', embarque: t.embarque, leg: trechoDoDia(a, dia), dia,
  }));
}

export function etapasViagem(a: Agendamento): EtapaViagem[] {
  if (layoutTipo(a.tipo) === 'passeio') return etapasTour(a);
  if (!isTransfer(a.tipo)) return [];
  const [origem, destino] = separarRota(a.destino, a.origem);
  const pontaIda = pontaAeroporto(a);
  const pontaVolta = pontaAeroporto(a, true);
  const semVooIda = a.ida_aeroporto === false;
  const chegada = a.ida_e_volta ? !semVooIda && pontaIda !== 'destino' : a.direcao === 'in';
  const partida = !a.ida_e_volta && a.direcao === 'out';
  const etapas: EtapaViagem[] = [{
    titulo: chegada ? 'Chegada' : partida ? 'Partida' : a.ida_e_volta ? 'Ida' : 'Transfer',
    emoji: semVooIda ? '🚗' : chegada ? '🛬' : partida ? '🛫' : '🚗',
    data: a.data, hora: a.hora, rotulo: 'Rota', origem, destino, texto: formatarRota(a.destino) ?? '',
    aeroportoOrigem: pontaIda === 'origem', aeroportoDestino: pontaIda === 'destino', leg: 'ida',
  }];
  a.trechos_extras?.forEach((t, i) => etapas.push({
    titulo: 'Transfer', emoji: '🚗', data: t.data, hora: t.hora, rotulo: 'Rota',
    origem: t.origem, destino: t.destino, texto: montarRota(t.origem, t.destino),
    aeroportoOrigem: ehAeroporto(t.origem), aeroportoDestino: ehAeroporto(t.destino), leg: `extra-${i}`,
  }));
  etapas.push(...etapasTour(a));
  if (a.ida_e_volta && a.data_volta) {
    const [o, d] = separarRota(a.destino_volta, a.origem_volta);
    etapas.push({
      titulo: 'Volta', emoji: a.volta_aeroporto === false ? '🚗' : '🛫', data: a.data_volta, hora: a.hora_volta ?? '', rotulo: 'Rota',
      origem: o, destino: d, texto: formatarRota(a.destino_volta) ?? '',
      aeroportoOrigem: pontaVolta === 'origem', aeroportoDestino: pontaVolta === 'destino', leg: 'volta',
    });
  }
  return etapas.sort((x, y) => (x.data + (x.hora || '99')).localeCompare(y.data + (y.hora || '99')));
}

export function cidadesHospedagem(a: Agendamento): string[] {
  const trechos = etapasViagem(a).filter(e => e.rotulo === 'Rota');
  const lugares = new Map<string, string>();
  trechos.forEach(t => [t.aeroportoOrigem ? '' : t.origem, t.aeroportoDestino ? '' : t.destino].forEach(l => {
    const k = chaveLugar(l);
    if (!k) return;
    const nome = l!.trim();
    const acentuado = nome.normalize('NFD').length > nome.length;
    if (!lugares.has(k) || acentuado) lugares.set(k, nome);
  }));
  return [...lugares.values()];
}

export function cidadeDoTour(a: Agendamento, dia = 0): string | undefined {
  if (!isTransfer(a.tipo)) return undefined;
  const cidades = cidadesHospedagem(a);
  const etapas = etapasViagem(a);
  const i = etapas.findIndex(e => e.rotulo === 'Roteiro' && e.dia === dia);
  if (i < 0) return undefined;
  const anterior = etapas.slice(0, i).reverse().find(e => e.destino)?.destino;
  const seguinte = etapas.slice(i + 1).find(e => e.origem)?.origem;
  return [anterior, seguinte].map(l => cidades.find(c => chaveLugar(c) === chaveLugar(l))).find(Boolean);
}

export function buscarHotel(hoteis: HotelCidade[] | undefined, cidade?: string) {
  return hoteis?.find(h => chaveLugar(h.cidade) === chaveLugar(cidade))?.hotel.trim() || undefined;
}

export function hoteisIniciais(a: Agendamento, r: DadosViagem | null): HotelCidade[] {
  const cidades = cidadesHospedagem(a);
  const tours = diasDoServico(a).map((t, dia) => ({ cidade: cidadeDoTour(a, dia), embarque: t.embarque?.trim() }));
  const origem = chaveLugar(separarRota(a.destino, a.origem)[0]);
  return cidades.map(cidade => {
    let hotel = buscarHotel(r?.hoteis, cidade) ?? '';
    if (!hotel && r && !r.hoteis) {
      if (cidade === cidades[cidades.length - 1]) hotel = r.hotel ?? '';
      if (!hotel && !a.ida_e_volta && chaveLugar(cidade) === origem) hotel = r.ponto_embarque ?? '';
    }
    if (chaveLugar(hotel) === chaveLugar(cidade) && !ehEndereco(cidade)) hotel = '';
    if (!hotel && !r && ehEndereco(cidade)) hotel = cidade;
    if (!hotel && !r) hotel = tours.find(t => t.cidade === cidade && t.embarque && ehEndereco(t.embarque))?.embarque ?? '';
    return { cidade, hotel };
  });
}

export function hospedagens(r?: DadosViagem | null): string[] {
  const porCidade = (r?.hoteis ?? []).filter(h => h.hotel.trim());
  if (porCidade.length) return porCidade.map(h => (h.hotel === h.cidade ? h.hotel : `${h.cidade}: ${h.hotel}`));
  return r?.hotel ? [r.hotel] : [];
}

export function rotuloHotel(cidade: string) {
  return ehEndereco(cidade) ? `Confirme o endereço: ${cidade}` : `Hotel ou endereço em ${cidade}`;
}

export function locaisDoTrecho(a: Agendamento, r: DadosViagem | null | undefined, volta = false) {
  if (!r?.hoteis?.length) return { embarque: r?.ponto_embarque || undefined, hotel: r?.hotel || undefined };
  const [origem, destino] = volta ? separarRota(a.destino_volta, a.origem_volta) : separarRota(a.destino, a.origem);
  const ponta = pontaAeroporto(a, volta);
  return {
    embarque: ponta === 'origem' ? undefined : buscarHotel(r.hoteis, origem),
    hotel: ponta === 'destino' ? undefined : buscarHotel(r.hoteis, destino),
  };
}

export function vooInformado(a: Agendamento, r: DadosViagem | null | undefined, volta = false): LeadVoo {
  if ((volta ? a.volta_aeroporto : a.ida_aeroporto) === false) return {};
  const base = volta ? a.voo_volta : a.voo_ida;
  const numero = a.ida_e_volta ? (volta ? r?.num_voo_volta : r?.num_voo_ida) : r?.num_voo;
  const horario = a.ida_e_volta ? (volta ? r?.horario_voo_volta : r?.horario_voo_ida) : r?.horario_voo;
  return {
    companhia: base?.companhia,
    numero: numero || base?.numero,
    horario: horario || base?.horario,
  };
}

export interface SaidaIncompativel {
  campo: 'hora' | 'hora_volta';
  atual: string;
  voo: string;
  sugerida: string;
}

export function saidaAposVoo(saida?: string, voo?: string): string | undefined {
  if (!saida || !voo || saida < voo) return undefined;
  const sugerida = horaSaidaParaVoo(voo);
  return sugerida && sugerida < voo ? sugerida : undefined;
}

export function saidaIncompativel(a: Agendamento, r: DadosViagem | null | undefined): SaidaIncompativel | null {
  if (!isTransfer(a.tipo)) return null;
  const volta = !!a.ida_e_volta;
  if (!volta && (a.direcao === 'in' || (a.direcao !== 'out' && pontaAeroporto(a) !== 'destino'))) return null;
  const atual = volta ? a.hora_volta : a.hora;
  const voo = vooInformado(a, r, volta).horario;
  const sugerida = saidaAposVoo(atual, voo);
  return sugerida ? { campo: volta ? 'hora_volta' : 'hora', atual: atual!, voo: voo!, sugerida } : null;
}

export function comSaidaAjustada(a: Agendamento, r: DadosViagem | null | undefined): Agendamento {
  const s = saidaIncompativel(a, r);
  return s ? { ...a, [s.campo]: s.sugerida } : a;
}

export function respostaDoDia(a: Agendamento, r: Partial<QuestionarioResposta> | null | undefined, dia: number): RespostaDia {
  if (!r) return {};
  if (r.dias_tour) return r.dias_tour[dia] ?? {};
  if (dia !== 0) return {};
  return layoutTipo(a.tipo) === 'passeio'
    ? { embarque: r.ponto_embarque || undefined, roteiro: r.roteiro || undefined }
    : { embarque: r.embarque_tour || undefined, roteiro: r.roteiro || undefined };
}

function diaMes(data: string) {
  const [, m, d] = data.split('-');
  return `${d}/${m}`;
}

export function linhasTour(a: Agendamento, r: QuestionarioResposta): [string, string][] {
  const dias = diasDoServico(a);
  const passeio = layoutTipo(a.tipo) === 'passeio';
  if (dias.length <= 1) {
    const d = respostaDoDia(a, r, 0);
    const linhas: [string, string][] = [];
    if (d.roteiro) linhas.push(['Roteiro', d.roteiro]);
    if (d.embarque && !passeio) linhas.push(['Embarque do tour', d.embarque]);
    if (!dias.length && r.roteiro && !d.roteiro) linhas.push(['Roteiro', r.roteiro]);
    return linhas;
  }
  return dias.flatMap((t, i): [string, string][] => {
    const d = respostaDoDia(a, r, i);
    const texto = [d.embarque ? `embarque: ${d.embarque}` : '', d.roteiro ? `roteiro: ${d.roteiro}` : ''].filter(Boolean).join(' · ');
    return texto ? [[`${passeio ? 'Passeio' : 'Tour'} ${diaMes(t.data)}`, texto]] : [];
  });
}

export function linhasViagem(a: Agendamento, r: QuestionarioResposta): [string, string][] {
  const linhas: [string, string][] = hospedagens(r).map(h => ['Hotel', h]);
  const voo = (rotulo: string, numero?: string, horario?: string, pendente?: boolean) => {
    const texto = [numero, horario ? `às ${horario}` : ''].filter(Boolean).join(' ');
    if (texto) linhas.push([rotulo, texto]);
    else if (pendente) linhas.push([rotulo, 'Ainda não definido']);
  };
  if (a.ida_e_volta) {
    voo('Voo chegada', r.num_voo_ida, r.horario_voo_ida, r.voo_ida_pendente);
    voo('Voo volta', r.num_voo_volta, r.horario_voo_volta, r.voo_volta_pendente);
  } else {
    voo('Voo', r.num_voo, r.horario_voo, r.voo_pendente);
    if (r.ponto_embarque && diasDoServico(a).length <= 1) linhas.push(['Embarque', r.ponto_embarque]);
  }
  return linhas;
}

export function formatarIdades(idades?: number[]) {
  if (!idades?.length) return '';
  const textos = idades.map(i => (i === 0 ? 'menos de 1 ano' : i === 1 ? '1 ano' : `${i} anos`));
  return textos.length > 1 ? `${textos.slice(0, -1).join(', ')} e ${textos[textos.length - 1]}` : textos[0];
}

export function equipamentosSugeridos(idades: number[] = []) {
  return {
    cadeirinha: idades.filter(i => i < 4).length,
    elevacao: idades.filter(i => i >= 4 && i <= 7).length,
  };
}

export const ATENCOES = {
  cadeira_rodas: 'Cadeira de rodas',
  carrinho: 'Carrinho de bebê',
  volumoso: 'Outro item volumoso',
  locomocao: 'Dificuldade de locomoção',
} as const;
export type Atencao = keyof typeof ATENCOES;

export function atencoesIniciais(r: QuestionarioResposta): { atencao: Atencao[]; atencao_detalhe: string } {
  if (r.atencao) return { atencao: r.atencao as Atencao[], atencao_detalhe: r.atencao_detalhe ?? '' };
  const atencao: Atencao[] = [];
  if (r.item_volumoso) atencao.push('volumoso');
  if (r.mobilidade_reduzida) atencao.push('locomocao');
  return {
    atencao,
    atencao_detalhe: [r.item_volumoso && r.item_volumoso_desc, r.mobilidade_reduzida && r.mobilidade_reduzida_desc].filter(Boolean).join(' · '),
  };
}

export function camposAtencao(atencao: Atencao[], detalheBruto: string) {
  const detalhe = atencao.length ? detalheBruto.trim() : '';
  const itens = (['cadeira_rodas', 'carrinho', 'volumoso'] as Atencao[]).filter(i => atencao.includes(i));
  const locomocao = atencao.includes('locomocao');
  const detalheNoItem = !!itens.length && (itens.includes('volumoso') || !locomocao);
  return {
    atencao,
    atencao_detalhe: detalhe,
    item_volumoso: !!itens.length,
    item_volumoso_desc: [...itens.map(i => ATENCOES[i]), detalheNoItem ? detalhe : ''].filter(Boolean).join(' · '),
    mobilidade_reduzida: locomocao,
    mobilidade_reduzida_desc: locomocao && !detalheNoItem ? detalhe : '',
  };
}
