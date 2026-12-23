import { jsPDF } from 'jspdf';
import type { Agendamento, UserProfile, QuestionarioResposta } from '@/integrations/firebase/types';
import { formatarMoeda, LABEL_TIPO_AGENDAMENTO } from '@/utils/financeiro/formatters';
import { diasTour, isTransfer, labelRota, labelOrigem, formatarPassageiros, formatarRota } from '@/utils/financeiro/agendamento';
import { etapasViagem, formatarIdades, linhasTour, linhasViagem, respostaDoDia } from '@/utils/questionario';
import { pdfTexto } from '@/utils/pdfTexto';

const VERDE = [112, 136, 95] as const;
const AZUL  = [19, 50, 74]  as const;
const W = 105; // largura A6

function formatDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function fmtMoeda(v: number): string {
  return pdfTexto(formatarMoeda(v));
}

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

function horaComTermino(hora: string, fim?: string) {
  return fim ? `${hora} às ${fim}` : hora;
}

function linhasPassageiro(a: Agendamento, r: QuestionarioResposta, porEtapa: boolean): [string, string][] {
  const linhas: [string, string][] = [];
  if (r.nome) linhas.push(['Nome', r.nome]);
  if (r.telefone) linhas.push(['Tel.', r.telefone]);
  if (r.telefone_extra) linhas.push(['Outro tel.', r.telefone_extra]);
  linhas.push(...linhasViagem(a, r));
  linhas.push(['Passag.', formatarPassageiros(r.adultos, r.criancas)]);
  const idades = formatarIdades(r.idades_criancas);
  if (idades) linhas.push(['Idades', idades]);
  if ((r.cadeirinha ?? 0) > 0) linhas.push(['Cadeirinha', `${r.cadeirinha} (motorista fornece)`]);
  if ((r.elevacao ?? 0) > 0) linhas.push(['Elevação', `${r.elevacao} (motorista fornece)`]);
  const bagagens = [
    (r.bagagens_23kg ?? 0) > 0 ? `${r.bagagens_23kg}×23kg` : '',
    (r.bagagens_10kg ?? 0) > 0 ? `${r.bagagens_10kg}×10kg` : '',
    (r.bolsas ?? 0) > 0 ? `${r.bolsas} bolsa(s)` : '',
  ].filter(Boolean);
  if (bagagens.length) linhas.push(['Bag.', bagagens.join(' | ')]);
  if (r.item_volumoso) linhas.push(['Volumoso', r.item_volumoso_desc || 'Sim']);
  if (r.mobilidade_reduzida) linhas.push(['Mobilidade', r.mobilidade_reduzida_desc || 'Necessita atenção']);
  if (!porEtapa) linhas.push(...linhasTour(a, r));
  if (r.observacoes) linhas.push(['Obs.', r.observacoes]);
  return linhas;
}

async function carregarLogo() {
  try {
    return await loadLogoZoomed('/LOGO.png', 200);
  } catch {
    return null;
  }
}

export async function generateVoucherPDF(
  agendamento: Agendamento,
  profile: (UserProfile & { user_id?: string }) | null,
  resposta?: QuestionarioResposta | null,
): Promise<void> {
  const logo = await carregarLogo();
  const code = `SC-${(agendamento.id ?? 'XXXXXXXX').slice(0, 8).toUpperCase()}`;
  const novoDoc = (altura: number) => new jsPDF({ unit: 'mm', format: [W, altura], orientation: 'portrait' });
  const fim = desenharVoucher(novoDoc(3000), 3000, code, logo, agendamento, profile, resposta);
  const altura = Math.max(W + 1, fim + 12);
  const doc = novoDoc(altura);
  desenharVoucher(doc, altura, code, logo, agendamento, profile, resposta);
  doc.save(`voucher-${code}.pdf`);
}

function desenharVoucher(
  doc: jsPDF,
  H: number,
  code: string,
  logo: string | null,
  agendamento: Agendamento,
  profile: (UserProfile & { user_id?: string }) | null,
  resposta?: QuestionarioResposta | null,
): number {
  // Fundo
  doc.setFillColor(245, 247, 250);
  doc.rect(0, 0, W, H, 'F');

  // Cabeçalho
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, W, 28, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, 26, W, 2, 'F');

  // Logo
  const logoLoaded = !!logo;
  if (logo) doc.addImage(logo, 'PNG', 4, 3, 20, 20);

  const agencyLabel = profile?.agency_name || profile?.full_name || 'Meu Executivo Gramado';
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfTexto(agencyLabel), logoLoaded ? 27 : 5, 13);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 200, 180);
  doc.text('Transfer Executivo · Serra Gaúcha', logoLoaded ? 27 : 5, 19);

  // Título
  doc.setTextColor(...AZUL);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('VOUCHER DE AGENDAMENTO', W / 2, 36, { align: 'center' });

  // Código
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(130, 130, 130);
  doc.text(`Código: ${code}`, W / 2, 42, { align: 'center' });

  // Linha verde
  doc.setDrawColor(...VERDE);
  doc.setLineWidth(0.6);
  doc.line(8, 46, W - 8, 46);

  // Detalhes do agendamento
  let y = 53;
  const valueX = 42;

  function drawRow(label: string, value: string) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 100, 100);
    doc.text(label, 10, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 30, 30);
    const lines = doc.splitTextToSize(pdfTexto(value), W - valueX - 8);
    doc.text(lines, valueX, y);
    y += lines.length * 5 + 2;
  }

  function drawLegLabel(label: string) {
    // Retângulo colorido + texto — sem emoji (jsPDF não suporta)
    doc.setFillColor(...VERDE);
    doc.roundedRect(10, y - 3.5, 3, 3.5, 0.8, 0.8, 'F');
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...VERDE);
    doc.text(label, 15, y);
    y += 5;
  }

  drawRow('Tipo', `${LABEL_TIPO_AGENDAMENTO[agendamento.tipo]}${isTransfer(agendamento.tipo) && diasTour(agendamento).length ? ' + City Tour' : ''}`);
  if (agendamento.clienteNome) drawRow('Cliente', agendamento.clienteNome);

  const etapas = etapasViagem(agendamento);
  if (etapas.length > 1) {
    for (const e of etapas) {
      drawLegLabel(e.titulo.toUpperCase());
      drawRow('Data', formatDate(e.data));
      if (e.hora) drawRow('Hora', horaComTermino(e.hora, e.hora_fim));
      if (e.texto) drawRow(e.rotulo, e.texto);
      if (e.dia !== undefined) {
        const d = respostaDoDia(agendamento, resposta, e.dia);
        const embarque = d.embarque || e.embarque;
        if (embarque) drawRow('Embarque', embarque);
        if (d.roteiro && d.roteiro !== e.texto) drawRow('Pontos', d.roteiro);
      }
    }
  } else {
    drawRow('Data', formatDate(agendamento.data));
    drawRow('Hora', horaComTermino(agendamento.hora, agendamento.hora_fim));
    if (agendamento.destino) drawRow(labelRota(agendamento.tipo), formatarRota(agendamento.destino)!);
    if (agendamento.origem && !isTransfer(agendamento.tipo)) drawRow(labelOrigem(agendamento.tipo), agendamento.origem);
  }

  if (agendamento.observacao) drawRow('Obs.', agendamento.observacao);

  // Financeiro
  if (agendamento.valorCombinado) {
    y += 2;
    doc.setDrawColor(220, 225, 220);
    doc.setLineWidth(0.3);
    doc.line(8, y, W - 8, y);
    y += 5;

    const total = agendamento.valorCombinado;
    const adiant = agendamento.adiantamentoPago ?? 0;
    const saldo = total - adiant;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 100, 100);
    doc.text('Valor total', 10, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text(fmtMoeda(total), W - 10, y, { align: 'right' });
    y += 6;

    if (adiant > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 100, 100);
      doc.text('Adiantamento pago', 10, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...VERDE);
      doc.text(fmtMoeda(adiant), W - 10, y, { align: 'right' });
      y += 6;

      doc.setFillColor(240, 245, 238);
      doc.roundedRect(8, y - 3.5, W - 16, 8, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...AZUL);
      doc.text('Saldo a pagar', 12, y + 1.5);
      doc.setTextColor(180, 80, 20);
      doc.text(fmtMoeda(saldo), W - 12, y + 1.5, { align: 'right' });
      y += 10;
    }
  }

  // Dados do passageiro
  if (resposta) {
    y += 3;
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.6);
    doc.line(8, y, W - 8, y);
    y += 5;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...AZUL);
    doc.text('Dados do Passageiro', 10, y);
    y += 5;

    doc.setFontSize(8.5);
    for (const [label, value] of linhasPassageiro(agendamento, resposta, etapas.length > 1)) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 100, 100);
      doc.text(label, 10, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 30, 30);
      const lines = doc.splitTextToSize(pdfTexto(value), W - valueX - 8);
      doc.text(lines, valueX, y);
      y += lines.length * 4.5 + 1.5;
    }
  }

  // Rodapé — posicionado no final real do conteúdo
  const footerY = H - 10;
  doc.setFillColor(...AZUL);
  doc.rect(0, footerY, W, 10, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, footerY - 1, W, 1, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.text('meuexecutivogramado.com.br  ·  (54) 99243-6396', W / 2, footerY + 6, { align: 'center' });

  return y;
}
