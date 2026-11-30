/**
 * SortWise Civic — Municipal Administration Workspace.
 *
 * Municipality-wide administrative console supporting multi-municipality scale,
 * flexible staffing designations (without hardcoding a mandatory Ward Officer),
 * zone/collection area management, worker assignments, issue & corrective action
 * monitoring, periodic intelligence report generation, and authorised exports.
 *
 * Navigation (10 Sections per Master Specification):
 * - Municipal Dashboard
 * - Ward Overview
 * - Zone Management
 * - Personnel Management
 * - Worker Assignments
 * - Issue Monitoring
 * - Corrective Actions
 * - Performance Analytics
 * - Reports
 * - Administration
 */

import React, { useCallback, useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  Building2,
  Map,
  Layers,
  Users,
  UserCog,
  FileWarning,
  Wrench,
  BarChart3,
  FileSpreadsheet,
  Settings,
  RefreshCw,
  Download,
  Info,
  Store,
  Scale,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  municipalApiClient,
  MunicipalAccessProfile,
  MunicipalApiError,
} from '../../core/services/MunicipalApiClient';
import {
  MunicipalityProfile,
  MunicipalZone,
  CollectionArea,
  MunicipalDesignation,
  MunicipalUserProfile,
  WardAssignmentRecord,
  WorkerAssignmentRecord,
  AssignableStaffRole,
  MunicipalRole,
} from '../../core/types/municipal';
import {
  MunicipalOverviewDashboardPayload,
  CorrectiveActionRecord,
  CORRECTIVE_ACTION_STATUS_LABELS,
  PeriodicMunicipalReport,
} from '../../core/types/workspaces';
import {
  MunicipalIssueReport,
  CIVIC_ISSUE_STATUS_INFO,
  CIVIC_ISSUE_CATEGORY_INFO,
} from '../../core/types/issues';

type MunicipalNavSection =
  | 'dashboard'
  | 'ward_overview'
  | 'zones'
  | 'personnel'
  | 'worker_assignments'
  | 'issues'
  | 'corrective_actions'
  | 'analytics'
  | 'reports'
  | 'administration'
  | 'establishments';

interface MunicipalAdministrationWorkspaceProps {
  user: FirebaseUser | null;
  accessProfile: MunicipalAccessProfile;
  onOpenDataRegistry?: () => void;
  onOpenWardMaster?: () => void;
  onOpenStage3EIntelligence?: () => void;
  onOpenStage3DIssues?: () => void;
}

export const MunicipalAdministrationWorkspace: React.FC<MunicipalAdministrationWorkspaceProps> = ({
  user,
  accessProfile,
  onOpenDataRegistry,
  onOpenWardMaster,
  onOpenStage3EIntelligence,
  onOpenStage3DIssues,
}) => {
  const [section, setSection] = useState<MunicipalNavSection>('dashboard');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [municipalities, setMunicipalities] = useState<MunicipalityProfile[]>([]);
  const [canManageMultiple, setCanManageMultiple] = useState<boolean>(false);
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>(
    accessProfile.municipalityId || 'dewas-dmc-mp'
  );
  const [zoneFilter, setZoneFilter] = useState<number | 'ALL'>('ALL');

  const [overview, setOverview] = useState<MunicipalOverviewDashboardPayload | null>(null);
  const [zones, setZones] = useState<MunicipalZone[]>([]);
  const [collectionAreas, setCollectionAreas] = useState<CollectionArea[]>([]);
  const [designations, setDesignations] = useState<MunicipalDesignation[]>([]);
  const [staff, setStaff] = useState<MunicipalUserProfile[]>([]);
  const [wardAssignments, setWardAssignments] = useState<WardAssignmentRecord[]>([]);
  const [workerAssignments, setWorkerAssignments] = useState<WorkerAssignmentRecord[]>([]);
  const [issues, setIssues] = useState<MunicipalIssueReport[]>([]);
  const [actions, setActions] = useState<CorrectiveActionRecord[]>([]);
  const [generatedReport, setGeneratedReport] = useState<PeriodicMunicipalReport | null>(null);
  const [establishmentOverview, setEstablishmentOverview] = useState<{
    municipalityId: string;
    totalRegistered: number;
    verifiedCount: number;
    pendingCount: number;
    bulkGeneratorsCount: number;
    byCategory: { category: string; label: string; count: number }[];
    recentInspections: any[];
    unresolvedInspectionsCount: number;
  } | null>(null);

  // Personnel Registration Form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<AssignableStaffRole>('WARD_RESPONSIBLE_OFFICIAL');
  const [staffDesignationTitle, setStaffDesignationTitle] = useState('');
  const [staffWardsCsv, setStaffWardsCsv] = useState('3, 4');
  const [staffReason, setStaffReason] = useState('');

  // Custom Designation Form
  const [desigTitle, setDesigTitle] = useState('');
  const [desigRole, setDesigRole] = useState<MunicipalRole>('WARD_RESPONSIBLE_OFFICIAL');
  const [desigTier, setDesigTier] = useState<number>(1);
  const [desigDesc, setDesigDesc] = useState('');

  // Worker Assignment Form
  const [waWorkerId, setWaWorkerId] = useState('');
  const [waWardsCsv, setWaWardsCsv] = useState('1');
  const [waAreaId, setWaAreaId] = useState('');
  const [waSupervisorId, setWaSupervisorId] = useState('');
  const [waResponsibilities, setWaResponsibilities] = useState('Door-to-door segregated collection, Community bin monitoring');

  // New Municipality Onboarding Form (Super Admin / Platform Owner)
  const [newMuniId, setNewMuniId] = useState('');
  const [newMuniName, setNewMuniName] = useState('');
  const [newMuniState, setNewMuniState] = useState('Madhya Pradesh');
  const [newMuniDistrict, setNewMuniDistrict] = useState('');
  const [newMuniWards, setNewMuniWards] = useState(15);
  const [newMuniZones, setNewMuniZones] = useState(3);

  // Report generation options
  const [reportCadence, setReportCadence] = useState<'MONTHLY' | 'QUARTERLY'>('MONTHLY');
  const [generatingReport, setGeneratingReport] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        muniRes,
        overRes,
        zoneRes,
        areaRes,
        desigRes,
        staffRes,
        asgnRes,
        waRes,
        actRes,
        issRes,
        estRes,
      ] = await Promise.all([
        municipalApiClient.listMunicipalities(user),
        municipalApiClient.getMunicipalOverviewDashboard(
          {
            municipalityId: selectedMunicipalityId,
            zoneNumber: zoneFilter === 'ALL' ? undefined : zoneFilter,
          },
          user
        ),
        municipalApiClient.listZones(selectedMunicipalityId, user),
        municipalApiClient.listCollectionAreas({ municipalityId: selectedMunicipalityId }, user),
        municipalApiClient.listDesignations(selectedMunicipalityId, user),
        municipalApiClient.getAdminStaff(user),
        municipalApiClient.getAdminAssignments(user),
        municipalApiClient.listWorkerAssignments({ municipalityId: selectedMunicipalityId }, user),
        municipalApiClient.listCorrectiveActions({ municipalityId: selectedMunicipalityId }, user),
        municipalApiClient.getIssues({ municipalityId: selectedMunicipalityId }, user),
        municipalApiClient.getMunicipalEstablishmentsOverview(selectedMunicipalityId, user).catch(() => null),
      ]);

      setMunicipalities(muniRes.municipalities || []);
      setCanManageMultiple(Boolean(muniRes.canManageMultiple));
      setOverview(overRes.dashboard);
      setZones(zoneRes.zones || []);
      setCollectionAreas(areaRes.collectionAreas || []);
      setDesignations(desigRes.designations || []);
      if (estRes?.overview) {
        setEstablishmentOverview(estRes.overview);
      }

      const muniStaff: MunicipalUserProfile[] = (staffRes.staff || []).filter(
        (s: MunicipalUserProfile) =>
          s.municipalityId === selectedMunicipalityId || s.role === 'PLATFORM_OWNER' || s.role === 'SUPER_ADMIN'
      );
      setStaff(muniStaff);
      setWardAssignments(asgnRes.assignments || []);
      setWorkerAssignments(waRes.workerAssignments || []);
      setActions(actRes.actions || []);
      setIssues(issRes.issues || []);

      const firstWorker = muniStaff.find((s: MunicipalUserProfile) => s.role === 'SANITATION_WORKER');
      const firstSupervisor = muniStaff.find(
        (s: MunicipalUserProfile) => s.role === 'FIELD_SUPERVISOR' || s.role === 'WARD_OFFICER'
      );
      if (!waWorkerId && firstWorker) setWaWorkerId(firstWorker.userId);
      if (!waSupervisorId && firstSupervisor) setWaSupervisorId(firstSupervisor.userId);
      if (!waAreaId && areaRes.collectionAreas?.[0]) setWaAreaId(areaRes.collectionAreas[0].collectionAreaId);
    } catch (err) {
      setError(err instanceof MunicipalApiError ? err.message : 'Unable to load municipal administration data.');
    } finally {
      setLoading(false);
    }
  }, [selectedMunicipalityId, user, waAreaId, waSupervisorId, waWorkerId, zoneFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const parseWardList = (csv: string): number[] =>
    csv
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n >= 1);

  const handleRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const assignedWardNumbers = parseWardList(staffWardsCsv);
      const res = await municipalApiClient.registerStaffMember(
        {
          displayName: staffName.trim(),
          email: staffEmail.trim(),
          role: staffRole,
          designationTitle: staffDesignationTitle.trim() || undefined,
          municipalityId: selectedMunicipalityId,
          assignedWardNumbers,
          reason: staffReason.trim() || 'Municipal personnel onboarding',
        },
        user
      );
      setStaffName('');
      setStaffEmail('');
      setStaffDesignationTitle('');
      setStaffReason('');
      setNotice(`Registered ${res.staffMember.displayName} (${res.staffMember.designationTitle}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register staff.');
    }
  };

  const handleCreateDesignation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await municipalApiClient.createDesignation(
        {
          municipalityId: selectedMunicipalityId,
          title: desigTitle.trim(),
          functionalRole: desigRole,
          escalationTier: desigTier,
          description: desigDesc.trim() || `Configured municipal designation for ${desigRole}.`,
          reason: 'Custom municipal designation mapping',
        },
        user
      );
      setDesigTitle('');
      setDesigDesc('');
      setNotice(`Added designation "${res.designation.title}" mapped to ${res.designation.functionalRole}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create designation.');
    }
  };

  const handleAssignWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await municipalApiClient.assignWorker(
        {
          workerUserId: waWorkerId,
          wardNumbers: parseWardList(waWardsCsv),
          collectionAreaIds: waAreaId ? [waAreaId] : [],
          supervisorUserId: waSupervisorId,
          responsibilities: waResponsibilities
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean),
          reason: 'Configured sanitation worker route and responsibilities',
        },
        user
      );
      setNotice(`Updated worker assignment for ${res.workerAssignment.workerName} (historical assignments preserved).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign worker.');
    }
  };

  const handleCreateMunicipality = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await municipalApiClient.createMunicipality(
        {
          municipalityId: newMuniId.trim(),
          municipalityName: newMuniName.trim(),
          state: newMuniState.trim(),
          district: newMuniDistrict.trim(),
          localBodyType: 'Municipal Corporation / ULB',
          headquartersAddress: `${newMuniName.trim()}, ${newMuniState.trim()}`,
          registeredWardCount: newMuniWards,
          administrativeZonesCount: newMuniZones,
          reason: 'Multi-municipality platform onboarding',
        },
        user
      );
      setNewMuniId('');
      setNewMuniName('');
      setNewMuniDistrict('');
      setSelectedMunicipalityId(res.municipality.municipalityId);
      setNotice(`Onboarded municipality ${res.municipality.municipalityName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to onboard municipality.');
    }
  };

  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    setError(null);
    try {
      const res = await municipalApiClient.generatePeriodicReport(
        { municipalityId: selectedMunicipalityId, cadence: reportCadence },
        user
      );
      setGeneratedReport(res.report);
      setNotice(`Generated ${reportCadence.toLowerCase()} intelligence report (${res.report.reportId}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleExportReportJson = () => {
    if (!generatedReport) return;
    const blob = new Blob([JSON.stringify(generatedReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${generatedReport.reportId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const navItems: { id: MunicipalNavSection; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: 'dashboard', label: 'Municipal Dashboard', icon: Building2 },
    { id: 'ward_overview', label: 'Ward Overview', icon: Map },
    { id: 'zones', label: 'Zone Management', icon: Layers },
    { id: 'personnel', label: 'Personnel Management', icon: Users },
    { id: 'worker_assignments', label: 'Worker Assignments', icon: UserCog },
    { id: 'issues', label: 'Issue Monitoring', icon: FileWarning },
    { id: 'corrective_actions', label: 'Corrective Actions', icon: Wrench },
    { id: 'analytics', label: 'Performance Analytics', icon: BarChart3 },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
    { id: 'administration', label: 'Administration', icon: Settings },
    { id: 'establishments', label: 'Establishment Oversight', icon: Store },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 px-4 py-5 pb-12">
      {/* Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-4 h-fit sticky top-20">
        <div className="pb-4 border-b border-slate-800">
          <div className="text-xs font-medium text-emerald-400">Municipal Administration</div>
          <div className="text-sm font-semibold text-white mt-1 truncate">
            {overview?.municipalityName || accessProfile.municipalityName || 'Dewas Municipal Corporation'}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 truncate">
            {accessProfile.designationTitle || accessProfile.role}
          </div>
        </div>
        <nav aria-label="Municipal Administration Navigation" className="mt-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                  active ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={15} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 space-y-5">
        {/* Contextual Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <div className="text-xs text-slate-400">
              Segregate Municipal Administration / {overview?.municipalityName || selectedMunicipalityId}
            </div>
            <h1 className="text-xl font-bold text-white mt-0.5">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {municipalities.length > 0 && (
              <select
                aria-label="Select Municipality"
                value={selectedMunicipalityId}
                onChange={(e) => setSelectedMunicipalityId(e.target.value)}
                disabled={!canManageMultiple && municipalities.length <= 1}
                className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              >
                {municipalities.map((m) => (
                  <option key={m.municipalityId} value={m.municipalityId}>
                    {m.municipalityName} ({m.state})
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter by Zone"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="ALL">All Zones ({zones.length})</option>
              {zones.map((z) => (
                <option key={z.zoneId} value={z.zoneNumber}>
                  Zone {z.zoneNumber}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              aria-label="Refresh municipal console"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar select-none">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === item.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-900 border border-slate-800 text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {overview?.includesDemoData && (
          <div className="p-3.5 rounded-xl bg-slate-900 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2">
            <Info size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <span>
              <strong>DEMO DATA Disclosure:</strong> {overview.demoDataNotice}
            </span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-800 text-xs text-rose-200 flex justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="font-semibold">
              Dismiss
            </button>
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-800 text-xs text-emerald-200 flex justify-between gap-2">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-semibold">
              Dismiss
            </button>
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
            ))}
          </div>
        )}

        {/* 1. MUNICIPAL DASHBOARD */}
        {!loading && section === 'dashboard' && overview && (
          <div className="space-y-6">
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Wards & Zones</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                  {overview.totalWards} / {overview.totalZones}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {overview.wardsWithoutDedicatedOfficial} using zonal/municipal routing
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Registered Personnel</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                  {overview.registeredOfficials} / {overview.activeSanitationWorkers}
                </div>
                <div className="text-xs text-slate-400 mt-1">Officials / Active Workers</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Reports & Observations</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                  {overview.kpis.totalCitizenReports} · {overview.kpis.totalWorkerObservations}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {overview.kpis.pendingVerification} pending verification
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Observed Segregation Rate</div>
                <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                  {overview.kpis.segregatedCollectionRatePct !== null
                    ? `${overview.kpis.segregatedCollectionRatePct}%`
                    : 'N/A'}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  Action closure:{' '}
                  {overview.correctiveActionCompletionRatePct !== null
                    ? `${overview.correctiveActionCompletionRatePct}%`
                    : 'N/A'}
                </div>
              </div>
            </section>

            {/* Zone Summary Table */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Zone-Level Operational Summary</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Zone</th>
                      <th className="py-2 px-2 text-right font-medium">Wards</th>
                      <th className="py-2 px-2 text-right font-medium">Citizen Reports</th>
                      <th className="py-2 px-2 text-right font-medium">Worker Obs.</th>
                      <th className="py-2 px-2 text-right font-medium">Open Actions</th>
                      <th className="py-2 pl-2 text-right font-medium">Municipal Fallback Wards</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 tabular-nums">
                    {overview.zonesSummary.map((z) => (
                      <tr key={z.zoneNumber} className="hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-medium text-white">{z.zoneName}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{z.wardCount}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{z.citizenReports}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{z.workerObservations}</td>
                        <td className="py-2.5 px-2 text-right text-amber-300">{z.pendingCorrectiveActions}</td>
                        <td className="py-2.5 pl-2 text-right text-slate-400">{z.escalatedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* 2. WARD OVERVIEW */}
        {!loading && section === 'ward_overview' && overview && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                Ward Comparison & Escalation Pathways ({overview.wardBreakdown.length} Wards)
              </h2>
              {onOpenWardMaster && (
                <button
                  type="button"
                  onClick={onOpenWardMaster}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
                >
                  Open Ward Master Editor
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Ward</th>
                    <th className="py-2 px-2 text-right font-medium">Zone</th>
                    <th className="py-2 px-2 text-right font-medium">Reports</th>
                    <th className="py-2 px-2 text-right font-medium">Worker Obs.</th>
                    <th className="py-2 px-2 text-right font-medium">Segregation %</th>
                    <th className="py-2 px-2 text-right font-medium">Actions (Open/Done)</th>
                    <th className="py-2 pl-3 font-medium">Primary Responsible / Routing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {overview.wardBreakdown.map((w) => (
                    <tr key={w.wardNumber} className="hover:bg-slate-800/40">
                      <td className="py-2 pr-3 font-medium text-white">
                        W{w.wardNumber} · {w.wardName}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-400">Z{w.zoneNumber}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{w.citizenReportsCount}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{w.workerObservationsCount}</td>
                      <td className="py-2 px-2 text-right text-emerald-400">
                        {w.segregatedCollectionRatePct !== null ? `${w.segregatedCollectionRatePct}%` : 'N/A'}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-300">
                        {w.pendingCorrectiveActionsCount} / {w.completedCorrectiveActionsCount}
                      </td>
                      <td className="py-2 pl-3 text-slate-300">
                        {w.escalationPathway.primaryResponsible
                          ? `${w.escalationPathway.primaryResponsible.displayName} (${w.escalationPathway.routingMode.replace(/_/g, ' ')})`
                          : 'Municipal Queue'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 3. ZONE MANAGEMENT */}
        {!loading && section === 'zones' && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Configured Zones ({zones.length})</h2>
              <div className="divide-y divide-slate-800">
                {zones.map((z) => (
                  <div key={z.zoneId} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <div className="text-sm font-semibold text-white">{z.zoneName}</div>
                      <div className="text-slate-400 mt-0.5 tabular-nums">
                        Wards: {z.wardNumbers.join(', ')}
                      </div>
                    </div>
                    <div className="text-slate-400">
                      {z.supervisorUserIds.length > 0
                        ? `${z.supervisorUserIds.length} zonal supervisor(s)`
                        : 'Escalates to Sanitation Head / Admin'}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Collection Areas & Beats ({collectionAreas.length})</h2>
              <div className="divide-y divide-slate-800">
                {collectionAreas.map((ca) => (
                  <div key={ca.collectionAreaId} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <div className="text-sm font-semibold text-white">{ca.areaName}</div>
                      <div className="text-slate-400 mt-0.5 tabular-nums">
                        Route {ca.routeCode} · Ward {ca.wardNumber} (Zone {ca.zoneNumber}) · {ca.areaType}
                      </div>
                    </div>
                    <div className="text-slate-400 tabular-nums">
                      {ca.assignedWorkerIds.length} worker(s) · ~{ca.estimatedCollectionPoints || 0} points
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* 4. PERSONNEL MANAGEMENT */}
        {!loading && section === 'personnel' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleRegisterStaff}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit"
            >
              <h2 className="text-base font-semibold text-white">Register Official or Worker</h2>
              <p className="text-xs text-slate-400">
                Map any municipal designation to a functional role and assign one or multiple wards.
              </p>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Full Name (e.g., S. Verma)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Official Email Address"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as AssignableStaffRole)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                <option value="MUNICIPAL_ADMIN">MUNICIPAL_ADMIN (Commissioner / Administrator)</option>
                <option value="SANITATION_HEAD">SANITATION_HEAD (Health / Sanitation Officer)</option>
                <option value="ZONAL_SUPERVISOR">ZONAL_SUPERVISOR (Zonal Officer)</option>
                <option value="FIELD_INSPECTOR">FIELD_INSPECTOR (Sanitary Inspector)</option>
                <option value="WARD_RESPONSIBLE_OFFICIAL">WARD_RESPONSIBLE_OFFICIAL (Ward In-charge)</option>
                <option value="FIELD_SUPERVISOR">FIELD_SUPERVISOR (Daroga / Sanitary Supervisor)</option>
                <option value="SANITATION_WORKER">SANITATION_WORKER (Sanitation Worker)</option>
              </select>
              <input
                type="text"
                value={staffDesignationTitle}
                onChange={(e) => setStaffDesignationTitle(e.target.value)}
                placeholder="Local Designation Title (e.g., Daroga, Zonal Officer)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <input
                type="text"
                value={staffWardsCsv}
                onChange={(e) => setStaffWardsCsv(e.target.value)}
                placeholder="Assigned Ward Numbers (comma-separated, e.g., 3, 4, 5)"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <input
                type="text"
                value={staffReason}
                onChange={(e) => setStaffReason(e.target.value)}
                placeholder="Posting order / reason for audit log"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Register Personnel
              </button>
            </form>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h2 className="text-base font-semibold text-white">Staff Directory ({staff.length})</h2>
                <div className="divide-y divide-slate-800">
                  {staff.map((u) => (
                    <div key={u.userId} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2 text-xs">
                      <div>
                        <div className="text-sm font-semibold text-white">{u.displayName}</div>
                        <div className="text-slate-400 mt-0.5">
                          {u.designationTitle || u.role} · {u.role} · {u.email}
                          {u.isSimulated ? ' · DEMO' : ''}
                        </div>
                      </div>
                      <div className="text-slate-300 tabular-nums">
                        {u.assignedWardNumbers.length > 10
                          ? `All ${u.assignedWardNumbers.length} wards`
                          : `Wards: ${u.assignedWardNumbers.join(', ') || 'None'}`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Assignment History ({wardAssignments.length} — Preserved Across Transfers)
                </h3>
                <div className="divide-y divide-slate-800">
                  {wardAssignments.slice(0, 10).map((a) => (
                    <div key={a.assignmentId} className="py-2.5 first:pt-0 last:pb-0 text-xs flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-medium text-white">{a.userName}</span> · {a.designationTitle || a.role} · Wards [{a.assignedWards.join(', ')}]
                      </div>
                      <div className="text-slate-400 tabular-nums">
                        {a.status} · From {a.effectiveFrom}
                        {a.effectiveTo ? ` to ${a.effectiveTo}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 5. WORKER ASSIGNMENTS */}
        {!loading && section === 'worker_assignments' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleAssignWorker}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit"
            >
              <h2 className="text-base font-semibold text-white">Assign Worker & Responsibilities</h2>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sanitation Worker</label>
                <select
                  value={waWorkerId}
                  onChange={(e) => setWaWorkerId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {staff
                    .filter((s) => s.role === 'SANITATION_WORKER' || s.role === 'FIELD_SUPERVISOR')
                    .map((w) => (
                      <option key={w.userId} value={w.userId}>
                        {w.displayName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Ward Numbers (comma-separated)</label>
                <input
                  type="text"
                  value={waWardsCsv}
                  onChange={(e) => setWaWardsCsv(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Collection Area</label>
                <select
                  value={waAreaId}
                  onChange={(e) => setWaAreaId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="">Select Collection Area</option>
                  {collectionAreas.map((ca) => (
                    <option key={ca.collectionAreaId} value={ca.collectionAreaId}>
                      Ward {ca.wardNumber} · {ca.areaName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Reporting Supervisor</label>
                <select
                  value={waSupervisorId}
                  onChange={(e) => setWaSupervisorId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {staff
                    .filter((s) => s.role !== 'SANITATION_WORKER')
                    .map((s) => (
                      <option key={s.userId} value={s.userId}>
                        {s.displayName} ({s.designationTitle || s.role})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Configurable Responsibilities (comma-separated)</label>
                <textarea
                  rows={2}
                  value={waResponsibilities}
                  onChange={(e) => setWaResponsibilities(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Save Worker Assignment
              </button>
            </form>

            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Worker Assignment Ledger ({workerAssignments.length})</h2>
              <div className="divide-y divide-slate-800">
                {workerAssignments.map((wa) => (
                  <div key={wa.workerAssignmentId} className="py-3.5 first:pt-0 last:pb-0 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{wa.workerName}</span>
                      <span className="text-slate-400 tabular-nums">
                        {wa.status} · Effective {wa.effectiveFrom}
                        {wa.effectiveTo ? ` → ${wa.effectiveTo}` : ''}
                      </span>
                    </div>
                    <div className="text-slate-400 tabular-nums">
                      Wards: {wa.wardNumbers.join(', ')} · Supervisor: {wa.supervisorName}
                    </div>
                    <div className="text-slate-300">Duties: {wa.responsibilities.join(' · ')}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 6. ISSUE MONITORING */}
        {!loading && section === 'issues' && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Municipality-Wide Issue Monitoring ({issues.length})</h2>
              {onOpenStage3DIssues && (
                <button
                  type="button"
                  onClick={onOpenStage3DIssues}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  Open Full Issue Triage Console
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-800">
              {issues.map((iss) => (
                <div key={iss.issueId} className="py-3.5 first:pt-0 last:pb-0 text-xs space-y-1">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{iss.title}</span>
                    <span className="text-slate-400 tabular-nums">
                      {CIVIC_ISSUE_STATUS_INFO[iss.currentStatus]?.label} · Priority {iss.priority}
                      {iss.isSimulated ? ' · DEMO DATA' : ''}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    Ward {iss.wardNumber ?? 'Unassigned'} · {CIVIC_ISSUE_CATEGORY_INFO[iss.category]?.label} · Submitted{' '}
                    {new Date(iss.submittedAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 7. CORRECTIVE ACTIONS */}
        {!loading && section === 'corrective_actions' && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Corrective Action Register ({actions.length})</h2>
            <div className="divide-y divide-slate-800">
              {actions.map((act) => (
                <div key={act.actionId} className="py-3.5 first:pt-0 last:pb-0 text-xs space-y-1">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{act.title}</span>
                    <span className="text-slate-300 tabular-nums">
                      {CORRECTIVE_ACTION_STATUS_LABELS[act.status]} · Due {act.deadlineDate}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    Ward {act.wardNumber} ({act.wardName}) · Assigned to {act.assignedToName}
                    {act.escalatedToName ? ` · Escalated to ${act.escalatedToName}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 8. PERFORMANCE ANALYTICS */}
        {!loading && section === 'analytics' && overview && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">Municipal Waste Intelligence & Deep Analytics</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Launch the full Stage 3E Intelligence Dashboard for multi-source data quality audits and ward comparison matrices.
                </p>
              </div>
              {onOpenStage3EIntelligence && (
                <button
                  type="button"
                  onClick={onOpenStage3EIntelligence}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  Open Stage 3E Intelligence Dashboard
                </button>
              )}
            </div>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Metric Definitions & Source Transparency</h3>
              <div className="divide-y divide-slate-800">
                {overview.metricDefinitions.map((m) => (
                  <div key={m.metricKey} className="py-3 first:pt-0 last:pb-0 text-xs space-y-0.5">
                    <div className="font-semibold text-white">{m.label}</div>
                    <div className="text-slate-400">{m.formula} ({m.dataSource})</div>
                    <div className="text-emerald-300/90">{m.interpretationGuardrail}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* 9. REPORTS */}
        {!loading && section === 'reports' && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">Generate Monthly / Quarterly Municipal Report</h2>
                <p className="text-xs text-slate-400">
                  Consolidates verified issues, sanitation-worker observations, corrective actions, and hotspot priorities.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reportCadence}
                  onChange={(e) => setReportCadence(e.target.value as 'MONTHLY' | 'QUARTERLY')}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="MONTHLY">Monthly Report (Last 30 Days)</option>
                  <option value="QUARTERLY">Quarterly Report (Last 90 Days)</option>
                </select>
                <button
                  type="button"
                  disabled={generatingReport}
                  onClick={handleGenerateReport}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  {generatingReport ? 'Generating...' : 'Generate Report'}
                </button>
                {generatedReport && (
                  <button
                    type="button"
                    onClick={handleExportReportJson}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download size={14} />
                    <span>Export JSON</span>
                  </button>
                )}
              </div>
            </section>

            {generatedReport && (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap justify-between gap-2 pb-3 border-b border-slate-800">
                  <div>
                    <div className="text-sm font-bold text-white">
                      {generatedReport.municipalityName} — {generatedReport.cadence} Intelligence Report
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                      Period: {generatedReport.periodStart} to {generatedReport.periodEnd} · Report ID: {generatedReport.reportId}
                    </div>
                  </div>
                  <div className="text-xs text-amber-300">
                    {generatedReport.includesDemoData ? 'Includes DEMO DATA' : 'Live Records Only'}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400">Citizen Reports</div>
                    <div className="text-lg font-bold text-white mt-0.5">{generatedReport.summary.totalCitizenReports}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400">Verified Findings</div>
                    <div className="text-lg font-bold text-emerald-400 mt-0.5">{generatedReport.summary.verifiedIssuesCount}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400">Worker Observations</div>
                    <div className="text-lg font-bold text-white mt-0.5">{generatedReport.summary.workerObservationsCount}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400">Actions Closed / Total</div>
                    <div className="text-lg font-bold text-white mt-0.5">
                      {generatedReport.summary.correctiveActionsCompleted}/{generatedReport.summary.correctiveActionsCreated}
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-white">Resource Allocation Priorities</div>
                  <ul className="list-disc pl-5 text-xs text-slate-300 space-y-1">
                    {generatedReport.resourceRecommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
          </div>
        )}

        {/* 10. ADMINISTRATION (Configurable Designations, Multi-Municipality Onboarding, Registry Launchers) */}
        {!loading && section === 'administration' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Configurable Designations */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Configurable Municipal Designations</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Map actual ULB titles (Daroga, Health Officer, Zonal Officer, Ward In-charge) to functional permissions.
                  </p>
                </div>
                <div className="divide-y divide-slate-800 max-h-56 overflow-y-auto">
                  {designations.map((d) => (
                    <div key={d.designationId} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                      <div className="font-semibold text-white">{d.title}</div>
                      <div className="text-slate-400">
                        Role: {d.functionalRole} · Escalation Tier {d.escalationTier}
                      </div>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleCreateDesignation} className="pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="text-xs font-semibold text-white">Add Municipality Designation</div>
                  <input
                    type="text"
                    required
                    value={desigTitle}
                    onChange={(e) => setDesigTitle(e.target.value)}
                    placeholder="Designation Title (e.g., Chief Sanitary Supervisor)"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={desigRole}
                      onChange={(e) => setDesigRole(e.target.value as MunicipalRole)}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    >
                      <option value="WARD_RESPONSIBLE_OFFICIAL">WARD_RESPONSIBLE_OFFICIAL</option>
                      <option value="ZONAL_SUPERVISOR">ZONAL_SUPERVISOR</option>
                      <option value="FIELD_INSPECTOR">FIELD_INSPECTOR</option>
                      <option value="FIELD_SUPERVISOR">FIELD_SUPERVISOR</option>
                      <option value="SANITATION_HEAD">SANITATION_HEAD</option>
                      <option value="SANITATION_WORKER">SANITATION_WORKER</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      value={desigTier}
                      onChange={(e) => setDesigTier(Number(e.target.value))}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums"
                      placeholder="Escalation Tier (0–4)"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                  >
                    Save Designation
                  </button>
                </form>
              </div>

              {/* Multi-Municipality Onboarding & Core Modules */}
              <div className="space-y-6">
                {canManageMultiple && (
                  <form
                    onSubmit={handleCreateMunicipality}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3"
                  >
                    <h2 className="text-base font-semibold text-white">Onboard Additional Municipality</h2>
                    <p className="text-xs text-slate-400">
                      Super Admin multi-municipality provisioning with isolated ward, zone, and personnel boundaries.
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        value={newMuniId}
                        onChange={(e) => setNewMuniId(e.target.value)}
                        placeholder="ID (e.g., indore-imc-mp)"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        value={newMuniName}
                        onChange={(e) => setNewMuniName(e.target.value)}
                        placeholder="Municipality Name"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        value={newMuniState}
                        onChange={(e) => setNewMuniState(e.target.value)}
                        placeholder="State"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <input
                        type="text"
                        required
                        value={newMuniDistrict}
                        onChange={(e) => setNewMuniDistrict(e.target.value)}
                        placeholder="District"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={newMuniWards}
                        onChange={(e) => setNewMuniWards(Number(e.target.value))}
                        placeholder="Wards"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums"
                      />
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={newMuniZones}
                        onChange={(e) => setNewMuniZones(Number(e.target.value))}
                        placeholder="Zones"
                        className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                    >
                      Register Municipality
                    </button>
                  </form>
                )}

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Core Municipal Registry Modules</h3>
                  <div className="flex flex-col gap-2">
                    {onOpenDataRegistry && (
                      <button
                        type="button"
                        onClick={onOpenDataRegistry}
                        className="min-h-[42px] px-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-700 text-xs font-medium text-slate-200 text-left"
                      >
                        Stage 3A: Municipal Data Registry & CSV Ingestion
                      </button>
                    )}
                    {onOpenWardMaster && (
                      <button
                        type="button"
                        onClick={onOpenWardMaster}
                        className="min-h-[42px] px-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-700 text-xs font-medium text-slate-200 text-left"
                      >
                        Stage 3B: Ward Master, Verification & Audit Trail
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ESTABLISHMENT OVERSIGHT */}
        {!loading && section === 'establishments' && establishmentOverview && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Municipality-Wide Establishment & Bulk Generator Oversight
                </h2>
                <p className="text-xs text-slate-400">
                  Monitor commercial, industrial, healthcare, institutional, and residential bulk generators under SWM Rules 2026.
                </p>
              </div>
            </div>

            {/* Metrics Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Total Registered</div>
                <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {establishmentOverview.totalRegistered}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Across all wards</div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Officially Verified</div>
                <div className="mt-1 text-2xl font-bold text-emerald-400 tabular-nums">
                  {establishmentOverview.verifiedCount}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Verified on-site segregation</div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Pending Verification</div>
                <div className="mt-1 text-2xl font-bold text-amber-400 tabular-nums">
                  {establishmentOverview.pendingCount}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Awaiting ward review</div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Bulk Generators (≥100 kg/day)</div>
                <div className="mt-1 text-2xl font-bold text-indigo-400 tabular-nums flex items-center gap-1.5">
                  <Scale size={18} />
                  <span>{establishmentOverview.bulkGeneratorsCount}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Mandatory on-site composting/MRF</div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">Establishment Distribution by Category</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {establishmentOverview.byCategory.map((cat) => (
                  <div key={cat.category} className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-center space-y-1">
                    <div className="text-xs text-slate-400">{cat.label}</div>
                    <div className="text-xl font-bold text-white tabular-nums">{cat.count}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Spot Inspections */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-white">Recent Compliance & Spot Inspections</h3>
                  <p className="text-xs text-slate-400">
                    Inspections carried out by Sanitary Inspectors and Ward Officers ({establishmentOverview.unresolvedInspectionsCount} open violation(s)).
                  </p>
                </div>
              </div>

              {establishmentOverview.recentInspections.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No inspections on file.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {establishmentOverview.recentInspections.map((insp: any) => (
                    <div key={insp.inspectionId} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-medium text-white flex items-center gap-2">
                          <span>{insp.establishmentName}</span>
                          <span className="text-[11px] text-slate-400 font-mono">Ward {insp.wardNumber}</span>
                        </div>
                        <div className="text-slate-400 mt-0.5">{insp.findingsSummary}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            insp.closureStatus === 'CLOSED'
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                              : 'bg-amber-950 text-amber-300 border border-amber-800/60'
                          }`}
                        >
                          {insp.closureStatus.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
