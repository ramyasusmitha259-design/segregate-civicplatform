/**
 * Phase 9 Stage 3B: Dewas Municipal Administration and Ward Management Interface.
 * Product Owner & Municipal Authority Control Panel.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India.
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import React, { useState, useEffect } from 'react';
import {
  Building2,
  Users,
  Shield,
  Layers,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  Filter,
  Plus,
  Edit3,
  X,
  History,
  Lock,
  Unlock,
  ExternalLink,
  Info,
  Calendar,
  UserCheck,
  UserX,
  RefreshCw,
  FileText,
  BadgeAlert,
  ArrowRight,
  ShieldCheck,
  ClipboardCheck,
  TrendingUp,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  MunicipalityProfile,
  WardMasterRecord,
  MunicipalUserProfile,
  WardAssignmentRecord,
  MunicipalAdminAuditEntry,
  MunicipalRole,
  MunicipalPermissionKey,
  MUNICIPAL_ROLE_LABELS,
  PERMISSION_DESCRIPTIONS,
  ROLE_PERMISSIONS,
  hasMunicipalPermission,
  WardStatus,
  WardVerificationStatus,
} from '../../core/types/municipal';
import {
  municipalApiClient,
  MunicipalApiError,
} from '../../core/services/MunicipalApiClient';
import { Button } from '../../ui/components/Button';

interface MunicipalAdminModalProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenDataRegistry?: () => void;
  onOpenIntelligence?: () => void;
  onOpenWardOperations?: () => void;
  onOpenCivicIssues?: () => void;
}

export const MunicipalAdminModal: React.FC<MunicipalAdminModalProps> = ({
  user,
  onClose,
  onOpenDataRegistry,
  onOpenIntelligence,
  onOpenWardOperations,
  onOpenCivicIssues,
}) => {
  // Active Tab: 'profile' | 'wards' | 'assignments' | 'matrix' | 'audit_log'
  const [activeTab, setActiveTab] = useState<'profile' | 'wards' | 'assignments' | 'matrix' | 'audit_log'>('profile');

  // Server-verified role and scope (never trusted from client persona selection)
  const [verifiedRole, setVerifiedRole] = useState<MunicipalRole>('CITIZEN');
  const [persistenceNotice, setPersistenceNotice] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [accessError, setAccessError] = useState<{ status: number; message: string } | null>(null);

  // Core State loaded from authenticated server endpoints
  const [profile, setProfile] = useState<MunicipalityProfile | null>(null);
  const [wards, setWards] = useState<WardMasterRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<MunicipalUserProfile[]>([]);
  const [assignments, setAssignments] = useState<WardAssignmentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<MunicipalAdminAuditEntry[]>([]);

  // Filtering & Search
  const [wardSearchQuery, setWardSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<string>('ALL');

  // Edit Municipality Profile Modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState({
    headquartersAddress: '',
    areaSqKm: 50.15,
    baselinePopulation: 289550,
    baselineHouseholds: 60000,
    nodalOfficerName: '',
    nodalOfficerEmail: '',
    nodalOfficerPhone: '',
    reason: '',
  });

  // Edit Ward Modal
  const [selectedWardForEdit, setSelectedWardForEdit] = useState<WardMasterRecord | null>(null);
  const [wardEditForm, setWardEditForm] = useState<{
    officialWardName: string;
    administrativeIdentifier: string;
    wardStatus: WardStatus;
    verificationStatus: WardVerificationStatus;
    notes: string;
    reason: string;
  }>({
    officialWardName: '',
    administrativeIdentifier: '',
    wardStatus: 'ACTIVE',
    verificationStatus: 'PROVISIONAL',
    notes: '',
    reason: '',
  });

  // Assign Officer Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignForm, setAssignForm] = useState<{
    userId: string;
    role: 'WARD_OFFICER' | 'SANITARY_INSPECTOR';
    assignedWards: number[];
    assignedZones: number[];
    effectiveFrom: string;
    reason: string;
  }>({
    userId: '',
    role: 'WARD_OFFICER',
    assignedWards: [],
    assignedZones: [1],
    effectiveFrom: new Date().toISOString().split('T')[0],
    reason: '',
  });

  // Notifications
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const reloadData = async () => {
    setLoading(true);
    setAccessError(null);
    try {
      const [profileRes, wardsRes, assignmentsRes] = await Promise.all([
        municipalApiClient.getMunicipalityProfile(user),
        municipalApiClient.getAdminWards(user),
        municipalApiClient.getAdminAssignments(user),
      ]);
      setProfile(profileRes.profile);
      setVerifiedRole(profileRes.userRole);
      setPersistenceNotice(profileRes.persistenceNotice || '');
      setWards(wardsRes.wards);
      setAssignments(assignmentsRes.assignments);

      // Staff directory & audit logs are loaded only if role holds permission (graceful 403 skip)
      if (
        hasMunicipalPermission(profileRes.userRole, 'WARD_OFFICER_ASSIGN') ||
        hasMunicipalPermission(profileRes.userRole, 'WARD_ISSUES_REVIEW')
      ) {
        try {
          const staffRes = await municipalApiClient.getAdminStaff(user);
          setStaffUsers(staffRes.staff);
        } catch {
          setStaffUsers([]);
        }
      } else {
        setStaffUsers([]);
      }

      if (
        hasMunicipalPermission(profileRes.userRole, 'MUNICIPAL_REPORTS_REVIEW') ||
        hasMunicipalPermission(profileRes.userRole, 'PLATFORM_METRICS_VIEW')
      ) {
        try {
          const auditRes = await municipalApiClient.getAdminAuditLogs(user);
          setAuditLogs(auditRes.auditLogs);
        } catch {
          setAuditLogs([]);
        }
      } else {
        setAuditLogs([]);
      }
    } catch (err: any) {
      if (err instanceof MunicipalApiError && (err.isUnauthorized || err.isForbidden)) {
        setAccessError({ status: err.status, message: err.message });
      } else {
        setNotification({
          type: 'error',
          message: err?.message || 'Failed to load municipal administration data from server.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadData();
  }, [user]);

  const simulatedRole = verifiedRole;

  // Open Edit Profile
  const handleOpenEditProfile = () => {
    if (!profile) return;
    setEditProfileForm({
      headquartersAddress: profile.headquartersAddress,
      areaSqKm: profile.areaSqKm,
      baselinePopulation: profile.baselinePopulation,
      baselineHouseholds: profile.baselineHouseholds,
      nodalOfficerName: profile.nodalOfficerContact?.name || '',
      nodalOfficerEmail: profile.nodalOfficerContact?.email || '',
      nodalOfficerPhone: profile.nodalOfficerContact?.phone || '',
      reason: '',
    });
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProfileForm.reason.trim()) {
      setNotification({ type: 'error', message: 'A reason is mandatory for updating municipality profile.' });
      return;
    }
    setSubmitting(true);
    try {
      await municipalApiClient.updateMunicipalityProfile(
        {
          headquartersAddress: editProfileForm.headquartersAddress,
          areaSqKm: Number(editProfileForm.areaSqKm),
          baselinePopulation: Number(editProfileForm.baselinePopulation),
          baselineHouseholds: Number(editProfileForm.baselineHouseholds),
          nodalOfficerContact: {
            name: editProfileForm.nodalOfficerName,
            designation: 'Nodal Officer - Solid Waste Management',
            email: editProfileForm.nodalOfficerEmail,
            phone: editProfileForm.nodalOfficerPhone,
          },
        },
        editProfileForm.reason,
        user
      );
      setNotification({ type: 'success', message: 'Municipality profile updated on server and logged in administrative audit.' });
      setIsEditProfileOpen(false);
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Failed to update profile on server.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Ward
  const handleOpenEditWard = (w: WardMasterRecord) => {
    setSelectedWardForEdit(w);
    setWardEditForm({
      officialWardName: w.officialWardName,
      administrativeIdentifier: w.administrativeIdentifier || '',
      wardStatus: w.wardStatus,
      verificationStatus: w.verificationStatus,
      notes: w.notes,
      reason: '',
    });
  };

  const handleSaveWard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWardForEdit) return;
    if (!wardEditForm.reason.trim()) {
      setNotification({ type: 'error', message: 'A mandatory reason is required for any ward modification.' });
      return;
    }

    setSubmitting(true);
    try {
      await municipalApiClient.updateAdminWard(
        selectedWardForEdit.wardNumber,
        {
          officialWardName: wardEditForm.officialWardName.trim(),
          administrativeIdentifier: wardEditForm.administrativeIdentifier.trim() || null,
          wardStatus: wardEditForm.wardStatus,
          verificationStatus: wardEditForm.verificationStatus,
          notes: wardEditForm.notes.trim(),
        },
        wardEditForm.reason,
        user
      );
      setNotification({
        type: 'success',
        message: `Ward ${selectedWardForEdit.wardNumber} (${wardEditForm.officialWardName}) updated on server.`,
      });
      setSelectedWardForEdit(null);
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Failed to update ward on server.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Open Assign Modal
  const handleOpenAssignModal = () => {
    const defaultUser = staffUsers.find((u) => u.role === 'WARD_OFFICER') || staffUsers[0];
    setAssignForm({
      userId: defaultUser?.userId || '',
      role: defaultUser?.role === 'SANITARY_INSPECTOR' ? 'SANITARY_INSPECTOR' : 'WARD_OFFICER',
      assignedWards: [1, 2, 3],
      assignedZones: [1],
      effectiveFrom: new Date().toISOString().split('T')[0],
      reason: '',
    });
    setIsAssignModalOpen(true);
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignForm.userId) {
      setNotification({ type: 'error', message: 'Please select a staff user.' });
      return;
    }
    if (assignForm.assignedWards.length === 0) {
      setNotification({ type: 'error', message: 'Please select at least one ward.' });
      return;
    }
    if (!assignForm.reason.trim()) {
      setNotification({ type: 'error', message: 'A reason is mandatory for officer ward assignment.' });
      return;
    }

    setSubmitting(true);
    try {
      await municipalApiClient.createAdminAssignment(
        {
          userId: assignForm.userId,
          role: assignForm.role,
          assignedWards: assignForm.assignedWards,
          assignedZones: assignForm.assignedZones,
          effectiveFrom: assignForm.effectiveFrom,
          reason: assignForm.reason,
        },
        user
      );
      setNotification({
        type: 'success',
        message: `Officer assignment saved on server for wards [${assignForm.assignedWards.join(', ')}].`,
      });
      setIsAssignModalOpen(false);
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Failed to assign officer on server.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Revoke Assignment
  const handleRevokeAssignment = async (assignmentId: string) => {
    const reason = prompt('Please enter the mandatory reason for revoking this assignment:');
    if (!reason || !reason.trim()) return;

    setSubmitting(true);
    try {
      await municipalApiClient.revokeAdminAssignment(assignmentId, reason, user);
      setNotification({ type: 'success', message: 'Assignment revoked on server and logged.' });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Failed to revoke assignment on server.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered Wards calculation (wards are already jurisdiction-scoped by server)
  const filteredWards = wards.filter((w) => {
    const matchesSearch =
      wardSearchQuery === '' ||
      w.officialWardName.toLowerCase().includes(wardSearchQuery.toLowerCase()) ||
      w.wardNumber.toString() === wardSearchQuery.trim() ||
      (w.administrativeIdentifier && w.administrativeIdentifier.toLowerCase().includes(wardSearchQuery.toLowerCase())) ||
      w.notes.toLowerCase().includes(wardSearchQuery.toLowerCase());

    const matchesZone = zoneFilter === 'ALL' || w.zoneNumber.toString() === zoneFilter;
    const matchesStatus = statusFilter === 'ALL' || w.wardStatus === statusFilter;
    const matchesVerification = verificationFilter === 'ALL' || w.verificationStatus === verificationFilter;

    return matchesSearch && matchesZone && matchesStatus && matchesVerification;
  });

  const canManageProfile = hasMunicipalPermission(verifiedRole, 'MUNICIPALITY_PROFILE_MANAGE');
  const canManageWards = hasMunicipalPermission(verifiedRole, 'WARD_MASTER_MANAGE');
  const canAssignOfficers = hasMunicipalPermission(verifiedRole, 'WARD_OFFICER_ASSIGN');

  if (accessError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex items-center justify-center mx-auto text-amber-400">
            <Lock size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">
            {accessError.status === 401 ? 'Sign-In Required' : 'Administrator Access Restricted'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">{accessError.message}</p>
          <Button variant="outline" size="sm" fullWidth onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-950/80 border border-teal-700/60 flex items-center justify-center text-teal-400 shrink-0">
              <Building2 size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-white">Dewas Municipal Administration</h1>
                <span className="text-[10px] font-semibold bg-teal-950 text-teal-300 border border-teal-700/60 px-2 py-0.5 rounded-full">
                  Ward Master &amp; RBAC
                </span>
                <span className="text-[10px] font-medium bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                  Scoped Wards: {wards.length}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Administrative hierarchy, ward allocations, and server-enforced role governance under SWM Rules 2026
                {persistenceNotice ? ` • ${persistenceNotice}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {onOpenDataRegistry && (
              <button
                type="button"
                onClick={onOpenDataRegistry}
                title="Switch to Municipal Data Registry"
                className="px-2.5 py-1.5 rounded-xl bg-amber-950/80 border border-amber-700/60 text-amber-300 hover:bg-amber-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Layers size={14} />
                <span className="hidden md:inline">Data Registry</span>
              </button>
            )}
            {onOpenIntelligence && (
              <button
                type="button"
                onClick={onOpenIntelligence}
                title="Switch to Municipal Waste Intelligence Dashboard"
                className="px-2.5 py-1.5 rounded-xl bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <TrendingUp size={14} />
                <span className="hidden md:inline">Intelligence</span>
              </button>
            )}
            {onOpenWardOperations && (
              <button
                type="button"
                onClick={onOpenWardOperations}
                title="Switch to Ward Operations & Field Inspections"
                className="px-2.5 py-1.5 rounded-xl bg-cyan-950/80 border border-cyan-700/60 text-cyan-300 hover:bg-cyan-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <ClipboardCheck size={14} />
                <span className="hidden md:inline">Ward Operations</span>
              </button>
            )}
            {onOpenCivicIssues && (
              <button
                type="button"
                onClick={onOpenCivicIssues}
                title="Switch to Civic Waste Issues Management"
                className="px-2.5 py-1.5 rounded-xl bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 hover:bg-indigo-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <FileText size={14} />
                <span className="hidden md:inline">Civic Issues</span>
              </button>
            )}
            <button
              type="button"
              onClick={reloadData}
              disabled={loading || submitting}
              title="Refresh from server"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Security & Government Identity Dependency Notification */}
        <div className="px-6 py-2.5 bg-amber-950/30 border-b border-amber-800/50 flex flex-wrap items-center justify-between text-xs text-amber-200 gap-2 shrink-0">
          <div className="flex items-start gap-2 max-w-4xl">
            <BadgeAlert size={15} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-tight">
              <span className="font-bold">Server-Enforced RBAC &amp; Pilot Notice: </span>
              All permissions and ward scopes are verified server-side from your authenticated Firebase token.
              Production municipal deployment requires federated government SSO (e.g. Jan Parichay / DigiLocker / NIC mail).
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-1">
            <ShieldCheck size={13} className="text-emerald-400" />
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Verified Role:</span>
            <span className="text-xs font-bold text-emerald-400">
              {MUNICIPAL_ROLE_LABELS[verifiedRole]?.label || verifiedRole}
            </span>
          </div>
        </div>

        {/* Global Alert Notification */}
        {notification && (
          <div
            className={`px-6 py-2 text-xs flex items-center justify-between border-b ${
              notification.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-800 text-emerald-200'
                : notification.type === 'error'
                ? 'bg-red-950/70 border-red-800 text-red-200'
                : 'bg-amber-950/70 border-amber-800 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {notification.type === 'success' ? (
                <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle size={14} className="shrink-0 text-amber-400" />
              )}
              <span>{notification.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-xs font-bold px-2 py-0.5 rounded hover:bg-black/20"
            >
              ✕
            </button>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="px-6 py-3 bg-slate-900/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'profile'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Building2 size={14} />
              <span>Municipality Profile</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('wards')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'wards'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Layers size={14} />
              <span>Ward Master ({wards.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('assignments')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'assignments'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Users size={14} />
              <span>Ward Assignments ({assignments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'matrix'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Shield size={14} />
              <span>Role-Permission Matrix</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit_log')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'audit_log'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <History size={14} />
              <span>Admin Audit Trail</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${MUNICIPAL_ROLE_LABELS[simulatedRole].badgeColor}`}
            >
              Role: {MUNICIPAL_ROLE_LABELS[simulatedRole].label}
            </span>
            {simulatedRole === 'WARD_OFFICER' || simulatedRole === 'SANITARY_INSPECTOR' ? (
              <span className="text-[10px] text-cyan-400 bg-cyan-950/80 border border-cyan-700/60 px-2 py-0.5 rounded">
                Scope: Wards [{wards.map((w) => w.wardNumber).join(', ')}]
              </span>
            ) : null}
          </div>
        </div>

        {/* Modal Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* ================================================================ */}
          {/* TAB 1: MUNICIPALITY PROFILE */}
          {/* ================================================================ */}
          {activeTab === 'profile' && profile && (
            <div className="space-y-6">
              {/* Profile Card Header */}
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/60">
                        {profile.administrativeStatus}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">ID: {profile.municipalityId}</span>
                    </div>
                    <h2 className="text-xl font-bold text-white">{profile.municipalityName}</h2>
                    <p className="text-xs text-slate-400 flex items-center gap-1.5">
                      <MapPin size={13} className="text-emerald-400 shrink-0" />
                      <span>{profile.district} District, {profile.state}, India • {profile.localBodyType}</span>
                    </p>
                  </div>

                  {canManageProfile && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleOpenEditProfile}
                      className="text-xs flex items-center gap-1.5 font-semibold py-1.5"
                    >
                      <Edit3 size={13} />
                      <span>Edit Municipality Profile</span>
                    </Button>
                  )}
                </div>

                {/* Key Geographic & Demographic Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Registered Wards</span>
                    <span className="text-lg font-bold text-white">{profile.registeredWardCount} Wards</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">{profile.administrativeZonesCount} Administrative Zones</span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Geographic Area</span>
                    <span className="text-lg font-bold text-white">{profile.areaSqKm} sq km</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Municipal Corporation limits</span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Baseline Population</span>
                    <span className="text-lg font-bold text-white">{profile.baselinePopulation.toLocaleString()}</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Census baseline</span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Estimated Households</span>
                    <span className="text-lg font-bold text-white">{profile.baselineHouseholds.toLocaleString()}</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Under D2D collection</span>
                  </div>
                </div>

                {/* Additional Details */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">
                      Headquarters Address
                    </span>
                    <p className="text-slate-300 text-[11px] leading-relaxed">{profile.headquartersAddress}</p>
                  </div>

                  {profile.nodalOfficerContact && (
                    <div className="space-y-1">
                      <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">
                        Nodal Officer (SWM) Contact
                      </span>
                      <p className="text-slate-200 font-semibold text-[11px]">{profile.nodalOfficerContact.name}</p>
                      <p className="text-slate-400 text-[10px] font-mono">
                        {profile.nodalOfficerContact.email} • {profile.nodalOfficerContact.phone}
                      </p>
                    </div>
                  )}
                </div>

                {/* Official Sources Citation Bar */}
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-400 gap-2">
                  <span className="font-semibold text-slate-300">Verified Official Portals:</span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <a
                      href="https://dmcward.info/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 underline underline-offset-2"
                    >
                      <span>dmcward.info (45 Wards)</span>
                      <ExternalLink size={10} />
                    </a>
                    <span>•</span>
                    <a
                      href="https://dewas.nic.in/en/local-bodies-administration/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 underline underline-offset-2"
                    >
                      <span>dewas.nic.in (District Administration)</span>
                      <ExternalLink size={10} />
                    </a>
                  </div>
                </div>
              </div>

              {/* Profile Update History */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <History size={14} className="text-emerald-400" />
                  <span>Profile Update & Delimitation Audit Trail ({profile.profileUpdateHistory?.length || 0})</span>
                </h3>

                <div className="space-y-2">
                  {(profile.profileUpdateHistory || []).map((audit) => (
                    <div
                      key={audit.id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{audit.changeSummary}</span>
                          <span className="text-[10px] text-emerald-400 bg-emerald-950 px-1.5 py-0.5 rounded font-mono">
                            {audit.actorRole}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(audit.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Reason: </span>
                        {audit.reason}
                      </p>
                      <div className="text-[10px] text-slate-500 font-mono">Actor: {audit.actorEmail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 2: WARD MASTER MANAGEMENT */}
          {/* ================================================================ */}
          {activeTab === 'wards' && (
            <div className="space-y-4">
              {/* Scope Notification for Scoped Officers */}
              {(simulatedRole === 'WARD_OFFICER' || simulatedRole === 'SANITARY_INSPECTOR') && (
                <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-800/60 text-xs text-cyan-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-cyan-400 shrink-0" />
                    <span>
                      Access Scoped: As a <span className="font-bold">{MUNICIPAL_ROLE_LABELS[simulatedRole].label}</span>,
                      your view is strictly limited to your assigned wards: [{wards.map((w) => w.wardNumber).join(', ')}].
                    </span>
                  </div>
                </div>
              )}

              {/* Search & Filter Toolbar */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="sm:col-span-2 relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Search ward number, official name, administrative ID, notes..."
                    value={wardSearchQuery}
                    onChange={(e) => setWardSearchQuery(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <select
                    value={zoneFilter}
                    onChange={(e) => setZoneFilter(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Zones (1 to 8)</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((z) => (
                      <option key={z} value={z.toString()}>
                        Zone {z}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <select
                    value={verificationFilter}
                    onChange={(e) => setVerificationFilter(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Verification States</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="PROVISIONAL">Provisional</option>
                    <option value="CORRECTION_REQUIRED">Correction Required</option>
                  </select>
                </div>
              </div>

              {/* Wards Roster Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3 font-semibold text-slate-300">Ward #</th>
                      <th className="p-3 font-semibold text-slate-300">Official Ward Name</th>
                      <th className="p-3 font-semibold text-slate-300">Admin Identifier</th>
                      <th className="p-3 font-semibold text-slate-300">Zone</th>
                      <th className="p-3 font-semibold text-slate-300">Verification</th>
                      <th className="p-3 font-semibold text-slate-300">Status</th>
                      <th className="p-3 font-semibold text-slate-300">Households / Pop</th>
                      <th className="p-3 font-semibold text-slate-300 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] text-slate-300">
                    {filteredWards.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-500">
                          No matching wards found in your authorized jurisdiction.
                        </td>
                      </tr>
                    ) : (
                      filteredWards.map((w) => (
                        <tr key={w.wardNumber} className="hover:bg-slate-900/60 transition-colors">
                          <td className="p-3 font-bold text-white">
                            Ward {w.wardNumber}
                          </td>

                          <td className="p-3 font-sans font-semibold text-white">
                            {w.officialWardName}
                          </td>

                          <td className="p-3 font-mono">
                            {w.administrativeIdentifier ? (
                              <span className="text-emerald-400 bg-emerald-950/60 border border-emerald-700/60 px-1.5 py-0.5 rounded text-[10px]">
                                {w.administrativeIdentifier}
                              </span>
                            ) : (
                              <span className="text-slate-500 italic">Pending Gazette</span>
                            )}
                          </td>

                          <td className="p-3 text-slate-400">
                            Zone {w.zoneNumber}
                          </td>

                          <td className="p-3">
                            <span
                              className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase ${
                                w.verificationStatus === 'VERIFIED'
                                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                                  : w.verificationStatus === 'PROVISIONAL'
                                  ? 'bg-amber-950 text-amber-300 border-amber-700'
                                  : 'bg-rose-950 text-rose-300 border-rose-700'
                              }`}
                            >
                              {w.verificationStatus}
                            </span>
                          </td>

                          <td className="p-3">
                            <span
                              className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                                w.wardStatus === 'ACTIVE'
                                  ? 'text-emerald-400 bg-emerald-950/40'
                                  : 'text-amber-400 bg-amber-950/40'
                              }`}
                            >
                              {w.wardStatus}
                            </span>
                          </td>

                          <td className="p-3 font-sans text-slate-400">
                            {w.totalHouseholds?.toLocaleString() || '—'} HH / {w.populationEstimate?.toLocaleString() || '—'}
                          </td>

                          <td className="p-3 text-right">
                            {canManageWards ? (
                              <button
                                type="button"
                                onClick={() => handleOpenEditWard(w)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-sans text-slate-200 hover:text-white transition-colors"
                              >
                                Edit / Verify
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-600 font-sans">Read Only</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 3: STAFF & WARD ASSIGNMENTS */}
          {/* ================================================================ */}
          {activeTab === 'assignments' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Staff Roster & Ward Assignment Allocation</h3>
                  <p className="text-xs text-slate-400">
                    Assign Ward Officers and Sanitary Inspectors to specific administrative wards with audit tracking.
                  </p>
                </div>

                {canAssignOfficers && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleOpenAssignModal}
                    className="text-xs flex items-center gap-1.5 font-semibold py-1.5"
                  >
                    <Plus size={14} />
                    <span>Assign Staff to Wards</span>
                  </Button>
                )}
              </div>

              {/* Active Assignments Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3 font-semibold text-slate-300">Staff Member</th>
                      <th className="p-3 font-semibold text-slate-300">Role</th>
                      <th className="p-3 font-semibold text-slate-300">Assigned Wards</th>
                      <th className="p-3 font-semibold text-slate-300">Effective From</th>
                      <th className="p-3 font-semibold text-slate-300">Status</th>
                      <th className="p-3 font-semibold text-slate-300">Assigned By</th>
                      <th className="p-3 font-semibold text-slate-300 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] text-slate-300">
                    {assignments.map((asgn) => (
                      <tr key={asgn.assignmentId} className="hover:bg-slate-900/60 transition-colors">
                        <td className="p-3 font-sans">
                          <div className="font-bold text-white">{asgn.userName}</div>
                          <div className="text-[10px] text-slate-400">{asgn.userEmail}</div>
                        </td>

                        <td className="p-3">
                          <span
                            className={`text-[9px] font-bold px-2 py-0.5 rounded border uppercase ${
                              asgn.role === 'WARD_OFFICER'
                                ? 'bg-cyan-950 text-cyan-300 border-cyan-700'
                                : 'bg-amber-950 text-amber-300 border-amber-700'
                            }`}
                          >
                            {MUNICIPAL_ROLE_LABELS[asgn.role].label}
                          </span>
                        </td>

                        <td className="p-3 text-emerald-400 font-semibold font-mono">
                          Wards [{asgn.assignedWards.join(', ')}]
                        </td>

                        <td className="p-3 text-slate-400">
                          {asgn.effectiveFrom}
                        </td>

                        <td className="p-3">
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              asgn.status === 'ACTIVE'
                                ? 'bg-emerald-950 text-emerald-400'
                                : 'bg-red-950 text-red-400'
                            }`}
                          >
                            {asgn.status}
                          </span>
                        </td>

                        <td className="p-3 text-[10px] text-slate-400 font-sans">
                          {asgn.assignedBy}
                        </td>

                        <td className="p-3 text-right font-sans">
                          {canAssignOfficers && asgn.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeAssignment(asgn.assignmentId)}
                              className="px-2 py-1 rounded-lg bg-red-950/40 text-red-300 hover:bg-red-900/60 border border-red-800/60 text-xs transition-colors"
                            >
                              Revoke
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 4: ROLE-PERMISSION MATRIX */}
          {/* ================================================================ */}
          {activeTab === 'matrix' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck size={16} className="text-emerald-400" />
                  <span>Central Role-Permission Matrix (5 Roles, 19 Operational Capabilities)</span>
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Every authenticated operation is verified against this central matrix on both server-side Express proxy endpoints
                  and client domain services. Client-side button hiding is strictly an ergonomic UI layer and not a security perimeter.
                </p>
              </div>

              {/* Matrix Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3 font-semibold text-slate-300 w-1/3">Permission / Capability</th>
                      <th className="p-3 text-center font-semibold text-emerald-400">Platform Owner</th>
                      <th className="p-3 text-center font-semibold text-teal-400">Municipal Admin</th>
                      <th className="p-3 text-center font-semibold text-cyan-400">Ward Officer</th>
                      <th className="p-3 text-center font-semibold text-amber-400">Sanitary Inspector</th>
                      <th className="p-3 text-center font-semibold text-slate-400">Citizen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-[11px]">
                    {Object.entries(PERMISSION_DESCRIPTIONS).map(([pKey, pDesc]) => {
                      const permKey = pKey as MunicipalPermissionKey;
                      const hasPO = ROLE_PERMISSIONS.PLATFORM_OWNER.has(permKey);
                      const hasMA = ROLE_PERMISSIONS.MUNICIPAL_ADMIN.has(permKey);
                      const hasWO = ROLE_PERMISSIONS.WARD_OFFICER.has(permKey);
                      const hasSI = ROLE_PERMISSIONS.SANITARY_INSPECTOR.has(permKey);
                      const hasCZ = ROLE_PERMISSIONS.CITIZEN.has(permKey);

                      return (
                        <tr key={pKey} className="hover:bg-slate-900/50">
                          <td className="p-3">
                            <div className="font-semibold text-white font-mono text-[10px]">{pKey}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{pDesc}</div>
                          </td>

                          <td className="p-3 text-center">
                            {hasPO ? (
                              <CheckCircle2 size={16} className="text-emerald-400 mx-auto" />
                            ) : (
                              <span className="text-slate-700">—</span>
                            )}
                          </td>

                          <td className="p-3 text-center">
                            {hasMA ? (
                              <CheckCircle2 size={16} className="text-teal-400 mx-auto" />
                            ) : (
                              <span className="text-slate-700">—</span>
                            )}
                          </td>

                          <td className="p-3 text-center">
                            {hasWO ? (
                              <CheckCircle2 size={16} className="text-cyan-400 mx-auto" />
                            ) : (
                              <span className="text-slate-700">—</span>
                            )}
                          </td>

                          <td className="p-3 text-center">
                            {hasSI ? (
                              <CheckCircle2 size={16} className="text-amber-400 mx-auto" />
                            ) : (
                              <span className="text-slate-700">—</span>
                            )}
                          </td>

                          <td className="p-3 text-center">
                            {hasCZ ? (
                              <CheckCircle2 size={16} className="text-slate-300 mx-auto" />
                            ) : (
                              <span className="text-slate-700">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 5: ADMINISTRATIVE AUDIT LOG */}
          {/* ================================================================ */}
          {activeTab === 'audit_log' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <History size={16} className="text-teal-400" />
                    <span>Municipal Administration Immutable Audit Log</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Comprehensive chronological record of profile updates, ward changes, and officer assignments.
                  </p>
                </div>
                <span className="text-xs text-slate-400 font-mono">{auditLogs.length} Events Recorded</span>
              </div>

              <div className="space-y-3">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded border uppercase bg-slate-800 text-slate-200 border-slate-700 font-mono">
                          {log.actionType}
                        </span>
                        <span className="font-bold text-white">Target: {log.targetType} ({log.targetId})</span>
                      </div>

                      <div className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                        <Calendar size={12} />
                        <span>{new Date(log.timestamp).toLocaleString()}</span>
                      </div>
                    </div>

                    <p className="text-slate-300 text-[11px] leading-relaxed">
                      <span className="font-semibold text-slate-400">Mandatory Justification: </span>
                      {log.reason}
                    </p>

                    {log.notes && (
                      <p className="text-slate-400 text-[11px] italic">
                        {log.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-800/60 font-mono">
                      <span>Actor: {log.actorEmail} ({log.actorRole})</span>
                      <span>Event ID: {log.id}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* EDIT PROFILE MODAL */}
        {isEditProfileOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Edit3 size={16} className="text-teal-400" />
                  <h3 className="text-sm font-bold text-white">Edit Dewas Municipality Profile</h3>
                </div>
                <button type="button" onClick={() => setIsEditProfileOpen(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">Headquarters Address</label>
                  <input
                    type="text"
                    required
                    value={editProfileForm.headquartersAddress}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, headquartersAddress: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Area (sq km)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={editProfileForm.areaSqKm}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, areaSqKm: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Population</label>
                    <input
                      type="number"
                      required
                      value={editProfileForm.baselinePopulation}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, baselinePopulation: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Households</label>
                    <input
                      type="number"
                      required
                      value={editProfileForm.baselineHouseholds}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, baselineHouseholds: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">Nodal Officer Name</label>
                  <input
                    type="text"
                    required
                    value={editProfileForm.nodalOfficerName}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, nodalOfficerName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Nodal Officer Email</label>
                    <input
                      type="email"
                      required
                      value={editProfileForm.nodalOfficerEmail}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, nodalOfficerEmail: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Nodal Officer Phone</label>
                    <input
                      type="text"
                      required
                      value={editProfileForm.nodalOfficerPhone}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, nodalOfficerPhone: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                    Mandatory Audit Reason *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Provide statutory basis or municipal order reference..."
                    value={editProfileForm.reason}
                    onChange={(e) => setEditProfileForm({ ...editProfileForm, reason: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsEditProfileOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Save Profile Changes
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT WARD MODAL */}
        {selectedWardForEdit && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Edit3 size={16} className="text-teal-400" />
                  <h3 className="text-sm font-bold text-white">
                    Edit Ward {selectedWardForEdit.wardNumber} ({selectedWardForEdit.officialWardName})
                  </h3>
                </div>
                <button type="button" onClick={() => setSelectedWardForEdit(null)} className="text-slate-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleSaveWard} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">Official Ward Name *</label>
                  <input
                    type="text"
                    required
                    value={wardEditForm.officialWardName}
                    onChange={(e) => setWardEditForm({ ...wardEditForm, officialWardName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Administrative Identifier (e.g. DMC-ADM-W01)
                  </label>
                  <input
                    type="text"
                    placeholder="Enter official gazette code if verified"
                    value={wardEditForm.administrativeIdentifier}
                    onChange={(e) => setWardEditForm({ ...wardEditForm, administrativeIdentifier: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-teal-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Do not assume electoral directory codes equal administrative IDs without official gazette verification.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Verification Status *</label>
                    <select
                      value={wardEditForm.verificationStatus}
                      onChange={(e) => setWardEditForm({ ...wardEditForm, verificationStatus: e.target.value as WardVerificationStatus })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    >
                      <option value="VERIFIED">VERIFIED (Gazette Confirmed)</option>
                      <option value="PROVISIONAL">PROVISIONAL (Portal Baseline)</option>
                      <option value="CORRECTION_REQUIRED">CORRECTION_REQUIRED</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Ward Status *</label>
                    <select
                      value={wardEditForm.wardStatus}
                      onChange={(e) => setWardEditForm({ ...wardEditForm, wardStatus: e.target.value as WardStatus })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="DELIMITATION_PENDING">DELIMITATION_PENDING</option>
                      <option value="MERGED">MERGED</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">Notes & Delimitation Context</label>
                  <textarea
                    rows={2}
                    value={wardEditForm.notes}
                    onChange={(e) => setWardEditForm({ ...wardEditForm, notes: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                    Mandatory Audit Reason *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Reference official order, council resolution, or delimitation notice..."
                    value={wardEditForm.reason}
                    onChange={(e) => setWardEditForm({ ...wardEditForm, reason: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button type="button" variant="outline" size="sm" onClick={() => setSelectedWardForEdit(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Save Ward Changes
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ASSIGN STAFF MODAL */}
        {isAssignModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-xl w-full space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck size={16} className="text-teal-400" />
                  <h3 className="text-sm font-bold text-white">Assign Staff Officer to Wards</h3>
                </div>
                <button type="button" onClick={() => setIsAssignModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleSaveAssignment} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">Staff Member *</label>
                  <select
                    value={assignForm.userId}
                    onChange={(e) => {
                      const u = staffUsers.find((usr) => usr.userId === e.target.value);
                      setAssignForm({
                        ...assignForm,
                        userId: e.target.value,
                        role: u?.role === 'SANITARY_INSPECTOR' ? 'SANITARY_INSPECTOR' : 'WARD_OFFICER',
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  >
                    {staffUsers.map((u) => (
                      <option key={u.userId} value={u.userId}>
                        {u.displayName} ({u.role}) — {u.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Role Assignment *</label>
                    <select
                      value={assignForm.role}
                      onChange={(e) => setAssignForm({ ...assignForm, role: e.target.value as any })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    >
                      <option value="WARD_OFFICER">Ward Officer (Zonal Supervisory)</option>
                      <option value="SANITARY_INSPECTOR">Sanitary Inspector (Field Beat)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">Effective Date *</label>
                    <input
                      type="date"
                      required
                      value={assignForm.effectiveFrom}
                      onChange={(e) => setAssignForm({ ...assignForm, effectiveFrom: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                </div>

                {/* Ward Selection Grid */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-300">
                      Select Wards to Assign ({assignForm.assignedWards.length} selected):
                    </label>
                    <div className="flex gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setAssignForm({ ...assignForm, assignedWards: [1, 2, 3, 4, 5, 6] })}
                        className="text-teal-400 hover:underline"
                      >
                        Zone 1 (W1-6)
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => setAssignForm({ ...assignForm, assignedWards: [7, 8, 9, 10, 11, 12] })}
                        className="text-teal-400 hover:underline"
                      >
                        Zone 2 (W7-12)
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => setAssignForm({ ...assignForm, assignedWards: [] })}
                        className="text-rose-400 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-9 gap-1.5 p-3 rounded-xl bg-slate-950 border border-slate-800 max-h-40 overflow-y-auto">
                    {Array.from({ length: 45 }, (_, i) => i + 1).map((wNum) => {
                      const isChecked = assignForm.assignedWards.includes(wNum);
                      return (
                        <button
                          key={wNum}
                          type="button"
                          onClick={() => {
                            if (isChecked) {
                              setAssignForm({
                                ...assignForm,
                                assignedWards: assignForm.assignedWards.filter((w) => w !== wNum),
                              });
                            } else {
                              setAssignForm({
                                ...assignForm,
                                assignedWards: [...assignForm.assignedWards, wNum].sort((a, b) => a - b),
                              });
                            }
                          }}
                          className={`p-1.5 rounded-lg text-center font-mono text-[11px] font-semibold transition-all ${
                            isChecked
                              ? 'bg-teal-600 text-white shadow-sm ring-1 ring-teal-400'
                              : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
                          }`}
                        >
                          W{wNum}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                    Mandatory Assignment Reason *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="e.g. DMC Health Officer Office Order No. 2024/78 — Beat re-allocation"
                    value={assignForm.reason}
                    onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button type="button" variant="outline" size="sm" onClick={() => setIsAssignModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Confirm Assignment
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
