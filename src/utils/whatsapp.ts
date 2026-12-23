import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { diaDoTrecho, diaTour, extraComoTransfer, formatarPassageiros, formatarRota, isTransfer, layoutTipo, trechoExtra, type TrechoAgendamento } from '@/utils/financeiro/agendamento';
import { etapasViagem, locaisDoTrecho, respostaDoDia, vooInformado } from '@/utils/questionario';
import type { Agendamento, QuestionarioResposta, ServicoMotorista } from '@/integrations/firebase/types';

export function generateWhatsAppLink(
  phoneNumber: string,
  type: 'driver' | 'trip',
  details: {
    name: string;
    route: string;
    date?: string;
    time: string;
    vehicle?: string;
    capacity?: number;
    adults?: number;
    children?: number;
  }
): string {
  const cleanPhone = phoneNumber.replace(/\D/g, '');

  const dateFormatted = details.date
    ? details.date.split('-').reverse().join('/')
    : '';

  let message = '';

  if (type === 'driver') {
    message = `Olá ${details.name}! Vi sua disponibilidade de ${details.vehicle} para ${details.route} no dia ${dateFormatted} às ${details.time}. Gostaria de mais informações.`;
  } else {
    message = `Olá ${details.name}! Vi seu repasse de clientes para ${details.route} no dia ${dateFormatted} às ${details.time}. Tenho disponibilidade para realizar o transporte.`;
  }

  const encodedMessage = encodeURIComponent(message);
  return `https://wa.me/55${cleanPhone}?text=${encodedMessage}`;
}

export function generateShareText(driver: {
  origin: string;
  destination: string;
  departure_date: string;
  departure_time: string;
  available_seats: number;
  service_type?: string | null;
  vehicle_info?: string | null;
  additional_info?: string | null;
  has_trailer?: boolean;
  has_rooftop_carrier?: boolean;
}): string {
  const [year, month, day] = driver.departure_date.split('-');
  const dateFormatted = `${day}/${month}/${year}`;

  const serviceLabel =
    driver.service_type === 'ambos'
      ? 'Coletivo e Privativo'
      : driver.service_type
        ? driver.service_type.charAt(0).toUpperCase() + driver.service_type.slice(1)
        : 'Coletivo';

  const extrasParts = [
    driver.has_trailer ? 'Reboque' : '',
    driver.has_rooftop_carrier ? 'Bagageiro' : '',
  ].filter(Boolean).join(' | ');
  const extras = extrasParts ? `\n🔧 ${extrasParts}` : '';
  const obs = driver.additional_info ? `\n📝 ${driver.additional_info}` : '';

  return `🚗 Tenho vagas disponíveis
📍 ${driver.origin} → ${driver.destination}
📅 ${dateFormatted} às ${driver.departure_time}
🪑 ${driver.available_seats} lugar(es) | ${serviceLabel}
🚙 ${driver.vehicle_info || 'Veículo não informado'}${extras}${obs}
📲 Ver e reservar: https://serraconecta-1737c.web.app/drivers`;
}

export function generateTripShareText(trip: {
  origin: string;
  destination: string;
  departure_date: string;
  departure_time: string;
  adults_count: number;
  children_count: number;
  service_type?: string | null;
  baggage_23kg: number;
  baggage_10kg: number;
  baggage_bags: number;
  additional_info?: string | null;
}): string {
  const [year, month, day] = trip.departure_date.split('-');
  const dateFormatted = `${day}/${month}/${year}`;

  const serviceLabel = trip.service_type
    ? trip.service_type.charAt(0).toUpperCase() + trip.service_type.slice(1)
    : 'Coletivo';

  const passengers = trip.children_count > 0
    ? `${trip.adults_count} adulto(s) + ${trip.children_count} criança(s)`
    : `${trip.adults_count} adulto(s)`;

  const baggageParts = [
    trip.baggage_23kg > 0 ? `${trip.baggage_23kg}×23kg` : '',
    trip.baggage_10kg > 0 ? `${trip.baggage_10kg}×10kg` : '',
    trip.baggage_bags > 0 ? `${trip.baggage_bags} bolsa(s)` : '',
  ].filter(Boolean).join(' | ');

  const baggage = baggageParts ? `\n🧳 ${baggageParts}` : '';
  const obs = trip.additional_info ? `\n📝 ${trip.additional_info}` : '';

  return `🧳 Preciso de transporte
📍 ${trip.origin} → ${trip.destination}
📅 ${dateFormatted} às ${trip.departure_time}
👥 ${passengers} | ${serviceLabel}${baggage}${obs}
📲 Ver e aceitar: https://serraconecta-1737c.web.app/trips`;
}

export function generateOwnerWhatsAppLink(
  requesterPhone: string,
  type: 'driver' | 'trip',
  details: {
    requesterName: string;
    route: string;
    date?: string;
    time?: string;
  }
): string {
  const cleanPhone = requesterPhone.replace(/\D/g, '');
  const dateFormatted = details.date
    ? details.date.split('-').reverse().join('/')
    : '';
  const when = details.date && details.time
    ? ` no dia ${dateFormatted} às ${details.time}`
    : '';

  const message = type === 'driver'
    ? `Olá ${details.requesterName}! Aceitei sua solicitação de disponibilidade para ${details.route}${when}. Vamos acertar os detalhes?`
    : `Olá ${details.requesterName}! Aceitei sua solicitação de repasse para ${details.route}${when}. Vamos acertar os detalhes?`;

  return `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(message)}`;
}

export function usuarioWhatsApp(contato?: string) {
  const t = (contato ?? '').trim();
  return /[a-z]/i.test(t) && t.replace(/\D/g, '').length < 8 ? t : undefined;
}

export function numeroWhatsApp(telefone?: string) {
  const bruto = (telefone ?? '').trim();
  if (!bruto || usuarioWhatsApp(bruto)) return '';
  let digitos = bruto.replace(/\D/g, '');
  const internacional = bruto.startsWith('+') || digitos.startsWith('00');
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (!internacional && digitos.startsWith('0') && digitos.length >= 11) digitos = digitos.replace(/^0+/, '');
  if (!internacional && (digitos.length === 10 || digitos.length === 11)) digitos = `55${digitos}`;
  return digitos.length >= 8 ? digitos : '';
}

export function linkWhatsApp(telefone: string | undefined, mensagem: string): string {
  const digitos = numeroWhatsApp(telefone);
  const texto = encodeURIComponent(mensagem);
  return digitos ? `https://wa.me/${digitos}?text=${texto}` : `https://api.whatsapp.com/send?text=${texto}`;
}

export function mensagemMotorista(s: ServicoMotorista, motorista: string, principal: boolean): string {
  const primeiro = (n?: string) => n?.trim().split(' ')[0];
  const d = new Date(`${s.data}T12:00:00`);
  const dia = format(d, 'EEEE, dd/MM', { locale: ptBR });
  const tour = /tour|passeio/i.test(s.tipo);
  const servico = tour ? `o seu ${s.tipo === 'City Tour' ? 'City Tour' : 'passeio'}`
    : s.trecho === 'IN' ? 'o seu transfer de chegada' : s.trecho === 'OUT' ? 'o seu transfer de volta' : 'o seu transfer';
  const linhas = [
    `📅 ${dia.charAt(0).toUpperCase()}${dia.slice(1)} às ${s.hora}${s.hora_fim ? ` (até ${s.hora_fim})` : ''}`,
    s.rota ? `${tour ? '🗺️' : '📍'} ${s.rota}` : '',
    s.embarque ? `🏨 Embarque: ${s.embarque}` : '',
    s.hotel && !tour ? `🏨 Destino: ${s.hotel}` : '',
    s.voo ? `✈️ Voo ${s.voo}` : '',
  ].filter(Boolean);
  const abertura = principal
    ? `Olá${primeiro(s.cliente_nome) ? `, ${primeiro(s.cliente_nome)}` : ''}! Tudo bem? 😊\nSou ${primeiro(motorista)}, motorista da Meu Executivo Gramado, e vou fazer ${servico}:`
    : `Olá! Tudo bem? 😊\nSou ${primeiro(motorista)}, motorista da Meu Executivo Gramado, e vou fazer ${servico.replace('o seu', 'o')}${s.cliente_nome ? ` de ${s.cliente_nome}` : ''}:`;
  const fecho = 'Este é o meu contato direto: se tiver qualquer dúvida, é só me chamar por aqui.';
  return [abertura, '', ...linhas, '', fecho].join('\n');
}

export const LINK_AVALIACAO_GOOGLE = 'https://g.page/r/CVidCWkl0ZCJEAE/review';

export function mensagemAvaliacao(a: Agendamento, assinatura: string): string {
  const primeiro = a.clienteNome?.trim().split(' ')[0];
  const layout = layoutTipo(a.tipo);
  const tour = layout === 'transfer' && (a.city_tours?.length || a.city_tour);
  const servico = layout === 'transfer' ? (tour ? 'transfer e city tour' : 'transfer') : layout === 'passeio' ? 'passeio' : 'atendimento';
  return [
    `Olá${primeiro ? `, ${primeiro}` : ''}! 😊`,
    '',
    `Obrigado por escolher a Meu Executivo Gramado para o seu ${servico} na Serra Gaúcha. Foi um prazer receber você!`,
    '',
    'Uma avaliação no Google ajuda muito o nosso trabalho e outras pessoas a nos encontrarem. Leva menos de um minuto:',
    '',
    `⭐ ${LINK_AVALIACAO_GOOGLE}`,
    '',
    'E se algo não saiu como você esperava, responda esta mensagem. Queremos saber para melhorar.',
    '',
    'Até a próxima vinda à Serra! 🚗',
    assinatura,
  ].join('\n');
}

export function generateQuestionarioLink(agendamentoId: string): string {
  return `https://app.meuexecutivogramado.com.br/q/${agendamentoId}`;
}

function formatarDataBR(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function generateQuestionarioWhatsApp(agendamento: Agendamento): string {
  const link = generateQuestionarioLink(agendamento.id!);
  const primeiroNome = agendamento.clienteNome?.split(' ')[0];
  const saudacao = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';

  const quando = (data: string, hora?: string) => `${formatarDataBR(data)}${hora ? ` às ${hora}` : ''}`;
  const etapas = etapasViagem(agendamento);
  const detalhes = etapas.length > 1
    ? etapas.map(e => `${e.emoji} *${e.titulo}:* ${quando(e.data, e.hora)}${e.texto ? `\n     ${e.texto}` : ''}`).join('\n')
    : `*${quando(agendamento.data, agendamento.hora)}*`;

  const message =
    `${saudacao} 👋\n\n` +
    `Para confirmarmos os detalhes do seu transporte, pedimos que preencha o formulário abaixo:\n\n` +
    `${detalhes}\n\n` +
    `${link}\n\n` +
    `Por favor, preencha com o *nome completo* e confira a quantidade de passageiros. Ao final, você lê e assina o *contrato*. Depois de conferirmos os dados, enviamos o link para baixar o contrato assinado e o voucher. 🎫\n\n` +
    `Obrigado! 🙏`;

  return linkWhatsApp(agendamento.clienteTelefone, message);
}

export function mensagemLembrete(a: Agendamento, assinatura: string): string {
  const primeiro = a.clienteNome?.trim().split(' ')[0];
  const etapas = etapasViagem(a);
  const quando = (etapas.length ? etapas : [{ data: a.data, hora: a.hora }])
    .map(e => formatarDataBR(e.data).slice(0, 5)).filter((d, i, l) => l.indexOf(d) === i).join(', ');
  return [
    `Olá${primeiro ? `, ${primeiro}` : ''}! Tudo bem? 😊`,
    '',
    `Passando para lembrar do formulário da sua reserva (${quando}). Leva poucos minutos e assim deixamos tudo pronto para você:`,
    '',
    generateQuestionarioLink(a.id!),
    '',
    'Qualquer dúvida, é só me chamar por aqui.',
    assinatura,
  ].join('\n');
}

export type MensagemContrato = 'correcao' | 'aceite' | 'assinado';

export function mensagemContrato(tipo: MensagemContrato, agendamentoId: string, nome?: string): string {
  const primeiroNome = nome?.trim().split(' ')[0];
  const texto = {
    correcao: 'Conferimos os dados do seu agendamento e precisamos que você corrija uma informação. Abra o link, confira nome completo, passageiros e demais dados, e aceite o contrato novamente:',
    aceite: 'O contrato do seu agendamento foi atualizado. Abra o link, leia e, se estiver tudo certo, assine no final da página:',
    assinado: 'Seu contrato está assinado! ✅ Abra o link para baixar o contrato e o voucher:',
  }[tipo];
  return `${primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} 😊\n\n${texto}\n\n${generateQuestionarioLink(agendamentoId)}`;
}

export function formatPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  const match = cleaned.match(/^(\d{2})(\d{5})(\d{4})$/);
  
  if (match) {
    return `(${match[1]}) ${match[2]}-${match[3]}`;
  }
  
  return phone;
}
export function mensagemConfirmacao(
  a: Agendamento,
  leg: TrechoAgendamento,
  r: QuestionarioResposta | null,
  assinatura: string,
): string {
  const t = diaTour(a, leg);
  if (t) {
    const dia = diaDoTrecho(a, leg);
    const d = respostaDoDia(a, r, dia);
    const embarque = d.embarque || (isTransfer(a.tipo) && dia === 0 && !r?.dias_tour ? r?.hotel : undefined) || t.embarque;
    return mensagemConfirmacao(
      {
        ...a, tipo: 'passeio', data: t.data, hora: t.hora, hora_fim: t.hora_fim, destino: t.roteiro, origem: t.embarque,
        ida_e_volta: false, city_tour: undefined, city_tours: undefined,
      },
      undefined,
      r && { ...r, ponto_embarque: embarque, hotel: undefined, dias_tour: undefined },
      assinatura,
    );
  }
  const extra = trechoExtra(a, leg);
  if (extra) {
    return mensagemConfirmacao(
      extraComoTransfer(a, extra), undefined, r && { ...r, num_voo: undefined, horario_voo: undefined }, assinatura,
    );
  }
  const volta = leg === 'volta';
  const data = volta ? a.data_volta! : a.data;
  const hora = volta ? a.hora_volta : a.hora;
  const d = new Date(`${data}T12:00:00`);
  const outroAno = d.getFullYear() !== new Date().getFullYear();
  const dia = format(d, outroAno ? 'EEEE, dd/MM/yyyy' : 'EEEE, dd/MM', { locale: ptBR });
  const horario = hora && a.hora_fim && !volta ? ` das ${hora} às ${a.hora_fim}` : hora ? ` às ${hora}` : '';
  const quando = `${dia.charAt(0).toUpperCase()}${dia.slice(1)}${horario}`;

  const primeiroNome = (r?.nome || a.clienteNome)?.split(' ')[0];
  const passageiros = r ? formatarPassageiros(r.adultos, r.criancas) : formatarPassageiros(a.adultos, a.criancas);
  const layout = layoutTipo(a.tipo);

  const linhas: string[] = [`📅 ${quando}`];
  let servico: string;
  let fecho: string;

  if (layout === 'transfer') {
    servico = volta ? 'seu transfer de volta' : a.ida_e_volta ? 'seu transfer de chegada' : 'seu transfer';
    const rota = formatarRota(volta ? a.destino_volta : a.destino);
    if (rota) linhas.push(`📍 ${rota}`);
    if (r?.hoteis?.length) {
      const locais = locaisDoTrecho(a, r, volta);
      if (locais.embarque) linhas.push(`🏨 Embarque: ${locais.embarque}`);
      if (locais.hotel) linhas.push(`🏨 Destino: ${locais.hotel}`);
    }
    const voo = vooInformado(a, r, volta);
    const ident = [voo.companhia, voo.numero].filter(Boolean).join(' ');
    if (ident || voo.horario) {
      const chegada = !volta && (!!a.ida_e_volta || a.direcao === 'in');
      const partida = volta || (!a.ida_e_volta && a.direcao === 'out');
      const rotulo = chegada ? 'chegada' : partida ? 'partida' : 'horário';
      linhas.push(`✈️ Voo ${[ident, voo.horario ? `${rotulo} ${voo.horario}` : ''].filter(Boolean).join(', ')}`);
    }
    fecho = (volta ? a.volta_aeroporto : a.ida_aeroporto) === false
      ? 'Está tudo certo? Se precisar alterar o horário ou o endereço, me avise por aqui.'
      : 'Está tudo certo? Se houve alguma alteração no voo ou no horário, me avise por aqui.';
  } else if (layout === 'passeio') {
    servico = 'seu passeio';
    if (a.destino) linhas.push(`🗺️ ${a.destino}`);
    const embarque = r?.ponto_embarque || r?.hotel || a.origem;
    if (embarque) linhas.push(`📍 Embarque: ${embarque}`);
    fecho = 'Está tudo certo? Se precisar alterar algum detalhe, como horário ou local de embarque, me avise por aqui.';
  } else {
    servico = 'nosso serviço';
    if (a.destino) linhas.push(`📝 ${a.destino}`);
    const local = r?.ponto_embarque || a.origem;
    if (local) linhas.push(`📍 ${local}`);
    fecho = 'Está tudo certo? Se precisar alterar algum detalhe, me avise por aqui.';
  }
  if (passageiros) linhas.push(`👥 ${passageiros}`);

  return [
    `${primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} Tudo bem? 😊`,
    `Passando para confirmar ${servico}:`,
    '',
    ...linhas,
    '',
    fecho,
    assinatura,
  ].join('\n');
}
