/**
 * Stage 3D: Dewas Civic Waste Issues Management Dashboard.
 * Authorized Municipal Demonstration Control Panel.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India (45 Wards).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Competition Demonstration Notice:
 * Does not imply official adoption or authorization by Dewas Municipal Corporation.
 */

import React, { useState, useEffect } from 'react';
import {
  FileText,
  AlertTriangle,
  CheckCircle2,
  Search,
  Layers,
  History,
  RefreshCw,
  X,
  TrendingUp,
  Database,
  Link as LinkIcon,
  ClipboardCheck,
  Lock,
  MessageSquare,
  RotateCcw,
  Camera,
  UserCheck,
  BadgeAlert,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  MunicipalIssueReport,
  CivicIssueCategory,
  CivicIssueStatus,
  CivicIssuePriority,
  ReportingEntityType,
  MunicipalIssueAuditEntry,
  CIVIC_ISSUE_CATEGORY_INFO,
  CIVIC_ISSUE_STATUS_INFO,
  CIVIC_ISSUE_PRIORITY_INFO,
  REPORTING_ENTITY_INFO,
  CITIZEN_FEEDBACK_INFO,
  ALLOWED_ISSUE_TRANSITIONS,
} from '../../../core/types/issues';
import {
  DataClassification,
  MunicipalRole,
  MunicipalUserProfile,
  WardMasterRecord,
  MUNICIPAL_ROLE_LABELS,
  hasMunicipalPermission,
} from '../../../core/types/municipal';
import { FieldInspectionRecord } from '../../../core/types/operations';
import type { CivicIssueFilters, CivicIssueMetrics } from './CivicIssuesService';
import { municipalApiClient, MunicipalApiError } from '../../../core/services/MunicipalApiClient';
import { Button } from '../../../ui/components/Button';

interface DewasIssuesManagementDashboardProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenIntelligence?: () => void;
  onOpenDataRegistry?: () => void;
  onOpenAdministration?: () => void;
  onOpenOperations?: () => void;
}

export const DewasIssuesManagementDashboard: React.FC<DewasIssuesManagementDashboardProps> = ({
  user,
  onClose,
  onOpenIntelligence,
  onOpenDataRegistry,
  onOpenAdministration,
  onOpenOperations,
}) => {
  // Active Tab: 'overview' | 'register' | 'audit_log'
  const [activeTab, setActiveTab] = useState<'overview' | 'register' | 'audit_log'>('overview');

  // Server-verified authorization state
  const [verifiedRole, setVerifiedRole] = useState<MunicipalRole>('CITIZEN');
  const [scopedWards, setScopedWards] = useState<WardMasterRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<MunicipalUserProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [accessError, setAccessError] = useState<{ status: number; message: string } | null>(null);

  // Core Data State
  const [issues, setIssues] = useState<MunicipalIssueReport[]>([]);
  const [metrics, setMetrics] = useState<CivicIssueMetrics | null>(null);
  const [auditLogs, setAuditLogs] = useState<MunicipalIssueAuditEntry[]>([]);
  const [accessibleInspections, setAccessibleInspections] = useState<FieldInspectionRecord[]>([]);
  const [selectedIssue, setSelectedIssue] = useState<MunicipalIssueReport | null>(null);

  // Filter State
  const [filterWard, setFilterWard] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterPriority, setFilterPriority] = useState<string>('ALL');
  const [filterEntity, setFilterEntity] = useState<string>('ALL');
  const [filterClassification, setFilterClassification] = useState<string>('ALL');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Transition Modal State
  const [transitionModalOpen, setTransitionModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<CivicIssueStatus>('RECEIVED');
  const [transitionJustification, setTransitionJustification] = useState('');
  const [publicMessageInput, setPublicMessageInput] = useState('');

  // Assignment Modal State
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [targetStaffEmail, setTargetStaffEmail] = useState('');
  const [assignmentInstructions, setAssignmentInstructions] = useState('');

  // Priority Change Modal State
  const [priorityModalOpen, setPriorityModalOpen] = useState(false);
  const [targetPriority, setTargetPriority] = useState<CivicIssuePriority>('HIGH');
  const [priorityJustification, setPriorityJustification] = useState('');

  // Stage 3C Link Inspection Modal State
  const [linkInspectionModalOpen, setLinkInspectionModalOpen] = useState(false);
  const [inspectionIdToLink, setInspectionIdToLink] = useState('');
  const [inspectionSummaryInput, setInspectionSummaryInput] = useState('');

  // Duplicate Linking Modal State
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [primaryIssueIdInput, setPrimaryIssueIdInput] = useState('');
  const [duplicateReasonInput, setDuplicateReasonInput] = useState('');

  // Internal Remark State
  const [internalRemarkInput, setInternalRemarkInput] = useState('');

  // Notifications
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  // Load Data from Authenticated Server APIs
  const reloadData = async () => {
    if (!user) {
      setAccessError({
        status: 401,
        message: 'Sign in with an authorized municipal demonstration account to access Civic Waste Issues Management.',
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setAccessError(null);
    try {
      const filters: CivicIssueFilters = {
        wardNumber:
          filterWard === 'ALL' ? 'ALL' : filterWard === 'UNASSIGNED' ? 'UNASSIGNED' : parseInt(filterWard, 10),
        category: filterCategory === 'ALL' ? 'ALL' : (filterCategory as CivicIssueCategory),
        status: filterStatus === 'ALL' ? 'ALL' : (filterStatus as CivicIssueStatus),
        priority: filterPriority === 'ALL' ? 'ALL' : (filterPriority as CivicIssuePriority),
        reportingEntityType: filterEntity === 'ALL' ? 'ALL' : (filterEntity as ReportingEntityType),
        dataClassification: filterClassification === 'ALL' ? 'ALL' : (filterClassification as DataClassification),
        startDate: filterStartDate || undefined,
        endDate: filterEndDate || undefined,
        searchQuery: searchQuery.trim() || undefined,
      };

      const [issuesRes, metricsRes, auditRes, inspRes, wardsRes, staffRes] = await Promise.all([
        municipalApiClient.getIssues(filters, user),
        municipalApiClient.getIssueMetrics(
          filterClassification === 'ALL' ? 'ALL' : (filterClassification as DataClassification),
          user
        ),
        municipalApiClient.getIssueAuditLogs(user),
        municipalApiClient.getInspections(undefined, user).catch(() => ({ inspections: [] as FieldInspectionRecord[] })),
        municipalApiClient.getAdminWards(user).catch(() => ({ wards: [] as WardMasterRecord[] })),
        municipalApiClient.getAdminStaff(user).catch(() => ({ staff: [] as MunicipalUserProfile[] })),
      ]);

      setVerifiedRole(issuesRes.userRole);
      setIssues(issuesRes.issues);
      setMetrics(metricsRes.metrics);
      setAuditLogs(auditRes.auditLogs);
      setAccessibleInspections(inspRes.inspections);
      setScopedWards(wardsRes.wards);
      setStaffUsers(staffRes.staff);

      if (selectedIssue) {
        const fresh = issuesRes.issues.find((i) => i.issueId === selectedIssue.issueId);
        if (fresh) setSelectedIssue(fresh);
      }
    } catch (err: any) {
      if (err instanceof MunicipalApiError && (err.isUnauthorized || err.isForbidden)) {
        setAccessError({ status: err.status, message: err.message });
      } else {
        setNotification({
          type: 'error',
          message: err?.message || 'Unable to load civic waste issues from the server.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadData();
  }, [
    user,
    filterWard,
    filterCategory,
    filterStatus,
    filterPriority,
    filterEntity,
    filterClassification,
    filterStartDate,
    filterEndDate,
    searchQuery,
  ]);

  // Perform Status Transition
  const handleExecuteTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || submitting) return;

    if (!transitionJustification.trim()) {
      setNotification({ type: 'error', message: 'Mandatory justification remarks are required for status change.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await municipalApiClient.transitionIssue(
        selectedIssue.issueId,
        targetStatus,
        transitionJustification.trim(),
        publicMessageInput.trim() || undefined,
        user
      );

      setSelectedIssue(res.issue);
      setTransitionModalOpen(false);
      setTransitionJustification('');
      setPublicMessageInput('');
      setNotification({
        type: 'success',
        message: `Issue ${selectedIssue.issueId} updated to '${CIVIC_ISSUE_STATUS_INFO[targetStatus].label}'.`,
      });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Transition failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Perform Staff Assignment
  const handleExecuteAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || submitting) return;

    if (!targetStaffEmail) {
      setNotification({ type: 'error', message: 'Please select a staff officer to assign.' });
      return;
    }
    if (!assignmentInstructions.trim()) {
      setNotification({ type: 'error', message: 'Mandatory assignment instructions are required.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await municipalApiClient.assignIssue(
        selectedIssue.issueId,
        targetStaffEmail,
        assignmentInstructions.trim(),
        user
      );

      setSelectedIssue(res.issue);
      setAssignModalOpen(false);
      setAssignmentInstructions('');
      setNotification({
        type: 'success',
        message: `Issue ${selectedIssue.issueId} assigned to ${targetStaffEmail}.`,
      });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Assignment failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Perform Priority Change
  const handleExecutePriorityChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || submitting) return;

    if (!priorityJustification.trim()) {
      setNotification({ type: 'error', message: 'Mandatory justification required for changing priority.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await municipalApiClient.updateIssuePriority(
        selectedIssue.issueId,
        targetPriority,
        priorityJustification.trim(),
        user
      );

      setSelectedIssue(res.issue);
      setPriorityModalOpen(false);
      setPriorityJustification('');
      setNotification({
        type: 'success',
        message: `Issue ${selectedIssue.issueId} priority updated to '${targetPriority}'.`,
      });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Priority update failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Perform Stage 3C Inspection Link
  const handleExecuteLinkInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || submitting) return;

    if (!inspectionIdToLink.trim()) {
      setNotification({ type: 'error', message: 'Please select or enter a valid Stage 3C inspection ID.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await municipalApiClient.linkIssueInspection(
        selectedIssue.issueId,
        inspectionIdToLink.trim(),
        inspectionSummaryInput.trim() || undefined,
        user
      );

      setSelectedIssue(res.issue);
      setLinkInspectionModalOpen(false);
      setInspectionIdToLink('');
      setInspectionSummaryInput('');
      setNotification({
        type: 'success',
        message: `Linked Stage 3C inspection '${inspectionIdToLink.trim()}' to issue ${selectedIssue.issueId}.`,
      });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Inspection link failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Perform Duplicate Linking
  const handleExecuteDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || submitting) return;

    if (!primaryIssueIdInput.trim()) {
      setNotification({ type: 'error', message: 'Please specify the primary issue ID to link to.' });
      return;
    }
    if (!duplicateReasonInput.trim()) {
      setNotification({ type: 'error', message: 'Mandatory justification reason is required for marking duplicate.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await municipalApiClient.markIssueDuplicate(
        selectedIssue.issueId,
        primaryIssueIdInput.trim(),
        duplicateReasonInput.trim(),
        user
      );

      setSelectedIssue(res.issue);
      setDuplicateModalOpen(false);
      setPrimaryIssueIdInput('');
      setDuplicateReasonInput('');
      setNotification({
        type: 'success',
        message: `Marked issue ${selectedIssue.issueId} as duplicate of ${primaryIssueIdInput.trim()}.`,
      });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Duplicate link failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  // Add Internal Remark
  const handleAddInternalRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssue || !internalRemarkInput.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await municipalApiClient.addIssueRemark(
        selectedIssue.issueId,
        internalRemarkInput.trim(),
        user
      );
      setSelectedIssue(res.issue);
      setInternalRemarkInput('');
      setNotification({ type: 'success', message: 'Internal administrative remark recorded.' });
      await reloadData();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.message || 'Failed to add remark.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (accessError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex items-center justify-center mx-auto text-amber-400">
            <Lock size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">
            {accessError.status === 401 ? 'Authentication Required' : 'Municipal Access Restricted'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">{accessError.message}</p>
          <Button variant="outline" size="sm" fullWidth onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  const eligibleStaff = staffUsers.filter(
    (u) => u.role === 'WARD_OFFICER' || u.role === 'SANITARY_INSPECTOR'
  );

  const canViewIssues = hasMunicipalPermission(verifiedRole, 'WARD_ISSUES_REVIEW');
  const canAssign = hasMunicipalPermission(verifiedRole, 'CIVIC_ISSUE_ASSIGN') || verifiedRole === 'WARD_OFFICER';
  const canInspect = hasMunicipalPermission(verifiedRole, 'CIVIC_ISSUE_INSPECT');
  const canCreateInspection = canInspect && hasMunicipalPermission(verifiedRole, 'FIELD_INSPECTION_RECORD');
  const canChangePriority =
    verifiedRole === 'PLATFORM_OWNER' || verifiedRole === 'MUNICIPAL_ADMIN' || verifiedRole === 'WARD_OFFICER';

  const validNextStatuses = selectedIssue ? ALLOWED_ISSUE_TRANSITIONS[selectedIssue.currentStatus] || [] : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-950/80 border border-cyan-700/60 flex items-center justify-center text-cyan-400 shrink-0">
              <FileText size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold text-white">Dewas Civic Waste Issues Management</h1>
                <span className="text-[10px] font-semibold bg-cyan-950 text-cyan-300 border border-cyan-700/60 px-2 py-0.5 rounded-full">
                  Municipal Issue Workflow
                </span>
                <span className="text-[10px] font-medium bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                  Pilot Scope: Dewas (45 Wards)
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Solid waste reporting oversight, ward assignment, Stage 3C inspection linkage, and resolution audit
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
            {onOpenDataRegistry && (
              <button
                type="button"
                onClick={onOpenDataRegistry}
                title="Switch to Municipal Data Registry"
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Database size={14} className="text-emerald-400" />
                <span className="hidden md:inline">Data Registry</span>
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
                <span className="hidden md:inline">Ward Master</span>
              </button>
            )}
            {onOpenOperations && (
              <button
                type="button"
                onClick={onOpenOperations}
                title="Switch to Ward Operations & Field Inspections"
                className="px-2.5 py-1.5 rounded-xl bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 hover:bg-indigo-900/80 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <ClipboardCheck size={14} />
                <span className="hidden md:inline">Field Inspections</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => reloadData()}
              disabled={loading}
              title="Refresh civic issues from server"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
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

        {/* Competition Demonstration & Server-Verified Identity Ribbon */}
        <div className="px-6 py-2.5 bg-amber-950/25 border-b border-amber-800/40 flex flex-wrap items-center justify-between text-xs text-amber-200 gap-2 shrink-0">
          <div className="flex items-start gap-2 max-w-3xl">
            <BadgeAlert size={15} className="text-amber-400 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-tight">
              <span className="font-bold">Competition Demonstration Notice: </span>
              Does not imply official adoption or authorization by Dewas Municipal Corporation. Demonstration seed entries are marked{' '}
              <span className="font-semibold text-indigo-300">SIMULATED</span> and strictly separated from{' '}
              <span className="font-semibold text-blue-300">CITIZEN_REPORTED</span> submissions.
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Verified Role:</span>
            <span className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1 text-xs font-semibold text-emerald-400">
              {MUNICIPAL_ROLE_LABELS[verifiedRole]?.label || verifiedRole}
            </span>
          </div>
        </div>

        {/* Notification Toast */}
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

        {/* Navigation Tabs & Data Source Separator */}
        <div className="px-6 py-3 bg-slate-900/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setSelectedIssue(null);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'overview'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <TrendingUp size={14} />
              <span>Issue Overview</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'register'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <FileText size={14} />
              <span>Issue Register ({issues.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('audit_log');
                setSelectedIssue(null);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'audit_log'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <History size={14} />
              <span>Audit Trail ({auditLogs.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={filterClassification}
              onChange={(e) => setFilterClassification(e.target.value)}
              aria-label="Filter data source classification"
              className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1 text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">Source: All (Explicitly Labelled)</option>
              <option value="CITIZEN_REPORTED">Source: CITIZEN_REPORTED Only</option>
              <option value="SIMULATED">Source: SIMULATED Demo Only</option>
            </select>

            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${MUNICIPAL_ROLE_LABELS[verifiedRole].badgeColor}`}
            >
              Role: {MUNICIPAL_ROLE_LABELS[verifiedRole].label}
            </span>
            {(verifiedRole === 'WARD_OFFICER' || verifiedRole === 'SANITARY_INSPECTOR') && (
              <span className="text-[10px] text-cyan-400 bg-cyan-950/80 border border-cyan-700/60 px-2 py-0.5 rounded">
                Scope: Wards [{scopedWards.map((w) => w.wardNumber).join(', ')}]
              </span>
            )}
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && !metrics ? (
            <div className="p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
              <RefreshCw size={24} className="mx-auto text-cyan-400 animate-spin" />
              <p className="text-xs text-slate-400">Loading civic waste issues from authenticated server...</p>
            </div>
          ) : !canViewIssues ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
              <Lock size={28} className="mx-auto text-amber-400" />
              <h3 className="text-sm font-bold text-white">Municipal Issue Register Restricted</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                The <span className="font-semibold text-white">{MUNICIPAL_ROLE_LABELS[verifiedRole].label}</span> role does not have permission to view the municipal issue management register. Citizens submit and track their own reports via the Citizen Reporting & Tracking portal.
              </p>
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && metrics && (
                <div className="space-y-6">
                  {/* Source Separation Banner */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">Total Accessible Issues</div>
                        <div className="text-xl font-bold text-white">{metrics.totalIssues}</div>
                      </div>
                      <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded">Jurisdiction Scoped</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-blue-950/30 border border-blue-800/50 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-blue-300 uppercase font-semibold">Live Citizen Reported</div>
                        <div className="text-xl font-bold text-blue-400">{metrics.citizenReportedCount}</div>
                      </div>
                      <span className="text-[10px] text-blue-300 bg-blue-950 px-2 py-0.5 rounded border border-blue-700/60">
                        CITIZEN_REPORTED
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-indigo-950/30 border border-indigo-800/50 flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-indigo-300 uppercase font-semibold">Simulated Demonstration</div>
                        <div className="text-xl font-bold text-indigo-400">{metrics.simulatedCount}</div>
                      </div>
                      <span className="text-[10px] text-indigo-300 bg-indigo-950 px-2 py-0.5 rounded border border-indigo-700/60">
                        SIMULATED
                      </span>
                    </div>
                  </div>

                  {/* Lifecycle Metric Cards Grid (Primary Summary & Secondary Breakdown) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="p-4 rounded-2xl bg-sky-950/40 border border-sky-800/50 space-y-1">
                      <div className="text-[11px] text-sky-300">Pending Verification</div>
                      <div className="text-2xl font-bold text-sky-400">
                        {metrics.submittedCount + metrics.receivedCount}
                      </div>
                      <div className="text-[10px] text-sky-500">Submitted: {metrics.submittedCount} • Received: {metrics.receivedCount}</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-indigo-950/40 border border-indigo-800/50 space-y-1">
                      <div className="text-[11px] text-indigo-300">Verified & Assigned</div>
                      <div className="text-2xl font-bold text-indigo-400">{metrics.assignedCount}</div>
                      <div className="text-[10px] text-indigo-500">Assigned to Ward Officer / SI</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-800/50 space-y-1">
                      <div className="text-[11px] text-amber-300">In Progress / Active</div>
                      <div className="text-2xl font-bold text-amber-400">
                        {metrics.underReviewCount + metrics.actionInitiatedCount}
                      </div>
                      <div className="text-[10px] text-amber-500">Review: {metrics.underReviewCount} • Action: {metrics.actionInitiatedCount}</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-800/50 space-y-1">
                      <div className="text-[11px] text-emerald-300">Resolved & Verified</div>
                      <div className="text-2xl font-bold text-emerald-400">{metrics.resolvedCount}</div>
                      <div className="text-[10px] text-emerald-500">Authorized resolution recorded</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[11px] text-slate-300">Avg Resolution Time</div>
                      <div className="text-2xl font-bold text-white">
                        {metrics.averageResolutionHours !== null ? `${metrics.averageResolutionHours}h` : 'N/A'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {metrics.resolutionSampleSize > 0 ? `Sample size: ${metrics.resolutionSampleSize} resolved` : 'No valid timestamps'}
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/50 space-y-1">
                      <div className="text-[11px] text-rose-300">Rejected Reports</div>
                      <div className="text-2xl font-bold text-rose-400">{metrics.rejectedCount}</div>
                      <div className="text-[10px] text-rose-500">Excluded from resolved counts</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[11px] text-slate-300">Duplicate Reports</div>
                      <div className="text-2xl font-bold text-slate-300">{metrics.duplicateCount}</div>
                      <div className="text-[10px] text-slate-500">Linked to primary issue</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-800/40 space-y-1">
                      <div className="text-[11px] text-amber-300">Reopened Issues</div>
                      <div className="text-2xl font-bold text-amber-300">{metrics.reopenedCount}</div>
                      <div className="text-[10px] text-amber-500">Active citizen feedback triage</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-purple-950/40 border border-purple-800/50 space-y-1">
                      <div className="text-[11px] text-purple-300">High Priority Issues</div>
                      <div className="text-2xl font-bold text-purple-400">{metrics.highPriorityCount}</div>
                      <div className="text-[10px] text-purple-500">Expedited response queue</div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                      <div className="text-[11px] text-slate-300">Unassigned Ward</div>
                      <div className="text-2xl font-bold text-slate-300">{metrics.unassignedWardCount}</div>
                      <div className="text-[10px] text-slate-500">Municipal fallback triage</div>
                    </div>
                  </div>


                  {/* Category & Reporting Entity Distribution */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                          Issue Distribution by Category
                        </h3>
                        <span className="text-[10px] text-slate-400 font-semibold">10 SWM Domains</span>
                      </div>

                      <div className="space-y-2">
                        {Object.entries(CIVIC_ISSUE_CATEGORY_INFO).map(([cKey, cInfo]) => {
                          const count = metrics.byCategory[cKey] || 0;
                          const pct = metrics.totalIssues > 0 ? Math.round((count / metrics.totalIssues) * 100) : 0;
                          return (
                            <div key={cKey} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-300 font-medium truncate max-w-xs">{cInfo.label}</span>
                                <span className="text-slate-400 font-mono text-[11px]">
                                  {count} ({pct}%)
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                                <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                          Reporting Source Entity Distribution
                        </h3>
                        <span className="text-[10px] text-slate-400 font-semibold">Citizen & Establishments</span>
                      </div>

                      <div className="space-y-2.5">
                        {Object.entries(REPORTING_ENTITY_INFO).map(([eKey, eInfo]) => {
                          const count = metrics.byReportingEntity[eKey] || 0;
                          const pct = metrics.totalIssues > 0 ? Math.round((count / metrics.totalIssues) * 100) : 0;
                          return (
                            <div
                              key={eKey}
                              className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between"
                            >
                              <div>
                                <div className="text-xs font-semibold text-slate-200">{eInfo.label}</div>
                                <div className="text-[10px] text-slate-500">{eInfo.description}</div>
                              </div>
                              <div className="text-right shrink-0 ml-3">
                                <div className="text-sm font-bold text-cyan-400">{count}</div>
                                <div className="text-[10px] text-slate-500">{pct}%</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: REGISTER */}
              {activeTab === 'register' && (
                <div className="space-y-4">
                  {/* Complete Filter Controls Bar (All 6 Section 7B Filters + Search) */}
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="relative">
                        <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search ID, title, locality, site..."
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                        />
                      </div>

                      <select
                        value={filterWard}
                        onChange={(e) => setFilterWard(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="ALL">All Wards</option>
                        <option value="UNASSIGNED">Unassigned Wards Only</option>
                        {Array.from({ length: 45 }, (_, i) => i + 1).map((wNum) => (
                          <option key={wNum} value={wNum.toString()}>
                            Ward {wNum}
                          </option>
                        ))}
                      </select>

                      <select
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="ALL">All Categories</option>
                        {Object.entries(CIVIC_ISSUE_CATEGORY_INFO).map(([cKey, cInfo]) => (
                          <option key={cKey} value={cKey}>
                            {cInfo.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="ALL">All Statuses</option>
                        {Object.entries(CIVIC_ISSUE_STATUS_INFO).map(([sKey, sInfo]) => (
                          <option key={sKey} value={sKey}>
                            {sInfo.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <select
                        value={filterPriority}
                        onChange={(e) => setFilterPriority(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="ALL">All Priorities</option>
                        <option value="LOW">Low Priority</option>
                        <option value="MEDIUM">Medium Priority</option>
                        <option value="HIGH">High Priority</option>
                      </select>

                      <select
                        value={filterEntity}
                        onChange={(e) => setFilterEntity(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="ALL">All Reporting Entities</option>
                        {Object.entries(REPORTING_ENTITY_INFO).map(([eKey, eInfo]) => (
                          <option key={eKey} value={eKey}>
                            {eInfo.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 shrink-0">From:</span>
                        <input
                          type="date"
                          value={filterStartDate}
                          onChange={(e) => setFilterStartDate(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 shrink-0">To:</span>
                        <input
                          type="date"
                          value={filterEndDate}
                          onChange={(e) => setFilterEndDate(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Issues Register Table (All Section 7B Columns) */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
                          <tr>
                            <th className="px-3.5 py-3">Issue ID</th>
                            <th className="px-3.5 py-3">Category & Title</th>
                            <th className="px-3.5 py-3">Ward / Locality</th>
                            <th className="px-3.5 py-3">Submitted</th>
                            <th className="px-3.5 py-3">Priority</th>
                            <th className="px-3.5 py-3">Status</th>
                            <th className="px-3.5 py-3">Assigned Officer</th>
                            <th className="px-3.5 py-3">Last Updated</th>
                            <th className="px-3.5 py-3">Source</th>
                            <th className="px-3.5 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-medium">
                          {issues.length === 0 ? (
                            <tr>
                              <td colSpan={10} className="px-4 py-8 text-center text-slate-500 italic">
                                No civic issues match the selected jurisdiction or filters.
                              </td>
                            </tr>
                          ) : (
                            issues.map((iss) => (
                              <tr
                                key={iss.issueId}
                                onClick={() => setSelectedIssue(iss)}
                                className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                              >
                                <td className="px-3.5 py-3 font-mono text-[11px] text-cyan-400 font-semibold whitespace-nowrap">
                                  {iss.issueId}
                                </td>
                                <td className="px-3.5 py-3 max-w-[210px]">
                                  <div className="font-semibold text-white truncate">{iss.title}</div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {CIVIC_ISSUE_CATEGORY_INFO[iss.category]?.label || iss.category}
                                  </div>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  {iss.wardNumber ? (
                                    <span className="font-semibold text-emerald-400">
                                      Ward {iss.wardNumber}
                                      {iss.wardName ? ` (${iss.wardName})` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-amber-400 font-semibold italic">Unassigned</span>
                                  )}
                                  {iss.locality && (
                                    <div className="text-[10px] text-slate-500 truncate max-w-[130px]">
                                      {iss.locality}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap text-[11px] text-slate-400">
                                  {new Date(iss.submittedAt).toLocaleDateString()}
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                      CIVIC_ISSUE_PRIORITY_INFO[iss.priority]?.badgeColor || 'bg-slate-800'
                                    }`}
                                  >
                                    {iss.priority}
                                  </span>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <span
                                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                                      CIVIC_ISSUE_STATUS_INFO[iss.currentStatus]?.badgeColor || 'bg-slate-800'
                                    }`}
                                  >
                                    {CIVIC_ISSUE_STATUS_INFO[iss.currentStatus]?.label || iss.currentStatus}
                                  </span>
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap text-[11px] text-slate-400">
                                  {iss.currentAssignment ? (
                                    <div>
                                      <div className="text-slate-200 font-semibold">
                                        {iss.currentAssignment.assignedToStaffName}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {iss.currentAssignment.assignedToRole}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-slate-500 italic">Unassigned</span>
                                  )}
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap text-[10px] text-slate-400">
                                  {new Date(iss.lastUpdatedAt).toLocaleString()}
                                </td>
                                <td className="px-3.5 py-3 whitespace-nowrap">
                                  <span
                                    className={`text-[9px] font-semibold px-2 py-0.5 rounded border uppercase ${
                                      iss.dataClassification === 'CITIZEN_REPORTED'
                                        ? 'bg-blue-950 text-blue-300 border-blue-700/60'
                                        : 'bg-indigo-950 text-indigo-300 border-indigo-700/60'
                                    }`}
                                  >
                                    {iss.dataClassification}
                                  </span>
                                </td>
                                <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedIssue(iss);
                                    }}
                                    className="text-[11px] py-1 px-2.5 font-semibold"
                                  >
                                    Manage
                                  </Button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: AUDIT LOG */}
              {activeTab === 'audit_log' && (
                <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                        Civic Issue Governance Audit Trail
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Immutable log of submissions, acknowledgements, assignments, priority edits, inspections, and resolutions
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-cyan-400">{auditLogs.length} Entries</span>
                  </div>

                  <div className="space-y-2 max-h-[58vh] overflow-y-auto">
                    {auditLogs.map((aud) => (
                      <div
                        key={aud.id}
                        className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-emerald-400 font-bold">{aud.targetIssueId}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60">
                              {aud.actionType}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500">{new Date(aud.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-300 text-[11px]">{aud.reason}</p>
                        <div className="text-[10px] text-slate-500">
                          Actor: <span className="font-mono text-slate-400">{aud.actorEmail}</span> ({aud.actorRole})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ISSUE DETAILS MODAL */}
          {selectedIssue && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto">
              <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
                {/* Modal Header */}
                <div className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-950/80 px-2.5 py-1 rounded-lg border border-cyan-700/60">
                      {selectedIssue.issueId}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-white truncate max-w-md">{selectedIssue.title}</h2>
                        <span
                          className={`text-[9px] font-semibold px-2 py-0.5 rounded border uppercase ${
                            selectedIssue.dataClassification === 'CITIZEN_REPORTED'
                              ? 'bg-blue-950 text-blue-300 border-blue-700/60'
                              : 'bg-indigo-950 text-indigo-300 border-indigo-700/60'
                          }`}
                        >
                          {selectedIssue.dataClassification}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        Submitted: {new Date(selectedIssue.submittedAt).toLocaleString()} • Last Updated:{' '}
                        {new Date(selectedIssue.lastUpdatedAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIssue(null)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Modal Body */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                  {/* Status, Priority & Workflow Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Status:</span>
                        <span
                          className={`text-xs font-bold px-3 py-0.5 rounded-full border ${
                            CIVIC_ISSUE_STATUS_INFO[selectedIssue.currentStatus]?.badgeColor || 'bg-slate-800'
                          }`}
                        >
                          {CIVIC_ISSUE_STATUS_INFO[selectedIssue.currentStatus]?.label || selectedIssue.currentStatus}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Priority:</span>
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded border ${
                            CIVIC_ISSUE_PRIORITY_INFO[selectedIssue.priority]?.badgeColor || 'bg-slate-800'
                          }`}
                        >
                          {selectedIssue.priority}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {validNextStatuses.length > 0 && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setTargetStatus(validNextStatuses[0]);
                            setTransitionModalOpen(true);
                          }}
                          className="text-xs font-bold py-1 px-3"
                        >
                          Update Status
                        </Button>
                      )}

                      {canAssign &&
                        selectedIssue.currentStatus !== 'RESOLVED' &&
                        selectedIssue.currentStatus !== 'REJECTED' &&
                        selectedIssue.currentStatus !== 'DUPLICATE' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setTargetStaffEmail(eligibleStaff[0]?.email || '');
                              setAssignModalOpen(true);
                            }}
                            className="text-xs font-semibold py-1 px-3"
                          >
                            {selectedIssue.currentAssignment ? 'Reassign Officer' : 'Assign Officer'}
                          </Button>
                        )}

                      {canChangePriority && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setTargetPriority(selectedIssue.priority === 'HIGH' ? 'MEDIUM' : 'HIGH');
                            setPriorityModalOpen(true);
                          }}
                          className="text-xs font-semibold py-1 px-3"
                        >
                          Change Priority
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Citizen Observation & Self-Reported Location */}
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Citizen Report & Self-Reported Location
                      </h4>
                      <span className="text-[10px] text-emerald-300 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-800/60">
                        Location: Self-Reported (Zero GPS)
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                      {selectedIssue.description}
                    </p>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800/60">
                        <span className="text-slate-500 block text-[10px]">Category</span>
                        <span className="text-slate-200 font-semibold">
                          {CIVIC_ISSUE_CATEGORY_INFO[selectedIssue.category]?.label || selectedIssue.category}
                        </span>
                      </div>

                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800/60">
                        <span className="text-slate-500 block text-[10px]">Waste Stream</span>
                        <span className="text-emerald-400 font-semibold">{selectedIssue.wasteCategory}</span>
                      </div>

                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800/60">
                        <span className="text-slate-500 block text-[10px]">Ward (Self-Reported)</span>
                        <span className="text-cyan-400 font-semibold">
                          {selectedIssue.wardNumber
                            ? `Ward ${selectedIssue.wardNumber}${selectedIssue.wardName ? ` (${selectedIssue.wardName})` : ''}`
                            : 'Unassigned'}
                        </span>
                      </div>

                      <div className="bg-slate-950 p-2 rounded-lg border border-slate-800/60">
                        <span className="text-slate-500 block text-[10px]">Reporting Entity</span>
                        <span className="text-slate-200 font-semibold">
                          {REPORTING_ENTITY_INFO[selectedIssue.reportingEntityType]?.label ||
                            selectedIssue.reportingEntityType}
                        </span>
                      </div>
                    </div>

                    {selectedIssue.affectedEstablishmentName && (
                      <div className="text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Affected Site / Establishment: </span>
                        <span>{selectedIssue.affectedEstablishmentName}</span>
                      </div>
                    )}

                    {selectedIssue.locality && (
                      <div className="text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">Self-Reported Locality: </span>
                        <span>{selectedIssue.locality}</span>
                      </div>
                    )}

                    {/* Supporting Evidence (Private to Authorized Reviewers) */}
                    {selectedIssue.supportingEvidence && (
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                            <Camera size={13} className="text-cyan-400" />
                            <span>Supporting Evidence ({selectedIssue.supportingEvidence.evidenceType})</span>
                          </span>
                          <span className="text-[10px] text-amber-400">Private Evidence (No Public URL)</span>
                        </div>
                        {selectedIssue.supportingEvidence.caption && (
                          <p className="text-[11px] text-slate-400">{selectedIssue.supportingEvidence.caption}</p>
                        )}
                        {selectedIssue.supportingEvidence.fileUrlOrBase64 &&
                          selectedIssue.supportingEvidence.fileUrlOrBase64.startsWith('data:image/') && (
                            <img
                              src={selectedIssue.supportingEvidence.fileUrlOrBase64}
                              alt="Submitted waste issue evidence"
                              className="max-h-48 rounded-lg border border-slate-800 object-contain"
                            />
                          )}
                      </div>
                    )}
                  </div>

                  {/* Resolution Information & Citizen Feedback (Section 11 Reopen Assessment) */}
                  {(selectedIssue.resolutionDetails || selectedIssue.citizenFeedback) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {selectedIssue.resolutionDetails && (
                        <div className="p-4 rounded-2xl bg-emerald-950/25 border border-emerald-800/50 space-y-2 text-xs">
                          <div className="flex items-center gap-2 text-emerald-400 font-bold">
                            <CheckCircle2 size={15} />
                            <span>Resolution Information</span>
                          </div>
                          <p className="text-slate-300">{selectedIssue.resolutionDetails.resolutionSummary}</p>
                          <div className="text-[11px] text-slate-400">
                            Action: {selectedIssue.resolutionDetails.operationalActionTaken}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Resolved by {selectedIssue.resolutionDetails.resolvedByEmail} on{' '}
                            {new Date(selectedIssue.resolutionDetails.resolvedAt).toLocaleString()}
                          </div>
                        </div>
                      )}

                      {selectedIssue.citizenFeedback && (
                        <div className="p-4 rounded-2xl bg-cyan-950/25 border border-cyan-800/50 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
                              <MessageSquare size={15} />
                              <span>Citizen Resolution Feedback</span>
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                CITIZEN_FEEDBACK_INFO[selectedIssue.citizenFeedback.feedbackStatus]?.badgeColor
                              }`}
                            >
                              {CITIZEN_FEEDBACK_INFO[selectedIssue.citizenFeedback.feedbackStatus]?.label}
                            </span>
                          </div>
                          {selectedIssue.citizenFeedback.comments && (
                            <p className="text-slate-300 italic">
                              &quot;{selectedIssue.citizenFeedback.comments}&quot;
                            </p>
                          )}
                          {selectedIssue.currentStatus === 'RESOLVED' &&
                            (selectedIssue.citizenFeedback.feedbackStatus === 'NOT_RESOLVED' ||
                              selectedIssue.citizenFeedback.feedbackStatus === 'PARTIALLY_RESOLVED') &&
                            canChangePriority && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setTargetStatus('REOPENED');
                                  setTransitionJustification(
                                    `Reopened following citizen feedback (${selectedIssue.citizenFeedback?.feedbackStatus}).`
                                  );
                                  setTransitionModalOpen(true);
                                }}
                                className="text-[11px] py-1 px-2.5 border-rose-700/60 text-rose-300 flex items-center gap-1.5 mt-1"
                              >
                                <RotateCcw size={12} />
                                <span>Assess & Reopen Issue</span>
                              </Button>
                            )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Stage 3C Field Inspection Integration Card */}
                  <div className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-800/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ClipboardCheck size={16} className="text-indigo-400" />
                        <h4 className="text-xs font-bold text-white">Stage 3C Field Inspection Integration</h4>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {canInspect && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setInspectionIdToLink(accessibleInspections[0]?.inspectionId || '');
                              setLinkInspectionModalOpen(true);
                            }}
                            className="text-[10px] py-1 px-2.5 font-semibold text-indigo-300 border-indigo-700/60"
                          >
                            Link Existing Inspection
                          </Button>
                        )}
                        {canCreateInspection && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={submitting}
                            onClick={async () => {
                              if (!selectedIssue.wardNumber) {
                                setNotification({
                                  type: 'error',
                                  message: 'Cannot create field inspection without an assigned ward.',
                                });
                                return;
                              }
                              setSubmitting(true);
                              try {
                                const created = await municipalApiClient.createAndLinkIssueInspection(
                                  selectedIssue.issueId,
                                  {
                                    category: 'OTHER_SWM_OBSERVATIONS',
                                    observationDetails: `Field verification dispatched for civic issue ${selectedIssue.issueId}: ${selectedIssue.title}`,
                                    wasteCategory: selectedIssue.wasteCategory,
                                    collectionStatus: 'AWAITING_COLLECTION',
                                    segregationStatus: 'PARTIAL_SEGREGATION',
                                    severity: selectedIssue.priority === 'HIGH' ? 'HIGH' : 'MEDIUM',
                                    inspectorRemarks: `Linked from citizen report ${selectedIssue.issueId}.`,
                                  },
                                  user
                                );
                                setSelectedIssue(created.issue);
                                setNotification({
                                  type: 'success',
                                  message: `Created separate Stage 3C inspection '${created.inspection.inspectionId}' (status: PENDING_REVIEW). Issue remains '${created.issue.currentStatus}'.`,
                                });
                                await reloadData();
                              } catch (err: any) {
                                setNotification({ type: 'error', message: err.message || 'Inspection creation failed.' });
                              } finally {
                                setSubmitting(false);
                              }
                            }}
                            className="text-[10px] py-1 px-2.5 font-semibold text-indigo-300 border-indigo-700/60"
                          >
                            Create & Link New Inspection
                          </Button>
                        )}
                      </div>
                    </div>

                    {selectedIssue.linkedInspection ? (
                      <div className="p-3 rounded-xl bg-slate-950/80 border border-indigo-800/50 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="font-mono text-indigo-300">{selectedIssue.linkedInspection.inspectionId}</span>
                          <span className="text-[10px] text-indigo-400">
                            Review Status: {selectedIssue.linkedInspection.reviewStatus} • Severity:{' '}
                            {selectedIssue.linkedInspection.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">{selectedIssue.linkedInspection.summary}</p>
                        <div className="text-[10px] text-slate-500">
                          Linked on {new Date(selectedIssue.linkedInspection.linkedAt).toLocaleString()} by{' '}
                          {selectedIssue.linkedInspection.linkedByEmail}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">
                        No Stage 3C inspection linked yet. Citizen reports remain distinct from field inspections and require authorized workflow action for resolution.
                      </p>
                    )}
                  </div>

                  {/* Duplicate Handling Section */}
                  <div className="p-4 rounded-2xl bg-purple-950/30 border border-purple-800/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-purple-300 font-bold">
                        <LinkIcon size={14} />
                        <span>Duplicate Issue Handling</span>
                      </div>
                      {!selectedIssue.isDuplicate &&
                        canChangePriority &&
                        ALLOWED_ISSUE_TRANSITIONS[selectedIssue.currentStatus]?.includes('DUPLICATE') && (
                          <button
                            type="button"
                            onClick={() => setDuplicateModalOpen(true)}
                            className="text-[10px] px-2.5 py-1 rounded-lg bg-purple-900/60 border border-purple-700/60 text-purple-200 hover:bg-purple-800/80 font-semibold"
                          >
                            Link as Duplicate
                          </button>
                        )}
                    </div>

                    {selectedIssue.isDuplicate ? (
                      <div className="p-2.5 rounded-xl bg-slate-950 border border-purple-800/60 space-y-1">
                        <span className="text-purple-400 font-bold">Primary Issue Reference: </span>
                        <span className="font-mono text-cyan-400 font-semibold">{selectedIssue.primaryIssueId}</span>
                        {selectedIssue.duplicateReason && (
                          <div className="text-[11px] text-slate-400 italic">
                            Reason: {selectedIssue.duplicateReason}
                          </div>
                        )}
                      </div>
                    ) : selectedIssue.linkedDuplicateIssueIds && selectedIssue.linkedDuplicateIssueIds.length > 0 ? (
                      <div>
                        <span className="text-slate-400 text-[11px]">Linked Duplicate Reports (Preserved): </span>
                        <span className="font-mono text-cyan-300 text-[11px]">
                          {selectedIssue.linkedDuplicateIssueIds.join(', ')}
                        </span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">
                        Independent issue record. Linking a duplicate preserves both records and their independent histories without deletion.
                      </p>
                    )}
                  </div>

                  {/* Assignment History & Status History */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Assignment History */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                        <UserCheck size={14} className="text-emerald-400" />
                        <span>Assignment History ({selectedIssue.assignmentHistory.length})</span>
                      </h4>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {selectedIssue.assignmentHistory.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic">No officer assigned yet.</p>
                        ) : (
                          selectedIssue.assignmentHistory.map((asg) => (
                            <div
                              key={asg.assignmentId}
                              className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[11px] space-y-0.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-white">{asg.assignedToStaffName}</span>
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                                  {asg.status}
                                </span>
                              </div>
                              <div className="text-slate-400">{asg.instructions}</div>
                              <div className="text-[10px] text-slate-500">
                                {asg.assignedToRole} • By {asg.assignedByEmail} ({new Date(asg.assignedAt).toLocaleString()})
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Status Transition History */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Status History ({selectedIssue.statusHistory.length})
                      </h4>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {selectedIssue.statusHistory.map((sh) => (
                          <div
                            key={sh.id}
                            className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[11px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-emerald-400">
                                {sh.previousStatus} → {sh.newStatus}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(sh.timestamp).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-slate-300">{sh.justification}</div>
                            <div className="text-[10px] text-slate-500">
                              {sh.actorEmail} ({sh.actorRole})
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Public-Facing Updates vs Private Internal Remarks */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Public Updates */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">Public-Facing Updates</h4>
                        <span className="text-[10px] text-emerald-400 font-semibold">Visible to Citizen</span>
                      </div>
                      <div className="space-y-2 max-h-40 overflow-y-auto">
                        {selectedIssue.publicUpdates.map((upd) => (
                          <div
                            key={upd.id}
                            className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[11px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-cyan-300">{upd.status}</span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(upd.timestamp).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-slate-300">{upd.message}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Private Internal Remarks */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">Internal Review Remarks</h4>
                        <span className="text-[10px] text-amber-400 font-semibold">Private (Hidden from Citizen)</span>
                      </div>

                      <form onSubmit={handleAddInternalRemark} className="flex gap-2">
                        <input
                          type="text"
                          value={internalRemarkInput}
                          onChange={(e) => setInternalRemarkInput(e.target.value)}
                          placeholder="Add internal supervisor note..."
                          className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                        />
                        <Button variant="outline" size="sm" type="submit" className="font-semibold">
                          Add
                        </Button>
                      </form>

                      <div className="space-y-1.5 max-h-32 overflow-y-auto">
                        {selectedIssue.internalReviewRemarks.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic">No internal remarks added yet.</p>
                        ) : (
                          selectedIssue.internalReviewRemarks.map((rem, idx) => (
                            <div
                              key={idx}
                              className="p-2 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-300"
                            >
                              {rem}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Complete Audit History */}
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                        <History size={14} className="text-cyan-400" />
                        <span>Traceable Audit History</span>
                      </h4>
                      <span className="text-[10px] text-slate-500">{selectedIssue.auditHistory.length} Events</span>
                    </div>

                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {selectedIssue.auditHistory.map((aud) => (
                        <div
                          key={aud.id}
                          className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-cyan-400">{aud.actionType}</span>
                            <span className="text-[10px] text-slate-500">
                              {new Date(aud.timestamp).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-slate-300">{aud.reason}</div>
                          <div className="text-[10px] text-slate-500">
                            Actor: {aud.actorEmail} ({aud.actorRole})
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STATUS TRANSITION MODAL */}
          {transitionModalOpen && selectedIssue && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Transition Issue Status</h3>
                  <button
                    type="button"
                    onClick={() => setTransitionModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleExecuteTransition} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">
                      Allowed Next Status (Current: {selectedIssue.currentStatus}) *
                    </label>
                    <select
                      value={targetStatus}
                      onChange={(e) => setTargetStatus(e.target.value as CivicIssueStatus)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                    >
                      {validNextStatuses.map((sKey) => (
                        <option key={sKey} value={sKey}>
                          {CIVIC_ISSUE_STATUS_INFO[sKey].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Mandatory Justification *</label>
                    <textarea
                      value={transitionJustification}
                      onChange={(e) => setTransitionJustification(e.target.value)}
                      placeholder="Operational justification for changing status (required for audit)..."
                      rows={3}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Public Update Message (Optional)</label>
                    <input
                      type="text"
                      value={publicMessageInput}
                      onChange={(e) => setPublicMessageInput(e.target.value)}
                      placeholder="Sanitized update visible on citizen tracker..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setTransitionModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="font-bold">
                      Confirm Transition
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ASSIGNMENT MODAL */}
          {assignModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Assign Issue to Municipal Staff</h3>
                  <button
                    type="button"
                    onClick={() => setAssignModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleExecuteAssignment} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Select Ward Officer or Sanitary Inspector *</label>
                    <select
                      value={targetStaffEmail}
                      onChange={(e) => setTargetStaffEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                    >
                      {eligibleStaff.map((st) => (
                        <option key={st.userId} value={st.email}>
                          {st.displayName} ({st.role} • Wards [{st.assignedWardNumbers.join(', ')}])
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Assignment Instructions *</label>
                    <textarea
                      value={assignmentInstructions}
                      onChange={(e) => setAssignmentInstructions(e.target.value)}
                      placeholder="Specific instructions for inspection or collection dispatch..."
                      rows={3}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setAssignModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="font-bold">
                      Confirm Assignment
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* PRIORITY MODAL */}
          {priorityModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Change Issue Priority</h3>
                  <button
                    type="button"
                    onClick={() => setPriorityModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleExecutePriorityChange} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">New Priority Rating *</label>
                    <select
                      value={targetPriority}
                      onChange={(e) => setTargetPriority(e.target.value as CivicIssuePriority)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Mandatory Justification *</label>
                    <textarea
                      value={priorityJustification}
                      onChange={(e) => setPriorityJustification(e.target.value)}
                      placeholder="Why is this priority adjustment necessary..."
                      rows={3}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setPriorityModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="font-bold">
                      Save Priority
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* DUPLICATE MODAL */}
          {duplicateModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Link as Duplicate Issue</h3>
                  <button
                    type="button"
                    onClick={() => setDuplicateModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleExecuteDuplicate} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Primary Issue Reference ID *</label>
                    <input
                      type="text"
                      value={primaryIssueIdInput}
                      onChange={(e) => setPrimaryIssueIdInput(e.target.value)}
                      placeholder="e.g. iss-dewas-001"
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Mandatory Justification *</label>
                    <textarea
                      value={duplicateReasonInput}
                      onChange={(e) => setDuplicateReasonInput(e.target.value)}
                      placeholder="Explain why this report duplicates the primary issue..."
                      rows={3}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setDuplicateModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="font-bold">
                      Link as Duplicate
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* LINK INSPECTION MODAL */}
          {linkInspectionModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Link Stage 3C Field Inspection</h3>
                  <button
                    type="button"
                    onClick={() => setLinkInspectionModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={handleExecuteLinkInspection} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Select Accessible Stage 3C Inspection *</label>
                    {accessibleInspections.length > 0 ? (
                      <select
                        value={inspectionIdToLink}
                        onChange={(e) => setInspectionIdToLink(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                      >
                        {accessibleInspections.map((insp) => (
                          <option key={insp.inspectionId} value={insp.inspectionId}>
                            {insp.inspectionId} — Ward {insp.wardNumber} ({insp.category} • {insp.reviewStatus})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={inspectionIdToLink}
                        onChange={(e) => setInspectionIdToLink(e.target.value)}
                        placeholder="e.g. insp-dewas-2024-002"
                        required
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                      />
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Inspection Summary Note (Optional)</label>
                    <textarea
                      value={inspectionSummaryInput}
                      onChange={(e) => setInspectionSummaryInput(e.target.value)}
                      placeholder="Summary of how field inspection relates to this issue..."
                      rows={3}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => setLinkInspectionModalOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="primary" size="sm" type="submit" className="font-bold">
                      Link Inspection
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
