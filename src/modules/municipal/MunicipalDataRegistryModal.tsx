/**
 * Phase 9 Stage 3A: Dewas Municipal Data Registry & Ingestion Interface.
 * Product Owner Administrative Control Panel.
 *
 * Scope: Dewas Municipal Corporation, Madhya Pradesh, India.
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Building2,
  Database,
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  Filter,
  Download,
  ExternalLink,
  History,
  ShieldCheck,
  Calendar,
  Layers,
  MapPin,
  RefreshCw,
  Plus,
  Edit3,
  X,
  FileSpreadsheet,
  AlertCircle,
  HelpCircle,
  ArrowRight,
  Info,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  RegisteredDataset,
  MunicipalDataCategory,
  DataClassification,
  MunicipalVerificationStatus,
  IngestionPreview,
  MunicipalRole,
  MUNICIPAL_CATEGORY_LABELS,
  MUNICIPAL_CATEGORY_DESCRIPTIONS,
  DATA_CLASSIFICATION_INFO,
  MUNICIPAL_ROLE_LABELS,
} from '../../core/types/municipal';
import {
  municipalApiClient,
  MunicipalApiError,
} from '../../core/services/MunicipalApiClient';
import { CATEGORY_SCHEMAS } from './municipalSchemas';
import {
  parseAndValidateCsv,
  generateCsvString,
  generateCategoryTemplateCsv,
} from './CsvDataParser';
import { Button } from '../../ui/components/Button';

interface MunicipalDataRegistryModalProps {
  user: FirebaseUser | null;
  onClose: () => void;
  onOpenIntelligence?: () => void;
  onOpenAdministration?: () => void;
  onOpenWardOperations?: () => void;
  onOpenCivicIssues?: () => void;
}

export const MunicipalDataRegistryModal: React.FC<MunicipalDataRegistryModalProps> = ({
  user,
  onClose,
  onOpenIntelligence,
  onOpenAdministration,
  onOpenWardOperations,
  onOpenCivicIssues,
}) => {
  const [datasets, setDatasets] = useState<RegisteredDataset[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'datasets' | 'ingestion' | 'audit_log'>('datasets');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [classificationFilter, setClassificationFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [accessError, setAccessError] = useState<{ status: number; message: string } | null>(null);
  const [verifiedRole, setVerifiedRole] = useState<MunicipalRole | null>(null);
  const [canManageDatasets, setCanManageDatasets] = useState<boolean>(false);
  const [persistenceNotice, setPersistenceNotice] = useState<string>('');

  // New Dataset Registration Modal state
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [newDatasetForm, setNewDatasetForm] = useState<{
    datasetName: string;
    category: MunicipalDataCategory;
    sourceOrganisation: string;
    sourceDocument: string;
    sourceUrl: string;
    geographicCoverage: string;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    measurementUnit: string;
    dataClassification: DataClassification;
    notes: string;
  }>({
    datasetName: '',
    category: 'MUNICIPAL_WARD_DIRECTORY',
    sourceOrganisation: 'Dewas Municipal Corporation (DMC)',
    sourceDocument: '',
    sourceUrl: 'https://dmcward.info/',
    geographicCoverage: 'Dewas Municipal Corporation (45 Wards), Madhya Pradesh, India',
    reportingPeriodStart: new Date().toISOString().split('T')[0],
    reportingPeriodEnd: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split('T')[0],
    measurementUnit: 'Administrative Wards',
    dataClassification: 'VERIFIED_OFFICIAL',
    notes: '',
  });

  // Edit Metadata Modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState<{
    datasetName: string;
    sourceOrganisation: string;
    sourceDocument: string;
    sourceUrl: string;
    geographicCoverage: string;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    measurementUnit: string;
    dataClassification: DataClassification;
    notes: string;
  }>({
    datasetName: '',
    sourceOrganisation: '',
    sourceDocument: '',
    sourceUrl: '',
    geographicCoverage: '',
    reportingPeriodStart: '',
    reportingPeriodEnd: '',
    measurementUnit: '',
    dataClassification: 'VERIFIED_OFFICIAL',
    notes: '',
  });

  // Ingestion & Upload state
  const [targetDatasetIdForUpload, setTargetDatasetIdForUpload] = useState<string>('');
  const [rawCsvInput, setRawCsvInput] = useState<string>('');
  const [uploadFileName, setUploadFileName] = useState<string>('');
  const [previewData, setPreviewData] = useState<IngestionPreview | null>(null);
  const [importNotes, setImportNotes] = useState<string>('');
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const reloadDatasets = async () => {
    setLoading(true);
    setAccessError(null);
    try {
      const response = await municipalApiClient.listDatasets(user);
      setDatasets(response.datasets);
      setVerifiedRole(response.userRole);
      setCanManageDatasets(response.canManageDatasets);
      setPersistenceNotice(response.persistenceNotice || '');
      if (response.datasets.length > 0) {
        setSelectedDatasetId((prev) =>
          prev && response.datasets.some((d) => d.datasetId === prev)
            ? prev
            : response.datasets[0].datasetId
        );
      }
    } catch (err: any) {
      if (err instanceof MunicipalApiError && (err.isUnauthorized || err.isForbidden)) {
        setAccessError({ status: err.status, message: err.message });
      } else {
        setNotification({
          type: 'error',
          message: err?.message || 'Failed to load municipal datasets from server.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadDatasets();
  }, [user]);

  const selectedDataset = datasets.find((d) => d.datasetId === selectedDatasetId) || null;

  // Handle register dataset submit via authenticated server API
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDatasets) {
      setNotification({ type: 'error', message: 'Forbidden: Your role does not have dataset management permission.' });
      return;
    }

    setSubmitting(true);
    try {
      const { dataset: created } = await municipalApiClient.registerDataset({ ...newDatasetForm }, user);
      setNotification({
        type: 'success',
        message: `Dataset "${created.datasetName}" registered and saved on server.`,
      });
      setIsRegisterModalOpen(false);
      await reloadDatasets();
      setSelectedDatasetId(created.datasetId);
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.message || 'Failed to register dataset on server.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Metadata
  const openEditModal = () => {
    if (!selectedDataset) return;
    setEditForm({
      datasetName: selectedDataset.datasetName,
      sourceOrganisation: selectedDataset.sourceOrganisation,
      sourceDocument: selectedDataset.sourceDocument,
      sourceUrl: selectedDataset.sourceUrl,
      geographicCoverage: selectedDataset.geographicCoverage,
      reportingPeriodStart: selectedDataset.reportingPeriodStart,
      reportingPeriodEnd: selectedDataset.reportingPeriodEnd,
      measurementUnit: selectedDataset.measurementUnit,
      dataClassification: selectedDataset.dataClassification,
      notes: selectedDataset.notes,
    });
    setIsEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDataset || !canManageDatasets) return;

    setSubmitting(true);
    try {
      const { dataset: updated } = await municipalApiClient.updateDatasetMetadata(
        selectedDataset.datasetId,
        editForm,
        user
      );
      setNotification({
        type: 'success',
        message: `Metadata for "${updated.datasetName}" updated on server.`,
      });
      setIsEditModalOpen(false);
      await reloadDatasets();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.message || 'Failed to update metadata on server.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Update Status via server API
  const handleStatusChange = async (newStatus: MunicipalVerificationStatus) => {
    if (!selectedDataset || !canManageDatasets) return;
    setSubmitting(true);
    try {
      await municipalApiClient.updateDatasetStatus(
        selectedDataset.datasetId,
        newStatus,
        `Status set to ${newStatus} via authenticated Data Registry review.`,
        user
      );
      setNotification({
        type: 'success',
        message: `Dataset status set to ${newStatus} on server.`,
      });
      await reloadDatasets();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.message || 'Failed to update status on server.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // File Upload & CSV Parsing (client-side instant preview; server re-validates on commit)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setRawCsvInput(content);
      const targetDs = datasets.find((d) => d.datasetId === targetDatasetIdForUpload);
      const cat = targetDs ? targetDs.category : 'MUNICIPAL_WARD_DIRECTORY';
      const preview = parseAndValidateCsv(content, cat, file.name, file.size);
      setPreviewData(preview);
    };
    reader.readAsText(file);
  };

  const handleCsvTextInputChange = (text: string) => {
    setRawCsvInput(text);
    if (!text.trim()) {
      setPreviewData(null);
      return;
    }
    const targetDs = datasets.find((d) => d.datasetId === targetDatasetIdForUpload);
    const cat = targetDs ? targetDs.category : 'MUNICIPAL_WARD_DIRECTORY';
    const preview = parseAndValidateCsv(text, cat, uploadFileName || 'pasted_records.csv', text.length);
    setPreviewData(preview);
  };

  // Switch upload target
  const handleTargetDatasetSelect = (dsId: string) => {
    setTargetDatasetIdForUpload(dsId);
    if (rawCsvInput.trim()) {
      const targetDs = datasets.find((d) => d.datasetId === dsId);
      const cat = targetDs ? targetDs.category : 'MUNICIPAL_WARD_DIRECTORY';
      const preview = parseAndValidateCsv(rawCsvInput, cat, uploadFileName || 'dataset.csv', rawCsvInput.length);
      setPreviewData(preview);
    }
  };

  // Commit Import via server-side CSV validation & persistence
  const handleApproveImport = async () => {
    if (!canManageDatasets || !previewData || !targetDatasetIdForUpload) return;
    if (!previewData.canImport) {
      setNotification({
        type: 'error',
        message: 'Cannot import: Malformed dataset has fatal validation errors.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const { dataset: updated } = await municipalApiClient.importDatasetCsv(
        targetDatasetIdForUpload,
        {
          csvText: rawCsvInput,
          fileName: uploadFileName || 'uploaded_records.csv',
          notes: importNotes || `Ingested ${previewData.allParsedRows.length} rows via ${uploadFileName || 'CSV pipeline'}.`,
        },
        user
      );

      setNotification({
        type: 'success',
        message: `Server validated and imported ${updated.recordsCount} records into "${updated.datasetName}".`,
      });

      // Clear ingestion staging
      setRawCsvInput('');
      setPreviewData(null);
      setUploadFileName('');
      setImportNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      await reloadDatasets();
      setSelectedDatasetId(targetDatasetIdForUpload);
      setActiveTab('datasets');
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.message || 'Server import failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Export current records as CSV
  const handleExportCsv = (dataset: RegisteredDataset) => {
    if (!dataset.records || dataset.records.length === 0) {
      setNotification({
        type: 'warning',
        message: 'No records available to export.',
      });
      return;
    }
    const csvContent = generateCsvString(dataset.records);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${dataset.datasetId}_records.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Download Category Template CSV
  const handleDownloadTemplate = (category: MunicipalDataCategory) => {
    const csvContent = generateCategoryTemplateCsv(category);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `TEMPLATE_${category}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Reset to Dewas Pilot Seed (Platform Owner only)
  const handleResetSeed = async () => {
    if (verifiedRole !== 'PLATFORM_OWNER') return;
    if (confirm('Reset municipal registry on server to the official initial Dewas Pilot baseline? All manual changes will revert.')) {
      setSubmitting(true);
      try {
        await municipalApiClient.resetDatasetsToBaseline(user);
        await reloadDatasets();
        setNotification({
          type: 'success',
          message: 'Municipal registry reset on server to official Dewas pilot seed sources.',
        });
      } catch (err: any) {
        setNotification({
          type: 'error',
          message: err?.message || 'Failed to reset dataset baseline.',
        });
      } finally {
        setSubmitting(false);
      }
    }
  };

  // Filter datasets
  const filteredDatasets = datasets.filter((d) => {
    const matchesSearch =
      searchQuery === '' ||
      d.datasetName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.sourceOrganisation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.sourceDocument.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.notes.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory = categoryFilter === 'ALL' || d.category === categoryFilter;
    const matchesClassification = classificationFilter === 'ALL' || d.dataClassification === classificationFilter;
    const matchesStatus = statusFilter === 'ALL' || d.verificationStatus === statusFilter;

    return matchesSearch && matchesCategory && matchesClassification && matchesStatus;
  });

  // Calculate high-level stats
  const totalDatasets = datasets.length;
  const totalRecords = datasets.reduce((acc, d) => acc + (d.recordsCount || 0), 0);
  const verifiedCount = datasets.filter((d) => d.verificationStatus === 'VERIFIED').length;
  const pendingCount = datasets.filter((d) => d.verificationStatus === 'PENDING_REVIEW').length;

  if (accessError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex items-center justify-center mx-auto text-amber-400">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-lg font-bold text-white">
            {accessError.status === 401 ? 'Sign-In Required' : 'Municipal Access Restricted'}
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
              <Building2 size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-white">Dewas Municipal Data Registry</h1>
                {verifiedRole && (
                  <span className="text-[10px] font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded-full">
                    Verified Role: {MUNICIPAL_ROLE_LABELS[verifiedRole]?.label || verifiedRole}
                  </span>
                )}
                <span className="text-[10px] font-medium bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                  SWM Rules 2026
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Dewas Municipal Corporation, Madhya Pradesh, India • 45 Administrative Wards
                {persistenceNotice ? ` • ${persistenceNotice}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {onOpenIntelligence && (
              <button
                type="button"
                onClick={onOpenIntelligence}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-950/80 border border-emerald-700/60 text-emerald-300 hover:bg-emerald-900/80 text-xs font-semibold transition-colors"
              >
                Intelligence
              </button>
            )}
            {onOpenAdministration && (
              <button
                type="button"
                onClick={onOpenAdministration}
                className="px-2.5 py-1.5 rounded-xl bg-teal-950/80 border border-teal-700/60 text-teal-300 hover:bg-teal-900/80 text-xs font-semibold transition-colors"
              >
                Admin &amp; Wards
              </button>
            )}
            {onOpenWardOperations && (
              <button
                type="button"
                onClick={onOpenWardOperations}
                className="px-2.5 py-1.5 rounded-xl bg-cyan-950/80 border border-cyan-700/60 text-cyan-300 hover:bg-cyan-900/80 text-xs font-semibold transition-colors"
              >
                Ward Ops
              </button>
            )}
            {onOpenCivicIssues && (
              <button
                type="button"
                onClick={onOpenCivicIssues}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 hover:bg-indigo-900/80 text-xs font-semibold transition-colors"
              >
                Civic Issues
              </button>
            )}
            <button
              type="button"
              onClick={reloadDatasets}
              disabled={loading || submitting}
              title="Refresh datasets from server"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            {verifiedRole === 'PLATFORM_OWNER' && (
              <button
                type="button"
                onClick={handleResetSeed}
                disabled={submitting}
                title="Reset to official Dewas Pilot baseline"
                className="px-2.5 py-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                <span className="hidden sm:inline">Reset Baseline</span>
              </button>
            )}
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

        {/* Pilot Geographic & Authority Notification Banner */}
        <div className="px-6 py-2.5 bg-slate-900/40 border-b border-slate-800/80 flex flex-wrap items-center justify-between text-xs text-slate-300 gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <MapPin size={14} className="text-emerald-400 shrink-0" />
            <span className="font-medium text-slate-200">Official Pilot Scope:</span>
            <span className="text-slate-400">
              Dewas Municipal Corporation (Pilot Demo — Server-Enforced RBAC)
              {!canManageDatasets && ' • Read-Only Access'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <a
              href="https://dmcward.info/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2"
            >
              <span>dmcward.info</span>
              <ExternalLink size={10} />
            </a>
            <span>•</span>
            <a
              href="https://dewas.nic.in/en/local-bodies-administration/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-emerald-400 flex items-center gap-1 underline underline-offset-2"
            >
              <span>dewas.nic.in</span>
              <ExternalLink size={10} />
            </a>
            <span>•</span>
            <a
              href="https://mppcb.mp.gov.in/proc/Tech/DEP%20Dewas.pdf"
              target="_blank"
              rel="noreferrer"
              className="hover:text-amber-400 flex items-center gap-1 underline underline-offset-2"
            >
              <span>MPPCB DEP (2021 Historical)</span>
              <ExternalLink size={10} />
            </a>
          </div>
        </div>

        {/* Global Alert Notification */}
        {notification && (
          <div
            className={`px-6 py-2.5 text-xs flex items-center justify-between border-b ${
              notification.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-800 text-emerald-200'
                : notification.type === 'error'
                ? 'bg-red-950/70 border-red-800 text-red-200'
                : 'bg-amber-950/70 border-amber-800 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {notification.type === 'success' ? (
                <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle size={15} className="shrink-0 text-amber-400" />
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

        {/* Tab Navigation & Statistics Ribbon */}
        <div className="px-6 py-3 bg-slate-900/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('datasets')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'datasets'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Database size={14} />
              <span>Registered Datasets ({totalDatasets})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ingestion');
                if (!targetDatasetIdForUpload && datasets.length > 0) {
                  setTargetDatasetIdForUpload(datasets[0].datasetId);
                }
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                activeTab === 'ingestion'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Upload size={14} />
              <span>CSV & Data Ingestion Pipeline</span>
            </button>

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
              <span>Import & Update History</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5 text-slate-400">
                <Layers size={13} className="text-slate-500" />
                <span>Total Records:</span>
                <span className="font-semibold text-white">{totalRecords.toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-400">
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span>Verified:</span>
                <span className="font-semibold text-emerald-300">{verifiedCount}</span>
              </div>
              {pendingCount > 0 && (
                <div className="flex items-center gap-1.5 text-slate-400">
                  <AlertTriangle size={13} className="text-amber-400" />
                  <span>Pending:</span>
                  <span className="font-semibold text-amber-300">{pendingCount}</span>
                </div>
              )}
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsRegisterModalOpen(true)}
              className="flex items-center gap-1.5 text-xs font-semibold py-1.5"
            >
              <Plus size={14} />
              <span>Register Dataset</span>
            </Button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: DATASETS REGISTRY BROWSER */}
          {activeTab === 'datasets' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Filter and Dataset List (5 cols) */}
              <div className="lg:col-span-5 space-y-3">
                {/* Search and Filters */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
                    <input
                      type="text"
                      placeholder="Search datasets, sources, documents..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                        Category
                      </label>
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="ALL">All Categories (10)</option>
                        {Object.entries(MUNICIPAL_CATEGORY_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">
                        Classification
                      </label>
                      <select
                        value={classificationFilter}
                        onChange={(e) => setClassificationFilter(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="ALL">All Classifications</option>
                        {Object.entries(DATA_CLASSIFICATION_INFO).map(([key, info]) => (
                          <option key={key} value={key}>
                            {info.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Dataset Cards List */}
                <div className="space-y-2 max-h-[58vh] overflow-y-auto pr-1">
                  {filteredDatasets.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800 text-slate-400 text-xs">
                      No matching registered datasets found.
                    </div>
                  ) : (
                    filteredDatasets.map((ds) => {
                      const isSelected = ds.datasetId === selectedDatasetId;
                      const classInfo = DATA_CLASSIFICATION_INFO[ds.dataClassification];

                      return (
                        <div
                          key={ds.datasetId}
                          onClick={() => setSelectedDatasetId(ds.datasetId)}
                          className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-slate-900 border-emerald-500/80 shadow-md ring-1 ring-emerald-500/30'
                              : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] font-semibold text-emerald-400">
                              {MUNICIPAL_CATEGORY_LABELS[ds.category] || ds.category}
                            </span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase ${classInfo.badgeColor}`}
                            >
                              {classInfo.label}
                            </span>
                          </div>

                          <h3 className="text-xs font-bold text-white mt-1 line-clamp-1">{ds.datasetName}</h3>

                          <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                            {ds.sourceOrganisation}
                          </p>

                          <div className="flex items-center justify-between text-[10px] text-slate-500 mt-2.5 pt-2 border-t border-slate-800/60">
                            <span className="flex items-center gap-1">
                              <Calendar size={11} />
                              <span>{ds.reportingPeriodStart} to {ds.reportingPeriodEnd}</span>
                            </span>
                            <span className="font-semibold text-slate-300">
                              {ds.recordsCount} records
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Dataset Detail Inspector (7 cols) */}
              <div className="lg:col-span-7 bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-5">
                {selectedDataset ? (
                  <>
                    {/* Header with Classification Banner */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                              DATA_CLASSIFICATION_INFO[selectedDataset.dataClassification].badgeColor
                            }`}
                          >
                            {DATA_CLASSIFICATION_INFO[selectedDataset.dataClassification].label}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                              selectedDataset.verificationStatus === 'VERIFIED'
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                : selectedDataset.verificationStatus === 'REJECTED'
                                ? 'bg-red-950 text-red-300 border-red-800'
                                : 'bg-amber-950 text-amber-300 border-amber-800'
                            }`}
                          >
                            Status: {selectedDataset.verificationStatus}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={openEditModal}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 transition-colors"
                          >
                            <Edit3 size={12} />
                            <span>Edit Metadata</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExportCsv(selectedDataset)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 transition-colors"
                          >
                            <Download size={12} />
                            <span>Export CSV</span>
                          </button>
                        </div>
                      </div>

                      <h2 className="text-base font-bold text-white">{selectedDataset.datasetName}</h2>

                      {/* Historical Disclaimer Warning if applicable */}
                      {selectedDataset.dataClassification === 'HISTORICAL_OFFICIAL' && (
                        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2">
                          <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                          <div>
                            <span className="font-bold">Historical Baseline Notice: </span>
                            This dataset is sourced from historical official filings (e.g. 2021 District Environment Plan).
                            Its measurements reflect calendar year 2021 baseline figures and must not be represented as current live data.
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Category</span>
                        <span className="text-slate-200 font-semibold">
                          {MUNICIPAL_CATEGORY_LABELS[selectedDataset.category]}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Dataset ID</span>
                        <span className="text-slate-300 font-mono text-[11px] truncate block">
                          {selectedDataset.datasetId}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Source Organisation</span>
                        <span className="text-slate-200">{selectedDataset.sourceOrganisation}</span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Source Document</span>
                        <span className="text-slate-200 font-mono text-[11px] truncate block">
                          {selectedDataset.sourceDocument || 'Direct Portal Publish'}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Official Source URL</span>
                        {selectedDataset.sourceUrl ? (
                          <a
                            href={selectedDataset.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1 text-[11px] underline truncate"
                          >
                            <span className="truncate">{selectedDataset.sourceUrl}</span>
                            <ExternalLink size={10} className="shrink-0" />
                          </a>
                        ) : (
                          <span className="text-slate-500">None</span>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Geographic Coverage</span>
                        <span className="text-slate-200">{selectedDataset.geographicCoverage}</span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Reporting Period</span>
                        <span className="text-slate-200 font-mono text-[11px]">
                          {selectedDataset.reportingPeriodStart} → {selectedDataset.reportingPeriodEnd}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Measurement Unit</span>
                        <span className="text-emerald-400 font-medium">{selectedDataset.measurementUnit}</span>
                      </div>
                    </div>

                    {/* Notes Box */}
                    {selectedDataset.notes && (
                      <div className="p-3 rounded-xl bg-slate-950/40 border border-slate-800 text-xs space-y-1">
                        <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                          Dataset Notes & Provenance
                        </span>
                        <p className="text-slate-300 leading-relaxed whitespace-pre-wrap text-[11px]">
                          {selectedDataset.notes}
                        </p>
                      </div>
                    )}

                    {/* Verification Actions Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                      <div className="text-xs">
                        <span className="text-slate-400">Review Decision: </span>
                        <span className="font-bold text-white">{selectedDataset.verificationStatus}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {selectedDataset.verificationStatus !== 'VERIFIED' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleStatusChange('VERIFIED')}
                            className="text-xs font-semibold py-1 flex items-center gap-1"
                          >
                            <CheckCircle2 size={13} />
                            <span>Approve & Verify</span>
                          </Button>
                        )}
                        {selectedDataset.verificationStatus !== 'REJECTED' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleStatusChange('REJECTED')}
                            className="text-xs text-rose-300 border-rose-800/60 hover:bg-rose-950/40 py-1 flex items-center gap-1"
                          >
                            <XCircle size={13} />
                            <span>Reject</span>
                          </Button>
                        )}
                        {selectedDataset.verificationStatus !== 'ARCHIVED' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleStatusChange('ARCHIVED')}
                            className="text-xs text-slate-400 hover:text-white py-1"
                          >
                            Archive
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Ingested Records Preview Table */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                          <FileSpreadsheet size={14} className="text-emerald-400" />
                          <span>Ingested Records ({selectedDataset.recordsCount})</span>
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            setTargetDatasetIdForUpload(selectedDataset.datasetId);
                            setActiveTab('ingestion');
                          }}
                          className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
                        >
                          <Upload size={12} />
                          <span>Upload / Replace Records</span>
                        </button>
                      </div>

                      {selectedDataset.records && selectedDataset.records.length > 0 ? (
                        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 max-h-56">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-900/90 text-slate-400 text-[10px] uppercase tracking-wider sticky top-0 border-b border-slate-800">
                              <tr>
                                <th className="p-2.5 font-semibold text-slate-500">#</th>
                                {Object.keys(selectedDataset.records[0]).map((col) => (
                                  <th key={col} className="p-2.5 font-semibold text-slate-300">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] text-slate-300">
                              {selectedDataset.records.slice(0, 50).map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-slate-900/50">
                                  <td className="p-2 text-slate-600">{rIdx + 1}</td>
                                  {Object.keys(selectedDataset.records![0]).map((col) => (
                                    <td key={col} className="p-2 truncate max-w-[200px]">
                                      {row[col] !== null && row[col] !== undefined ? String(row[col]) : '—'}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {selectedDataset.records.length > 50 && (
                            <div className="p-2 text-center text-[10px] text-slate-500 bg-slate-900/60 border-t border-slate-800">
                              Showing first 50 of {selectedDataset.records.length} records. Download CSV for full record set.
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 space-y-2">
                          <p>No tabular records have been uploaded to this dataset yet.</p>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setTargetDatasetIdForUpload(selectedDataset.datasetId);
                              setActiveTab('ingestion');
                            }}
                            className="text-xs"
                          >
                            <Upload size={13} className="mr-1.5" />
                            <span>Ingest Records Now</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="p-12 text-center text-slate-500 text-xs">
                    Select a dataset from the left panel to inspect its metadata and records.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CSV & DATA INGESTION PIPELINE */}
          {activeTab === 'ingestion' && (
            <div className="space-y-6">
              {/* Step 1: Target Dataset & Category Template */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-emerald-950 text-emerald-400 border border-emerald-700/60 flex items-center justify-center text-xs font-bold">
                        1
                      </span>
                      <span>Select Target Dataset & Standard Schema</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Choose which registered dataset will receive the validated records
                    </p>
                  </div>

                  {targetDatasetIdForUpload && (
                    <div className="flex items-center gap-2">
                      {(() => {
                        const targetDs = datasets.find((d) => d.datasetId === targetDatasetIdForUpload);
                        if (!targetDs) return null;
                        return (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadTemplate(targetDs.category)}
                            className="text-xs flex items-center gap-1.5 font-medium border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/50"
                          >
                            <Download size={13} />
                            <span>Download {MUNICIPAL_CATEGORY_LABELS[targetDs.category]} CSV Template</span>
                          </Button>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Target Dataset to Update:
                    </label>
                    <select
                      value={targetDatasetIdForUpload}
                      onChange={(e) => handleTargetDatasetSelect(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {datasets.map((d) => (
                        <option key={d.datasetId} value={d.datasetId}>
                          {d.datasetName} ({MUNICIPAL_CATEGORY_LABELS[d.category]})
                        </option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const targetDs = datasets.find((d) => d.datasetId === targetDatasetIdForUpload);
                    const schema = targetDs ? CATEGORY_SCHEMAS[targetDs.category] : null;
                    if (!schema) return null;

                    return (
                      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] space-y-1">
                        <div className="text-emerald-400 font-semibold">
                          Expected Columns for {MUNICIPAL_CATEGORY_LABELS[schema.category]}:
                        </div>
                        <div className="text-slate-300 font-mono text-[10px] break-words">
                          <span className="text-amber-300 font-semibold">Required: </span>
                          {schema.requiredColumns.join(', ')}
                        </div>
                        {schema.optionalColumns && schema.optionalColumns.length > 0 && (
                          <div className="text-slate-400 font-mono text-[10px] break-words">
                            <span className="text-slate-500">Optional: </span>
                            {schema.optionalColumns.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Step 2: Upload or Paste CSV */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-emerald-950 text-emerald-400 border border-emerald-700/60 flex items-center justify-center text-xs font-bold">
                      2
                    </span>
                    <span>Upload CSV or Excel Export</span>
                  </h3>
                  {uploadFileName && (
                    <span className="text-xs text-slate-400 font-mono">
                      File: {uploadFileName} ({Math.round(rawCsvInput.length / 1024)} KB)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* File Upload Drop Zone */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-emerald-500 bg-slate-950/50 hover:bg-slate-950 flex flex-col items-center justify-center text-center cursor-pointer transition-all space-y-2"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,text/csv,text/plain"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <div className="w-12 h-12 rounded-2xl bg-emerald-950/80 border border-emerald-700/60 flex items-center justify-center text-emerald-400">
                      <Upload size={20} />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Click to Select CSV File</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Supports standard CSV files, UTF-8 encoded
                      </div>
                    </div>
                  </div>

                  {/* Or Paste Raw CSV Text */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-300 block">
                      Or Paste Comma-Separated Values (CSV):
                    </label>
                    <textarea
                      value={rawCsvInput}
                      onChange={(e) => handleCsvTextInputChange(e.target.value)}
                      placeholder="ward_number,ward_name,zone_number,sanitary_inspector_name&#10;1,Alkapuri,1,Rajesh Sharma"
                      rows={6}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Step 3: Ingestion Preview, Validation & Review */}
              {previewData && (
                <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-emerald-950 text-emerald-400 border border-emerald-700/60 flex items-center justify-center text-xs font-bold">
                        3
                      </span>
                      <span>Ingestion Preview & Validation Audit</span>
                    </h3>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!previewData.canImport}
                        onClick={handleApproveImport}
                        className={`text-xs font-semibold py-1.5 flex items-center gap-1.5 ${
                          !previewData.canImport ? 'opacity-50 cursor-not-allowed' : ''
                        }`}
                      >
                        <CheckCircle2 size={14} />
                        <span>Review & Approve Import</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPreviewData(null);
                          setRawCsvInput('');
                          setUploadFileName('');
                        }}
                        className="text-xs py-1.5"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>

                  {/* Validation Metrics Summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Total Rows</span>
                      <span className="text-base font-bold text-white">{previewData.totalRows}</span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Valid Rows</span>
                      <span className="text-base font-bold text-emerald-400">{previewData.validRowsCount}</span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Missing Values</span>
                      <span className={`text-base font-bold ${previewData.missingValuesCount > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                        {previewData.missingValuesCount}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Duplicate Rows</span>
                      <span className={`text-base font-bold ${previewData.duplicateRecordsCount > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                        {previewData.duplicateRecordsCount}
                      </span>
                    </div>
                  </div>

                  {/* Validation Issues / Fatal Errors Warning */}
                  {previewData.issues.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                        <AlertTriangle size={14} className="text-amber-400" />
                        <span>Detected Data Issues ({previewData.issues.length})</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 max-h-36 overflow-y-auto space-y-1.5 text-xs font-mono">
                        {previewData.issues.map((iss, iIdx) => (
                          <div
                            key={iIdx}
                            className={`flex items-start gap-2 ${
                              iss.severity === 'fatal' ? 'text-red-300' : 'text-amber-300'
                            }`}
                          >
                            <span
                              className={`text-[9px] uppercase px-1 rounded font-bold ${
                                iss.severity === 'fatal' ? 'bg-red-950 text-red-400' : 'bg-amber-950 text-amber-400'
                              }`}
                            >
                              {iss.severity}
                            </span>
                            <span>
                              Row {iss.row}
                              {iss.column ? ` [col: ${iss.column}]` : ''}: {iss.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Import Notes / Reason */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-300 block">
                      Import Notes & Source Reference:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Q3 2024 updated waste generation figures from DMC Municipal Engineer"
                      value={importNotes}
                      onChange={(e) => setImportNotes(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Preview Table of Rows */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-300">
                      Sample Data Rows (Showing first {previewData.previewRows.length} rows):
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 max-h-52">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider sticky top-0 border-b border-slate-800">
                          <tr>
                            <th className="p-2 text-slate-500">#</th>
                            {previewData.headers.map((h) => (
                              <th key={h} className="p-2 font-semibold text-slate-300">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] text-slate-300">
                          {previewData.previewRows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-900/50">
                              <td className="p-2 text-slate-600">{rIdx + 1}</td>
                              {previewData.headers.map((h) => (
                                <td key={h} className="p-2 truncate max-w-[200px]">
                                  {row[h] !== null && row[h] !== undefined ? String(row[h]) : '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: AUDIT & IMPORT HISTORY */}
          {activeTab === 'audit_log' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <History size={16} className="text-emerald-400" />
                    <span>Municipal Dataset Import & Update History</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Immutable administrative audit trail of registrations, record uploads, and status changes.
                  </p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const dataStr = JSON.stringify(datasets, null, 2);
                    const blob = new Blob([dataStr], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.setAttribute('download', `dewas_municipal_registry_backup_${Date.now()}.json`);
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Export Registry Backup (JSON)</span>
                </Button>
              </div>

              {/* History Timeline */}
              <div className="space-y-3">
                {(() => {
                  const allAudits = datasets
                    .flatMap((d) =>
                      (d.importHistory || []).map((audit) => ({
                        ...audit,
                        datasetName: d.datasetName,
                        datasetId: d.datasetId,
                        category: d.category,
                      }))
                    )
                    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

                  if (allAudits.length === 0) {
                    return (
                      <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400">
                        No audit history recorded yet.
                      </div>
                    );
                  }

                  return allAudits.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                              item.action === 'APPROVED' || item.action === 'REGISTERED'
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                : item.action === 'REJECTED'
                                ? 'bg-red-950 text-red-300 border-red-800'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {item.action}
                          </span>
                          <span className="font-bold text-white">{item.datasetName}</span>
                          <span className="text-[10px] text-slate-500 font-mono">({item.category})</span>
                        </div>

                        <div className="text-[11px] text-slate-400 flex items-center gap-1 font-mono">
                          <Calendar size={12} />
                          <span>{new Date(item.timestamp).toLocaleString()}</span>
                        </div>
                      </div>

                      <p className="text-slate-300 text-[11px] leading-relaxed">{item.details}</p>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-800/60 font-mono">
                        <span>Actor: {item.actorEmail}</span>
                        {item.recordsCount !== undefined && <span>Records: {item.recordsCount}</span>}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          )}
        </div>

        {/* REGISTER NEW DATASET MODAL */}
        {isRegisterModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Database size={18} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Register New Municipal Dataset</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleRegisterSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Dataset Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dewas Ward Wise Waste Generation 2024"
                    value={newDatasetForm.datasetName}
                    onChange={(e) =>
                      setNewDatasetForm({ ...newDatasetForm, datasetName: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Data Category *
                    </label>
                    <select
                      value={newDatasetForm.category}
                      onChange={(e) =>
                        setNewDatasetForm({
                          ...newDatasetForm,
                          category: e.target.value as MunicipalDataCategory,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(MUNICIPAL_CATEGORY_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Data Classification *
                    </label>
                    <select
                      value={newDatasetForm.dataClassification}
                      onChange={(e) =>
                        setNewDatasetForm({
                          ...newDatasetForm,
                          dataClassification: e.target.value as DataClassification,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(DATA_CLASSIFICATION_INFO).map(([key, info]) => (
                        <option key={key} value={key}>
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source Organisation *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dewas Municipal Corporation (DMC)"
                      value={newDatasetForm.sourceOrganisation}
                      onChange={(e) =>
                        setNewDatasetForm({ ...newDatasetForm, sourceOrganisation: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source Document
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. DMC Sanitation Beat Order No 412"
                      value={newDatasetForm.sourceDocument}
                      onChange={(e) =>
                        setNewDatasetForm({ ...newDatasetForm, sourceDocument: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source URL
                    </label>
                    <input
                      type="url"
                      placeholder="https://dmcward.info/"
                      value={newDatasetForm.sourceUrl}
                      onChange={(e) =>
                        setNewDatasetForm({ ...newDatasetForm, sourceUrl: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Measurement Unit *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Tonnes per Day (TPD), Households, %"
                      value={newDatasetForm.measurementUnit}
                      onChange={(e) =>
                        setNewDatasetForm({ ...newDatasetForm, measurementUnit: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Reporting Period Start *
                    </label>
                    <input
                      type="date"
                      required
                      value={newDatasetForm.reportingPeriodStart}
                      onChange={(e) =>
                        setNewDatasetForm({
                          ...newDatasetForm,
                          reportingPeriodStart: e.target.value,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Reporting Period End *
                    </label>
                    <input
                      type="date"
                      required
                      value={newDatasetForm.reportingPeriodEnd}
                      onChange={(e) =>
                        setNewDatasetForm({
                          ...newDatasetForm,
                          reportingPeriodEnd: e.target.value,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Geographic Coverage *
                  </label>
                  <input
                    type="text"
                    required
                    value={newDatasetForm.geographicCoverage}
                    onChange={(e) =>
                      setNewDatasetForm({
                        ...newDatasetForm,
                        geographicCoverage: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Dataset Notes & Context
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Provide context, methodology notes, or statutory references..."
                    value={newDatasetForm.notes}
                    onChange={(e) =>
                      setNewDatasetForm({ ...newDatasetForm, notes: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsRegisterModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Register Dataset
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT DATASET METADATA MODAL */}
        {isEditModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Edit3 size={18} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Edit Dataset Metadata</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Dataset Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.datasetName}
                    onChange={(e) => setEditForm({ ...editForm, datasetName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Data Classification *
                    </label>
                    <select
                      value={editForm.dataClassification}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          dataClassification: e.target.value as DataClassification,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(DATA_CLASSIFICATION_INFO).map(([key, info]) => (
                        <option key={key} value={key}>
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Measurement Unit *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.measurementUnit}
                      onChange={(e) =>
                        setEditForm({ ...editForm, measurementUnit: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source Organisation *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.sourceOrganisation}
                      onChange={(e) =>
                        setEditForm({ ...editForm, sourceOrganisation: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source Document
                    </label>
                    <input
                      type="text"
                      value={editForm.sourceDocument}
                      onChange={(e) =>
                        setEditForm({ ...editForm, sourceDocument: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Source URL
                    </label>
                    <input
                      type="url"
                      value={editForm.sourceUrl}
                      onChange={(e) => setEditForm({ ...editForm, sourceUrl: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Geographic Coverage *
                    </label>
                    <input
                      type="text"
                      required
                      value={editForm.geographicCoverage}
                      onChange={(e) =>
                        setEditForm({ ...editForm, geographicCoverage: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Reporting Period Start *
                    </label>
                    <input
                      type="date"
                      required
                      value={editForm.reportingPeriodStart}
                      onChange={(e) =>
                        setEditForm({ ...editForm, reportingPeriodStart: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                      Reporting Period End *
                    </label>
                    <input
                      type="date"
                      required
                      value={editForm.reportingPeriodEnd}
                      onChange={(e) =>
                        setEditForm({ ...editForm, reportingPeriodEnd: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                    Notes & Regulatory Context
                  </label>
                  <textarea
                    rows={4}
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Save Metadata Changes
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
