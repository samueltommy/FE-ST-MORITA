import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, KeyRound, UserCheck, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  changePasswordApi,
  getSelfProfileApi,
  updateSelfProfileApi,
} from '../../services/authService';
import {
  PaperFormFooter,
  PaperFormHeader,
  PaperFormModal,
} from '../../features/core1_hrd/PaperFormSheet';
import { useAuthStore } from '../../store/useAuthStore';

interface Props {
  open: boolean;
  initialTab?: 'profile' | 'password';
  onClose: () => void;
}

export const SelfProfileModal: React.FC<Props> = ({
  open,
  initialTab = 'profile',
  onClose,
}) => {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = useState<'profile' | 'password'>(initialTab);

  // Profile fields
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [emergencyContactRelationship, setEmergencyContactRelationship] = useState('');

  // Password fields
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, [open, initialTab]);

  const { data: profile, isLoading, error } = useQuery({
    queryKey: ['selfAuthProfile'],
    queryFn: getSelfProfileApi,
    enabled: open && activeTab === 'profile',
    retry: false,
  });

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || authUser?.name || '');
      setPhoneNumber(profile.phoneNumber || '');
      setAddress(profile.address || '');
      setEmergencyContactPhone(profile.emergencyContactPhone || '');
      setEmergencyContactRelationship(profile.emergencyContactRelationship || '');
    } else if (open && authUser) {
      setFullName(authUser.name || '');
    }
  }, [profile, open, authUser]);

  const updateProfileMut = useMutation({
    mutationFn: () =>
      updateSelfProfileApi({
        fullName: fullName.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
        address: address.trim() || undefined,
        emergencyContactPhone: emergencyContactPhone.trim() || undefined,
        emergencyContactRelationship: emergencyContactRelationship.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Profil karyawan berhasil diperbarui');
      queryClient.invalidateQueries({ queryKey: ['selfAuthProfile'] });
      queryClient.invalidateQueries({ queryKey: ['myEmployeeProfile'] });
      onClose();
    },
  });

  const changePwdMut = useMutation({
    mutationFn: () => changePasswordApi(oldPassword, newPassword),
    onSuccess: () => {
      toast.success('Password berhasil diubah');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    },
  });

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Nama lengkap wajib diisi');
      return;
    }
    updateProfileMut.mutate();
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      toast.error('Password lama dan baru wajib diisi');
      return;
    }
    if (newPassword.length < 6) {
      toast.error('Password baru minimal 6 karakter');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Konfirmasi password baru tidak cocok');
      return;
    }
    changePwdMut.mutate();
  };

  return (
    <PaperFormModal
      open={open}
      toolbarTitle={
        activeTab === 'profile'
          ? 'FORMULIR PEMBARUAN PROFIL MANDIRI KARYAWAN'
          : 'FORMULIR GANTI PASSWORD AKUN PORTAL'
      }
      onClose={onClose}
      maxWidthClass="max-w-[720px]"
    >
      <PaperFormHeader
        title={activeTab === 'profile' ? 'UPDATE PROFILE KARYAWAN' : 'PERUBAHAN KATA SANDI (PASSWORD)'}
      />

      {/* Mode Switcher */}
      <div className="flex items-center gap-2 mb-3">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-black text-xs font-bold cursor-pointer ${
            activeTab === 'profile' ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>Update Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('password')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-black text-xs font-bold cursor-pointer ${
            activeTab === 'password' ? 'bg-slate-900 text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Ganti Password</span>
        </button>
      </div>

      {activeTab === 'profile' ? (
        isLoading ? (
          <div className="py-10 text-center text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Memuat profil dari server...
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-3">
            {error && (
              <div className="border border-amber-500 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Data profil karyawan untuk akun ini belum terhubung penuh di database HRD. Hubungi HRD bila penyimpanan ditolak.
              </div>
            )}
            <div className="border border-black text-xs">
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50">
                  KODE / NIK KARYAWAN
                </div>
                <div className="col-span-8 px-2.5 py-2 font-mono font-semibold bg-slate-50/40">
                  {profile?.employeeCode || '-'} ({profile?.username || authUser?.username || '-'})
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50">
                  EMAIL &amp; DIVISI
                </div>
                <div className="col-span-8 px-2.5 py-2">
                  {profile?.email || authUser?.email || '-'} • <strong>{profile?.department || authUser?.department || '-'}</strong>
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                  NAMA LENGKAP *
                </div>
                <div className="col-span-8 p-1.5">
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                  NO. TELEPON / HP
                </div>
                <div className="col-span-8 p-1.5">
                  <input
                    type="text"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="w-full border border-slate-300 px-2 py-1 text-xs font-mono focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50">
                  ALAMAT DOMISILI
                </div>
                <div className="col-span-8 p-1.5">
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Alamat tempat tinggal saat ini..."
                    className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 border-b border-black">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                  NO. KONTAK DARURAT
                </div>
                <div className="col-span-8 p-1.5">
                  <input
                    type="text"
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full border border-slate-300 px-2 py-1 text-xs font-mono focus:outline-none focus:border-black"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12">
                <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                  HUBUNGAN KONTAK DARURAT
                </div>
                <div className="col-span-8 p-1.5">
                  <input
                    type="text"
                    value={emergencyContactRelationship}
                    onChange={(e) => setEmergencyContactRelationship(e.target.value)}
                    placeholder="Istri / Suami / Orang Tua / Saudara"
                    className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                  />
                </div>
              </div>
            </div>

            <PaperFormFooter formCode="RM-USR-001" />

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updateProfileMut.isPending}
                className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {updateProfileMut.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Profile</span>
              </button>
            </div>
          </form>
        )
      ) : (
        <form onSubmit={handleChangePassword} className="space-y-3">
          <div className="border border-black text-xs">
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                PASSWORD LAMA *
              </div>
              <div className="col-span-8 p-1.5">
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                />
              </div>
            </div>
            <div className="grid grid-cols-12 border-b border-black">
              <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                PASSWORD BARU *
              </div>
              <div className="col-span-8 p-1.5">
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                />
              </div>
            </div>
            <div className="grid grid-cols-12">
              <div className="col-span-4 border-r border-black px-2.5 py-2 font-bold bg-slate-50 flex items-center">
                KONFIRMASI PASSWORD *
              </div>
              <div className="col-span-8 p-1.5">
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full border border-slate-300 px-2 py-1 text-xs focus:outline-none focus:border-black"
                />
              </div>
            </div>
          </div>

          <PaperFormFooter formCode="RM-USR-002" />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-400 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={changePwdMut.isPending}
              className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {changePwdMut.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              <span>Ubah Password</span>
            </button>
          </div>
        </form>
      )}
    </PaperFormModal>
  );
};
