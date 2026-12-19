import { jsPDF } from 'jspdf';
import { CONTRATADA, type ContratoDoc } from '@/utils/contrato';
import { pdfTexto } from '@/utils/pdfTexto';

const VERDE = [112, 136, 95] as const;
const AZUL = [19, 50, 74] as const;
const CINZA = [110, 110, 110] as const;
const TEXTO = [35, 35, 35] as const;

const W = 210;
const H = 297;
const M = 18;
const LARGURA = W - M * 2;
const ROTULO_W = 58;

interface Imagem { dataUrl: string; w: number; h: number }

function carregarImagem(url: string, zoom = 1): Promise<Imagem> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      const dw = canvas.width * zoom;
      const dh = canvas.height * zoom;
      ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      resolve({ dataUrl: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = reject;
    img.src = url;
  });
}

export async function generateContratoPDF(c: ContratoDoc): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

  const [logo, assinatura, assinaturaCliente] = await Promise.all([
    carregarImagem('/LOGO.png', 1.6).catch(() => null),
    carregarImagem('/assinatura-contratada.png').catch(() => null),
    c.assinaturaCliente ? carregarImagem(c.assinaturaCliente).catch(() => null) : null,
  ]);

  doc.setFillColor(...AZUL);
  doc.rect(0, 0, W, 32, 'F');
  doc.setFillColor(...VERDE);
  doc.rect(0, 32, W, 1.6, 'F');
  if (logo) doc.addImage(logo.dataUrl, 'PNG', M - 2, 5, 22, 22);
  const xNome = logo ? M + 24 : M;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(CONTRATADA.nome_fantasia, xNome, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(190, 210, 185);
  doc.text('Transfer Executivo · Serra Gaúcha', xNome, 21);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.text(CONTRATADA.instagram, W - M, 12, { align: 'right' });
  doc.text(`WhatsApp ${CONTRATADA.whatsapp}`, W - M, 17.5, { align: 'right' });
  doc.text(`CNPJ ${CONTRATADA.cnpj}`, W - M, 23, { align: 'right' });

  let y = 46;
  doc.setTextColor(...AZUL);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CONTRATO DE PRESTAÇÃO DE SERVIÇOS', W / 2, y, { align: 'center' });
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...CINZA);
  doc.text(`Contrato nº ${c.codigo}${c.assinaturaContratada ? '' : ' · PRÉVIA, sem assinatura da contratada'}`, W / 2, y, { align: 'center' });
  y += 10;

  function garantir(altura: number) {
    if (y + altura > H - 20) {
      doc.addPage();
      y = 22;
    }
  }

  function paragrafo(texto: string, recuo = 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...TEXTO);
    const linhas: string[] = doc.splitTextToSize(pdfTexto(texto), LARGURA - recuo);
    for (const linha of linhas) {
      garantir(5);
      doc.text(linha, M + recuo, y);
      y += 5;
    }
    y += 2;
  }

  function parte(rotulo: string, texto: string) {
    garantir(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...VERDE);
    doc.text(rotulo, M, y);
    y += 5;
    paragrafo(texto);
  }

  function item(rotulo: string, valor: string) {
    doc.setFontSize(9.5);
    const linhas: string[] = doc.splitTextToSize(pdfTexto(valor), LARGURA - ROTULO_W - 4);
    garantir(Math.min(linhas.length, 2) * 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...CINZA);
    doc.text(`${pdfTexto(rotulo)}:`, M + 4, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXTO);
    for (const linha of linhas) {
      garantir(4.8);
      doc.text(linha, M + 4 + ROTULO_W, y);
      y += 4.8;
    }
    y += 1.4;
  }

  function sub(texto: string) {
    garantir(10);
    y += 1;
    doc.setFillColor(...VERDE);
    doc.rect(M + 4, y - 3, 1.2, 3.6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...VERDE);
    doc.text(texto.toUpperCase(), M + 7.5, y);
    y += 5.5;
  }

  parte('CONTRATADA', c.contratada);
  parte('CONTRATANTE', c.contratante);
  y += 2;

  for (const clausula of c.clausulas) {
    garantir(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...AZUL);
    doc.text(clausula.titulo, M, y);
    y += 6;
    for (const b of clausula.blocos) {
      if (b.tipo === 'p') paragrafo(b.texto);
      else if (b.tipo === 'sub') sub(b.texto);
      else item(b.rotulo, b.valor);
    }
    y += 2;
  }

  paragrafo(c.fechamento);
  garantir(72);
  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...TEXTO);
  doc.text(c.localData, M, y);
  y += 26;

  const colW = (LARGURA - 12) / 2;
  const xA = M;
  const xB = M + colW + 12;
  const linhaY = y;

  if (assinatura && c.assinaturaContratada) {
    const altura = 22;
    const largura = (assinatura.w / assinatura.h) * altura;
    doc.addImage(assinatura.dataUrl, 'PNG', xA + colW / 2 - largura / 2, linhaY - altura + 3, largura, altura);
  }
  if (assinaturaCliente) {
    const escala = Math.min((colW - 8) / assinaturaCliente.w, 20 / assinaturaCliente.h);
    const largura = assinaturaCliente.w * escala;
    const altura = assinaturaCliente.h * escala;
    doc.addImage(assinaturaCliente.dataUrl, 'PNG', xB + colW / 2 - largura / 2, linhaY - altura + 1, largura, altura);
  }
  doc.setDrawColor(150, 150, 150);
  doc.setLineWidth(0.3);
  doc.line(xA, linhaY, xA + colW, linhaY);
  doc.line(xB, linhaY, xB + colW, linhaY);

  function coluna(x: number, linhas: [string, 'b' | 'n' | 'g'][]) {
    let yy = linhaY + 5;
    for (const [texto, estilo] of linhas) {
      doc.setFont('helvetica', estilo === 'b' ? 'bold' : 'normal');
      doc.setFontSize(estilo === 'g' ? 8 : 9.5);
      if (estilo === 'g') doc.setTextColor(...VERDE);
      else if (estilo === 'b') doc.setTextColor(...AZUL);
      else doc.setTextColor(...TEXTO);
      const partes: string[] = doc.splitTextToSize(pdfTexto(texto), colW);
      doc.text(partes, x, yy);
      yy += partes.length * (estilo === 'g' ? 3.8 : 4.6);
    }
  }

  coluna(xA, [
    ['CONTRATADA', 'b'],
    [CONTRATADA.razao_social, 'n'],
    [`CNPJ ${CONTRATADA.cnpj}`, 'n'],
    ...(c.assinaturaContratada ? [[c.assinaturaContratada, 'g'] as [string, 'g']] : []),
  ]);
  coluna(xB, [
    ['CONTRATANTE', 'b'],
    [`Nome: ${c.cliente.nome}`, 'n'],
    [`CPF: ${c.cliente.cpf}`, 'n'],
    ...(c.cliente.telefone ? [[`Telefone: ${c.cliente.telefone}`, 'n'] as [string, 'n']] : []),
    ...(c.aceite ? [[c.aceite, 'g'] as [string, 'g']] : []),
  ]);

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setDrawColor(...VERDE);
    doc.setLineWidth(0.4);
    doc.line(M, H - 13, W - M, H - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...CINZA);
    doc.text(`${CONTRATADA.nome_fantasia} · ${CONTRATADA.instagram} · CNPJ ${CONTRATADA.cnpj}`, M, H - 8.5);
    doc.text(`${c.codigo} · Página ${i} de ${paginas}`, W - M, H - 8.5, { align: 'right' });
  }

  const nomeArquivo = c.cliente.nome ? c.cliente.nome.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, '-') : c.codigo;
  doc.save(`contrato-${nomeArquivo}${c.assinaturaContratada ? '' : '-previa'}.pdf`);
}
