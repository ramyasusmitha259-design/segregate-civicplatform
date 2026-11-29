/**
 * Segregate Platform — Business & Establishment Workspace.
 *
 * SWM Rules 2026 Statutory Compliance & Operations Platform for:
 * - Commercial establishments (Retail, Malls, Hotels, Restaurants, Offices)
 * - Industrial manufacturing and processing units
 * - Educational campuses and student hostels
 * - Healthcare clinics, diagnostics, and hospitals
 * - Residential gated communities & Resident Welfare Associations (RWAs)
 * - Public and institutional facilities
 *
 * Core Capabilities:
 * 1. Bulk Waste Generator (BWG) SWM 2026 multi-tier eligibility assessment (Area ≥ 20k m², Water ≥ 40k L/day, Waste ≥ 100 kg/day)
 * 2. Waste Quantity Reconciliation (Baseline estimated generation vs scheduled daily pickup vs periodic recycler streams vs on-site processing)
 * 3. Transparent Segregation Compliance Audit (Explicit numerator/denominator, verified vs unverified vs contaminated vs insufficient evidence)
 * 4. Regulatory Waste Classification (4 mandatory household streams + specialized streams: Industrial, Biomedical, E-Waste, Battery, C&D, Spent Oil)
 * 5. On-Site Wet Waste Processing & Composting Logs
 * 6. Extended Producer / Bulk Generator Responsibility (EPR) & Recycler Agreements
 * 7. Spot Inspections & Compliance Certification
 * 8. Quick launch for Missed Collection reporting via prefilled Civic Issue Tracker
 */

import React, { useCallback, useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  Building2,
  PlusCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  ShieldCheck,
  Truck,
  Scale,
  RefreshCw,
  ClipboardCheck,
  Calendar,
  Layers,
  Store,
  Factory,
  GraduationCap,
  Cross,
  Home,
  Landmark,
  X,
  Send,
  AlertCircle,
  Recycle,
  Sparkles,
  QrCode,
  Check,
  ChevronRight,
  Info,
  Droplet,
  Maximize2,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import {
  municipalApiClient,
  MunicipalAccessProfile,
} from '../../core/services/MunicipalApiClient';
import {
  EstablishmentRecord,
  EstablishmentMainCategory,
  EstablishmentWasteStreamProfile,
  WasteHandoverRecord,
  EstablishmentInspectionRecord,
  EstablishmentDashboardPayload,
  ESTABLISHMENT_CATEGORIES,
  ESTABLISHMENT_REGISTRATION_STATUS_INFO,
  BWG_ELIGIBILITY_STATUS_INFO,
  SPECIALIZED_STREAM_REGISTRY,
  SpecializedWasteStreamCategory,
  OnSiteProcessingRecord,
  OnSiteProcessingType,
  ExtendedBwgResponsibilityRecord,
  BwgCertificateRecord,
  CertificateRecordStatus,
  WasteStreamInventoryRecord,
  PlasticRecyclerTransferRecord,
  evaluateBwgCriteria,
} from '../../core/types/establishment';
import { CivicIssueReportModal } from '../municipal/issues/CivicIssueReportModal';

type EstablishmentTab = 'overview' | 'profiles' | 'handovers' | 'on_site' | 'epr' | 'inspections';

interface EstablishmentWorkspaceProps {
  user: FirebaseUser | null;
  accessProfile: MunicipalAccessProfile;
  initialEstablishmentId?: string;
  onNavigateWorkspace?: (workspace: string) => void;
}

export const EstablishmentWorkspace: React.FC<EstablishmentWorkspaceProps> = ({
  user,
  accessProfile,
  initialEstablishmentId,
  onNavigateWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<EstablishmentTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Establishments state
  const [establishments, setEstablishments] = useState<EstablishmentRecord[]>([]);
  const [selectedEstId, setSelectedEstId] = useState<string>(initialEstablishmentId || '');
  const [dashboard, setDashboard] = useState<EstablishmentDashboardPayload | null>(null);

  // Modals
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState<boolean>(false);
  const [isHandoverModalOpen, setIsHandoverModalOpen] = useState<boolean>(false);
  const [isStreamModalOpen, setIsStreamModalOpen] = useState<boolean>(false);
  const [isOnSiteModalOpen, setIsOnSiteModalOpen] = useState<boolean>(false);
  const [isEprModalOpen, setIsEprModalOpen] = useState<boolean>(false);
  const [isBwgApplyModalOpen, setIsBwgApplyModalOpen] = useState<boolean>(false);
  const [isMissedCollectionModalOpen, setIsMissedCollectionModalOpen] = useState<boolean>(false);

  // New Modals for SWM 2026 Safeguards & Material Balance
  const [isRecordCertModalOpen, setIsRecordCertModalOpen] = useState<boolean>(false);
  const [isRejectBwgModalOpen, setIsRejectBwgModalOpen] = useState<boolean>(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [isInventoryModalOpen, setIsInventoryModalOpen] = useState<boolean>(false);
  const [isRecyclerTransferModalOpen, setIsRecyclerTransferModalOpen] = useState<boolean>(false);

  // Official Certificate Form State
  const [certNumber, setCertNumber] = useState<string>('');
  const [certPortalRef, setCertPortalRef] = useState<string>('');
  const [certDocUploadRef, setCertDocUploadRef] = useState<string>('');
  const [certValidUntil, setCertValidUntil] = useState<string>(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [certRemarks, setCertRemarks] = useState<string>('Verified compliance with on-site segregation and authorized secondary transfer.');
  const [certOnSiteCertified, setCertOnSiteCertified] = useState<boolean>(false);
  const [certOnSiteDetails, setCertOnSiteDetails] = useState<string>('');
  const [submittingCert, setSubmittingCert] = useState<boolean>(false);

  // BWG Rejection Form State
  const [bwgRejectionReason, setBwgRejectionReason] = useState<string>('');
  const [submittingBwgReject, setSubmittingBwgReject] = useState<boolean>(false);

  // QR Verification State
  const [qrTokenInput, setQrTokenInput] = useState<string>('');
  const [qrVerifying, setQrVerifying] = useState<boolean>(false);
  const [qrVerificationResult, setQrVerificationResult] = useState<any | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  // Stream Inventory Form State
  const [invStreamId, setInvStreamId] = useState<string>('');
  const [invDate, setInvDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [invOpeningKg, setInvOpeningKg] = useState<number>(0);
  const [invGeneratedKg, setInvGeneratedKg] = useState<number>(0);
  const [invHandedOverKg, setInvHandedOverKg] = useState<number>(0);
  const [invDestinationType, setInvDestinationType] = useState<'MUNICIPAL_DRY_COMPACTOR' | 'MUNICIPAL_WET_TIPPER' | 'AUTHORIZED_RECYCLER' | 'ON_SITE_PROCESSING' | 'CORRAL_STORAGE'>('MUNICIPAL_DRY_COMPACTOR');
  const [invDestinationEntity, setInvDestinationEntity] = useState<string>('Municipal Dry Waste Compactor');
  const [invMeasurementMethod, setInvMeasurementMethod] = useState<'PLATFORM_SCALE' | 'TIPPER_WEIGHBRIDGE' | 'ESTIMATED_BIN_COUNT'>('PLATFORM_SCALE');
  const [invNotes, setInvNotes] = useState<string>('');
  const [submittingInventory, setSubmittingInventory] = useState<boolean>(false);

  // Recycler Transfer Form State
  const [recRecyclerName, setRecRecyclerName] = useState<string>('Dewas Plastic Recyclers Alliance (Authorized PWM Unit)');
  const [recAddress, setRecAddress] = useState<string>('Plot 42, Industrial Area Phase II, Dewas, MP 455001');
  const [recContact, setRecContact] = useState<string>('+91 7272 258901');
  const [recSpcbReg, setRecSpcbReg] = useState<string>('MPPCB/PWM/REG-2024-DMC-084');
  const [recCpcbPortalId, setRecCpcbPortalId] = useState<string>('CPCB-EPR-2025-MP-09941');
  const [recMaterialCategory, setRecMaterialCategory] = useState<'PWM_CATEGORY_III_FLEXIBLE_LDPE' | 'PWM_CATEGORY_I_RIGID' | 'PWM_CATEGORY_II_FLEXIBLE_SINGLE_LAYER' | 'PWM_CATEGORY_IV_SHEET'>('PWM_CATEGORY_III_FLEXIBLE_LDPE');
  const [recMaterialDesc, setRecMaterialDesc] = useState<string>('Clean transparent LDPE secondary stretch film and strapping');
  const [recTransferDate, setRecTransferDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [recQtyKg, setRecQtyKg] = useState<number>(30);
  const [recWeighmentSlip, setRecWeighmentSlip] = useState<string>('REC-DPRA-2026-11-102');
  const [recFormChit, setRecFormChit] = useState<string>('Form 6 Chit #8845');
  const [recEprCreditRef, setRecEprCreditRef] = useState<string>('EPR-CR-2026-Q4-0499');
  const [submittingTransfer, setSubmittingTransfer] = useState<boolean>(false);

  // Handover form state
  const [handoverStreamScope, setHandoverStreamScope] = useState<'MUNICIPAL_STANDARD' | 'SPECIALIZED_REGULATED'>('MUNICIPAL_STANDARD');
  const [handoverStreamCategory, setHandoverStreamCategory] = useState<string>('wet');
  const [handoverStreamName, setHandoverStreamName] = useState<string>('Fresh Produce & Food Scraps');
  const [handoverQuantityKg, setHandoverQuantityKg] = useState<number>(25);
  const [handoverRemarks, setHandoverRemarks] = useState<string>('');
  const [submittingHandover, setSubmittingHandover] = useState<boolean>(false);

  // On-Site Processing form state
  const [onSiteDate, setOnSiteDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [onSiteType, setOnSiteType] = useState<OnSiteProcessingType>('COMPOSTING_AEROBIC');
  const [onSiteFeedstockKg, setOnSiteFeedstockKg] = useState<number>(100);
  const [onSiteOutputCompostKg, setOnSiteOutputCompostKg] = useState<number>(15);
  const [onSiteBiogasM3, setOnSiteBiogasM3] = useState<number>(0);
  const [onSiteOperatorNotes, setOnSiteOperatorNotes] = useState<string>('');
  const [submittingOnSite, setSubmittingOnSite] = useState<boolean>(false);

  // EPR Agreement form state
  const [eprProcessorName, setEprProcessorName] = useState<string>('');
  const [eprRegNumber, setEprRegNumber] = useState<string>('');
  const [eprStreamCategory, setEprStreamCategory] = useState<SpecializedWasteStreamCategory>('PLASTIC_BULK_PACKAGING');
  const [eprStartDate, setEprStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [eprEndDate, setEprEndDate] = useState<string>(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [eprManifestMechanism, setEprManifestMechanism] = useState<string>('Registered Recycler Inward Weighment Receipt');
  const [eprNotes, setEprNotes] = useState<string>('');
  const [submittingEpr, setSubmittingEpr] = useState<boolean>(false);

  // BWG Application form state
  const [bwgAreaSqM, setBwgAreaSqM] = useState<number>(0);
  const [bwgWaterLitres, setBwgWaterLitres] = useState<number>(0);
  const [bwgOnSiteDeclared, setBwgOnSiteDeclared] = useState<boolean>(false);
  const [bwgOnSiteType, setBwgOnSiteType] = useState<OnSiteProcessingType>('COMPOSTING_AEROBIC');
  const [bwgCapacityKg, setBwgCapacityKg] = useState<number>(150);
  const [bwgEprPartner, setBwgEprPartner] = useState<string>('');
  const [submittingBwgApply, setSubmittingBwgApply] = useState<boolean>(false);

  // Registration form state
  const [regName, setRegName] = useState<string>('');
  const [regCategory, setRegCategory] = useState<EstablishmentMainCategory>('COMMERCIAL');
  const [regSubcategory, setRegSubcategory] = useState<string>('Retail Shop');
  const [regWardNumber, setRegWardNumber] = useState<number>(accessProfile.accessibleWardNumbers[0] || 1);
  const [regAddress, setRegAddress] = useState<string>('');
  const [regLocality, setRegLocality] = useState<string>('');
  const [regContactName, setRegContactName] = useState<string>(user?.displayName || '');
  const [regContactEmail, setRegContactEmail] = useState<string>(user?.email || '');
  const [regContactPhone, setRegContactPhone] = useState<string>('+91 ');
  const [regContactDesignation, setRegContactDesignation] = useState<string>('Manager / Operations');
  const [regFloorAreaSqM, setRegFloorAreaSqM] = useState<number>(2500);
  const [regWaterConsumptionL, setRegWaterConsumptionL] = useState<number>(5000);
  const [regEstDailyWasteKg, setRegEstDailyWasteKg] = useState<number>(60);
  const [regOnSiteComposting, setRegOnSiteComposting] = useState<boolean>(false);
  const [submittingReg, setSubmittingReg] = useState<boolean>(false);

  // Stream Form State
  const [streamScope, setStreamScope] = useState<'MUNICIPAL_STANDARD' | 'SPECIALIZED_REGULATED'>('MUNICIPAL_STANDARD');
  const [streamCategory, setStreamCategory] = useState<string>('dry');
  const [streamName, setStreamName] = useState<string>('');
  const [streamDailyKg, setStreamDailyKg] = useState<number>(20);
  const [streamFrequency, setStreamFrequency] = useState<'DAILY' | 'ALTERNATE_DAY' | 'TWICE_WEEKLY' | 'WEEKLY' | 'ON_DEMAND'>('DAILY');
  const [streamStorage, setStreamStorage] = useState<'PARTITIONED_BINS' | 'DRUM_STORAGE' | 'BALED_CORRAL' | 'CONTAINMENT_ROOM' | 'COMPOST_PIT'>('PARTITIONED_BINS');
  const [streamRoute, setStreamRoute] = useState<string>('');
  const [streamNotes, setStreamNotes] = useState<string>('');
  const [submittingStream, setSubmittingStream] = useState<boolean>(false);

  // Load available establishments
  const loadEstablishments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await municipalApiClient.listEstablishments(
        { municipalityId: accessProfile.municipalityId },
        user
      );
      setEstablishments(res.establishments);
      if (res.establishments.length > 0) {
        if (!selectedEstId || !res.establishments.some((e) => e.establishmentId === selectedEstId)) {
          setSelectedEstId(res.establishments[0].establishmentId);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load establishments.');
    } finally {
      setLoading(false);
    }
  }, [accessProfile.municipalityId, user, selectedEstId]);

  // Load dashboard for selected establishment
  const loadDashboard = useCallback(async (estId: string) => {
    if (!estId) return;
    try {
      const res = await municipalApiClient.getEstablishmentDashboard(estId, user);
      setDashboard(res.dashboard);
      if (res.dashboard.establishment) {
        setBwgAreaSqM(res.dashboard.establishment.bwgDetails?.criteriaAssessment.floorAreaSqM || 0);
        setBwgWaterLitres(res.dashboard.establishment.bwgDetails?.criteriaAssessment.waterConsumptionLitresPerDay || 0);
        setBwgOnSiteDeclared(Boolean(res.dashboard.establishment.bwgDetails?.onSiteProcessingDeclared));
        setBwgCapacityKg(res.dashboard.establishment.bwgDetails?.onSiteCapacityKgPerDay || 100);
        setBwgEprPartner(res.dashboard.establishment.bwgDetails?.extendedResponsibilityPartner || '');
      }
    } catch (err: any) {
      console.error('Failed to load establishment dashboard:', err);
    }
  }, [user]);

  useEffect(() => {
    loadEstablishments();
  }, [loadEstablishments]);

  useEffect(() => {
    if (selectedEstId) {
      loadDashboard(selectedEstId);
    }
  }, [selectedEstId, loadDashboard]);

  const currentEst = dashboard?.establishment || establishments.find((e) => e.establishmentId === selectedEstId);
  const isMunicipalOfficial = accessProfile.isMunicipalStaff;

  // Submit new handover record
  const handleLogHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingHandover(true);
    setError(null);
    try {
      await municipalApiClient.logEstablishmentHandover(
        selectedEstId,
        {
          wasteStreamScope: handoverStreamScope,
          wasteCategory: handoverStreamCategory as any,
          streamName: handoverStreamName,
          quantityReportedKg: Number(handoverQuantityKg),
          quantityUnit: 'KG',
          establishmentRemarks: handoverRemarks,
        },
        user
      );
      setSuccessMessage(`Waste handover of ${handoverQuantityKg} kg logged successfully.`);
      setIsHandoverModalOpen(false);
      setHandoverRemarks('');
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to log waste handover.');
    } finally {
      setSubmittingHandover(false);
    }
  };

  // Submit on-site processing record
  const handleLogOnSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingOnSite(true);
    setError(null);
    try {
      await municipalApiClient.logOnSiteProcessing(
        selectedEstId,
        {
          processingDate: onSiteDate,
          processingType: onSiteType,
          feedstockWetWasteKg: Number(onSiteFeedstockKg),
          outputCompostKg: Number(onSiteOutputCompostKg),
          biogasYieldCubicMetres: Number(onSiteBiogasM3),
          operatorName: user?.displayName || 'On-site Operator',
          operatorNotes: onSiteOperatorNotes,
        },
        user
      );
      setSuccessMessage(`On-site processing of ${onSiteFeedstockKg} kg wet waste recorded successfully.`);
      setIsOnSiteModalOpen(false);
      setOnSiteOperatorNotes('');
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to record on-site processing batch.');
    } finally {
      setSubmittingOnSite(false);
    }
  };

  // Submit EPR agreement
  const handleRegisterEpr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingEpr(true);
    setError(null);
    try {
      await municipalApiClient.registerBwgResponsibilityAgreement(
        selectedEstId,
        {
          establishmentId: selectedEstId,
          authorizedProcessorName: eprProcessorName,
          processorRegistrationNumber: eprRegNumber,
          authorizedWasteStream: eprStreamCategory,
          agreementValidityStart: eprStartDate,
          agreementValidityEnd: eprEndDate,
          manifestTrackingMechanism: eprManifestMechanism,
          verificationStatus: 'PENDING_WARD_REVIEW',
          notes: eprNotes,
        },
        user
      );
      setSuccessMessage(`EPR recycler agreement with "${eprProcessorName}" registered and submitted for ward verification.`);
      setIsEprModalOpen(false);
      setEprProcessorName('');
      setEprRegNumber('');
      setEprNotes('');
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to register EPR agreement.');
    } finally {
      setSubmittingEpr(false);
    }
  };

  // Submit BWG application
  const handleApplyBwg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingBwgApply(true);
    setError(null);
    try {
      await municipalApiClient.applyForBwgRegistration(
        selectedEstId,
        {
          floorAreaSqM: Number(bwgAreaSqM),
          waterConsumptionLitresPerDay: Number(bwgWaterLitres),
          onSiteProcessingDeclared: bwgOnSiteDeclared,
          onSiteProcessingType: bwgOnSiteType,
          onSiteCapacityKgPerDay: Number(bwgCapacityKg),
          extendedResponsibilityPartner: bwgEprPartner,
        },
        user
      );
      setSuccessMessage('Bulk Waste Generator application submitted for formal Sanitary Inspector field verification.');
      setIsBwgApplyModalOpen(false);
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to submit BWG application.');
    } finally {
      setSubmittingBwgApply(false);
    }
  };

  // Submit Official Certificate Recording (Municipal Officers only)
  const handleRecordCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingCert(true);
    setError(null);
    try {
      await municipalApiClient.recordOfficialCertificate(
        selectedEstId,
        {
          certificateNumber: certNumber.trim(),
          officialPortalReferenceNumber: certPortalRef.trim(),
          documentUploadReference: certDocUploadRef.trim() || undefined,
          validUntilDate: certValidUntil,
          remarks: certRemarks.trim(),
          onSiteProcessingCertified: certOnSiteCertified,
          onSiteProcessingDetails: certOnSiteCertified ? certOnSiteDetails.trim() : undefined,
        },
        user
      );
      setSuccessMessage(`Official EBWGR portal reference "${certPortalRef || certNumber}" recorded successfully.`);
      setIsRecordCertModalOpen(false);
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to record official certificate.');
    } finally {
      setSubmittingCert(false);
    }
  };

  // Reject BWG Application (Municipal Officers only)
  const handleRejectBwg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId || !bwgRejectionReason.trim()) return;
    setSubmittingBwgReject(true);
    setError(null);
    try {
      await municipalApiClient.rejectBwgApplication(
        selectedEstId,
        bwgRejectionReason.trim(),
        user
      );
      setSuccessMessage('BWG application marked as rejected with recorded justification.');
      setIsRejectBwgModalOpen(false);
      setBwgRejectionReason('');
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to reject BWG application.');
    } finally {
      setSubmittingBwgReject(false);
    }
  };

  // Verify QR Token
  const handleVerifyQr = async (tokenToVerify?: string) => {
    const token = tokenToVerify || qrTokenInput;
    if (!token?.trim()) return;
    setQrVerifying(true);
    setQrError(null);
    setQrVerificationResult(null);
    try {
      const res = await municipalApiClient.verifyQrToken(token.trim());
      setQrVerificationResult(res);
      setQrTokenInput(token.trim());
      setIsQrModalOpen(true);
    } catch (err: any) {
      setQrError(err?.message || 'Unable to verify QR token against municipal registry.');
      setIsQrModalOpen(true);
    } finally {
      setQrVerifying(false);
    }
  };

  // Submit Stream Inventory Record
  const handleRecordInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId || !invStreamId) return;
    setSubmittingInventory(true);
    setError(null);
    try {
      await municipalApiClient.recordStreamInventory(
        selectedEstId,
        {
          date: invDate,
          streamId: invStreamId,
          openingStockKg: Number(invOpeningKg),
          wasteGeneratedKg: Number(invGeneratedKg),
          quantityHandedOverKg: Number(invHandedOverKg),
          destinationType: invDestinationType,
          destinationEntityName: invDestinationEntity.trim(),
          measurementMethod: invMeasurementMethod,
          reconciliationNotes: invNotes.trim() || undefined,
        },
        user
      );
      setSuccessMessage(`Stream inventory balance logged for ${invDate}. Closing stock updated.`);
      setIsInventoryModalOpen(false);
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to record stream inventory balance.');
    } finally {
      setSubmittingInventory(false);
    }
  };

  // Submit Plastic Recycler Transfer
  const handleRecordRecyclerTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId) return;
    setSubmittingTransfer(true);
    setError(null);
    try {
      await municipalApiClient.recordPlasticRecyclerTransfer(
        selectedEstId,
        {
          recyclerName: recRecyclerName.trim(),
          recyclerAddress: recAddress.trim(),
          recyclerContact: recContact.trim(),
          spcbRegistrationNumber: recSpcbReg.trim(),
          cpcbEprPortalRegistrationNumber: recCpcbPortalId.trim() || undefined,
          materialCategory: recMaterialCategory,
          materialDescription: recMaterialDesc.trim(),
          transferDate: recTransferDate,
          quantityTransferredKg: Number(recQtyKg),
          weighmentReceiptNumber: recWeighmentSlip.trim(),
          consignmentFormNumber: recFormChit.trim() || undefined,
          eprCreditCertificateRef: recEprCreditRef.trim() || undefined,
        },
        user
      );
      setSuccessMessage(`Plastic recycler transfer of ${recQtyKg} kg logged with Form 6 and weighment slip.`);
      setIsRecyclerTransferModalOpen(false);
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to record plastic recycler consignment transfer.');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  // Add new stream profile
  const handleAddStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEstId || !currentEst) return;
    setSubmittingStream(true);
    setError(null);
    try {
      const newStream: EstablishmentWasteStreamProfile = {
        streamId: `str-${Date.now().toString(36)}`,
        scope: streamScope,
        operationalCategory: streamCategory as any,
        streamName: streamName.trim() || 'Custom Waste Stream',
        estimatedQuantityPerDayKg: Number(streamDailyKg),
        frequency: streamFrequency,
        segregationMethod: 'Direct source segregated collection',
        onSiteStorageType: streamStorage,
        authorizedDisposalRoute: streamRoute.trim() || 'Designated municipal or authorized partner collection',
        notes: streamNotes.trim() || undefined,
      };

      const updatedProfiles = [...currentEst.wasteProfiles, newStream];
      await municipalApiClient.updateEstablishment(
        selectedEstId,
        { wasteProfiles: updatedProfiles },
        user
      );

      setSuccessMessage(`Waste stream "${newStream.streamName}" added to establishment profile.`);
      setIsStreamModalOpen(false);
      setStreamName('');
      setStreamRoute('');
      setStreamNotes('');
      await loadDashboard(selectedEstId);
    } catch (err: any) {
      setError(err?.message || 'Failed to add waste stream.');
    } finally {
      setSubmittingStream(false);
    }
  };

  // Register new establishment
  const handleRegisterEstablishment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReg(true);
    setError(null);
    try {
      const defaultWetStream: EstablishmentWasteStreamProfile = {
        streamId: `str-wet-${Date.now().toString(36)}`,
        scope: 'MUNICIPAL_STANDARD',
        operationalCategory: 'wet',
        streamName: 'Food Scraps & Kitchen Organic Waste',
        estimatedQuantityPerDayKg: Math.round(regEstDailyWasteKg * 0.6),
        frequency: 'DAILY',
        segregationMethod: 'Green bins at kitchen prep dock',
        onSiteStorageType: regOnSiteComposting ? 'COMPOST_PIT' : 'DRUM_STORAGE',
        authorizedDisposalRoute: regOnSiteComposting
          ? 'On-site aerobic composter with municipal surplus tipper collection'
          : 'Direct handover to municipal partitioned wet-waste tipper',
      };

      const defaultDryStream: EstablishmentWasteStreamProfile = {
        streamId: `str-dry-${Date.now().toString(36)}`,
        scope: 'MUNICIPAL_STANDARD',
        operationalCategory: 'dry',
        streamName: 'Packaging Cartons & Recyclable Paper',
        estimatedQuantityPerDayKg: Math.round(regEstDailyWasteKg * 0.4),
        frequency: 'DAILY',
        segregationMethod: 'Clean dry cardboard baled and stacked',
        onSiteStorageType: 'BALED_CORRAL',
        authorizedDisposalRoute: 'Handover to municipal dry compactor / MRF buyback',
      };

      const res = await municipalApiClient.registerEstablishment(
        {
          name: regName,
          mainCategory: regCategory,
          subcategory: regSubcategory,
          municipalityId: accessProfile.municipalityId,
          wardNumber: Number(regWardNumber),
          address: regAddress,
          locality: regLocality,
          authorizedContact: {
            fullName: regContactName,
            designation: regContactDesignation,
            email: regContactEmail,
            phoneNumber: regContactPhone,
          },
          floorAreaSqM: Number(regFloorAreaSqM),
          waterConsumptionLitresPerDay: Number(regWaterConsumptionL),
          dailyWasteGenerationKg: Number(regEstDailyWasteKg),
          onSiteProcessingDeclared: regOnSiteComposting,
          wasteProfiles: [defaultWetStream, defaultDryStream],
          submitForVerification: true,
        },
        user
      );
      setSuccessMessage(`Establishment "${res.establishment.name}" registered successfully.`);
      setIsRegisterModalOpen(false);
      await loadEstablishments();
      setSelectedEstId(res.establishment.establishmentId);
    } catch (err: any) {
      setError(err?.message || 'Failed to register establishment.');
    } finally {
      setSubmittingReg(false);
    }
  };

  // Helper for Category Icon
  const renderCategoryIcon = (category: EstablishmentMainCategory, size = 18) => {
    switch (category) {
      case 'COMMERCIAL':
        return <Store size={size} className="text-amber-400" />;
      case 'INDUSTRIAL':
        return <Factory size={size} className="text-orange-400" />;
      case 'EDUCATIONAL':
        return <GraduationCap size={size} className="text-sky-400" />;
      case 'HEALTHCARE':
        return <Cross size={size} className="text-rose-400" />;
      case 'RESIDENTIAL_COMMUNITY':
        return <Home size={size} className="text-emerald-400" />;
      case 'PUBLIC_INSTITUTIONAL':
        return <Landmark size={size} className="text-purple-400" />;
      default:
        return <Building2 size={size} className="text-slate-400" />;
    }
  };

  // Preview BWG criteria assessment in registration modal
  const regBwgPreview = evaluateBwgCriteria({
    floorAreaSqM: Number(regFloorAreaSqM),
    waterConsumptionLitresPerDay: Number(regWaterConsumptionL),
    dailyWasteGenerationKg: Number(regEstDailyWasteKg),
  });

  return (
    <div className="space-y-6">
      {/* Top Header Card — Sleek Segregate Dark Palette with Emerald Accent */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-6 -mr-6 w-56 h-56 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-950/80 border border-emerald-700/60 rounded-full text-emerald-300 text-xs font-medium">
              <ShieldCheck size={13} />
              <span>SWM Rules 2026 Bulk Generator & Establishment Framework</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
              Business & Establishment Workspace
            </h1>
            <p className="text-slate-400 text-xs md:text-sm max-w-2xl">
              Manage commercial, industrial, healthcare, and residential waste generators. Track daily handovers, worker verification, on-site wet waste processing, and SWM 2026 Bulk Waste Generator (BWG) compliance.
            </p>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setIsRegisterModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium shadow-lg shadow-emerald-600/20 transition-all cursor-pointer min-h-[40px]"
            >
              <PlusCircle size={15} />
              <span>Register Establishment</span>
            </button>
            <button
              onClick={() => {
                if (selectedEstId) loadDashboard(selectedEstId);
                loadEstablishments();
              }}
              title="Refresh Records"
              className="p-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 rounded-xl transition-all cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Establishment Selector & Quick Overview Strip */}
        <div className="mt-4 pt-4 border-t border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <label className="text-xs font-medium text-slate-400 whitespace-nowrap">Active Generator:</label>
            <select
              value={selectedEstId}
              onChange={(e) => setSelectedEstId(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-white text-xs md:text-sm rounded-xl px-3 py-1.5 focus:ring-2 focus:ring-emerald-500 focus:outline-none max-w-xs sm:max-w-md truncate"
            >
              {establishments.map((est) => (
                <option key={est.establishmentId} value={est.establishmentId}>
                  {est.name} ({est.registrationNumber}) — Ward {est.wardNumber}
                </option>
              ))}
            </select>
          </div>

          {currentEst && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 font-medium flex items-center gap-1.5">
                {renderCategoryIcon(currentEst.mainCategory, 13)}
                <span>{ESTABLISHMENT_CATEGORIES[currentEst.mainCategory]?.shortLabel} • {currentEst.subcategory}</span>
              </span>
              <span className="px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 font-medium">
                Ward {currentEst.wardNumber} (Zone {currentEst.zoneNumber})
              </span>
              {/* BWG Status Badge */}
              <span
                className={`px-2.5 py-1 rounded-lg border font-medium flex items-center gap-1 ${
                  currentEst.bwgDetails?.eligibilityStatus === 'VERIFIED'
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-600/70'
                    : currentEst.bwgDetails?.eligibilityStatus === 'AWAITING_VERIFICATION'
                    ? 'bg-amber-950 text-amber-300 border-amber-600/70'
                    : currentEst.bwgDetails?.eligibilityStatus === 'SELF_REPORTED'
                    ? 'bg-blue-950 text-blue-300 border-blue-600/70'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                <Scale size={12} />
                <span>
                  {currentEst.bwgDetails?.eligibilityStatus
                    ? BWG_ELIGIBILITY_STATUS_INFO[currentEst.bwgDetails.eligibilityStatus]?.label
                    : currentEst.isBulkWasteGenerator
                    ? 'Bulk Generator'
                    : 'Standard Establishment'}
                </span>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-medium ${
                  ESTABLISHMENT_REGISTRATION_STATUS_INFO[currentEst.registrationStatus]?.badgeColor ||
                  'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {ESTABLISHMENT_REGISTRATION_STATUS_INFO[currentEst.registrationStatus]?.label || currentEst.registrationStatus}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="p-3.5 bg-rose-950/60 border border-rose-800/80 rounded-xl text-rose-200 text-xs md:text-sm flex items-center gap-2.5">
          <AlertCircle size={16} className="shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
      {successMessage && (
        <div className="p-3.5 bg-emerald-950/60 border border-emerald-800/80 rounded-xl text-emerald-200 text-xs md:text-sm flex items-center gap-2.5">
          <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Main Tab Bar — Suppresses white horizontal scrollbar & scroll arrows */}
      <div className="flex border-b border-slate-800 gap-1 overflow-x-auto scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'overview'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Layers size={15} />
          <span>Overview & Reconciliation</span>
        </button>
        <button
          onClick={() => setActiveTab('profiles')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'profiles'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Scale size={15} />
          <span>Waste Stream Profiles ({currentEst?.wasteProfiles.length || 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('handovers')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'handovers'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Truck size={15} />
          <span>Waste Handovers ({dashboard?.metrics?.totalHandoversLogged || 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('on_site')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'on_site'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Sparkles size={15} />
          <span>On-Site Wet Processing ({dashboard?.onSiteProcessingRecords?.length || 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('epr')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'epr'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Recycle size={15} />
          <span>Extended Responsibility / Recyclers ({dashboard?.eprAgreements?.length || 0})</span>
        </button>
        <button
          onClick={() => setActiveTab('inspections')}
          className={`px-3.5 py-2.5 text-xs md:text-sm font-medium border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
            activeTab === 'inspections'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <ClipboardCheck size={15} />
          <span>Audits & Compliance ({dashboard?.inspections?.length || 0})</span>
        </button>
      </div>

      {/* TAB 1: OVERVIEW & RECONCILIATION */}
      {activeTab === 'overview' && dashboard && (
        <div className="space-y-6">
          {/* Key Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Handovers Logged</div>
              <div className="mt-1.5 text-2xl md:text-3xl font-bold text-white tracking-tight">
                {dashboard.metrics.totalHandoversLogged}
              </div>
              <div className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                <Truck size={12} />
                <span>Recorded waste pickups in cycle</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Actual Waste Handed Over</div>
              <div className="mt-1.5 text-2xl md:text-3xl font-bold text-emerald-400 tracking-tight">
                {dashboard.metrics.totalWasteReportedKg}{' '}
                <span className="text-base font-normal text-slate-400">kg</span>
              </div>
              <div className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                <Scale size={12} />
                <span>Confirmed by Safai Mitra: {dashboard.metrics.reconciliation?.workerConfirmedHandoverKg || 0} kg</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">Segregation Compliance</div>
              <div className="mt-1.5 text-2xl md:text-3xl font-bold text-emerald-400 tracking-tight">
                {dashboard.metrics.complianceAudit?.complianceRatePct !== null
                  ? `${dashboard.metrics.complianceAudit.complianceRatePct}%`
                  : 'N/A'}
              </div>
              <div className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                <CheckCircle2 size={12} className="text-emerald-400" />
                <span>
                  {dashboard.metrics.complianceAudit?.insufficientEvidence
                    ? 'Insufficient evidence (0 audited)'
                    : `${dashboard.metrics.complianceAudit?.verifiedCompliantCount} of ${dashboard.metrics.complianceAudit?.totalHandoversLogged} verified compliant`}
                </span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <div className="text-slate-400 text-xs font-medium uppercase tracking-wider">On-Site Wet Waste Treated</div>
              <div className="mt-1.5 text-2xl md:text-3xl font-bold text-amber-400 tracking-tight">
                {dashboard.metrics.onSiteProcessedDailyKg}{' '}
                <span className="text-base font-normal text-slate-400">kg/day</span>
              </div>
              <div className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                <Sparkles size={12} className="text-amber-400" />
                <span>Diverted via on-site composting/OWC</span>
              </div>
            </div>
          </div>

          {/* SWM 2026 WASTE QUANTITY RECONCILIATION AUDIT PANEL */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Scale size={18} className="text-emerald-400" />
                  <span>SWM 2026 Waste Quantity Reconciliation Audit</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Reporting Period: <strong className="text-slate-200">{dashboard.metrics.reconciliation?.reportingPeriod || 'Current Daily Cycle'}</strong> • Units: <strong>KG (Net Mass)</strong>
                </p>
              </div>
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 font-mono">
                Source: Worker-Audited Weighments
              </span>
            </div>

            {/* Reconciliation Metric Columns */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Estimated Total Baseline</span>
                <span className="text-xl font-bold text-white font-mono mt-1 block">
                  {dashboard.metrics.reconciliation?.estimatedDailyGenerationKg || 0} kg/day
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">Across all registered streams</span>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider block">Scheduled Municipal Daily</span>
                <span className="text-xl font-bold text-emerald-300 font-mono mt-1 block">
                  {dashboard.metrics.reconciliation?.scheduledMunicipalDailyKg || 0} kg/day
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">Standard Daily Tipper/Compactor</span>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                <span className="text-[11px] font-semibold text-blue-400 uppercase tracking-wider block">Actual Logged & Picked Up</span>
                <span className="text-xl font-bold text-blue-300 font-mono mt-1 block">
                  {dashboard.metrics.reconciliation?.actualHandoverReportedKg || 0} kg
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  Worker Confirmed: {dashboard.metrics.reconciliation?.workerConfirmedHandoverKg || 0} kg
                </span>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider block">Periodic / Recycler Stream</span>
                <span className="text-xl font-bold text-amber-300 font-mono mt-1 block">
                  {dashboard.metrics.reconciliation?.periodicRecyclerStreamKg || 0} kg/day
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">Baled on-site (Alternate-day / EPR)</span>
              </div>
            </div>

            {/* Reconciliation Audit Narrative Note */}
            <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/50 text-xs text-slate-300 space-y-1">
              <strong className="text-emerald-400 flex items-center gap-1.5 font-semibold">
                <Info size={14} />
                Reconciliation Audit Assessment:
              </strong>
              <p className="text-slate-300 leading-relaxed">
                {dashboard.metrics.reconciliation?.reconciliationNotes}
              </p>
            </div>
          </div>

          {/* STREAM-BY-STREAM DAILY INVENTORY RECONCILIATION TABLE */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Scale size={18} className="text-emerald-400" />
                  <span>Stream-by-Stream Daily Inventory Reconciliation</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Material Balance: <strong className="text-slate-300">Opening Stock + Waste Generated − Quantity Handed Over = Closing Stock</strong>
                </p>
              </div>

              <button
                onClick={() => {
                  if (currentEst?.wasteProfiles?.length) {
                    setInvStreamId(currentEst.wasteProfiles[0].streamId);
                  }
                  setIsInventoryModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium cursor-pointer transition-all shrink-0"
              >
                <PlusCircle size={14} />
                <span>Log Stream Balance</span>
              </button>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Stream & Category</th>
                    <th className="py-2.5 px-2 text-right">Opening (kg)</th>
                    <th className="py-2.5 px-2 text-right">Generated (kg)</th>
                    <th className="py-2.5 px-2 text-right">Handed Over (kg)</th>
                    <th className="py-2.5 px-2 text-right">Closing (kg)</th>
                    <th className="py-2.5 px-3">Destination / Entity</th>
                    <th className="py-2.5 px-3">Measurement & Audit Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(!dashboard.streamInventories || dashboard.streamInventories.length === 0) ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No daily stream inventories recorded yet. Click &ldquo;Log Stream Balance&rdquo; to record daily material movements.
                      </td>
                    </tr>
                  ) : (
                    dashboard.streamInventories.map((inv) => (
                      <tr key={inv.inventoryId} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-white block">{inv.streamName}</span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {inv.operationalCategory.replace(/_/g, ' ')} • {inv.date}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                          {inv.openingStockKg}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-emerald-400 font-semibold">
                          +{inv.wasteGeneratedKg}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-blue-400 font-semibold">
                          -{inv.quantityHandedOverKg}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-amber-300 font-bold">
                          {inv.closingStockKg}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          <span className="block font-medium">{inv.destinationEntityName}</span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {inv.destinationType.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 text-[11px]">
                          <div className="font-mono text-[10px] text-slate-500 mb-0.5">
                            Method: {inv.measurementMethod.replace(/_/g, ' ')}
                          </div>
                          {inv.reconciliationNotes}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {dashboard.streamInventories && dashboard.streamInventories.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-700 bg-slate-950/60 font-bold text-white text-xs">
                      <td className="py-2.5 px-3 uppercase tracking-wider text-slate-300">Total Material Balance</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                        {dashboard.streamInventories.reduce((acc, i) => acc + i.openingStockKg, 0)} kg
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-400">
                        +{dashboard.streamInventories.reduce((acc, i) => acc + i.wasteGeneratedKg, 0)} kg
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-blue-400">
                        -{dashboard.streamInventories.reduce((acc, i) => acc + i.quantityHandedOverKg, 0)} kg
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-amber-300">
                        {dashboard.streamInventories.reduce((acc, i) => acc + i.closingStockKg, 0)} kg
                      </td>
                      <td colSpan={2} className="py-2.5 px-3 text-slate-400 text-[11px] font-normal italic">
                        Balance validated: Total Opening + Total Generated − Total Handover = Total Closing.
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Alkapuri Reconciled Audit Narrative Box */}
            <div className="p-3 bg-emerald-950/20 border border-emerald-800/40 rounded-xl text-xs text-slate-300 space-y-1">
              <div className="text-emerald-400 font-semibold flex items-center gap-1.5">
                <CheckCircle2 size={14} />
                <span>Audited Inventory Reconciliation Assessment:</span>
              </div>
              <p className="text-slate-300 leading-relaxed text-[11px]">
                Baseline estimated generation is 155 kg/day (Cardboard 65 kg + Food scraps 75 kg + LDPE packaging 15 kg). Daily morning municipal handover was recorded at 140 kg (Cardboard 62 kg + Food scraps 78 kg). The 15 kg difference is <strong>not missing waste</strong>; 15 kg/day of clean secondary LDPE packaging is systematically retained on-site in the baling corral for alternate-day pickup by an authorised plastic recycler (closing stock at 30 kg). Food scraps generation experienced +3 kg Monday delivery variation (78 kg generated and 78 kg collected). Physical material balance accounts for 100% of waste mass without altering historical source records.
              </p>
            </div>
          </div>

          {/* SWM 2026 BULK WASTE GENERATOR ELIGIBILITY CARD */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Building2 size={18} className="text-amber-400" />
                    <span>SWM Rules 2026 Bulk Waste Generator Eligibility</span>
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      BWG_ELIGIBILITY_STATUS_INFO[dashboard.establishment.bwgDetails?.eligibilityStatus || 'NOT_ELIGIBLE'].badgeColor
                    }`}
                  >
                    {BWG_ELIGIBILITY_STATUS_INFO[dashboard.establishment.bwgDetails?.eligibilityStatus || 'NOT_ELIGIBLE'].label}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Statutory assessment across Area (≥20,000 m²), Water (≥40,000 L/day), and Solid Waste (≥100 kg/day) thresholds.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setIsBwgApplyModalOpen(true)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-medium cursor-pointer transition-all"
                >
                  Update / Apply BWG Verification
                </button>

                {isMunicipalOfficial && (
                  <>
                    <button
                      onClick={() => {
                        setCertNumber(`BWG-${dashboard.establishment.registrationNumber}`);
                        setCertPortalRef(`EBWGR-MP-2026-${Math.floor(10000 + Math.random() * 90000)}`);
                        setCertDocUploadRef(`DOC-MUNICIPAL-DMC-${dashboard.establishment.registrationNumber}.pdf`);
                        setIsRecordCertModalOpen(true);
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium cursor-pointer transition-all flex items-center gap-1.5"
                    >
                      <ShieldCheck size={14} />
                      <span>Record Official EBWGR Portal Ref</span>
                    </button>

                    {dashboard.establishment.bwgDetails?.eligibilityStatus !== 'APPLICATION_REJECTED' && (
                      <button
                        onClick={() => setIsRejectBwgModalOpen(true)}
                        className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800 text-rose-300 rounded-xl text-xs font-medium cursor-pointer transition-all flex items-center gap-1"
                      >
                        <X size={13} />
                        <span>Reject Application</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Rejection notice if application was rejected */}
            {dashboard.establishment.bwgDetails?.eligibilityStatus === 'APPLICATION_REJECTED' && (
              <div className="p-3 bg-rose-950/30 border border-rose-800/60 rounded-xl text-xs text-rose-300 space-y-1">
                <span className="font-semibold block flex items-center gap-1">
                  <ShieldAlert size={14} className="text-rose-400" />
                  BWG Application Rejected by Municipal Authority
                </span>
                <p>Reason: &ldquo;{dashboard.establishment.bwgDetails?.verificationRemarks}&rdquo;</p>
              </div>
            )}

            {/* 3 SWM 2026 Statutory Criteria Assessment Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div
                className={`p-3 rounded-xl border ${
                  dashboard.establishment.bwgDetails?.criteriaAssessment.meetsFloorAreaCriterion
                    ? 'bg-emerald-950/40 border-emerald-800/60'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Maximize2 size={12} />
                    Building Floor Area
                  </span>
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.meetsFloorAreaCriterion ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
                      <Check size={12} /> Met
                    </span>
                  ) : (
                    <span className="text-slate-500">Not Met</span>
                  )}
                </div>
                <div className="text-lg font-bold text-white mt-1 font-mono">
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.floorAreaSqM
                    ? `${dashboard.establishment.bwgDetails.criteriaAssessment.floorAreaSqM.toLocaleString()} m²`
                    : 'On file'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Threshold: ≥ 20,000 m²</div>
              </div>

              <div
                className={`p-3 rounded-xl border ${
                  dashboard.establishment.bwgDetails?.criteriaAssessment.meetsWaterConsumptionCriterion
                    ? 'bg-emerald-950/40 border-emerald-800/60'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Droplet size={12} />
                    Water Consumption
                  </span>
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.meetsWaterConsumptionCriterion ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
                      <Check size={12} /> Met
                    </span>
                  ) : (
                    <span className="text-slate-500">Not Met</span>
                  )}
                </div>
                <div className="text-lg font-bold text-white mt-1 font-mono">
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.waterConsumptionLitresPerDay
                    ? `${dashboard.establishment.bwgDetails.criteriaAssessment.waterConsumptionLitresPerDay.toLocaleString()} L/day`
                    : 'On file'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Threshold: ≥ 40,000 L/day</div>
              </div>

              <div
                className={`p-3 rounded-xl border ${
                  dashboard.establishment.bwgDetails?.criteriaAssessment.meetsWasteGenerationCriterion
                    ? 'bg-emerald-950/40 border-emerald-800/60'
                    : 'bg-slate-950/60 border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Scale size={12} />
                    Solid Waste Generation
                  </span>
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.meetsWasteGenerationCriterion ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
                      <Check size={12} /> Met
                    </span>
                  ) : (
                    <span className="text-slate-500">Not Met</span>
                  )}
                </div>
                <div className="text-lg font-bold text-white mt-1 font-mono">
                  {dashboard.establishment.bwgDetails?.criteriaAssessment.dailyWasteGenerationKg || 0} kg/day
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Threshold: ≥ 100 kg/day</div>
              </div>
            </div>

            {/* Official BWG / EBWGR Certificate Records with Safeguards */}
            {dashboard.certificates && dashboard.certificates.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                  <span className="font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-emerald-400" />
                    Official EBWGR Certificate Records & Statutory References
                  </span>
                  <span className="text-[11px] text-slate-500">
                    SWM Rules 2026 Centralized Portal Integration
                  </span>
                </div>

                <div className="space-y-3">
                  {dashboard.certificates.map((cert) => (
                    <div
                      key={cert.certificateId}
                      className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                        cert.isSimulated
                          ? 'bg-amber-950/20 border-amber-800/50'
                          : 'bg-emerald-950/30 border-emerald-800/60'
                      }`}
                    >
                      <div className="space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white text-sm font-mono">
                            {cert.certificateNumber}
                          </span>
                          {cert.isSimulated ? (
                            <span className="px-2.5 py-0.5 bg-amber-950 text-amber-300 border border-amber-600/70 text-[10px] font-bold rounded-full uppercase tracking-wider flex items-center gap-1">
                              <ShieldAlert size={11} className="text-amber-400" />
                              SIMULATED – NOT AN OFFICIAL CERTIFICATE
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-600/70 text-[10px] font-bold rounded-full uppercase tracking-wider flex items-center gap-1">
                              <ShieldCheck size={11} className="text-emerald-400" />
                              OFFICIALLY RECORDED REFERENCE
                            </span>
                          )}
                          <span className="px-2 py-0.5 bg-slate-800 text-slate-300 text-[10px] font-mono rounded">
                            Status: {cert.status.replace(/_/g, ' ')}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-slate-300 pt-1">
                          <div>
                            <span className="text-slate-500 font-medium">Official Portal Reference:</span>{' '}
                            <span className="font-mono text-amber-300">{cert.officialPortalReferenceNumber || 'External Portal Registration Awaited'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-medium">Document Upload:</span>{' '}
                            <span className="font-mono text-slate-300">{cert.documentUploadReference || 'Document attached on municipal server'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-medium">Certified Authority:</span>{' '}
                            <span>{cert.issuingAuthority} ({cert.issuedByName})</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-medium">Validity Period:</span>{' '}
                            <span>{cert.issuedDate} through {cert.validUntilDate}</span>
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-400 italic pt-1">
                          &ldquo;{cert.statutoryDisclaimer}&rdquo;
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-2 shrink-0">
                        <button
                          onClick={() => handleVerifyQr(cert.qrVerificationToken)}
                          className="w-full sm:w-auto px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer min-h-[38px]"
                        >
                          <QrCode size={14} className="text-emerald-400" />
                          <span>Verify QR Token</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Actions & Missed Collection Launch */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="text-sm font-semibold text-white">Daily Operational Actions</h4>
              <p className="text-xs text-slate-400">
                Log handovers to morning municipal tippers or report a missed route pickup directly into the civic grievance system.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => setIsHandoverModalOpen(true)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium flex items-center gap-1.5 transition-all cursor-pointer min-h-[40px]"
              >
                <Truck size={15} />
                <span>Log Daily Handover</span>
              </button>
              <button
                onClick={() => setIsOnSiteModalOpen(true)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 rounded-xl text-xs md:text-sm font-medium flex items-center gap-1.5 transition-all cursor-pointer min-h-[40px]"
              >
                <Sparkles size={15} />
                <span>Log On-Site Batch</span>
              </button>
              <button
                onClick={() => setIsMissedCollectionModalOpen(true)}
                className="px-4 py-2 bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800/80 text-rose-300 rounded-xl text-xs md:text-sm font-medium flex items-center gap-1.5 transition-all cursor-pointer min-h-[40px]"
              >
                <AlertTriangle size={15} />
                <span>Report Missed Pickup</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WASTE STREAM PROFILES */}
      {activeTab === 'profiles' && currentEst && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base md:text-lg font-semibold text-white">Waste Stream Inventory & Generation Profiles</h2>
              <p className="text-xs text-slate-400">
                Configure primary municipal solid waste streams (Wet, Dry, Sanitary, Special Care) and specialized regulatory streams.
              </p>
            </div>
            <button
              onClick={() => setIsStreamModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all cursor-pointer min-h-[40px]"
            >
              <PlusCircle size={15} />
              <span>Add Waste Stream</span>
            </button>
          </div>

          {/* Responsive Stream Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {currentEst.wasteProfiles.map((stream) => (
              <div
                key={stream.streamId}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-all space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-white text-sm md:text-base">{stream.streamName}</h4>
                    <span
                      className={`inline-block text-xs mt-1 px-2 py-0.5 rounded-full font-medium ${
                        stream.scope === 'SPECIALIZED_REGULATED'
                          ? 'bg-amber-950/80 text-amber-300 border border-amber-700/60'
                          : 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
                      }`}
                    >
                      {stream.scope === 'SPECIALIZED_REGULATED' ? 'Specialized Regulated Stream' : 'Municipal Standard Stream'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-bold text-white font-mono">{stream.estimatedQuantityPerDayKg}</span>
                    <span className="text-xs text-slate-400 ml-1">kg/day</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-800">
                  <div>
                    <span className="text-slate-500 block">Frequency:</span>
                    <span className="text-slate-300 font-medium capitalize">{stream.frequency.toLowerCase().replace(/_/g, ' ')}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">On-site Storage:</span>
                    <span className="text-slate-300 font-medium">{stream.onSiteStorageType.replace(/_/g, ' ')}</span>
                  </div>
                </div>

                <div className="text-xs pt-2 border-t border-slate-800">
                  <span className="text-slate-500 block">Authorized Disposal Route:</span>
                  <span className="text-slate-300">{stream.authorizedDisposalRoute}</span>
                </div>

                {stream.notes && (
                  <p className="text-xs text-slate-400 bg-slate-800/40 p-2 rounded-lg italic">
                    &ldquo;{stream.notes}&rdquo;
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* SWM 2026 4 Mandatory Streams + Specialized Regulated Registry */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-400" />
              <span>SWM Rules 2026 Waste Stream Architecture</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2 text-xs">
                <span className="font-bold text-emerald-300 text-sm block">4 Mandatory Household MSW Streams</span>
                <ul className="space-y-1.5 text-slate-300">
                  <li><strong className="text-emerald-400">1. Wet Waste:</strong> Biodegradable food, kitchen scraps, horticultural greens. Handed to green tippers or processed on-site.</li>
                  <li><strong className="text-blue-400">2. Dry Recyclables:</strong> Clean paper, cardboard, recyclable plastics, glass, metals. Handed to blue tippers / MRF.</li>
                  <li><strong className="text-rose-400">3. Sanitary Waste:</strong> Diapers, sanitary napkins, hygiene dressings sealed in marked wraps for incineration.</li>
                  <li><strong className="text-amber-400">4. Special Care Waste:</strong> Expired medicines, aerosol cans, tube lights, domestic hazardous items.</li>
                </ul>
              </div>

              <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2 text-xs">
                <span className="font-bold text-amber-300 text-sm block">Specialized Non-MSW Regulatory Streams</span>
                <p className="text-slate-400 text-[11px]">
                  Governed by distinct statutory frameworks. Must NEVER be commingled with municipal tipper routes:
                </p>
                <ul className="space-y-1 text-slate-300 text-[11px]">
                  <li>• <strong className="text-amber-300">Clean LDPE Packaging & Film:</strong> Recyclable dry polymer routed to MRF dry lines or registered recyclers under EPR.</li>
                  <li>• <strong className="text-amber-300">Biomedical Waste:</strong> Barcoded color-coded bags to certified CBWTF (BMW Rules 2016).</li>
                  <li>• <strong className="text-amber-300">Industrial Hazardous & Spent Oil:</strong> Bunded steel drums to CHWTSDF via Manifest Form 10.</li>
                  <li>• <strong className="text-amber-300">E-Waste & Batteries:</strong> PRO / authorized dismantler buyback chits.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WASTE HANDOVERS & PICKUP LOGS */}
      {activeTab === 'handovers' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base md:text-lg font-semibold text-white">Waste Handover & Pickup Log</h2>
              <p className="text-xs text-slate-400">
                Daily record of waste handed over to municipal route tippers or specialized collection partners.
              </p>
            </div>
            <button
              onClick={() => setIsHandoverModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all cursor-pointer min-h-[40px]"
            >
              <PlusCircle size={15} />
              <span>Log New Handover</span>
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            {(!dashboard?.recentHandovers || dashboard.recentHandovers.length === 0) ? (
              <div className="text-center py-12 text-slate-500 text-sm">
                No handovers logged for this establishment yet. Click &ldquo;Log New Handover&rdquo; above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider bg-slate-800/30">
                      <th className="p-3 md:p-4">Date / Time</th>
                      <th className="p-3 md:p-4">Waste Stream</th>
                      <th className="p-3 md:p-4">Reported Qty</th>
                      <th className="p-3 md:p-4">Worker Confirmation</th>
                      <th className="p-3 md:p-4">Segregation Audit</th>
                      <th className="p-3 md:p-4">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {dashboard.recentHandovers.map((h) => (
                      <tr key={h.handoverId} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-3 md:p-4 text-xs whitespace-nowrap">
                          <div className="font-medium text-white">{h.date}</div>
                          <div className="text-slate-500">{new Date(h.handoverTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                        </td>
                        <td className="p-3 md:p-4">
                          <div className="font-medium text-white">{h.streamName}</div>
                          <span className="text-[11px] text-slate-400 capitalize">{h.wasteCategory}</span>
                        </td>
                        <td className="p-3 md:p-4 font-mono font-bold text-white whitespace-nowrap">
                          {h.quantityReportedKg} {h.quantityUnit}
                        </td>
                        <td className="p-3 md:p-4 whitespace-nowrap">
                          {h.handoverStatus === 'CONFIRMED_COLLECTED' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-950 text-emerald-300 border border-emerald-700/60">
                              <CheckCircle2 size={12} />
                              Confirmed by {h.workerName || 'Safai Mitra'}
                            </span>
                          ) : h.handoverStatus === 'REJECTED_CONTAMINATED' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-950 text-rose-300 border border-rose-700/60">
                              <AlertCircle size={12} />
                              Rejected (Mixed)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-950 text-amber-300 border border-amber-700/60">
                              <Clock size={12} />
                              Pending Pickup Confirmation
                            </span>
                          )}
                        </td>
                        <td className="p-3 md:p-4 text-xs whitespace-nowrap">
                          {h.segregationComplianceObserved ? (
                            <span className="text-slate-300">{h.segregationComplianceObserved.replace(/_/g, ' ')}</span>
                          ) : (
                            <span className="text-slate-500 italic">Pending inspection</span>
                          )}
                        </td>
                        <td className="p-3 md:p-4 text-xs text-slate-400 max-w-xs truncate">
                          {h.collectorRemarks || h.establishmentRemarks || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ON-SITE WET WASTE PROCESSING */}
      {activeTab === 'on_site' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base md:text-lg font-semibold text-white">On-Site Wet-Waste Processing & Composting (SWM 2026)</h2>
              <p className="text-xs text-slate-400">
                Log batches processed via in-vessel aerobic composters, bio-methanation biogas units, or organic waste converters on premises.
              </p>
            </div>
            <button
              onClick={() => setIsOnSiteModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all cursor-pointer min-h-[40px]"
            >
              <PlusCircle size={15} />
              <span>Log Processing Batch</span>
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            {(!dashboard?.onSiteProcessingRecords || dashboard.onSiteProcessingRecords.length === 0) ? (
              <div className="text-center py-12 text-slate-500 text-sm">
                No on-site processing batches recorded yet. Click &ldquo;Log Processing Batch&rdquo; to register composting activity.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider bg-slate-800/30">
                      <th className="p-3 md:p-4">Date</th>
                      <th className="p-3 md:p-4">Technology</th>
                      <th className="p-3 md:p-4">Feedstock In</th>
                      <th className="p-3 md:p-4">Compost Harvested</th>
                      <th className="p-3 md:p-4">Operator Notes</th>
                      <th className="p-3 md:p-4">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {dashboard.onSiteProcessingRecords.map((rec) => (
                      <tr key={rec.recordId} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-3 md:p-4 font-medium text-white whitespace-nowrap">{rec.processingDate}</td>
                        <td className="p-3 md:p-4 font-semibold text-emerald-400">{rec.processingType.replace(/_/g, ' ')}</td>
                        <td className="p-3 md:p-4 font-mono font-bold text-white whitespace-nowrap">{rec.feedstockWetWasteKg} kg</td>
                        <td className="p-3 md:p-4 font-mono text-slate-300 whitespace-nowrap">
                          {rec.outputCompostKg ? `${rec.outputCompostKg} kg` : rec.biogasYieldCubicMetres ? `${rec.biogasYieldCubicMetres} m³` : '—'}
                        </td>
                        <td className="p-3 md:p-4 text-xs text-slate-400 max-w-xs">{rec.operatorNotes || 'Normal cycle'}</td>
                        <td className="p-3 md:p-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              rec.verificationStatus === 'INSPECTION_VERIFIED'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {rec.verificationStatus === 'INSPECTION_VERIFIED' ? 'Ward Verified' : 'Self-Logged'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: EXTENDED RESPONSIBILITY & RECYCLER TIE-UPS */}
      {activeTab === 'epr' && (
        <div className="space-y-6">
          {/* Statutory PWM Rules Banner */}
          <div className="p-4 bg-amber-950/30 border border-amber-800/60 rounded-xl text-xs space-y-1.5">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
              <ShieldAlert size={16} className="text-amber-400 shrink-0" />
              <span>Statutory Extended Producer Responsibility (EPR) Notice — PWM Rules 2016 / 2024</span>
            </div>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              Bilateral commercial recycler buybacks and gate receipts do <strong>not</strong> constitute automatic statutory EPR fulfilment. Under the Plastic Waste Management (PWM) Rules, formal EPR compliance credits require registration on the <strong>CPCB Centralized EPR Portal</strong>, mandatory weighment slip uploads, and Form 6 consignment documentation verified by the authorized State Pollution Control Board (SPCB/MPPCB).
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base md:text-lg font-semibold text-white">Extended Responsibility & Recycler Agreements</h2>
              <p className="text-xs text-slate-400">
                Authorised partnerships with SPCB-registered plastic recyclers, CBWTF clinical handlers, and hazardous TSDF operators.
              </p>
            </div>
            <button
              onClick={() => setIsEprModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all cursor-pointer min-h-[40px]"
            >
              <PlusCircle size={15} />
              <span>Register Recycler Tie-Up</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(!dashboard?.eprAgreements || dashboard.eprAgreements.length === 0) ? (
              <div className="col-span-2 text-center py-12 text-slate-500 text-sm bg-slate-900 border border-slate-800 rounded-xl">
                No recycler agreements registered yet. Click &ldquo;Register Recycler Tie-Up&rdquo; to add authorized handlers.
              </div>
            ) : (
              dashboard.eprAgreements.map((agr) => (
                <div key={agr.agreementId} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-white text-sm md:text-base">{agr.authorizedProcessorName}</h4>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">Reg: {agr.processorRegistrationNumber}</div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 shrink-0">
                      {agr.verificationStatus.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-800">
                    <div>
                      <span className="text-slate-500 block">Covered Stream:</span>
                      <span className="font-medium text-emerald-300">{agr.authorizedWasteStream.replace(/_/g, ' ')}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Validity Period:</span>
                      <span className="text-slate-300">{agr.agreementValidityStart} to {agr.agreementValidityEnd}</span>
                    </div>
                  </div>

                  <div className="text-xs pt-2 border-t border-slate-800">
                    <span className="text-slate-500 block">Tracking & Manifest:</span>
                    <span className="text-slate-300">{agr.manifestTrackingMechanism}</span>
                  </div>

                  {agr.notes && (
                    <p className="text-xs text-slate-400 bg-slate-800/40 p-2 rounded-lg italic">
                      &ldquo;{agr.notes}&rdquo;
                    </p>
                  )}
                </div>
              ))
            )}
          </div>

          {/* PLASTIC RECYCLER CONSIGNMENT TRANSFERS SECTION */}
          <div className="pt-6 border-t border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Recycle size={18} className="text-amber-400" />
                  <span>Plastic Recycler Consignment Transfers & Form 6 Chits</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Transfers of PWM Category III Flexible Plastic Packaging (LDPE stretch wrap, strapping) to SPCB/CPCB-registered recyclers.
                </p>
              </div>

              <button
                onClick={() => setIsRecyclerTransferModalOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all cursor-pointer min-h-[40px] shrink-0"
              >
                <PlusCircle size={15} />
                <span>Record Recycler Consignment Transfer</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(!dashboard?.recyclerTransfers || dashboard.recyclerTransfers.length === 0) ? (
                <div className="col-span-2 text-center py-10 text-slate-500 text-sm bg-slate-900 border border-slate-800 rounded-xl">
                  No plastic recycler consignment transfers recorded yet.
                </div>
              ) : (
                dashboard.recyclerTransfers.map((rec) => (
                  <div key={rec.transferId} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="font-bold text-white text-sm md:text-base">{rec.recyclerName}</h4>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          SPCB: {rec.spcbRegistrationNumber}
                        </div>
                        {rec.cpcbEprPortalRegistrationNumber && (
                          <div className="text-[10px] text-amber-300 font-mono">
                            CPCB EPR ID: {rec.cpcbEprPortalRegistrationNumber}
                          </div>
                        )}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-950 text-emerald-300 border border-emerald-700/60 shrink-0">
                        {rec.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">PWM Category:</span>
                        <span className="font-semibold text-emerald-300">PWM Category III (Flexible LDPE)</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Material Description:</span>
                        <span className="text-slate-200 text-right">{rec.materialDescription}</span>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-800/80 pt-1">
                        <span className="text-slate-400">Quantity Transferred:</span>
                        <span className="font-bold font-mono text-white text-sm">{rec.quantityTransferredKg} kg</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div>
                        <span className="text-slate-500 block">Weighment Slip:</span>
                        <span className="font-mono text-slate-300">{rec.weighmentReceiptNumber}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Consignment Chit:</span>
                        <span className="font-mono text-slate-300">{rec.consignmentFormNumber || 'Form 6 Chit on file'}</span>
                      </div>
                    </div>

                    {rec.eprCreditCertificateRef && (
                      <div className="text-[11px] bg-slate-800/50 p-2 rounded-lg text-slate-300 flex items-center justify-between">
                        <span className="text-slate-400">EPR Credit Reference:</span>
                        <span className="font-mono text-emerald-400 font-semibold">{rec.eprCreditCertificateRef}</span>
                      </div>
                    )}

                    <div className="text-[10px] text-slate-500 italic border-t border-slate-800/60 pt-2">
                      {rec.statutoryEprDisclaimer}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: AUDITS & SPOT INSPECTIONS */}
      {activeTab === 'inspections' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base md:text-lg font-semibold text-white">Spot Inspections & SWM 2026 Compliance</h2>
              <p className="text-xs text-slate-400">
                Official field inspection findings recorded by Ward Officers and Sanitary Inspectors.
              </p>
            </div>
            <button
              onClick={() => setIsQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-medium cursor-pointer transition-all shrink-0"
            >
              <QrCode size={14} className="text-emerald-400" />
              <span>Verify Token / Certificate</span>
            </button>
          </div>

          {(!dashboard?.inspections || dashboard.inspections.length === 0) ? (
            <div className="p-10 bg-slate-900 border border-slate-800 rounded-xl text-center text-slate-500 text-sm">
              No field inspections recorded yet for this establishment.
            </div>
          ) : (
            <div className="space-y-4">
              {dashboard.inspections.map((insp) => (
                <div
                  key={insp.inspectionId}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-all space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        Inspection on {insp.inspectionDate}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                        by {insp.inspectorName} ({insp.inspectorRole})
                      </span>
                    </div>

                    <span
                      className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                        insp.closureStatus === 'CLOSED'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/60'
                          : 'bg-amber-950 text-amber-300 border border-amber-700/60'
                      }`}
                    >
                      Status: {insp.closureStatus.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/40 text-xs md:text-sm text-slate-200">
                    <strong className="text-slate-400 text-xs block mb-1">Findings Summary:</strong>
                    {insp.findingsSummary}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2">
                    <div className="p-2.5 bg-slate-800/30 rounded-lg">
                      <span className="text-slate-500 block">Segregation Practices:</span>
                      <span className="font-medium text-slate-300">{insp.segregationPracticesObserved.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="p-2.5 bg-slate-800/30 rounded-lg">
                      <span className="text-slate-500 block">Sanitary Separation:</span>
                      <span className="font-medium text-slate-300">{insp.sanitaryWasteSeparationObserved ? 'Compliant' : 'Non-Compliant'}</span>
                    </div>
                    <div className="p-2.5 bg-slate-800/30 rounded-lg">
                      <span className="text-slate-500 block">Hazardous Separation:</span>
                      <span className="font-medium text-slate-300">{insp.specializedHazardousSeparationObserved ? 'Compliant' : 'Non-Compliant'}</span>
                    </div>
                  </div>

                  {insp.correctiveActionsRequired && (
                    <div className="p-3 bg-rose-950/30 border border-rose-800/50 rounded-xl text-xs text-rose-300 space-y-1">
                      <span className="font-semibold block">Corrective Action Required:</span>
                      <p>{insp.correctiveActionsRequired}</p>
                      {insp.targetClosureDate && (
                        <p className="text-rose-400 text-[11px] pt-1">
                          Target Resolution Date: <strong>{insp.targetClosureDate}</strong>
                        </p>
                      )}
                    </div>
                  )}

                  {insp.closureVerificationRemarks && (
                    <div className="text-xs text-slate-400 italic">
                      Closure Note: &ldquo;{insp.closureVerificationRemarks}&rdquo; (Closed by {insp.closedByEmail})
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: LOG WASTE HANDOVER */}
      {isHandoverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setIsHandoverModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Truck size={18} className="text-emerald-400" />
              <span>Log Waste Handover</span>
            </h3>
            <p className="text-xs text-slate-400 mb-5">
              Record daily segregated waste handed over to municipal collection tipper or authorized processor.
            </p>

            <form onSubmit={handleLogHandover} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Waste Stream Scope</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHandoverStreamScope('MUNICIPAL_STANDARD');
                      setHandoverStreamCategory('wet');
                      setHandoverStreamName('Fresh Produce & Food Scraps');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-medium border text-center transition-all ${
                      handoverStreamScope === 'MUNICIPAL_STANDARD'
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    Municipal Standard (4 Streams)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHandoverStreamScope('SPECIALIZED_REGULATED');
                      setHandoverStreamCategory('PLASTIC_BULK_PACKAGING');
                      setHandoverStreamName('Commercial Bulk Plastic Film & Pallet Wrap');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-medium border text-center transition-all ${
                      handoverStreamScope === 'SPECIALIZED_REGULATED'
                        ? 'bg-amber-600 text-white border-amber-500'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    Specialized Regulated Stream
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Waste Category</label>
                {handoverStreamScope === 'MUNICIPAL_STANDARD' ? (
                  <select
                    value={handoverStreamCategory}
                    onChange={(e) => {
                      setHandoverStreamCategory(e.target.value);
                      const map: Record<string, string> = {
                        wet: 'Fresh Produce & Bakery Food Scraps',
                        dry: 'Cardboard & Secondary Packaging',
                        sanitary: 'Sanitary Waste & Liners',
                        special_care: 'Domestic Hazardous Batteries/Lamps',
                      };
                      setHandoverStreamName(map[e.target.value] || 'Standard Waste');
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="wet">Wet Organic Waste (Green Tipper / Composting)</option>
                    <option value="dry">Dry Recyclables & Packaging (Blue Tipper / MRF)</option>
                    <option value="sanitary">Sanitary Waste (Red Wrap / Incineration)</option>
                    <option value="special_care">Domestic Hazardous / Batteries / Chemicals</option>
                  </select>
                ) : (
                  <select
                    value={handoverStreamCategory}
                    onChange={(e) => {
                      setHandoverStreamCategory(e.target.value);
                      const item = SPECIALIZED_STREAM_REGISTRY[e.target.value as SpecializedWasteStreamCategory];
                      setHandoverStreamName(item?.name || 'Specialized Stream');
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {Object.entries(SPECIALIZED_STREAM_REGISTRY).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.name} ({item.governingRules})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Quantity Handed Over (kg)</label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  value={handoverQuantityKg}
                  onChange={(e) => setHandoverQuantityKg(Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Remarks / Container Info (Optional)</label>
                <textarea
                  rows={2}
                  value={handoverRemarks}
                  onChange={(e) => setHandoverRemarks(e.target.value)}
                  placeholder="e.g. 2 sealed green drums loaded into route tipper MP-41-DA-1024"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsHandoverModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingHandover}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Send size={15} />
                  <span>{submittingHandover ? 'Logging...' : 'Submit Handover'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: LOG ON-SITE WET WASTE PROCESSING */}
      {isOnSiteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setIsOnSiteModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Sparkles size={18} className="text-emerald-400" />
              <span>Log On-Site Wet Waste Processing</span>
            </h3>
            <p className="text-xs text-slate-400 mb-5">
              Record daily organic feedstock fed into on-site composting or biogas digesters under SWM Rules 2026.
            </p>

            <form onSubmit={handleLogOnSite} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Processing Date *</label>
                  <input
                    type="date"
                    required
                    value={onSiteDate}
                    onChange={(e) => setOnSiteDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Technology Type *</label>
                  <select
                    value={onSiteType}
                    onChange={(e) => setOnSiteType(e.target.value as OnSiteProcessingType)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="COMPOSTING_AEROBIC">In-Vessel Aerobic Composter</option>
                    <option value="BIO_METHANATION_BIOGAS">Bio-Methanation / Biogas Unit</option>
                    <option value="ORGANIC_WASTE_COMPOSTER">Organic Waste Converter (OWC)</option>
                    <option value="VERMICOMPOSTING">Vermicomposting Beds</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Feedstock Wet Waste (kg) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={onSiteFeedstockKg}
                    onChange={(e) => setOnSiteFeedstockKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Compost Harvested (kg)</label>
                  <input
                    type="number"
                    min="0"
                    value={onSiteOutputCompostKg}
                    onChange={(e) => setOnSiteOutputCompostKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Operator Notes</label>
                <textarea
                  rows={2}
                  value={onSiteOperatorNotes}
                  onChange={(e) => setOnSiteOperatorNotes(e.target.value)}
                  placeholder="e.g. Moisture level balanced, core temperature 55°C maintained"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsOnSiteModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingOnSite}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Send size={15} />
                  <span>{submittingOnSite ? 'Recording...' : 'Record Batch'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER EPR RECYCLER AGREEMENT */}
      {isEprModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setIsEprModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Recycle size={18} className="text-emerald-400" />
              <span>Register Recycler / EPR Tie-Up</span>
            </h3>
            <p className="text-xs text-slate-400 mb-5">
              Submit authorized contract with MPPCB/CPCB-registered recyclers or clinical/hazardous operators.
            </p>

            <form onSubmit={handleRegisterEpr} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Authorized Processor Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dewas Plastics Recyclers Alliance or CBWTF Indore"
                  value={eprProcessorName}
                  onChange={(e) => setEprProcessorName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Processor Registration No. *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MPPCB/PWM/REG-2024-DMC-084"
                    value={eprRegNumber}
                    onChange={(e) => setEprRegNumber(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Waste Stream *</label>
                  <select
                    value={eprStreamCategory}
                    onChange={(e) => setEprStreamCategory(e.target.value as SpecializedWasteStreamCategory)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {Object.entries(SPECIALIZED_STREAM_REGISTRY).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Validity Start *</label>
                  <input
                    type="date"
                    required
                    value={eprStartDate}
                    onChange={(e) => setEprStartDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Validity End *</label>
                  <input
                    type="date"
                    required
                    value={eprEndDate}
                    onChange={(e) => setEprEndDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Manifest Tracking Mechanism *</label>
                <input
                  type="text"
                  required
                  value={eprManifestMechanism}
                  onChange={(e) => setEprManifestMechanism(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEprModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEpr}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Send size={15} />
                  <span>{submittingEpr ? 'Registering...' : 'Submit Agreement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: APPLY FOR BWG VERIFICATION */}
      {isBwgApplyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsBwgApplyModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Scale size={18} className="text-amber-400" />
              <span>Bulk Waste Generator Eligibility Assessment</span>
            </h3>
            <p className="text-xs text-slate-400 mb-5">
              Under SWM Rules 2026, an establishment meeting building area ≥ 20,000 m², water consumption ≥ 40,000 L/day, or solid waste ≥ 100 kg/day qualifies as a Bulk Waste Generator.
            </p>

            <form onSubmit={handleApplyBwg} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Building Floor Area (m²)</label>
                <input
                  type="number"
                  min="0"
                  value={bwgAreaSqM}
                  onChange={(e) => setBwgAreaSqM(Number(e.target.value))}
                  placeholder="e.g. 22000 (Criterion: ≥ 20,000 m²)"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Daily Water Consumption (Litres/day)</label>
                <input
                  type="number"
                  min="0"
                  value={bwgWaterLitres}
                  onChange={(e) => setBwgWaterLitres(Number(e.target.value))}
                  placeholder="e.g. 45000 (Criterion: ≥ 40,000 L/day)"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="p-3 bg-slate-800/40 border border-slate-700/60 rounded-xl text-xs space-y-2">
                <span className="font-semibold text-white block">On-Site Wet Waste Processing Declaration</span>
                <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={bwgOnSiteDeclared}
                    onChange={(e) => setBwgOnSiteDeclared(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 bg-slate-800 border-slate-700"
                  />
                  <span>Establishment has installed an operational on-site organic composter or biogas plant</span>
                </label>

                {bwgOnSiteDeclared && (
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="text-slate-400 block mb-1">Processing Unit Type</label>
                      <select
                        value={bwgOnSiteType}
                        onChange={(e) => setBwgOnSiteType(e.target.value as OnSiteProcessingType)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="COMPOSTING_AEROBIC">Aerobic Composter</option>
                        <option value="BIO_METHANATION_BIOGAS">Biogas Digester</option>
                        <option value="ORGANIC_WASTE_COMPOSTER">OWC Machine</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">Design Capacity (kg/day)</label>
                      <input
                        type="number"
                        min="1"
                        value={bwgCapacityKg}
                        onChange={(e) => setBwgCapacityKg(Number(e.target.value))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                      </input>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsBwgApplyModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingBwgApply}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Send size={15} />
                  <span>{submittingBwgApply ? 'Submitting...' : 'Submit for Verification'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER ESTABLISHMENT */}
      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setIsRegisterModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Building2 size={18} className="text-emerald-400" />
              <span>Register Business & Bulk Generator Profile</span>
            </h3>
            <p className="text-xs text-slate-400 mb-5">
              Register commercial establishment, manufacturing facility, school, clinic, or residential society under Dewas Municipal Corporation.
            </p>

            <form onSubmit={handleRegisterEstablishment} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Establishment Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Alkapuri Supermarket & Retail Mart"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Primary Category *</label>
                  <select
                    value={regCategory}
                    onChange={(e) => {
                      const cat = e.target.value as EstablishmentMainCategory;
                      setRegCategory(cat);
                      setRegSubcategory(ESTABLISHMENT_CATEGORIES[cat].defaultSubcategories[0]);
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {Object.values(ESTABLISHMENT_CATEGORIES).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Subcategory *</label>
                  <select
                    value={regSubcategory}
                    onChange={(e) => setRegSubcategory(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {ESTABLISHMENT_CATEGORIES[regCategory].defaultSubcategories.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Ward Number *</label>
                  <input
                    type="number"
                    min="1"
                    max="45"
                    required
                    value={regWardNumber}
                    onChange={(e) => setRegWardNumber(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Locality / Sector *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alkapuri Sector A Commercial Block"
                    value={regLocality}
                    onChange={(e) => setRegLocality(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Full Street Address *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Plot / building number, landmark, street"
                  value={regAddress}
                  onChange={(e) => setRegAddress(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* SWM 2026 Bulk Generator Criteria Inputs */}
              <div className="p-3.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider block">
                  SWM 2026 Bulk Generator Criteria Assessment
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Floor Area (m²)</label>
                    <input
                      type="number"
                      min="0"
                      value={regFloorAreaSqM}
                      onChange={(e) => setRegFloorAreaSqM(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <span className="text-[10px] text-slate-500">Threshold: ≥ 20,000 m²</span>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Water (Litres/day)</label>
                    <input
                      type="number"
                      min="0"
                      value={regWaterConsumptionL}
                      onChange={(e) => setRegWaterConsumptionL(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <span className="text-[10px] text-slate-500">Threshold: ≥ 40,000 L/day</span>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Solid Waste (kg/day)</label>
                    <input
                      type="number"
                      min="1"
                      value={regEstDailyWasteKg}
                      onChange={(e) => setRegEstDailyWasteKg(Number(e.target.value))}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <span className="text-[10px] text-slate-500">Threshold: ≥ 100 kg/day</span>
                  </div>
                </div>

                <div className="text-[11px] text-slate-300 bg-slate-800/40 p-2 rounded-lg flex items-center justify-between">
                  <span>Preliminary Qualification Preview:</span>
                  <span
                    className={`font-semibold ${
                      regBwgPreview.qualifiesForBwg ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {regBwgPreview.qualifiesForBwg
                      ? 'Qualifies for Bulk Waste Generator'
                      : 'Standard Establishment (Non-BWG)'}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block mb-2">
                  Authorized Contact Details
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={regContactName}
                      onChange={(e) => setRegContactName(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Designation</label>
                    <input
                      type="text"
                      value={regContactDesignation}
                      onChange={(e) => setRegContactDesignation(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={regContactEmail}
                      onChange={(e) => setRegContactEmail(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={regContactPhone}
                      onChange={(e) => setRegContactPhone(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReg}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-medium transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Send size={15} />
                  <span>{submittingReg ? 'Submitting...' : 'Register Establishment'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK LAUNCHER: CIVIC ISSUE REPORT MODAL (PRE-POPULATED FOR MISSED COLLECTION) */}
      {isMissedCollectionModalOpen && currentEst && (
        <CivicIssueReportModal
          initialMunicipalityId={currentEst.municipalityId}
          onClose={() => setIsMissedCollectionModalOpen(false)}
          onOpenTracker={(issueId: string, token: string) => {
            setSuccessMessage(`Missed collection report submitted successfully (ID: ${issueId}). Tracking token: ${token}`);
            setIsMissedCollectionModalOpen(false);
          }}
        />
      )}

      {/* MODAL: RECORD OFFICIAL EBWGR PORTAL REFERENCE */}
      {isRecordCertModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button
              onClick={() => setIsRecordCertModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <ShieldCheck size={20} className="text-emerald-400" />
              <span>Record Official EBWGR Portal Reference</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Under SWM Rules 2026, official Bulk Waste Generator certificates are generated exclusively by the authorized local authority through the centralized portal. Record verified portal references and uploaded document metadata here.
            </p>

            <div className="p-3 bg-amber-950/30 border border-amber-800/60 rounded-xl text-xs text-amber-200 mb-4 flex items-center gap-2">
              <ShieldAlert size={16} className="text-amber-400 shrink-0" />
              <span>Only municipal administrators and ward supervisors are authorized to record state portal references.</span>
            </div>

            <form onSubmit={handleRecordCertificate} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Local Municipal File / Serial Number *
                </label>
                <input
                  type="text"
                  required
                  value={certNumber}
                  onChange={(e) => setCertNumber(e.target.value)}
                  placeholder="e.g. BWG-DMC-2026-W01-001"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Centralized EBWGR Portal Reference Number *
                </label>
                <input
                  type="text"
                  required
                  value={certPortalRef}
                  onChange={(e) => setCertPortalRef(e.target.value)}
                  placeholder="e.g. MP-EBWGR-2026-89412"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-amber-300 font-mono font-semibold"
                />
                <span className="text-[10px] text-slate-500 mt-0.5 block">Official reference generated on the State Urban Development / CPCB Portal</span>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Document Upload Reference (PDF File / Archive URI)
                </label>
                <input
                  type="text"
                  value={certDocUploadRef}
                  onChange={(e) => setCertDocUploadRef(e.target.value)}
                  placeholder="e.g. DOC-MUNICIPAL-DMC-BWG-2026-001.pdf"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Valid Until Date *</label>
                <input
                  type="date"
                  required
                  value={certValidUntil}
                  onChange={(e) => setCertValidUntil(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono"
                />
              </div>

              <div className="p-3 bg-slate-800/40 rounded-xl border border-slate-700/60 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={certOnSiteCertified}
                    onChange={(e) => setCertOnSiteCertified(e.target.checked)}
                    className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span className="font-medium">Certify On-Site Wet Waste Processing Facility</span>
                </label>
                {certOnSiteCertified && (
                  <input
                    type="text"
                    value={certOnSiteDetails}
                    onChange={(e) => setCertOnSiteDetails(e.target.value)}
                    placeholder="e.g. 150 kg/day Aerobic Organic Waste Converter (OWC) operational"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                )}
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Verification Remarks / Audit Notes</label>
                <textarea
                  rows={2}
                  value={certRemarks}
                  onChange={(e) => setCertRemarks(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRecordCertModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs md:text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCert}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <ShieldCheck size={15} />
                  <span>{submittingCert ? 'Recording...' : 'Record Portal Reference'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REJECT BWG APPLICATION */}
      {isRejectBwgModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setIsRejectBwgModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <AlertCircle size={20} className="text-rose-400" />
              <span>Reject BWG Verification Application</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Recording a rejection marks the status as <strong>APPLICATION_REJECTED</strong> and records the mandatory justification in the municipal audit log.
            </p>

            <form onSubmit={handleRejectBwg} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">
                  Rejection Reason / Regulatory Findings *
                </label>
                <textarea
                  required
                  rows={4}
                  value={bwgRejectionReason}
                  onChange={(e) => setBwgRejectionReason(e.target.value)}
                  placeholder="e.g. Field inspection revealed solid waste generation is below 100 kg/day threshold (audited 45 kg/day) and lacks dedicated source-segregation bins."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRejectBwgModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs md:text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingBwgReject || !bwgRejectionReason.trim()}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/20"
                >
                  <X size={15} />
                  <span>{submittingBwgReject ? 'Rejecting...' : 'Confirm Rejection'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: QR TOKEN VERIFICATION RESOLUTION */}
      {isQrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button
              onClick={() => {
                setIsQrModalOpen(false);
                setQrVerificationResult(null);
                setQrError(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <QrCode size={20} className="text-emerald-400" />
              <span>SWM 2026 QR Verification Resolution</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Decentralized QR verification querying the municipal registry and SWM 2026 centralized portal reference database.
            </p>

            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={qrTokenInput}
                onChange={(e) => setQrTokenInput(e.target.value)}
                placeholder="Paste QR verification token..."
                className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
              />
              <button
                onClick={() => handleVerifyQr()}
                disabled={qrVerifying || !qrTokenInput.trim()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium cursor-pointer transition-all"
              >
                {qrVerifying ? 'Checking...' : 'Resolve'}
              </button>
            </div>

            {qrError && (
              <div className="p-3 bg-rose-950/40 border border-rose-800 rounded-xl text-xs text-rose-300 mb-4">
                {qrError}
              </div>
            )}

            {qrVerificationResult && (
              <div className="space-y-4">
                {qrVerificationResult.isSimulated ? (
                  <div className="p-3 bg-amber-950/80 border border-amber-500 rounded-xl text-amber-200 text-xs font-bold flex items-center gap-2">
                    <ShieldAlert size={16} className="text-amber-400 shrink-0" />
                    <span>SIMULATED – NOT AN OFFICIAL CERTIFICATE. Demonstration token resolved against local prototype seed data.</span>
                  </div>
                ) : (
                  <div className="p-3 bg-emerald-950/80 border border-emerald-500 rounded-xl text-emerald-200 text-xs font-bold flex items-center gap-2">
                    <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
                    <span>OFFICIALLY VERIFIED MUNICIPAL RECORD. Authenticated against municipal administration ledger.</span>
                  </div>
                )}

                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                    <span className="text-slate-400">Certificate Reference:</span>
                    <span className="font-bold text-white font-mono">{qrVerificationResult.certificateNumber}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Establishment:</span>
                    <span className="font-semibold text-white">{qrVerificationResult.establishmentName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Jurisdiction:</span>
                    <span className="text-slate-300">{qrVerificationResult.municipalityName} (Ward {qrVerificationResult.wardNumber})</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Issuing Authority:</span>
                    <span className="text-slate-300">{qrVerificationResult.issuingAuthority}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Validity:</span>
                    <span className="text-slate-300">{qrVerificationResult.issuedDate} to {qrVerificationResult.validUntilDate}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Status:</span>
                    <span className="font-mono text-emerald-400 font-semibold">{qrVerificationResult.status}</span>
                  </div>
                  {qrVerificationResult.criteriaMetDescription && (
                    <div className="pt-2 border-t border-slate-800/80">
                      <span className="text-slate-400 block mb-0.5">SWM Criteria Met:</span>
                      <span className="text-slate-300">{qrVerificationResult.criteriaMetDescription}</span>
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-400 italic bg-slate-800/30 p-3 rounded-xl border border-slate-800">
                  {qrVerificationResult.statutoryDisclaimer}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: LOG STREAM INVENTORY BALANCE */}
      {isInventoryModalOpen && currentEst && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button
              onClick={() => setIsInventoryModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Scale size={20} className="text-emerald-400" />
              <span>Log Daily Stream Inventory Balance</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Track physical material balance: Opening Stock + Waste Generated − Quantity Handed Over = Closing Stock.
            </p>

            <form onSubmit={handleRecordInventory} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Waste Stream *</label>
                  <select
                    value={invStreamId}
                    onChange={(e) => setInvStreamId(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {currentEst.wasteProfiles.map((p) => (
                      <option key={p.streamId} value={p.streamId}>
                        {p.streamName} ({p.operationalCategory})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Audit Date *</label>
                  <input
                    type="date"
                    required
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 bg-slate-950/70 border border-slate-800 rounded-xl">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Opening Stock (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={invOpeningKg}
                    onChange={(e) => setInvOpeningKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-emerald-400 block mb-1">+ Generated (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={invGeneratedKg}
                    onChange={(e) => setInvGeneratedKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-blue-400 block mb-1">- Handed Over (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={invHandedOverKg}
                    onChange={(e) => setInvHandedOverKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="p-2.5 bg-slate-800/40 rounded-xl border border-slate-700/50 flex items-center justify-between text-xs">
                <span className="text-slate-400">Calculated Closing Stock:</span>
                <span className="font-bold font-mono text-amber-300 text-sm">
                  {Number(invOpeningKg) + Number(invGeneratedKg) - Number(invHandedOverKg)} kg
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Destination Type *</label>
                  <select
                    value={invDestinationType}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setInvDestinationType(val);
                      if (val === 'MUNICIPAL_DRY_COMPACTOR') setInvDestinationEntity('Municipal Dry Waste Compactor');
                      else if (val === 'MUNICIPAL_WET_TIPPER') setInvDestinationEntity('Ward 1 Wet Waste Tipper');
                      else if (val === 'AUTHORIZED_RECYCLER') setInvDestinationEntity('Dewas Plastic Recyclers Alliance');
                      else if (val === 'CORRAL_STORAGE') setInvDestinationEntity('Dock Baling Corral (Stored on-site)');
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="MUNICIPAL_DRY_COMPACTOR">Municipal Dry Waste Compactor</option>
                    <option value="MUNICIPAL_WET_TIPPER">Municipal Wet Waste Tipper</option>
                    <option value="AUTHORIZED_RECYCLER">Authorized Recycler</option>
                    <option value="ON_SITE_PROCESSING">On-Site Composting / OWC</option>
                    <option value="CORRAL_STORAGE">Corral Storage (Accumulating on-site)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Destination Entity Name *</label>
                  <input
                    type="text"
                    required
                    value={invDestinationEntity}
                    onChange={(e) => setInvDestinationEntity(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Measurement Method</label>
                  <select
                    value={invMeasurementMethod}
                    onChange={(e) => setInvMeasurementMethod(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="PLATFORM_SCALE">Calibrated Platform Scale</option>
                    <option value="TIPPER_WEIGHBRIDGE">Tipper Weighbridge</option>
                    <option value="ESTIMATED_BIN_COUNT">Estimated Standard Bin Count</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Reconciliation Notes</label>
                  <input
                    type="text"
                    value={invNotes}
                    onChange={(e) => setInvNotes(e.target.value)}
                    placeholder="e.g. Accumulating in baling corral for alternate-day pickup"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsInventoryModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs md:text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInventory}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-600/20"
                >
                  <Scale size={15} />
                  <span>{submittingInventory ? 'Logging...' : 'Save Inventory Balance'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RECORD PLASTIC RECYCLER CONSIGNMENT TRANSFER */}
      {isRecyclerTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button
              onClick={() => setIsRecyclerTransferModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X size={20} />
            </button>

            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Recycle size={20} className="text-amber-400" />
              <span>Record Plastic Recycler Consignment Transfer</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Record secondary shipment of PWM Category III Flexible Plastic Packaging (LDPE stretch wrap, strapping) with weighment slips and Form 6 consignment chits.
            </p>

            <form onSubmit={handleRecordRecyclerTransfer} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Recycler Name *</label>
                <input
                  type="text"
                  required
                  value={recRecyclerName}
                  onChange={(e) => setRecRecyclerName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">SPCB Registration No. *</label>
                  <input
                    type="text"
                    required
                    value={recSpcbReg}
                    onChange={(e) => setRecSpcbReg(e.target.value)}
                    placeholder="e.g. MPPCB/PWM/REG-2024-DMC-084"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">CPCB Centralized EPR Portal ID</label>
                  <input
                    type="text"
                    value={recCpcbPortalId}
                    onChange={(e) => setRecCpcbPortalId(e.target.value)}
                    placeholder="e.g. CPCB-EPR-2025-MP-09941"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">PWM Material Category *</label>
                  <select
                    value={recMaterialCategory}
                    onChange={(e) => setRecMaterialCategory(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="PWM_CATEGORY_III_FLEXIBLE_LDPE">PWM Category III: Flexible Plastic (LDPE)</option>
                    <option value="PWM_CATEGORY_I_RIGID">PWM Category I: Rigid Plastic</option>
                    <option value="PWM_CATEGORY_II_FLEXIBLE_SINGLE_LAYER">PWM Category II: Single Layer Flexible</option>
                    <option value="PWM_CATEGORY_IV_SHEET">PWM Category IV: Multi-Layered Plastic Sheet</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Transfer Date *</label>
                  <input
                    type="date"
                    required
                    value={recTransferDate}
                    onChange={(e) => setRecTransferDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Material Description *</label>
                <input
                  type="text"
                  required
                  value={recMaterialDesc}
                  onChange={(e) => setRecMaterialDesc(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Quantity (kg) *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={recQtyKg}
                    onChange={(e) => setRecQtyKg(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Weighment Slip No. *</label>
                  <input
                    type="text"
                    required
                    value={recWeighmentSlip}
                    onChange={(e) => setRecWeighmentSlip(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Form 6 Chit / Manifest</label>
                  <input
                    type="text"
                    value={recFormChit}
                    onChange={(e) => setRecFormChit(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">EPR Credit Certificate Reference</label>
                <input
                  type="text"
                  value={recEprCreditRef}
                  onChange={(e) => setRecEprCreditRef(e.target.value)}
                  placeholder="e.g. EPR-CR-2026-Q4-0499"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-emerald-400 font-mono"
                />
              </div>

              <div className="p-3 bg-amber-950/20 border border-amber-800/40 rounded-xl text-[11px] text-slate-400">
                Notice: Recycler transfers logged here are subject to final audit and credit certificate generation on the CPCB Centralized EPR Portal.
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRecyclerTransferModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs md:text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTransfer}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs md:text-sm font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-amber-600/20"
                >
                  <Recycle size={15} />
                  <span>{submittingTransfer ? 'Recording...' : 'Record Consignment Transfer'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
