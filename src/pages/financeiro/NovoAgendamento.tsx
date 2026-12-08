import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PlusCircle, CheckCircle } from 'lucide-react';
import { FinanceiroLayout } from './FinanceiroLayout';
import { AgendamentoForm, type DadosAgendamento } from './AgendamentoForm';
import { salvarAgendamento } from '@/integrations/firebase/financeiro';
import type { Agendamento } from '@/integrations/firebase/types';

export default function NovoAgendamento() {
  const location = useLocation();
  const inicial = (location.state as { inicial?: Partial<Agendamento> } | null)?.inicial;
  return <NovoAgendamentoTela key={location.key} inicial={inicial} />;
}

function NovoAgendamentoTela({ inicial }: { inicial?: Partial<Agendamento> }) {
  const navigate = useNavigate();
  const [sucesso, setSucesso] = useState(false);

  async function handleSalvar(dados: DadosAgendamento) {
    await salvarAgendamento(dados);
    setSucesso(true);
    setTimeout(() => navigate('/financeiro/agenda'), 1200);
  }

  if (sucesso) {
    return (
      <FinanceiroLayout titulo="Novo Compromisso">
        <div className="flex flex-col items-center justify-center gap-4 mt-20">
          <CheckCircle size={56} className="text-green-600" />
          <p className="text-lg font-semibold text-green-700">Compromisso agendado!</p>
        </div>
      </FinanceiroLayout>
    );
  }

  return (
    <FinanceiroLayout titulo="Novo Compromisso" voltar>
      <AgendamentoForm
        inicial={inicial}
        textoBotao="Salvar Compromisso"
        icone={<PlusCircle size={20} />}
        onSalvar={handleSalvar}
      />
    </FinanceiroLayout>
  );
}
