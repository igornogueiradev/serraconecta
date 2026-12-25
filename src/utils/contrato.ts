import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { Agendamento, ContratoTermos, LeadVoo, QuestionarioResposta } from '@/integrations/firebase/types';
import { formatarMoeda } from '@/utils/financeiro/formatters';
import { diasDoServico, formatarRota, horaSaidaParaVoo, isTransfer, layoutTipo, montarRota, separarRota, valorDosTours, valorTransfer } from '@/utils/financeiro/agendamento';
import { formatarCPF } from '@/utils/cpf';
import { cidadesHospedagem, buscarHotel, equipamentosSugeridos, chaveLugar, comSaidaAjustada, etapasViagem, hospedagens, locaisDoTrecho, respostaDoDia, saidaIncompativel, vooInformado } from '@/utils/questionario';

export const CONTRATADA = {
  razao_social: 'Thayná Dantas de Araújo – ME',
  nome_fantasia: 'Meu Executivo Gramado',
  cnpj: '48.552.357/0001-09',
  endereco: 'Rua Piauí, nº 116, Bairro Dutra, Gramado/RS',
  instagram: '@meuexecutivogramado',
  whatsapp: '(54) 99243-6396',
};

export const TERMOS_PADRAO: ContratoTermos = {
  entrada_pct: 30,
  hora_extra_tour: 60,
  espera_transfer: 50,
};

export function termosDoAgendamento(a: Partial<Agendamento>): ContratoTermos {
  return { ...TERMOS_PADRAO, ...a.contrato_termos };
}

export function entradaDoContrato(a: Partial<Agendamento>) {
  const total = a.valorCombinado ?? 0;
  const combinada = !!total && a.entrada_combinada !== undefined;
  const valor = combinada ? a.entrada_combinada! : Math.round(total * termosDoAgendamento(a).entrada_pct) / 100;
  return { combinada, valor, saldo: total - valor };
}

export function contratoAplicavel(a: Partial<Agendamento>) {
  return !!a.tipo;
}

const UNIDADES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
  'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ate999(n: number): string {
  if (n === 100) return 'cem';
  const partes: string[] = [];
  const c = Math.floor(n / 100);
  const r = n % 100;
  if (c) partes.push(CENTENAS[c]);
  if (r) {
    if (r < 20) partes.push(UNIDADES[r]);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
    }
  }
  return partes.join(' e ');
}

export function porExtenso(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zero';
  const milhares = Math.floor(n / 1000);
  const resto = n % 1000;
  let texto = milhares ? (milhares === 1 ? 'mil' : `${ate999(milhares)} mil`) : '';
  if (resto) texto += (texto ? (resto < 100 || resto % 100 === 0 ? ' e ' : ' ') : '') + ate999(resto);
  return texto;
}

export function reaisPorExtenso(valor: number): string {
  const inteiro = Math.floor(valor);
  const centavos = Math.round((valor - inteiro) * 100);
  let texto = `${porExtenso(inteiro)} ${inteiro === 1 ? 'real' : 'reais'}`;
  if (centavos) texto += ` e ${porExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`;
  return texto;
}

function moedaComExtenso(valor: number) {
  return `${formatarMoeda(valor)} (${reaisPorExtenso(valor)})`;
}

function pct(n: number) {
  return `${n}% (${porExtenso(n)} por cento)`;
}

function dataBR(data: string) {
  const [y, m, d] = data.split('-');
  return `${d}/${m}/${y}`;
}

export type BlocoContrato =
  | { tipo: 'p'; texto: string }
  | { tipo: 'sub'; texto: string }
  | { tipo: 'item'; rotulo: string; valor: string };

export interface ClausulaContrato {
  titulo: string;
  blocos: BlocoContrato[];
}

export interface ContratoDoc {
  codigo: string;
  contratada: string;
  contratante: string;
  clausulas: ClausulaContrato[];
  fechamento: string;
  localData: string;
  assinaturaContratada?: string;
  cliente: { nome: string; cpf: string; telefone: string };
  aceite?: string;
  assinaturaCliente?: string;
  versao?: number;
}

export const VERSAO_CONTRATO = 4;

const PRAZO_RESTITUICAO = 'em até 7 (sete) dias úteis contados da data da solicitação de cancelamento, preferencialmente via PIX para a conta indicada pelo CONTRATANTE';
const POR_INICIATIVA_DA_CONTRATADA = 'Caso o serviço seja cancelado por iniciativa da CONTRATADA, o valor antecipadamente pago será integralmente restituído ao CONTRATANTE no mesmo prazo de até 7 (sete) dias úteis, salvo se as partes acordarem a remarcação.';

function restituicao(versao: number): BlocoContrato[] {
  if (versao >= 3) {
    return [
      { tipo: 'p', texto: `Nos casos de solicitação realizada com antecedência superior a 72 (setenta e duas) horas, o CONTRATANTE poderá optar pela remarcação do serviço para outra data, mediante disponibilidade da CONTRATADA, ou pela restituição integral do valor antecipadamente pago, que será efetuada ${PRAZO_RESTITUICAO}.` },
      { tipo: 'p', texto: 'Nos casos de solicitação realizada com antecedência entre 72 (setenta e duas) e 48 (quarenta e oito) horas, será restituído ao CONTRATANTE o equivalente a 70% (setenta por cento) do valor antecipadamente pago, no mesmo prazo de até 7 (sete) dias úteis.' },
      { tipo: 'p', texto: POR_INICIATIVA_DA_CONTRATADA },
    ];
  }
  if (versao === 2) {
    return [
      { tipo: 'p', texto: `Nos casos de solicitação realizada com antecedência mínima de 48 (quarenta e oito) horas, o CONTRATANTE poderá optar pela remarcação do serviço para outra data, mediante disponibilidade da CONTRATADA, ou pela restituição integral do valor antecipadamente pago. A restituição será efetuada ${PRAZO_RESTITUICAO}.` },
      { tipo: 'p', texto: POR_INICIATIVA_DA_CONTRATADA },
    ];
  }
  return [
    { tipo: 'p', texto: 'Nos casos de solicitação realizada com antecedência mínima de 48 (quarenta e oito) horas, o valor antecipadamente pago poderá ser utilizado para remarcação do serviço para outra data, mediante disponibilidade da CONTRATADA.' },
  ];
}

export type DadosCliente = Pick<QuestionarioResposta, 'nome' | 'telefone' | 'cpf' | 'adultos' | 'criancas'>
  & Partial<Pick<QuestionarioResposta, 'hotel' | 'ponto_embarque' | 'embarque_tour' | 'roteiro' | 'dias_tour' | 'num_voo' | 'num_voo_ida' | 'num_voo_volta'
    | 'hoteis' | 'horario_voo' | 'horario_voo_ida' | 'horario_voo_volta' | 'contrato_aceito_em' | 'contrato_aceito_doc' | 'assinatura_cliente'>>;

function versaoDoContrato(a: Agendamento, r: DadosCliente | null) {
  if (!a.contrato_aceito || !r?.contrato_aceito_doc) return VERSAO_CONTRATO;
  return lerContrato(r.contrato_aceito_doc)?.versao ?? 1;
}

function textoVoo(voo: LeadVoo) {
  const partes = [[voo.companhia, voo.numero].filter(Boolean).join(' '), voo.horario ? `às ${voo.horario}h` : ''].filter(Boolean);
  return partes.length ? `voo ${partes.join(' ')}` : '';
}

function detalheSaida(voo: string, saida?: string, horarioVoo?: string) {
  if (!voo) return '';
  return horarioVoo && saida === horaSaidaParaVoo(horarioVoo) ? ` (${voo}; saída 4h antes do horário de embarque)` : ` (${voo})`;
}

export const TOLERANCIA_ENDERECO_MIN = 30;

function detalheEndereco(a: Agendamento, r: DadosCliente | null, volta: boolean) {
  if ((volta ? a.volta_aeroporto : a.ida_aeroporto) !== false) return '';
  const [origem, destino] = volta ? separarRota(a.destino_volta, a.origem_volta) : separarRota(a.destino, a.origem);
  const locais = locaisDoTrecho(a, r, volta);
  const partes = [
    locais.embarque && chaveLugar(locais.embarque) !== chaveLugar(origem) ? `embarque: ${locais.embarque}` : '',
    locais.hotel && chaveLugar(locais.hotel) !== chaveLugar(destino) ? `desembarque: ${locais.hotel}` : '',
  ].filter(Boolean);
  return partes.length ? ` (${partes.join('; ')})` : '';
}

function itensTransfer(a: Agendamento, r: DadosCliente | null): BlocoContrato[] {
  const itens: BlocoContrato[] = [];
  const [origem, destino] = separarRota(a.destino, a.origem);
  itens.push({ tipo: 'item', rotulo: 'Tipo de serviço', valor: `Traslado ${percursoTransfer(a)}` });

  const partida = !a.ida_e_volta && a.direcao === 'out';
  const dadosIda = vooInformado(a, r);
  const vooIda = textoVoo(dadosIda);
  if (partida) {
    itens.push({
      tipo: 'item', rotulo: 'Data e horário',
      valor: `${dataBR(a.data)} — saída${origem ? ` de ${origem}` : ''} às ${a.hora}h` +
        detalheSaida(vooIda, a.hora, dadosIda.horario) + detalheEndereco(a, r, false),
    });
  } else {
    itens.push({
      tipo: 'item', rotulo: a.ida_e_volta ? 'Data e horário da ida' : 'Data e horário',
      valor: `${dataBR(a.data)} às ${a.hora}h${vooIda ? ` (${vooIda})` : ''}${detalheEndereco(a, r, false)}`,
    });
  }

  a.trechos_extras?.forEach((t, i, lista) => {
    itens.push({
      tipo: 'item', rotulo: lista.length > 1 ? `Trecho adicional ${i + 1}` : 'Trecho adicional',
      valor: `${dataBR(t.data)} às ${t.hora}h — ${montarRota(t.origem, t.destino)}`,
    });
  });

  if (a.ida_e_volta && a.data_volta) {
    const [origemVolta] = separarRota(a.destino_volta, a.origem_volta);
    const saidaDe = origemVolta || destino;
    const dadosVolta = vooInformado(a, r, true);
    const vooVolta = textoVoo(dadosVolta);
    itens.push({
      tipo: 'item', rotulo: 'Data e horário da volta',
      valor: `${dataBR(a.data_volta)} — saída${saidaDe ? ` de ${saidaDe}` : ''} às ${a.hora_volta}h` +
        detalheSaida(vooVolta, a.hora_volta, dadosVolta.horario) + detalheEndereco(a, r, true),
    });
  }

  if (origem) itens.push({ tipo: 'item', rotulo: 'Local de embarque', valor: origem });
  if (destino) itens.push({ tipo: 'item', rotulo: 'Local de destino', valor: destino });
  if (a.ida_e_volta && a.destino_volta) itens.push({ tipo: 'item', rotulo: 'Trajeto da volta', valor: formatarRota(a.destino_volta)! });
  const hoteis = hospedagens(r);
  if (hoteis.length) itens.push({ tipo: 'item', rotulo: 'Hospedagem', valor: hoteis.join('; ') });
  return itens;
}

function itensTour(a: Agendamento, r: DadosCliente | null): BlocoContrato[] {
  const dias = diasDoServico(a);
  const transfer = isTransfer(a.tipo);
  const embarqueDoDia = (i: number, previsto?: string) => {
    const d = respostaDoDia(a, r, i);
    return (transfer && i === 0 && !r?.dias_tour ? d.embarque || r?.hotel : d.embarque) || previsto;
  };
  const horario = (t: { data: string; hora: string; hora_fim?: string }) =>
    `${dataBR(t.data)}${t.hora ? ` às ${t.hora}h` : ''}${t.hora_fim ? `, término previsto às ${t.hora_fim}h` : ''}`;
  if (dias.length <= 1) {
    const t = dias[0] ?? { data: a.data, hora: a.hora, hora_fim: a.hora_fim, embarque: a.origem, roteiro: a.destino };
    const itens: BlocoContrato[] = [];
    itens.push({ tipo: 'item', rotulo: 'Tipo de serviço', valor: `City Tour${t.roteiro ? ` — ${t.roteiro}` : ''}` });
    itens.push({ tipo: 'item', rotulo: 'Data e horário', valor: horario(t) });
    const embarque = embarqueDoDia(0, t.embarque);
    if (embarque) itens.push({ tipo: 'item', rotulo: 'Local de embarque', valor: embarque });
    const roteiro = respostaDoDia(a, r, 0).roteiro;
    if (roteiro && roteiro !== t.roteiro) itens.push({ tipo: 'item', rotulo: 'Roteiro / pontos de interesse', valor: roteiro });
    return itens;
  }
  const comValor = dias.some(t => t.valor !== undefined);
  return [
    { tipo: 'item', rotulo: 'Tipo de serviço', valor: `City Tour em ${dias.length} dias` },
    ...dias.map((t, i): BlocoContrato => {
      const roteiro = respostaDoDia(a, r, i).roteiro;
      const embarque = embarqueDoDia(i, t.embarque);
      const partes = [
        horario(t),
        t.roteiro ? `roteiro: ${t.roteiro}` : '',
        roteiro && roteiro !== t.roteiro ? `pontos de interesse: ${roteiro}` : '',
        embarque ? `embarque: ${embarque}` : '',
        comValor && t.valor !== undefined ? `valor: ${formatarMoeda(t.valor)}` : '',
      ].filter(Boolean);
      return { tipo: 'item', rotulo: `${i + 1}º dia`, valor: partes.join(' — ') };
    }),
  ];
}

function itensOutro(a: Agendamento, r: DadosCliente | null): BlocoContrato[] {
  const itens: BlocoContrato[] = [
    { tipo: 'item', rotulo: 'Tipo de serviço', valor: a.destino?.trim() || 'Conforme combinado entre as partes' },
    { tipo: 'item', rotulo: 'Data e horário', valor: `${dataBR(a.data)} às ${a.hora}h${a.hora_fim ? `, término previsto às ${a.hora_fim}h` : ''}` },
  ];
  const local = r?.ponto_embarque || a.origem;
  if (local) itens.push({ tipo: 'item', rotulo: 'Local', valor: local });
  return itens;
}

function comHotel(lugar: string | undefined, hotel?: string) {
  if (!lugar) return hotel;
  return hotel && chaveLugar(hotel) !== chaveLugar(lugar) ? `${lugar} — ${hotel}` : lugar;
}

function percursoTransfer(a: Agendamento) {
  const [origem, destino] = separarRota(a.destino, a.origem);
  const rota = origem && destino ? `${origem} → ${destino}` : formatarRota(a.destino) || 'Traslado';
  return a.trechos_extras?.length
    ? [rota, ...a.trechos_extras.map(t => t.destino), a.ida_e_volta ? separarRota(a.destino_volta, a.origem_volta)[1] : ''].filter(Boolean).join(' → ')
    : `${rota}${a.ida_e_volta ? ' (ida e volta)' : ''}`;
}

function etapasDoContrato(a: Agendamento, r: DadosCliente | null): BlocoContrato[] {
  const dias = diasDoServico(a);
  const transfer = isTransfer(a.tipo);
  const comValor = dias.some(t => t.valor !== undefined);
  const extras = a.trechos_extras?.length ?? 0;
  const blocos: BlocoContrato[] = [];
  etapasViagem(a).forEach(e => {
    if (e.rotulo === 'Roteiro') {
      const i = e.dia ?? 0;
      const t = dias[i];
      const resposta = respostaDoDia(a, r, i);
      const embarque = (transfer && i === 0 && !r?.dias_tour ? resposta.embarque || r?.hotel : resposta.embarque) || t.embarque;
      blocos.push({ tipo: 'sub', texto: dias.length > 1 ? `${e.titulo} — ${i + 1}º dia` : e.titulo });
      blocos.push({ tipo: 'item', rotulo: 'Data e horário', valor: `${dataBR(t.data)}${t.hora ? ` às ${t.hora}h` : ''}${t.hora_fim ? `, término previsto às ${t.hora_fim}h` : ''}` });
      if (embarque) blocos.push({ tipo: 'item', rotulo: 'Embarque', valor: embarque });
      if (t.roteiro) blocos.push({ tipo: 'item', rotulo: 'Roteiro', valor: t.roteiro });
      if (resposta.roteiro && resposta.roteiro !== t.roteiro) blocos.push({ tipo: 'item', rotulo: 'Pontos de interesse', valor: resposta.roteiro });
      if (comValor && t.valor !== undefined) blocos.push({ tipo: 'item', rotulo: 'Valor', valor: formatarMoeda(t.valor) });
      return;
    }
    let titulo = e.titulo;
    let quando = `${dataBR(e.data)} às ${e.hora}h`;
    let embarque = e.origem;
    let destino = e.destino;
    if (e.leg === 'ida' || e.leg === 'volta') {
      const volta = e.leg === 'volta';
      const dadosVoo = vooInformado(a, r, volta);
      const voo = textoVoo(dadosVoo);
      const locais = locaisDoTrecho(a, r, volta);
      if (a.ida_e_volta) titulo = volta ? 'Volta' : 'Ida';
      quando = e.aeroportoDestino
        ? `${dataBR(e.data)}, saída às ${e.hora}h${detalheSaida(voo, e.hora, dadosVoo.horario)}`
        : `${quando}${voo ? ` (${voo})` : ''}`;
      if (!e.aeroportoOrigem) embarque = comHotel(e.origem, locais.embarque);
      if (!e.aeroportoDestino) destino = comHotel(e.destino, locais.hotel);
    } else {
      const n = Number(String(e.leg).split('-')[1]);
      titulo = extras > 1 ? `Trecho adicional ${n + 1}` : 'Trecho adicional';
      if (!e.aeroportoOrigem) embarque = comHotel(e.origem, buscarHotel(r?.hoteis, e.origem));
      if (!e.aeroportoDestino) destino = comHotel(e.destino, buscarHotel(r?.hoteis, e.destino));
    }
    blocos.push({ tipo: 'sub', texto: titulo });
    blocos.push({ tipo: 'item', rotulo: 'Data e horário', valor: quando });
    if (embarque) blocos.push({ tipo: 'item', rotulo: 'Embarque', valor: embarque });
    if (destino) blocos.push({ tipo: 'item', rotulo: 'Destino', valor: destino });
  });
  return blocos;
}

function servicoPorEtapas(a: Agendamento, r: DadosCliente | null, temTransfer: boolean, temTour: boolean): BlocoContrato[] {
  const dias = diasDoServico(a);
  const pacote = temTransfer && temTour;
  const tour = dias.length > 1 ? `City Tour em ${dias.length} dias` : 'City Tour';
  const tipo = temTransfer
    ? `Traslado ${percursoTransfer(a)}${pacote ? ` + ${tour}` : ''}`
    : dias.length > 1 ? tour : `City Tour${dias[0]?.roteiro ? ` — ${dias[0].roteiro}` : ''}`;
  const servico: BlocoContrato[] = [{ tipo: 'item', rotulo: 'Tipo de serviço', valor: tipo }, ...etapasDoContrato(a, r)];
  servico.push({ tipo: 'sub', texto: 'Resumo' });
  if (pacote && a.valorCombinado !== undefined) {
    servico.push({ tipo: 'item', rotulo: 'Valor do transfer', valor: formatarMoeda(valorTransfer(a) ?? 0) });
    const valorTours = valorDosTours(a);
    if (valorTours !== undefined) servico.push({ tipo: 'item', rotulo: 'Valor do city tour', valor: formatarMoeda(valorTours) });
  }
  return servico;
}

export function montarContrato(a: Agendamento, r: DadosCliente | null): ContratoDoc {
  a = comSaidaAjustada(a, r);
  const termos = termosDoAgendamento(a);
  const temTransfer = isTransfer(a.tipo);
  const temTour = diasDoServico(a).length > 0 || layoutTipo(a.tipo) === 'passeio';
  const pacote = temTransfer && temTour;

  const nome = r?.nome || a.clienteNome || '';
  const cpf = r?.cpf ? formatarCPF(r.cpf) : '';
  const telefone = r?.telefone || a.clienteTelefone || '';
  const adultos = r?.adultos ?? a.adultos ?? 0;
  const criancas = r?.criancas ?? a.criancas ?? 0;
  const pax = adultos + criancas;

  const versao = versaoDoContrato(a, r);
  const porEtapas = versao >= 2 && (temTransfer || temTour);
  const servico: BlocoContrato[] = porEtapas ? servicoPorEtapas(a, r, temTransfer, temTour) : [];
  if (!porEtapas) {
    if (temTransfer) {
      if (pacote) servico.push({ tipo: 'sub', texto: 'Transfer' });
      servico.push(...itensTransfer(a, r));
      if (pacote && a.valorCombinado !== undefined) {
        servico.push({ tipo: 'item', rotulo: 'Valor do transfer', valor: formatarMoeda(valorTransfer(a) ?? 0) });
      }
    }
    if (temTour) {
      if (pacote) servico.push({ tipo: 'sub', texto: 'City Tour' });
      servico.push(...itensTour(a, r));
      const valorTours = valorDosTours(a);
      if (pacote && valorTours !== undefined) {
        servico.push({ tipo: 'item', rotulo: 'Valor do city tour', valor: formatarMoeda(valorTours) });
      }
    }
    if (!temTransfer && !temTour) servico.push(...itensOutro(a, r));
    if (pacote) servico.push({ tipo: 'sub', texto: 'Resumo' });
  }
  if (pax) {
    const detalhe = criancas ? ` (${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}, ${criancas} ${criancas === 1 ? 'criança' : 'crianças'})` : '';
    servico.push({ tipo: 'item', rotulo: 'Quantidade de passageiros', valor: `${String(pax).padStart(2, '0')} PAX${detalhe}` });
  }
  servico.push({ tipo: 'item', rotulo: 'Valor total', valor: a.valorCombinado ? moedaComExtenso(a.valorCombinado) : 'A combinar' });

  const saldoPct = 100 - termos.entrada_pct;
  const entrada = entradaDoContrato(a);
  const quitacaoSaldo = versao >= 4
    ? ', que deverá estar integralmente quitado até a data de realização do serviço, antes do seu início, salvo condição diferente previamente acordada entre as partes.'
    : ' para pagamento no dia da realização do passeio, transfer ou demais serviços contratados, salvo condição diferente previamente acordada entre as partes.';
  const rotuloSaldo = versao >= 4 ? 'Saldo até o dia do serviço' : 'Saldo no dia do serviço';
  const pagamento: BlocoContrato[] = entrada.combinada ? [
    { tipo: 'p', texto: `Para confirmação e garantia da reserva do serviço contratado, o CONTRATANTE deverá realizar o pagamento antecipado de ${moedaComExtenso(entrada.valor)}, valor de entrada combinado entre as partes.` },
    { tipo: 'p', texto: `O valor pago antecipadamente será abatido do preço total do serviço, permanecendo o saldo de ${moedaComExtenso(entrada.saldo)}${quitacaoSaldo}` },
  ] : [
    { tipo: 'p', texto: `Para confirmação e garantia da reserva do serviço contratado, o CONTRATANTE deverá realizar o pagamento antecipado correspondente a ${pct(termos.entrada_pct)} do valor total contratado.` },
    { tipo: 'p', texto: `O valor pago antecipadamente será abatido do preço total do serviço, permanecendo o saldo de ${pct(saldoPct)}${quitacaoSaldo}` },
  ];
  if (a.valorCombinado) {
    pagamento.push({ tipo: 'item', rotulo: entrada.combinada ? 'Entrada' : `Entrada (${termos.entrada_pct}%)`, valor: formatarMoeda(entrada.valor) });
    pagamento.push({ tipo: 'item', rotulo: entrada.combinada ? rotuloSaldo : `${rotuloSaldo} (${saldoPct}%)`, valor: formatarMoeda(entrada.saldo) });
  }
  pagamento.push({ tipo: 'p', texto: 'A reserva do serviço será considerada confirmada após a identificação do pagamento do valor de entrada.' });

  const horaExtra: BlocoContrato[] = [
    { tipo: 'p', texto: 'Quando o serviço contratado ultrapassar o período previamente acordado, será considerada hora adicional de prestação de serviço, mediante cobrança de' +
      (temTour || temTransfer ? ':' : ' valor a ser acordado entre as partes antes da continuidade do serviço.') },
  ];
  if (temTour) {
    horaExtra.push({ tipo: 'item', rotulo: 'City Tour', valor: `${moedaComExtenso(termos.hora_extra_tour)} por hora extra após o horário acordado de término do serviço.` });
  }
  const trechos = etapasViagem(a).filter(e => e.rotulo === 'Rota');
  const locaisMarcados = a.ida_aeroporto !== undefined || a.volta_aeroporto !== undefined;
  if (temTransfer && (!locaisMarcados || trechos.some(t => t.aeroportoOrigem || t.aeroportoDestino))) {
    horaExtra.push({ tipo: 'item', rotulo: 'Transfer de aeroporto', valor: `tolerância de 1 (uma) hora de espera após o horário previsto de chegada; a partir daí, ${moedaComExtenso(termos.espera_transfer)} por hora de espera.` });
  }
  if (temTransfer && locaisMarcados && trechos.some(t => !t.aeroportoOrigem)) {
    horaExtra.push({ tipo: 'item', rotulo: 'Busca em hotel ou endereço', valor: `tolerância de ${TOLERANCIA_ENDERECO_MIN} (${porExtenso(TOLERANCIA_ENDERECO_MIN)}) minutos de espera após o horário combinado; a partir daí, ${moedaComExtenso(termos.espera_transfer)} por hora de espera.` });
  }

  const criado = a.created_at ? new Date(a.created_at) : new Date();
  const aceite = r?.contrato_aceito_em
    ? `Aceito eletronicamente por ${nome}${cpf ? `, CPF ${cpf}` : ''}, em ${format(new Date(r.contrato_aceito_em), "dd/MM/yyyy 'às' HH:mm")}.`
    : undefined;

  return {
    codigo: `SC-${(a.id ?? 'XXXXXXXX').slice(0, 8).toUpperCase()}`,
    contratada: `${CONTRATADA.razao_social}, CNPJ nº ${CONTRATADA.cnpj}, com endereço na ${CONTRATADA.endereco}.`,
    contratante: [nome || '____________________', cpf ? `CPF: ${cpf}` : '', telefone ? `telefone: ${telefone}` : ''].filter(Boolean).join(', ') + '.',
    clausulas: [
      {
        titulo: '1. DO OBJETO',
        blocos: [
          { tipo: 'p', texto: 'O presente contrato tem por objeto a prestação de serviços de transporte, traslado, transfer, passeios turísticos, city tours e demais serviços previamente contratados entre as partes.' },
          { tipo: 'p', texto: 'O serviço contratado será detalhado conforme as informações acordadas entre CONTRATANTE e CONTRATADA.' },
        ],
      },
      { titulo: '2. DO SERVIÇO CONTRATADO', blocos: servico },
      { titulo: '3. DO PAGAMENTO E AGENDAMENTO', blocos: pagamento },
      {
        titulo: '4. DO CANCELAMENTO E REMARCAÇÃO',
        blocos: [
          { tipo: 'p', texto: 'O CONTRATANTE poderá solicitar o cancelamento ou a remarcação do serviço com antecedência mínima de 48 (quarenta e oito) horas em relação ao horário previamente agendado.' },
          ...restituicao(versao),
          { tipo: 'p', texto: 'Solicitações de cancelamento ou remarcação realizadas com menos de 48 (quarenta e oito) horas de antecedência, bem como o não comparecimento do CONTRATANTE no horário e local previamente estabelecidos, não darão direito à restituição do valor antecipadamente pago, considerando que o período e a disponibilidade da CONTRATADA foram previamente reservados.' },
          { tipo: 'p', texto: 'Eventuais situações excepcionais serão analisadas individualmente pela CONTRATADA, considerando as circunstâncias apresentadas e a possibilidade de remarcação do serviço.' },
        ],
      },
      {
        titulo: '5. DAS CONDIÇÕES DO SERVIÇO',
        blocos: [
          { tipo: 'p', texto: 'As condições específicas do serviço, incluindo horários, locais, quantidade de passageiros, roteiro e demais informações, serão aquelas previamente acordadas entre as partes.' },
          { tipo: 'p', texto: 'Qualquer alteração solicitada pelo CONTRATANTE após a confirmação da reserva estará sujeita à disponibilidade da CONTRATADA e poderá implicar alteração do valor contratado.' },
        ],
      },
      { titulo: '6. DA HORA EXTRA', blocos: horaExtra },
      {
        titulo: '7. DAS RESPONSABILIDADES DO CONTRATANTE',
        blocos: [
          { tipo: 'p', texto: 'O CONTRATANTE deverá fornecer corretamente as informações necessárias para a realização do serviço, especialmente horários, locais de embarque e desembarque, quantidade de passageiros e demais informações relevantes.' },
          { tipo: 'p', texto: 'O CONTRATANTE deverá respeitar os horários previamente estabelecidos para a realização do serviço.' },
        ],
      },
      {
        titulo: '8. DAS RESPONSABILIDADES DA CONTRATADA',
        blocos: [
          { tipo: 'p', texto: 'A CONTRATADA compromete-se a prestar o serviço contratado de acordo com as condições previamente acordadas entre as partes, observando os horários, locais e demais informações constantes neste contrato.' },
        ],
      },
      {
        titulo: '9. DA CONFIRMAÇÃO DA CONTRATAÇÃO',
        blocos: [
          { tipo: 'p', texto: 'O pagamento do valor de entrada, juntamente com a confirmação das condições do serviço, caracteriza a concordância do CONTRATANTE com as condições estabelecidas neste contrato.' },
        ],
      },
      {
        titulo: '10. DO FORO',
        blocos: [
          { tipo: 'p', texto: 'Fica eleito o foro da comarca de Gramado/RS para dirimir eventuais questões decorrentes deste contrato, observada a legislação aplicável.' },
        ],
      },
    ],
    fechamento: 'E, por estarem de acordo com as condições estabelecidas, as partes assinam o presente contrato.',
    localData: `Gramado/RS, ${format(criado, "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}.`,
    cliente: { nome, cpf, telefone },
    aceite,
    assinaturaCliente: r?.assinatura_cliente || undefined,
    ...(versao >= 2 ? { versao } : {}),
  };
}

export function mesmoContrato(a: ContratoDoc, b: ContratoDoc) {
  const conteudo = (c: ContratoDoc) => JSON.stringify([c.contratada, c.contratante, c.clausulas]);
  return conteudo(a) === conteudo(b);
}

export function semAceite(c: ContratoDoc): ContratoDoc {
  return { ...c, aceite: undefined, assinaturaCliente: undefined };
}

export function lerContrato(doc?: string): ContratoDoc | null {
  if (!doc) return null;
  try {
    return JSON.parse(doc) as ContratoDoc;
  } catch {
    return null;
  }
}

export function aceiteVigente(a: Agendamento, r: QuestionarioResposta | null) {
  const aceito = lerContrato(r?.contrato_aceito_doc);
  return !!a.contrato_aceito && !!r?.contrato_aceito_em && !!aceito && mesmoContrato(aceito, montarContrato(a, r));
}

export function assinarDoc(a: Agendamento, r: QuestionarioResposta, em: string): ContratoDoc {
  return {
    ...montarContrato(a, r),
    assinaturaContratada: `Assinado eletronicamente pela CONTRATADA em ${format(new Date(em), "dd/MM/yyyy 'às' HH:mm")}.`,
  };
}

export function nomeCompleto(nome: string) {
  const partes = nome.trim().split(' ').filter(p => p.length >= 2);
  return partes.length >= 2;
}

export function alertasContrato(a: Agendamento, r: QuestionarioResposta): string[] {
  const alertas: string[] = [];
  if (layoutTipo(a.tipo) === 'outro' && !a.destino?.trim()) alertas.push('O agendamento está sem a descrição do serviço.');
  if (!nomeCompleto(r.nome)) alertas.push(`O nome está sem sobrenome: "${r.nome}".`);
  if (a.adultos && a.adultos !== r.adultos) {
    alertas.push(`Adultos: o cliente informou ${r.adultos}; no agendamento há ${a.adultos}.`);
  }
  if (a.adultos && (a.criancas ?? 0) !== (r.criancas ?? 0)) {
    alertas.push(`Crianças: o cliente informou ${r.criancas ?? 0}; no agendamento há ${a.criancas ?? 0}.`);
  }
  const horarioVolta = a.ida_e_volta ? vooInformado(a, r, true).horario : undefined;
  const saida = saidaIncompativel(a, r);
  if (saida) {
    alertas.push(`A saída no agendamento (${saida.atual}) está no horário do voo (${saida.voo}) ou depois dele. O contrato usa ${saida.sugerida}, 4h40 antes do voo.`);
  }
  const compararVoo = (rotulo: string, informado?: string, previsto?: string) => {
    if (informado && previsto && informado !== previsto) {
      alertas.push(`${rotulo}: o cliente informou voo às ${informado}; no agendamento está ${previsto}.`);
    }
  };
  compararVoo(a.ida_e_volta ? 'Chegada' : 'Voo', vooInformado(a, r).horario, a.voo_ida?.horario);
  if (a.ida_e_volta) compararVoo('Volta', horarioVolta, a.voo_volta?.horario);
  if (r.hoteis) {
    cidadesHospedagem(a).filter(c => !buscarHotel(r.hoteis, c)).forEach(c => alertas.push(`Falta o hotel ou endereço em ${c}.`));
  }
  if (r.idades_criancas?.length) {
    const sugestao = equipamentosSugeridos(r.idades_criancas);
    if (sugestao.cadeirinha > (r.cadeirinha ?? 0) || sugestao.elevacao > (r.elevacao ?? 0)) {
      alertas.push(`Pela idade das crianças: ${sugestao.cadeirinha} cadeirinha(s) e ${sugestao.elevacao} assento(s); o cliente pediu ${r.cadeirinha ?? 0} e ${r.elevacao ?? 0}.`);
    }
  }
  if ((r.criancas ?? 0) > 0 && r.idades_criancas && r.idades_criancas.length !== r.criancas) alertas.push('Falta a idade de alguma criança.');
  const pago = a.adiantamentoPago ?? 0;
  const { valor: entrada } = entradaDoContrato(a);
  if (a.valorCombinado && pago > 0 && pago < a.valorCombinado && Math.abs(pago - entrada) >= 0.01) {
    alertas.push(`Entrada: foi pago ${formatarMoeda(pago)}; o contrato prevê ${formatarMoeda(entrada)}. Ajuste a "Entrada combinada" no agendamento.`);
  }
  return alertas;
}

export function statusContrato(a: Agendamento): { texto: string; cor: string } | null {
  if (!contratoAplicavel(a) || !a.questionario_respondido) return null;
  if (a.contrato_assinado) return { texto: 'Contrato assinado', cor: 'bg-emerald-100 text-emerald-700' };
  if (a.status !== 'agendado' && a.status !== 'confirmado') return null;
  if (a.questionario_edicao_habilitada) {
    return { texto: a.contrato_reaceite ? 'Aguardando aceite' : 'Aguardando correção', cor: 'bg-amber-100 text-amber-700' };
  }
  return a.contrato_aceito
    ? { texto: 'Contrato: conferir', cor: 'bg-blue-100 text-blue-700' }
    : { texto: 'Contrato sem aceite', cor: 'bg-amber-100 text-amber-700' };
}
