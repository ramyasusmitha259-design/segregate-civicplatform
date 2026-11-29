/**
 * Segregate V1 - Telemetry Analytics Aggregator Service.
 * Provides pure mathematical aggregation for product owner analytics from
 * durable Firestore telemetry events or server cache buffers.
 *
 * Privacy & Audit Guarantees:
 * - Deduplicates events by unique event ID or composite signature.
 * - Enforces zero-trust separation between user claimed actions vs verified collector audits.
 * - Handles date boundary filtering (startDate, endDate).
 * - Operates client-side or server-side without privileged credentials.
 */

import {
  StoredTelemetryEvent,
  AnalyticsDashboardReport,
} from '../types/telemetry';

function getMetadataComparisonKey(meta?: any): string {
  if (!meta || typeof meta !== 'object') return '';
  try {
    const keys = Object.keys(meta).sort();
    const clean: Record<string, any> = {};
    for (const k of keys) {
      if (meta[k] !== undefined) {
        clean[k] = meta[k];
      }
    }
    return JSON.stringify(clean);
  } catch {
    return '';
  }
}

export function computeAnalyticsReport(
  rawEvents: StoredTelemetryEvent[],
  adminEmail: string,
  startDateParam?: string,
  endDateParam?: string
): AnalyticsDashboardReport {
  // 1. Deduplicate events
  // Primary: Canonical event ID (shared across both Firestore and Express sinks)
  // Secondary: Conservative legacy fallback for records with different IDs.
  // We do NOT unconditionally merge on (sessionId, clientTimestamp, eventType) alone;
  // we verify visitorId, durationMs, and identical metadata signature to protect distinct events.
  const seenCanonicalIds = new Set<string>();
  const seenLegacySignatures = new Set<string>();
  const deduplicatedEvents: StoredTelemetryEvent[] = [];

  for (const evt of rawEvents) {
    // 1a. Canonical ID match
    if (evt.id && seenCanonicalIds.has(evt.id)) {
      continue;
    }

    // 1b. Conservative legacy match across all identifying fields
    const metaSig = getMetadataComparisonKey(evt.metadata);
    const legacySig = `${evt.sessionId || ''}|${evt.visitorId || ''}|${evt.eventType}|${evt.clientTimestamp}|${evt.durationMs ?? ''}|${metaSig}`;

    if (seenLegacySignatures.has(legacySig)) {
      continue;
    }

    if (evt.id) {
      seenCanonicalIds.add(evt.id);
    }
    seenLegacySignatures.add(legacySig);
    deduplicatedEvents.push(evt);
  }

  // 2. Date Filtering (Inclusive of full selected end date)
  let startMs = 0;
  if (startDateParam) {
    startMs = startDateParam.includes('T')
      ? new Date(startDateParam).getTime()
      : new Date(`${startDateParam}T00:00:00.000Z`).getTime();
  }

  let endMs = Number.MAX_SAFE_INTEGER;
  if (endDateParam) {
    endMs = endDateParam.includes('T')
      ? new Date(endDateParam).getTime()
      : new Date(`${endDateParam}T23:59:59.999Z`).getTime();
  }

  const filtered = deduplicatedEvents.filter((e) => {
    const ts = e.serverTimestamp || e.clientTimestamp;
    return ts >= startMs && ts <= endMs;
  });

  // 3. Compute Aggregations
  let scansStarted = 0;
  let scansSucceeded = 0;
  let scansFailed = 0;
  let scansAbstained = 0;
  let actionsClaimed = 0;
  const actionsVerified = 0; // Strictly 0: self-claims are never marked as verified collector audits

  let clarifOpened = 0;
  let clarifSelected = 0;
  let clarifNotSure = 0;
  let clarifCustomSubmitted = 0;
  let clarifAbandoned = 0;

  let totalConfidence = 0;
  let confidenceCount = 0;
  let highConf = 0;
  let medConf = 0;
  let lowConf = 0;
  let abstainConf = 0;
  let corrections = 0;
  let positiveFb = 0;
  let negativeFb = 0;

  let voiceReadouts = 0;
  let langSwitches = 0;
  const langCounts: Record<string, number> = { en: 0, te: 0, hi: 0 };
  let manualSearches = 0;
  let catalogSelected = 0;
  let customDescribed = 0;

  const uniqueVisitors = new Set<string>();
  const uniqueSessions = new Set<string>();
  const authUsers = new Set<string>();
  const guestVisitors = new Set<string>();

  const scanToResultDurations: number[] = [];
  const clarifDurations: number[] = [];
  const resultToClaimDurations: number[] = [];

  for (const evt of filtered) {
    if (evt.visitorId) uniqueVisitors.add(evt.visitorId);
    if (evt.sessionId) uniqueSessions.add(evt.sessionId);
    if (evt.userId) {
      authUsers.add(evt.userId);
    } else if (evt.visitorId) {
      guestVisitors.add(evt.visitorId);
    }

    switch (evt.eventType) {
      case 'scan_started':
        scansStarted++;
        break;
      case 'scan_succeeded':
        scansSucceeded++;
        if (evt.durationMs) scanToResultDurations.push(evt.durationMs);
        if (evt.metadata?.confidenceScore !== undefined) {
          totalConfidence += evt.metadata.confidenceScore;
          confidenceCount++;
        }
        if (evt.metadata?.confidenceLevel === 'HIGH') highConf++;
        else if (evt.metadata?.confidenceLevel === 'MEDIUM') medConf++;
        else if (evt.metadata?.confidenceLevel === 'LOW') lowConf++;
        else if (evt.metadata?.confidenceLevel === 'UNKNOWN_ABSTAIN') abstainConf++;
        else if (evt.metadata?.confidenceScore !== undefined) {
          if (evt.metadata.confidenceScore >= 0.85) highConf++;
          else if (evt.metadata.confidenceScore >= 0.6) medConf++;
          else if (evt.metadata.confidenceScore >= 0.4) lowConf++;
          else abstainConf++;
        }
        break;
      case 'scan_failed':
        scansFailed++;
        break;
      case 'scan_abstained':
        scansAbstained++;
        // Include confidence information from scan_abstained events (optical abstentions & low confidence)
        if (evt.metadata?.confidenceScore !== undefined) {
          totalConfidence += evt.metadata.confidenceScore;
          confidenceCount++;
        }
        if (evt.metadata?.confidenceLevel === 'HIGH') highConf++;
        else if (evt.metadata?.confidenceLevel === 'MEDIUM') medConf++;
        else if (evt.metadata?.confidenceLevel === 'LOW') lowConf++;
        else if (evt.metadata?.confidenceLevel === 'UNKNOWN_ABSTAIN') abstainConf++;
        else if (evt.metadata?.confidenceScore !== undefined) {
          if (evt.metadata.confidenceScore >= 0.85) highConf++;
          else if (evt.metadata.confidenceScore >= 0.6) medConf++;
          else if (evt.metadata.confidenceScore >= 0.4) lowConf++;
          else abstainConf++;
        } else {
          abstainConf++;
        }
        break;
      case 'action_claim_submitted':
        actionsClaimed++;
        if (evt.durationMs) resultToClaimDurations.push(evt.durationMs);
        if (evt.metadata?.userCorrection) corrections++;
        break;
      case 'clarification_opened':
        clarifOpened++;
        break;
      case 'clarification_selected':
        clarifSelected++;
        if (evt.durationMs) clarifDurations.push(evt.durationMs);
        break;
      case 'clarification_not_sure':
        clarifNotSure++;
        if (evt.durationMs) clarifDurations.push(evt.durationMs);
        break;
      case 'clarification_custom_submitted':
        clarifCustomSubmitted++;
        if (evt.durationMs) clarifDurations.push(evt.durationMs);
        break;
      case 'clarification_abandoned':
        clarifAbandoned++;
        break;
      case 'audio_playback_started':
        voiceReadouts++;
        break;
      case 'language_changed':
        langSwitches++;
        if (evt.metadata?.language && evt.metadata.language in langCounts) {
          langCounts[evt.metadata.language]++;
        }
        break;
      case 'manual_search_opened':
        manualSearches++;
        break;
      case 'manual_catalog_selected':
        catalogSelected++;
        break;
      case 'manual_custom_described':
        customDescribed++;
        break;
      case 'user_feedback_submitted':
        if (evt.metadata?.rating === 'accurate') positiveFb++;
        if (evt.metadata?.rating === 'inaccurate') negativeFb++;
        break;
    }
  }

  const median = (arr: number[]): number => {
    if (arr.length === 0) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 !== 0 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
  };

  const totalWorkflowEntries = scansStarted + catalogSelected + customDescribed;

  const opticalConvRate =
    scansStarted > 0
      ? Math.round((scansSucceeded / scansStarted) * 1000) / 10
      : 0;

  const workflowActionConvRate =
    totalWorkflowEntries > 0
      ? Math.round((actionsClaimed / totalWorkflowEntries) * 1000) / 10
      : 0;

  const clarifDrop =
    clarifOpened > 0
      ? Math.round((clarifAbandoned / clarifOpened) * 1000) / 10
      : 0;

  const defaultStartDate = filtered[0]
    ? new Date(filtered[0].serverTimestamp || filtered[0].clientTimestamp).toISOString()
    : new Date().toISOString();

  return {
    generatedAt: new Date().toISOString(),
    adminEmail,
    dateRange: {
      startDate: startDateParam || defaultStartDate,
      endDate: endDateParam || new Date().toISOString(),
    },
    funnel: {
      scansStarted,
      scansSucceeded,
      scansFailed,
      scansAbstained,
      manualCatalogSelected: catalogSelected,
      manualCustomDescribed: customDescribed,
      totalWorkflowEntries,
      actionsClaimed,
      opticalScanConversionPercent: opticalConvRate,
      workflowActionConversionPercent: workflowActionConvRate,
      conversionRatePercent: workflowActionConvRate,
    },
    clarification: {
      opened: clarifOpened,
      selected: clarifSelected,
      notSure: clarifNotSure,
      customSubmitted: clarifCustomSubmitted,
      abandoned: clarifAbandoned,
      dropOffRatePercent: clarifDrop,
    },
    aiQuality: {
      avgConfidenceScore:
        confidenceCount > 0
          ? Math.round((totalConfidence / confidenceCount) * 100) / 100
          : 0,
      highConfidenceCount: highConf,
      mediumConfidenceCount: medConf,
      lowConfidenceCount: lowConf,
      abstainConfidenceCount: abstainConf,
      correctionsObserved: corrections,
      rulesEngineCorrectionsCount: corrections,
      positiveFeedbackCount: positiveFb,
      negativeFeedbackCount: negativeFb,
      modelFailuresObserved: scansFailed,
    },
    adoption: {
      voiceReadoutsPlayed: voiceReadouts,
      languageSwitchesCount: langSwitches,
      languagesUsed: langCounts as any,
      manualSearchesCount: manualSearches,
      catalogItemsSelected: catalogSelected,
      customItemsDescribed: customDescribed,
    },
    durations: {
      medianCaptureToResultMs: median(scanToResultDurations),
      medianClarificationDurationMs: median(clarifDurations),
      medianResultToActionClaimMs: median(resultToClaimDurations),
    },
    repeatUsage: {
      uniqueVisitors: uniqueVisitors.size,
      totalSessions: uniqueSessions.size,
      sessionsPerVisitor:
        uniqueVisitors.size > 0
          ? Math.round((uniqueSessions.size / uniqueVisitors.size) * 10) / 10
          : 1,
      authenticatedUsersCount: authUsers.size,
      guestVisitorsCount: guestVisitors.size,
    },
    actionsAudit: {
      totalClaimedActions: actionsClaimed,
      totalCollectorVerifiedActions: actionsVerified,
      unverifiedRatioPercent: 100,
    },
    recentEventsSample: filtered.slice(-25).reverse(),
  };
}
