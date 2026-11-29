/**
 * SortWise Civic — Business & Establishment Workspace Modal Launcher.
 * Allows quick access to the Business & Establishment Workspace from the Citizen view / ProfileScreen.
 */

import React from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { X, Building2 } from 'lucide-react';
import { EstablishmentWorkspace } from './EstablishmentWorkspace';
import { MunicipalAccessProfile } from '../../core/services/MunicipalApiClient';

interface EstablishmentWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  accessProfile?: MunicipalAccessProfile | null;
}

export const EstablishmentWorkspaceModal: React.FC<EstablishmentWorkspaceModalProps> = ({
  isOpen,
  onClose,
  user,
  accessProfile,
}) => {
  if (!isOpen) return null;

  // Provide a safe fallback access profile for demo/citizen exploring the establishment portal
  const effectiveProfile: MunicipalAccessProfile = accessProfile || {
    email: user?.email || 'establishment.demo@example.com',
    role: 'ESTABLISHMENT_OWNER',
    permissions: [
      'WORKSPACE_ESTABLISHMENT_ACCESS',
      'ESTABLISHMENT_PROFILE_MANAGE',
      'ESTABLISHMENT_HANDOVER_RECORD',
      'PUBLIC_TRANSPARENCY_VIEW',
    ],
    isMunicipalStaff: false,
    accessibleWardNumbers: [1, 2, 3, 4, 5],
    municipalityId: 'dewas-dmc-mp',
    municipalityName: 'Dewas Municipal Corporation',
    persistenceNotice: 'Local Disk Persistence',
    environmentNotice: 'Demonstration Pilot',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 md:p-6 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-6xl max-h-[95vh] flex flex-col shadow-2xl overflow-hidden relative">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-950 border border-indigo-700/60 flex items-center justify-center text-indigo-400">
              <Building2 size={16} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Business & Establishment Waste Portal</h2>
              <p className="text-[11px] text-slate-400">SWM 2026 Bulk Generator & Commercial Waste Management</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close Portal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <EstablishmentWorkspace
            user={user}
            accessProfile={effectiveProfile}
          />
        </div>
      </div>
    </div>
  );
};
