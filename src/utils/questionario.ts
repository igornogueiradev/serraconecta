import type { Agendamento, HotelCidade, LeadVoo, QuestionarioResposta } from '@/integrations/firebase/types';
import { formatarRota, horaSaidaParaVoo, isTransfer, montarRota, separarRota } from '@/utils/financeiro/agendamento';

type DadosViagem = Partial<Pick<QuestionarioResposta, 'hotel' | 'hoteis' | 'ponto_embarque'
  | 'num_voo' | 'num_voo_ida' | 'num_voo_volta' | 'horario_voo' | 'horario_voo_ida' | 'horario_voo_volta'
  | 'voo_pendente' | 'voo_ida_pendente' | 'voo_volta_pendente'>>;

export function chaveLugar(s = '') {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function ehAeroporto(lugar?: string) {
  return /aeroporto|\bpoa\b|\bcxj\b/.test(chaveLugar(lugar));
}

function ehEndereco(lugar: string) {
  return /\b(hotel|pousada|resort|hostel|airbnb|rua|av|avenida)\b/.test(chaveLugar(lugar));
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
}

export function etapasViagem(a: Agendamento): EtapaViagem[] {
  if (!isTransfer(a.tipo)) return [];
  const [origem, destino] = separarRota(a.destino, a.origem);
  const chegada = a.ida_e_volta ? ehAeroporto(origem) || !ehAeroporto(destino) : a.direcao === 'in';
  const partida = !a.ida_e_volta && a.direcao === 'out';
  const etapas: EtapaViagem[] = [{
    titulo: chegada ? 'Chegada' : partida ? 'Partida' : a.ida_e_volta ? 'Ida' : 'Transfer',
    emoji: chegada ? '🛬' : partida ? '🛫' : '🚗',
    data: a.data, hora: a.hora, rotulo: 'Rota', origem, destino, texto: formatarRota(a.destino) ?? '',
  }];
  a.trechos_extras?.forEach(t => etapas.push({
    titulo: 'Transfer', emoji: '🚗', data: t.data, hora: t.hora, rotulo: 'Rota',
    origem: t.origem, destino: t.destino, texto: montarRota(t.origem, t.destino),
  }));
  if (a.city_tour) {
    const t = a.city_tour;
    etapas.push({
      titulo: 'City Tour', emoji: '🗺️', data: t.data, hora: t.hora, hora_fim: t.hora_fim,
      rotulo: 'Roteiro', texto: t.roteiro ?? '', embarque: t.embarque,
    });
  }
  if (a.ida_e_volta && a.data_volta) {
    const [o, d] = separarRota(a.destino_volta, a.origem_volta);
    etapas.push({
      titulo: 'Volta', emoji: '🛫', data: a.data_volta, hora: a.hora_volta ?? '', rotulo: 'Rota',
      origem: o, destino: d, texto: formatarRota(a.destino_volta) ?? '',
    });
  }
  return etapas.sort((x, y) => (x.data + (x.hora || '99')).localeCompare(y.data + (y.hora || '99')));
}

export function cidadesHospedagem(a: Agendamento): string[] {
  const trechos = etapasViagem(a).filter(e => e.rotulo === 'Rota');
  const lugares = new Map<string, string>();
  trechos.forEach(t => [t.origem, t.destino].forEach(l => {
    const k = chaveLugar(l);
    if (!k || ehAeroporto(k)) return;
    const nome = l!.trim();
    const acentuado = nome.normalize('NFD').length > nome.length;
    if (!lugares.has(k) || acentuado) lugares.set(k, nome);
  }));
  const partida = chaveLugar(trechos[0]?.origem);
  if (a.ida_e_volta && lugares.size > 1) lugares.delete(partida);
  return [...lugares.values()];
}

export function cidadeDoTour(a: Agendamento): string | undefined {
  if (!a.city_tour) return undefined;
  const cidades = cidadesHospedagem(a);
  const etapas = etapasViagem(a);
  const i = etapas.findIndex(e => e.rotulo === 'Roteiro');
  const anterior = etapas.slice(0, i).reverse().find(e => e.destino)?.destino;
  const seguinte = etapas.slice(i + 1).find(e => e.origem)?.origem;
  return [anterior, seguinte].map(l => cidades.find(c => chaveLugar(c) === chaveLugar(l))).find(Boolean);
}

export function buscarHotel(hoteis: HotelCidade[] | undefined, cidade?: string) {
  return hoteis?.find(h => chaveLugar(h.cidade) === chaveLugar(cidade))?.hotel.trim() || undefined;
}

export function hoteisIniciais(a: Agendamento, r: DadosViagem | null): HotelCidade[] {
  const cidades = cidadesHospedagem(a);
  const doTour = cidadeDoTour(a);
  const embarqueTour = a.city_tour?.embarque?.trim();
  const origem = chaveLugar(separarRota(a.destino, a.origem)[0]);
  return cidades.map(cidade => {
    let hotel = buscarHotel(r?.hoteis, cidade) ?? '';
    if (!hotel && r && !r.hoteis) {
      if (cidade === cidades[cidades.length - 1]) hotel = r.hotel ?? '';
      if (!hotel && !a.ida_e_volta && chaveLugar(cidade) === origem) hotel = r.ponto_embarque ?? '';
    }
    if (chaveLugar(hotel) === chaveLugar(cidade)) hotel = '';
    if (!hotel && !r && ehEndereco(cidade)) hotel = cidade;
    if (!hotel && !r && cidade === doTour && embarqueTour && ehEndereco(embarqueTour)) hotel = embarqueTour;
    return { cidade, hotel };
  });
}

export function hospedagens(r?: DadosViagem | null): string[] {
  const porCidade = (r?.hoteis ?? []).filter(h => h.hotel.trim());
  if (porCidade.length) return porCidade.map(h => (h.hotel === h.cidade ? h.hotel : `${h.cidade}: ${h.hotel}`));
  return r?.hotel ? [r.hotel] : [];
}

export function locaisDoTrecho(r: DadosViagem | null | undefined, origem?: string, destino?: string) {
  if (!r?.hoteis?.length) return { embarque: r?.ponto_embarque || undefined, hotel: r?.hotel || undefined };
  return { embarque: buscarHotel(r.hoteis, origem), hotel: buscarHotel(r.hoteis, destino) };
}

export function vooInformado(a: Agendamento, r: DadosViagem | null | undefined, volta = false): LeadVoo {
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
  const [origem, destino] = separarRota(a.destino, a.origem);
  if (!volta && a.direcao !== 'out' && (a.direcao === 'in' || ehAeroporto(origem) || !ehAeroporto(destino))) return null;
  const atual = volta ? a.hora_volta : a.hora;
  const voo = vooInformado(a, r, volta).horario;
  const sugerida = saidaAposVoo(atual, voo);
  return sugerida ? { campo: volta ? 'hora_volta' : 'hora', atual: atual!, voo: voo!, sugerida } : null;
}

export function comSaidaAjustada(a: Agendamento, r: DadosViagem | null | undefined): Agendamento {
  const s = saidaIncompativel(a, r);
  return s ? { ...a, [s.campo]: s.sugerida } : a;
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
    if (r.ponto_embarque) linhas.push(['Embarque', r.ponto_embarque]);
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
