/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { Home, Truck, ClipboardCheck, Building2, Store, ChevronRight, ChevronLeft } from 'lucide-react';
import { subscribeToAuthState } from './lib/firebase/auth';
import { isFirebaseReady } from './lib/firebase/config';
import { IndianLanguageCode } from './core/types/language';
import { AiRecognitionOutput, SegregationRecommendation } from './core/types/waste';
import { getDefaultWorkspace, WorkspaceType, WORKSPACE_LABELS } from './core/types/municipal';
import { municipalApiClient, MunicipalAccessProfile } from './core/services/MunicipalApiClient';
import { voiceManager } from './ui/voice/VoiceFeedbackManager';
import { TopBar } from './ui/components/TopBar';
import { BottomNav, AppRoute } from './ui/components/BottomNav';
import { HomeScreen } from './modules/home/HomeScreen';
import { ScanScreen } from './modules/scan/ScanScreen';
import { LearnScreen } from './modules/learn/LearnScreen';
import { ProgressScreen } from './modules/progress/ProgressScreen';
import { ProfileScreen } from './modules/profile/ProfileScreen';
import { OnboardingModal } from './modules/onboarding/OnboardingModal';
import { SanitationWorkerWorkspace } from './modules/workspaces/SanitationWorkerWorkspace';
import { WardAdministrationWorkspace } from './modules/workspaces/WardAdministrationWorkspace';
import { MunicipalAdministrationWorkspace } from './modules/workspaces/MunicipalAdministrationWorkspace';
import { EstablishmentWorkspace } from './modules/workspaces/EstablishmentWorkspace';
import { MunicipalDataRegistryModal } from './modules/municipal/MunicipalDataRegistryModal';
import { MunicipalAdminModal } from './modules/municipal/MunicipalAdminModal';
import { WardOperationsDashboard } from './modules/municipal/operations/WardOperationsDashboard';
import { DewasIssuesManagementDashboard } from './modules/municipal/issues/DewasIssuesManagementDashboard';
import { DewasIntelligenceDashboard } from './modules/municipal/intelligence/DewasIntelligenceDashboard';
import { telemetryService } from './core/services/TelemetryService';

export interface ScanSessionState {
  step: 'capture' | 'analyzing' | 'clarifying' | 'abstained' | 'result';
  rawAiRecognition: AiRecognitionOutput | null;
  finalRecommendation: SegregationRecommendation | null;
  previewUrl: string | null;
  lastBlob: Blob | null;
  actionClaimed: boolean;
}

export const WORKSPACE_ORDER: WorkspaceType[] = [
  'CITIZEN',
  'ESTABLISHMENT',
  'SANITATION_WORKER',
  'WARD_ADMIN',
  'MUNICIPAL_ADMIN',
];

const WORKSPACE_ICONS: Record<WorkspaceType, React.ReactNode> = {
  CITIZEN: <Home size={16} className="shrink-0" />,
  ESTABLISHMENT: <Store size={16} className="shrink-0" />,
  SANITATION_WORKER: <Truck size={16} className="shrink-0" />,
  WARD_ADMIN: <ClipboardCheck size={16} className="shrink-0" />,
  MUNICIPAL_ADMIN: <Building2 size={16} className="shrink-0" />,
};

const demoWorkspacesEnabled = import.meta.env?.VITE_ENABLE_DEMO_WORKSPACES === 'true';

const DEMO_FALLBACK_ACCESS_PROFILE: MunicipalAccessProfile = {
  userId: 'usr-admin-dewas',
  email: 'nodal.swm@dmcdewas.in',
  displayName: 'Shri R. K. Sharma (Nodal Officer SWM — Demo)',
  role: 'MUNICIPAL_ADMIN',
  designationTitle: 'Municipal Commissioner / Nodal Officer SWM',
  municipalityId: 'mp-dewas-dmc',
  municipalityName: 'Dewas Municipal Corporation',
  assignedZoneNumbers: [1, 2, 3, 4, 5, 6, 7, 8],
  allowedWorkspaces: WORKSPACE_ORDER,
  permissions: [
    'WORKSPACE_ESTABLISHMENT_ACCESS',
    'WORKSPACE_WORKER_ACCESS',
    'WORKSPACE_WARD_ADMIN_ACCESS',
    'WORKSPACE_MUNICIPAL_ADMIN_ACCESS',
    'MUNICIPALITY_PROFILE_MANAGE',
    'WARD_MASTER_MANAGE',
    'WARD_OPERATIONS_VIEW',
    'FIELD_INSPECTION_RECORD',
    'FIELD_INSPECTION_VERIFY',
    'CIVIC_ISSUE_RESOLVE',
    'CIVIC_ISSUE_INSPECT',
    'ESTABLISHMENT_INSPECTION_RECORD',
    'ESTABLISHMENT_VERIFY',
    'ESTABLISHMENT_PROFILE_MANAGE',
    'ESTABLISHMENT_HANDOVER_RECORD',
  ],
  isMunicipalStaff: true,
  accessibleWardNumbers: Array.from({ length: 45 }, (_, i) => i + 1),
  persistenceNotice: 'Active municipal session (Dewas Pilot)',
  environmentNotice: 'Demonstration and Operational Sandbox',
};

export default function App() {
  const [currentRoute, setCurrentRoute] = useState<AppRoute>('home');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [accessSession, setAccessSession] = useState<{
    uid: string;
    profile: MunicipalAccessProfile;
  } | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceType>('CITIZEN');

  // Deep-link legacy Stage 3A-3E operational modals launched from workspaces
  const [isDataRegistryOpen, setIsDataRegistryOpen] = useState<boolean>(false);
  const [isWardMasterOpen, setIsWardMasterOpen] = useState<boolean>(false);
  const [isWardOperationsOpen, setIsWardOperationsOpen] = useState<boolean>(false);
  const [isIssuesDashboardOpen, setIsIssuesDashboardOpen] = useState<boolean>(false);
  const [isIntelligenceOpen, setIsIntelligenceOpen] = useState<boolean>(false);

  const [householdName, setHouseholdName] = useState<string>(() => {
    const saved = localStorage.getItem('sortwise_household_name');
    if (saved) return saved;
    return 'My Household';
  });

  const [audioEnabled, setAudioEnabled] = useState<boolean>(() => {
    return localStorage.getItem('sortwise_audio_enabled') !== 'false';
  });

  const [soundEffectsEnabled, setSoundEffectsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('sortwise_sfx_enabled') !== 'false';
  });

  const [savedScanSession, setSavedScanSession] = useState<ScanSessionState | null>(null);

  const [selectedLanguage, setSelectedLanguage] = useState<IndianLanguageCode>(() => {
    const saved = localStorage.getItem('sortwise_language');
    if (saved === 'te' || saved === 'te-IN') return 'te';
    if (saved === 'hi' || saved === 'hi-IN') return 'hi';
    return 'en';
  });

  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    return localStorage.getItem('sortwise_onboarding_completed') !== 'true';
  });
  const [isOnboardingRevisit, setIsOnboardingRevisit] = useState<boolean>(false);

  // Sync mute state and sound effects on startup
  useEffect(() => {
    voiceManager.setMuted(!audioEnabled);
    voiceManager.setSoundEffectsEnabled(soundEffectsEnabled);
  }, []);

  // Track onboarding start for first-time visitors
  useEffect(() => {
    if (localStorage.getItem('sortwise_onboarding_completed') !== 'true') {
      telemetryService.track('onboarding_started', {
        onboardingStep: 1,
        language: selectedLanguage,
      });
    }
  }, []);

  // Observe Firebase Auth state
  useEffect(() => {
    const unsubscribe = subscribeToAuthState((currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  // Fetch backend-verified municipal role & workspace access whenever auth user changes
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setAccessSession(null);
      setActiveWorkspace('CITIZEN');
      return;
    }

    municipalApiClient
      .getMyMunicipalAccess(user)
      .then((profile) => {
        if (cancelled) return;
        setAccessSession({ uid: user.uid, profile });
        setActiveWorkspace(getDefaultWorkspace(profile.allowedWorkspaces ?? []));
        setCurrentRoute((route) => (route === 'profile' ? 'home' : route));
      })
      .catch(() => {
        if (cancelled) return;
        setAccessSession(null);
        setActiveWorkspace('CITIZEN');
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const municipalAccess = accessSession && accessSession.uid === user?.uid ? accessSession.profile : null;

  const activeAccessProfile: MunicipalAccessProfile =
    municipalAccess || DEMO_FALLBACK_ACCESS_PROFILE;

  const allowedWorkspaces: WorkspaceType[] =
    municipalAccess?.allowedWorkspaces ??
    (demoWorkspacesEnabled ? WORKSPACE_ORDER : ['CITIZEN']);

  const effectiveWorkspace: WorkspaceType = allowedWorkspaces.includes(activeWorkspace)
    ? activeWorkspace
    : 'CITIZEN';

  const navScrollRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<WorkspaceType, HTMLButtonElement | null>>({
    CITIZEN: null,
    ESTABLISHMENT: null,
    SANITATION_WORKER: null,
    WARD_ADMIN: null,
    MUNICIPAL_ADMIN: null,
  });

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollIndicators = () => {
    const el = navScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 6);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 6);
  };

  useEffect(() => {
    updateScrollIndicators();
    window.addEventListener('resize', updateScrollIndicators);
    return () => window.removeEventListener('resize', updateScrollIndicators);
  }, []);

  // Automatically scroll selected tab into view on mobile
  useEffect(() => {
    const tabEl = tabRefs.current[effectiveWorkspace];
    const container = navScrollRef.current;
    if (tabEl && container) {
      if (container.scrollWidth > container.clientWidth) {
        tabEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
    const timer = setTimeout(updateScrollIndicators, 320);
    return () => clearTimeout(timer);
  }, [effectiveWorkspace]);

  const handleRouteChange = (route: AppRoute) => {
    telemetryService.track('route_navigated', { route });
    setCurrentRoute(route);
  };

  const handleHouseholdChange = (name: string) => {
    setHouseholdName(name);
    localStorage.setItem('sortwise_household_name', name);
  };

  const handleOnboardingComplete = (mode: 'guest' | 'authenticated') => {
    setIsOnboardingOpen(false);
    setIsOnboardingRevisit(false);
    if (mode === 'guest') {
      handleRouteChange('scan');
    }
  };

  const handleToggleAudio = () => {
    setAudioEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('sortwise_audio_enabled', String(next));
      voiceManager.setMuted(!next);
      telemetryService.track('audio_toggle_changed', { audioPromptId: next ? 'enabled' : 'muted' });
      return next;
    });
  };

  const handleToggleSoundEffects = () => {
    setSoundEffectsEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('sortwise_sfx_enabled', String(next));
      voiceManager.setSoundEffectsEnabled(next);
      telemetryService.track('sfx_toggle_changed', { audioPromptId: next ? 'enabled' : 'muted' });
      return next;
    });
  };

  const handleSelectLanguage = (lang: IndianLanguageCode) => {
    telemetryService.track('language_changed', {
      previousLanguage: selectedLanguage,
      language: lang,
    });
    setSelectedLanguage(lang);
    localStorage.setItem('sortwise_language', lang);
  };

  const renderCitizenScreen = () => {
    switch (currentRoute) {
      case 'home':
        return (
          <HomeScreen
            onNavigate={handleRouteChange}
            householdName={householdName}
            language={selectedLanguage}
            onLanguageChange={handleSelectLanguage}
            user={user}
          />
        );
      case 'scan':
        return (
          <ScanScreen
            language={selectedLanguage}
            savedSession={savedScanSession}
            onSaveSession={setSavedScanSession}
            onClearSession={() => setSavedScanSession(null)}
            onLanguageChange={handleSelectLanguage}
            onNavigateToLearn={() => handleRouteChange('learn')}
          />
        );
      case 'learn':
        return <LearnScreen language={selectedLanguage} onLanguageChange={handleSelectLanguage} />;
      case 'progress':
        return (
          <ProgressScreen
            householdName={householdName}
            language={selectedLanguage}
            user={user}
          />
        );
      case 'profile':
        return (
          <ProfileScreen
            user={user}
            isFirebaseConfigured={isFirebaseReady}
            householdName={householdName}
            onUpdateHouseholdName={handleHouseholdChange}
            audioEnabled={audioEnabled}
            onToggleAudio={handleToggleAudio}
            soundEffectsEnabled={soundEffectsEnabled}
            onToggleSoundEffects={handleToggleSoundEffects}
            selectedLanguage={selectedLanguage}
            onSelectLanguage={handleSelectLanguage}
            onOpenOnboarding={() => {
              setIsOnboardingRevisit(true);
              setIsOnboardingOpen(true);
              telemetryService.track('onboarding_started', {
                onboardingStep: 1,
                language: selectedLanguage,
              });
            }}
          />
        );
      default:
        return (
          <HomeScreen
            onNavigate={handleRouteChange}
            householdName={householdName}
            language={selectedLanguage}
            onLanguageChange={handleSelectLanguage}
            user={user}
          />
        );
    }
  };

  const renderWorkspaceSwitcher = () => {
    return (
      <div className="w-full bg-slate-950/95 backdrop-blur-md border-b border-slate-800/80 sticky top-14 z-20">
        <div className="relative w-full max-w-5xl mx-auto px-2 sm:px-4 py-2">
          {/* Subtle Left-Edge Fade on Mobile */}
          {canScrollLeft && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 bottom-0 w-10 bg-gradient-to-r from-slate-950 via-slate-950/90 to-transparent flex items-center justify-start pl-1.5 md:hidden z-10"
            >
              <ChevronLeft size={16} className="text-slate-400" />
            </div>
          )}

          {/* Navigation Container:
              - Desktop (lg: >=1024px): 5-column grid displaying all five tabs simultaneously without scrolling.
              - Tablet (md: 768px-1023px): Flexbox row centered with responsive widths; scrolls horizontally if needed.
              - Mobile (<768px): Smooth horizontally scrollable row with hidden scrollbars.
          */}
          <nav
            ref={navScrollRef}
            onScroll={updateScrollIndicators}
            aria-label="Workspace Navigation"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden px-1 md:px-0 md:justify-center lg:grid lg:grid-cols-5 lg:gap-2.5 lg:overflow-visible select-none"
          >
            {WORKSPACE_ORDER.filter((ws) => allowedWorkspaces.includes(ws)).map((ws) => {
              const active = effectiveWorkspace === ws;
              return (
                <button
                  key={ws}
                  ref={(el) => {
                    tabRefs.current[ws] = el;
                  }}
                  type="button"
                  onClick={() => setActiveWorkspace(ws)}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 md:shrink md:flex-1 md:min-w-[130px] md:max-w-[185px] lg:w-full flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 md:px-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                    active
                      ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-950/50 border border-emerald-500'
                      : 'bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-800/80 border border-slate-800/80'
                  }`}
                >
                  {WORKSPACE_ICONS[ws]}
                  <span>{WORKSPACE_LABELS[ws].shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Subtle Right-Edge Fade & Chevron on Mobile */}
          {canScrollRight && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-slate-950 via-slate-950/90 to-transparent flex items-center justify-end pr-1.5 md:hidden z-10"
            >
              <ChevronRight size={16} className="text-emerald-400 animate-pulse" />
            </div>
          )}
        </div>
      </div>
    );
  };

  const isCitizenWorkspace = effectiveWorkspace === 'CITIZEN';

  const workspaceContextLabel = !isCitizenWorkspace
    ? `${WORKSPACE_LABELS[effectiveWorkspace].label}${
        activeAccessProfile.municipalityName ? ` · ${activeAccessProfile.municipalityName}` : ''
      }`
    : undefined;

  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-950 flex flex-col text-slate-100 font-sans selection:bg-emerald-500 selection:text-white overflow-x-clip">
      <TopBar
        audioEnabled={audioEnabled}
        onToggleAudio={handleToggleAudio}
        householdName={householdName}
        isFirebaseConnected={isFirebaseReady}
        contextLabel={workspaceContextLabel}
        language={selectedLanguage}
        onLanguageChange={handleSelectLanguage}
      />

      {renderWorkspaceSwitcher()}

      {isCitizenWorkspace ? (
        /* Citizen Workspace — Focused Mobile-First Frame Centered on Viewport */
        <div className="flex-1 w-full flex justify-center py-0 sm:py-4 px-0 sm:px-4">
          <div className="w-full max-w-md min-h-[calc(100dvh-120px)] bg-slate-900 border-x border-slate-800/80 flex flex-col relative shadow-2xl sm:rounded-2xl sm:overflow-hidden">
            <main className="flex-1 p-4 overflow-y-auto">
              {renderCitizenScreen()}
            </main>

            <BottomNav currentRoute={currentRoute} onRouteChange={handleRouteChange} />

            {isOnboardingOpen && (
              <OnboardingModal
                isOpen={isOnboardingOpen}
                onClose={() => {
                  setIsOnboardingOpen(false);
                  setIsOnboardingRevisit(false);
                }}
                onComplete={handleOnboardingComplete}
                language={selectedLanguage}
                onLanguageChange={handleSelectLanguage}
                isRevisit={isOnboardingRevisit}
              />
            )}
          </div>
        </div>
      ) : (
        /* Operational & Establishment Workspaces — Full-Width Responsive Canvas */
        <div className="flex-1 w-full flex flex-col">
          {effectiveWorkspace === 'SANITATION_WORKER' && (
            <SanitationWorkerWorkspace
              user={user}
              accessProfile={activeAccessProfile}
            />
          )}

          {effectiveWorkspace === 'WARD_ADMIN' && (
            <WardAdministrationWorkspace
              user={user}
              language={selectedLanguage}
              accessProfile={activeAccessProfile}
              onOpenDetailedOperationsModal={() => setIsWardOperationsOpen(true)}
              onOpenDetailedIssuesModal={() => setIsIssuesDashboardOpen(true)}
            />
          )}

          {effectiveWorkspace === 'MUNICIPAL_ADMIN' && (
            <MunicipalAdministrationWorkspace
              user={user}
              accessProfile={activeAccessProfile}
              onOpenDataRegistry={() => setIsDataRegistryOpen(true)}
              onOpenWardMaster={() => setIsWardMasterOpen(true)}
              onOpenStage3DIssues={() => setIsIssuesDashboardOpen(true)}
              onOpenStage3EIntelligence={() => setIsIntelligenceOpen(true)}
            />
          )}

          {effectiveWorkspace === 'ESTABLISHMENT' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full">
              <EstablishmentWorkspace
                user={user}
                accessProfile={activeAccessProfile}
              />
            </div>
          )}
        </div>
      )}

          {/* Stage 3A-3E Cross-Module Deep-Link Modals (Authorized Staff Only) */}
          {isDataRegistryOpen && (
            <MunicipalDataRegistryModal
              user={user}
              onClose={() => setIsDataRegistryOpen(false)}
              onOpenAdministration={() => {
                setIsDataRegistryOpen(false);
                setIsWardMasterOpen(true);
              }}
              onOpenWardOperations={() => {
                setIsDataRegistryOpen(false);
                setIsWardOperationsOpen(true);
              }}
              onOpenCivicIssues={() => {
                setIsDataRegistryOpen(false);
                setIsIssuesDashboardOpen(true);
              }}
              onOpenIntelligence={() => {
                setIsDataRegistryOpen(false);
                setIsIntelligenceOpen(true);
              }}
            />
          )}

          {isWardMasterOpen && (
            <MunicipalAdminModal
              user={user}
              onClose={() => setIsWardMasterOpen(false)}
              onOpenDataRegistry={() => {
                setIsWardMasterOpen(false);
                setIsDataRegistryOpen(true);
              }}
              onOpenWardOperations={() => {
                setIsWardMasterOpen(false);
                setIsWardOperationsOpen(true);
              }}
              onOpenCivicIssues={() => {
                setIsWardMasterOpen(false);
                setIsIssuesDashboardOpen(true);
              }}
              onOpenIntelligence={() => {
                setIsWardMasterOpen(false);
                setIsIntelligenceOpen(true);
              }}
            />
          )}

          {isWardOperationsOpen && (
            <WardOperationsDashboard
              user={user}
              onClose={() => setIsWardOperationsOpen(false)}
              onOpenDataRegistry={() => {
                setIsWardOperationsOpen(false);
                setIsDataRegistryOpen(true);
              }}
              onOpenAdministration={() => {
                setIsWardOperationsOpen(false);
                setIsWardMasterOpen(true);
              }}
              onOpenCivicIssues={() => {
                setIsWardOperationsOpen(false);
                setIsIssuesDashboardOpen(true);
              }}
              onOpenIntelligence={() => {
                setIsWardOperationsOpen(false);
                setIsIntelligenceOpen(true);
              }}
            />
          )}

          {isIssuesDashboardOpen && (
            <DewasIssuesManagementDashboard
              user={user}
              language={selectedLanguage}
              onClose={() => setIsIssuesDashboardOpen(false)}
              onOpenDataRegistry={() => {
                setIsIssuesDashboardOpen(false);
                setIsDataRegistryOpen(true);
              }}
              onOpenAdministration={() => {
                setIsIssuesDashboardOpen(false);
                setIsWardMasterOpen(true);
              }}
              onOpenOperations={() => {
                setIsIssuesDashboardOpen(false);
                setIsWardOperationsOpen(true);
              }}
              onOpenIntelligence={() => {
                setIsIssuesDashboardOpen(false);
                setIsIntelligenceOpen(true);
              }}
            />
          )}

          {isIntelligenceOpen && (
            <DewasIntelligenceDashboard
              user={user}
              onClose={() => setIsIntelligenceOpen(false)}
              onOpenDataRegistry={() => {
                setIsIntelligenceOpen(false);
                setIsDataRegistryOpen(true);
              }}
              onOpenAdministration={() => {
                setIsIntelligenceOpen(false);
                setIsWardMasterOpen(true);
              }}
              onOpenOperations={() => {
                setIsIntelligenceOpen(false);
                setIsWardOperationsOpen(true);
              }}
              onOpenCivicIssues={() => {
                setIsIntelligenceOpen(false);
                setIsIssuesDashboardOpen(true);
              }}
            />
          )}
    </div>
  );
}
