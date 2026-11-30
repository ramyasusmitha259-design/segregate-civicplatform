/**
 * SortWise Civic — Ward & Field Administration Workspace.
 *
 * Accommodates flexible Indian municipal staffing (Zonal Officer, Health Officer,
 * Sanitary Inspector, Ward In-charge, Daroga / Sanitary Supervisor, etc.) without
 * assuming a mandatory Ward Officer in every ward.
 *
 * Navigation:
 * - Dashboard
 * - Citizen Reports
 * - Worker Observations
 * - Verification Queue
 * - Corrective Actions
 * - Ward Analytics
 * - Escalations
 */

import { CalendarDateField } from '../../ui/components/CalendarDateField';
import type { IndianLanguageCode } from '../../core/types/language';
import React, { useCallback, useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  LayoutDashboard,
  FileWarning,
  Eye,
  CheckSquare,
  Wrench,
  BarChart3,
  ArrowUpRight,
  RefreshCw,
  Info,
  Store,
  Building2,
  ShieldCheck,
  Scale,
  CheckCircle2,
} from 'lucide-react';
import {
  municipalApiClient,
  MunicipalAccessProfile,
  MunicipalApiError,
} from '../../core/services/MunicipalApiClient';
import {
  WardMonitoringDashboardPayload,
  WorkerFieldObservation,
  WORKER_OBSERVATION_TYPE_LABELS,
  CorrectiveActionRecord,
  CORRECTIVE_ACTION_STATUS_LABELS,
  PROVENANCE_SOURCE_LABELS,
} from '../../core/types/workspaces';
import {
  MunicipalIssueReport,
  CIVIC_ISSUE_CATEGORY_INFO,
  CIVIC_ISSUE_STATUS_INFO,
} from '../../core/types/issues';
import {
  MunicipalUserProfile,
} from '../../core/types/municipal';
import {
  OperationalWasteCategory,
  OPERATIONAL_WASTE_CATEGORY_LABELS,
} from '../../core/types/operations';
import {
  EstablishmentRecord,
  ESTABLISHMENT_REGISTRATION_STATUS_INFO,
  ESTABLISHMENT_CATEGORIES,
} from '../../core/types/establishment';

type WardAdminNavSection =
  | 'dashboard'
  | 'citizen_reports'
  | 'worker_observations'
  | 'verification_queue'
  | 'corrective_actions'
  | 'ward_analytics'
  | 'escalations'
  | 'establishments';

interface WardAdministrationWorkspaceProps {
  user: FirebaseUser | null;
  accessProfile: MunicipalAccessProfile;
  language?: IndianLanguageCode;
  onOpenDetailedIssuesModal?: () => void;
  onOpenDetailedOperationsModal?: () => void;
}

export const WardAdministrationWorkspace: React.FC<WardAdministrationWorkspaceProps> = ({
  user,
  accessProfile,
  language = 'en',
  onOpenDetailedIssuesModal,
  onOpenDetailedOperationsModal,
}) => {
  const dates = {
    en: { start: 'Start date', end: 'End date', deadline: 'Deadline date' },
    hi: { start: 'शुरू होने की तारीख', end: 'समाप्ति की तारीख', deadline: 'अंतिम तारीख' },
    te: { start: 'ప్రారంభ తేదీ', end: 'ముగింపు తేదీ', deadline: 'గడువు తేదీ' },
  }[language];

  const [section, setSection] = useState<WardAdminNavSection>('dashboard');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [wardFilter, setWardFilter] = useState<number | 'ALL'>('ALL');
  const [wasteFilter, setWasteFilter] = useState<OperationalWasteCategory | 'ALL'>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  // Data
  const [dashboard, setDashboard] = useState<WardMonitoringDashboardPayload | null>(null);
  const [issues, setIssues] = useState<MunicipalIssueReport[]>([]);
  const [observations, setObservations] = useState<WorkerFieldObservation[]>([]);
  const [actions, setActions] = useState<CorrectiveActionRecord[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<MunicipalUserProfile[]>([]);
  const [establishments, setEstablishments] = useState<EstablishmentRecord[]>([]);

  // Verification reason inputs
  const [verifyReasons, setVerifyReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // New Corrective Action Form
  const [newActionSourceType, setNewActionSourceType] = useState<CorrectiveActionRecord['sourceType']>('SANITATION_WORKER_OBSERVATION');
  const [newActionSourceId, setNewActionSourceId] = useState<string>('');
  const [newActionWard, setNewActionWard] = useState<number>(accessProfile.accessibleWardNumbers[0] || 1);
  const [newActionTitle, setNewActionTitle] = useState<string>('');
  const [newActionInstructions, setNewActionInstructions] = useState<string>('');
  const [newActionWaste, setNewActionWaste] = useState<OperationalWasteCategory>('mixed');
  const [newActionPriority, setNewActionPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('HIGH');
  const [newActionAssignee, setNewActionAssignee] = useState<string>('');
  const [newActionDeadline, setNewActionDeadline] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [creatingAction, setCreatingAction] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const wardParam = wardFilter === 'ALL' ? undefined : wardFilter;
      const [dashRes, obsRes, actRes, issuesRes, staffRes, estRes] = await Promise.all([
        municipalApiClient.getWardMonitoringDashboard(
          {
            municipalityId: accessProfile.municipalityId,
            wardNumber: wardParam,
            wasteCategory: wasteFilter,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
          },
          user
        ),
        municipalApiClient.listWorkerObservations(
          {
            municipalityId: accessProfile.municipalityId,
            wardNumber: wardParam,
            wasteCategory: wasteFilter,
          },
          user
        ),
        municipalApiClient.listCorrectiveActions(
          {
            municipalityId: accessProfile.municipalityId,
            wardNumber: wardParam,
          },
          user
        ),
        municipalApiClient
          .getIssues(
            {
              municipalityId: accessProfile.municipalityId,
              wardNumber: wardFilter === 'ALL' ? 'ALL' : wardFilter,
              startDate: startDate || undefined,
              endDate: endDate || undefined,
            },
            user
          )
          .catch(() => ({ issues: [] as MunicipalIssueReport[] })),
        municipalApiClient.getAdminStaff(user).catch(() => ({ staff: [] as MunicipalUserProfile[] })),
        municipalApiClient
          .listEstablishments(
            {
              municipalityId: accessProfile.municipalityId,
              wardNumber: wardParam,
            },
            user
          )
          .catch(() => ({ establishments: [] as EstablishmentRecord[] })),
      ]);
      setDashboard(dashRes.dashboard);
      setObservations(obsRes.observations || []);
      setActions(actRes.actions || []);
      setIssues(issuesRes.issues || []);
      setEstablishments(estRes.establishments || []);
      const staffList: MunicipalUserProfile[] = staffRes.staff || [];
      setStaffDirectory(staffList);
      if (!newActionAssignee && staffList.length > 0) {
        const preferred =
          staffList.find((s: MunicipalUserProfile) => s.role === 'SANITATION_WORKER' || s.role === 'FIELD_SUPERVISOR') ||
          staffList[0];
        if (preferred) setNewActionAssignee(preferred.userId);
      }
    } catch (err) {
      setError(err instanceof MunicipalApiError ? err.message : 'Unable to load ward administration data.');
    } finally {
      setLoading(false);
    }
  }, [accessProfile.municipalityId, endDate, newActionAssignee, startDate, user, wardFilter, wasteFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleVerifyObservation = async (
    obsId: string,
    decision: 'VERIFIED' | 'REJECTED' | 'DUPLICATE'
  ) => {
    const reason = (verifyReasons[obsId] || '').trim();
    if (!reason) {
      setError('Please enter a brief verification or rejection reason before recording your decision.');
      return;
    }
    setBusyId(obsId);
    setError(null);
    setNotice(null);
    try {
      await municipalApiClient.verifyWorkerObservation(obsId, { decision, reason }, user);
      setNotice(`Observation ${obsId} marked as ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickIssueStatus = async (
    issueId: string,
    nextStatus: 'RECEIVED' | 'UNDER_REVIEW' | 'RESOLVED' | 'REJECTED'
  ) => {
    const reason = (verifyReasons[issueId] || '').trim() || `Ward verification update: ${nextStatus}`;
    setBusyId(issueId);
    setError(null);
    setNotice(null);
    try {
      await municipalApiClient.transitionIssue(
        issueId,
        nextStatus,
        reason,
        `Municipal review status updated to ${CIVIC_ISSUE_STATUS_INFO[nextStatus].label}.`,
        user
      );
      setNotice(`Citizen report ${issueId} updated to ${CIVIC_ISSUE_STATUS_INFO[nextStatus].label}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCorrectiveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActionTitle.trim() || !newActionInstructions.trim() || !newActionAssignee) {
      setError('Title, instructions, deadline, and responsible assignee are required.');
      return;
    }
    setCreatingAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await municipalApiClient.createCorrectiveAction(
        {
          municipalityId: accessProfile.municipalityId,
          wardNumber: newActionWard,
          sourceType: newActionSourceType,
          sourceRecordId: newActionSourceId.trim() || `manual-ward-${newActionWard}`,
          title: newActionTitle.trim(),
          instructions: newActionInstructions.trim(),
          wasteCategory: newActionWaste,
          priority: newActionPriority,
          assignedToUserId: newActionAssignee,
          deadlineDate: newActionDeadline,
          beforeConditionSummary: newActionInstructions.trim(),
        },
        user
      );
      setNewActionTitle('');
      setNewActionInstructions('');
      setNewActionSourceId('');
      setNotice(`Corrective action ${res.action.actionId} assigned to ${res.action.assignedToName}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign corrective action.');
    } finally {
      setCreatingAction(false);
    }
  };

  const handleUpdateAction = async (
    actionId: string,
    status: 'VERIFIED_CLOSED' | 'ESCALATED' | 'IN_PROGRESS',
    defaultNote: string
  ) => {
    setBusyId(actionId);
    setError(null);
    setNotice(null);
    try {
      const note = (verifyReasons[actionId] || '').trim() || defaultNote;
      await municipalApiClient.updateCorrectiveAction(
        actionId,
        {
          status,
          completionRemarks: status !== 'ESCALATED' ? note : undefined,
          escalationReason: status === 'ESCALATED' ? note : undefined,
        },
        user
      );
      setNotice(`Corrective action ${actionId} updated to ${CORRECTIVE_ACTION_STATUS_LABELS[status]}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update corrective action.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyEstablishment = async (estId: string) => {
    setBusyId(estId);
    setError(null);
    setNotice(null);
    try {
      const remarks = verifyReasons[estId]?.trim() || 'Verified by Ward Officer / Sanitary Inspector.';
      await municipalApiClient.verifyEstablishment(estId, remarks, user);
      setNotice('Establishment verified successfully.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to verify establishment.');
    } finally {
      setBusyId(null);
    }
  };

  const navItems: { id: WardAdminNavSection; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'citizen_reports', label: 'Citizen Reports', icon: FileWarning },
    { id: 'worker_observations', label: 'Worker Observations', icon: Eye },
    { id: 'verification_queue', label: 'Verification Queue', icon: CheckSquare },
    { id: 'corrective_actions', label: 'Corrective Actions', icon: Wrench },
    { id: 'ward_analytics', label: 'Ward Analytics', icon: BarChart3 },
    { id: 'escalations', label: 'Escalations', icon: ArrowUpRight },
    { id: 'establishments', label: 'Establishments', icon: Store },
  ];

  const pendingObservations = observations.filter((o) => o.verificationStatus === 'PENDING_VERIFICATION');
  const pendingIssues = issues.filter((i) => i.currentStatus === 'SUBMITTED' || i.currentStatus === 'RECEIVED');
  const escalatedActions = actions.filter((a) => a.status === 'ESCALATED');
  const wardsWithoutDedicatedOfficial = (dashboard?.wardBreakdown || []).filter(
    (w) => !w.escalationPathway.hasDedicatedWardOfficial
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 px-4 py-5 pb-12">
      {/* Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-4 h-fit sticky top-20">
        <div className="pb-4 border-b border-slate-800">
          <div className="text-xs font-medium text-emerald-400">Ward & Field Administration</div>
          <div className="text-sm font-semibold text-white mt-1 truncate">
            {accessProfile.designationTitle || accessProfile.role}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {accessProfile.accessibleWardNumbers.length} scoped ward(s)
          </div>
        </div>
        <nav aria-label="Ward Administration Navigation" className="mt-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-left text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                  active ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={16} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {(onOpenDetailedIssuesModal || onOpenDetailedOperationsModal) && (
          <div className="mt-5 pt-4 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-medium text-slate-500 px-1">Detailed Modules</div>
            {onOpenDetailedOperationsModal && (
              <button
                type="button"
                onClick={onOpenDetailedOperationsModal}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:text-white text-left"
              >
                Stage 3C Field Inspections
              </button>
            )}
            {onOpenDetailedIssuesModal && (
              <button
                type="button"
                onClick={onOpenDetailedIssuesModal}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:text-white text-left"
              >
                Stage 3D Full Issue Manager
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 space-y-5">
        {/* Top Breadcrumb + Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <div className="text-xs text-slate-400">
              {dashboard?.municipalityName || accessProfile.municipalityName || 'Dewas Municipal Corporation'} / Ward & Field Administration
            </div>
            <h1 className="text-xl font-bold text-white mt-0.5">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by ward"
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="ALL">All Assigned Wards ({accessProfile.accessibleWardNumbers.length})</option>
              {accessProfile.accessibleWardNumbers.map((w) => (
                <option key={w} value={w}>
                  Ward {w}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by waste category"
              value={wasteFilter}
              onChange={(e) => setWasteFilter(e.target.value as any)}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
            >
              <option value="ALL">All Waste Streams</option>
              {Object.entries(OPERATIONAL_WASTE_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <CalendarDateField label={dates.start} value={startDate} onChange={setStartDate} language={language} />
            <CalendarDateField label={dates.end} value={endDate} onChange={setEndDate} language={language} />
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              aria-label="Refresh ward data"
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
              className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                section === item.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-900 border border-slate-800 text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {dashboard?.includesDemoData && (
          <div className="p-3.5 rounded-xl bg-slate-900 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2">
            <Info size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <span>
              <strong>DEMO DATA Notice:</strong> {dashboard.demoDataNotice}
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
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
            ))}
          </div>
        )}

        {/* DASHBOARD OVERVIEW */}
        {!loading && section === 'dashboard' && dashboard && (
          <div className="space-y-6">
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Citizen Reports</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                  {dashboard.kpis.totalCitizenReports}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {dashboard.kpis.resolvedCitizenIssues ?? 0} resolved · {dashboard.kpis.verifiedCitizenIssues} verified
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Worker Observations</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">
                  {dashboard.kpis.totalWorkerObservations}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {dashboard.kpis.verifiedWorkerObservations} verified findings
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Pending Verification</div>
                <div className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">
                  {dashboard.kpis.pendingVerification}
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {dashboard.kpis.mixedWasteObservations} mixed-waste flags
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Corrective Actions</div>
                <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                  {dashboard.kpis.pendingCorrectiveActions} open
                </div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {dashboard.kpis.completedCorrectiveActions ?? 0} completed · {dashboard.kpis.escalatedActions} escalated
                </div>
              </div>
            </section>

            {/* Recurring Contamination Hotspots */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Recurring Contamination Hotspots</h2>
              {dashboard.hotspots.length === 0 ? (
                <div className="text-xs text-slate-400 py-3">
                  No recurring contamination hotspots logged in the selected filter range.
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {dashboard.hotspots.map((h, idx) => (
                    <div key={idx} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Ward {h.wardNumber} ({h.wardName}) · {h.locationKey}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {h.collectionAreaName} · {h.dominantCategory.replace(/_/g, ' ')} · {h.dataClassification}
                        </div>
                      </div>
                      <div className="text-xs text-amber-300 font-medium tabular-nums">
                        {h.observationCount} observation(s) · {h.openActionsCount} open action(s)
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Historical Trend Table */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-semibold text-white">Historical Reporting & Resolution Trend</h2>
              {dashboard.historicalTrends.length === 0 ? (
                <div className="text-xs text-slate-400">No trend records in the selected window.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Date</th>
                        <th className="py-2 px-3 text-right font-medium">Citizen Reports</th>
                        <th className="py-2 px-3 text-right font-medium">Worker Obs.</th>
                        <th className="py-2 px-3 text-right font-medium">Verified</th>
                        <th className="py-2 pl-3 text-right font-medium">Resolved</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 tabular-nums">
                      {dashboard.historicalTrends.map((t) => (
                        <tr key={t.periodLabel} className="hover:bg-slate-800/40">
                          <td className="py-2.5 pr-4 text-slate-200">{t.periodLabel}</td>
                          <td className="py-2.5 px-3 text-right text-slate-300">{t.citizenReports}</td>
                          <td className="py-2.5 px-3 text-right text-slate-300">{t.workerObservations}</td>
                          <td className="py-2.5 px-3 text-right text-emerald-400">{t.verifiedFindings}</td>
                          <td className="py-2.5 pl-3 text-right text-white font-medium">{t.resolvedCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* CITIZEN REPORTS */}
        {!loading && section === 'citizen_reports' && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Scoped Citizen Waste Reports ({issues.length})</h2>
              {onOpenDetailedIssuesModal && (
                <button
                  type="button"
                  onClick={onOpenDetailedIssuesModal}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
                >
                  Open Full Issue Triage
                </button>
              )}
            </div>
            {issues.length === 0 ? (
              <div className="text-sm text-slate-400 py-6 text-center">No citizen reports in your scoped wards.</div>
            ) : (
              <div className="divide-y divide-slate-800">
                {issues.map((iss) => (
                  <div key={iss.issueId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div className="text-sm font-semibold text-white">{iss.title}</div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {iss.issueId} · {CIVIC_ISSUE_STATUS_INFO[iss.currentStatus]?.label || iss.currentStatus}
                        {iss.isSimulated ? ' · DEMO DATA' : ''}
                      </div>
                    </div>
                    <div className="text-xs text-slate-400">
                      Ward {iss.wardNumber ?? 'Unassigned'} · {CIVIC_ISSUE_CATEGORY_INFO[iss.category]?.label} · Priority {iss.priority} · Source: Citizen Report
                    </div>
                    <p className="text-xs text-slate-300">{iss.description}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* WORKER OBSERVATIONS */}
        {!loading && section === 'worker_observations' && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">
              Sanitation-Worker Field Observations ({observations.length})
            </h2>
            {observations.length === 0 ? (
              <div className="text-sm text-slate-400 py-6 text-center">No sanitation worker observations logged yet.</div>
            ) : (
              <div className="divide-y divide-slate-800">
                {observations.map((obs) => (
                  <div key={obs.observationId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap justify-between gap-2">
                      <div className="text-sm font-semibold text-white">
                        Ward {obs.wardNumber} ({obs.wardName}) · {WORKER_OBSERVATION_TYPE_LABELS[obs.observationType]}
                      </div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {obs.verificationStatus.replace(/_/g, ' ')} · {obs.severity}
                        {obs.isSimulated ? ' · DEMO DATA' : ''}
                      </div>
                    </div>
                    <div className="text-xs text-slate-400">
                      {obs.locationRef} · Submitted by {obs.submittedByName} · Routed to {obs.routedToName} ({obs.routingMode.replace(/_/g, ' ')})
                    </div>
                    <p className="text-xs text-slate-300">{obs.remarks}</p>
                    <div className="text-[11px] text-slate-500">
                      Provenance: {PROVENANCE_SOURCE_LABELS[obs.provenanceSource]} · Classification: {obs.dataClassification}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* VERIFICATION QUEUE */}
        {!loading && section === 'verification_queue' && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Pending Worker Observations ({pendingObservations.length})
              </h2>
              {pendingObservations.length === 0 ? (
                <div className="text-xs text-slate-400 py-4">All sanitation-worker observations have been reviewed.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {pendingObservations.map((obs) => (
                    <div key={obs.observationId} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div className="text-sm font-semibold text-white">
                          Ward {obs.wardNumber} · {WORKER_OBSERVATION_TYPE_LABELS[obs.observationType]}
                        </div>
                        <div className="text-xs text-amber-300 tabular-nums">
                          {obs.severity} · {obs.observationId}
                          {obs.isSimulated ? ' · DEMO DATA' : ''}
                        </div>
                      </div>
                      <div className="text-xs text-slate-400">
                        {obs.locationRef} · By {obs.submittedByName} · Routed via {obs.routingMode.replace(/_/g, ' ')}
                      </div>
                      <p className="text-xs text-slate-300">{obs.remarks}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={verifyReasons[obs.observationId] || ''}
                          onChange={(e) =>
                            setVerifyReasons((prev) => ({ ...prev, [obs.observationId]: e.target.value }))
                          }
                          placeholder="Recorded verification / rejection reason (required)..."
                          className="flex-1 min-w-[220px] min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                        />
                        <button
                          type="button"
                          disabled={busyId === obs.observationId}
                          onClick={() => handleVerifyObservation(obs.observationId, 'VERIFIED')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyId === obs.observationId}
                          onClick={() => handleVerifyObservation(obs.observationId, 'DUPLICATE')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          disabled={busyId === obs.observationId}
                          onClick={() => handleVerifyObservation(obs.observationId, 'REJECTED')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rose-950 border border-rose-800 hover:bg-rose-900 text-xs font-medium text-rose-200"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Pending Citizen Reports ({pendingIssues.length})
              </h2>
              {pendingIssues.length === 0 ? (
                <div className="text-xs text-slate-400 py-4">No newly submitted citizen reports awaiting triage.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {pendingIssues.map((iss) => (
                    <div key={iss.issueId} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div className="text-sm font-semibold text-white">{iss.title}</div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          Ward {iss.wardNumber ?? 'Unassigned'} · {iss.currentStatus}
                        </div>
                      </div>
                      <p className="text-xs text-slate-300">{iss.description}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={verifyReasons[iss.issueId] || ''}
                          onChange={(e) =>
                            setVerifyReasons((prev) => ({ ...prev, [iss.issueId]: e.target.value }))
                          }
                          placeholder="Verification note / justification..."
                          className="flex-1 min-w-[220px] min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                        />
                        <button
                          type="button"
                          disabled={busyId === iss.issueId}
                          onClick={() => handleQuickIssueStatus(iss.issueId, 'UNDER_REVIEW')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                        >
                          Accept for Review
                        </button>
                        <button
                          type="button"
                          disabled={busyId === iss.issueId}
                          onClick={() => handleQuickIssueStatus(iss.issueId, 'REJECTED')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rose-950 border border-rose-800 text-xs font-medium text-rose-200"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* CORRECTIVE ACTIONS */}
        {!loading && section === 'corrective_actions' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateCorrectiveAction}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit"
            >
              <h2 className="text-base font-semibold text-white">Assign Corrective Action</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Ward</label>
                  <select
                    value={newActionWard}
                    onChange={(e) => setNewActionWard(Number(e.target.value))}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {accessProfile.accessibleWardNumbers.map((w) => (
                      <option key={w} value={w}>
                        Ward {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Priority</label>
                  <select
                    value={newActionPriority}
                    onChange={(e) => setNewActionPriority(e.target.value as any)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Source Record Type</label>
                  <select
                    value={newActionSourceType}
                    onChange={(e) => setNewActionSourceType(e.target.value as any)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="SANITATION_WORKER_OBSERVATION">Worker Observation</option>
                    <option value="CITIZEN_REPORT">Citizen Report</option>
                    <option value="FIELD_INSPECTION">Field Inspection</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Source ID (Optional)</label>
                  <input
                    type="text"
                    value={newActionSourceId}
                    onChange={(e) => setNewActionSourceId(e.target.value)}
                    placeholder="e.g., obs-demo-002"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Assign To Responsible Personnel</label>
                <select
                  value={newActionAssignee}
                  onChange={(e) => setNewActionAssignee(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {staffDirectory.map((s) => (
                    <option key={s.userId} value={s.userId}>
                      {s.displayName} ({s.designationTitle || s.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Waste Category</label>
                  <select
                    value={newActionWaste}
                    onChange={(e) => setNewActionWaste(e.target.value as OperationalWasteCategory)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {Object.entries(OPERATIONAL_WASTE_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <CalendarDateField
                    label={dates.deadline}
                    value={newActionDeadline}
                    onChange={setNewActionDeadline}
                    language={language}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Action Title</label>
                <input
                  type="text"
                  required
                  value={newActionTitle}
                  onChange={(e) => setNewActionTitle(e.target.value)}
                  placeholder="e.g., Clear overflowing bin & dispatch segregated tipper"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Before Condition & Action Instructions</label>
                <textarea
                  rows={3}
                  required
                  value={newActionInstructions}
                  onChange={(e) => setNewActionInstructions(e.target.value)}
                  placeholder="Specify baseline condition and required field remedy..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={creatingAction}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                {creatingAction ? 'Assigning...' : 'Assign Corrective Action'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Active & Completed Corrective Actions ({actions.length})</h2>
              {actions.length === 0 ? (
                <div className="text-sm text-slate-400 py-8 text-center">No corrective actions recorded.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {actions.map((act) => (
                    <div key={act.actionId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div className="text-sm font-semibold text-white">{act.title}</div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {CORRECTIVE_ACTION_STATUS_LABELS[act.status]} · Due {act.deadlineDate}
                        </div>
                      </div>
                      <div className="text-xs text-slate-400">
                        Ward {act.wardNumber} ({act.wardName}) · Assignee: {act.assignedToName} · Source: {act.sourceType.replace(/_/g, ' ')} ({act.sourceRecordId})
                      </div>
                      <div className="text-xs text-slate-300">
                        <strong>Before:</strong> {act.beforeConditionSummary}
                        {act.afterConditionSummary && (
                          <>
                            {' · '}
                            <strong>After:</strong> {act.afterConditionSummary}
                          </>
                        )}
                      </div>
                      {act.status !== 'VERIFIED_CLOSED' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={verifyReasons[act.actionId] || ''}
                            onChange={(e) =>
                              setVerifyReasons((prev) => ({ ...prev, [act.actionId]: e.target.value }))
                            }
                            placeholder="Closure verification remark or escalation reason..."
                            className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                          />
                          <button
                            type="button"
                            disabled={busyId === act.actionId}
                            onClick={() => handleUpdateAction(act.actionId, 'VERIFIED_CLOSED', 'Field completion verified.')}
                            className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                          >
                            Verify & Close
                          </button>
                          {act.status !== 'ESCALATED' && (
                            <button
                              type="button"
                              disabled={busyId === act.actionId}
                              onClick={() => handleUpdateAction(act.actionId, 'ESCALATED', 'Unresolved within timeline; escalated to supervisor.')}
                              className="min-h-[38px] px-3 rounded-lg bg-amber-950 border border-amber-800 text-xs font-medium text-amber-200"
                            >
                              Escalate
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* WARD ANALYTICS */}
        {!loading && section === 'ward_analytics' && dashboard && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Ward Performance & Routing Matrix</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Report counts are never equated directly with poor segregation performance; verified observations and collection logs are tracked separately.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Ward</th>
                      <th className="py-2 px-2 text-right font-medium">Citizen Rpts</th>
                      <th className="py-2 px-2 text-right font-medium">Worker Obs.</th>
                      <th className="py-2 px-2 text-right font-medium">Mixed Flags</th>
                      <th className="py-2 px-2 text-right font-medium">Segregated Rate</th>
                      <th className="py-2 px-2 text-right font-medium">Actions (Open/Done)</th>
                      <th className="py-2 pl-3 font-medium">Routing Pathway</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 tabular-nums">
                    {dashboard.wardBreakdown.slice(0, 20).map((row) => (
                      <tr key={row.wardNumber} className="hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3 font-medium text-white">
                          W{row.wardNumber} · {row.wardName}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{row.citizenReportsCount}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{row.workerObservationsCount}</td>
                        <td className="py-2.5 px-2 text-right text-amber-300">{row.mixedWasteObservationsCount}</td>
                        <td className="py-2.5 px-2 text-right text-emerald-400">
                          {row.segregatedCollectionRatePct !== null ? `${row.segregatedCollectionRatePct}%` : 'N/A'}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300">
                          {row.pendingCorrectiveActionsCount} / {row.completedCorrectiveActionsCount}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-400">
                          {row.escalationPathway.primaryResponsible?.designationTitle || 'Unassigned'} (
                          {row.escalationPathway.routingMode.replace(/_/g, ' ')})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Metric Definitions */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Documented Metric Definitions & Guardrails</h3>
              <div className="divide-y divide-slate-800">
                {dashboard.metricDefinitions.map((m) => (
                  <div key={m.metricKey} className="py-3 first:pt-0 last:pb-0 text-xs space-y-0.5">
                    <div className="font-semibold text-slate-100">{m.label}</div>
                    <div className="text-slate-400">Formula: {m.formula} · Source: {m.dataSource}</div>
                    <div className="text-emerald-300/90">Guardrail: {m.interpretationGuardrail}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ESCALATIONS */}
        {!loading && section === 'escalations' && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Escalated Corrective Actions ({escalatedActions.length})
              </h2>
              {escalatedActions.length === 0 ? (
                <div className="text-xs text-slate-400 py-4">No escalated actions at this time.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {escalatedActions.map((act) => (
                    <div key={act.actionId} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex flex-wrap justify-between gap-2">
                        <div className="text-sm font-semibold text-white">{act.title}</div>
                        <div className="text-xs text-amber-300 tabular-nums">
                          Ward {act.wardNumber} · Escalated to {act.escalatedToName} ({act.escalatedToDesignation})
                        </div>
                      </div>
                      <p className="text-xs text-slate-300">Reason: {act.escalationReason}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Automatic Fallback Escalation Pathways ({wardsWithoutDedicatedOfficial.length} Wards Without Dedicated Ward Official)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Where no dedicated ward-level official is posted, Segregate automatically routes reports to the Zonal Supervisor or Municipal Authority.
                </p>
              </div>
              <div className="divide-y divide-slate-800">
                {wardsWithoutDedicatedOfficial.slice(0, 12).map((row) => (
                  <div key={row.wardNumber} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2 text-xs">
                    <div className="font-medium text-white">
                      Ward {row.wardNumber} ({row.wardName}) · Zone {row.zoneNumber}
                    </div>
                    <div className="text-slate-300">{row.escalationPathway.routingExplanation}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ESTABLISHMENTS */}
        {!loading && section === 'establishments' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Ward Establishments & Bulk Waste Generators ({establishments.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Review commercial shops, manufacturing facilities, clinics, and residential associations registered in your assigned ward(s).
                </p>
              </div>
            </div>

            {establishments.length === 0 ? (
              <div className="p-8 bg-slate-900 border border-slate-800 rounded-2xl text-center text-xs text-slate-400">
                No establishments registered in the selected ward scope.
              </div>
            ) : (
              <div className="space-y-4">
                {establishments.map((est) => (
                  <div key={est.establishmentId} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-white">{est.name}</h3>
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                            {est.registrationNumber}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          Ward {est.wardNumber} ({est.wardName}) · Zone {est.zoneNumber} · {est.address}, {est.locality}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {est.isBulkWasteGenerator && (
                          <span className="px-2.5 py-1 bg-amber-950/80 border border-amber-600/70 text-amber-300 rounded-lg text-xs font-semibold flex items-center gap-1">
                            <Scale size={12} />
                            Bulk Generator (≥100 kg/day)
                          </span>
                        )}
                        <span
                          className={`text-xs px-2.5 py-1 rounded-lg border font-medium ${
                            ESTABLISHMENT_REGISTRATION_STATUS_INFO[est.registrationStatus]?.badgeColor ||
                            'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {ESTABLISHMENT_REGISTRATION_STATUS_INFO[est.registrationStatus]?.label || est.registrationStatus}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-800/40 p-3 rounded-xl border border-slate-700/40">
                      <div>
                        <span className="text-slate-500 block">Category:</span>
                        <span className="text-slate-200 font-medium">
                          {ESTABLISHMENT_CATEGORIES[est.mainCategory]?.shortLabel} · {est.subcategory}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Authorized Contact:</span>
                        <span className="text-slate-200">
                          {est.authorizedContact.fullName} ({est.authorizedContact.email})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Collection Frequency:</span>
                        <span className="text-slate-200 capitalize">
                          {est.collectionSchedule.frequency.toLowerCase().replace('_', ' ')}
                        </span>
                      </div>
                    </div>

                    {est.wasteProfiles.length > 0 && (
                      <div className="text-xs space-y-1">
                        <span className="text-slate-400 font-medium">Waste Streams ({est.wasteProfiles.length}):</span>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {est.wasteProfiles.map((p) => (
                            <span
                              key={p.streamId}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                p.scope === 'SPECIALIZED_REGULATED'
                                  ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                              }`}
                            >
                              {p.streamName} ({p.estimatedQuantityPerDayKg} kg/day)
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {(est.registrationStatus === 'SUBMITTED' || est.registrationStatus === 'PENDING_VERIFICATION') && (
                      <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <input
                          type="text"
                          placeholder="Verification remarks (e.g. On-site segregation verified)"
                          value={verifyReasons[est.establishmentId] || ''}
                          onChange={(e) => setVerifyReasons((prev) => ({ ...prev, [est.establishmentId]: e.target.value }))}
                          className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === est.establishmentId}
                            onClick={() => handleVerifyEstablishment(est.establishmentId)}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <CheckCircle2 size={13} />
                            <span>Verify Registration</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
