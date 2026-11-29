/**
 * SortWise Civic — Sanitation Worker Workspace (Mobile-First, Responsive Desktop).
 *
 * Designed for frontline daily waste collection operations:
 * - Worker Dashboard (profile, assigned municipality/wards/areas, supervisor, daily stats)
 * - My Assignments (active collection beats, configurable responsibilities, assigned corrective tasks)
 * - Collection Records (log daily segregated/mixed collection outcomes & view history)
 * - Field Observations (submit timestamped observations with privacy-safe non-PII refs & optional photo)
 * - Report Issue (quick launcher into Civic Issue Reporting)
 * - My Activity (consolidated history of submitted logs, observations, and task completions)
 */

import React, { useCallback, useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  LayoutDashboard,
  ClipboardList,
  Truck,
  Eye,
  AlertTriangle,
  History,
  RefreshCw,
  CheckCircle2,
  Camera,
  MapPin,
  UserCheck,
  Shield,
} from 'lucide-react';
import {
  municipalApiClient,
  MunicipalAccessProfile,
  MunicipalApiError,
} from '../../core/services/MunicipalApiClient';
import {
  CollectionActivityRecord,
  DailyCollectionOutcome,
  DAILY_COLLECTION_OUTCOME_LABELS,
  WorkerFieldObservation,
  WorkerObservationType,
  WORKER_OBSERVATION_TYPE_LABELS,
  CorrectiveActionRecord,
  CORRECTIVE_ACTION_STATUS_LABELS,
  PROVENANCE_SOURCE_LABELS,
} from '../../core/types/workspaces';
import {
  OperationalWasteCategory,
  OPERATIONAL_WASTE_CATEGORY_LABELS,
} from '../../core/types/operations';
import { WorkerAssignmentRecord } from '../../core/types/municipal';
import { CivicIssueReportModal } from '../municipal/issues/CivicIssueReportModal';

type WorkerNavSection =
  | 'dashboard'
  | 'assignments'
  | 'collections'
  | 'observations'
  | 'report_issue'
  | 'activity';

interface SanitationWorkerWorkspaceProps {
  user: FirebaseUser | null;
  accessProfile: MunicipalAccessProfile;
}

export const SanitationWorkerWorkspace: React.FC<SanitationWorkerWorkspaceProps> = ({
  user,
  accessProfile,
}) => {
  const [activeSection, setActiveSection] = useState<WorkerNavSection>('dashboard');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [workerAssignments, setWorkerAssignments] = useState<WorkerAssignmentRecord[]>([]);
  const [collections, setCollections] = useState<CollectionActivityRecord[]>([]);
  const [observations, setObservations] = useState<WorkerFieldObservation[]>([]);
  const [assignedTasks, setAssignedTasks] = useState<CorrectiveActionRecord[]>([]);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState<boolean>(false);

  const defaultWard = accessProfile.accessibleWardNumbers[0] || 1;
  const defaultAreaId = accessProfile.assignedCollectionAreas?.[0]?.collectionAreaId || '';

  // Collection Log Form State
  const [colWard, setColWard] = useState<number>(defaultWard);
  const [colAreaId, setColAreaId] = useState<string>(defaultAreaId);
  const [colOutcome, setColOutcome] = useState<DailyCollectionOutcome>('SEGREGATED_COLLECTED');
  const [colWasteCat, setColWasteCat] = useState<OperationalWasteCategory>('wet');
  const [colCovered, setColCovered] = useState<number>(80);
  const [colSegregated, setColSegregated] = useState<number>(65);
  const [colPointRef, setColPointRef] = useState<string>('');
  const [colRemarks, setColRemarks] = useState<string>('');
  const [submittingCol, setSubmittingCol] = useState<boolean>(false);

  // Field Observation Form State
  const [obsWard, setObsWard] = useState<number>(defaultWard);
  const [obsAreaId, setObsAreaId] = useState<string>(defaultAreaId);
  const [obsType, setObsType] = useState<WorkerObservationType>('MIXED_WASTE_COLLECTION');
  const [obsWasteCat, setObsWasteCat] = useState<OperationalWasteCategory>('mixed');
  const [obsSeverity, setObsSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM');
  const [obsLocationRef, setObsLocationRef] = useState<string>('');
  const [obsRecurring, setObsRecurring] = useState<boolean>(false);
  const [obsRemarks, setObsRemarks] = useState<string>('');
  const [obsPhotoDataUrl, setObsPhotoDataUrl] = useState<string | undefined>(undefined);
  const [obsPhotoMime, setObsPhotoMime] = useState<string | undefined>(undefined);
  const [submittingObs, setSubmittingObs] = useState<boolean>(false);

  // Task Update State
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [taskRemarksById, setTaskRemarksById] = useState<Record<string, string>>({});
  const [taskEvidenceById, setTaskEvidenceById] = useState<Record<string, string>>({});

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [waRes, colRes, obsRes, actRes] = await Promise.all([
        municipalApiClient.listWorkerAssignments({ municipalityId: accessProfile.municipalityId }, user),
        municipalApiClient.listCollectionRecords({ municipalityId: accessProfile.municipalityId }, user),
        municipalApiClient.listWorkerObservations({ municipalityId: accessProfile.municipalityId }, user),
        municipalApiClient.listCorrectiveActions({ municipalityId: accessProfile.municipalityId }, user),
      ]);
      setWorkerAssignments(waRes.workerAssignments || []);
      setCollections(colRes.records || []);
      setObservations(obsRes.observations || []);
      setAssignedTasks(actRes.actions || []);
    } catch (err) {
      const msg = err instanceof MunicipalApiError ? err.message : 'Unable to load sanitation worker workspace.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [accessProfile.municipalityId, user]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handlePhotoUpload = (
    file: File | undefined,
    onLoaded: (dataUrl: string, mime: string) => void
  ) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported photo format. Please select a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Photo exceeds the 2 MB limit. Please capture a smaller image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result, file.type);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCol(true);
    setError(null);
    setNotice(null);
    try {
      const selectedArea = (accessProfile.assignedCollectionAreas || []).find(
        (a) => a.collectionAreaId === colAreaId
      );
      const nonSeg = Math.max(0, colCovered - colSegregated);
      const res = await municipalApiClient.logCollectionRecord(
        {
          municipalityId: accessProfile.municipalityId,
          wardNumber: colWard,
          collectionAreaId: colAreaId || undefined,
          collectionAreaName: selectedArea?.areaName,
          outcome: colOutcome,
          wasteCategory: colWasteCat,
          collectionPointsCovered: colCovered,
          segregatedPointsCount: colSegregated,
          nonSegregatedPointsCount: nonSeg,
          collectionPointRef: colPointRef.trim() || undefined,
          remarks: colRemarks.trim() || DAILY_COLLECTION_OUTCOME_LABELS[colOutcome],
        },
        user
      );
      setCollections((prev) => [res.record, ...prev]);
      setColPointRef('');
      setColRemarks('');
      setNotice(`Collection record ${res.record.recordId} saved for Ward ${res.record.wardNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log collection activity.');
    } finally {
      setSubmittingCol(false);
    }
  };

  const handleSubmitObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obsLocationRef.trim() || !obsRemarks.trim()) {
      setError('Please enter a privacy-safe location/collection point reference and field remarks.');
      return;
    }
    setSubmittingObs(true);
    setError(null);
    setNotice(null);
    try {
      const selectedArea = (accessProfile.assignedCollectionAreas || []).find(
        (a) => a.collectionAreaId === obsAreaId
      );
      const res = await municipalApiClient.submitWorkerObservation(
        {
          municipalityId: accessProfile.municipalityId,
          wardNumber: obsWard,
          collectionAreaId: obsAreaId || undefined,
          collectionAreaName: selectedArea?.areaName,
          locationRef: obsLocationRef.trim(),
          observationType: obsType,
          wasteCategory: obsWasteCat,
          severity: obsSeverity,
          recurringSpot: obsRecurring,
          remarks: obsRemarks.trim(),
          photoEvidenceDataUrl: obsPhotoDataUrl,
          photoMimeType: obsPhotoMime,
        },
        user
      );
      setObservations((prev) => [res.observation, ...prev]);
      setObsLocationRef('');
      setObsRemarks('');
      setObsPhotoDataUrl(undefined);
      setObsPhotoMime(undefined);
      setObsRecurring(false);
      setNotice(
        `Observation ${res.observation.observationId} routed to ${res.observation.routedToName} (${res.observation.routedToDesignation}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit field observation.');
    } finally {
      setSubmittingObs(false);
    }
  };

  const handleTaskStatusChange = async (
    actionId: string,
    nextStatus: 'IN_PROGRESS' | 'COMPLETED'
  ) => {
    setUpdatingTaskId(actionId);
    setError(null);
    setNotice(null);
    try {
      const res = await municipalApiClient.updateCorrectiveAction(
        actionId,
        {
          status: nextStatus,
          completionRemarks: taskRemarksById[actionId] || `Updated status to ${nextStatus} from field.`,
          afterConditionSummary: nextStatus === 'COMPLETED' ? taskRemarksById[actionId] : undefined,
          completionEvidenceDataUrl: taskEvidenceById[actionId],
        },
        user
      );
      setAssignedTasks((prev) => prev.map((t) => (t.actionId === actionId ? res.action : t)));
      setNotice(`Task ${actionId} updated to ${CORRECTIVE_ACTION_STATUS_LABELS[res.action.status]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task.');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const navItems: { id: WorkerNavSection; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: 'dashboard', label: 'Worker Dashboard', icon: LayoutDashboard },
    { id: 'assignments', label: 'My Assignments', icon: ClipboardList },
    { id: 'collections', label: 'Collection Records', icon: Truck },
    { id: 'observations', label: 'Field Observations', icon: Eye },
    { id: 'report_issue', label: 'Report Issue', icon: AlertTriangle },
    { id: 'activity', label: 'My Activity', icon: History },
  ];

  const openTasksCount = assignedTasks.filter((t) => ['ASSIGNED', 'IN_PROGRESS', 'ESCALATED'].includes(t.status)).length;
  const totalPointsToday = collections.reduce((s, c) => s + c.collectionPointsCovered, 0);
  const segregatedPointsToday = collections.reduce((s, c) => s + c.segregatedPointsCount, 0);
  const segregationRate =
    totalPointsToday > 0 ? `${((segregatedPointsToday / totalPointsToday) * 100).toFixed(1)}%` : 'N/A';

  const wardOptions =
    accessProfile.accessibleWardNumbers.length > 0 ? accessProfile.accessibleWardNumbers : [1, 2];

  // Demonstration Identity Correction (Phase 2.2):
  // When viewed by Platform Owner / non-worker staff for demonstration, show a clearly labeled
  // simulated sanitation worker identity instead of 'Platform Executive (Product Owner)'.
  const isDemoWorkerIdentity = accessProfile.role !== 'SANITATION_WORKER';
  const workerDisplayName = isDemoWorkerIdentity
    ? 'Dinesh Yadav (Safai Mitra — Demo)'
    : accessProfile.displayName || accessProfile.email;
  const workerDesignationTitle = isDemoWorkerIdentity
    ? 'Sanitation Worker (Safai Mitra)'
    : accessProfile.designationTitle || 'Sanitation Worker';
  const workerWardsLabel = isDemoWorkerIdentity
    ? 'Ward 1 (Alkapuri)'
    : wardOptions.length > 6
    ? `${wardOptions.length} wards authorised`
    : `Wards: ${wardOptions.join(', ')}`;
  const workerBeatsLabel = isDemoWorkerIdentity
    ? '2 configured collection beats (Alkapuri East & Market Strip)'
    : `${(accessProfile.assignedCollectionAreas || []).length} configured collection beat(s)`;
  const workerSupervisorName = isDemoWorkerIdentity
    ? 'M. Solanki (Daroga / Sanitary Supervisor — Demo)'
    : accessProfile.supervisor?.displayName || 'Automatic Ward / Zonal Routing Active';
  const workerSupervisorTitle = isDemoWorkerIdentity
    ? 'Daroga / Sanitary Supervisor (Zone 1)'
    : accessProfile.supervisor?.designationTitle || 'Routes to designated ward or zonal supervisor';

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 px-4 py-5 pb-24 lg:pb-8">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-slate-900 border border-slate-800 rounded-2xl p-4 h-fit sticky top-20">
        <div className="pb-4 border-b border-slate-800">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-semibold text-emerald-400">Sanitation Worker</span>
            {isDemoWorkerIdentity && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800">
                Demo
              </span>
            )}
          </div>
          <div className="text-sm font-semibold text-white mt-1 truncate">
            {workerDisplayName}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 truncate">
            {workerDesignationTitle} · {accessProfile.municipalityName || 'Dewas Municipal Corporation'}
          </div>
        </div>
        <nav aria-label="Sanitation Worker Navigation" className="mt-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'report_issue') {
                    setIsIssueModalOpen(true);
                  } else {
                    setActiveSection(item.id);
                  }
                }}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={17} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 space-y-5">
        {/* Contextual Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <div className="text-xs text-slate-400">
              Segregate Field Operations · {accessProfile.municipalityName || 'Municipal Operations'}
            </div>
            <h1 className="text-xl font-bold text-white mt-0.5">
              {navItems.find((n) => n.id === activeSection)?.label || 'Worker Dashboard'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsIssueModalOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Report Waste Issue
            </button>
            <button
              type="button"
              onClick={loadWorkspaceData}
              disabled={loading}
              aria-label="Refresh worker data"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Mobile Quick Nav Tabs */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar select-none">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'report_issue') {
                    setIsIssueModalOpen(true);
                  } else {
                    setActiveSection(item.id);
                  }
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-900 border border-slate-800 text-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Status Feedback Banners */}
        {error && (
          <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-800 text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-rose-300 font-semibold px-2 py-1">
              Dismiss
            </button>
          </div>
        )}
        {notice && (
          <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-800 text-xs text-emerald-200 flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-emerald-300 font-semibold px-2 py-1">
              Dismiss
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-900 border border-slate-800 animate-pulse" />
            ))}
          </div>
        )}

        {/* SECTION: WORKER DASHBOARD */}
        {!loading && activeSection === 'dashboard' && (
          <div className="space-y-6">
            {/* Worker Profile & Supervisory Pathway */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck size={18} className="text-emerald-400" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Frontline Collection Assignment Profile
                  </span>
                </div>
                {isDemoWorkerIdentity && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/60 uppercase tracking-wider">
                    Simulated Demo Worker View
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <div className="text-xs text-slate-400">Assigned Personnel</div>
                  <div className="text-base font-semibold text-white mt-1">
                    {workerDisplayName}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {workerDesignationTitle} · {accessProfile.municipalityName || 'Dewas Municipal Corporation'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Assigned Wards & Collection Areas</div>
                  <div className="text-sm font-medium text-slate-100 mt-1 tabular-nums">
                    {workerWardsLabel}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {workerBeatsLabel}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Reporting Supervisor</div>
                  <div className="text-sm font-medium text-slate-100 mt-1">
                    {workerSupervisorName}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {workerSupervisorTitle}
                  </div>
                </div>
              </div>
            </section>

            {/* KPI Summary Row */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Collection Logs</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">{collections.length}</div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">{totalPointsToday} points logged</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Observed Segregation Rate</div>
                <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{segregationRate}</div>
                <div className="text-xs text-slate-400 mt-1">From logged beat points</div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Field Observations</div>
                <div className="text-2xl font-bold text-white mt-1 tabular-nums">{observations.length}</div>
                <div className="text-xs text-slate-400 mt-1 tabular-nums">
                  {observations.filter((o) => o.verificationStatus === 'PENDING_VERIFICATION').length} pending review
                </div>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-400">Open Corrective Tasks</div>
                <div className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{openTasksCount}</div>
                <div className="text-xs text-slate-400 mt-1">Assigned follow-ups</div>
              </div>
            </section>

            {/* Quick Field Actions */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setActiveSection('collections')}
                className="min-h-[68px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-700 text-left transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-semibold text-white">Log Daily Waste Collection</div>
                  <div className="text-xs text-slate-400 mt-1">
                    Record segregated/mixed collection points, route coverage, and bin status
                  </div>
                </div>
                <Truck size={20} className="text-emerald-400 shrink-0 ml-3" />
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('observations')}
                className="min-h-[68px] p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-700 text-left transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="text-sm font-semibold text-white">Submit Field Observation</div>
                  <div className="text-xs text-slate-400 mt-1">
                    Flag mixed waste, overflowing bins, illegal dumping, or recurring spots
                  </div>
                </div>
                <Eye size={20} className="text-emerald-400 shrink-0 ml-3" />
              </button>
            </section>

            {/* Privacy Guardrail */}
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 flex items-start gap-2.5">
              <Shield size={16} className="text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Privacy safeguard: Record street segments, route codes, or bin landmarks rather than personal resident
                names or private phone numbers. Demo baseline rows are clearly labelled as DEMO DATA.
              </span>
            </div>
          </div>
        )}

        {/* SECTION: MY ASSIGNMENTS */}
        {!loading && activeSection === 'assignments' && (
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Configured Beat & Route Assignments</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Responsibilities are configured per worker by authorised municipal supervisors.
                </p>
              </div>
              {workerAssignments.length === 0 ? (
                <div className="text-sm text-slate-400 py-4">
                  No specific beat assignment records found. Contact your supervisor to configure collection areas.
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {workerAssignments.map((wa) => (
                    <div key={wa.workerAssignmentId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-white">{wa.workerName}</div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {wa.status} · Shift {wa.shiftWindow || 'Standard'} · Effective {wa.effectiveFrom}
                        </div>
                      </div>
                      <div className="text-xs text-slate-300 tabular-nums">
                        Wards: {wa.wardNumbers.join(', ')} · Supervisor: {wa.supervisorName}
                      </div>
                      {wa.responsibilities.length > 0 && (
                        <ul className="text-xs text-slate-400 list-disc pl-5 space-y-0.5">
                          {wa.responsibilities.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Assigned Corrective Tasks */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Assigned Follow-up & Corrective Tasks</h2>
              {assignedTasks.length === 0 ? (
                <div className="text-sm text-slate-400 py-4">No corrective tasks currently assigned.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {assignedTasks.map((task) => (
                    <div key={task.actionId} className="py-4 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-white">{task.title}</div>
                          <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                            Ward {task.wardNumber} ({task.wardName}) · Priority {task.priority} · Due {task.deadlineDate} ·{' '}
                            {CORRECTIVE_ACTION_STATUS_LABELS[task.status]}
                            {task.isSimulated ? ' · DEMO DATA' : ''}
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{task.instructions}</p>

                      {['ASSIGNED', 'IN_PROGRESS'].includes(task.status) && (
                        <div className="space-y-2.5 pt-2">
                          <input
                            type="text"
                            value={taskRemarksById[task.actionId] || ''}
                            onChange={(e) =>
                              setTaskRemarksById((prev) => ({ ...prev, [task.actionId]: e.target.value }))
                            }
                            placeholder="Add completion remarks or after-condition notes..."
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer flex items-center gap-1.5">
                              <Camera size={14} />
                              <span>{taskEvidenceById[task.actionId] ? 'Evidence attached' : 'Attach Completion Photo'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) =>
                                  handlePhotoUpload(e.target.files?.[0], (url) =>
                                    setTaskEvidenceById((prev) => ({ ...prev, [task.actionId]: url }))
                                  )
                                }
                              />
                            </label>
                            {task.status === 'ASSIGNED' && (
                              <button
                                type="button"
                                disabled={updatingTaskId === task.actionId}
                                onClick={() => handleTaskStatusChange(task.actionId, 'IN_PROGRESS')}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                              >
                                Start Task
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={updatingTaskId === task.actionId}
                              onClick={() => handleTaskStatusChange(task.actionId, 'COMPLETED')}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5"
                            >
                              <CheckCircle2 size={14} />
                              <span>Mark Completed</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SECTION: COLLECTION RECORDS */}
        {!loading && activeSection === 'collections' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSubmitCollection}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit"
            >
              <h2 className="text-base font-semibold text-white">Record Daily Collection Activity</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Ward</label>
                  <select
                    value={colWard}
                    onChange={(e) => setColWard(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {wardOptions.map((w) => (
                      <option key={w} value={w}>
                        Ward {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Waste Stream</label>
                  <select
                    value={colWasteCat}
                    onChange={(e) => setColWasteCat(e.target.value as OperationalWasteCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {Object.entries(OPERATIONAL_WASTE_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(accessProfile.assignedCollectionAreas || []).length > 0 && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Collection Area / Beat</label>
                  <select
                    value={colAreaId}
                    onChange={(e) => setColAreaId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="">General Ward Beat</option>
                    {(accessProfile.assignedCollectionAreas || []).map((a) => (
                      <option key={a.collectionAreaId} value={a.collectionAreaId}>
                        Ward {a.wardNumber} · {a.areaName} ({a.routeCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-400 mb-1">Collection Outcome</label>
                <select
                  value={colOutcome}
                  onChange={(e) => setColOutcome(e.target.value as DailyCollectionOutcome)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {Object.entries(DAILY_COLLECTION_OUTCOME_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Points Covered</label>
                  <input
                    type="number"
                    min={0}
                    value={colCovered}
                    onChange={(e) => setColCovered(Math.max(0, Number(e.target.value)))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Segregated Points</label>
                  <input
                    type="number"
                    min={0}
                    max={colCovered}
                    value={colSegregated}
                    onChange={(e) => setColSegregated(Math.max(0, Math.min(colCovered, Number(e.target.value))))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Collection Point / Route Ref (No Personal Names)
                </label>
                <input
                  type="text"
                  value={colPointRef}
                  onChange={(e) => setColPointRef(e.target.value)}
                  placeholder="e.g., Beat R1 / Market Cluster B"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Field Remarks</label>
                <textarea
                  rows={3}
                  value={colRemarks}
                  onChange={(e) => setColRemarks(e.target.value)}
                  placeholder="Note segregation compliance, mixed-waste clusters, or route obstacles..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={submittingCol}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
              >
                {submittingCol ? 'Saving Collection Log...' : 'Save Collection Record'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Recent Collection Records</h2>
              {collections.length === 0 ? (
                <div className="text-sm text-slate-400 py-8 text-center">No collection records logged yet.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {collections.map((rec) => (
                    <div key={rec.recordId} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-white">
                          Ward {rec.wardNumber} ({rec.wardName}) · {DAILY_COLLECTION_OUTCOME_LABELS[rec.outcome]}
                        </div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {rec.shiftDate}
                          {rec.isSimulated ? ' · DEMO DATA' : ''}
                        </div>
                      </div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {rec.collectionAreaName} · {rec.segregatedPointsCount}/{rec.collectionPointsCovered} segregated ·{' '}
                        {OPERATIONAL_WASTE_CATEGORY_LABELS[rec.wasteCategory]}
                      </div>
                      <p className="text-xs text-slate-300">{rec.remarks}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION: FIELD OBSERVATIONS */}
        {!loading && activeSection === 'observations' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSubmitObservation}
              className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit"
            >
              <div>
                <h2 className="text-base font-semibold text-white">Submit Field Observation</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Automatically routed to the designated ward official or zonal supervisor.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Ward</label>
                  <select
                    value={obsWard}
                    onChange={(e) => setObsWard(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    {wardOptions.map((w) => (
                      <option key={w} value={w}>
                        Ward {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Severity</label>
                  <select
                    value={obsSeverity}
                    onChange={(e) => setObsSeverity(e.target.value as any)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Observation Type</label>
                <select
                  value={obsType}
                  onChange={(e) => setObsType(e.target.value as WorkerObservationType)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {Object.entries(WORKER_OBSERVATION_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Waste Category</label>
                <select
                  value={obsWasteCat}
                  onChange={(e) => setObsWasteCat(e.target.value as OperationalWasteCategory)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {Object.entries(OPERATIONAL_WASTE_CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Location / Collection Point Reference (Privacy-Safe)
                </label>
                <input
                  type="text"
                  required
                  value={obsLocationRef}
                  onChange={(e) => setObsLocationRef(e.target.value)}
                  placeholder="e.g., Near Bus Stand Twin-Bin #2 (no resident names)"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <label className="flex items-center gap-2.5 min-h-[44px] text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={obsRecurring}
                  onChange={(e) => setObsRecurring(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                <span>Flag as recurring segregation or contamination hotspot</span>
              </label>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Field Remarks</label>
                <textarea
                  rows={3}
                  required
                  value={obsRemarks}
                  onChange={(e) => setObsRemarks(e.target.value)}
                  placeholder="Describe the waste condition observed on beat..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500"
                />
              </div>

              <label className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:text-white cursor-pointer flex items-center justify-center gap-2">
                <Camera size={15} />
                <span>{obsPhotoDataUrl ? 'Photo attached (click to replace)' : 'Attach Optional Field Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handlePhotoUpload(e.target.files?.[0], (url, mime) => {
                      setObsPhotoDataUrl(url);
                      setObsPhotoMime(mime);
                    })
                  }
                />
              </label>

              <button
                type="submit"
                disabled={submittingObs}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
              >
                {submittingObs ? 'Submitting Observation...' : 'Submit to Supervisor'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Submitted Field Observations</h2>
              {observations.length === 0 ? (
                <div className="text-sm text-slate-400 py-8 text-center">No field observations recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {observations.map((obs) => (
                    <div key={obs.observationId} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-white">
                          {WORKER_OBSERVATION_TYPE_LABELS[obs.observationType]}
                        </div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {obs.verificationStatus.replace(/_/g, ' ')} · {obs.severity}
                          {obs.isSimulated ? ' · DEMO DATA' : ''}
                        </div>
                      </div>
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={12} /> Ward {obs.wardNumber} ({obs.wardName}) · {obs.locationRef}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <UserCheck size={12} /> Routed to {obs.routedToName} ({obs.routingMode.replace(/_/g, ' ')})
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{obs.remarks}</p>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Source: {PROVENANCE_SOURCE_LABELS[obs.provenanceSource]} ·{' '}
                        {new Date(obs.submittedAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION: MY ACTIVITY */}
        {!loading && activeSection === 'activity' && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Consolidated Field Activity History</h2>
            <p className="text-xs text-slate-400">
              Historical records remain preserved even if beat or ward assignments change.
            </p>
            <div className="divide-y divide-slate-800">
              {[
                ...collections.map((c) => ({
                  id: c.recordId,
                  time: c.recordedAt,
                  kind: 'Collection Record',
                  title: `Ward ${c.wardNumber} · ${DAILY_COLLECTION_OUTCOME_LABELS[c.outcome]}`,
                  detail: `${c.segregatedPointsCount}/${c.collectionPointsCovered} segregated points — ${c.remarks}`,
                  demo: c.isSimulated,
                })),
                ...observations.map((o) => ({
                  id: o.observationId,
                  time: o.submittedAt,
                  kind: 'Field Observation',
                  title: `Ward ${o.wardNumber} · ${WORKER_OBSERVATION_TYPE_LABELS[o.observationType]}`,
                  detail: `${o.locationRef} · Status: ${o.verificationStatus.replace(/_/g, ' ')}`,
                  demo: o.isSimulated,
                })),
                ...assignedTasks.map((a) => ({
                  id: a.actionId,
                  time: a.lastUpdatedAt,
                  kind: 'Corrective Task',
                  title: `Ward ${a.wardNumber} · ${a.title}`,
                  detail: `Status: ${CORRECTIVE_ACTION_STATUS_LABELS[a.status]} · Due ${a.deadlineDate}`,
                  demo: a.isSimulated,
                })),
              ]
                .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
                .map((entry) => (
                  <div key={entry.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="text-xs text-emerald-400 font-medium">
                        {entry.kind}
                        {entry.demo ? ' · DEMO DATA' : ''}
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5">{entry.title}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{entry.detail}</div>
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {new Date(entry.time).toLocaleString()}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>

      {isIssueModalOpen && (
        <CivicIssueReportModal
          user={user}
          initialMunicipalityId={accessProfile.municipalityId}
          onClose={() => {
            setIsIssueModalOpen(false);
            loadWorkspaceData();
          }}
        />
      )}
    </div>
  );
};
