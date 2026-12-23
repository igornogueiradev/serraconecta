import { jsPDF } from 'jspdf';
import type { Agendamento, UserProfile, QuestionarioResposta } from '@/integrations/firebase/types';
import { formatarMoeda, LABEL_TIPO_AGENDAMENTO } from '@/utils/financeiro/formatters';
import { formatarPassageiros, formatarRota, formatarVoo, isTransfer, layoutTipo } from '@/utils/financeiro/agendamento';
import {
  buscarHotel, chaveLugar, comSaidaAjustada, etapasViagem, formatarIdades, linhasTour, locaisDoTrecho, respostaDoDia, vooInformado,
  type EtapaViagem,
} from '@/utils/questionario';
import { entradaDoContrato, CONTRATADA } from '@/utils/contrato';
import { pdfTexto } from '@/utils/pdfTexto';
import { formatPhoneNumber } from '@/utils/whatsapp';

type Cor = readonly [number, number, number];
const VERDE: Cor = [112, 136, 95];
const VERDE_CLARO: Cor = [234, 240, 230];
const AZUL: Cor = [19, 50, 74];
const TEXTO: Cor = [33, 37, 41];
const CINZA: Cor = [120, 128, 136];
const BORDA: Cor = [222, 226, 230];
const FUNDO: Cor = [246, 247, 249];
const LARANJA: Cor = [190, 90, 20];
const W = 105;
const M = 7;
const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

function loadLogoZoomed(url: string, sizePx: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = sizePx;
      canvas.height = sizePx;
      const ctx = canvas.getContext('2d')!;
      const scale = 1.6;
      const drawSize = sizePx * scale;
      const offset = (sizePx - drawSize) / 2;
      ctx.drawImage(img, offset, offset, drawSize, drawSize);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = reject;
    img.src = url;
  });
}

async function carregarLogo() {
  try {
    return await loadLogoZoomed('/LOGO.png', 200);
  } catch {
    return null;
  }
}

interface Linha { rotulo: string; valor: string }
interface Bloco { data: string; titulo: string; horario: string; linhas: Linha[] }

function comCidade(hotel: string | undefined, cidade?: string) {
  if (!hotel) return cidade;
  if (!cidade || chaveLugar(hotel).includes(chaveLugar(cidade))) return hotel;
  return `${hotel} (${cidade})`;
}

function blocoDaEtapa(a: Agendamento, r: QuestionarioResposta | null | undefined, e: EtapaViagem): Bloco {
  const linhas: Linha[] = [];
  if (e.dia !== undefined) {
    const d = respostaDoDia(a, r, e.dia);
    const embarque = d.embarque || (isTransfer(a.tipo) && e.dia === 0 && !r?.dias_tour ? r?.hotel : undefined) || e.embarque;
    if (e.texto) linhas.push({ rotulo: 'Roteiro', valor: e.texto });
    if (d.roteiro && d.roteiro !== e.texto) linhas.push({ rotulo: 'Pontos de interesse', valor: d.roteiro });
    if (embarque) linhas.push({ rotulo: 'Embarque', valor: embarque });
    const horario = e.hora ? (e.hora_fim ? `${e.hora} às ${e.hora_fim}` : `às ${e.hora}`) : '';
    return { data: e.data, titulo: layoutTipo(a.tipo) === 'passeio' ? 'Passeio' : 'City Tour', horario, linhas };
  }
  const volta = e.leg === 'volta';
  const locais = e.leg === 'ida' || volta
    ? locaisDoTrecho(a, r, volta)
    : { embarque: buscarHotel(r?.hoteis, e.origem), hotel: buscarHotel(r?.hoteis, e.destino) };
  const embarque = e.aeroportoOrigem ? e.origem : comCidade(locais.embarque, e.origem);
  const destino = e.aeroportoDestino ? e.destino : comCidade(locais.hotel, e.destino);
  if (embarque) linhas.push({ rotulo: 'Embarque', valor: embarque });
  if (destino) linhas.push({ rotulo: 'Destino', valor: destino });
  if (!embarque && !destino && e.texto) linhas.push({ rotulo: 'Rota', valor: e.texto });
  if (e.leg === 'ida' || volta) {
    const voo = formatarVoo(vooInformado(a, r, volta));
    if (voo) linhas.push({ rotulo: e.aeroportoOrigem ? 'Voo de chegada' : e.aeroportoDestino ? 'Voo de partida' : 'Voo', valor: voo });
  }
  const saida = volta || e.titulo === 'Partida';
  return { data: e.data, titulo: e.titulo, horario: e.hora ? `${saida ? 'saída às' : 'às'} ${e.hora}` : '', linhas };
}

function blocos(a: Agendamento, r: QuestionarioResposta | null | undefined): Bloco[] {
  const etapas = etapasViagem(a);
  if (etapas.length) return etapas.map(e => blocoDaEtapa(a, r, e));
  const linhas: Linha[] = [];
  const outro = layoutTipo(a.tipo) === 'outro';
  if (a.destino) linhas.push({ rotulo: outro ? 'Descrição' : 'Rota', valor: formatarRota(a.destino)! });
  const local = r?.ponto_embarque || a.origem;
  if (local) linhas.push({ rotulo: 'Local', valor: local });
  const horario = a.hora ? (a.hora_fim ? `${a.hora} às ${a.hora_fim}` : `às ${a.hora}`) : '';
  return [{ data: a.data, titulo: outro ? 'Serviço' : LABEL_TIPO_AGENDAMENTO[a.tipo] ?? a.tipo, horario, linhas }];
}

function linhasPassageiro(a: Agendamento, r: QuestionarioResposta, porEtapa: boolean): Linha[] {
  const linhas: Linha[] = [];
  const idades = formatarIdades(r.idades_criancas);
  if (idades) linhas.push({ rotulo: 'Idade das crianças', valor: idades });
  const equipamentos = [
    (r.cadeirinha ?? 0) > 0 ? `${r.cadeirinha} bebê conforto / cadeirinha` : '',
    (r.elevacao ?? 0) > 0 ? `${r.elevacao} assento de elevação` : '',
  ].filter(Boolean);
  if (equipamentos.length) linhas.push({ rotulo: 'Equipamentos (fornecidos)', valor: equipamentos.join(' · ') });
  const bagagens = [
    (r.bagagens_23kg ?? 0) > 0 ? `${r.bagagens_23kg} mala(s) grande(s)` : '',
    (r.bagagens_10kg ?? 0) > 0 ? `${r.bagagens_10kg} mala(s) de mão` : '',
    (r.bolsas ?? 0) > 0 ? `${r.bolsas} bolsa(s) ou mochila(s)` : '',
  ].filter(Boolean);
  if (bagagens.length) linhas.push({ rotulo: 'Bagagem', valor: bagagens.join(' · ') });
  const atencao = [r.item_volumoso ? r.item_volumoso_desc || 'Item volumoso' : '', r.mobilidade_reduzida ? r.mobilidade_reduzida_desc || 'Mobilidade reduzida' : ''].filter(Boolean);
  if (atencao.length) linhas.push({ rotulo: 'Atenção especial', valor: atencao.join(' · ') });
  if (!porEtapa) linhasTour(a, r).forEach(([rotulo, valor]) => linhas.push({ rotulo, valor }));
  if (r.observacoes) linhas.push({ rotulo: 'Observações', valor: r.observacoes });
  return linhas;
}

export async function generateVoucherPDF(
  agendamento: Agendamento,
  profile: (UserProfile & { user_id?: string }) | null,
  resposta?: QuestionarioResposta | null,
): Promise<void> {
  const logo = await carregarLogo();
  const code = `SC-${(agendamento.id ?? 'XXXXXXXX').slice(0, 8).toUpperCase()}`;
  const a = comSaidaAjustada(agendamento, resposta);
  const novoDoc = (altura: number) => new jsPDF({ unit: 'mm', format: [W, altura], orientation: 'portrait' });
  const fim = desenharVoucher(novoDoc(3000), 3000, code, logo, a, profile, resposta);
  const altura = Math.max(148, fim + 16);
  const doc = novoDoc(altura);
  desenharVoucher(doc, altura, code, logo, a, profile, resposta);
  doc.save(`voucher-${code}.pdf`);
}

function desenharVoucher(
  doc: jsPDF,
  H: number,
  code: string,
  logo: string | null,
  a: Agendamento,
  profile: (UserProfile & { user_id?: string }) | null,
  r?: QuestionarioResposta | null,
): number {
  const fonte = (tam: number, estilo: 'normal' | 'bold', cor: Cor) => {
    doc.setFontSize(tam);
    doc.setFont('helvetica', estilo);
    doc.setTextColor(...cor);
  };
  const quebrar = (texto: string, largura: number) => doc.splitTextToSize(pdfTexto(texto), largura) as string[];

  doc.setFillColor(...FUNDO);
  doc.rect(0, 0, W, H, 'F');

  doc.setFillColor(...AZUL);
  doc.rect(0, 0, W, 30, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, 30, W, 1.2, 'F');
  if (logo) doc.addImage(logo, 'PNG', M, 6, 18, 18);
  const xMarca = logo ? M + 22 : M;
  fonte(10.5, 'bold', [255, 255, 255]);
  doc.text(pdfTexto(profile?.agency_name || 'Meu Executivo Gramado'), xMarca, 14);
  fonte(7, 'normal', [190, 205, 190]);
  doc.text(pdfTexto('Transfer executivo · Serra Gaúcha'), xMarca, 19);
  fonte(6.5, 'bold', [168, 196, 150]);
  doc.text('VOUCHER', W - M, 12, { align: 'right' });
  fonte(8, 'bold', [255, 255, 255]);
  doc.text(code, W - M, 17, { align: 'right' });

  let y = 38;

  const nome = r?.nome || a.clienteNome || 'Passageiro';
  const pax = formatarPassageiros(r?.adultos ?? a.adultos, r?.criancas ?? a.criancas);
  const contato = [r?.telefone || a.clienteTelefone, r?.telefone_extra].filter((t): t is string => !!t).map(formatPhoneNumber).join(' · ');
  const nomeLinhas = quebrar(nome, W - 2 * M - 8);
  const altCliente = 9 + nomeLinhas.length * 5.5 + (pax ? 4.5 : 0) + (contato ? 4.5 : 0);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDA);
  doc.setLineWidth(0.25);
  doc.roundedRect(M, y, W - 2 * M, altCliente, 2.5, 2.5, 'FD');
  fonte(6, 'bold', CINZA);
  doc.text('PASSAGEIRO', M + 4, y + 5.5);
  fonte(12, 'bold', AZUL);
  doc.text(nomeLinhas, M + 4, y + 11.5);
  let yc = y + 11.5 + (nomeLinhas.length - 1) * 5.5 + 5;
  fonte(8, 'normal', TEXTO);
  if (pax) { doc.text(pdfTexto(pax), M + 4, yc); yc += 4.5; }
  if (contato) { fonte(8, 'normal', CINZA); doc.text(pdfTexto(contato), M + 4, yc); }
  y += altCliente + 7;

  function titulo(texto: string) {
    fonte(7, 'bold', VERDE);
    doc.text(pdfTexto(texto), M, y);
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.3);
    doc.line(M + doc.getTextWidth(pdfTexto(texto)) + 2.5, y - 1.2, W - M, y - 1.2);
    y += 5;
  }

  const lista = blocos(a, r);
  titulo(lista.length > 1 ? 'SUA VIAGEM' : 'SEU SERVIÇO');

  const xCard = M + 17;
  const larguraCard = W - M - xCard;
  const larguraValor = larguraCard - 8;
  lista.forEach((b, i) => {
    const linhas = b.linhas.map(l => ({ ...l, partes: quebrar(l.valor, larguraValor) }));
    const altura = 10 + linhas.reduce((s, l) => s + 3.5 + l.partes.length * 3.8 + 1.5, 0);

    if (i < lista.length - 1) {
      doc.setDrawColor(...VERDE);
      doc.setLineWidth(0.4);
      doc.setLineDashPattern([0.8, 1], 0);
      doc.line(M + 7, y + 16, M + 7, y + altura + 4);
      doc.setLineDashPattern([], 0);
    }

    const [ano, mes, dia] = b.data.split('-').map(Number);
    const semana = SEMANA[new Date(ano, mes - 1, dia, 12).getDay()];
    doc.setFillColor(...VERDE_CLARO);
    doc.roundedRect(M, y, 14, 15, 2, 2, 'F');
    fonte(12, 'bold', AZUL);
    doc.text(String(dia).padStart(2, '0'), M + 7, y + 6.5, { align: 'center' });
    fonte(6, 'bold', VERDE);
    doc.text(MESES[mes - 1], M + 7, y + 10, { align: 'center' });
    fonte(5.3, 'normal', CINZA);
    doc.text(pdfTexto(semana), M + 7, y + 13.2, { align: 'center' });

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDA);
    doc.setLineWidth(0.25);
    doc.roundedRect(xCard, y, larguraCard, altura, 2.5, 2.5, 'FD');
    fonte(9.5, 'bold', AZUL);
    doc.text(pdfTexto(b.titulo), xCard + 4, y + 6.5);
    if (b.horario) {
      fonte(8.5, 'bold', VERDE);
      doc.text(pdfTexto(b.horario), xCard + larguraCard - 4, y + 6.5, { align: 'right' });
    }
    let yl = y + 11;
    for (const l of linhas) {
      fonte(5.8, 'bold', CINZA);
      doc.text(pdfTexto(l.rotulo.toUpperCase()), xCard + 4, yl);
      yl += 3.5;
      fonte(8.2, 'normal', TEXTO);
      doc.text(l.partes, xCard + 4, yl);
      yl += l.partes.length * 3.8 + 1.5;
    }
    y += Math.max(altura, 15) + 4;
  });

  if (r) {
    const linhas = linhasPassageiro(a, r, etapasViagem(a).length > 1).map(l => ({ ...l, partes: quebrar(l.valor, W - 2 * M - 8) }));
    if (linhas.length) {
      y += 3;
      titulo('PASSAGEIROS E BAGAGEM');
      const altura = 3 + linhas.reduce((s, l) => s + 3.5 + l.partes.length * 3.8 + 1.5, 0);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...BORDA);
      doc.roundedRect(M, y, W - 2 * M, altura, 2.5, 2.5, 'FD');
      let yl = y + 5;
      for (const l of linhas) {
        fonte(5.8, 'bold', CINZA);
        doc.text(pdfTexto(l.rotulo.toUpperCase()), M + 4, yl);
        yl += 3.5;
        fonte(8.2, 'normal', TEXTO);
        doc.text(l.partes, M + 4, yl);
        yl += l.partes.length * 3.8 + 1.5;
      }
      y += altura + 4;
    }
  }

  if (a.valorCombinado) {
    y += 3;
    titulo('PAGAMENTO');
    const total = a.valorCombinado;
    const pago = a.adiantamentoPago ?? 0;
    const entrada = entradaDoContrato(a);
    const saldo = pago > 0 ? total - pago : entrada.saldo;
    const linha = (rotulo: string, valor: string, cor: Cor = TEXTO) => {
      fonte(8.2, 'normal', CINZA);
      doc.text(pdfTexto(rotulo), M + 4, y);
      fonte(8.5, 'bold', cor);
      doc.text(pdfTexto(valor), W - M - 4, y, { align: 'right' });
      y += 5.5;
    };
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDA);
    doc.roundedRect(M, y, W - 2 * M, 22, 2.5, 2.5, 'FD');
    y += 6;
    linha('Valor total', formatarMoeda(total));
    linha(pago > 0 ? 'Entrada paga' : 'Entrada para reservar', formatarMoeda(pago > 0 ? pago : entrada.valor), pago > 0 ? VERDE : TEXTO);
    doc.setFillColor(...VERDE_CLARO);
    doc.roundedRect(M + 2, y - 3.8, W - 2 * M - 4, 7, 1.5, 1.5, 'F');
    fonte(8.5, 'bold', AZUL);
    doc.text(pdfTexto('Saldo no dia do serviço'), M + 4, y + 0.6);
    fonte(9.5, 'bold', saldo > 0 ? LARANJA : VERDE);
    doc.text(pdfTexto(saldo > 0 ? formatarMoeda(saldo) : 'Quitado'), W - M - 4, y + 0.6, { align: 'right' });
    y += 11;
  }

  if (a.observacao) {
    y += 2;
    const partes = quebrar(a.observacao, W - 2 * M - 8);
    doc.setFillColor(255, 248, 225);
    doc.roundedRect(M, y, W - 2 * M, 8 + partes.length * 3.8, 2.5, 2.5, 'F');
    fonte(5.8, 'bold', [160, 110, 0]);
    doc.text(pdfTexto('OBSERVAÇÃO'), M + 4, y + 4.5);
    fonte(8, 'normal', TEXTO);
    doc.text(partes, M + 4, y + 8.5);
    y += 10 + partes.length * 3.8;
  }

  const rodape = H - 12;
  doc.setFillColor(...AZUL);
  doc.rect(0, rodape, W, 12, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, rodape, W, 0.8, 'F');
  fonte(6.8, 'normal', [255, 255, 255]);
  doc.text(pdfTexto(`${CONTRATADA.whatsapp}  ·  ${CONTRATADA.instagram}  ·  meuexecutivogramado.com.br`), W / 2, rodape + 7.2, { align: 'center' });

  return y;
}
