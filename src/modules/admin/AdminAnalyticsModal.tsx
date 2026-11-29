/**
 * Product Owner Analytics Dashboard Modal/Screen.
 * Exclusively accessible to the authorized product owner administrator.
 *
 * Enforces:
 * - Server-side cryptographic token verification
 * - Verified admin identity matching ADMIN_EMAIL
 * - Clear separation of claimed user actions vs. verified collector audits
 * - Privacy-preserving aggregations, funnels, drop-offs, and quality indicators
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  Clock,
  Users,
  Search,
  Volume2,
  Calendar,
  RefreshCw,
  X,
  ChevronRight,
  Filter,
  CheckCircle,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { AnalyticsDashboardReport } from '../../core/types/telemetry';
import { computeAnalyticsReport } from '../../core/services/AnalyticsAggregator';
import { getAuthorizedPlatformOwnerEmail, isPlatformOwnerEmail } from '../../core/config/platformOwner';

interface AdminAnalyticsModalProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenMunicipalIntelligence?: () => void;
}

export const AdminAnalyticsModal: React.FC<AdminAnalyticsModalProps> = ({ user, onClose, onOpenMunicipalIntelligence }) => {
  const [report, setReport] = useState<AnalyticsDashboardReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [warningNotice, setWarningNotice] = useState<string | null>(null);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'funnel' | 'ai' | 'features' | 'durations' | 'events' | 'suggestions'>('funnel');
  const [suggestions, setSuggestions] = useState<any[]>([]);

  const formatEventTime = (evt: any): string => {
    const ts = evt.serverTimestamp || evt.clientTimestamp;
    if (!ts) return '—';
    const d = new Date(ts);
    return isNaN(d.getTime()) ? '—' : d.toLocaleTimeString();
  };

  const fetchAnalytics = async () => {
    if (!user) {
      setError('You must be signed in with the authorized product owner administrator account.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setWarningNotice(null);

    try {
      const idToken = await user.getIdToken();

      if (!isPlatformOwnerEmail(user.email)) {
        throw new Error('Access Denied: This analytics dashboard is restricted exclusively to the authorized product owner identity.');
      }

      // 1. Authoritative Firestore Telemetry Fetch
      let firestoreQuerySucceeded = false;
      let firestoreError: string | null = null;
      let firestoreReport: AnalyticsDashboardReport | null = null;
      const firestoreEvents: any[] = [];

      try {
        const { collection, getDocs, query, orderBy, limit } = await import('firebase/firestore');
        const { db } = await import('../../lib/firebase/config');
        if (db) {
          const telemetryQ = query(
            collection(db, 'telemetryEvents'),
            orderBy('clientTimestamp', 'desc'),
            limit(1000)
          );
          const snap = await getDocs(telemetryQ);
          firestoreQuerySucceeded = true;
          snap.forEach((docSnap) => {
            firestoreEvents.push(docSnap.data() as any);
          });

          // Even if 0 events returned, a successful query means we legitimately computed 0 events
          firestoreReport = computeAnalyticsReport(
            firestoreEvents,
            user.email || getAuthorizedPlatformOwnerEmail(),
            startDate,
            endDate
          );
        }
      } catch (firestoreFetchErr: any) {
        firestoreError = firestoreFetchErr?.message || 'Firestore telemetry query failed';
        console.warn('[Analytics Telemetry] Authoritative Firestore query failed:', firestoreError);
      }

      // 2. Fetch server telemetry buffer as secondary fallback/sync
      let serverReport: AnalyticsDashboardReport | null = null;
      try {
        const params = new URLSearchParams();
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);

        const url = `/api/admin/analytics${params.toString() ? '?' + params.toString() : ''}`;
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });

        if (res.status === 401) {
          throw new Error('Authentication failed: Valid administrator Firebase token required.');
        }
        if (res.status === 403) {
          throw new Error('Access Denied: This analytics dashboard is restricted exclusively to the authorized product owner identity.');
        }
        if (res.ok) {
          serverReport = await res.json();
        }
      } catch (serverErr: any) {
        if (!firestoreQuerySucceeded) {
          throw new Error(`Authoritative Firestore query failed (${firestoreError || 'unknown'}). Server endpoint also failed: ${serverErr?.message}`);
        }
      }

      // Authoritative resolution:
      // If Firestore query succeeded, Firestore is authoritative!
      if (firestoreQuerySucceeded && firestoreReport) {
        if (serverReport?.recentEventsSample && serverReport.recentEventsSample.length > 0) {
          // Merge unsynced events from server with deduplication
          const combinedEvents = [...firestoreEvents, ...serverReport.recentEventsSample];
          const mergedReport = computeAnalyticsReport(
            combinedEvents,
            user.email || getAuthorizedPlatformOwnerEmail(),
            startDate,
            endDate
          );
          setReport(mergedReport);
        } else {
          setReport(firestoreReport);
        }
      } else if (!firestoreQuerySucceeded) {
        // Authoritative Firestore query failed.
        // Confirm that a failed authoritative query is not silently presented as a successful empty report!
        if (serverReport && (serverReport.funnel.scansStarted > 0 || (serverReport.recentEventsSample && serverReport.recentEventsSample.length > 0))) {
          setWarningNotice(`Warning: Authoritative Firestore query failed (${firestoreError}). Displaying fallback server cache.`);
          setReport(serverReport);
        } else {
          // Both Firestore failed and server is empty/offline: explicitly notify owner!
          throw new Error(`Authoritative Firestore query failed: ${firestoreError || 'Unknown connection error'}. Server cache has no records.`);
        }
      } else {
        throw new Error('Failed to retrieve analytics from both Firestore and server storage.');
      }

      // 3. Dual-source Suggestion Retrieval with Deduplication (MED-01)
      const firestoreSuggestions: any[] = [];
      let serverSuggestions: any[] = [];

      try {
        const { collection, getDocs, query, orderBy, limit } = await import('firebase/firestore');
        const { db } = await import('../../lib/firebase/config');
        if (db) {
          const q = query(collection(db, 'productSuggestions'), orderBy('timestamp', 'desc'), limit(100));
          const snap = await getDocs(q);
          snap.forEach((docSnap) => firestoreSuggestions.push(docSnap.data() as any));
        }
      } catch (fsErr) {
        console.debug('[Analytics Suggestions] Firestore query notice:', fsErr);
      }

      try {
        const sugRes = await fetch('/api/admin/suggestions', {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (sugRes.ok) {
          const sugData = await sugRes.json();
          if (Array.isArray(sugData.suggestions)) {
            serverSuggestions = sugData.suggestions;
          }
        }
      } catch (sugErr) {
        console.debug('[Analytics Suggestions] Server query notice:', sugErr);
      }

      // Merge and deduplicate suggestions by id or composite key
      const seenSugKeys = new Set<string>();
      const mergedSuggestions: any[] = [];
      for (const s of [...firestoreSuggestions, ...serverSuggestions]) {
        const key = s.id || `${s.category}_${s.description}_${s.timestamp}`;
        if (!seenSugKeys.has(key)) {
          seenSugKeys.add(key);
          mergedSuggestions.push(s);
        }
      }
      mergedSuggestions.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      setSuggestions(mergedSuggestions);
    } catch (err: any) {
      setError(err?.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [user]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-slate-700/80 rounded-3xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header Bar */}
        <div className="px-6 py-4 bg-slate-850 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-700/50 flex items-center justify-center text-emerald-400">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">Segregate V1 Owner Analytics</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase tracking-wider">
                  Admin Exclusive
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Verified Owner: <span className="text-slate-200 font-mono">{user?.email || 'Unauthorized'}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenMunicipalIntelligence && (
              <button
                type="button"
                onClick={onOpenMunicipalIntelligence}
                title="Switch to B. Municipal Waste Intelligence Dashboard"
                className="px-2.5 py-1.5 rounded-xl bg-teal-950/80 border border-teal-700/60 text-teal-300 hover:bg-teal-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <TrendingUp size={14} />
                <span className="hidden sm:inline">B. Municipal Intelligence</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchAnalytics}
              disabled={loading}
              className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white active:scale-95 transition-all"
              title="Refresh Analytics"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-400 hover:text-white active:scale-95 transition-all"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Error Banner */}
          {error && (
            <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-800 text-xs text-rose-200 flex items-start gap-3">
              <Lock size={18} className="shrink-0 text-rose-400 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm text-rose-100">Access Restricted</div>
                <div className="leading-relaxed">{error}</div>
              </div>
            </div>
          )}

          {/* Warning Notice Banner */}
          {warningNotice && !error && (
            <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-600/50 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-amber-400 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold text-amber-100">Storage Fallback Active</div>
                <div className="leading-relaxed text-amber-300/90">{warningNotice}</div>
              </div>
            </div>
          )}

          {/* Date Range Filter Bar */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-300 font-medium">
              <Filter size={15} className="text-emerald-400" />
              <span>Date Filter:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 px-2.5 py-1.5 rounded-xl">
                <Calendar size={13} className="text-slate-400" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent text-white text-xs focus:outline-none"
                />
              </div>
              <span className="text-slate-500">to</span>
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 px-2.5 py-1.5 rounded-xl">
                <Calendar size={13} className="text-slate-400" />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent text-white text-xs focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={fetchAnalytics}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-500 active:scale-95 transition-all"
              >
                Apply
              </button>
            </div>
          </div>

          {loading && !report && (
            <div className="py-16 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-400">Verifying administrator authorization and computing metrics...</p>
            </div>
          )}

          {report && (
            <>
              {/* High-Level KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Unique Visitors</div>
                  <div className="text-2xl font-black text-white">{report.repeatUsage.uniqueVisitors}</div>
                  <div className="text-[10px] text-slate-400">
                    {report.repeatUsage.totalSessions} sessions ({report.repeatUsage.sessionsPerVisitor} avg/visitor)
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Optical Scans</div>
                  <div className="text-2xl font-black text-white">{report.funnel.scansStarted}</div>
                  <div className="text-[10px] text-emerald-400">
                    {report.funnel.scansSucceeded} successes ({report.funnel.opticalScanConversionPercent}%)
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Claimed Actions</div>
                  <div className="text-2xl font-black text-emerald-400">{report.funnel.actionsClaimed}</div>
                  <div className="text-[10px] text-slate-400">
                    Workflow conv: {report.funnel.workflowActionConversionPercent}% ({report.funnel.totalWorkflowEntries} entries)
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Model-Reported Conf.</div>
                  <div className="text-2xl font-black text-white">
                    {Math.round(report.aiQuality.avgConfidenceScore * 100)}%
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {report.aiQuality.correctionsObserved} rules engine corrections
                  </div>
                </div>
              </div>

              {/* Data Integrity Warning Banner */}
              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-start gap-3 text-xs">
                <CheckCircle size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-slate-300 leading-relaxed">
                  <strong className="text-white">Audit Integrity Enforcement: </strong>
                  All <span className="text-emerald-400 font-bold">{report.actionsAudit.totalClaimedActions}</span> logged sorting actions are classified as{' '}
                  <em>&ldquo;Self-Reported Household Claims&rdquo;</em>. Zero actions are labeled as verified collector audits (unverified ratio: {report.actionsAudit.unverifiedRatioPercent}%), ensuring regulatory compliance with Indian Solid Waste Management Rules, 2026.
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="flex border-b border-slate-800 space-x-2 text-xs overflow-x-auto">
                {[
                  { id: 'funnel', label: 'Workflow Funnel & Drops' },
                  { id: 'ai', label: 'AI Quality & Corrections' },
                  { id: 'features', label: 'Feature & Language Usage' },
                  { id: 'durations', label: 'Step Durations' },
                  { id: 'events', label: 'Event Log Stream' },
                  { id: 'suggestions', label: `User Suggestions (${suggestions.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`pb-2.5 px-2.5 font-bold transition-all border-b-2 whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'border-emerald-500 text-emerald-400'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab 1: Workflow Funnel & Clarification */}
              {activeTab === 'funnel' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Primary Scan Funnel */}
                    <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <TrendingUp size={14} className="text-emerald-400" />
                        Scanning Funnel & Workflow Conversion
                      </h3>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">1. Optical Camera Scans Started</span>
                          <span className="font-bold text-white">{report.funnel.scansStarted}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">2. Optical Vision Successes</span>
                          <span className="font-bold text-emerald-400">
                            {report.funnel.scansSucceeded} ({report.funnel.opticalScanConversionPercent}% optical)
                          </span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">3. Safe Optical Abstentions (Blurry / Ambiguous)</span>
                          <span className="font-bold text-amber-400">{report.funnel.scansAbstained}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">4. Optical Vision Failures / Offline</span>
                          <span className="font-bold text-rose-400">{report.funnel.scansFailed}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">5. Manual Catalogue Taxonomy Lookups</span>
                          <span className="font-bold text-sky-400">{report.funnel.manualCatalogSelected}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">6. Custom Items Described by User</span>
                          <span className="font-bold text-purple-400">{report.funnel.manualCustomDescribed}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-950/70 border border-slate-800 font-semibold">
                          <span className="text-slate-200">Total Workflow Entries (Optical + Manual)</span>
                          <span className="font-bold text-white">{report.funnel.totalWorkflowEntries} (100%)</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-emerald-950/40 border border-emerald-800/50">
                          <span className="text-emerald-200 font-semibold">Household Confirmed &ldquo;I Segregated This&rdquo;</span>
                          <span className="font-bold text-emerald-300">
                            {report.funnel.actionsClaimed} ({report.funnel.workflowActionConversionPercent}% workflow conversion)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Clarification Sub-funnel */}
                    <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <AlertTriangle size={14} className="text-amber-400" />
                        Clarification Friction & Drop-Offs
                      </h3>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">Clarification Prompted (Liquid/Container)</span>
                          <span className="font-bold text-white">{report.clarification.opened}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">Targeted Option Selected (Emits Scan Success)</span>
                          <span className="font-bold text-emerald-400">{report.clarification.selected}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">&ldquo;Not sure / Unknown contents&rdquo; Tapped</span>
                          <span className="font-bold text-sky-400">{report.clarification.notSure}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                          <span className="text-slate-300">Custom Liquid Described</span>
                          <span className="font-bold text-purple-400">{report.clarification.customSubmitted}</span>
                        </div>
                        <div className="flex justify-between p-2 rounded-xl bg-rose-950/40 border border-rose-800/50">
                          <span className="text-rose-200 font-semibold">Clarification Abandoned / Retaken</span>
                          <span className="font-bold text-rose-300">
                            {report.clarification.abandoned} ({report.clarification.dropOffRatePercent}% drop-off)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: AI Quality & User Feedback */}
              {activeTab === 'ai' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">AI Vision Confidence Distribution (Model-Reported)</h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-emerald-400">HIGH Confidence (≥ 85%)</span>
                        <span className="font-bold text-white">{report.aiQuality.highConfidenceCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-sky-400">MEDIUM Confidence (60%–84%)</span>
                        <span className="font-bold text-white">{report.aiQuality.mediumConfidenceCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-amber-400">LOW Confidence (40%–59%)</span>
                        <span className="font-bold text-white">{report.aiQuality.lowConfidenceCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-400">UNKNOWN_ABSTAIN (&lt; 40%)</span>
                        <span className="font-bold text-white">{report.aiQuality.abstainConfidenceCount}</span>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 leading-relaxed pt-1">
                      Note: Self-reported optical confidence from vision model evaluations across all scan attempts (both successful results and safe abstentions). Does not represent independently verified sorting accuracy.
                    </p>
                  </div>

                  <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">Rules Engine & User Feedback</h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Thumbs Up (Accurate)</span>
                        <span className="font-bold text-emerald-400">{report.aiQuality.positiveFeedbackCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Thumbs Down (Inaccurate)</span>
                        <span className="font-bold text-rose-400">{report.aiQuality.negativeFeedbackCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Rules Engine Corrections (Policy Overrides)</span>
                        <span className="font-bold text-amber-400">{report.aiQuality.correctionsObserved}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">API/Model Failures</span>
                        <span className="font-bold text-rose-400">{report.aiQuality.modelFailuresObserved}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Feature Adoption & Languages */}
              {activeTab === 'features' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Volume2 size={14} className="text-emerald-400" />
                      Accessibility & Language Adoption
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Voice Readouts Played</span>
                        <span className="font-bold text-emerald-400">{report.adoption.voiceReadoutsPlayed}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">In-Place Language Switches</span>
                        <span className="font-bold text-white">{report.adoption.languageSwitchesCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Telugu (తెలుగు) Language Switches</span>
                        <span className="font-bold text-sky-400">{report.adoption.languagesUsed.te || 0}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Hindi (हिन्दी) Language Switches</span>
                        <span className="font-bold text-amber-400">{report.adoption.languagesUsed.hi || 0}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">English Language Switches</span>
                        <span className="font-bold text-white">{report.adoption.languagesUsed.en || 0}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <Search size={14} className="text-emerald-400" />
                      Manual Waste Guide & Search Usage
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Manual Lookup Modals Opened</span>
                        <span className="font-bold text-white">{report.adoption.manualSearchesCount}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Catalog Taxonomy Items Selected</span>
                        <span className="font-bold text-emerald-400">{report.adoption.catalogItemsSelected}</span>
                      </div>
                      <div className="flex justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800">
                        <span className="text-slate-300">Custom Items Described by User</span>
                        <span className="font-bold text-purple-400">{report.adoption.customItemsDescribed}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Step Durations */}
              {activeTab === 'durations' && (
                <div className="bg-slate-800/40 border border-slate-700/60 rounded-2xl p-4 space-y-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Clock size={14} className="text-emerald-400" />
                    Median Step Durations & Latencies
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                      <div className="text-slate-400">Capture to Result Screen</div>
                      <div className="text-xl font-bold text-white">
                        {report.durations.medianCaptureToResultMs > 0
                          ? `${Math.round(report.durations.medianCaptureToResultMs / 100) / 10}s`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-slate-500">Camera capture through Gemini model response</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                      <div className="text-slate-400">Clarification Question Duration</div>
                      <div className="text-xl font-bold text-white">
                        {report.durations.medianClarificationDurationMs > 0
                          ? `${Math.round(report.durations.medianClarificationDurationMs / 100) / 10}s`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-slate-500">Time to read and select container contents</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                      <div className="text-slate-400">Result to &ldquo;I Segregated This&rdquo;</div>
                      <div className="text-xl font-bold text-emerald-400">
                        {report.durations.medianResultToActionClaimMs > 0
                          ? `${Math.round(report.durations.medianResultToActionClaimMs / 100) / 10}s`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-slate-500">Preparation & physical segregation action</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 5: Recent Events Stream */}
              {activeTab === 'events' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Recent 25 Ingested Events (Pseudonymous visitor IDs only)</span>
                    <span className="font-mono text-[11px]">{report.recentEventsSample.length} records</span>
                  </div>
                  <div className="space-y-1.5 max-h-80 overflow-y-auto">
                    {report.recentEventsSample.map((evt) => (
                      <div
                        key={evt.id}
                        className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-xs flex items-center justify-between font-mono"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-emerald-400 font-bold">
                            {evt.eventType}
                          </span>
                          <span className="text-slate-400 truncate max-w-[120px] sm:max-w-xs">{evt.visitorId}</span>
                        </div>
                        <div className="flex items-center gap-3 text-slate-500 text-[11px]">
                          {evt.durationMs ? `${evt.durationMs}ms` : ''}
                          <span>{formatEventTime(evt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'suggestions' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>User Improvement Suggestions (Lifetime citizen feedback)</span>
                    <span className="font-mono text-[11px]">{suggestions.length} submitted</span>
                  </div>

                  {suggestions.length === 0 ? (
                    <div className="p-8 text-center bg-slate-900/50 border border-slate-800 rounded-2xl text-xs text-slate-400">
                      No user improvement suggestions submitted yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-96 overflow-y-auto">
                      {suggestions.map((sug) => (
                        <div
                          key={sug.id}
                          className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs space-y-2 shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[10px] bg-emerald-950 border border-emerald-700/60 text-emerald-300 font-bold uppercase tracking-wider">
                                {sug.category.replace('_', ' ')}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400 font-mono">
                                {sug.language?.toUpperCase() || 'EN'}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {sug.isGuest ? 'Guest Visitor' : 'Authenticated User'}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {new Date(sug.timestamp).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-slate-200 text-xs leading-relaxed pl-0.5 font-sans">
                            {sug.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
