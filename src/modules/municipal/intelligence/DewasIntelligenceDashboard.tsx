/**
 * Stage 3E: Dewas Municipal Waste Intelligence Dashboard.
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Consolidates Stage 3A (Data Registry), Stage 3B (Ward Administration),
 * Stage 3C (Field Operations), Stage 3D (Civic Issues), and consented household
 * activity into an explainable, privacy-preserving decision-support dashboard.
 *
 * Strictly decoupled from Product Owner Application Analytics.
 */

import React, { useState, useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileText,
  Filter,
  Info,
  Layers,
  Lightbulb,
  Lock,
  MapPin,
  PieChart,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  DATA_CLASSIFICATION_INFO,
  DataClassification,
  MUNICIPAL_ROLE_LABELS,
  MunicipalRole,
  WardMasterRecord,
} from '../../../core/types/municipal';
import {
  IntelligenceDataMode,
  IntelligenceFilterOptions,
  MunicipalIntelligenceBundle,
} from '../../../core/types/intelligence';
import {
  FieldInspectionCategory,
  INSPECTION_CATEGORY_LABELS,
  InspectionReviewStatus,
  INSPECTION_REVIEW_STATUS_INFO,
} from '../../../core/types/operations';
import { CIVIC_ISSUE_CATEGORY_INFO, CivicIssueCategory } from '../../../core/types/issues';
import {
  municipalApiClient,
  MunicipalApiError,
  HouseholdParticipationAnalyticsStatus,
} from '../../../core/services/MunicipalApiClient';
import {
  ClassificationBadge,
  CompositionDonutChart,
  HorizontalBarChart,
  ProvenanceHeader,
  StackedClassificationBar,
  TrendLineChart,
} from './IntelligenceCharts';
import { Button } from '../../../ui/components/Button';

type IntelligenceTab =
  | 'overview'
  | 'ward_equity'
  | 'waste_composition'
  | 'issues_hotspots'
  | 'field_operations'
  | 'decision_support'
  | 'data_quality';

interface DewasIntelligenceDashboardProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenProductAnalytics?: () => void;
  onOpenDataRegistry?: () => void;
  onOpenAdministration?: () => void;
  onOpenOperations?: () => void;
  onOpenCivicIssues?: () => void;
}

const WASTE_STREAM_COLORS: Record<string, string> = {
  wet: '#10b981',
  dry: '#38bdf8',
  sanitary: '#ec4899',
  domestic_hazardous: '#ef4444',
  special_care: '#f59e0b',
  mixed: '#a855f7',
  unclassified: '#64748b',
};

const HOTSPOT_BADGE_STYLE: Record<string, string> = {
  VERIFIED_MUNICIPAL_HOTSPOT: 'bg-emerald-950 text-emerald-300 border-emerald-700/70',
  INSPECTION_CONFIRMED_OBSERVATION: 'bg-cyan-950 text-cyan-300 border-cyan-700/70',
  REPEATED_CITIZEN_REPORTS: 'bg-amber-950 text-amber-300 border-amber-700/70',
  REPORTED_ISSUE_CONCENTRATION: 'bg-slate-800 text-slate-300 border-slate-700',
};

export const DewasIntelligenceDashboard: React.FC<DewasIntelligenceDashboardProps> = ({
  user,
  onClose,
  onOpenProductAnalytics,
  onOpenDataRegistry,
  onOpenAdministration,
  onOpenOperations,
  onOpenCivicIssues,
}) => {
  // Navigation Tab
  const [activeTab, setActiveTab] = useState<IntelligenceTab>('overview');

  // Data Source Mode Selector: LIVE_NON_SIMULATED vs SIMULATED_SANDBOX (never merged blindly)
  const [dataMode, setDataMode] = useState<IntelligenceDataMode>('SIMULATED_SANDBOX');

  // Server-verified role & data state
  const [verifiedRole, setVerifiedRole] = useState<MunicipalRole>('CITIZEN');
  const [accessibleWards, setAccessibleWards] = useState<WardMasterRecord[]>([]);
  const [bundle, setBundle] = useState<MunicipalIntelligenceBundle | null>(null);
  const [householdAnalyticsStatus, setHouseholdAnalyticsStatus] =
    useState<HouseholdParticipationAnalyticsStatus | null>(null);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [accessError, setAccessError] = useState<{ status: number; message: string } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Filters
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [wardFilter, setWardFilter] = useState<string>('ALL');
  const [classificationFilter, setClassificationFilter] = useState<DataClassification | 'ALL'>('ALL');
  const [recordCategoryFilter, setRecordCategoryFilter] = useState<'ALL' | 'INSPECTIONS' | 'ISSUES' | 'DATASETS' | 'HOUSEHOLD'>('ALL');
  const [inspectionCategoryFilter, setInspectionCategoryFilter] = useState<FieldInspectionCategory | 'ALL'>('ALL');
  const [reviewStatusFilter, setReviewStatusFilter] = useState<InspectionReviewStatus | 'ALL'>('ALL');
  const [issueCategoryFilter, setIssueCategoryFilter] = useState<CivicIssueCategory | 'ALL'>('ALL');
  const [wardSearch, setWardSearch] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const loadIntelligence = async () => {
      if (!user) {
        if (!cancelled) {
          setAccessError({
            status: 401,
            message:
              'Sign in with an authorized municipal personnel or platform owner account to view internal waste intelligence.',
          });
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setAccessError(null);
      setFetchError(null);

      try {
        const filters: IntelligenceFilterOptions = {
          mode: dataMode,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          wardNumber:
            wardFilter === 'ALL'
              ? 'ALL'
              : wardFilter === 'UNASSIGNED'
              ? 'UNASSIGNED'
              : parseInt(wardFilter, 10),
          dataClassification: classificationFilter,
          recordCategory: recordCategoryFilter,
          inspectionCategory: inspectionCategoryFilter,
          reviewStatus: reviewStatusFilter,
          issueCategory: issueCategoryFilter,
        };

        const [intelRes, wardsRes] = await Promise.all([
          municipalApiClient.getMunicipalIntelligence(filters, user),
          municipalApiClient.getAdminWards(user).catch(() => ({ wards: [] as WardMasterRecord[] })),
        ]);

        if (!cancelled) {
          setBundle(intelRes.intelligence);
          setVerifiedRole(intelRes.userRole);
          setHouseholdAnalyticsStatus(intelRes.householdParticipationAnalytics);
          setPersistenceNotice(intelRes.persistenceNotice);
          setAccessibleWards(wardsRes.wards);
        }
      } catch (err: any) {
        if (!cancelled) {
          if (err instanceof MunicipalApiError && (err.isUnauthorized || err.isForbidden)) {
            setAccessError({ status: err.status, message: err.message });
            setBundle(null);
          } else {
            setFetchError(err?.message || 'Unable to load municipal waste intelligence from the server.');
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadIntelligence();
    return () => {
      cancelled = true;
    };
  }, [
    user,
    dataMode,
    startDate,
    endDate,
    wardFilter,
    classificationFilter,
    recordCategoryFilter,
    inspectionCategoryFilter,
    reviewStatusFilter,
    issueCategoryFilter,
    refreshTick,
  ]);

  if (accessError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex items-center justify-center mx-auto text-amber-400">
            <Lock size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">
            {accessError.status === 401 ? 'Authentication Required' : 'Municipal Intelligence Access Restricted'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">{accessError.message}</p>
          <p className="text-[11px] text-slate-500">
            Citizens may use the separate Public Transparency Dashboard from the Profile screen.
          </p>
          <Button variant="outline" size="sm" fullWidth onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  const filteredWardRows = (bundle?.wardEquity.wards || []).filter((w) => {
    if (!wardSearch.trim()) return true;
    const q = wardSearch.toLowerCase().trim();
    return (
      w.officialWardName.toLowerCase().includes(q) ||
      String(w.wardNumber) === q ||
      `ward ${w.wardNumber}`.includes(q) ||
      (w.administrativeIdentifier && w.administrativeIdentifier.toLowerCase().includes(q))
    );
  });

  const tabs: Array<{ id: IntelligenceTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: '1. Overview', icon: <Activity size={13} /> },
    { id: 'ward_equity', label: '2. Ward Equity', icon: <MapPin size={13} /> },
    { id: 'waste_composition', label: '3. Waste Composition', icon: <PieChart size={13} /> },
    { id: 'issues_hotspots', label: '4. Issues & Hotspots', icon: <FileText size={13} /> },
    { id: 'field_operations', label: '5. Field Ops', icon: <ClipboardCheck size={13} /> },
    { id: 'decision_support', label: '6. Decision Support', icon: <Lightbulb size={13} /> },
    { id: 'data_quality', label: '7. Data Quality', icon: <Database size={13} /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-7xl max-h-[95vh] flex flex-col shadow-2xl overflow-hidden">
        {/* TOP HEADER BAR */}
        <div className="px-5 py-4 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-700/60 flex items-center justify-center text-emerald-400 shrink-0">
              <TrendingUp size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-white truncate">
                  Dewas Municipal Waste Intelligence Dashboard
                </h1>
                <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded-full">
                  Stage 3E • SWM 2026
                </span>
                <span className="text-[10px] font-semibold bg-amber-950 text-amber-300 border border-amber-700/60 px-2 py-0.5 rounded-full">
                  Competition Pilot Demo
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                B. Municipal Intelligence (Solid Waste Operations) — strictly separated from A. Product Analytics
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenProductAnalytics && (
              <button
                type="button"
                onClick={onOpenProductAnalytics}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-[11px] font-semibold flex items-center gap-1.5"
                title="Switch to A. Product Owner Application Analytics"
              >
                <BarChart3 size={13} className="text-emerald-400" />
                <span>Product Analytics</span>
              </button>
            )}
            {onOpenDataRegistry && (
              <button
                type="button"
                onClick={onOpenDataRegistry}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-[11px] font-medium flex items-center gap-1"
              >
                <Database size={13} className="text-emerald-400" />
                <span className="hidden lg:inline">Registry</span>
              </button>
            )}
            {onOpenAdministration && (
              <button
                type="button"
                onClick={onOpenAdministration}
                className="px-2.5 py-1.5 rounded-xl bg-teal-950/70 border border-teal-800/60 text-teal-300 hover:bg-teal-900/70 text-[11px] font-medium flex items-center gap-1"
              >
                <Layers size={13} />
                <span className="hidden lg:inline">Wards</span>
              </button>
            )}
            {onOpenOperations && (
              <button
                type="button"
                onClick={onOpenOperations}
                className="px-2.5 py-1.5 rounded-xl bg-cyan-950/70 border border-cyan-800/60 text-cyan-300 hover:bg-cyan-900/70 text-[11px] font-medium flex items-center gap-1"
              >
                <ClipboardCheck size={13} />
                <span className="hidden lg:inline">Field Ops</span>
              </button>
            )}
            {onOpenCivicIssues && (
              <button
                type="button"
                onClick={onOpenCivicIssues}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-950/70 border border-indigo-800/60 text-indigo-300 hover:bg-indigo-900/70 text-[11px] font-medium flex items-center gap-1"
              >
                <FileText size={13} />
                <span className="hidden lg:inline">Civic Issues</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Refresh consolidated intelligence"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close Municipal Intelligence Dashboard"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* DATA SOURCE MODE SELECTOR + PILOT BANNER + ROLE INSPECTOR */}
        <div className="px-5 py-3 bg-slate-900/70 border-b border-slate-800 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Mandatory Two-Mode Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Data Mode:</span>
              <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setDataMode('LIVE_NON_SIMULATED');
                    setClassificationFilter('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                    dataMode === 'LIVE_NON_SIMULATED'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  1. LIVE / NON-SIMULATED DATA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDataMode('SIMULATED_SANDBOX');
                    setClassificationFilter('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                    dataMode === 'SIMULATED_SANDBOX'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  2. SIMULATED WARD SANDBOX
                </button>
              </div>
            </div>

            {/* Server-Verified Role Badge */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-400 font-medium">Server-Verified Role:</span>
              <span className="px-2.5 py-1 rounded-lg border bg-cyan-950/80 border-cyan-700/70 text-cyan-200 text-[10px] font-bold">
                {MUNICIPAL_ROLE_LABELS[verifiedRole]?.label || verifiedRole}
              </span>
              <span className="text-[10px] text-slate-500">
                ({accessibleWards.length} wards in scope)
              </span>
            </div>
          </div>

          {/* Competition Demonstration & Mode Notice */}
          <div
            className={`px-3 py-2 rounded-xl border text-[11px] flex items-start gap-2 ${
              dataMode === 'SIMULATED_SANDBOX'
                ? 'bg-indigo-950/40 border-indigo-800/60 text-indigo-200'
                : 'bg-amber-950/30 border-amber-800/60 text-amber-200'
            }`}
          >
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>
                <strong>Competition Pilot Demonstration:</strong> Not officially adopted or live-connected to Dewas Municipal Corporation.{' '}
                {dataMode === 'SIMULATED_SANDBOX'
                  ? 'Currently viewing SIMULATED WARD SANDBOX records only (strictly isolated from live citizen records).'
                  : 'Currently viewing LIVE / NON-SIMULATED records only (zero simulated sandbox data merged).'}
              </div>
              {householdAnalyticsStatus && !householdAnalyticsStatus.enabled && (
                <div className="text-[10px] text-slate-300">
                  <strong>Household Participation Aggregation Disabled:</strong> {householdAnalyticsStatus.disclosure}
                </div>
              )}
              {persistenceNotice && (
                <div className="text-[10px] text-slate-400">{persistenceNotice}</div>
              )}
            </div>
          </div>

          {/* Global Filters Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-0.5">
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Ward Jurisdiction</label>
              <select
                value={wardFilter}
                onChange={(e) => setWardFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white"
              >
                <option value="ALL">All Accessible Wards ({accessibleWards.length})</option>
                {(verifiedRole === 'PLATFORM_OWNER' || verifiedRole === 'MUNICIPAL_ADMIN') && (
                  <option value="UNASSIGNED">Unassigned Ward Only</option>
                )}
                {accessibleWards.map((w) => (
                  <option key={w.wardNumber} value={String(w.wardNumber)}>
                    Ward {w.wardNumber} — {w.officialWardName} {w.verificationStatus === 'PROVISIONAL' ? '(Provisional)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Data Classification</label>
              <select
                value={classificationFilter}
                onChange={(e) => setClassificationFilter(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white"
              >
                <option value="ALL">All in Selected Mode</option>
                {(Object.keys(DATA_CLASSIFICATION_INFO) as DataClassification[]).map((cls) => (
                  <option key={cls} value={cls}>
                    {DATA_CLASSIFICATION_INFO[cls].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-400 block mb-0.5">Record Category</label>
              <select
                value={recordCategoryFilter}
                onChange={(e) => setRecordCategoryFilter(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-white"
              >
                <option value="ALL">All Domains</option>
                <option value="INSPECTIONS">Field Inspections (Stage 3C)</option>
                <option value="ISSUES">Civic Issues (Stage 3D)</option>
                <option value="HOUSEHOLD">Consented Household Activity</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setWardFilter('ALL');
                  setClassificationFilter('ALL');
                  setRecordCategoryFilter('ALL');
                  setInspectionCategoryFilter('ALL');
                  setReviewStatusFilter('ALL');
                  setIssueCategoryFilter('ALL');
                  setWardSearch('');
                }}
                className="w-full py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 border border-slate-700"
              >
                Reset Filters
              </button>
            </div>
          </div>

          {/* 7 MODULE TABS */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 border transition-all ${
                  activeTab === t.id
                    ? 'bg-emerald-950/90 border-emerald-500 text-emerald-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && !bundle ? (
            <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3 max-w-xl mx-auto my-6">
              <RefreshCw size={28} className="mx-auto text-emerald-400 animate-spin" />
              <p className="text-xs text-slate-300">Consolidating server-side Dewas municipal waste intelligence...</p>
            </div>
          ) : fetchError || !bundle ? (
            <div className="p-8 rounded-2xl bg-rose-950/30 border border-rose-800/60 text-center space-y-3 max-w-xl mx-auto my-6">
              <ShieldAlert size={32} className="mx-auto text-rose-400" />
              <h2 className="text-base font-bold text-white">Unable to Load Municipal Intelligence</h2>
              <p className="text-xs text-rose-200 leading-relaxed">
                {fetchError || 'Server intelligence bundle was unavailable.'}
              </p>
              <Button variant="outline" size="sm" onClick={() => setRefreshTick((t) => t + 1)}>
                Retry Server Request
              </Button>
            </div>
          ) : (
            <>
              {/* ============================================================
                  TAB 1: MUNICIPAL OVERVIEW
              ============================================================ */}
              {activeTab === 'overview' && (
                <div className="space-y-5">
                  <ProvenanceHeader provenance={bundle.overview.provenance} />

                  {/* Honest Empty State for LIVE Mode when no live records exist */}
                  {dataMode === 'LIVE_NON_SIMULATED' && !bundle.overview.hasLiveOperationalRecords && (
                    <div className="p-4 rounded-2xl bg-slate-900 border border-amber-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-200">
                        <Info size={16} className="shrink-0 mt-0.5 text-amber-400" />
                        <div>
                          <div className="font-bold">No Live Non-Simulated Operational Records Yet</div>
                          <p className="text-[11px] text-slate-300 mt-0.5">
                            Rather than inventing real-world performance, live KPIs honestly report 0 operational records. Submit a live citizen issue (Stage 3D), record a field inspection (Stage 3C), or switch to <strong>Simulated Ward Sandbox</strong> to inspect synthetic demonstration analytics.
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDataMode('SIMULATED_SANDBOX')}
                        className="shrink-0 border-indigo-700 text-indigo-300"
                      >
                        Inspect Simulated Sandbox
                      </Button>
                    </div>
                  )}

                  {/* KPI Grid — Distinct Non-Conflated Counters */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Registered Wards</div>
                      <div className="text-2xl font-extrabold text-white">
                        {bundle.overview.accessibleWardsCount}
                        <span className="text-xs font-normal text-slate-400"> / {bundle.overview.totalRegisteredWards}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {bundle.overview.wardsWithOperationalRecordsCount} with operational records •{' '}
                        <span className="text-amber-300">{bundle.overview.provisionalWardsCount} provisional</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Field Inspections (Stage 3C)</div>
                      <div className="text-2xl font-extrabold text-cyan-300">{bundle.overview.totalFieldInspections}</div>
                      <div className="text-[11px] text-slate-400">
                        <span className="text-amber-300">{bundle.overview.inspectionsAwaitingReview} awaiting review</span> •{' '}
                        <span className="text-emerald-300">{bundle.overview.inspectionsVerifiedOfficial} verified official</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Civic Issues (Stage 3D)</div>
                      <div className="text-2xl font-extrabold text-indigo-300">{bundle.overview.totalCivicIssues}</div>
                      <div className="text-[11px] text-slate-400">
                        <span className="text-rose-300">{bundle.overview.issuesAwaitingAction} awaiting action</span> •{' '}
                        <span className="text-emerald-300">{bundle.overview.issuesResolved} resolved</span>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Report Entity Breakdown</div>
                      <div className="text-sm font-bold text-white pt-1">
                        {bundle.overview.householdReportsCount} Household • {bundle.overview.establishmentReportsCount} Establishment
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Consented sorting actions: {bundle.overview.consentedHouseholdActionsCount}
                      </div>
                    </div>
                  </div>

                  {/* Stacked Source Classification Breakdown */}
                  <StackedClassificationBar
                    counts={bundle.overview.classificationBreakdown}
                    title="Operational Records by Source Classification"
                    unit="Record Counts"
                    reportingPeriod={bundle.overview.provenance.reportingPeriod}
                  />

                  {/* Registered Datasets Summary (Stage 3A Integration) */}
                  <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-white">Integrated Municipal Data Registry (Stage 3A)</h4>
                        <p className="text-[10px] text-slate-400">
                          Source provenance, reference periods, verification status, and historical disclaimers
                        </p>
                      </div>
                      {onOpenDataRegistry && (
                        <button
                          type="button"
                          onClick={onOpenDataRegistry}
                          className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                        >
                          <span>Manage Datasets</span>
                          <ArrowUpRight size={13} />
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                            <th className="py-2 pr-3">Dataset</th>
                            <th className="py-2 pr-3">Source Organisation</th>
                            <th className="py-2 pr-3">Classification</th>
                            <th className="py-2 pr-3">Reference Period</th>
                            <th className="py-2 pr-3">Verification</th>
                            <th className="py-2">Warnings</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {bundle.overview.datasetsSummary.map((ds) => (
                            <tr key={ds.datasetId} className="align-top">
                              <td className="py-2.5 pr-3">
                                <div className="font-semibold text-white">{ds.datasetName}</div>
                                <div className="text-[10px] text-slate-400">
                                  {ds.recordsCount} records • Unit: {ds.measurementUnit}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 text-slate-300 text-[11px]">{ds.sourceOrganisation}</td>
                              <td className="py-2.5 pr-3">
                                <ClassificationBadge classification={ds.dataClassification} />
                              </td>
                              <td className="py-2.5 pr-3 text-[11px] text-slate-300 font-mono">
                                {ds.referencePeriod}
                                <div className="text-[10px] text-slate-500">
                                  Updated: {new Date(ds.lastUpdated).toLocaleDateString()}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-emerald-300 border border-slate-700">
                                  {ds.verificationStatus}
                                </span>
                              </td>
                              <td className="py-2.5 text-[11px] text-amber-300 max-w-xs">
                                {ds.warnings.length > 0 ? ds.warnings.join(' ') : <span className="text-slate-500">None</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================
                  TAB 2: WARD PERFORMANCE & EQUITY
              ============================================================ */}
              {activeTab === 'ward_equity' && (
                <div className="space-y-4">
                  <ProvenanceHeader provenance={bundle.wardEquity.provenance} />

                  {/* Equity Policy + GIS Unavailable Notice */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-800/60 text-xs text-cyan-100 flex items-start gap-2">
                      <ShieldCheck size={16} className="shrink-0 mt-0.5 text-cyan-400" />
                      <span>{bundle.wardEquity.equityDisclaimer}</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-300 flex items-start gap-2">
                      <MapPin size={16} className="shrink-0 mt-0.5 text-amber-400" />
                      <span>
                        <strong>No Fabricated Map Polygons:</strong> {bundle.wardEquity.gisUnavailableNotice}
                      </span>
                    </div>
                  </div>

                  {/* Ward Bar Comparison (Non-Ranked — Sorted by Ward Number) */}
                  <HorizontalBarChart
                    title="Ward-Wise Operational Observations (Inspections + Civic Reports, Ordered by Ward Number — Non-Ranked)"
                    unit="Combined Distinct Observations (Inspections / Issues)"
                    reportingPeriod={bundle.wardEquity.provenance.reportingPeriod}
                    classifications={bundle.wardEquity.provenance.sourceClassifications}
                    data={filteredWardRows
                      .filter((w) => w.inspectionsSubmitted + w.civicIssuesReported > 0)
                      .map((w) => ({
                        label: `Ward ${w.wardNumber} — ${w.officialWardName}`,
                        value: w.inspectionsSubmitted + w.civicIssuesReported,
                        secondaryValue: w.inspectionsVerifiedOfficial,
                        secondaryLabel: 'verified official insp.',
                        badge: w.isProvisionalMapping ? 'Provisional ID' : w.administrativeIdentifier || 'Verified',
                      }))}
                    emptyMessage="No ward-level operational observations match the current mode and filters."
                  />

                  {/* Search & Drill-down Ward Table */}
                  <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-white">
                          Dewas Ward Comparison Table ({filteredWardRows.length} accessible wards)
                        </h4>
                        <p className="text-[10px] text-slate-400">
                          Privacy threshold: &ge; {bundle.wardEquity.privacyThresholdMinContributors} consented contributors required for ward household metrics.
                          {bundle.wardEquity.unassignedWardIssuesCount > 0 &&
                            ` • ${bundle.wardEquity.unassignedWardIssuesCount} unassigned-ward issue(s) excluded from per-ward rows.`}
                        </p>
                      </div>
                      <input
                        type="text"
                        value={wardSearch}
                        onChange={(e) => setWardSearch(e.target.value)}
                        placeholder="Search ward number or name..."
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 w-60"
                      />
                    </div>

                    <div className="overflow-x-auto max-h-[420px]">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-[10px] uppercase text-slate-400">
                          <tr>
                            <th className="py-2 pr-3">Ward & Status</th>
                            <th className="py-2 pr-3">Inspections (Sub / Rev / Ver)</th>
                            <th className="py-2 pr-3">Civic Issues (Tot / Open / Res)</th>
                            <th className="py-2 pr-3">Collection Obs (Comp / Miss / Mix)</th>
                            <th className="py-2 pr-3">Household Participation</th>
                            <th className="py-2">Coverage & Drill-Down</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredWardRows.map((w) => (
                            <tr key={w.wardNumber} className="hover:bg-slate-900/80">
                              <td className="py-2.5 pr-3">
                                <div className="font-bold text-white">
                                  Ward {w.wardNumber} — {w.officialWardName}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                                  <span className="text-slate-400">Zone {w.zoneNumber}</span>
                                  {w.isProvisionalMapping ? (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800/60">
                                      Provisional Mapping
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/60 font-mono">
                                      {w.administrativeIdentifier}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-slate-200">
                                {w.inspectionsSubmitted} / {w.inspectionsReviewed} /{' '}
                                <span className="text-emerald-400">{w.inspectionsVerifiedOfficial}</span>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-slate-200">
                                {w.civicIssuesReported} / <span className="text-rose-300">{w.openIssues}</span> /{' '}
                                <span className="text-emerald-300">{w.resolvedIssues}</span>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-slate-300">
                                {w.collectionCompletedObs} / <span className="text-rose-300">{w.collectionMissedObs}</span> /{' '}
                                <span className="text-purple-300">{w.mixedCollectionObs}</span>
                              </td>
                              <td className="py-2.5 pr-3 text-[11px]">
                                {w.householdParticipationAvailable ? (
                                  <span className="text-emerald-300 font-semibold">
                                    {w.householdSortingActionsCount} actions ({w.householdContributorsCount} contributors)
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{w.householdSuppressionNotice}</span>
                                )}
                              </td>
                              <td className="py-2.5 text-[11px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                      w.dataCoverageStatus === 'SUFFICIENT_OBSERVATIONS'
                                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
                                        : w.dataCoverageStatus === 'INSUFFICIENT_DATA'
                                        ? 'bg-amber-950/70 text-amber-300 border-amber-800/60'
                                        : 'bg-slate-900 text-slate-400 border-slate-700'
                                    }`}
                                  >
                                    {w.dataCoverageStatus.replace(/_/g, ' ')}
                                  </span>
                                  {(w.civicIssuesReported > 0 || w.inspectionsSubmitted > 0) && (
                                    <div className="flex gap-1">
                                      {w.civicIssuesReported > 0 && onOpenCivicIssues && (
                                        <button
                                          type="button"
                                          onClick={onOpenCivicIssues}
                                          className="text-[10px] text-indigo-300 hover:underline"
                                        >
                                          Issues →
                                        </button>
                                      )}
                                      {w.inspectionsSubmitted > 0 && onOpenOperations && (
                                        <button
                                          type="button"
                                          onClick={onOpenOperations}
                                          className="text-[10px] text-cyan-300 hover:underline"
                                        >
                                          Inspections →
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================
                  TAB 3: WASTE COMPOSITION INTELLIGENCE
              ============================================================ */}
              {activeTab === 'waste_composition' && (
                <div className="space-y-5">
                  <ProvenanceHeader provenance={bundle.wasteComposition.provenance} />

                  {/* Strict Tonnage Guardrail Banner */}
                  <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-800/60 text-xs text-emerald-200 flex items-start gap-2">
                    <ShieldCheck size={16} className="shrink-0 mt-0.5 text-emerald-400" />
                    <span>{bundle.wasteComposition.tonnageIntegrityNotice}</span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <CompositionDonutChart
                      title="Observed Waste Stream Composition (Counts Only)"
                      unit="Observation Counts"
                      reportingPeriod={bundle.wasteComposition.provenance.reportingPeriod}
                      classifications={bundle.wasteComposition.provenance.sourceClassifications}
                      slices={bundle.wasteComposition.categories.map((c) => ({
                        label: c.label,
                        value: c.totalObservationsCount,
                        color: WASTE_STREAM_COLORS[c.category] || '#64748b',
                      }))}
                    />

                    <TrendLineChart
                      title="Observation Activity Trend by Source"
                      unit="Daily Observation Counts"
                      reportingPeriod={bundle.wasteComposition.provenance.reportingPeriod}
                      classifications={bundle.wasteComposition.provenance.sourceClassifications}
                      points={bundle.wasteComposition.observationTrend.map((pt) => ({
                        date: pt.date,
                        seriesA: dataMode === 'SIMULATED_SANDBOX' ? pt.simulated : pt.citizenReported + pt.aiObserved,
                        seriesB: pt.fieldInspections,
                      }))}
                      seriesALabel={
                        dataMode === 'SIMULATED_SANDBOX'
                          ? 'Simulated Sandbox Records'
                          : 'Citizen-Reported + AI-Observed'
                      }
                      seriesBLabel="Non-Simulated Field Inspections"
                    />
                  </div>

                  {/* Source-Separated 7-Category Table */}
                  <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2">
                    <h4 className="text-xs font-bold text-white">7-Stream Source Separation Matrix (Zero Weight Conversion)</h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                            <th className="py-2 pr-3">Waste Stream</th>
                            <th className="py-2 pr-3">Citizen Reported</th>
                            <th className="py-2 pr-3">AI Observed</th>
                            <th className="py-2 pr-3">Field Insp (Submitted)</th>
                            <th className="py-2 pr-3">Field Insp (Verified)</th>
                            <th className="py-2 pr-3">Simulated (Demo)</th>
                            <th className="py-2">Total Obs.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 font-mono">
                          {bundle.wasteComposition.categories.map((c) => (
                            <tr key={c.category}>
                              <td className="py-2 pr-3 font-sans font-semibold text-white flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: WASTE_STREAM_COLORS[c.category] }}
                                />
                                <span>{c.label}</span>
                              </td>
                              <td className="py-2 pr-3 text-blue-300">{c.citizenReportedIssueCount}</td>
                              <td className="py-2 pr-3 text-purple-300">{c.aiObservedScanCount}</td>
                              <td className="py-2 pr-3 text-amber-300">{c.fieldInspectionSubmittedCount}</td>
                              <td className="py-2 pr-3 text-emerald-300">{c.fieldInspectionVerifiedCount}</td>
                              <td className="py-2 pr-3 text-indigo-300">{c.simulatedRecordCount}</td>
                              <td className="py-2 font-bold text-white">{c.totalObservationsCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Historical Official 2021 Tonnage Baseline (Explicitly Isolated) */}
                  {bundle.wasteComposition.historicalOfficialBaseline.available && (
                    <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-800/60 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-amber-200">
                              {bundle.wasteComposition.historicalOfficialBaseline.datasetName}
                            </h4>
                            <ClassificationBadge classification="HISTORICAL_OFFICIAL" />
                          </div>
                          <p className="text-[11px] text-amber-200/80 mt-0.5">
                            {bundle.wasteComposition.historicalOfficialBaseline.disclaimer}
                          </p>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-lg font-extrabold text-amber-300">
                            {bundle.wasteComposition.historicalOfficialBaseline.totalTpd} TPD
                          </div>
                          <div className="text-[10px] text-amber-400/80">
                            {bundle.wasteComposition.historicalOfficialBaseline.reportingPeriod}
                          </div>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-amber-900/50 text-[10px] uppercase text-amber-300/80">
                              <th className="py-1.5 pr-3">Zone</th>
                              <th className="py-1.5 pr-3">Wards</th>
                              <th className="py-1.5 pr-3">Wet (TPD)</th>
                              <th className="py-1.5 pr-3">Dry (TPD)</th>
                              <th className="py-1.5 pr-3">Domestic Haz. (TPD)</th>
                              <th className="py-1.5">Total (2021 TPD)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-amber-900/30 font-mono text-amber-100">
                            {bundle.wasteComposition.historicalOfficialBaseline.zones.map((z) => (
                              <tr key={z.zoneNumber}>
                                <td className="py-1.5 pr-3">Zone {z.zoneNumber}</td>
                                <td className="py-1.5 pr-3 font-sans">{z.wardRange}</td>
                                <td className="py-1.5 pr-3">{z.wetWasteTpd}</td>
                                <td className="py-1.5 pr-3">{z.dryWasteTpd}</td>
                                <td className="py-1.5 pr-3">{z.domesticHazardousTpd}</td>
                                <td className="py-1.5 font-bold">{z.totalGenerationTpd}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================
                  TAB 4: CIVIC ISSUES & WASTE HOTSPOTS
              ============================================================ */}
              {activeTab === 'issues_hotspots' && (
                <div className="space-y-5">
                  <ProvenanceHeader provenance={bundle.issuesAndHotspots.provenance} />

                  {/* Issue Category Filter + Register Navigation */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 p-3 rounded-2xl">
                    <div className="flex items-center gap-2">
                      <Filter size={14} className="text-indigo-400" />
                      <select
                        value={issueCategoryFilter}
                        onChange={(e) => setIssueCategoryFilter(e.target.value as any)}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                      >
                        <option value="ALL">All 10 SWM Issue Categories</option>
                        {(Object.keys(CIVIC_ISSUE_CATEGORY_INFO) as CivicIssueCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {CIVIC_ISSUE_CATEGORY_INFO[cat].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {onOpenCivicIssues && (
                      <Button variant="outline" size="sm" onClick={onOpenCivicIssues} className="text-xs border-indigo-700 text-indigo-300">
                        Open Stage 3D Issue Register →
                      </Button>
                    )}
                  </div>

                  {/* Lifecycle Status Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Total Issues</div>
                      <div className="text-xl font-extrabold text-white">{bundle.issuesAndHotspots.totalIssues}</div>
                      <div className="text-[10px] text-slate-500">
                        {bundle.issuesAndHotspots.citizenReportedCount} citizen • {bundle.issuesAndHotspots.simulatedCount} sim
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Pending Triage</div>
                      <div className="text-xl font-extrabold text-amber-300">{bundle.issuesAndHotspots.pendingCount}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Assigned / Action</div>
                      <div className="text-xl font-extrabold text-cyan-300">
                        {bundle.issuesAndHotspots.assignedCount + bundle.issuesAndHotspots.actionInitiatedCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Resolved</div>
                      <div className="text-xl font-extrabold text-emerald-300">{bundle.issuesAndHotspots.resolvedCount}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Reopened</div>
                      <div className="text-xl font-extrabold text-rose-300">{bundle.issuesAndHotspots.reopenedCount}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Avg Resolution Time</div>
                      <div className="text-xl font-extrabold text-white">
                        {bundle.issuesAndHotspots.averageResolutionHours !== null
                          ? `${bundle.issuesAndHotspots.averageResolutionHours}h`
                          : 'N/A'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        n={bundle.issuesAndHotspots.resolutionTimeSampleSize}
                        {bundle.issuesAndHotspots.resolutionTimeExcludedCount > 0 &&
                          ` (${bundle.issuesAndHotspots.resolutionTimeExcludedCount} excl.)`}
                      </div>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <HorizontalBarChart
                      title="Civic Waste Issues by SWM Category"
                      unit="Issue Count"
                      reportingPeriod={bundle.issuesAndHotspots.provenance.reportingPeriod}
                      classifications={bundle.issuesAndHotspots.provenance.sourceClassifications}
                      data={bundle.issuesAndHotspots.byCategory.map((c) => ({
                        label: c.label,
                        value: c.count,
                        secondaryValue: c.openCount,
                        secondaryLabel: 'open',
                        colorClass: 'bg-indigo-500/80',
                      }))}
                    />
                    <TrendLineChart
                      title="Issue Submission vs Resolution Trend"
                      unit="Issues per Day"
                      reportingPeriod={bundle.issuesAndHotspots.provenance.reportingPeriod}
                      classifications={bundle.issuesAndHotspots.provenance.sourceClassifications}
                      points={bundle.issuesAndHotspots.resolutionTrend.map((t) => ({
                        date: t.date,
                        seriesA: t.submitted,
                        seriesB: t.resolved,
                      }))}
                      seriesALabel="Submitted"
                      seriesAColor="#818cf8"
                      seriesBLabel="Resolved"
                      seriesBColor="#10b981"
                    />
                  </div>

                  {/* Evidence-Gated Hotspot Signals */}
                  <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-white">Evidence-Gated Issue Concentrations & Hotspot Signals</h4>
                        <p className="text-[10px] text-slate-400">{bundle.issuesAndHotspots.geolocationNotice}</p>
                      </div>
                    </div>

                    {bundle.issuesAndHotspots.hotspotSignals.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                        No multi-report concentrations or inspection-corroborated problem clusters in the selected mode and filters.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {bundle.issuesAndHotspots.hotspotSignals.map((sig) => (
                          <div key={sig.signalId} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  HOTSPOT_BADGE_STYLE[sig.evidenceLabel] || 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                {sig.evidenceLabelDisplay}
                              </span>
                              <div className="flex gap-1">
                                {sig.sourceClassifications.map((c) => (
                                  <ClassificationBadge key={c} classification={c} />
                                ))}
                              </div>
                            </div>
                            <div className="text-xs font-bold text-white">
                              {sig.wardNumber ? `Ward ${sig.wardNumber} (${sig.wardName})` : 'Unassigned Ward'} —{' '}
                              {CIVIC_ISSUE_CATEGORY_INFO[sig.primaryCategory]?.label || sig.primaryCategory}
                            </div>
                            <p className="text-[11px] text-slate-300">{sig.justification}</p>
                            <div className="text-[10px] text-slate-400 flex flex-wrap gap-3">
                              <span>Locality: {sig.localityHint}</span>
                              <span>Reports: {sig.issueCount} ({sig.openIssueCount} open)</span>
                              <span>Linked Insp: {sig.linkedInspectionCount} ({sig.verifiedInspectionCount} verified)</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ============================================================
                  TAB 5: COLLECTION & FIELD OPERATIONS (STAGE 3C)
              ============================================================ */}
              {activeTab === 'field_operations' && (
                <div className="space-y-5">
                  <ProvenanceHeader provenance={bundle.fieldOperations.provenance} />

                  {/* Stage 3C Sub-Filters */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 p-3 rounded-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={inspectionCategoryFilter}
                        onChange={(e) => setInspectionCategoryFilter(e.target.value as any)}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                      >
                        <option value="ALL">All Inspection Categories</option>
                        {(Object.keys(INSPECTION_CATEGORY_LABELS) as FieldInspectionCategory[]).map((cat) => (
                          <option key={cat} value={cat}>
                            {INSPECTION_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={reviewStatusFilter}
                        onChange={(e) => setReviewStatusFilter(e.target.value as any)}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white"
                      >
                        <option value="ALL">All Review Statuses</option>
                        {(Object.keys(INSPECTION_REVIEW_STATUS_INFO) as InspectionReviewStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {INSPECTION_REVIEW_STATUS_INFO[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {onOpenOperations && (
                      <Button variant="outline" size="sm" onClick={onOpenOperations} className="text-xs border-cyan-700 text-cyan-300">
                        Open Stage 3C Field Operations →
                      </Button>
                    )}
                  </div>

                  {/* Denominator Warning */}
                  <div className="p-3 rounded-2xl bg-amber-950/25 border border-amber-800/50 text-xs text-amber-200 flex items-start gap-2">
                    <Info size={15} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>{bundle.fieldOperations.efficiencyDenominatorNotice}</span>
                  </div>

                  {/* Submitted vs Independently Verified Outcomes Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Collection Completed</div>
                      <div className="text-xl font-extrabold text-emerald-300">
                        {bundle.fieldOperations.collectionCompletedSubmitted}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Verified Official: <strong>{bundle.fieldOperations.collectionCompletedVerified}</strong>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Partially Completed</div>
                      <div className="text-xl font-extrabold text-amber-300">
                        {bundle.fieldOperations.collectionPartialSubmitted}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Verified Official: <strong>{bundle.fieldOperations.collectionPartialVerified}</strong>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Missed Collection</div>
                      <div className="text-xl font-extrabold text-rose-300">
                        {bundle.fieldOperations.collectionMissedSubmitted}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Verified Official: <strong>{bundle.fieldOperations.collectionMissedVerified}</strong>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Mixed-Waste Collection</div>
                      <div className="text-xl font-extrabold text-purple-300">
                        {bundle.fieldOperations.mixedWasteCollectionSubmitted}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Verified Official: <strong>{bundle.fieldOperations.mixedWasteCollectionVerified}</strong>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Segregated Collected</div>
                      <div className="text-xl font-extrabold text-teal-300">
                        {bundle.fieldOperations.segregatedCollectionSubmitted}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Verified Official: <strong>{bundle.fieldOperations.segregatedCollectionVerified}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Secondary Operational Indicators */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Overflowing Bins Obs.</span>
                      <strong className="text-amber-300 font-mono">{bundle.fieldOperations.overflowingBinObservations}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Open Dumping Obs.</span>
                      <strong className="text-rose-300 font-mono">{bundle.fieldOperations.openDumpingObservations}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Awaiting Review</span>
                      <strong className="text-amber-300 font-mono">{bundle.fieldOperations.awaitingReviewCount}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">Verified Outcomes</span>
                      <strong className="text-emerald-300 font-mono">{bundle.fieldOperations.verifiedOfficialCount}</strong>
                    </div>
                  </div>

                  <HorizontalBarChart
                    title="Field Inspections by Operational Domain (Submitted vs Verified Official)"
                    unit="Inspection Count"
                    reportingPeriod={bundle.fieldOperations.provenance.reportingPeriod}
                    classifications={bundle.fieldOperations.provenance.sourceClassifications}
                    data={bundle.fieldOperations.byCategory.map((c) => ({
                      label: c.label,
                      value: c.submittedCount,
                      secondaryValue: c.verifiedCount,
                      secondaryLabel: 'verified',
                      colorClass: 'bg-cyan-500/80',
                    }))}
                  />
                </div>
              )}

              {/* ============================================================
                  TAB 6: DECISION SUPPORT & RECOMMENDED ACTIONS
              ============================================================ */}
              {activeTab === 'decision_support' && (
                <div className="space-y-4">
                  <ProvenanceHeader provenance={bundle.decisionSupport.provenance} />

                  <div className="p-3.5 rounded-2xl bg-indigo-950/30 border border-indigo-800/60 text-xs text-indigo-200 flex items-start gap-2">
                    <Lightbulb size={16} className="shrink-0 mt-0.5 text-indigo-400" />
                    <span>{bundle.decisionSupport.advisoryBanner}</span>
                  </div>

                  {bundle.decisionSupport.recommendations.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 rounded-2xl bg-slate-900 border border-slate-800">
                      No actionable operational patterns detected for the selected mode and filters.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {bundle.decisionSupport.recommendations.map((rec) => (
                        <div key={rec.recommendationId} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  rec.priorityLevel === 'HIGH'
                                    ? 'bg-rose-950 text-rose-300 border-rose-700/60'
                                    : rec.priorityLevel === 'MEDIUM'
                                    ? 'bg-amber-950 text-amber-300 border-amber-700/60'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                {rec.priorityLevel} ATTENTION
                              </span>
                              <h4 className="text-sm font-bold text-white">{rec.identifiedPattern}</h4>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {rec.sourceClassifications.map((c) => (
                                <ClassificationBadge key={c} classification={c} />
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                              <div className="text-[10px] uppercase text-slate-400 font-semibold">Supporting Evidence</div>
                              <p className="text-slate-200">{rec.supportingDataSummary}</p>
                              <div className="text-[10px] text-slate-400">
                                <strong>Relevant Wards:</strong>{' '}
                                {rec.relevantWards.length > 0
                                  ? rec.relevantWards.slice(0, 12).map((w) => `W${w}`).join(', ') +
                                    (rec.relevantWards.length > 12 ? ` (+${rec.relevantWards.length - 12} more)` : '')
                                  : 'Unassigned / Citywide'}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono truncate" title={rec.supportingRecordIds.join(', ')}>
                                Trace IDs: {rec.supportingRecordIds.slice(0, 5).join(', ')}
                                {rec.supportingRecordIds.length > 5 ? ` (+${rec.supportingRecordIds.length - 5})` : ''}
                              </div>
                            </div>

                            <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-900/50 space-y-1">
                              <div className="text-[10px] uppercase text-emerald-400 font-semibold">Suggested Municipal Action</div>
                              <p className="text-slate-200">{rec.suggestedAction}</p>
                              <div className="text-[10px] text-amber-300/90 pt-1">
                                <strong>Limitations:</strong> {rec.confidenceOrLimitations}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                            <span>Period: {rec.reportingPeriod}</span>
                            <span className="font-semibold text-amber-300 italic">{rec.advisoryNotice}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================
                  TAB 7: DATA QUALITY & COVERAGE PANEL (SECTION 12)
              ============================================================ */}
              {activeTab === 'data_quality' && (
                <div className="space-y-5">
                  <ProvenanceHeader provenance={bundle.dataQuality.provenance} />

                  <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>{bundle.dataQuality.absenceOfReportsDisclaimer}</span>
                  </div>

                  {/* Quality KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Registered Datasets</div>
                      <div className="text-xl font-extrabold text-white">{bundle.dataQuality.registeredDatasetsCount}</div>
                      <div className="text-[10px] text-emerald-400">
                        {bundle.dataQuality.verifiedDatasetsCount} verified • {bundle.dataQuality.historicalDatasetsCount} historical
                      </div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Citizen / AI Records</div>
                      <div className="text-xl font-extrabold text-blue-300">
                        {bundle.dataQuality.citizenReportedRecordsCount} / {bundle.dataQuality.aiObservedRecordsCount}
                      </div>
                      <div className="text-[10px] text-slate-400">Citizen-reported / AI-observed</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Simulated Records</div>
                      <div className="text-xl font-extrabold text-indigo-300">{bundle.dataQuality.simulatedRecordsCount}</div>
                      <div className="text-[10px] text-slate-400">Isolated in Sandbox mode</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Missing Ward / Bad TS</div>
                      <div className="text-xl font-extrabold text-amber-300">
                        {bundle.dataQuality.recordsMissingWardCount} / {bundle.dataQuality.recordsIncompleteTimestampCount}
                      </div>
                      <div className="text-[10px] text-slate-400">Unassigned ward / bad timestamp</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                      <div className="text-[10px] text-slate-400">Awaiting Verification</div>
                      <div className="text-xl font-extrabold text-rose-300">
                        {bundle.dataQuality.recordsAwaitingVerificationCount}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Latest update:{' '}
                        {bundle.dataQuality.mostRecentDatasetUpdate
                          ? new Date(bundle.dataQuality.mostRecentDatasetUpdate).toLocaleDateString()
                          : 'N/A'}
                      </div>
                    </div>
                  </div>

                  {/* Identified Data Gaps */}
                  <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
                    <h4 className="text-xs font-bold text-white">Identified Structural Data Gaps & Missing Sources</h4>
                    <div className="space-y-2">
                      {bundle.dataQuality.dataGaps.map((gap) => (
                        <div key={gap.gapId} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                  gap.severity === 'HIGH'
                                    ? 'bg-rose-950 text-rose-300 border-rose-700/60'
                                    : gap.severity === 'MEDIUM'
                                    ? 'bg-amber-950 text-amber-300 border-amber-700/60'
                                    : 'bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                {gap.severity} GAP
                              </span>
                              <span className="text-xs font-bold text-white">{gap.domain}</span>
                            </div>
                            <p className="text-xs text-slate-300">{gap.description}</p>
                            <p className="text-[11px] text-slate-400">
                              <strong>Impact:</strong> {gap.impactOnDecisions}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
