import { useState, useEffect } from 'react';
import { Building2, Phone, Save, FileText } from 'lucide-react';
import { TERMOS_PADRAO } from '@/utils/contrato';
import { signOut } from 'firebase/auth';
import { auth } from '@/integrations/firebase/client';
import { useUserProfile } from '@/hooks/useUserProfile';
import { useToast } from '@/hooks/use-toast';
import { Header } from '@/components/Header';

export default function ProfilePage() {
  const { profile, loading, updateProfile } = useUserProfile();
  const { toast } = useToast();

  const [agencyName, setAgencyName] = useState('');
  const [phone, setPhone] = useState('');
  const [entradaPct, setEntradaPct] = useState(String(TERMOS_PADRAO.entrada_pct));
  const [horaExtraTour, setHoraExtraTour] = useState(String(TERMOS_PADRAO.hora_extra_tour));
  const [horaExtraTransfer, setHoraExtraTransfer] = useState(String(TERMOS_PADRAO.espera_transfer));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setAgencyName(profile.agency_name || '');
      setPhone(profile.phone || '');
      const termos = { ...TERMOS_PADRAO, ...profile.contrato };
      setEntradaPct(String(termos.entrada_pct));
      setHoraExtraTour(String(termos.hora_extra_tour));
      setHoraExtraTransfer(String(termos.espera_transfer));
    }
  }, [profile]);

  async function handleSave() {
    const contrato = {
      entrada_pct: Number(entradaPct),
      hora_extra_tour: Number(horaExtraTour),
      espera_transfer: Number(horaExtraTransfer),
    };
    if (!(contrato.entrada_pct > 0 && contrato.entrada_pct <= 100) || !(contrato.hora_extra_tour >= 0) || !(contrato.espera_transfer >= 0)) {
      toast({ title: 'Valores do contrato inválidos', description: 'A entrada deve ficar entre 1% e 100%.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ agency_name: agencyName, phone, contrato });
      toast({ title: 'Perfil atualizado!', description: 'Suas informações foram salvas.' });
    } catch {
      toast({ title: 'Erro ao salvar', description: 'Não foi possível salvar o perfil.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Header isLoggedIn={true} userName={profile?.full_name} onLogout={() => signOut(auth)} />
      <div className="max-w-lg mx-auto px-4 py-8 pb-24">
        <h1 className="text-2xl font-bold text-slate-800 mb-6">Meu Perfil</h1>

        {/* Upload de logo desativado (Firebase Storage é pago).
            O hook useUserProfile expõe uploadLogo() quando for reativado.
        <LogoUploadSection profile={profile} onUpload={uploadLogo} />
        */}

        <div className="bg-white rounded-2xl p-6 shadow-sm mb-4 flex flex-col gap-4">
          <div>
            <label className="text-sm font-semibold text-slate-600 flex items-center gap-1.5 mb-1.5">
              <Building2 size={14} /> Nome da Agência
            </label>
            <input
              type="text"
              value={agencyName}
              onChange={e => setAgencyName(e.target.value)}
              placeholder="Ex: Serra Sul Transportes"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-600 flex items-center gap-1.5 mb-1.5">
              <Phone size={14} /> Telefone / WhatsApp
            </label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="(54) 99999-9999"
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm mb-4 flex flex-col gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
              <FileText size={14} /> Contrato
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Valem para os agendamentos criados a partir de agora. Os já criados mantêm os valores da época.
            </p>
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Entrada para reservar (%)</label>
            <input type="number" inputMode="numeric" min={1} max={100} value={entradaPct}
              onChange={e => setEntradaPct(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <p className="text-xs text-slate-400 mt-1">O saldo ({Math.max(0, 100 - Number(entradaPct || 0))}%) é pago no dia do serviço.</p>
          </div>
          <p className="text-xs text-slate-400 -mb-2">A espera no aeroporto é cobrada depois da 1ª hora de atraso.</p>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Hora extra City Tour (R$)</label>
              <input type="number" inputMode="decimal" min={0} value={horaExtraTour}
                onChange={e => setHoraExtraTour(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="flex-1">
              <label className="text-sm font-semibold text-slate-600 mb-1.5 block">Espera no aeroporto (R$/h)</label>
              <input type="number" inputMode="decimal" min={0} value={horaExtraTransfer}
                onChange={e => setHoraExtraTransfer(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white font-semibold py-3 rounded-2xl flex items-center justify-center gap-2 transition-colors disabled:opacity-60">
          <Save size={18} />
          {saving ? 'Salvando...' : 'Salvar Perfil'}
        </button>
      </div>
    </div>
  );
}
