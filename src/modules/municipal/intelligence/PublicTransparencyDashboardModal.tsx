/**
 * Stage 3E: Public Waste Transparency Dashboard (Citizen-Facing).
 * Scope: Multi-Municipality Public Transparency (Initial Pilot: Dewas Municipal Corporation, SWM Rules 2026).
 *
 * Strictly restricted to approved, privacy-protected aggregated information.
 * NEVER exposes household identities, individual reports, contact details,
 * internal remarks, staff names/emails, private photos, tracking tokens,
 * internal audit logs, or unverified ward performance rankings.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Database,
  ExternalLink,
  Globe,
  Info,
  Lock,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  IntelligenceDataMode,
  PublicTransparencyDashboardData,
} from '../../../core/types/intelligence';
import {
  municipalApiClient,
  HouseholdParticipationAnalyticsStatus,
  PublicMunicipalitySummary,
} from '../../../core/services/MunicipalApiClient';
import {
  ClassificationBadge,
  HorizontalBarChart,
  TrendLineChart,
} from './IntelligenceCharts';

interface PublicTransparencyDashboardModalProps {
  initialMunicipalityId?: string;
  onClose: () => void;
  onOpenReportModal?: () => void;
  onOpenTrackerModal?: () => void;
}

const CITIZEN_EMPTY_STATE_MESSAGE =
  'No citizen reports have been submitted yet. Submit a report to help demonstrate how civic waste issues can be tracked and resolved.';

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\/.+/i.test(url.trim());
}

export const PublicTransparencyDashboardModal: React.FC<PublicTransparencyDashboardModalProps> = ({
  initialMunicipalityId,
  onClose,
  onOpenReportModal,
  onOpenTrackerModal,
}) => {
  const [municipalities, setMunicipalities] = useState<PublicMunicipalitySummary[]>([]);
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>(initialMunicipalityId || '');
  const [municipalitiesReady, setMunicipalitiesReady] = useState<boolean>(false);

  const [dataMode, setDataMode] = useState<IntelligenceDataMode>('LIVE_NON_SIMULATED');
  const [publicData, setPublicData] = useState<PublicTransparencyDashboardData | null>(null);
  const [householdStatus, setHouseholdStatus] = useState<HouseholdParticipationAnalyticsStatus | null>(null);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await municipalApiClient.listPublicMunicipalities();
        if (cancelled) return;
        setMunicipalities(res.municipalities);
        setSelectedMunicipalityId((prev) => {
          if (prev && res.municipalities.some((m) => m.municipalityId === prev)) {
            return prev;
          }
          if (initialMunicipalityId && res.municipalities.some((m) => m.municipalityId === initialMunicipalityId)) {
            return initialMunicipalityId;
          }
          return res.defaultMunicipalityId || res.municipalities[0]?.municipalityId || '';
        });
      } catch {
        // Fallback cleanly to server default municipality if directory lookup fails
      } finally {
        if (!cancelled) setMunicipalitiesReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialMunicipalityId]);

  const loadTransparency = useCallback(async (mode: IntelligenceDataMode, municipalityId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await municipalApiClient.getPublicTransparency(mode, municipalityId || undefined);
      setPublicData(response.transparency);
      setHouseholdStatus(response.householdParticipationAnalytics || null);
      setPersistenceNotice(response.persistenceNotice || null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load public waste transparency dashboard from server.');
      setPublicData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!municipalitiesReady) return;
    loadTransparency(dataMode, selectedMunicipalityId || undefined);
  }, [dataMode, selectedMunicipalityId, municipalitiesReady, loadTransparency]);

  const activeMunicipality =
    municipalities.find((m) => m.municipalityId === selectedMunicipalityId) || null;
  const activeMunicipalityName =
    publicData?.municipalityName || activeMunicipality?.municipalityName || 'Public Waste';
  const activeMunicipalityLocation =
    publicData?.municipalityDistrict && publicData?.municipalityState
      ? `${publicData.municipalityDistrict}, ${publicData.municipalityState}`
      : activeMunicipality
      ? `${activeMunicipality.district}, ${activeMunicipality.state}`
      : null;

  const isLiveEmpty =
    dataMode === 'LIVE_NON_SIMULATED' &&
    publicData !== null &&
    publicData.aggregatedIssues.totalReported === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-4xl max-h-[93vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-cyan-950/80 border border-cyan-700/60 flex items-center justify-center text-cyan-400 shrink-0">
              <Globe size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white truncate">
                  {activeMunicipalityName} — Public Waste Transparency Dashboard
                </h2>
                <span className="text-[10px] font-semibold bg-amber-950 text-amber-300 border border-amber-700/60 px-2 py-0.5 rounded-full">
                  Pilot Demo — Not Official Portal
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Aggregated, privacy-protected solid waste management overview for citizens
                {activeMunicipalityLocation ? ` • ${activeMunicipalityLocation}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadTransparency(dataMode, selectedMunicipalityId || undefined)}
              disabled={loading}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
              aria-label="Refresh Public Transparency Dashboard"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Close Public Transparency Dashboard"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Municipality Selector & Data Mode Toggle (Explicitly Separated) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {municipalities.length > 1 ? (
                <div className="flex items-center gap-2">
                  <Building2 size={14} className="text-cyan-400 shrink-0" />
                  <select
                    aria-label="Select Municipality for Public Transparency"
                    value={selectedMunicipalityId}
                    onChange={(e) => setSelectedMunicipalityId(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    {municipalities.map((m) => (
                      <option key={m.municipalityId} value={m.municipalityId} className="bg-slate-950 text-white">
                        {m.municipalityName} ({m.state})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200">
                  <Building2 size={13} className="text-cyan-400 shrink-0" />
                  <span>{activeMunicipalityName}</span>
                </div>
              )}

              <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setDataMode('LIVE_NON_SIMULATED')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                    dataMode === 'LIVE_NON_SIMULATED'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Citizen Reports
                </button>
                <button
                  type="button"
                  onClick={() => setDataMode('SIMULATED_SANDBOX')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                    dataMode === 'SIMULATED_SANDBOX'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Simulated Demo Sandbox
                </button>
              </div>
            </div>

            {publicData && (
              <div className="flex flex-wrap items-center gap-1.5">
                {publicData.sourceClassificationsIncluded.map((c) => (
                  <ClassificationBadge key={c} classification={c} />
                ))}
              </div>
            )}
          </div>

          {loading && !publicData && (
            <div className="p-8 rounded-2xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
              <RefreshCw size={20} className="animate-spin text-cyan-400 mx-auto" />
              <div className="text-sm font-semibold text-white">Loading live public transparency snapshot from server...</div>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/70 text-xs text-rose-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-400" />
                <div>
                  <div className="font-bold">Could not load public transparency data</div>
                  <p className="text-rose-200/80 mt-0.5">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadTransparency(dataMode, selectedMunicipalityId || undefined)}
                className="px-3 py-1.5 rounded-lg bg-rose-800/60 hover:bg-rose-700 text-white text-[11px] font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {publicData && (
            <>
              {/* Mandatory Pilot Portal Disclaimer */}
              <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
                <div className="space-y-1">
                  <div className="font-bold">{publicData.pilotPortalDisclaimer}</div>
                  <p className="text-[11px] text-amber-200/80">{publicData.privacyNotice}</p>
                  {householdStatus && !householdStatus.enabled && (
                    <p className="text-[11px] text-amber-300/90 font-medium">{householdStatus.disclosure}</p>
                  )}
                  {persistenceNotice && (
                    <p className="text-[10px] text-slate-400">{persistenceNotice}</p>
                  )}
                </div>
              </div>

              {/* Honest Empty State When No Live Citizen Reports Exist */}
              {isLiveEmpty && (
                <div className="p-4 rounded-2xl bg-slate-900/90 border border-cyan-800/50 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 max-w-2xl">
                    <Info size={16} className="text-cyan-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {CITIZEN_EMPTY_STATE_MESSAGE}
                    </p>
                  </div>
                  {onOpenReportModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenReportModal();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shrink-0"
                    >
                      Submit a Report
                    </button>
                  )}
                </div>
              )}

              {/* Aggregated Civic Issue Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Total Issues Raised</div>
                  <div className="text-2xl font-extrabold text-white mt-1">
                    {publicData.aggregatedIssues.totalReported}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {dataMode === 'SIMULATED_SANDBOX'
                      ? `${publicData.aggregatedIssues.simulatedCount} simulated demo`
                      : `${publicData.aggregatedIssues.citizenReportedCount} citizen reported`}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">In Progress / Active</div>
                  <div className="text-2xl font-extrabold text-cyan-300 mt-1">
                    {publicData.aggregatedIssues.inProgressCount}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Active review & field response</div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Resolved & Verified</div>
                  <div className="text-2xl font-extrabold text-emerald-300 mt-1">
                    {publicData.aggregatedIssues.resolvedCount}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {publicData.aggregatedIssues.resolutionRatePercent !== null
                      ? `${publicData.aggregatedIssues.resolutionRatePercent}% of non-duplicate`
                      : 'No records yet'}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Avg Resolution</div>
                  <div className="text-2xl font-extrabold text-white mt-1">
                    {publicData.aggregatedIssues.averageResolutionHours !== null
                      ? `${publicData.aggregatedIssues.averageResolutionHours}h`
                      : 'N/A'}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Valid timestamps only</div>
                </div>
              </div>

              {/* Secondary Status Breakdown (Verified & Assigned, Rejected, Duplicate, Reopened) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Pending Verification</div>
                  <div className="text-base font-bold text-sky-400 mt-0.5">
                    {publicData.aggregatedIssues.pendingVerificationCount ?? 0}
                  </div>
                  <div className="text-[10px] text-slate-500">Awaiting supervisor triage</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Verified & Assigned</div>
                  <div className="text-base font-bold text-indigo-400 mt-0.5">
                    {publicData.aggregatedIssues.verifiedAssignedCount ?? 0}
                  </div>
                  <div className="text-[10px] text-slate-500">Assigned for field action</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Rejected Reports</div>
                  <div className="text-base font-bold text-rose-400 mt-0.5">
                    {publicData.aggregatedIssues.rejectedCount ?? 0}
                  </div>
                  <div className="text-[10px] text-slate-500">Excluded from resolution rate</div>
                </div>

                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                  <div className="text-[10px] uppercase text-slate-400 font-semibold">Duplicate & Reopened</div>
                  <div className="text-base font-bold text-amber-400 mt-0.5">
                    {(publicData.aggregatedIssues.duplicateCount ?? 0) + (publicData.aggregatedIssues.reopenedCount ?? 0)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Duplicate: {publicData.aggregatedIssues.duplicateCount ?? 0} • Reopened: {publicData.aggregatedIssues.reopenedCount ?? 0}
                  </div>
                </div>
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <HorizontalBarChart
                  title="Aggregated Reports by SWM Issue Category"
                  unit="Aggregated Report Counts"
                  reportingPeriod="All available records in selected mode"
                  classifications={dataMode === 'SIMULATED_SANDBOX' ? ['SIMULATED'] : ['CITIZEN_REPORTED']}
                  data={publicData.aggregatedIssues.byCategory.map((c) => ({
                    label: c.label,
                    value: c.count,
                    colorClass: 'bg-cyan-500/80',
                  }))}
                  emptyMessage={
                    dataMode === 'LIVE_NON_SIMULATED'
                      ? CITIZEN_EMPTY_STATE_MESSAGE
                      : 'No simulated demonstration issues available for this municipality.'
                  }
                />

                <TrendLineChart
                  title="Aggregated Reporting & Resolution Trend"
                  unit="Daily Counts"
                  reportingPeriod={
                    publicData.participationTrend.length > 0
                      ? `${publicData.participationTrend[0].date} to ${publicData.participationTrend[publicData.participationTrend.length - 1].date}`
                      : 'No activity logged in selected period'
                  }
                  classifications={dataMode === 'SIMULATED_SANDBOX' ? ['SIMULATED'] : ['CITIZEN_REPORTED']}
                  points={publicData.participationTrend.map((pt) => ({
                    date: pt.date,
                    seriesA: pt.reportedCount,
                    seriesB: pt.resolvedCount,
                  }))}
                  seriesALabel="Daily Reports Received"
                  seriesBLabel="Daily Resolutions Verified"
                  allowCumulativeToggle={true}
                  emptyMessage={
                    dataMode === 'LIVE_NON_SIMULATED'
                      ? CITIZEN_EMPTY_STATE_MESSAGE
                      : 'No daily trend data available in simulated sandbox for this municipality.'
                  }
                />
              </div>

              {/* Privacy-Gated Ward Participation */}
              <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Lock size={14} className="text-emerald-400" />
                    <span>
                      Ward-Level Segregation Participation (Privacy Threshold &ge; {publicData.wardProgressPrivacyThreshold} Contributors)
                    </span>
                  </h3>
                </div>
                {publicData.wardProgressEligibleWards.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
                    <Info size={14} className="shrink-0 mt-0.5 text-slate-500" />
                    <span>
                      No wards currently meet the minimum privacy threshold of {publicData.wardProgressPrivacyThreshold} unique consented contributors.
                      {publicData.suppressedWardsCount > 0 &&
                        ` (${publicData.suppressedWardsCount} ward(s) with smaller sample sizes are intentionally suppressed to protect household privacy.)`}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {publicData.wardProgressEligibleWards.map((w) => (
                      <div key={w.wardNumber} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            Ward {w.wardNumber} — {w.wardName}
                          </span>
                          <ClassificationBadge classification={w.sourceClassification} />
                        </div>
                        <div className="text-emerald-300 font-semibold mt-1">
                          {w.consentedHouseholdActionsCount} self-reported sorting actions
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">{w.disclaimer}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Publicly Approved Official / Historical References */}
              <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2.5">
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Database size={14} className="text-emerald-400" />
                  <span>Publicly Approved Municipal Reference Datasets</span>
                </h3>
                {publicData.publiclyApprovedDatasets.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
                    <Info size={14} className="shrink-0 mt-0.5 text-slate-500" />
                    <span>
                      No verified or historical official reference datasets have been published for {publicData.municipalityName} yet.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {publicData.publiclyApprovedDatasets.map((ds, i) => (
                      <div
                        key={i}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="font-semibold text-white">{ds.datasetName}</div>
                          <div className="text-[11px] text-slate-400">
                            Authority: {ds.sourceOrganisation} • Period: {ds.referencePeriod} • Unit: {ds.measurementUnit}
                          </div>
                          {(ds.sourceDocument || isSafeHttpUrl(ds.sourceUrl)) && (
                            <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2 pt-0.5">
                              {ds.sourceDocument && (
                                <span className="text-slate-300">Source: {ds.sourceDocument}</span>
                              )}
                              {isSafeHttpUrl(ds.sourceUrl) && (
                                <a
                                  href={ds.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 underline underline-offset-2 font-medium"
                                >
                                  <span>Official Reference</span>
                                  <ExternalLink size={11} />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                        <ClassificationBadge classification={ds.dataClassification} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SWM 2026 General Awareness Guide — 4 Distinct Waste Streams */}
              <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-900/50 space-y-3">
                <h3 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Sparkles size={14} />
                  <span>SWM Rules 2026 — Household Source Segregation Awareness (4 Streams)</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {publicData.swmAwarenessGuidance.map((g) => (
                    <div key={g.stream} className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                      <div className="text-xs font-bold text-white">{g.stream}</div>
                      <div className="text-[10px] font-semibold text-emerald-400">{g.binColor}</div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{g.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Citizen Quick Actions */}
          {(onOpenReportModal || onOpenTrackerModal) && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {onOpenReportModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReportModal();
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                >
                  Report a Civic Waste Issue
                </button>
              )}
              {onOpenTrackerModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTrackerModal();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-semibold transition-colors"
                >
                  Track My Reported Issue
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
