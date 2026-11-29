/**
 * Stage 3D: Citizen Civic Waste Issue Reporting Interface.
 * Scope: Multi-Municipality Civic Waste Reporting (Initial Pilot: Dewas Municipal Corporation).
 * Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM 2026).
 *
 * Privacy-First Design:
 * - Zero mandatory PII (no mandatory name, email, phone, or identity document).
 * - Zero GPS auto-capture, zero IP geolocation inference, zero precise house address requirement.
 * - Voluntary municipality and ward selection loaded dynamically from the backend Ward Master.
 * - Validated photo upload (JPEG/PNG/WEBP, <= 2 MB) kept private from public URLs.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  X,
  FileText,
  MapPin,
  ShieldCheck,
  User,
  Upload,
  Copy,
  ChevronRight,
  Building2,
  Trash2,
  Info,
  RefreshCw,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  CivicIssueCategory,
  ReportingEntityType,
  CIVIC_ISSUE_CATEGORY_INFO,
  REPORTING_ENTITY_INFO,
  ALLOWED_EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_FILE_BYTES,
} from '../../../core/types/issues';
import { OperationalWasteCategory, OPERATIONAL_WASTE_CATEGORY_LABELS } from '../../../core/types/operations';
import {
  municipalApiClient,
  PublicMunicipalitySummary,
  PublicWardSummary,
} from '../../../core/services/MunicipalApiClient';
import { Button } from '../../../ui/components/Button';

interface CivicIssueReportModalProps {
  user?: FirebaseUser | null;
  initialMunicipalityId?: string;
  onClose: () => void;
  onOpenTracker?: (issueId: string, trackingToken: string) => void;
}

export const CivicIssueReportModal: React.FC<CivicIssueReportModalProps> = ({
  user,
  initialMunicipalityId,
  onClose,
  onOpenTracker,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dynamic Municipality & Ward Directory State
  const [municipalities, setMunicipalities] = useState<PublicMunicipalitySummary[]>([]);
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<string>(initialMunicipalityId || '');
  const [loadingMunicipalities, setLoadingMunicipalities] = useState<boolean>(true);
  const [wards, setWards] = useState<PublicWardSummary[]>([]);
  const [loadingWards, setLoadingWards] = useState<boolean>(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  // Form State
  const [category, setCategory] = useState<CivicIssueCategory>('MISSED_DOOR_TO_DOOR_COLLECTION');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [wasteCategory, setWasteCategory] = useState<OperationalWasteCategory>('wet');
  const [wardSelection, setWardSelection] = useState<string>('UNASSIGNED');
  const [locality, setLocality] = useState('');
  const [reportingEntityType, setReportingEntityType] = useState<ReportingEntityType>('CITIZEN_HOUSEHOLD');
  const [affectedEstablishmentName, setAffectedEstablishmentName] = useState('');
  const [observedDate, setObservedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [observedTime, setObservedTime] = useState(() => {
    const d = new Date();
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  });

  // Optional Contact Details
  const [wantsFollowUp, setWantsFollowUp] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [preferredMethod, setPreferredMethod] = useState<'EMAIL' | 'PHONE'>('EMAIL');

  // Optional Evidence (Photo upload + caption) & Additional Remarks
  const [evidenceFile, setEvidenceFile] = useState<{
    dataUri: string;
    mimeType: string;
    fileSizeBytes: number;
    fileName: string;
  } | null>(null);
  const [evidenceCaption, setEvidenceCaption] = useState('');
  const [citizenRemarks, setCitizenRemarks] = useState('');

  // Status & Success state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submissionSuccess, setSubmissionSuccess] = useState<{
    issueId: string;
    trackingToken: string;
    municipalityName: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const selectedMunicipality = municipalities.find((m) => m.municipalityId === selectedMunicipalityId) || null;

  const loadMunicipalities = useCallback(async () => {
    setLoadingMunicipalities(true);
    setDirectoryError(null);
    try {
      const data = await municipalApiClient.listPublicMunicipalities();
      setMunicipalities(data.municipalities);
      setSelectedMunicipalityId((prev) => {
        if (prev && data.municipalities.some((m) => m.municipalityId === prev)) {
          return prev;
        }
        if (initialMunicipalityId && data.municipalities.some((m) => m.municipalityId === initialMunicipalityId)) {
          return initialMunicipalityId;
        }
        return data.defaultMunicipalityId || data.municipalities[0]?.municipalityId || '';
      });
    } catch (err: any) {
      setDirectoryError(err?.message || 'Unable to load available municipalities from the server.');
    } finally {
      setLoadingMunicipalities(false);
    }
  }, [initialMunicipalityId]);

  const loadWardsForMunicipality = useCallback(async (municipalityId: string) => {
    if (!municipalityId) {
      setWards([]);
      return;
    }
    setLoadingWards(true);
    setDirectoryError(null);
    try {
      const data = await municipalApiClient.listPublicMunicipalityWards(municipalityId);
      setWards(data.wards);
    } catch (err: any) {
      setWards([]);
      setDirectoryError(err?.message || 'Unable to load wards for the selected municipality.');
    } finally {
      setLoadingWards(false);
    }
  }, []);

  useEffect(() => {
    loadMunicipalities();
  }, [loadMunicipalities]);

  useEffect(() => {
    if (!selectedMunicipalityId) return;
    // Always reset previously selected ward when switching municipality to prevent cross-municipality mismatch
    setWardSelection('UNASSIGNED');
    loadWardsForMunicipality(selectedMunicipalityId);
  }, [selectedMunicipalityId, loadWardsForMunicipality]);

  const handleMunicipalityChange = (nextMunicipalityId: string) => {
    setSelectedMunicipalityId(nextMunicipalityId);
    setWardSelection('UNASSIGNED');
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_EVIDENCE_MIME_TYPES.has(file.type)) {
      setErrorMessage('Unsupported file type. Please upload a JPEG, PNG, or WEBP photograph.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_EVIDENCE_FILE_BYTES) {
      setErrorMessage('File exceeds the 2 MB size limit. Please select a smaller photograph.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEvidenceFile({
          dataUri: reader.result,
          mimeType: file.type,
          fileSizeBytes: file.size,
          fileName: file.name,
        });
      }
    };
    reader.onerror = () => {
      setErrorMessage('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setEvidenceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage('Please provide a short issue title.');
      return;
    }
    if (!description.trim()) {
      setErrorMessage('Please provide description details about the observed waste issue.');
      return;
    }

    if (!selectedMunicipalityId) {
      setErrorMessage('Please select a municipality before submitting your report.');
      return;
    }

    setIsSubmitting(true);
    try {
      const parsedWard = wardSelection === 'UNASSIGNED' ? null : parseInt(wardSelection, 10);
      const observedAt = `${observedDate}T${observedTime}:00.000Z`;

      const hasEvidence = Boolean(evidenceFile || evidenceCaption.trim());
      const result = await municipalApiClient.submitCitizenIssue(
        {
          municipalityId: selectedMunicipalityId,
          category,
          title: title.trim(),
          description: description.trim(),
          wasteCategory,
          wardNumber: parsedWard,
          locality: locality.trim() || undefined,
          reportingEntityType,
          affectedEstablishmentName: affectedEstablishmentName.trim() || undefined,
          observedAt,
          contactInfo: wantsFollowUp
            ? {
                name: contactName.trim() || undefined,
                phone: contactPhone.trim() || undefined,
                email: contactEmail.trim() || undefined,
                followUpRequested: true,
                preferredMethod,
              }
            : undefined,
          supportingEvidence: hasEvidence
            ? {
                evidenceType: evidenceFile ? 'PHOTOGRAPHIC_EVIDENCE' : 'DOCUMENTED_OBSERVATION',
                fileUrlOrBase64: evidenceFile?.dataUri,
                mimeType: evidenceFile?.mimeType,
                fileSizeBytes: evidenceFile?.fileSizeBytes,
                caption: evidenceCaption.trim() || evidenceFile?.fileName,
              }
            : undefined,
          citizenRemarks: citizenRemarks.trim() || undefined,
          isSimulatedDemo: false, // Server enforces CITIZEN_REPORTED for citizen reports
        },
        user
      );

      const resolvedMunicipalityName =
        result.tracking.municipalityName || selectedMunicipality?.municipalityName || 'Selected Municipality';

      // Save optional receipt shortcut locally on this browser (authority record is persisted on server)
      try {
        const storedList = JSON.parse(localStorage.getItem('sortwise_my_reported_issues') || '[]');
        storedList.unshift({
          issueId: result.issueId,
          trackingToken: result.trackingToken,
          municipalityName: resolvedMunicipalityName,
          title: title.trim(),
          category,
          submittedAt: new Date().toISOString(),
        });
        localStorage.setItem('sortwise_my_reported_issues', JSON.stringify(storedList.slice(0, 20)));
      } catch (err) {
        console.warn('Could not store local receipt shortcut:', err);
      }

      setSubmissionSuccess({
        issueId: result.issueId,
        trackingToken: result.trackingToken,
        municipalityName: resolvedMunicipalityName,
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to submit report to server. Please review the form and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCredentials = () => {
    if (!submissionSuccess) return;
    const textToCopy = `Issue Reference: ${submissionSuccess.issueId}\nTracking Access Key: ${submissionSuccess.trackingToken}\nMunicipality: ${submissionSuccess.municipalityName}\nScope: Segregate Civic Waste Pilot (Competition Demonstration)`;
    navigator.clipboard.writeText(textToCopy);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto">
      <div className="bg-slate-950 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-700/60 flex items-center justify-center text-emerald-400 shrink-0">
              <FileText size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white">Report a Civic Waste Issue</h2>
                <span className="text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded-full">
                  {selectedMunicipality ? selectedMunicipality.municipalityName : 'SWM 2026 Pilot'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Solid-waste-focused civic reporting under SWM Rules 2026 (Competition Demonstration)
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
          {submissionSuccess ? (
            /* Submission Success View */
            <div className="space-y-6 text-center py-4">
              <div className="w-16 h-16 rounded-3xl bg-emerald-950/80 border border-emerald-600/70 flex items-center justify-center mx-auto text-emerald-400 shadow-lg">
                <CheckCircle2 size={32} />
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">Report Successfully Submitted</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Your report has been logged as <span className="text-blue-300 font-semibold">CITIZEN_REPORTED</span> for{' '}
                  <span className="text-emerald-300 font-semibold">{submissionSuccess.municipalityName}</span> in the pilot demonstration queue.
                  Save your Issue Reference and Private Tracking Key below to check status updates and submit resolution feedback.
                </p>
              </div>

              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 max-w-md mx-auto space-y-3 text-left">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Municipality</div>
                  <div className="text-xs font-semibold text-white">{submissionSuccess.municipalityName}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Issue Reference ID</div>
                  <div className="text-base font-mono font-bold text-emerald-400 select-all">{submissionSuccess.issueId}</div>
                </div>

                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Private Tracking Key</div>
                  <div className="text-xs font-mono text-cyan-300 select-all break-all">{submissionSuccess.trackingToken}</div>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Protected access key required to prevent unauthorized lookup. Also saved locally in this browser.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCredentials}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-2 transition-colors border border-slate-700"
                >
                  <Copy size={14} />
                  <span>{copiedToken ? 'Copied to Clipboard!' : 'Copy Reference & Tracking Key'}</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto pt-2">
                {onOpenTracker && (
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      onOpenTracker(submissionSuccess.issueId, submissionSuccess.trackingToken);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-2 font-semibold"
                  >
                    <span>Track Report Status Now</span>
                    <ChevronRight size={15} />
                  </Button>
                )}
                <Button variant="outline" size="sm" fullWidth onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            /* Reporting Form */
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Demonstration & Privacy Safeguard Notices */}
              <div className="space-y-2">
                <div className="bg-amber-950/25 border border-amber-800/40 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-amber-200">
                  <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <span className="font-bold text-amber-300">Pilot Demonstration Notice: </span>
                    This module is a competition demonstration for Segregate&apos;s civic waste intelligence pilot and is not officially adopted or operated by{' '}
                    {selectedMunicipality?.municipalityName || 'any municipal corporation'}.
                  </div>
                </div>

                <div className="bg-emerald-950/20 border border-emerald-800/40 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-emerald-200">
                  <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <span className="font-bold text-emerald-300">Privacy-First Reporting: </span>
                    Your name, phone, email, or ID document are never required. We do not collect GPS coordinates, infer location from IP addresses, or request precise residential house addresses.
                  </div>
                </div>
              </div>

              {/* Error Notification */}
              {errorMessage && (
                <div className="bg-red-950/60 border border-red-800 text-red-200 rounded-2xl p-3 text-xs flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0 text-red-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* 1. Issue Category */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                  <span>1. Solid Waste Issue Category *</span>
                  <span className="text-[10px] text-emerald-400 font-normal">SWM 2026 Taxonomy</span>
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CivicIssueCategory)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-medium"
                >
                  {Object.entries(CIVIC_ISSUE_CATEGORY_INFO).map(([catKey, info]) => (
                    <option key={catKey} value={catKey} className="bg-slate-900 text-white">
                      {info.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400">{CIVIC_ISSUE_CATEGORY_INFO[category].description}</p>
                <div className="text-[10px] text-slate-500 italic">
                  Ref: {CIVIC_ISSUE_CATEGORY_INFO[category].swmRuleRef}
                </div>
              </div>

              {/* 2. Issue Title & Description */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">2. Short Issue Title *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Missed door-to-door pickup on Sector B lane"
                    maxLength={100}
                    required
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-300 block mb-1">Detailed Description *</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the waste issue, duration, and visible conditions without sharing personal household addresses..."
                    rows={3}
                    maxLength={800}
                    required
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-medium leading-relaxed"
                  />
                </div>
              </div>

              {/* 3. Primary Waste Stream Involved */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">3. Waste Category *</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    ['wet', 'dry', 'domestic_hazardous', 'sanitary', 'special_care', 'mixed', 'unclassified'] as OperationalWasteCategory[]
                  ).map((wCat) => (
                    <button
                      key={wCat}
                      type="button"
                      onClick={() => setWasteCategory(wCat)}
                      className={`p-2.5 rounded-xl border text-xs font-medium text-left transition-all ${
                        wasteCategory === wCat
                          ? 'bg-emerald-950/70 border-emerald-500 text-white shadow-sm'
                          : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-semibold">{OPERATIONAL_WASTE_CATEGORY_LABELS[wCat]}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Voluntary Location Selection */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin size={16} className="text-emerald-400" />
                    <span className="text-xs font-bold text-white">4. Voluntary Location (Self-Reported)</span>
                  </div>
                  <span className="text-[10px] text-emerald-400 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-800/60">
                    Self-Reported Only
                  </span>
                </div>

                {directoryError && (
                  <div className="bg-amber-950/40 border border-amber-800/60 text-amber-200 rounded-xl p-2.5 text-[11px] flex items-center justify-between gap-2">
                    <span>{directoryError}</span>
                    <button
                      type="button"
                      onClick={() => loadMunicipalities()}
                      className="px-2 py-1 rounded-lg bg-amber-900/60 hover:bg-amber-800 text-amber-100 text-[10px] font-semibold flex items-center gap-1 shrink-0"
                    >
                      <RefreshCw size={11} />
                      Retry
                    </button>
                  </div>
                )}

                <div>
                  <label className="text-[11px] text-slate-300 block mb-1">Municipality *</label>
                  <select
                    value={selectedMunicipalityId}
                    onChange={(e) => handleMunicipalityChange(e.target.value)}
                    disabled={loadingMunicipalities || municipalities.length === 0}
                    aria-label="Municipality"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-60"
                  >
                    {loadingMunicipalities ? (
                      <option value="">Loading municipalities...</option>
                    ) : municipalities.length === 0 ? (
                      <option value="">No municipalities available</option>
                    ) : (
                      municipalities.map((m) => (
                        <option key={m.municipalityId} value={m.municipalityId} className="bg-slate-900 text-white">
                          {m.municipalityName} — {m.district}, {m.state} ({m.registeredWardCount} wards)
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">
                      Ward Selection {loadingWards ? '(Loading...)' : `(${wards.length} active wards)`}
                    </label>
                    <select
                      value={wardSelection}
                      onChange={(e) => setWardSelection(e.target.value)}
                      disabled={loadingWards || !selectedMunicipalityId}
                      aria-label="Ward Selection"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-60"
                    >
                      <option value="UNASSIGNED" className="bg-slate-900 text-amber-300 font-semibold">
                        Ward Unknown / Unassigned
                      </option>
                      {wards.map((w) => (
                        <option key={w.wardNumber} value={w.wardNumber.toString()} className="bg-slate-900 text-white">
                          Ward {w.wardNumber}: {w.officialWardName}
                          {w.zoneNumber !== null ? ` (Zone ${w.zoneNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Area / Locality Landmark (Optional)</label>
                    <input
                      type="text"
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      placeholder="e.g. Near community park or mandi gate (no house no.)"
                      maxLength={120}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  Do not enter precise residential door numbers. If the ward cannot be determined reliably, leave it as Ward Unknown / Unassigned for authorized administrative triage.
                </p>
              </div>

              {/* 5. Reporting Entity & Establishment Distinction + Observation Timing */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-900/40 border border-slate-800">
                <div className="flex items-center gap-2">
                  <Building2 size={15} className="text-cyan-400" />
                  <span className="text-xs font-bold text-white">5. Reporting Source & Issue Site</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">Reporting Entity Type *</label>
                    <select
                      value={reportingEntityType}
                      onChange={(e) => setReportingEntityType(e.target.value as ReportingEntityType)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(REPORTING_ENTITY_INFO).map(([eKey, info]) => (
                        <option key={eKey} value={eKey} className="bg-slate-900 text-white">
                          {info.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-300 block mb-1">
                      Affected Establishment / Site Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={affectedEstablishmentName}
                      onChange={(e) => setAffectedEstablishmentName(e.target.value)}
                      placeholder="e.g. Subzi Mandi Gate 2, Govt School Road"
                      maxLength={100}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-slate-300 block mb-1">Date & Approximate Time Observed *</label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={observedDate}
                      onChange={(e) => setObservedDate(e.target.value)}
                      className="w-3/5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="time"
                      value={observedTime}
                      onChange={(e) => setObservedTime(e.target.value)}
                      className="w-2/5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* 6. Supporting Photograph / Evidence & Additional Remarks */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-900/40 border border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">6. Supporting Photograph or Evidence (Optional)</span>
                  <span className="text-[10px] text-slate-400">JPEG / PNG / WEBP • Max 2 MB</span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                    id="civic-evidence-upload"
                  />
                  <label
                    htmlFor="civic-evidence-upload"
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload size={14} className="text-emerald-400" />
                    <span>{evidenceFile ? 'Replace Photograph' : 'Attach Photograph'}</span>
                  </label>

                  {evidenceFile && (
                    <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-[11px] text-emerald-300">
                      <span className="truncate max-w-[180px]">{evidenceFile.fileName}</span>
                      <span className="text-slate-500">({Math.round(evidenceFile.fileSizeBytes / 1024)} KB)</span>
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="text-rose-400 hover:text-rose-300 ml-1"
                        aria-label="Remove photograph"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  value={evidenceCaption}
                  onChange={(e) => setEvidenceCaption(e.target.value)}
                  placeholder="Optional caption or visual observation note..."
                  maxLength={160}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />

                <div>
                  <label className="text-[11px] text-slate-300 block mb-1">Additional Remarks (Optional)</label>
                  <input
                    type="text"
                    value={citizenRemarks}
                    onChange={(e) => setCitizenRemarks(e.target.value)}
                    placeholder="Any recurring pattern (e.g., happens every Sunday market)..."
                    maxLength={250}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Uploaded photographs are validated for type and size, visible only to authorized reviewers, and never exposed via public URLs.
                </p>
              </div>

              {/* 7. Optional Follow-Up Contact Information */}
              <div className="p-4 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <User size={16} className="text-cyan-400" />
                    <span className="text-xs font-bold text-white">Optional Contact for Follow-Up</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={wantsFollowUp}
                      onChange={(e) => setWantsFollowUp(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0 cursor-pointer"
                    />
                    <span>Request Follow-Up (Optional)</span>
                  </label>
                </div>

                {wantsFollowUp && (
                  <div className="space-y-3 pt-1">
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      <span className="font-semibold text-slate-300">Why we ask:</span> Contact details are completely optional and used solely if you request clarification or resolution follow-up for this issue. They are never shown in public dashboards or exposed to other citizens.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Preferred Contact Method</label>
                        <select
                          value={preferredMethod}
                          onChange={(e) => setPreferredMethod(e.target.value as 'EMAIL' | 'PHONE')}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="EMAIL">Email</option>
                          <option value="PHONE">Phone</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">First Name / Alias (Optional)</label>
                        <input
                          type="text"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder="e.g. Resident Alias"
                          maxLength={60}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Phone Number (Optional)</label>
                        <input
                          type="tel"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          maxLength={15}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Email Address (Optional)</label>
                        <input
                          type="email"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="resident@example.com"
                          maxLength={80}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={isSubmitting} className="font-bold">
                  {isSubmitting ? 'Registering Report...' : 'Submit Civic Waste Report'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
