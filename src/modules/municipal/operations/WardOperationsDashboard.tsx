/**
 * Phase 9 Stage 3C: Dewas Ward Operations and Field Inspection Management Dashboard.
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import React, { useState, useEffect } from 'react';
import {
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  Plus,
  Layers,
  MapPin,
  Calendar,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Building2,
  FileText,
  UserCheck,
  History,
  Eye,
  Camera,
  RefreshCw,
  X,
  ChevronRight,
  TrendingUp,
  Trash2,
  AlertOctagon,
  ArrowRight,
  Info,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  FieldInspectionRecord,
  FieldInspectionCategory,
  OperationalWasteCategory,
  FieldCollectionStatus,
  FieldSegregationStatus,
  InspectionSeverity,
  InspectionReviewStatus,
  INSPECTION_CATEGORY_LABELS,
  INSPECTION_CATEGORY_DESCRIPTIONS,
  OPERATIONAL_WASTE_CATEGORY_LABELS,
  FIELD_COLLECTION_STATUS_LABELS,
  FIELD_SEGREGATION_STATUS_LABELS,
  INSPECTION_SEVERITY_INFO,
  INSPECTION_REVIEW_STATUS_INFO,
} from '../../../core/types/operations';
import {
  MunicipalRole,
  WardMasterRecord,
  MUNICIPAL_ROLE_LABELS,
  hasMunicipalPermission,
  DATA_CLASSIFICATION_INFO,
} from '../../../core/types/municipal';
import { InspectionFilterOptions } from './WardOperationsService';
import {
  municipalApiClient,
  MunicipalApiError,
} from '../../../core/services/MunicipalApiClient';
import { Button } from '../../../ui/components/Button';

interface WardOperationsDashboardProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenDataRegistry?: () => void;
  onOpenIntelligence?: () => void;
  onOpenAdministration?: () => void;
  onOpenCivicIssues?: () => void;
}

export const WardOperationsDashboard: React.FC<WardOperationsDashboardProps> = ({
  user,
  onClose,
  onOpenDataRegistry,
  onOpenIntelligence,
  onOpenAdministration,
  onOpenCivicIssues,
}) => {
  // Active Tab: 'overview' | 'records' | 'submit' | 'audit_log'
  const [activeTab, setActiveTab] = useState<'overview' | 'records' | 'submit' | 'audit_log'>('overview');

  // Server-verified role and ward scope
  const [verifiedRole, setVerifiedRole] = useState<MunicipalRole>('CITIZEN');
  const [scopedWards, setScopedWards] = useState<WardMasterRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [accessError, setAccessError] = useState<{ status: number; message: string } | null>(null);

  // Core Data State loaded from server
  const [inspections, setInspections] = useState<FieldInspectionRecord[]>([]);
  const [metrics, setMetrics] = useState<any | null>(null);
  const [selectedInspection, setSelectedInspection] = useState<FieldInspectionRecord | null>(null);

  // Filters State
  const [filterWard, setFilterWard] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterReviewStatus, setFilterReviewStatus] = useState<string>('ALL');
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Review & Verification Modal State
  const [reviewActionModalOpen, setReviewActionModalOpen] = useState(false);
  const [selectedReviewAction, setSelectedReviewAction] = useState<
    'APPROVE_VERIFY' | 'REJECT' | 'REQUEST_ACTION' | 'SET_UNDER_REVIEW'
  >('APPROVE_VERIFY');
  const [reviewRemarksInput, setReviewRemarksInput] = useState('');

  // New Inspection Submission Form State
  const [submitForm, setSubmitForm] = useState<{
    wardNumber: number;
    category: FieldInspectionCategory;
    observationDetails: string;
    wasteCategory: OperationalWasteCategory;
    collectionStatus: FieldCollectionStatus;
    segregationStatus: FieldSegregationStatus;
    severity: InspectionSeverity;
    evidenceType: 'DOCUMENTED_OBSERVATION' | 'PHOTOGRAPHIC_REFERENCE' | 'WEIGHBRIDGE_SLIP' | 'COMMUNITY_REPORT';
    evidenceDescription: string;
    inspectorRemarks: string;
  }>({
    wardNumber: 1,
    category: 'DOOR_TO_DOOR_COLLECTION',
    observationDetails: '',
    wasteCategory: 'wet',
    collectionStatus: 'COLLECTION_COMPLETED',
    segregationStatus: 'FULL_SOURCE_SEGREGATION',
    severity: 'LOW',
    evidenceType: 'DOCUMENTED_OBSERVATION',
    evidenceDescription: '',
    inspectorRemarks: '',
  });

  // Notification State
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  // Load Data from Server
  const reloadData = async () => {
    setLoading(true);
    setAccessError(null);
    try {
      const filters: InspectionFilterOptions = {
        wardNumber: filterWard === 'ALL' ? 'ALL' : parseInt(filterWard, 10),
        category: filterCategory === 'ALL' ? 'ALL' : (filterCategory as any),
        reviewStatus: filterReviewStatus === 'ALL' ? 'ALL' : (filterReviewStatus as any),
        severity: filterSeverity === 'ALL' ? 'ALL' : (filterSeverity as any),
        search: searchQuery || undefined,
      };

      const [inspRes, metricsRes, wardsRes] = await Promise.all([
        municipalApiClient.getInspections(filters, user),
        municipalApiClient.getOperationalMetrics(user),
        municipalApiClient.getAdminWards(user),
      ]);

      setInspections(inspRes.inspections);
      setMetrics(metricsRes.metrics);
      setVerifiedRole(inspRes.userRole);
      setScopedWards(wardsRes.wards);
      if (wardsRes.wards.length > 0) {
        setSubmitForm((prev) =>
          wardsRes.wards.some((w) => w.wardNumber === prev.wardNumber)
            ? prev
            : { ...prev, wardNumber: wardsRes.wards[0].wardNumber }
        );
      }
      setSelectedInspection((prev) =>
        prev ? inspRes.inspections.find((r) => r.inspectionId === prev.inspectionId) || prev : null
      );
    } catch (err: any) {
      if (err instanceof MunicipalApiError && (err.isUnauthorized || err.isForbidden)) {
        setAccessError({ status: err.status, message: err.message });
      } else {
        setNotification({
          type: 'error',
          message: err?.message || 'Failed to load ward operations data from server.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadData();
  }, [user, filterWard, filterCategory, filterReviewStatus, filterSeverity, searchQuery]);

  const simulatedRole = verifiedRole;

  // Submit New Inspection via authenticated server API
  const handleSubmitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitForm.observationDetails.trim()) {
      setNotification({ type: 'error', message: 'Structured observation details are mandatory.' });
      return;
    }

    setSubmitting(true);
    try {
      const { inspection: created } = await municipalApiClient.submitInspection(
        {
          wardNumber: Number(submitForm.wardNumber),
          category: submitForm.category,
          observationDetails: submitForm.observationDetails.trim(),
          wasteCategory: submitForm.wasteCategory,
          collectionStatus: submitForm.collectionStatus,
          segregationStatus: submitForm.segregationStatus,
          severity: submitForm.severity,
          supportingEvidence: submitForm.evidenceDescription.trim()
            ? {
                evidenceType: submitForm.evidenceType,
                description: submitForm.evidenceDescription.trim(),
                timestamp: new Date().toISOString(),
              }
            : undefined,
          inspectorRemarks: submitForm.inspectorRemarks.trim(),
          isSimulated: false,
        },
        user
      );

      setNotification({
        type: 'success',
        message: `Inspection '${created.inspectionId}' saved on server for Ward ${created.wardNumber} (${created.wardName}). Status: ${created.reviewStatus} (${created.dataClassification}).`,
      });

      setSubmitForm({
        ...submitForm,
        observationDetails: '',
        evidenceDescription: '',
        inspectorRemarks: '',
      });

      await reloadData();
      setActiveTab('records');
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Failed to submit inspection record to server.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Review / Verification Action via authenticated server API
  const handleExecuteReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInspection) return;
    if (!reviewRemarksInput.trim()) {
      setNotification({ type: 'error', message: 'Mandatory review remarks are required.' });
      return;
    }

    setSubmitting(true);
    try {
      const { inspection: updated } = await municipalApiClient.reviewInspection(
        selectedInspection.inspectionId,
        selectedReviewAction,
        reviewRemarksInput.trim(),
        user
      );

      setNotification({
        type: 'success',
        message: `Inspection '${updated.inspectionId}' updated on server to status: ${updated.reviewStatus} (${updated.dataClassification}).`,
      });

      setReviewActionModalOpen(false);
      setReviewRemarksInput('');
      setSelectedInspection(updated);
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err?.message || 'Review action failed on server.' });
    } finally {
      setSubmitting(false);
    }
  };

  const canRecordInspections = hasMunicipalPermission(verifiedRole, 'FIELD_INSPECTION_RECORD');
  const canReviewInspections = hasMunicipalPermission(verifiedRole, 'FIELD_INSPECTION_REVIEW');
  const canVerifyInspections = hasMunicipalPermission(verifiedRole, 'FIELD_INSPECTION_VERIFY');

  const accessibleWards = scopedWards.map((w) => w.wardNumber);

  if (accessError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex items-center justify-center mx-auto text-amber-400">
            <ShieldAlert size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">
            {accessError.status === 401 ? 'Sign-In Required' : 'Ward Operations Access Restricted'}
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
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-700/60 flex items-center justify-center text-emerald-400 shrink-0">
              <ClipboardCheck size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-white">Dewas Ward Operations &amp; Field Inspections</h1>
                <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded-full">
                  Stage 3C Field Operations
                </span>
                <span className="text-[10px] font-medium bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                  SWM 2026 Audit
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Traceable field observations, door-to-door monitoring, and contamination gap reporting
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
                <Building2 size={14} />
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
            {onOpenAdministration && (
              <button
                type="button"
                onClick={onOpenAdministration}
                title="Switch to Ward Master & Administration"
                className="px-2.5 py-1.5 rounded-xl bg-teal-950/80 border border-teal-700/60 text-teal-300 hover:bg-teal-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Layers size={14} />
                <span className="hidden md:inline">Ward Master &amp; Admin</span>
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

        {/* Verified Role & Data Classification Notice Ribbon */}
        <div className="px-6 py-2.5 bg-slate-900/40 border-b border-slate-800 flex flex-wrap items-center justify-between text-xs text-slate-300 gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-700/60 uppercase">
              Server-Verified Operations
            </span>
            <span className="text-slate-400 text-[11px]">
              Seeded demo records remain <span className="font-semibold text-indigo-300">SIMULATED</span> even if reviewed; live non-simulated submissions require independent verification before becoming <span className="font-semibold text-emerald-300">VERIFIED_OFFICIAL</span>.
            </span>
          </div>

          <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-1">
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
              onClick={() => setActiveTab('overview')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'overview'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <TrendingUp size={14} />
              <span>Operational Overview</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'records'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <FileText size={14} />
              <span>Field Inspection Records ({inspections.length})</span>
            </button>

            {canRecordInspections && (
              <button
                type="button"
                onClick={() => setActiveTab('submit')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                  activeTab === 'submit'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Plus size={14} />
                <span>Log New Inspection</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('audit_log')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'audit_log'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <History size={14} />
              <span>Inspection Audit Trail</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${MUNICIPAL_ROLE_LABELS[simulatedRole].badgeColor}`}>
              Role: {MUNICIPAL_ROLE_LABELS[simulatedRole].label}
            </span>
            {accessibleWards.length < 45 && (
              <span className="text-[10px] text-cyan-400 bg-cyan-950/80 border border-cyan-700/60 px-2 py-0.5 rounded">
                Jurisdiction: Wards [{accessibleWards.join(', ')}]
              </span>
            )}
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* ================================================================ */}
          {/* TAB 1: OPERATIONAL OVERVIEW */}
          {/* ================================================================ */}
          {activeTab === 'overview' && metrics && (
            <div className="space-y-6">
              {/* Top KPI Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-semibold">
                    Total Inspections
                  </span>
                  <span className="text-xl font-bold text-white mt-1 block">
                    {metrics.totalInspections}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Across accessible ward jurisdiction
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-amber-400 uppercase tracking-wider block font-semibold">
                    Awaiting Review
                  </span>
                  <span className="text-xl font-bold text-amber-300 mt-1 block">
                    {metrics.pendingReviewCount}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Pending administrative verification
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-emerald-400 uppercase tracking-wider block font-semibold">
                    Verified Official Records
                  </span>
                  <span className="text-xl font-bold text-emerald-300 mt-1 block">
                    {metrics.verifiedCount}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    Certified with audit evidence
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-rose-400 uppercase tracking-wider block font-semibold">
                    Open Operational Gaps
                  </span>
                  <span className="text-xl font-bold text-rose-300 mt-1 block">
                    {metrics.openOperationalIssues}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">
                    High / Critical / Remediation needed
                  </span>
                </div>
              </div>

              {/* Specific Observations Summary: Mixed Waste & Missed Collections */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-purple-950/30 border border-purple-800/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-200 flex items-center gap-1.5">
                      <AlertOctagon size={16} className="text-purple-400" />
                      <span>Mixed-Waste Commingling Observations</span>
                    </span>
                    <span className="text-base font-bold text-purple-300">
                      {metrics.mixedWasteObservationsCount}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-300/80 leading-relaxed">
                    Observations where segregated fractions were commingled into a single compartment during morning tipper collection or at community bins. Note: Raw observations are never converted into estimated tonnage.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-800/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                      <Clock size={16} className="text-rose-400" />
                      <span>Missed Door-to-Door Collection Beats</span>
                    </span>
                    <span className="text-base font-bold text-rose-300">
                      {metrics.collectionMissedCount}
                    </span>
                  </div>
                  <p className="text-[11px] text-rose-300/80 leading-relaxed">
                    Beats where primary motorized tippers failed to arrive or complete scheduled routes, triggering citizen grievances and vulnerable roadside accumulation.
                  </p>
                </div>
              </div>

              {/* Inspections by Category Distribution */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Layers size={14} className="text-emerald-400" />
                  <span>Inspections Distribution by Category (10 SWM Domains)</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {Object.entries(INSPECTION_CATEGORY_LABELS).map(([catKey, label]) => {
                    const count = metrics.inspectionsByCategory[catKey] || 0;
                    const pct = metrics.totalInspections > 0 ? Math.round((count / metrics.totalInspections) * 100) : 0;
                    return (
                      <div
                        key={catKey}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-semibold text-slate-200 truncate">{label}</div>
                          <div className="text-[10px] text-slate-500 truncate">{INSPECTION_CATEGORY_DESCRIPTIONS[catKey as FieldInspectionCategory]}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono font-bold text-white">{count}</span>
                          <span className="text-[10px] text-slate-500 block">({pct}%)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ward-wise Inspection Density */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <MapPin size={14} className="text-teal-400" />
                  <span>Ward-wise Inspection Density (Top Reporting Wards)</span>
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {Object.entries(metrics.inspectionsByWard)
                    .sort(([, a], [, b]) => (b as number) - (a as number))
                    .slice(0, 12)
                    .map(([wNum, count]) => (
                      <div
                        key={wNum}
                        onClick={() => {
                          setFilterWard(wNum);
                          setActiveTab('records');
                        }}
                        className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-emerald-500/80 cursor-pointer text-center transition-all"
                      >
                        <span className="text-[10px] text-slate-400 uppercase font-mono block">Ward {wNum}</span>
                        <span className="text-base font-bold text-white">{count as number}</span>
                        <span className="text-[9px] text-emerald-400 block mt-0.5">View records</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 2: FIELD INSPECTION RECORDS */}
          {/* ================================================================ */}
          {activeTab === 'records' && (
            <div className="space-y-4">
              {/* Filters Toolbar */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="sm:col-span-2 relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Search ID, observation, inspector, ward..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <select
                    value={filterWard}
                    onChange={(e) => setFilterWard(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Accessible Wards</option>
                    {accessibleWards.map((wNum) => (
                      <option key={wNum} value={wNum.toString()}>
                        Ward {wNum}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Categories</option>
                    {Object.entries(INSPECTION_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <select
                    value={filterReviewStatus}
                    onChange={(e) => setFilterReviewStatus(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">All Review Statuses</option>
                    {Object.entries(INSPECTION_REVIEW_STATUS_INFO).map(([k, info]) => (
                      <option key={k} value={k}>
                        {info.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Records List */}
              <div className="space-y-3">
                {inspections.length === 0 ? (
                  <div className="p-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800 text-slate-400 text-xs">
                    No matching field inspection records found in your authorized jurisdiction.
                  </div>
                ) : (
                  inspections.map((insp) => {
                    const reviewInfo = INSPECTION_REVIEW_STATUS_INFO[insp.reviewStatus];
                    const severityInfo = INSPECTION_SEVERITY_INFO[insp.severity];
                    const collectionInfo = FIELD_COLLECTION_STATUS_LABELS[insp.collectionStatus];
                    const segregationInfo = FIELD_SEGREGATION_STATUS_LABELS[insp.segregationStatus];

                    return (
                      <div
                        key={insp.inspectionId}
                        className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 transition-all space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-emerald-400">
                              {insp.inspectionId}
                            </span>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-white">
                              Ward {insp.wardNumber} ({insp.wardName})
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              Zone {insp.zoneNumber}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${reviewInfo.badgeColor}`}>
                              {reviewInfo.label}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${severityInfo.badgeColor}`}>
                              {severityInfo.label}
                            </span>
                          </div>
                        </div>

                        {/* Category & Observation Details */}
                        <div>
                          <span className="text-xs font-bold text-white block">
                            {INSPECTION_CATEGORY_LABELS[insp.category]}
                          </span>
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                            {insp.observationDetails}
                          </p>
                        </div>

                        {/* Status Badges Row */}
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          <span className={`px-2 py-0.5 rounded border font-semibold ${collectionInfo.badgeColor}`}>
                            {collectionInfo.label}
                          </span>
                          <span className={`px-2 py-0.5 rounded border font-semibold ${segregationInfo.badgeColor}`}>
                            {segregationInfo.label}
                          </span>
                          <span className="px-2 py-0.5 rounded border bg-slate-800/80 text-slate-300 border-slate-700">
                            Waste: {OPERATIONAL_WASTE_CATEGORY_LABELS[insp.wasteCategory]}
                          </span>
                          <span className="text-[10px] text-indigo-400 bg-indigo-950/80 border border-indigo-700/60 px-2 py-0.5 rounded uppercase font-semibold">
                            {insp.dataClassification}
                          </span>
                        </div>

                        {/* Supporting Evidence Bar */}
                        {insp.supportingEvidence && (
                          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 text-xs flex items-start gap-2 text-slate-300">
                            <Camera size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                            <div className="text-[11px]">
                              <span className="font-semibold text-slate-200">
                                Supporting Evidence [{insp.supportingEvidence.evidenceType}]:{' '}
                              </span>
                              <span>{insp.supportingEvidence.description}</span>
                            </div>
                          </div>
                        )}

                        {/* Footer & Actions */}
                        <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-800/80 gap-2 font-mono">
                          <div className="flex items-center gap-2">
                            <span>Inspector: {insp.inspectorName} ({insp.inspectorRole})</span>
                            <span>•</span>
                            <span>{new Date(insp.inspectionTimestamp).toLocaleString()}</span>
                          </div>

                          <div className="flex items-center gap-2 font-sans">
                            {canReviewInspections && insp.reviewStatus !== 'VERIFIED' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedInspection(insp);
                                  setSelectedReviewAction(canVerifyInspections ? 'APPROVE_VERIFY' : 'REQUEST_ACTION');
                                  setReviewActionModalOpen(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-teal-950/80 hover:bg-teal-900 border border-teal-700/60 text-teal-300 text-xs font-semibold transition-all"
                              >
                                Review / Adjudicate
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedInspection(insp);
                                setActiveTab('audit_log');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-all"
                            >
                              Audit Trail ({insp.auditHistory?.length || 0})
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 3: SUBMIT NEW INSPECTION */}
          {/* ================================================================ */}
          {activeTab === 'submit' && (
            <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 max-w-3xl mx-auto space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Plus size={16} className="text-emerald-400" />
                  <span>Log Ward Field Inspection / Sanitation Observation</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Record structured field observations under Solid Waste Management Rules, 2026.
                </p>
              </div>

              <form onSubmit={handleSubmitInspection} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Assigned Ward *
                    </label>
                    <select
                      value={submitForm.wardNumber}
                      onChange={(e) => setSubmitForm({ ...submitForm, wardNumber: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {scopedWards.map((w) => (
                        <option key={w.wardNumber} value={w.wardNumber}>
                          Ward {w.wardNumber} — {w.officialWardName} (Zone {w.zoneNumber})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Inspection Category *
                    </label>
                    <select
                      value={submitForm.category}
                      onChange={(e) => setSubmitForm({ ...submitForm, category: e.target.value as FieldInspectionCategory })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(INSPECTION_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Structured Observation Details *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Describe specific spot conditions, vehicle registration, household beat coverage, or contamination..."
                    value={submitForm.observationDetails}
                    onChange={(e) => setSubmitForm({ ...submitForm, observationDetails: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Waste Category *
                    </label>
                    <select
                      value={submitForm.wasteCategory}
                      onChange={(e) => setSubmitForm({ ...submitForm, wasteCategory: e.target.value as OperationalWasteCategory })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(OPERATIONAL_WASTE_CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Collection Status *
                    </label>
                    <select
                      value={submitForm.collectionStatus}
                      onChange={(e) => setSubmitForm({ ...submitForm, collectionStatus: e.target.value as FieldCollectionStatus })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(FIELD_COLLECTION_STATUS_LABELS).map(([k, info]) => (
                        <option key={k} value={k}>
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Segregation Status *
                    </label>
                    <select
                      value={submitForm.segregationStatus}
                      onChange={(e) => setSubmitForm({ ...submitForm, segregationStatus: e.target.value as FieldSegregationStatus })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(FIELD_SEGREGATION_STATUS_LABELS).map(([k, info]) => (
                        <option key={k} value={k}>
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Severity / Priority *
                    </label>
                    <select
                      value={submitForm.severity}
                      onChange={(e) => setSubmitForm({ ...submitForm, severity: e.target.value as InspectionSeverity })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(INSPECTION_SEVERITY_INFO).map(([k, info]) => (
                        <option key={k} value={k}>
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Evidence Type
                    </label>
                    <select
                      value={submitForm.evidenceType}
                      onChange={(e) => setSubmitForm({ ...submitForm, evidenceType: e.target.value as any })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="DOCUMENTED_OBSERVATION">Documented Field Observation</option>
                      <option value="PHOTOGRAPHIC_REFERENCE">Photographic Reference</option>
                      <option value="WEIGHBRIDGE_SLIP">Weighbridge Receipt / Chit</option>
                      <option value="COMMUNITY_REPORT">Community / Resident Report</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Evidence Description / Reference
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Photo captured of open dumping spot behind community center"
                    value={submitForm.evidenceDescription}
                    onChange={(e) => setSubmitForm({ ...submitForm, evidenceDescription: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Inspector Action Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Advised tipper crew; notified zonal health supervisor"
                    value={submitForm.inspectorRemarks}
                    onChange={(e) => setSubmitForm({ ...submitForm, inspectorRemarks: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('records')}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Submit Field Inspection
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* ================================================================ */}
          {/* TAB 4: AUDIT TRAIL */}
          {/* ================================================================ */}
          {activeTab === 'audit_log' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <History size={16} className="text-emerald-400" />
                    <span>Inspection Lifecycle Audit Trail</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Immutable history of field submissions, administrative reviews, verifications, and remediation orders.
                  </p>
                </div>

                {selectedInspection && (
                  <button
                    type="button"
                    onClick={() => setSelectedInspection(null)}
                    className="text-xs text-slate-400 hover:text-white underline"
                  >
                    Clear Filter (Showing all audits)
                  </button>
                )}
              </div>

              {/* Audit Timeline */}
              <div className="space-y-3">
                {(() => {
                  const auditsToShow = inspections
                    .filter((insp) => !selectedInspection || insp.inspectionId === selectedInspection.inspectionId)
                    .flatMap((insp) =>
                      (insp.auditHistory || []).map((a) => ({
                        ...a,
                        wardNumber: insp.wardNumber,
                        wardName: insp.wardName,
                        category: insp.category,
                      }))
                    )
                    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

                  if (auditsToShow.length === 0) {
                    return (
                      <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400">
                        No audit events recorded yet.
                      </div>
                    );
                  }

                  return auditsToShow.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                              item.actionType === 'INSPECTION_VERIFIED'
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                                : item.actionType === 'REMEDIATION_TRIGGERED'
                                ? 'bg-purple-950 text-purple-300 border-purple-700'
                                : item.actionType === 'INSPECTION_REJECTED'
                                ? 'bg-rose-950 text-rose-300 border-rose-700'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {item.actionType}
                          </span>
                          <span className="font-bold text-white">ID: {item.targetInspectionId}</span>
                          <span className="text-slate-400 font-mono">
                            (Ward {item.wardNumber} — {item.wardName})
                          </span>
                        </div>

                        <span className="text-[11px] text-slate-400 font-mono">
                          {new Date(item.timestamp).toLocaleString()}
                        </span>
                      </div>

                      <p className="text-slate-300 text-[11px] leading-relaxed">
                        <span className="font-semibold text-slate-400">Reason / Remarks: </span>
                        {item.reason}
                      </p>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-800/60 font-mono">
                        <span>Actor: {item.actorEmail} ({item.actorRole})</span>
                        <span>Audit Event ID: {item.id}</span>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          )}
        </div>

        {/* REVIEW & VERIFICATION ADJUDICATION MODAL */}
        {reviewActionModalOpen && selectedInspection && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-lg w-full space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={18} className="text-teal-400" />
                  <h3 className="text-sm font-bold text-white">
                    Review Field Inspection ({selectedInspection.inspectionId})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewActionModalOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between font-semibold text-white">
                  <span>Ward {selectedInspection.wardNumber} ({selectedInspection.wardName})</span>
                  <span className="text-[10px] text-emerald-400">{INSPECTION_CATEGORY_LABELS[selectedInspection.category]}</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {selectedInspection.observationDetails}
                </p>
              </div>

              <form onSubmit={handleExecuteReview} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Adjudication Decision *
                  </label>
                  <select
                    value={selectedReviewAction}
                    onChange={(e) => setSelectedReviewAction(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-teal-500"
                  >
                    {canVerifyInspections && (
                      <option value="APPROVE_VERIFY">
                        Certify as VERIFIED (Grant Official Verification Status)
                      </option>
                    )}
                    <option value="REQUEST_ACTION">
                      Trigger Remediation (ACTION_REQUIRED)
                    </option>
                    <option value="SET_UNDER_REVIEW">
                      Mark as Under Review (UNDER_REVIEW)
                    </option>
                    <option value="REJECT">
                      Reject Record (REJECTED / Invalid)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                    Mandatory Review Remarks & Verification Authority Justification *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="State justification, cross-verification with GPS/beat roster, or dispatched remediation order..."
                    value={reviewRemarksInput}
                    onChange={(e) => setReviewRemarksInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-teal-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReviewActionModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Confirm Adjudication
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
