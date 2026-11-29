/**
 * Stage 3D: Citizen Civic Waste Issue Tracking Interface.
 * Scope: Dewas Municipal Corporation (45 Wards).
 *
 * Provides citizens transparent, protected tracking of their reported issues
 * using their unique issue reference ID and private tracking access key.
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MapPin,
  Calendar,
  X,
  FileText,
  ShieldCheck,
  Send,
  MessageSquare,
  ChevronRight,
  Info,
  RefreshCw,
  Lock,
  Building2,
} from 'lucide-react';
import {
  PublicIssueTrackingView,
  CitizenFeedbackStatus,
  CIVIC_ISSUE_STATUS_INFO,
  CITIZEN_FEEDBACK_INFO,
} from '../../../core/types/issues';
import { municipalApiClient } from '../../../core/services/MunicipalApiClient';
import { Button } from '../../../ui/components/Button';

interface CivicIssueTrackerModalProps {
  initialIssueId?: string;
  initialTrackingToken?: string;
  onClose: () => void;
  onOpenReportModal?: () => void;
}

export const CivicIssueTrackerModal: React.FC<CivicIssueTrackerModalProps> = ({
  initialIssueId = '',
  initialTrackingToken = '',
  onClose,
  onOpenReportModal,
}) => {
  const [issueIdInput, setIssueIdInput] = useState(initialIssueId);
  const [tokenInput, setTokenInput] = useState(initialTrackingToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trackingView, setTrackingView] = useState<PublicIssueTrackingView | null>(null);

  // Recently reported issues saved on device
  const [recentReports, setRecentReports] = useState<
    Array<{ issueId: string; trackingToken: string; title: string; category: string; submittedAt: string }>
  >([]);

  // Feedback State
  const [feedbackRating, setFeedbackRating] = useState<CitizenFeedbackStatus>('SATISFACTORILY_RESOLVED');
  const [feedbackComments, setFeedbackComments] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('sortwise_my_reported_issues');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setRecentReports(parsed);
        }
      }
    } catch (e) {
      console.warn('Could not load recent reported issues:', e);
    }
  }, []);

  // Auto-fetch if initial props provided
  useEffect(() => {
    if (initialIssueId && initialTrackingToken) {
      handleTrack(initialIssueId, initialTrackingToken);
    }
  }, [initialIssueId, initialTrackingToken]);

  const handleTrack = async (id: string, token: string) => {
    if (!id.trim() || !token.trim()) {
      setError('Both Issue Reference ID and Private Tracking Key are required.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { tracking } = await municipalApiClient.trackCitizenIssue(id.trim(), token.trim());
      setTrackingView(tracking);
      setFeedbackSuccess(false);
    } catch (err: any) {
      setTrackingView(null);
      setError(err?.message || 'Issue not found or tracking token is invalid.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingView) return;

    setFeedbackSubmitting(true);
    setError(null);
    try {
      const { tracking: updated } = await municipalApiClient.submitCitizenFeedback(
        trackingView.issueId,
        tokenInput.trim(),
        feedbackRating,
        feedbackComments.trim() || undefined
      );
      setTrackingView(updated);
      setFeedbackSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to submit feedback to server.');
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-950/80 border border-cyan-700/60 flex items-center justify-center text-cyan-400 shrink-0">
              <Search size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">Track Reported Waste Issue</h2>
                <span className="text-[10px] font-semibold bg-cyan-950 text-cyan-300 border border-cyan-700/60 px-2 py-0.5 rounded-full">
                  Citizen Tracker
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Transparent status updates and resolution verification for civic waste reports
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Tracking Input Section */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
              <span>Lookup by Reference & Access Key</span>
              <span className="text-[10px] text-slate-500 font-normal">Protected Query</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Issue Reference ID</label>
                <input
                  type="text"
                  value={issueIdInput}
                  onChange={(e) => setIssueIdInput(e.target.value)}
                  placeholder="e.g. ISSUE-DMC-202410-001 or iss-dewas-001"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Private Tracking Key</label>
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="e.g. trk-<your-private-access-key>"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {recentReports.length > 0 ? (
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 overflow-x-auto max-w-sm">
                  <span className="shrink-0 text-slate-500">Recent:</span>
                  {recentReports.slice(0, 3).map((r) => (
                    <button
                      key={r.issueId}
                      type="button"
                      onClick={() => {
                        setIssueIdInput(r.issueId);
                        setTokenInput(r.trackingToken);
                        handleTrack(r.issueId, r.trackingToken);
                      }}
                      className="text-[10px] font-mono bg-slate-800 hover:bg-slate-700 px-2 py-0.5 rounded text-cyan-300 shrink-0 border border-slate-700"
                    >
                      {r.issueId}
                    </button>
                  ))}
                </div>
              ) : (
                <div />
              )}

              <Button
                variant="primary"
                size="sm"
                onClick={() => handleTrack(issueIdInput, tokenInput)}
                disabled={loading}
                className="font-bold flex items-center gap-1.5"
              >
                <Search size={14} />
                <span>{loading ? 'Searching...' : 'Track Issue'}</span>
              </Button>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-950/60 border border-red-800 text-red-200 rounded-2xl p-3 text-xs flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Issue Tracking Result Card */}
          {trackingView && (
            <div className="space-y-5">
              {/* Status Header Card */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono font-bold text-slate-400">
                      {trackingView.issueId}
                    </span>
                    <h3 className="text-base font-bold text-white mt-0.5">{trackingView.title}</h3>
                  </div>
                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full border ${
                      CIVIC_ISSUE_STATUS_INFO[trackingView.currentStatus]?.badgeColor ||
                      'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {trackingView.statusLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
                  {trackingView.description}
                </p>

                {/* Metadata Badges */}
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-400 pt-1">
                  {trackingView.municipalityName && (
                    <div className="flex items-center gap-1 bg-slate-800/60 px-2.5 py-1 rounded-lg">
                      <Building2 size={13} className="text-emerald-400" />
                      <span className="text-slate-200 font-medium">{trackingView.municipalityName}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1 bg-slate-800/60 px-2.5 py-1 rounded-lg">
                    <FileText size={13} className="text-emerald-400" />
                    <span>{trackingView.categoryLabel}</span>
                  </div>

                  {trackingView.affectedEstablishmentName && (
                    <div className="flex items-center gap-1 bg-slate-800/60 px-2.5 py-1 rounded-lg">
                      <ShieldCheck size={13} className="text-amber-400" />
                      <span>Location/Establishment: {trackingView.affectedEstablishmentName}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1 bg-slate-800/60 px-2.5 py-1 rounded-lg">
                    <MapPin size={13} className="text-cyan-400" />
                    <span>
                      {trackingView.wardNumber
                        ? `Ward ${trackingView.wardNumber}${trackingView.wardName ? ` (${trackingView.wardName})` : ''}`
                        : 'Unassigned Ward (Voluntary)'}
                      {trackingView.locality ? ` • ${trackingView.locality}` : ''}
                    </span>
                    <span className="ml-1 text-[9px] font-semibold bg-slate-900 border border-slate-700 text-slate-300 px-1.5 py-0.5 rounded">
                      Self-Reported
                    </span>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-800/60 px-2.5 py-1 rounded-lg">
                    <Calendar size={13} className="text-indigo-400" />
                    <span>Submitted: {new Date(trackingView.submittedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              {/* Public Timeline Updates */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Clock size={14} className="text-emerald-400" />
                    <span>Public Status Timeline</span>
                  </h4>
                  <span className="text-[10px] text-slate-500">Official Municipal Log</span>
                </div>

                <div className="space-y-2.5 pt-1">
                  {trackingView.publicUpdates.map((upd, idx) => (
                    <div
                      key={upd.id || idx}
                      className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1 relative"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-emerald-400">
                          {CIVIC_ISSUE_STATUS_INFO[upd.status]?.label || upd.status}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(upd.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{upd.message}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resolution Details Card (if resolved) */}
              {trackingView.currentStatus === 'RESOLVED' && trackingView.resolutionSummary && (
                <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-800/60 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <CheckCircle2 size={16} />
                    <span className="text-xs font-bold">Resolution Recorded</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{trackingView.resolutionSummary}</p>
                  {trackingView.resolvedAt && (
                    <div className="text-[10px] text-slate-400">
                      Resolved on: {new Date(trackingView.resolvedAt).toLocaleString()}
                    </div>
                  )}
                </div>
              )}

              {/* Citizen Feedback Form (if resolved & not yet rated) */}
              {trackingView.canSubmitFeedback && (
                <div className="p-4 rounded-2xl bg-cyan-950/30 border border-cyan-800/60 space-y-3">
                  <div className="flex items-center gap-2 text-cyan-300">
                    <MessageSquare size={16} />
                    <span className="text-xs font-bold">How was this issue resolved?</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Your feedback helps municipal supervisors evaluate sanitation contractor performance and decide if a spot needs inspection.
                  </p>

                  <form onSubmit={handleSubmitFeedback} className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(['SATISFACTORILY_RESOLVED', 'PARTIALLY_RESOLVED', 'NOT_RESOLVED'] as CitizenFeedbackStatus[]).map(
                        (rKey) => (
                          <button
                            key={rKey}
                            type="button"
                            onClick={() => setFeedbackRating(rKey)}
                            className={`p-2 rounded-xl border text-xs font-medium text-left transition-all ${
                              feedbackRating === rKey
                                ? 'bg-cyan-950 border-cyan-500 text-white font-bold'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <div>{CITIZEN_FEEDBACK_INFO[rKey].label}</div>
                          </button>
                        )
                      )}
                    </div>

                    <textarea
                      value={feedbackComments}
                      onChange={(e) => setFeedbackComments(e.target.value)}
                      placeholder="Optional remarks regarding resolution quality..."
                      rows={2}
                      maxLength={300}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />

                    <div className="flex justify-end">
                      <Button
                        variant="primary"
                        size="sm"
                        type="submit"
                        disabled={feedbackSubmitting}
                        className="font-bold flex items-center gap-1.5"
                      >
                        <Send size={13} />
                        <span>{feedbackSubmitting ? 'Recording...' : 'Submit Resolution Feedback'}</span>
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              {/* Display already recorded feedback */}
              {trackingView.citizenFeedback && (
                <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Your Recorded Feedback:</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        CITIZEN_FEEDBACK_INFO[trackingView.citizenFeedback.feedbackStatus]?.badgeColor ||
                        'bg-slate-800'
                      }`}
                    >
                      {CITIZEN_FEEDBACK_INFO[trackingView.citizenFeedback.feedbackStatus]?.label}
                    </span>
                  </div>
                  {trackingView.citizenFeedback.comments && (
                    <p className="text-[11px] text-slate-400 italic">
                      &quot;{trackingView.citizenFeedback.comments}&quot;
                    </p>
                  )}
                </div>
              )}

              {/* Privacy Transparency Notice */}
              <div className="text-[10px] text-slate-500 flex items-center gap-1.5 pt-1">
                <Lock size={12} className="text-slate-400 shrink-0" />
                <span>
                  Protected Public View: Internal administrative remarks, staff emails, and investigation audits are kept strictly private under SWM 2026 data privacy guidelines.
                </span>
              </div>
            </div>
          )}

          {/* Action to report new issue if none displayed */}
          {!trackingView && onOpenReportModal && (
            <div className="text-center pt-4 pb-2">
              <p className="text-xs text-slate-400 mb-2">Have a new waste issue to report?</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenReportModal();
                }}
                className="font-semibold"
              >
                Open Issue Reporting Form
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
