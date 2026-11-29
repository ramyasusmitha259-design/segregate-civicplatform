/**
 * Phase 9 Stage 4: Admin Knowledge Review & Suggestion Promotion Modal.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * Dedicated administrator interface for:
 * 1. Inspecting pending, approved, rejected, and deprecated knowledge records across 5 orthogonal dimensions.
 * 2. Enforcing strict self-approval prevention (reviewers cannot approve their own submitted suggestions).
 * 3. Promoting raw user improvement suggestions into PENDING_REVIEW draft records with provenance tracking.
 * 4. Auditing immutable revision history and version monotonicity.
 * 5. Requiring independent regulatory citations before approving AI inference observations.
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  History,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Search,
  Filter,
  Lock,
  Layers,
  FileText,
  Building2,
  Trash2,
  AlertCircle,
  ChevronRight,
  ExternalLink,
  Info,
  Clock,
  Eye,
  X,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  VerifiedKnowledgeRecord,
  KnowledgeReviewStatus,
  KnowledgeRevision,
  WasteCondition,
  HumanReviewDecision,
} from '../../core/types/knowledge';
import { WasteStreamId } from '../../core/types/waste';
import { IndianLanguageCode } from '../../core/types/language';
import {
  validateVerifiedKnowledgeRecord,
  isPublishableKnowledgeRecord,
} from '../../core/taxonomy/KnowledgeValidator';
import { knowledgeReviewService, AUTHORIZED_ADMIN_EMAIL } from '../../core/services/KnowledgeReviewService';

interface AdminKnowledgeReviewModalProps {
  user: FirebaseUser | null;
  onClose: () => void;
}

export const AdminKnowledgeReviewModal: React.FC<AdminKnowledgeReviewModalProps> = ({ user, onClose }) => {
  const [activeTab, setActiveTab] = useState<'pending' | 'approved' | 'rejected' | 'deprecated' | 'suggestions'>('pending');
  const [records, setRecords] = useState<VerifiedKnowledgeRecord[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [selectedSuggestion, setSelectedSuggestion] = useState<any | null>(null);
  const [revisions, setRevisions] = useState<KnowledgeRevision[]>([]);
  const [isRevisionsModalOpen, setIsRevisionsModalOpen] = useState(false);
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [reviewNotesInput, setReviewNotesInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Promotion draft form state
  const [promoteForm, setPromoteForm] = useState({
    category: 'packaging_plastic',
    primaryMaterial: 'low_density_polyethylene',
    assignedStream: 'dry' as WasteStreamId,
    nameEn: '',
    nameTe: '',
    nameHi: '',
    prepEn: 'Clean and dry thoroughly before placing in dry bin',
    prepTe: 'పొడిగా మరియు శుభ్రంగా చేసి డ్రై బిన్ లో వేయండి',
    prepHi: 'सूखा और साफ करके सूखे कूड़ेदान में डालें',
    disposalEn: 'Recyclable dry resource center',
    disposalTe: 'రీసైక్లింగ్ పొడి వనరుల కేంద్రం',
    disposalHi: 'पुनर्चक्रण योग्य सूखा संसाधन केंद्र',
    regulatoryCitation: 'SWM Rules 2026 - Schedule II (Dry Recyclables)',
  });

  const isOwnerAdmin = Boolean(
    user?.email && user.email.toLowerCase().trim() === AUTHORIZED_ADMIN_EMAIL
  );

  // Load data
  const loadData = async () => {
    if (!user || !isOwnerAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setStatusMessage(null);

    try {
      let token: string | null = null;
      try {
        token = await user.getIdToken();
      } catch (tokErr) {
        console.warn('ID token fetch unavailable; using direct service lookup:', tokErr);
      }

      // Try server endpoint if token exists
      let fetchedRecords: VerifiedKnowledgeRecord[] = [];
      let fetchedSuggestions: any[] = [];

      if (token) {
        try {
          const recRes = await fetch('/api/admin/knowledge/records', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (recRes.ok) {
            const data = await recRes.json();
            fetchedRecords = data.records || [];
          }
        } catch (e) {
          console.warn('Backend knowledge records API unavailable, using memory service:', e);
        }

        try {
          const sugRes = await fetch('/api/admin/suggestions', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (sugRes.ok) {
            const data = await sugRes.json();
            fetchedSuggestions = data.suggestions || [];
          }
        } catch (e) {
          console.warn('Backend suggestions API unavailable:', e);
        }
      }

      // Fallback to local service store if server returns empty
      if (fetchedRecords.length === 0) {
        fetchedRecords = await knowledgeReviewService.getAllRecords();
      }

      setRecords(fetchedRecords);
      setSuggestions(fetchedSuggestions);

      // Select first relevant record if none selected
      if (!selectedRecordId && fetchedRecords.length > 0) {
        setSelectedRecordId(fetchedRecords[0].id);
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to load records.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  // Active records filtered by tab
  const filteredRecords = records.filter((r) => {
    let matchesTab = false;
    if (activeTab === 'pending') {
      matchesTab = r.reviewStatus === 'PENDING_REVIEW' || r.reviewStatus === 'IN_REVIEW';
    } else if (activeTab === 'approved') {
      matchesTab = r.reviewStatus === 'APPROVED';
    } else if (activeTab === 'rejected') {
      matchesTab = r.reviewStatus === 'REJECTED';
    } else if (activeTab === 'deprecated') {
      matchesTab = r.reviewStatus === 'DEPRECATED';
    } else {
      matchesTab = true;
    }

    if (!matchesTab) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const nameMatch = Object.values(r.identity.canonicalName).some((n) => n.toLowerCase().includes(q));
    const idMatch = r.id.toLowerCase().includes(q);
    const materialMatch = r.material.primaryMaterial.toLowerCase().includes(q);
    return nameMatch || idMatch || materialMatch;
  });

  const selectedRecord = records.find((r) => r.id === selectedRecordId) || null;

  // Self-approval detection
  const isSelfSubmitted = Boolean(
    selectedRecord &&
      ((selectedRecord.provenance.sourceEvidence.submittedByUid &&
        selectedRecord.provenance.sourceEvidence.submittedByUid === user?.uid) ||
        (selectedRecord.provenance.sourceEvidence.submittedByEmail &&
          selectedRecord.provenance.sourceEvidence.submittedByEmail.toLowerCase().trim() ===
            user?.email?.toLowerCase().trim()))
  );

  // View revision history
  const handleOpenRevisions = async (recordId: string) => {
    setActionLoading(true);
    try {
      const history = await knowledgeReviewService.getRevisions(recordId);
      setRevisions(history);
      setIsRevisionsModalOpen(true);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: 'Failed to retrieve revision history.' });
    } finally {
      setActionLoading(false);
    }
  };

  // Approve Record Action
  const handleApproveRecord = async () => {
    if (!selectedRecord || isSelfSubmitted) return;
    setActionLoading(true);
    setStatusMessage(null);

    try {
      let token: string | null = null;
      try {
        token = await user?.getIdToken() || null;
      } catch (e) {}

      const decision: HumanReviewDecision = {
        reviewerUid: user?.uid || 'admin_uid',
        reviewerEmail: user?.email || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'APPROVED',
        reviewedAt: new Date().toISOString(),
        reviewNotes: reviewNotesInput || 'Approved under SWM 2026 guidelines.',
      };

      if (token) {
        const res = await fetch('/api/admin/knowledge/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'APPROVE',
            recordId: selectedRecord.id,
            reviewDecision: decision,
          }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || `HTTP ${res.status}`);
        }
      } else {
        await knowledgeReviewService.approveRecord(selectedRecord.id, decision);
      }

      setStatusMessage({ type: 'success', text: `Record '${selectedRecord.id}' successfully approved and published!` });
      setReviewNotesInput('');
      await loadData();
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to approve record.' });
    } finally {
      setActionLoading(false);
    }
  };

  // Reject Record Action
  const handleRejectRecord = async () => {
    if (!selectedRecord) return;
    if (!rejectionReasonInput.trim() || rejectionReasonInput.trim().length < 5) {
      setStatusMessage({ type: 'error', text: 'A substantive rejection reason (at least 5 characters) is required.' });
      return;
    }

    setActionLoading(true);
    setStatusMessage(null);

    try {
      let token: string | null = null;
      try {
        token = await user?.getIdToken() || null;
      } catch (e) {}

      const decision: HumanReviewDecision = {
        reviewerUid: user?.uid || 'admin_uid',
        reviewerEmail: user?.email || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'REJECTED',
        reviewedAt: new Date().toISOString(),
        rejectionReason: rejectionReasonInput.trim(),
        reviewNotes: reviewNotesInput || undefined,
      };

      if (token) {
        const res = await fetch('/api/admin/knowledge/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'REJECT',
            recordId: selectedRecord.id,
            reviewDecision: decision,
          }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || `HTTP ${res.status}`);
        }
      } else {
        await knowledgeReviewService.rejectRecord(selectedRecord.id, decision);
      }

      setStatusMessage({ type: 'success', text: `Record '${selectedRecord.id}' rejected.` });
      setIsRejectModalOpen(false);
      setRejectionReasonInput('');
      setReviewNotesInput('');
      await loadData();
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to reject record.' });
    } finally {
      setActionLoading(false);
    }
  };

  // Deprecate Record Action
  const handleDeprecateRecord = async () => {
    if (!selectedRecord) return;
    if (!window.confirm(`Are you sure you want to deprecate '${selectedRecord.id}'? It will be immediately evicted from published resident lookups.`)) {
      return;
    }

    setActionLoading(true);
    setStatusMessage(null);

    try {
      let token: string | null = null;
      try {
        token = await user?.getIdToken() || null;
      } catch (e) {}

      const decision: HumanReviewDecision = {
        reviewerUid: user?.uid || 'admin_uid',
        reviewerEmail: user?.email || AUTHORIZED_ADMIN_EMAIL,
        reviewerRole: 'PRODUCT_OWNER',
        decision: 'REJECTED',
        reviewedAt: new Date().toISOString(),
        reviewNotes: 'Deprecated by product owner.',
        rejectionReason: 'Deprecated record',
      };

      if (token) {
        const res = await fetch('/api/admin/knowledge/review', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'DEPRECATE',
            recordId: selectedRecord.id,
            reviewDecision: decision,
          }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || `HTTP ${res.status}`);
        }
      } else {
        await knowledgeReviewService.deprecateRecord(selectedRecord.id, decision);
      }

      setStatusMessage({ type: 'success', text: `Record '${selectedRecord.id}' deprecated and evicted from published lookups.` });
      await loadData();
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to deprecate record.' });
    } finally {
      setActionLoading(false);
    }
  };

  // Start Suggestion Promotion
  const handleStartPromotion = (sug: any) => {
    setSelectedSuggestion(sug);
    const desc = sug.description || '';
    setPromoteForm({
      category: sug.category === 'missing_item' ? 'packaging_plastic' : 'general_waste',
      primaryMaterial: 'mixed_materials',
      assignedStream: 'dry',
      nameEn: desc.slice(0, 50),
      nameTe: desc.slice(0, 50),
      nameHi: desc.slice(0, 50),
      prepEn: 'Clean and dry thoroughly before disposal',
      prepTe: 'శుభ్రం చేసి పొడిగా ఉంచి వేయండి',
      prepHi: 'साफ और सूखा करके कूड़ेदान में डालें',
      disposalEn: 'Municipal designated waste stream',
      disposalTe: 'మునిసిపల్ కేటాయించిన వ్యర్థ ప్రవాహం',
      disposalHi: 'नगरपालिका द्वारा निर्धारित कचरा प्रवाह',
      regulatoryCitation: 'SWM Rules 2026 - Schedule II',
    });
    setIsPromoteModalOpen(true);
  };

  // Submit Promotion
  const handleSubmitPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSuggestion) return;

    setActionLoading(true);
    setStatusMessage(null);

    try {
      const slug = `vk_${promoteForm.nameEn.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;

      const payload = {
        suggestionId: selectedSuggestion.id || `sug_${Date.now()}`,
        category: selectedSuggestion.category || 'missing_item',
        description: selectedSuggestion.description || '',
        language: (selectedSuggestion.language || 'en') as IndianLanguageCode,
        submittedByUid: selectedSuggestion.userId,
        timestamp: selectedSuggestion.timestamp || Date.now(),
        draftRecord: {
          id: slug,
          category: promoteForm.category,
          canonicalName: {
            en: promoteForm.nameEn.trim(),
            te: promoteForm.nameTe.trim() || promoteForm.nameEn.trim(),
            hi: promoteForm.nameHi.trim() || promoteForm.nameEn.trim(),
          },
          aliases: {
            en: [promoteForm.nameEn.trim().toLowerCase()],
            te: [promoteForm.nameTe.trim().toLowerCase()],
            hi: [promoteForm.nameHi.trim().toLowerCase()],
          },
          primaryMaterial: promoteForm.primaryMaterial,
          assignedStream: promoteForm.assignedStream,
          resolutionStatus: 'RESOLVED' as const,
          safetyStatus: 'STANDARD' as const,
          preparationSteps: {
            en: [promoteForm.prepEn],
            te: [promoteForm.prepTe],
            hi: [promoteForm.prepHi],
          },
          disposalGuidance: {
            en: promoteForm.disposalEn,
            te: promoteForm.disposalTe,
            hi: promoteForm.disposalHi,
          },
          regulatoryCitation: promoteForm.regulatoryCitation,
          regulatorySourceTitle: 'Solid Waste Management Rules, 2026',
        },
      };

      let token: string | null = null;
      try {
        token = await user?.getIdToken() || null;
      } catch (e) {}

      if (token) {
        const res = await fetch('/api/admin/knowledge/promote', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || `HTTP ${res.status}`);
        }
      } else {
        await knowledgeReviewService.promoteSuggestion(payload, {
          uid: user?.uid || 'admin_uid',
          email: user?.email || AUTHORIZED_ADMIN_EMAIL,
          role: 'PRODUCT_OWNER',
        });
      }

      setStatusMessage({ type: 'success', text: `Suggestion promoted to draft record '${slug}' (Status: PENDING_REVIEW).` });
      setIsPromoteModalOpen(false);
      setActiveTab('pending');
      await loadData();
      setSelectedRecordId(slug);
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err?.message || 'Failed to promote suggestion.' });
    } finally {
      setActionLoading(false);
    }
  };

  if (!isOwnerAdmin) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
        <div className="bg-slate-900 border border-red-800/60 rounded-3xl p-6 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-950/80 border border-red-700/60 text-red-400 mx-auto flex items-center justify-center">
            <Lock size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">Administrator Access Required</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            The Verified Knowledge Review interface is strictly restricted to the verified product owner identity ({AUTHORIZED_ADMIN_EMAIL}).
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-hidden">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-6xl w-full h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-700/50 text-emerald-400 flex items-center justify-center">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Knowledge Review & Suggestion Promotion</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 border border-emerald-800 text-emerald-300 font-semibold">
                  SWM 2026 Admin
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Authoritative governance hub for verified waste items, suggestion promotions, and editorial audit logs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={loading || actionLoading}
              title="Refresh Records"
              className="p-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Global Alert Notification */}
        {statusMessage && (
          <div
            className={`px-6 py-2.5 text-xs flex items-center justify-between shrink-0 border-b ${
              statusMessage.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-800/60 text-emerald-200'
                : statusMessage.type === 'warning'
                ? 'bg-amber-950/60 border-amber-800/60 text-amber-200'
                : 'bg-red-950/60 border-red-800/60 text-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : statusMessage.type === 'warning' ? (
                <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-red-400 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-slate-400 hover:text-white text-xs font-bold px-2 py-0.5"
            >
              ✕
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'pending'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Clock size={14} />
              <span>Pending Review</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                {records.filter((r) => r.reviewStatus === 'PENDING_REVIEW' || r.reviewStatus === 'IN_REVIEW').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('approved')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'approved'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <CheckCircle2 size={14} />
              <span>Approved & Published</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                {records.filter((r) => r.reviewStatus === 'APPROVED').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('rejected')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'rejected'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <XCircle size={14} />
              <span>Rejected</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                {records.filter((r) => r.reviewStatus === 'REJECTED').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('deprecated')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'deprecated'
                  ? 'bg-slate-700/60 text-slate-300 border border-slate-600'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Trash2 size={14} />
              <span>Deprecated</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                {records.filter((r) => r.reviewStatus === 'DEPRECATED').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('suggestions')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'suggestions'
                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Sparkles size={14} />
              <span>User Suggestions</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                {suggestions.length}
              </span>
            </button>
          </div>

          {activeTab !== 'suggestions' && (
            <div className="relative w-48 sm:w-64">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="Search items, materials..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-950/60 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 flex overflow-hidden">
          {activeTab === 'suggestions' ? (
            /* User Improvement Suggestions Table & Promotion Trigger */
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Raw Community & Resident Suggestions</h3>
                  <p className="text-xs text-slate-400">
                    User improvement suggestions remain isolated from published knowledge until an authorized reviewer promotes and verifies them.
                  </p>
                </div>
              </div>

              {suggestions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
                  No pending user improvement suggestions in the queue.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {suggestions.map((sug) => (
                    <div
                      key={sug.id}
                      className="bg-slate-950/60 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 space-y-3 transition-colors flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-blue-950/80 border border-blue-800/60 text-blue-300">
                            {sug.category}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(sug.timestamp || Date.now()).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed font-medium">
                          {sug.description}
                        </p>
                        <div className="text-[11px] text-slate-400 flex items-center gap-2">
                          <span>Lang: {sug.language || 'en'}</span>
                          <span>•</span>
                          <span>Submitter: {sug.userId ? `User (${sug.userId.slice(0, 8)})` : 'Guest'}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartPromotion(sug)}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Sparkles size={14} />
                        <span>Promote to Draft Knowledge Record</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Master-Detail Split Pane for Verified Knowledge Records */
            <>
              {/* Left Column: Record List */}
              <div className="w-80 sm:w-96 border-r border-slate-800/80 flex flex-col bg-slate-950/30 shrink-0">
                <div className="p-3 border-b border-slate-800/60 text-xs text-slate-400 font-semibold flex items-center justify-between">
                  <span>{filteredRecords.length} Items</span>
                  <span className="text-[10px] text-slate-500">Select an item to inspect</span>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-800/40">
                  {filteredRecords.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No records match the current filter.
                    </div>
                  ) : (
                    filteredRecords.map((r) => {
                      const isSelected = r.id === selectedRecordId;
                      const canonicalEn = r.identity.canonicalName.en;
                      const canonicalTe = r.identity.canonicalName.te;
                      const stream = r.classification.assignedStream || 'abstain';

                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRecordId(r.id)}
                          className={`w-full p-3.5 text-left transition-colors flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-slate-800/90 border-l-4 border-l-emerald-500'
                              : 'hover:bg-slate-900/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate">{canonicalEn}</span>
                              {canonicalTe && canonicalTe !== canonicalEn && (
                                <span className="text-[10px] text-slate-400 truncate">({canonicalTe})</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              Mat: {r.material.primaryMaterial}
                            </div>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                                  stream === 'wet'
                                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                    : stream === 'dry'
                                    ? 'bg-blue-950 text-blue-300 border border-blue-800'
                                    : stream === 'special_care'
                                    ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                    : stream === 'sanitary'
                                    ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                                }`}
                              >
                                {stream}
                              </span>
                              <span className="text-[9px] text-slate-500 font-mono">v{r.provenance.version}</span>
                            </div>
                          </div>
                          <ChevronRight size={14} className={`shrink-0 mt-1 ${isSelected ? 'text-emerald-400' : 'text-slate-600'}`} />
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Record Detail Inspector */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-900/40">
                {!selectedRecord ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    Select a knowledge record from the left panel to inspect its 5 dimensions and provenance.
                  </div>
                ) : (
                  <>
                    {/* Record Top Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-white">
                            {selectedRecord.identity.canonicalName.en}
                          </h3>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase font-mono ${
                              selectedRecord.reviewStatus === 'APPROVED'
                                ? 'bg-emerald-950 border border-emerald-700 text-emerald-300'
                                : selectedRecord.reviewStatus === 'PENDING_REVIEW' || selectedRecord.reviewStatus === 'IN_REVIEW'
                                ? 'bg-amber-950 border border-amber-700 text-amber-300'
                                : selectedRecord.reviewStatus === 'REJECTED'
                                ? 'bg-red-950 border border-red-700 text-red-300'
                                : 'bg-slate-800 border border-slate-700 text-slate-400'
                            }`}
                          >
                            {selectedRecord.reviewStatus}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          ID: {selectedRecord.id} • Version {selectedRecord.provenance.version}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenRevisions(selectedRecord.id)}
                          className="px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1.5 transition-colors"
                        >
                          <History size={14} />
                          <span>Revision History</span>
                        </button>
                      </div>
                    </div>

                    {/* Self-Approval Restriction Banner */}
                    {isSelfSubmitted && (
                      <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-700/60 text-xs text-amber-200 flex items-start gap-2.5">
                        <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-bold">Self-Approval Protection Active</div>
                          <p className="text-[11px] text-amber-300/90 leading-relaxed">
                            You originally submitted or contributed to this record. To protect regulatory independence and prevent self-approval conflicts, approval must be granted by another authorized reviewer.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Rejection Note Display if Rejected */}
                    {selectedRecord.reviewStatus === 'REJECTED' && selectedRecord.provenance.rejectionReason && (
                      <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-700/60 text-xs text-red-200 flex items-start gap-2.5">
                        <XCircle size={18} className="text-red-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">Rejection Reason</div>
                          <p className="text-[11px] text-red-300/90 mt-0.5">{selectedRecord.provenance.rejectionReason}</p>
                        </div>
                      </div>
                    )}

                    {/* 5 Dimensions Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Dimension 1: Multilingual Identity */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                          <Layers size={14} />
                          <span>1. Multilingual Identity (EN, TE, HI)</span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div>
                            <span className="text-slate-500">English:</span>{' '}
                            <span className="text-slate-200 font-semibold">{selectedRecord.identity.canonicalName.en}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Telugu (తెలుగు):</span>{' '}
                            <span className="text-slate-200 font-semibold">{selectedRecord.identity.canonicalName.te}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Hindi (हिन्दी):</span>{' '}
                            <span className="text-slate-200 font-semibold">{selectedRecord.identity.canonicalName.hi}</span>
                          </div>
                          <div className="pt-1 text-[11px] text-slate-400">
                            <span className="text-slate-500">Aliases:</span>{' '}
                            {[
                              ...(selectedRecord.identity.aliases.en || []),
                              ...(selectedRecord.identity.aliases.te || []),
                              ...(selectedRecord.identity.aliases.hi || []),
                            ].join(', ') || 'None'}
                          </div>
                        </div>
                      </div>

                      {/* Dimension 2: Material & Conditions */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
                          <FileText size={14} />
                          <span>2. Material Composition & Physical State</span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div>
                            <span className="text-slate-500">Primary Material:</span>{' '}
                            <span className="text-slate-200 font-semibold">{selectedRecord.material.primaryMaterial}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Composite / Multi-layer:</span>{' '}
                            <span className="text-slate-200">{selectedRecord.material.isCompositeOrMultiLayer ? 'Yes' : 'No'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Supported Conditions:</span>{' '}
                            <span className="text-slate-200">{selectedRecord.material.possibleConditions?.join(', ')}</span>
                          </div>
                        </div>
                      </div>

                      {/* Dimension 3: Statutory Classification */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                          <ShieldCheck size={14} />
                          <span>3. Statutory Classification (SWM 2026)</span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div>
                            <span className="text-slate-500">Assigned Stream:</span>{' '}
                            <span className="font-bold text-emerald-400 uppercase">
                              {selectedRecord.classification.assignedStream || 'Unresolved (Abstain)'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Resolution Status:</span>{' '}
                            <span className="text-slate-200">{selectedRecord.classification.resolutionStatus}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Safety Status:</span>{' '}
                            <span className="text-slate-200">{selectedRecord.classification.safetyStatus}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Regulatory Citation:</span>{' '}
                            <span className="text-slate-300 font-mono text-[11px]">
                              {selectedRecord.classification.ruleCitation || selectedRecord.provenance.regulatoryCitation || 'Not cited'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Dimension 4: Handling Instructions */}
                      <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-purple-400">
                          <Info size={14} />
                          <span>4. Handling & Disposal Guidance</span>
                        </div>
                        <div className="space-y-1 text-xs">
                          <div>
                            <span className="text-slate-500">Preparation (EN):</span>{' '}
                            <span className="text-slate-200">
                              {selectedRecord.handling.preparationSteps?.en?.join('; ') || 'None'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Disposal (EN):</span>{' '}
                            <span className="text-slate-200">{selectedRecord.handling.disposalGuidance?.en}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Dimension 5: Local Collection Availability */}
                    <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="flex items-center gap-2 text-xs font-bold text-teal-400">
                        <Building2 size={14} />
                        <span>5. Local Disposal Availability & Infrastructure Verification</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500">Availability Status:</span>{' '}
                          <span className="text-slate-200 font-mono">{selectedRecord.availability.availabilityStatus}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Local Service Verified:</span>{' '}
                          <span className={selectedRecord.availability.isLocalServiceVerified ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                            {selectedRecord.availability.isLocalServiceVerified ? 'Yes (Verified Provider)' : 'No (Statutory Rule Only)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Provenance & Audit Trail */}
                    <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="text-xs font-bold text-slate-300">Provenance & Source Evidence</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-400">
                        <div>
                          <span className="text-slate-500">Source:</span> {selectedRecord.provenance.source} ({selectedRecord.provenance.sourceStatus})
                        </div>
                        <div>
                          <span className="text-slate-500">Submitter UID:</span>{' '}
                          <span className="font-mono text-slate-300">
                            {selectedRecord.provenance.sourceEvidence.submittedByUid || 'Curator Baseline'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Reviewer UID:</span>{' '}
                          <span className="font-mono text-slate-300">{selectedRecord.provenance.reviewerUid}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Verified Timestamp:</span>{' '}
                          {new Date(selectedRecord.provenance.verifiedAt).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Action Controls for Administrator */}
                    <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                      <div className="text-xs font-bold text-white">Reviewer Editorial Actions</div>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedRecord.reviewStatus !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={handleApproveRecord}
                            disabled={actionLoading || isSelfSubmitted}
                            title={isSelfSubmitted ? 'Self-approval is forbidden' : 'Approve and publish record'}
                            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                              isSelfSubmitted
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/50'
                            }`}
                          >
                            <CheckCircle2 size={16} />
                            <span>Approve & Publish to Residents</span>
                          </button>
                        )}

                        {selectedRecord.reviewStatus !== 'REJECTED' && (
                          <button
                            type="button"
                            onClick={() => setIsRejectModalOpen(true)}
                            disabled={actionLoading}
                            className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-950/80 hover:bg-red-900 border border-red-700/60 text-red-200 flex items-center gap-1.5 transition-colors"
                          >
                            <XCircle size={16} />
                            <span>Reject Record</span>
                          </button>
                        )}

                        {selectedRecord.reviewStatus === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={handleDeprecateRecord}
                            disabled={actionLoading}
                            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 flex items-center gap-1.5 transition-colors"
                          >
                            <Trash2 size={16} />
                            <span>Deprecate & Evict</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Reject Record Modal with Mandatory Reason */}
      {isRejectModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm">
          <div className="bg-slate-900 border border-red-800 rounded-3xl p-5 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-red-400 font-bold text-sm">
                <XCircle size={18} />
                <span>Reject Record: {selectedRecord.identity.canonicalName.en}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsRejectModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Under SWM 2026 data governance standards, rejecting a knowledge record requires a mandatory substantive reason for the audit trail.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-200">
                Rejection Reason (Mandatory, at least 5 chars):
              </label>
              <textarea
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                placeholder="e.g. Unverified material composition; contradictory local handling rules; composite packaging requires MRF."
                rows={3}
                className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsRejectModalOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRejectRecord}
                disabled={actionLoading || rejectionReasonInput.trim().length < 5}
                className="px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revision History Modal */}
      {isRevisionsModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-xl w-full max-h-[80vh] flex flex-col space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <History size={18} className="text-emerald-400" />
                <span>Revision Audit Log: {selectedRecord.id}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsRevisionsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {revisions.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">No previous revisions recorded.</div>
              ) : (
                revisions.map((rev) => (
                  <div
                    key={rev.revisionId || rev.id}
                    className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-emerald-400">Version {rev.version}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(rev.timestamp || rev.reviewedAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-slate-300 font-medium">Status: {rev.reviewStatus}</div>
                    <div className="text-[11px] text-slate-400">
                      Reviewer UID: <span className="font-mono text-slate-300">{rev.reviewerUid || rev.reviewDecision?.reviewerUid || 'system'}</span>
                    </div>
                    {rev.changeSummary && (
                      <div className="text-[11px] text-slate-400 bg-slate-900/80 p-2 rounded-xl border border-slate-800/80">
                        {rev.changeSummary}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Suggestion Promotion Form Modal */}
      {isPromoteModalOpen && selectedSuggestion && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleSubmitPromotion}
            className="bg-slate-900 border border-emerald-800/60 rounded-3xl p-5 max-w-xl w-full my-8 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Sparkles size={18} className="text-emerald-400" />
                <span>Promote Suggestion to Knowledge Record</span>
              </div>
              <button
                type="button"
                onClick={() => setIsPromoteModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs space-y-1">
              <div className="text-slate-400 text-[11px]">Original Feedback:</div>
              <div className="text-slate-200 font-medium">{selectedSuggestion.description}</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Category</label>
                <input
                  type="text"
                  value={promoteForm.category}
                  onChange={(e) => setPromoteForm({ ...promoteForm, category: e.target.value })}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Primary Material</label>
                <input
                  type="text"
                  value={promoteForm.primaryMaterial}
                  onChange={(e) => setPromoteForm({ ...promoteForm, primaryMaterial: e.target.value })}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Assigned Stream (SWM 2026)</label>
                <select
                  value={promoteForm.assignedStream}
                  onChange={(e) => setPromoteForm({ ...promoteForm, assignedStream: e.target.value as WasteStreamId })}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                >
                  <option value="wet">Wet (Biodegradable)</option>
                  <option value="dry">Dry (Recyclable / Combustible)</option>
                  <option value="special_care">Special-Care / Domestic Hazardous</option>
                  <option value="sanitary">Sanitary Waste</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">English Name</label>
                <input
                  type="text"
                  value={promoteForm.nameEn}
                  onChange={(e) => setPromoteForm({ ...promoteForm, nameEn: e.target.value })}
                  placeholder="e.g. Cardboard Packaging Box"
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Telugu Name (తెలుగు)</label>
                <input
                  type="text"
                  value={promoteForm.nameTe}
                  onChange={(e) => setPromoteForm({ ...promoteForm, nameTe: e.target.value })}
                  placeholder="e.g. అట్టపెట్టె"
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Hindi Name (हिन्दी)</label>
                <input
                  type="text"
                  value={promoteForm.nameHi}
                  onChange={(e) => setPromoteForm({ ...promoteForm, nameHi: e.target.value })}
                  placeholder="e.g. गत्ते का डिब्बा"
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                />
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label className="text-slate-300 font-medium">Regulatory Citation</label>
              <input
                type="text"
                value={promoteForm.regulatoryCitation}
                onChange={(e) => setPromoteForm({ ...promoteForm, regulatoryCitation: e.target.value })}
                className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsPromoteModalOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading || !promoteForm.nameEn.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                Create Draft Record (PENDING_REVIEW)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
