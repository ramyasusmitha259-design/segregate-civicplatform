import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Camera,
  Upload,
  Volume2,
  VolumeX,
  RefreshCw,
  AlertCircle,
  Square,
  CheckCircle,
  ShieldAlert,
  HelpCircle,
  Check,
  BookOpen,
  FlipHorizontal,
  Sparkles,
  ArrowLeft,
  WifiOff,
  Search,
  X,
  FileText,
  ThumbsUp,
  ThumbsDown,
  Shield,
} from 'lucide-react';
import { Button } from '../../ui/components/Button';
import { IndianLanguageCode } from '../../core/types/language';
import { PrivacyNoticeModal } from '../privacy/PrivacyNoticeModal';
import {
  AiRecognitionOutput,
  SegregationRecommendation,
  ClarificationOption,
} from '../../core/types/waste';
import { firebaseAiClassifierService, ClassifierError } from '../../core/services/FirebaseAiClassifierService';
import { rulesEngine } from '../../core/services/RulesEngine';
import { behaviorService } from '../../core/services/BehaviorService';
import { telemetryService } from '../../core/services/TelemetryService';
import { FeedbackReason } from '../../core/types/telemetry';
import { useVoicePlayback } from '../../ui/voice/useVoicePlayback';
import { voiceManager } from '../../ui/voice/VoiceFeedbackManager';
import { INDIA_V1_STREAMS } from '../../ui/tokens/streams';
import { StreamIcon } from '../../ui/components/StreamIcon';
import { V1_WASTE_TAXONOMY_MATRIX } from '../../core/taxonomy/V1TaxonomyMatrix';
import { TaxonomyEntry } from '../../core/types/taxonomy';

export interface ScanSessionState {
  step: ScanWorkflowStep;
  rawAiRecognition: AiRecognitionOutput | null;
  finalRecommendation: SegregationRecommendation | null;
  previewUrl: string | null;
  lastBlob: Blob | null;
  actionClaimed: boolean;
}

interface ScanScreenProps {
  language?: IndianLanguageCode;
  householdId?: string;
  savedSession?: ScanSessionState | null;
  onSaveSession?: (session: ScanSessionState) => void;
  onClearSession?: () => void;
  onNavigateToLearn?: () => void;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
}

type ScanWorkflowStep = 'capture' | 'analyzing' | 'clarifying' | 'abstained' | 'result';

const KNOWN_ITEM_TRANSLATIONS: Record<string, Record<'te' | 'hi', string>> = {
  'metal water bottle': { te: 'మెటల్ వాటర్ బాటిల్', hi: 'मेटल पानी की बोतल' },
  'plastic water bottle': { te: 'ప్లాస్టిక్ వాటర్ బాటిల్', hi: 'प्लास्टिक पानी की बोतल' },
  'plastic bottle': { te: 'ప్లాస్టిక్ సీసా', hi: 'प्लास्टिक की बोतल' },
  'transparent bottle': { te: 'పారదర్శక సీసా', hi: 'पारदर्शी बोतल' },
  'transparent bottle containing liquid': { te: 'ద్రవంతో ఉన్న పారదర్శక సీసా', hi: 'तरल युक्त पारदर्शी बोतल' },
  'glass bottle': { te: 'గాజు సీసా', hi: 'कांच की बोतल' },
  'milk pouch': { te: 'పాల ప్యాకెట్', hi: 'दूध का पैकेट' },
  'plastic milk pouch': { te: 'ప్లాస్టిక్ పాల ప్యాకెట్', hi: 'प्लास्टिक दूध का पैकेट' },
  'vegetable peels': { te: 'కూరగాయల తొక్కలు', hi: 'सब्जियों के छिलके' },
  'fruit peels': { te: 'పండ్ల తొక్కలు', hi: 'फलों के छिलके' },
  'banana peel': { te: 'అరటి తొక్క', hi: 'केले का छिलका' },
  'cooked food leftovers': { te: 'మిగిలిన వండిన ఆహారం', hi: 'बचा हुआ पका खाना' },
  'leftover cooked food': { te: 'మిగిలిన వండిన ఆహారం', hi: 'बचा हुआ पका खाना' },
  'shampoo sachet': { te: 'షాంపూ సాచెట్', hi: 'शैम्पू पाउच' },
  'aa battery': { te: 'AA బ్యాటరీ', hi: 'एए बैटरी' },
  'spent battery': { te: 'పాత బ్యాటరీ', hi: 'पुरानी बैटरी' },
  'battery': { te: 'బ్యాటరీ', hi: 'बैटरी' },
  'sanitary pad': { te: 'శానిటరీ ప్యాడ్', hi: 'सैनिटरी पैड' },
  'used sanitary pad': { te: 'ఉపయోగించిన శానిటరీ ప్యాడ్', hi: 'इस्तेमाल किया सैनिटरी पैड' },
  'broken glass': { te: 'పగిలిన గాజు', hi: 'टूटा हुआ कांच' },
  'cardboard box': { te: 'అట్టపెట్టె', hi: 'गत्ते का डिब्बा' },
  'aluminium foil': { te: 'అల్యూమినియం ఫాయిల్', hi: 'एल्युमिनियम फॉयल' },
  'coconut shell': { te: 'కొబ్బరి చిప్ప', hi: 'नारियल का खोल' },
  'expired medicine': { te: 'గడువు ముగిసిన మందులు', hi: 'एक्सपायर दवाइयां' },
  'newspaper': { te: 'వార్తాపత్రిక', hi: 'समाचार पत्र' },
};

const MATERIAL_TRANSLATIONS: Record<string, Record<'te' | 'hi', string>> = {
  metal: { te: 'లోహం (Metal)', hi: 'धातु (Metal)' },
  steel: { te: 'స్టీల్ (Steel)', hi: 'स्टील (Steel)' },
  aluminium: { te: 'అల్యూమినియం (Aluminium)', hi: 'एल्युमिनियम (Aluminium)' },
  plastic_pet: { te: 'పిఇటి ప్లాస్టిక్ (PET Plastic)', hi: 'पीईटी प्लास्टिक (PET Plastic)' },
  plastic_ldpe: { te: 'ఎల్‌డిపిఇ ప్లాస్టిక్ (LDPE Plastic)', hi: 'एलडीपीई प्लास्टिक (LDPE Plastic)' },
  plastic: { te: 'ప్లాస్టిక్ (Plastic)', hi: 'प्लास्टिक (Plastic)' },
  glass: { te: 'గాజు (Glass)', hi: 'कांच (Glass)' },
  paper: { te: 'కాగితం (Paper)', hi: 'कागज (Paper)' },
  cardboard: { te: 'అట్టపెట్టె (Cardboard)', hi: 'गत्ता (Cardboard)' },
  organic_food: { te: 'సేంద్రీయ ఆహారం (Organic Food)', hi: 'जैविक खाद्य (Organic Food)' },
  cooked_leftover: { te: 'వండిన మిగులు (Cooked Leftover)', hi: 'पका हुआ भोजन (Cooked Leftover)' },
  sanitary_composite: { te: 'శానిటరీ మిశ్రమం (Sanitary Composite)', hi: 'सैनिटरी कंपोजिट (Sanitary Composite)' },
  e_waste_chemical: { te: 'ప్రమాదకర వ్యర్థం (Domestic Hazardous)', hi: 'घरेलू खतरनाक (Domestic Hazardous)' },
};

function getLocalizedItemName(itemName: string, lang: IndianLanguageCode): string {
  if (lang === 'en') return itemName;
  const key = itemName.toLowerCase().trim();
  const match = KNOWN_ITEM_TRANSLATIONS[key];
  if (match && match[lang]) {
    return match[lang];
  }
  return itemName;
}

function getLocalizedMaterialName(material: string, lang: IndianLanguageCode): string {
  if (lang === 'en') return material.replace(/_/g, ' ');
  const match = MATERIAL_TRANSLATIONS[material.toLowerCase().trim()];
  if (match && match[lang]) {
    return match[lang];
  }
  return material.replace(/_/g, ' ');
}

export const ScanScreen: React.FC<ScanScreenProps> = ({
  language = 'en',
  householdId = 'home_default',
  savedSession,
  onSaveSession,
  onClearSession,
  onNavigateToLearn,
  onLanguageChange,
}) => {
  const [activeLanguage, setActiveLanguage] = useState<IndianLanguageCode>(language);
  const [step, setStep] = useState<ScanWorkflowStep>(() => savedSession?.step || 'capture');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [previewUrl, setPreviewUrl] = useState<string | null>(() => savedSession?.previewUrl || null);
  const [lastBlob, setLastBlob] = useState<Blob | null>(() => savedSession?.lastBlob || null);
  const [analyzingStage, setAnalyzingStage] = useState<string>('Capturing item...');
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSwitchingCamera, setIsSwitchingCamera] = useState<boolean>(false);

  // User-defined / catalogue identification state
  const [isFindItemOpen, setIsFindItemOpen] = useState<boolean>(false);
  const [findSearchQuery, setFindSearchQuery] = useState<string>('');
  const [customItemName, setCustomItemName] = useState<string>('');
  const [customMaterial, setCustomMaterial] = useState<string>('plastic');
  const [customCondition, setCustomCondition] = useState<string>('clean');
  const [isDescribingLiquid, setIsDescribingLiquid] = useState<boolean>(false);
  const [customLiquidDesc, setCustomLiquidDesc] = useState<string>('');

  // Sync active language when prop changes (e.g. from Profile)
  useEffect(() => {
    setActiveLanguage(language);
  }, [language]);

  // AI & Rules State
  const [rawAiRecognition, setRawAiRecognition] = useState<AiRecognitionOutput | null>(
    () => savedSession?.rawAiRecognition || null
  );
  const [finalRecommendation, setFinalRecommendation] = useState<SegregationRecommendation | null>(
    () => savedSession?.finalRecommendation || null
  );
  const [actionClaimed, setActionClaimed] = useState<boolean>(() => savedSession?.actionClaimed || false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [isQuotaExhausted, setIsQuotaExhausted] = useState<boolean>(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [userFeedbackRating, setUserFeedbackRating] = useState<'accurate' | 'inaccurate' | null>(null);
  const [isFeedbackFormOpen, setIsFeedbackFormOpen] = useState(false);
  const [selectedFeedbackReason, setSelectedFeedbackReason] = useState<FeedbackReason | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackSubmitSuccess, setFeedbackSubmitSuccess] = useState(false);
  const [feedbackSubmitError, setFeedbackSubmitError] = useState<string | null>(null);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [scanStartTimeRef] = useState<{ current: number }>({ current: Date.now() });
  const [clarificationStartTimeRef] = useState<{ current: number }>({ current: Date.now() });
  const [resultShownTimeRef] = useState<{ current: number }>({ current: Date.now() });
  const [scanSucceededLoggedRef] = useState<{ current: boolean }>({ current: false });

  // Sync scan session state to parent for persistence across navigation
  useEffect(() => {
    if (step !== 'capture' && onSaveSession) {
      onSaveSession({
        step,
        rawAiRecognition,
        finalRecommendation,
        previewUrl,
        lastBlob,
        actionClaimed,
      });
    }
  }, [step, rawAiRecognition, finalRecommendation, previewUrl, lastBlob, actionClaimed, onSaveSession]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const promptId = 'scan_instructions';
  const { isSpeaking, activePromptId, isMuted, speak, stopSpeaking } = useVoicePlayback();
  const isAudioActive = isSpeaking && activePromptId === promptId;

  // Track active preview URL for leak prevention
  const updatePreviewUrl = useCallback((url: string | null) => {
    if (previewUrlRef.current && previewUrlRef.current !== url) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  // Listen to network status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Localized string dictionary for mobile UI
  const labels = {
    en: {
      screenTitle: 'Scan Waste',
      backToCamera: 'Back to Camera',
      centerItem: 'Point camera at waste item',
      capture: 'Capture',
      upload: 'Upload Photo',
      retake: 'Take New Photo',
      scanAnother: 'Scan Another Item',
      analyzingHeading: 'Analyzing Waste Item',
      observing: 'Observing item and material...',
      checkingRules: 'Applying segregation rules...',
      clarifyTitle: 'Quick question to be sure',
      clarifySub: 'Please tap the option that matches your item:',
      cannotClassify: "I can't identify this item safely.",
      cannotClassifySub: 'Please take a clearer photo or choose another angle.',
      viewGuide: 'View Waste Guide',
      actionClaimedText: '✓ Segregation Recorded for Household',
      actionPrompt: 'I Segregated This',
      howToPrepare: 'How to prepare:',
      whereToPut: 'Where to dispose:',
      whyTitle: 'Why this category:',
      ruleMandate: 'Standard Sorting Rule',
      holdingRequired: 'Interim Holding Required',
      verifiedService: 'Verified Local Service',
      cameraErrorHeading: 'Camera Unavailable',
      cameraErrorSub: 'Please grant camera access or choose a photo from your gallery.',
      tryCameraAgain: 'Retry Camera',
      retryAnalysis: 'Retry Analysis',
      offlineNotice: 'You are offline. Visual analysis requires an internet connection.',
      findItemOrType: 'Find item in waste guide or describe item',
      notSureContents: 'Not sure / Unknown contents (Keep separate)',
      orDescribeContents: 'Or describe the contents:',
      describeLiquidPlaceholder: 'e.g. water, cooking oil, detergent...',
      submitDescription: 'Submit description',
      searchWasteGuide: 'Search household waste guide...',
      cannotFindDescribe: "Can't find your item? Describe it:",
      itemNamePlaceholder: 'e.g. broken ceramic cup, plastic hanger...',
      conditionClean: 'Clean',
      conditionFoodSoiled: 'Food soiled',
      conditionWet: 'Wet / Liquid',
      conditionBroken: 'Broken / Sharp',
      submitItemForRules: 'Check sorting rules',
      close: 'Close',
      feedbackPrompt: 'Was this sorting recommendation accurate?',
      feedbackAccurate: 'Yes, Accurate',
      feedbackInaccurate: 'No, Inaccurate',
      feedbackTellUsMore: 'Help us improve. What went wrong?',
      feedbackReasonWrongItem: 'Wrong Item Detected',
      feedbackReasonWrongStream: 'Wrong Waste Stream Suggested',
      feedbackReasonUnclear: 'Instructions Unclear',
      feedbackNotePlaceholder: 'Add details (optional, max 100 characters)...',
      feedbackSubmit: 'Submit Feedback',
      feedbackCancel: 'Cancel',
      feedbackSubmitting: 'Submitting...',
      feedbackSuccess: 'Thank you! Your feedback has been received.',
      feedbackError: 'Could not submit feedback. Tap to retry.',
      feedbackRetry: 'Retry',
      privacyNoticeLabel: 'Privacy & Camera Data Transparency Notice',
      privacyNoticeLink: 'Privacy & Camera Data Notice',
      quotaNoticeHeading: 'AI Vision Capacity Reached',
      quotaNoticeSub: 'Image recognition is temporarily unavailable due to capacity limits. Please search our manual waste guide to sort your item accurately.',
      searchCatalogueAction: 'Search Waste Catalogue',
    },
    te: {
      screenTitle: 'చెత్తను స్కాన్ చేయండి',
      backToCamera: 'కెమెరాకు వెళ్లండి',
      centerItem: 'వస్తువును ఫ్రేమ్ మధ్యలో ఉంచండి',
      capture: 'ఫోటో తీయండి',
      upload: 'గ్యాలరీ నుండి ఫోటో',
      retake: 'మళ్లీ ఫోటో తీయండి',
      scanAnother: 'మరొక వస్తువును స్కాన్ చేయండి',
      analyzingHeading: 'వస్తువును పరీక్షిస్తోంది',
      observing: 'వస్తువు మరియు మెటీరియల్‌ను గమనిస్తోంది...',
      checkingRules: 'వేర్పాటు నిబంధనలను పరిశీలిస్తోంది...',
      clarifyTitle: 'ఖచ్చితంగా తెలుసుకోవడానికి ఒక ప్రశ్న',
      clarifySub: 'మీ వస్తువుకు సరిపోయే విభాగాన్ని ఎంచుకోండి:',
      cannotClassify: 'ఈ వస్తువును సురక్షితంగా గుర్తించలేకపోయాము.',
      cannotClassifySub: 'దయచేసి మంచి వెలుతురులో స్పష్టమైన ఫోటో తీయండి.',
      viewGuide: 'వేర్పాటు మార్గదర్శిని చూడండి',
      actionClaimedText: '✓ ఈ వస్తువును వేరు చేశాను',
      actionPrompt: 'నేను దీనిని వేరు చేశాను',
      howToPrepare: 'ఎలా సిద్ధం చేయాలి:',
      whereToPut: 'ఎక్కడ వేయాలి:',
      whyTitle: 'ఎందుకు ఈ విభాగం:',
      ruleMandate: 'ప్రామాణిక వేర్పాటు నిబంధన',
      holdingRequired: 'భద్రంగా వేరుగా ఉంచండి',
      verifiedService: 'ధృవీకరించబడిన స్థానిక సేవ',
      cameraErrorHeading: 'కెమెరా అందుబాటులో లేదు',
      cameraErrorSub: 'కెమెరా అనుమతిని ప్రారంభించండి లేదా గ్యాలరీ నుండి ఫోటోను ఎంచుకోండి.',
      tryCameraAgain: 'కెమెరాను మళ్లీ ప్రారంభించండి',
      retryAnalysis: 'మళ్లీ విశ్లేషించండి',
      offlineNotice: 'మీరు ఆఫ్‌లైన్‌లో ఉన్నారు. ఇంటర్నెట్ కనెక్షన్‌ను తనిఖీ చేయండి.',
      findItemOrType: 'గైడ్‌లో వెతకండి లేదా వస్తువును వివరించండి',
      notSureContents: 'కచ్చితంగా తెలియదు / అస్పష్ట పదార్థం (విడిగా ఉంచండి)',
      orDescribeContents: 'లేదా లోపల ఉన్న ద్రవాన్ని రాయండి:',
      describeLiquidPlaceholder: 'ఉదా. నీరు, వంట నూనె, డిటర్జెంట్...',
      submitDescription: 'వివరణను సమర్పించండి',
      searchWasteGuide: 'వేర్పాటు గైడ్‌లో వెతకండి...',
      cannotFindDescribe: 'వస్తువు కనిపించలేదా? వివరించండి:',
      itemNamePlaceholder: 'ఉదా. పగిలిన పింగాణీ కప్పు, ప్లాస్టిక్ హ్యాంగర్...',
      conditionClean: 'శుభ్రం',
      conditionFoodSoiled: 'ఆహార మరకలు',
      conditionWet: 'తడి / ద్రవం',
      conditionBroken: 'పగిలినది / పదునైనది',
      submitItemForRules: 'నిబంధనలను తనిఖీ చేయండి',
      close: 'మూసివేయి',
      feedbackPrompt: 'ఈ వేర్పాటు సూచన ఖచ్చితమైనదా?',
      feedbackAccurate: 'అవును, ఖచ్చితమైనది',
      feedbackInaccurate: 'కాదు, తప్పుగా ఉంది',
      feedbackTellUsMore: 'మెరుగుపరచడంలో సహాయపడండి. ఏమి తప్పుగా ఉంది?',
      feedbackReasonWrongItem: 'వస్తువు తప్పుగా గుర్తించబడింది',
      feedbackReasonWrongStream: 'తప్పు వ్యర్థ వర్గం సూచించబడింది',
      feedbackReasonUnclear: 'సూచనలు స్పష్టంగా లేవు',
      feedbackNotePlaceholder: 'వివరాలు జోడించండి (ఐచ్ఛికం, గరిష్టంగా 100 అక్షరాలు)...',
      feedbackSubmit: 'అభిప్రాయాన్ని సమర్పించండి',
      feedbackCancel: 'రద్దు చేయండి',
      feedbackSubmitting: 'సమర్పిస్తోంది...',
      feedbackSuccess: 'ధన్యవాదాలు! మీ అభిప్రాయం స్వీకరించబడింది.',
      feedbackError: 'అభిప్రాయాన్ని సమర్పించడం సాధ్యం కాలేదు. మళ్లీ ప్రయత్నించండి.',
      feedbackRetry: 'మళ్లీ ప్రయత్నించండి',
      privacyNoticeLabel: 'గోప్యత & కెమెరా డేటా పారదర్శకత నోటీసు',
      privacyNoticeLink: 'గోప్యత & కెమెరా డేటా నోటీసు',
      quotaNoticeHeading: 'ఏఐ విజన్ పరిమితి ముగిసింది',
      quotaNoticeSub: 'సామర్థ్య పరిమితుల కారణంగా చిత్ర గుర్తింపు తాత్కాలికంగా అందుబాటులో లేదు. మీ వస్తువును సరిగ్గా వేరు చేయడానికి మాన్యువల్ గైడ్‌ని ఉపయోగించండి.',
      searchCatalogueAction: 'వేర్పాటు కేటలాగ్‌లో శోధించండి',
    },
    hi: {
      screenTitle: 'कचरा स्कैन करें',
      backToCamera: 'कैमरे पर वापस जाएं',
      centerItem: 'वस्तु को फ्रेम के बीच में रखें',
      capture: 'फोटो लें',
      upload: 'गैलरी से फोटो चुनें',
      retake: 'दोबारा फोटो लें',
      scanAnother: 'दूसरी वस्तु स्कैन करें',
      analyzingHeading: 'कचरे का विश्लेषण हो रहा है',
      observing: 'सामग्री और वस्तु की पहचान की जा रही है...',
      checkingRules: 'अलगाव नियमों का मिलान किया जा रहा है...',
      clarifyTitle: 'सटीक पहचान के लिए एक प्रश्न',
      clarifySub: 'कृपया वह विकल्प चुनें जो आपकी वस्तु से मेल खाता हो:',
      cannotClassify: 'मैं इस वस्तु को सुरक्षित रूप से पहचानने में सक्षम नहीं हूँ।',
      cannotClassifySub: 'कृपया बेहतर रोशनी में एक स्पष्ट फोटो लें।',
      viewGuide: 'कचरा पृथक्करण गाइड देखें',
      actionClaimedText: '✓ इस कचरे को अलग कर दिया गया',
      actionPrompt: 'मैंने इसे अलग कर दिया',
      howToPrepare: 'तैयारी कैसे करें:',
      whereToPut: 'कहाँ डालना है:',
      whyTitle: 'यह श्रेणी क्यों:',
      ruleMandate: 'मानक छंटाई नियम',
      holdingRequired: 'सुरक्षित अलग रखें',
      verifiedService: 'सत्यापित स्थानीय सेवा',
      cameraErrorHeading: 'कैमरा उपलब्ध नहीं है',
      cameraErrorSub: 'कृपया कैमरा अनुमति दें या गैलरी से फोटो अपलोड करें।',
      tryCameraAgain: 'कैमरा पुनः प्रयास करें',
      retryAnalysis: 'पुनः विश्लेषण करें',
      offlineNotice: 'आप ऑफ़लाइन हैं। फोटो पहचान के लिए इंटरनेट आवश्यक है।',
      findItemOrType: 'गाइड में खोजें या वस्तु का नाम लिखें',
      notSureContents: 'निश्चित नहीं / अज्ञात सामग्री (सुरक्षित अलग रखें)',
      orDescribeContents: 'या अंदर के तरल का नाम लिखें:',
      describeLiquidPlaceholder: 'उदा. पानी, खाने का तेल, डिटर्जेंट...',
      submitDescription: 'विवरण दर्ज करें',
      searchWasteGuide: 'अपशिष्ट गाइड में खोजें...',
      cannotFindDescribe: 'वस्तु नहीं मिली? उसका नाम लिखें:',
      itemNamePlaceholder: 'उदा. टूटा चीनी मिट्टी का कप, प्लास्टिक हैंगर...',
      conditionClean: 'साफ',
      conditionFoodSoiled: 'खाने से सना',
      conditionWet: 'गीला / तरल',
      conditionBroken: 'टूटा / नुकीला',
      submitItemForRules: 'छंटाई नियम देखें',
      close: 'बंद करें',
      feedbackPrompt: 'क्या यह छंटाई सुझाव सटीक था?',
      feedbackAccurate: 'हाँ, सटीक है',
      feedbackInaccurate: 'नहीं, गलत है',
      feedbackTellUsMore: 'सुधार में मदद करें। क्या समस्या थी?',
      feedbackReasonWrongItem: 'गलत वस्तु की पहचान हुई',
      feedbackReasonWrongStream: 'गलत कचरा श्रेणी सुझाई गई',
      feedbackReasonUnclear: 'निर्देश स्पष्ट नहीं हैं',
      feedbackNotePlaceholder: 'विवरण जोड़ें (वैकल्पिक, अधिकतम 100 अक्षर)...',
      feedbackSubmit: 'प्रतिक्रिया सबमिट करें',
      feedbackCancel: 'रद्द करें',
      feedbackSubmitting: 'सबमिट हो रहा है...',
      feedbackSuccess: 'धन्यवाद! आपकी प्रतिक्रिया प्राप्त हो गई है।',
      feedbackError: 'प्रतिक्रिया सबमिट नहीं हो सकी। पुनः प्रयास करें।',
      feedbackRetry: 'पुनः प्रयास करें',
      privacyNoticeLabel: 'गोपनीयता और कैमरा डेटा पारदर्शिता सूचना',
      privacyNoticeLink: 'गोपनीयता और कैमरा डेटा सूचना',
      quotaNoticeHeading: 'एआई विज़न क्षमता सीमा समाप्त',
      quotaNoticeSub: 'दैनिक क्षमता सीमा के कारण फोटो पहचान अस्थायी रूप से अनुपलब्ध है। अपनी वस्तु को सही तरीके से छांटने के लिए मैनुअल गाइड का उपयोग करें।',
      searchCatalogueAction: 'कचरा कैटलॉग में खोजें',
    },
  }[activeLanguage];

  // Camera stream lifecycle
  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    setIsSwitchingCamera(true);
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera access is not supported on this browser or device.');
      }

      // Stop any existing tracks before acquiring new ones
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          const playPromise = videoRef.current.play();
          if (playPromise !== undefined) {
            await playPromise;
          }
        } catch (playErr: unknown) {
          // Gracefully absorb play request interruptions caused by rapid reload or unmount
          if (playErr instanceof DOMException && playErr.name === 'AbortError') {
            // Harmless play request interruption caused by new load request
          } else {
            console.warn('Camera video play note:', playErr);
          }
        }
        if (isMountedRef.current) {
          setCameraActive(true);
          voiceManager.playCue({ id: 'cam_ready', name: 'ready', soundType: 'scan_beep', frequencyHz: 880 });
        }
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const msg = err instanceof Error ? err.message : 'Camera permission denied or camera not available.';
        setCameraError(msg);
        setCameraActive(false);
      }
    } finally {
      if (isMountedRef.current) {
        setIsSwitchingCamera(false);
      }
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
    }
  };

  const handleFlipCamera = () => {
    if (isSubmitting || isSwitchingCamera) return;
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    startCamera(nextMode);
  };

  useEffect(() => {
    isMountedRef.current = true;
    startCamera('environment');
    return () => {
      isMountedRef.current = false;
      stopCamera();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Safe voice prompt player with graceful Telugu handling
  const safeSpeak = async (text: string, customPromptId: string = promptId) => {
    setVoiceNotice(null);
    const speechLangMap: Record<IndianLanguageCode, string> = {
      en: 'en-IN',
      te: 'te-IN',
      hi: 'hi-IN',
    };
    const langTag = speechLangMap[activeLanguage] || 'en-IN';

    if ((language === 'te' && !voiceManager.hasVoiceForLanguage('te')) || (activeLanguage === 'te' && !voiceManager.hasVoiceForLanguage('te'))) {
      const msg = 'ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.';
      setVoiceNotice(msg);
      voiceManager.playCue({ id: 'voice_unavail', name: 'unavail', soundType: 'alert', frequencyHz: 440 });
      return;
    }

    try {
      telemetryService.track('audio_playback_started', {
        audioPromptId: customPromptId,
        language: activeLanguage,
      });
      await speak(text, langTag, customPromptId);
    } catch {
      const fallbackMsgs: Record<IndianLanguageCode, string> = {
        en: 'Voice is not available on this device yet.',
        te: 'ఈ పరికరంలో వాయిస్ ప్రస్తుతం అందుబాటులో లేదు.',
        hi: 'इस डिवाइस पर आवाज़ अभी उपलब्ध नहीं है।',
      };
      setVoiceNotice(fallbackMsgs[activeLanguage]);
    }
  };

  // Section-specific audio playback handler (prevents overlapping speech)
  const handleSpeakSection = (sectionPromptId: string, text: string) => {
    if (isSpeaking && activePromptId === sectionPromptId) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    safeSpeak(text, sectionPromptId);
  };

  // Process captured image through Firebase AI Logic and Rules Engine
  const processImage = async (blob: Blob) => {
    if (isSubmitting) return; // Prevent duplicate rapid submission
    setIsSubmitting(true);
    setLastBlob(blob);
    setStep('analyzing');
    setServiceError(null);
    setActionClaimed(false);
    setUserFeedbackRating(null);
    setVoiceNotice(null);
    setAnalyzingStage(labels.observing);

    scanStartTimeRef.current = Date.now();
    scanSucceededLoggedRef.current = false;
    telemetryService.track('scan_started', { language: activeLanguage });

    try {
      // Step 1: Real Multimodal Vision recognition via Firebase AI Logic
      const recognition = await firebaseAiClassifierService.recognizeImage(blob, blob.type || 'image/jpeg');
      setRawAiRecognition(recognition);

      // Step 2: Check for clarification needs first
      if (recognition.needsClarification && recognition.clarificationOptions && recognition.clarificationOptions.length > 0) {
        setStep('clarifying');
        clarificationStartTimeRef.current = Date.now();
        telemetryService.track('clarification_opened', {
          detectedItem: recognition.detectedItem,
          material: recognition.material,
          confidenceScore: recognition.modelReportedConfidence,
          confidenceLevel: recognition.confidenceLevel,
          clarificationRequired: true,
          language: activeLanguage,
        });

        voiceManager.playCue({ id: 'clarify_tone', name: 'clarify', soundType: 'scan_beep' });
        const questionText =
          recognition.clarificationQuestion?.[activeLanguage] ||
          recognition.clarificationQuestion?.en ||
          'Please clarify what this item is.';
        safeSpeak(questionText);
        setIsSubmitting(false);
        return;
      }

      // Step 3: Hard Safety Principle - UNKNOWN IS A VALID RESULT
      if (recognition.confidenceLevel === 'UNKNOWN_ABSTAIN' || recognition.confidenceLevel === 'LOW') {
        setStep('abstained');
        telemetryService.track('scan_abstained', {
          detectedItem: recognition.detectedItem,
          confidenceScore: recognition.modelReportedConfidence,
          confidenceLevel: recognition.confidenceLevel,
          errorReason: 'low_optical_confidence',
          language: activeLanguage,
        }, Date.now() - scanStartTimeRef.current);

        voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
        safeSpeak(labels.cannotClassify + ' ' + labels.cannotClassifySub);
        setIsSubmitting(false);
        return;
      }

      setAnalyzingStage(labels.checkingRules);

      // Step 4: Deterministic SWM 2026 Rules Evaluation
      const recommendation = await rulesEngine.evaluateRecognition(recognition);

      // If the RulesEngine determines the item is ambiguous or mixed, enforce safe abstention
      if (recommendation.status === 'UNRESOLVED_ABSTAIN' || recommendation.assignedStream === null) {
        setFinalRecommendation(recommendation);
        setStep('abstained');
        telemetryService.track('scan_abstained', {
          detectedItem: recommendation.detectedItem,
          material: recommendation.material,
          confidenceScore: recognition.modelReportedConfidence,
          confidenceLevel: recommendation.confidenceLevel,
          errorReason: 'rules_abstain',
          language: activeLanguage,
        }, Date.now() - scanStartTimeRef.current);

        voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
        safeSpeak(labels.cannotClassify + ' ' + (recommendation.explanationWhy[activeLanguage] || recommendation.explanationWhy.en));
        setIsSubmitting(false);
        return;
      }

      setFinalRecommendation(recommendation);
      setStep('result');
      resultShownTimeRef.current = Date.now();
      if (!scanSucceededLoggedRef.current) {
        scanSucceededLoggedRef.current = true;
        telemetryService.track('scan_succeeded', {
          detectedItem: recommendation.detectedItem,
          material: recommendation.material,
          streamId: recommendation.assignedStream,
          confidenceScore: recognition.modelReportedConfidence,
          confidenceLevel: recommendation.confidenceLevel,
          isSpecialCareCandidate: Boolean(recognition.isSpecialCareHazardCandidate),
          language: activeLanguage,
        }, Date.now() - scanStartTimeRef.current);
      }

      voiceManager.playCue({ id: 'classify_ok', name: 'ok', soundType: 'success' });
    } catch (err: unknown) {
      const isQuota =
        (err instanceof ClassifierError && err.isQuotaExhausted) ||
        (err as any)?.isQuotaExhausted === true ||
        (err as any)?.code === 'QUOTA_EXHAUSTED' ||
        (err instanceof Error &&
          (err.message.toLowerCase().includes('capacity limit') ||
            err.message.toLowerCase().includes('scan limit') ||
            err.message.toLowerCase().includes('quota')));
      setIsQuotaExhausted(isQuota);
      const msg = err instanceof Error ? err.message : 'Visual recognition failed.';
      setServiceError(msg);
      setStep('capture');
      telemetryService.track('scan_failed', {
        errorReason: isQuota ? 'quota_exhausted' : msg,
        language: activeLanguage,
      }, Date.now() - scanStartTimeRef.current);

      voiceManager.playCue({ id: 'classify_err', name: 'err', soundType: 'alert' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Live video frame capture with mobile dimension scaling (caps max dimension to 1024px to prevent giant cellular uploads)
  const handleCapture = () => {
    if (!videoRef.current || isSubmitting) return;
    voiceManager.playCue({ id: 'shutter', name: 'shutter', soundType: 'camera_shutter' });

    const video = videoRef.current;
    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 480;

    // Proportionally scale to 1024px max bounds to optimize upload bandwidth on mobile
    const maxDim = 1024;
    let targetWidth = sourceWidth;
    let targetHeight = sourceHeight;
    if (targetWidth > maxDim || targetHeight > maxDim) {
      if (targetWidth > targetHeight) {
        targetHeight = Math.round((targetHeight * maxDim) / targetWidth);
        targetWidth = maxDim;
      } else {
        targetWidth = Math.round((targetWidth * maxDim) / targetHeight);
        targetHeight = maxDim;
      }
    }

    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        updatePreviewUrl(url);
        stopCamera();
        processImage(blob);
      },
      'image/jpeg',
      0.85
    );
  };

  // Device file upload with proportional downscaling for high-resolution mobile camera pictures
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isSubmitting) return;

    const rawUrl = URL.createObjectURL(file);
    const img = new Image();
    img.src = rawUrl;
    img.onload = () => {
      URL.revokeObjectURL(rawUrl);
      const maxDim = 1024;
      let targetWidth = img.naturalWidth || img.width;
      let targetHeight = img.naturalHeight || img.height;

      if (targetWidth > maxDim || targetHeight > maxDim) {
        if (targetWidth > targetHeight) {
          targetHeight = Math.round((targetHeight * maxDim) / targetWidth);
          targetWidth = maxDim;
        } else {
          targetWidth = Math.round((targetWidth * maxDim) / targetHeight);
          targetHeight = maxDim;
        }
      }

      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        canvas.toBlob(
          (scaledBlob) => {
            if (!scaledBlob) return;
            const preview = URL.createObjectURL(scaledBlob);
            updatePreviewUrl(preview);
            stopCamera();
            voiceManager.playCue({ id: 'photo_sel', name: 'photo', soundType: 'scan_beep', frequencyHz: 750 });
            processImage(scaledBlob);
          },
          'image/jpeg',
          0.85
        );
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(rawUrl);
      const fallbackUrl = URL.createObjectURL(file);
      updatePreviewUrl(fallbackUrl);
      stopCamera();
      processImage(file);
    };
  };

  // Handle Clarification Option Selection (Targeted 2-3 choices, never 4-stream guessing grid)
  const handleClarificationSelect = async (option: ClarificationOption) => {
    if (!rawAiRecognition || isSubmitting) return;
    setIsSubmitting(true);

    const duration = Date.now() - clarificationStartTimeRef.current;
    telemetryService.track('clarification_selected', {
      clarificationOptionId: option.id,
      material: option.material,
      streamId: option.candidateStream,
      language: activeLanguage,
    }, duration);

    const resolvedRecognition: AiRecognitionOutput = {
      ...rawAiRecognition,
      material: option.material,
      needsClarification: false,
      candidateStreams: [option.candidateStream],
      confidenceLevel: 'HIGH',
    };

    const recommendation = await rulesEngine.evaluateRecognition(resolvedRecognition);

    if (recommendation.status === 'UNRESOLVED_ABSTAIN' || recommendation.assignedStream === null) {
      setFinalRecommendation(recommendation);
      setStep('abstained');
      voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
      setIsSubmitting(false);
      return;
    }

    setFinalRecommendation(recommendation);
    setStep('result');
    resultShownTimeRef.current = Date.now();
    voiceManager.playCue({ id: 'clarify_done', name: 'done', soundType: 'success' });
    if (!scanSucceededLoggedRef.current) {
      scanSucceededLoggedRef.current = true;
      telemetryService.track('scan_succeeded', {
        detectedItem: recommendation.detectedItem,
        material: recommendation.material,
        streamId: recommendation.assignedStream,
        confidenceScore: rawAiRecognition.modelReportedConfidence,
        confidenceLevel: recommendation.confidenceLevel,
        isSpecialCareCandidate: Boolean(rawAiRecognition.isSpecialCareHazardCandidate),
        language: activeLanguage,
      }, Date.now() - scanStartTimeRef.current);
    }
    setIsSubmitting(false);
  };

  // Handle Clarification "Not sure / Unknown contents"
  const handleClarificationNotSure = async () => {
    if (!rawAiRecognition || isSubmitting) return;
    setIsSubmitting(true);

    const duration = Date.now() - clarificationStartTimeRef.current;
    telemetryService.track('clarification_not_sure', {
      language: activeLanguage,
    }, duration);

    const resolvedRecognition: AiRecognitionOutput = {
      ...rawAiRecognition,
      material: 'unknown_liquid_container',
      needsClarification: false,
      candidateStreams: ['special_care'],
      confidenceLevel: 'UNKNOWN_ABSTAIN',
    };

    const recommendation = await rulesEngine.evaluateRecognition(resolvedRecognition);
    setFinalRecommendation(recommendation);
    setStep('abstained');
    voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
    setIsSubmitting(false);
  };

  // Handle Clarification Custom Liquid Description
  const handleCustomLiquidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawAiRecognition || !customLiquidDesc.trim() || isSubmitting) return;
    setIsSubmitting(true);

    const duration = Date.now() - clarificationStartTimeRef.current;
    telemetryService.track('clarification_custom_submitted', {
      searchQueryLength: customLiquidDesc.trim().length,
      language: activeLanguage,
    }, duration);

    const desc = customLiquidDesc.trim().toLowerCase();
    const isOil = desc.includes('oil');
    const isWater = desc.includes('water') || desc.includes('tea') || desc.includes('juice');
    const isChemical =
      desc.includes('chemical') ||
      desc.includes('paint') ||
      desc.includes('thinner') ||
      desc.includes('pesticide') ||
      desc.includes('acid') ||
      desc.includes('kerosene') ||
      desc.includes('fuel');

    const resolvedRecognition: AiRecognitionOutput = {
      ...rawAiRecognition,
      detectedItem: `${rawAiRecognition.detectedItem} (${customLiquidDesc.trim()})`,
      material: isOil
        ? 'liquid_oil_container'
        : isWater
        ? 'liquid_water_container'
        : isChemical
        ? 'chemical_toxic'
        : 'unknown_liquid_container',
      needsClarification: false,
      candidateStreams: isChemical ? ['special_care'] : ['dry'],
      confidenceLevel: isChemical || isOil || isWater ? 'HIGH' : 'UNKNOWN_ABSTAIN',
    };

    const recommendation = await rulesEngine.evaluateRecognition(resolvedRecognition);
    setFinalRecommendation(recommendation);
    if (recommendation.status === 'UNRESOLVED_ABSTAIN' || recommendation.assignedStream === null) {
      setStep('abstained');
      voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
    } else {
      setStep('result');
      resultShownTimeRef.current = Date.now();
      voiceManager.playCue({ id: 'clarify_done', name: 'done', soundType: 'success' });
      if (!scanSucceededLoggedRef.current) {
        scanSucceededLoggedRef.current = true;
        telemetryService.track('scan_succeeded', {
          detectedItem: recommendation.detectedItem,
          material: recommendation.material,
          streamId: recommendation.assignedStream,
          confidenceScore: rawAiRecognition.modelReportedConfidence,
          confidenceLevel: recommendation.confidenceLevel,
          isSpecialCareCandidate: Boolean(rawAiRecognition.isSpecialCareHazardCandidate),
          language: activeLanguage,
        }, Date.now() - scanStartTimeRef.current);
      }
    }
    setIsSubmitting(false);
  };

  // Handle Catalogue Item Selection
  const handleSelectCatalogueItem = async (item: TaxonomyEntry) => {
    setIsFindItemOpen(false);
    setIsSubmitting(true);
    setStep('analyzing');
    setAnalyzingStage(labels.checkingRules);

    telemetryService.track('manual_catalog_selected', {
      detectedItem: item.itemCategory,
      material: item.primaryMaterial,
      streamId: item.candidateStream || undefined,
      language: activeLanguage,
    });

    const simulatedRecognition: AiRecognitionOutput = {
      detectedItem: item.itemCategory,
      material: item.primaryMaterial,
      condition: 'clean',
      candidateStreams: item.candidateStream ? [item.candidateStream] : [],
      modelReportedConfidence: 1.0,
      confidenceLevel: item.candidateStream ? 'HIGH' : 'UNKNOWN_ABSTAIN',
      calibrationMethod: 'model_self_reported',
      needsClarification: false,
      isSpecialCareHazardCandidate: item.candidateStream === 'special_care',
    };

    setRawAiRecognition(simulatedRecognition);
    const recommendation = await rulesEngine.evaluateRecognition(simulatedRecognition);
    setFinalRecommendation(recommendation);
    if (recommendation.status === 'UNRESOLVED_ABSTAIN' || recommendation.assignedStream === null) {
      setStep('abstained');
      voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
    } else {
      setStep('result');
      resultShownTimeRef.current = Date.now();
      voiceManager.playCue({ id: 'classify_ok', name: 'ok', soundType: 'success' });
    }
    setIsSubmitting(false);
  };

  // Handle User Described Custom Item Submission
  const handleDescribeCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customItemName.trim() || isSubmitting) return;
    setIsFindItemOpen(false);
    setIsSubmitting(true);
    setStep('analyzing');
    setAnalyzingStage(labels.checkingRules);

    telemetryService.track('manual_custom_described', {
      searchQueryLength: customItemName.trim().length,
      material: customMaterial,
      language: activeLanguage,
    });

    const isSpecial =
      customMaterial === 'e_waste_chemical' ||
      customItemName.toLowerCase().includes('chemical') ||
      customItemName.toLowerCase().includes('battery') ||
      customItemName.toLowerCase().includes('medicine') ||
      customItemName.toLowerCase().includes('bulb');

    const customRecognition: AiRecognitionOutput = {
      detectedItem: customItemName.trim(),
      material: customMaterial,
      condition: customCondition as any,
      candidateStreams: isSpecial ? ['special_care'] : ['dry'],
      modelReportedConfidence: 0.8,
      confidenceLevel: 'MEDIUM',
      calibrationMethod: 'model_self_reported',
      needsClarification: false,
      isSpecialCareHazardCandidate: isSpecial,
    };

    setRawAiRecognition(customRecognition);
    const recommendation = await rulesEngine.evaluateRecognition(customRecognition);
    setFinalRecommendation(recommendation);
    if (recommendation.status === 'UNRESOLVED_ABSTAIN' || recommendation.assignedStream === null) {
      setStep('abstained');
      voiceManager.playCue({ id: 'abstain_tone', name: 'abstain', soundType: 'alert' });
    } else {
      setStep('result');
      resultShownTimeRef.current = Date.now();
      voiceManager.playCue({ id: 'classify_ok', name: 'ok', soundType: 'success' });
    }
    setIsSubmitting(false);
  };

  // Handle User Action Claim (Strictly separate claimed from verified)
  const handleConfirmAction = async () => {
    if (!finalRecommendation || !finalRecommendation.assignedStream || actionClaimed) return;

    setActionClaimed(true);
    voiceManager.playCue({ id: 'action_confirmed', name: 'confirmed', soundType: 'success' });

    const isUserCorrection = rawAiRecognition?.candidateStreams[0] !== finalRecommendation.assignedStream;
    const durationToActionClaim = Date.now() - resultShownTimeRef.current;

    telemetryService.track('action_claim_submitted', {
      streamId: finalRecommendation.assignedStream,
      detectedItem: finalRecommendation.detectedItem,
      material: finalRecommendation.material,
      userCorrection: isUserCorrection,
      confidenceLevel: finalRecommendation.confidenceLevel,
      language: activeLanguage,
    }, durationToActionClaim);

    await behaviorService.recordAction({
      userId: '',
      householdId,
      detectedItem: finalRecommendation.detectedItem,
      material: finalRecommendation.material,
      predictedStream: rawAiRecognition?.candidateStreams[0] || finalRecommendation.assignedStream,
      finalStream: finalRecommendation.assignedStream,
      confidenceScore: rawAiRecognition?.modelReportedConfidence || 1.0,
      confidenceLevel: finalRecommendation.confidenceLevel,
      clarificationRequired: Boolean(rawAiRecognition?.needsClarification),
      userCorrection: isUserCorrection,
      actionClaimed: true,
      actionVerified: false, // Enforced false by firestore.rules
      verificationMethod: 'self_claim',
      jurisdictionId: finalRecommendation.jurisdictionId,
      language: activeLanguage,
    });
  };

  // User feedback on recommendation accuracy - Positive (Thumbs Up)
  const handleFeedbackAccurate = async () => {
    if (userFeedbackRating !== null || isSubmittingFeedback) return;
    setIsSubmittingFeedback(true);
    setFeedbackSubmitError(null);

    voiceManager.playCue({ id: 'feedback_cue', name: 'cue', soundType: 'scan_beep', frequencyHz: 800 });
    telemetryService.track('user_feedback_submitted', {
      rating: 'accurate',
      streamId: finalRecommendation?.assignedStream || undefined,
      detectedItem: finalRecommendation?.detectedItem,
      material: finalRecommendation?.material,
      language: activeLanguage,
    });

    const success = await telemetryService.flush();
    if (success) {
      setUserFeedbackRating('accurate');
      setFeedbackSubmitSuccess(true);
      setIsFeedbackFormOpen(false);
    } else {
      setFeedbackSubmitError(labels.feedbackError);
    }
    setIsSubmittingFeedback(false);
  };

  // Open structured negative feedback form on Thumbs Down
  const handleFeedbackInaccurateClick = () => {
    if (userFeedbackRating !== null || isSubmittingFeedback) return;
    setIsFeedbackFormOpen(true);
    setFeedbackSubmitError(null);
  };

  // Cancel structured feedback form
  const handleCancelFeedback = () => {
    setIsFeedbackFormOpen(false);
    setSelectedFeedbackReason(null);
    setFeedbackNote('');
    setFeedbackSubmitError(null);
  };

  // Submit structured negative feedback
  const handleSubmitInaccurateFeedback = async () => {
    if (!selectedFeedbackReason || isSubmittingFeedback) return;

    setIsSubmittingFeedback(true);
    setFeedbackSubmitError(null);

    // Sanitize note: max 100 chars, strip HTML tags
    const sanitizedNote = feedbackNote
      .trim()
      .slice(0, 100)
      .replace(/[<>]/g, '');

    voiceManager.playCue({ id: 'feedback_cue', name: 'cue', soundType: 'scan_beep', frequencyHz: 800 });
    telemetryService.track('user_feedback_submitted', {
      rating: 'inaccurate',
      feedbackReason: selectedFeedbackReason,
      feedbackNote: sanitizedNote || undefined,
      streamId: finalRecommendation?.assignedStream || undefined,
      detectedItem: finalRecommendation?.detectedItem,
      material: finalRecommendation?.material,
      language: activeLanguage,
    });

    const success = await telemetryService.flush();
    if (success) {
      setUserFeedbackRating('inaccurate');
      setFeedbackSubmitSuccess(true);
      setIsFeedbackFormOpen(false);
    } else {
      setFeedbackSubmitError(labels.feedbackError);
    }
    setIsSubmittingFeedback(false);
  };

  // Reset to live camera
  const handleRetake = () => {
    if (step === 'clarifying') {
      telemetryService.track('clarification_abandoned', { language: activeLanguage });
    } else {
      telemetryService.track('scan_retake', { language: activeLanguage });
    }

    stopSpeaking();
    onClearSession?.();
    updatePreviewUrl(null);
    setLastBlob(null);
    setRawAiRecognition(null);
    setFinalRecommendation(null);
    setServiceError(null);
    setIsQuotaExhausted(false);
    setActionClaimed(false);
    setUserFeedbackRating(null);
    setIsFeedbackFormOpen(false);
    setSelectedFeedbackReason(null);
    setFeedbackNote('');
    setIsSubmittingFeedback(false);
    setFeedbackSubmitSuccess(false);
    setFeedbackSubmitError(null);
    setVoiceNotice(null);
    setIsSubmitting(false);
    setStep('capture');
    startCamera(facingMode);
  };

  return (
    <div className="space-y-4 pb-24 max-w-md mx-auto w-full">
      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Offline Alert Badge */}
      {!isOnline && (
        <div className="p-3 rounded-2xl bg-amber-950/80 border border-amber-800 text-xs text-amber-200 flex items-center gap-2 shadow-sm">
          <WifiOff size={16} className="shrink-0 text-amber-400" />
          <span>{labels.offlineNotice}</span>
        </div>
      )}

      {/* Mobile Top Header with Back Navigation */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          {step !== 'capture' && (
            <button
              type="button"
              onClick={handleRetake}
              aria-label={labels.backToCamera}
              className="w-10 h-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center border border-slate-700 active:scale-95 transition-transform"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight flex items-center gap-1.5">
              <Sparkles size={18} className="text-emerald-400" />
              {labels.screenTitle}
            </h1>
            <p className="text-xs text-slate-400">National Waste Rules 2026</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Privacy & Camera Data Transparency Notice Button */}
          <button
            type="button"
            onClick={() => setIsPrivacyModalOpen(true)}
            aria-label={labels.privacyNoticeLabel}
            title={labels.privacyNoticeLabel}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 active:scale-95 flex items-center justify-center transition-all"
          >
            <Shield size={18} className="text-emerald-400" />
          </button>

          {/* Spoken Voice Assistant Toggle */}
          <button
            type="button"
            onClick={() => {
              if (isAudioActive) {
                stopSpeaking();
                return;
              }
              safeSpeak(
                activeLanguage === 'te'
                  ? 'వ్యర్థ వస్తువును కెమెరా ఫ్రేమ్ మధ్యలో ఉంచి ఫోటో తీయండి.'
                  : activeLanguage === 'hi'
                  ? 'कचरे की वस्तु को कैमरे के फ्रेम में रखें और फोटो लें।'
                  : 'Frame the waste item clearly inside the viewfinder.',
                promptId
              );
            }}
            aria-label={isAudioActive ? 'Stop audio' : 'Toggle voice guidance'}
            className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-all ${
              isAudioActive
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500'
                : isMuted
                ? 'bg-slate-800/40 text-slate-500 border-slate-700/40'
                : 'bg-slate-800 text-emerald-400 border-slate-700 hover:bg-slate-700 active:scale-95'
            }`}
          >
            {isAudioActive ? <Square size={15} className="fill-current" /> : isMuted ? <VolumeX size={18} /> : <Volume2 size={20} />}
          </button>
        </div>
      </div>

      {/* Localized Voice Notice for Missing Voicepack */}
      {voiceNotice && (
        <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-800/50 text-xs text-amber-200 flex items-center justify-between">
          <span>{voiceNotice}</span>
          <button
            type="button"
            onClick={() => setVoiceNotice(null)}
            className="text-amber-400 text-xs ml-2 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. MOBILE CAMERA VIEWPORT */}
      <div className="relative aspect-[3/4] w-full rounded-3xl overflow-hidden bg-slate-950 border-2 border-slate-800 flex items-center justify-center shadow-2xl">
        {/* Live Video Feed */}
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-cover ${
            facingMode === 'user' ? '-scale-x-100' : ''
          } ${cameraActive && !previewUrl ? 'block' : 'hidden'}`}
        />

        {/* Still Frame Preview */}
        {previewUrl && (
          <img src={previewUrl} alt="Captured item frame" className="absolute inset-0 w-full h-full object-cover" />
        )}

        {/* Camera Flip Control (Rear/Front) */}
        {cameraActive && !previewUrl && step === 'capture' && (
          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={isSubmitting || isSwitchingCamera}
            aria-label="Flip Camera (Front/Rear)"
            className="absolute top-4 right-4 z-10 w-11 h-11 rounded-full bg-slate-900/80 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-95 transition-transform shadow-lg disabled:opacity-50"
          >
            <FlipHorizontal size={20} className={isSwitchingCamera ? 'opacity-50' : ''} />
          </button>
        )}

        {/* Honest Progressive Analyzing Overlay */}
        {step === 'analyzing' && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20 px-6 text-center">
            <div className="w-14 h-14 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            <div className="text-base font-bold text-emerald-300">{labels.analyzingHeading}</div>
            <div className="text-xs text-slate-300 animate-pulse">{analyzingStage}</div>
          </div>
        )}

        {/* Camera Permission / Error State with Retry Button */}
        {cameraError && !previewUrl && (
          <div className="p-6 text-center z-10 max-w-xs space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-950/60 border border-amber-800/60 text-amber-400 mx-auto flex items-center justify-center">
              <AlertCircle size={24} />
            </div>
            <div className="text-sm font-semibold text-slate-200">{labels.cameraErrorHeading}</div>
            <p className="text-xs text-slate-400">{labels.cameraErrorSub}</p>
            <div className="flex flex-col gap-2 pt-1">
              <Button
                variant="primary"
                size="md"
                onClick={() => startCamera(facingMode)}
                className="min-h-[46px] w-full flex items-center justify-center gap-2"
              >
                <RefreshCw size={16} />
                <span>{labels.tryCameraAgain}</span>
              </Button>
              <Button
                variant="outline"
                size="md"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] w-full"
              >
                <Upload size={16} className="mr-2" />
                {labels.upload}
              </Button>
            </div>
          </div>
        )}

        {/* Visual Frame Reticle */}
        {!previewUrl && cameraActive && (
          <div className="absolute inset-6 border border-white/25 rounded-3xl pointer-events-none flex flex-col justify-between p-3">
            <div className="flex justify-between">
              <span className="w-6 h-6 border-t-2 border-l-2 border-emerald-400 rounded-tl-lg" />
              <span className="w-6 h-6 border-t-2 border-r-2 border-emerald-400 rounded-tr-lg" />
            </div>
            <div className="text-center">
              <span className="text-xs font-medium tracking-wide text-white/95 bg-slate-900/85 px-3 py-1.5 rounded-full backdrop-blur-md shadow-sm">
                {labels.centerItem}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="w-6 h-6 border-b-2 border-l-2 border-emerald-400 rounded-bl-lg" />
              <span className="w-6 h-6 border-b-2 border-r-2 border-emerald-400 rounded-br-lg" />
            </div>
          </div>
        )}
      </div>

      {/* Hidden File Input for Device Image Selection */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* 2. PRIMARY MOBILE CAMERA TOUCH CONTROLS */}
      {step === 'capture' && !serviceError && (
        <div className="flex items-center justify-center gap-6 pt-2">
          {/* Gallery / File Picker */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSubmitting}
            aria-label={labels.upload}
            className="w-13 h-13 rounded-2xl bg-slate-800/90 border border-slate-700 text-slate-300 flex items-center justify-center active:scale-95 transition-transform hover:bg-slate-700 disabled:opacity-50"
          >
            <Upload size={22} />
          </button>

          {/* Primary Mobile Shutter Button (72px touch target) */}
          <button
            type="button"
            onClick={handleCapture}
            disabled={!cameraActive || isSubmitting}
            aria-label={labels.capture}
            className="w-18 h-18 rounded-full border-4 border-emerald-500/40 p-1 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50 shadow-xl"
          >
            <div className="w-full h-full rounded-full bg-emerald-500 flex items-center justify-center text-slate-950 shadow-inner">
              <Camera size={30} className="stroke-[2.2]" />
            </div>
          </button>

          {/* Camera Flip Shortcut */}
          <button
            type="button"
            onClick={handleFlipCamera}
            disabled={!cameraActive || isSubmitting}
            aria-label="Switch camera"
            className="w-13 h-13 rounded-2xl bg-slate-800/90 border border-slate-700 text-slate-300 flex items-center justify-center active:scale-95 transition-transform hover:bg-slate-700 disabled:opacity-50"
          >
            <FlipHorizontal size={22} />
          </button>
        </div>
      )}

      {/* Alternative manual entry point when camera capture is active */}
      {step === 'capture' && !serviceError && (
        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={() => {
              telemetryService.track('manual_search_opened', { language: activeLanguage });
              setIsFindItemOpen(true);
            }}
            className="text-xs font-semibold text-slate-300 hover:text-white flex items-center justify-center gap-1.5 mx-auto px-4 py-2 rounded-xl bg-slate-800/80 border border-slate-700/80 active:scale-95 transition-all"
          >
            <Search size={14} className="text-emerald-400" />
            <span>{labels.findItemOrType}</span>
          </button>
        </div>
      )}

      {/* Privacy Notice Link on Capture View */}
      {step === 'capture' && (
        <div className="pt-1.5 text-center">
          <button
            type="button"
            onClick={() => setIsPrivacyModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 active:scale-95 transition-all py-1 px-3 rounded-lg"
          >
            <Shield size={13} className="text-emerald-400" />
            <span>{labels.privacyNoticeLink}</span>
          </button>
        </div>
      )}

      {/* Recognition Notice with Fallback to Manual Search when Quota Exhausted */}
      {serviceError && step === 'capture' && (
        <div className="rounded-2xl bg-amber-950/40 border border-amber-800/60 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <ShieldAlert size={16} />
            <span>{isQuotaExhausted ? labels.quotaNoticeHeading : 'Connection Notice'}</span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{serviceError}</p>

          {isQuotaExhausted && (
            <p className="text-xs text-amber-300/90 leading-relaxed">
              {labels.quotaNoticeSub}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            {isQuotaExhausted ? (
              /* When quota is exhausted, NEVER offer automatic or immediate retry analysis. Provide manual search */
              <Button
                variant="primary"
                size="sm"
                fullWidth
                onClick={() => {
                  telemetryService.track('manual_search_opened', {
                    language: activeLanguage,
                  });
                  setIsFindItemOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 font-bold"
              >
                <Search size={14} />
                <span>{labels.searchCatalogueAction}</span>
              </Button>
            ) : (
              /* For transient errors, allow retry if last captured frame exists */
              lastBlob && (
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  disabled={isSubmitting}
                  onClick={() => processImage(lastBlob)}
                  className="flex items-center justify-center gap-1.5 font-bold"
                >
                  <RefreshCw size={14} className={isSubmitting ? 'animate-spin' : ''} />
                  <span>{labels.retryAnalysis}</span>
                </Button>
              )
            )}
            <Button
              variant="outline"
              size="sm"
              fullWidth
              onClick={handleRetake}
              className="flex items-center justify-center gap-1.5"
            >
              <Camera size={14} />
              <span>{labels.retake}</span>
            </Button>
          </div>
        </div>
      )}

      {/* 3. CLARIFICATION STEP (Targeted 2-3 choices, never 4-stream guessing grid) */}
      {step === 'clarifying' && rawAiRecognition && (
        <div className="rounded-3xl p-5 border border-sky-500/50 bg-slate-900 space-y-4 shadow-xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
            <HelpCircle size={18} />
            <span>{labels.clarifyTitle}</span>
          </div>

          <div className="text-base font-semibold text-white leading-relaxed">
            {rawAiRecognition.clarificationQuestion?.[activeLanguage] ||
              rawAiRecognition.clarificationQuestion?.en ||
              labels.clarifySub}
          </div>

          <div className="space-y-2.5 pt-1">
            {rawAiRecognition.clarificationOptions?.map((opt) => {
              const streamDef = INDIA_V1_STREAMS[opt.candidateStream];
              const optLabel = opt.label[activeLanguage] || opt.label.en;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleClarificationSelect(opt)}
                  className="w-full flex items-center justify-between p-4 rounded-2xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 hover:border-sky-400 transition-all text-left active:scale-[0.98] min-h-[56px] disabled:opacity-50"
                >
                  <div className="flex items-center gap-3.5">
                    {streamDef && (
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md"
                        style={{ backgroundColor: streamDef.defaultColorHex }}
                      >
                        <StreamIcon streamId={streamDef.id} size={22} />
                      </div>
                    )}
                    <div>
                      <div className="text-sm font-bold text-white">{optLabel}</div>
                      <div className="text-xs text-slate-400 capitalize">{opt.candidateStream.replace('_', ' ')} Stream</div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-sky-400 px-3 py-1 rounded-full bg-sky-950/60 border border-sky-800/60">
                    Select
                  </span>
                </button>
              );
            })}

            {/* Honest uncertainty option: Not sure / Unknown contents */}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleClarificationNotSure}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-slate-850 hover:bg-slate-800 border border-dashed border-slate-600 hover:border-amber-400 transition-all text-left active:scale-[0.98] min-h-[52px] disabled:opacity-50"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-950/70 border border-amber-800/70 flex items-center justify-center text-amber-400 shrink-0">
                  <ShieldAlert size={20} />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-200">{labels.notSureContents}</div>
                  <div className="text-[11px] text-slate-400">Never guess unverified chemicals or oils</div>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-amber-400 px-2.5 py-1 rounded-full bg-amber-950/60 border border-amber-800/60">
                Hold
              </span>
            </button>
          </div>

          {/* Optional inline description for liquids / container contents */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            {!isDescribingLiquid ? (
              <button
                type="button"
                onClick={() => setIsDescribingLiquid(true)}
                className="text-xs text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1.5"
              >
                <span>+ {labels.orDescribeContents}</span>
              </button>
            ) : (
              <form onSubmit={handleCustomLiquidSubmit} className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  {labels.orDescribeContents}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customLiquidDesc}
                    onChange={(e) => setCustomLiquidDesc(e.target.value)}
                    placeholder={labels.describeLiquidPlaceholder}
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                    autoFocus
                  />
                  <Button type="submit" variant="primary" size="sm" disabled={!customLiquidDesc.trim() || isSubmitting}>
                    {labels.submitDescription}
                  </Button>
                </div>
              </form>
            )}
          </div>

          <Button variant="outline" size="md" onClick={handleRetake} fullWidth className="mt-2 min-h-[48px]">
            <RefreshCw size={16} className="mr-2" />
            {labels.retake}
          </Button>
        </div>
      )}

      {/* 4. ABSTENTION STEP (Safe "Cannot classify safely" - NO random guessing encouraged) */}
      {step === 'abstained' && (
        <div className="rounded-3xl p-5 border border-amber-600/50 bg-slate-900 space-y-4 shadow-xl text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-950/80 border border-amber-800/80 text-amber-400 mx-auto flex items-center justify-center shadow-lg">
            <ShieldAlert size={28} />
          </div>

          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">{labels.cannotClassify}</h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-xs mx-auto">
              {labels.cannotClassifySub}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-800/40 text-left text-xs text-amber-200/90 leading-relaxed">
            {finalRecommendation?.explanationWhy[activeLanguage] ||
              rawAiRecognition?.uncertaintyNotes ||
              'To avoid contaminating recycling or compost, we do not guess when image evidence is unclear.'}
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            <Button
              variant="primary"
              size="lg"
              onClick={handleRetake}
              fullWidth
              className="font-bold min-h-[50px] flex items-center justify-center gap-2"
            >
              <RefreshCw size={18} />
              <span>{labels.retake}</span>
            </Button>

            {onNavigateToLearn && (
              <Button
                variant="outline"
                size="md"
                onClick={onNavigateToLearn}
                fullWidth
                className="min-h-[48px] flex items-center justify-center gap-2"
              >
                <BookOpen size={18} className="text-emerald-400" />
                <span>{labels.viewGuide}</span>
              </Button>
            )}

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setIsPrivacyModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 active:scale-95 transition-all py-1 px-3 rounded-lg"
              >
                <Shield size={13} className="text-emerald-400" />
                <span>{labels.privacyNoticeLink}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. MOBILE RESULT SCREEN (PRIORITY ORDER: WHAT -> WHICH STREAM -> HOW TO PREPARE -> WHERE -> WHY -> ACTION) */}
      {step === 'result' && finalRecommendation && finalRecommendation.assignedStream && (
        <div className="space-y-4">
          <div className="rounded-3xl p-5 border border-slate-700/80 bg-slate-900 space-y-4 shadow-2xl">
            {/* In-Place Result Language Selector (EN | TE | HI) */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {activeLanguage === 'te' ? 'భాష' : activeLanguage === 'hi' ? 'भाषा' : 'Language'}
              </span>
              <div className="flex items-center gap-1 bg-slate-800/90 p-0.5 rounded-xl border border-slate-700">
                {(['en', 'te', 'hi'] as const).map((langCode) => (
                  <button
                    key={langCode}
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      setActiveLanguage(langCode);
                      localStorage.setItem('sortwise_language', langCode);
                      onLanguageChange?.(langCode);
                    }}
                    className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-all ${
                      activeLanguage === langCode
                        ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                    }`}
                  >
                    {langCode === 'en' ? 'English' : langCode === 'te' ? 'తెలుగు' : 'हिन्दी'}
                  </button>
                ))}
              </div>
            </div>

            {/* 1. WHAT IS THIS? */}
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">Identified Item</span>
                <h2 className="text-xl font-extrabold text-white mt-0.5">{finalRecommendation.detectedItem}</h2>
                <div className="inline-block mt-1 text-xs text-slate-300 px-2.5 py-0.5 rounded-md bg-slate-800 border border-slate-700 capitalize">
                  {finalRecommendation.material.replace(/_/g, ' ')}
                </div>
              </div>

              {/* Item-specific audio button */}
              <button
                type="button"
                onClick={() =>
                  handleSpeakSection(
                    'result_item_voice',
                    `${finalRecommendation.detectedItem}. ${finalRecommendation.material.replace(/_/g, ' ')}.`
                  )
                }
                aria-label="Listen to item identification"
                className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 text-emerald-400 flex items-center justify-center active:scale-95 transition-transform"
              >
                {isSpeaking && (activePromptId === 'result_item_voice' || activePromptId === 'result_voice_prompt') ? (
                  <Square size={16} className="fill-current text-emerald-400" />
                ) : (
                  <Volume2 size={18} />
                )}
              </button>
            </div>

            {/* 2. WHICH STREAM? (High-Contrast Visual Banner) */}
            {(() => {
              const streamDef = INDIA_V1_STREAMS[finalRecommendation.assignedStream];
              const content = streamDef?.translations[activeLanguage] || streamDef?.translations.en;
              return (
                <div
                  className="p-4 rounded-2xl border flex items-center justify-between shadow-lg"
                  style={{
                    backgroundColor: streamDef?.bgLightHex || '#064e3b',
                    borderColor: streamDef?.borderColorHex || '#10b981',
                  }}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-md"
                      style={{ backgroundColor: streamDef?.defaultColorHex || '#10b981' }}
                    >
                      <StreamIcon streamId={finalRecommendation.assignedStream} size={30} />
                    </div>
                    <div>
                      <div className="text-lg font-black text-white tracking-wide">
                        {content?.title || finalRecommendation.assignedStream.replace(/_/g, ' ').toUpperCase()}
                      </div>
                      <div className="text-xs text-slate-100 font-medium mt-0.5">
                        {streamDef?.suggestedContainerName}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. HOW SHOULD I PREPARE IT? (Clear Step-by-Step Cards) */}
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle size={15} />
                  {labels.howToPrepare}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const steps = finalRecommendation.preparationSteps[activeLanguage] || finalRecommendation.preparationSteps.en;
                    handleSpeakSection('result_prep_voice', steps.join('. '));
                  }}
                  aria-label="Listen to preparation instructions"
                  className="w-8 h-8 rounded-lg bg-slate-900/80 border border-slate-700 text-emerald-400 flex items-center justify-center active:scale-95 transition-transform"
                >
                  {isSpeaking && activePromptId === 'result_prep_voice' ? (
                    <Square size={13} className="fill-current text-emerald-400" />
                  ) : (
                    <Volume2 size={15} />
                  )}
                </button>
              </div>

              <ul className="space-y-2 text-xs text-slate-100">
                {(finalRecommendation.preparationSteps[activeLanguage] || finalRecommendation.preparationSteps.en).map(
                  (stepText, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 bg-slate-900/60 p-2.5 rounded-xl border border-slate-750">
                      <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{stepText}</span>
                    </li>
                  )
                )}
              </ul>
            </div>

            {/* 4. WHERE TO DISPOSE & AVAILABILITY STATUS */}
            <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  {labels.whereToPut}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const action = finalRecommendation.disposalAction[activeLanguage] || finalRecommendation.disposalAction.en;
                      handleSpeakSection('result_disposal_voice', action);
                    }}
                    aria-label="Listen to disposal guidance"
                    className="w-7 h-7 rounded-lg bg-slate-900/80 border border-slate-700 text-emerald-400 flex items-center justify-center active:scale-95 transition-transform"
                  >
                    {isSpeaking && activePromptId === 'result_disposal_voice' ? (
                      <Square size={12} className="fill-current text-emerald-400" />
                    ) : (
                      <Volume2 size={14} />
                    )}
                  </button>
                  <span
                    className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                      finalRecommendation.availabilityStatus === 'LOCAL_SERVICE_VERIFIED'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : finalRecommendation.availabilityStatus === 'RULE_SUPPORTED'
                        ? 'bg-sky-950 text-sky-300 border border-sky-800'
                        : 'bg-amber-950 text-amber-300 border border-amber-800'
                    }`}
                  >
                    {finalRecommendation.availabilityStatus === 'LOCAL_SERVICE_VERIFIED'
                      ? labels.verifiedService
                      : finalRecommendation.availabilityStatus === 'RULE_SUPPORTED'
                      ? labels.ruleMandate
                      : labels.holdingRequired}
                  </span>
                </div>
              </div>

              <p className="text-slate-300 leading-relaxed font-medium">
                {finalRecommendation.disposalAction[activeLanguage] || finalRecommendation.disposalAction.en}
              </p>

              {finalRecommendation.itemSpecificPathway && (
                <div className="text-[11px] text-slate-300 bg-slate-900/70 p-2.5 rounded-xl border border-slate-700/60 space-y-1">
                  <span className="font-semibold text-slate-400 block text-[10px] uppercase tracking-wider">
                    Downstream Processing (Municipal)
                  </span>
                  <span className="capitalize text-slate-200 font-medium">
                    {finalRecommendation.itemSpecificPathway.replace(/_/g, ' ')}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    Processed by municipal facilities after collection. Hand over during scheduled collection.
                  </span>
                </div>
              )}

              <p className="text-[11px] text-slate-400 italic">
                {finalRecommendation.availabilityNotes[activeLanguage] || finalRecommendation.availabilityNotes.en}
              </p>
            </div>

            {/* 5. WHY? (Plain-language concise reason) */}
            <div className="p-3.5 rounded-2xl bg-slate-800/50 border border-slate-700/60 space-y-1 text-xs">
              <span className="font-semibold text-slate-400">{labels.whyTitle}</span>
              <p className="text-slate-300 leading-relaxed">
                {finalRecommendation.explanationWhy[activeLanguage] || finalRecommendation.explanationWhy.en}
              </p>
            </div>

            {/* 6. USER ACTION CONFIRMATION [ I SEGREGATED THIS ] (Large Touch Target) */}
            <div className="pt-2 space-y-2.5">
              <Button
                variant={actionClaimed ? 'secondary' : 'primary'}
                size="lg"
                fullWidth
                disabled={actionClaimed || isSubmitting}
                onClick={handleConfirmAction}
                className="flex items-center justify-center gap-2 font-bold min-h-[54px] text-base active:scale-[0.98]"
              >
                {actionClaimed ? (
                  <>
                    <Check size={20} className="text-emerald-400" />
                    <span>{labels.actionClaimedText}</span>
                  </>
                ) : (
                  <>
                    <span>{labels.actionPrompt}</span>
                  </>
                )}
              </Button>

              {/* Structured Feedback Prompt on AI Recommendation */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">{labels.feedbackPrompt}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleFeedbackAccurate}
                      disabled={userFeedbackRating !== null || isSubmittingFeedback}
                      aria-label={labels.feedbackAccurate}
                      title={labels.feedbackAccurate}
                      className={`p-2 rounded-xl border transition-all flex items-center justify-center ${
                        userFeedbackRating === 'accurate'
                          ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300 font-bold shadow-sm'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
                      } ${userFeedbackRating !== null || isSubmittingFeedback ? 'opacity-60 cursor-not-allowed' : 'active:scale-95'}`}
                    >
                      <ThumbsUp size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={handleFeedbackInaccurateClick}
                      disabled={userFeedbackRating !== null || isSubmittingFeedback}
                      aria-label={labels.feedbackInaccurate}
                      title={labels.feedbackInaccurate}
                      className={`p-2 rounded-xl border transition-all flex items-center justify-center ${
                        userFeedbackRating === 'inaccurate' || isFeedbackFormOpen
                          ? 'bg-rose-950/80 border-rose-500 text-rose-300 font-bold shadow-sm'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
                      } ${userFeedbackRating !== null || isSubmittingFeedback ? 'opacity-60 cursor-not-allowed' : 'active:scale-95'}`}
                    >
                      <ThumbsDown size={16} />
                    </button>
                  </div>
                </div>

                {/* Success Confirmation */}
                {feedbackSubmitSuccess && (
                  <div className="p-2.5 bg-emerald-950/60 border border-emerald-800/80 rounded-xl text-emerald-300 flex items-center gap-2 animate-in fade-in duration-200">
                    <Check size={16} className="text-emerald-400 shrink-0" />
                    <span className="font-medium text-xs">{labels.feedbackSuccess}</span>
                  </div>
                )}

                {/* Error Banner when form is closed */}
                {feedbackSubmitError && !isFeedbackFormOpen && (
                  <div className="p-2.5 bg-rose-950/60 border border-rose-800/80 rounded-xl text-rose-300 flex items-center justify-between gap-2 animate-in fade-in duration-200">
                    <span className="text-xs">{feedbackSubmitError}</span>
                    <button
                      type="button"
                      onClick={handleFeedbackAccurate}
                      disabled={isSubmittingFeedback}
                      className="text-xs font-semibold underline text-rose-200 hover:text-white shrink-0"
                    >
                      {labels.feedbackRetry}
                    </button>
                  </div>
                )}

                {/* Structured Inaccurate Feedback Form */}
                {isFeedbackFormOpen && (
                  <div className="bg-slate-950/80 border border-slate-700/80 rounded-xl p-3 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white text-xs">{labels.feedbackTellUsMore}</span>
                      <button
                        type="button"
                        onClick={handleCancelFeedback}
                        disabled={isSubmittingFeedback}
                        aria-label={labels.feedbackCancel}
                        className="text-slate-400 hover:text-white p-1 rounded-lg"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {/* Three Selectable Reasons */}
                    <div className="space-y-1.5" role="radiogroup" aria-label={labels.feedbackTellUsMore}>
                      {(
                        [
                          { id: 'wrong_item', label: labels.feedbackReasonWrongItem },
                          { id: 'wrong_stream', label: labels.feedbackReasonWrongStream },
                          { id: 'unclear_instructions', label: labels.feedbackReasonUnclear },
                        ] as const
                      ).map((item) => {
                        const isSelected = selectedFeedbackReason === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => setSelectedFeedbackReason(item.id)}
                            className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-all flex items-center justify-between ${
                              isSelected
                                ? 'bg-amber-950/60 border-amber-500 text-amber-200 font-semibold'
                                : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            <span>{item.label}</span>
                            {isSelected && <Check size={14} className="text-amber-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional Note (Max 100 characters) */}
                    <div className="space-y-1">
                      <input
                        type="text"
                        value={feedbackNote}
                        onChange={(e) => setFeedbackNote(e.target.value.slice(0, 100))}
                        placeholder={labels.feedbackNotePlaceholder}
                        maxLength={100}
                        aria-label={labels.feedbackNotePlaceholder}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                      />
                      <div className="flex justify-end text-[10px] text-slate-500">
                        {feedbackNote.length}/100
                      </div>
                    </div>

                    {/* Form-Level Error Banner */}
                    {feedbackSubmitError && (
                      <div className="p-2 bg-rose-950/70 border border-rose-800/80 rounded-lg text-rose-300 text-xs flex items-center justify-between">
                        <span>{feedbackSubmitError}</span>
                        <button
                          type="button"
                          onClick={handleSubmitInaccurateFeedback}
                          disabled={isSubmittingFeedback}
                          className="font-semibold underline text-rose-200 hover:text-white shrink-0 ml-2"
                        >
                          {labels.feedbackRetry}
                        </button>
                      </div>
                    )}

                    {/* Form Actions */}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCancelFeedback}
                        disabled={isSubmittingFeedback}
                        className="text-xs text-slate-400 hover:text-white"
                      >
                        {labels.feedbackCancel}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleSubmitInaccurateFeedback}
                        disabled={!selectedFeedbackReason || isSubmittingFeedback}
                        className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white min-w-[100px]"
                      >
                        {isSubmittingFeedback ? labels.feedbackSubmitting : labels.feedbackSubmit}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <Button
                variant="outline"
                size="md"
                fullWidth
                onClick={handleRetake}
                className="min-h-[48px] flex items-center justify-center gap-2"
              >
                <RefreshCw size={16} />
                <span>{labels.scanAnother}</span>
              </Button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setIsPrivacyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 active:scale-95 transition-all py-1 px-3 rounded-lg"
                >
                  <Shield size={13} className="text-emerald-400" />
                  <span>{labels.privacyNoticeLink}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. FIND ITEM / MANUAL LOOKUP MODAL */}
      {isFindItemOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-3xl p-5 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl animate-in fade-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Search size={18} className="text-emerald-400" />
                <h3 className="text-sm font-bold text-white">{labels.findItemOrType}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFindItemOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X size={16} />
              </button>
            </div>

            {/* Quick Search in Authoritative Taxonomy */}
            <div className="space-y-2">
              <input
                type="text"
                value={findSearchQuery}
                onChange={(e) => setFindSearchQuery(e.target.value)}
                placeholder={labels.searchWasteGuide}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                autoFocus
              />

              {findSearchQuery.trim() && (
                <div className="max-h-48 overflow-y-auto space-y-1.5 pt-1">
                  {V1_WASTE_TAXONOMY_MATRIX.filter((item) => {
                    const q = findSearchQuery.toLowerCase();
                    return (
                      item.itemCategory.toLowerCase().includes(q) ||
                      item.primaryMaterial.toLowerCase().includes(q) ||
                      (item.candidateStream && item.candidateStream.toLowerCase().includes(q))
                    );
                  })
                    .slice(0, 8)
                    .map((item) => {
                      const streamDef = item.candidateStream ? INDIA_V1_STREAMS[item.candidateStream] : null;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectCatalogueItem(item)}
                          className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-750 border border-slate-700/60 text-left active:scale-[0.99] transition-all"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="text-xs font-semibold text-white truncate">{item.itemCategory}</div>
                            <div className="text-[10px] text-slate-400 capitalize">{item.primaryMaterial.replace(/_/g, ' ')}</div>
                          </div>
                          {streamDef && (
                            <span
                              className="text-[10px] px-2 py-0.5 rounded-md font-bold text-white shrink-0"
                              style={{ backgroundColor: streamDef.defaultColorHex }}
                            >
                              {streamDef.translations[activeLanguage]?.title || item.candidateStream}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Manual Describe Item Section */}
            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-300">{labels.cannotFindDescribe}</div>

              <form onSubmit={handleDescribeCustomItem} className="space-y-2.5">
                <div>
                  <input
                    type="text"
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder={labels.itemNamePlaceholder}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-medium text-slate-400 mb-1">Material</label>
                    <select
                      value={customMaterial}
                      onChange={(e) => setCustomMaterial(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="plastic">Plastic</option>
                      <option value="paper">Paper / Cardboard</option>
                      <option value="metal">Metal / Steel / Aluminium</option>
                      <option value="glass">Glass</option>
                      <option value="organic_food">Food Scraps / Organic</option>
                      <option value="sanitary_composite">Sanitary / Hygiene</option>
                      <option value="e_waste_chemical">Battery / Chemical / Electronic</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-medium text-slate-400 mb-1">Condition</label>
                    <select
                      value={customCondition}
                      onChange={(e) => setCustomCondition(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="clean">{labels.conditionClean}</option>
                      <option value="food_soiled">{labels.conditionFoodSoiled}</option>
                      <option value="wet">{labels.conditionWet}</option>
                      <option value="broken">{labels.conditionBroken}</option>
                    </select>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  fullWidth
                  disabled={!customItemName.trim() || isSubmitting}
                  className="font-bold min-h-[44px]"
                >
                  <FileText size={16} className="mr-1.5" />
                  <span>{labels.submitItemForRules}</span>
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 7. PRIVACY & CAMERA DATA TRANSPARENCY NOTICE MODAL */}
      {isPrivacyModalOpen && (
        <PrivacyNoticeModal
          onClose={() => setIsPrivacyModalOpen(false)}
          language={activeLanguage}
          onLanguageChange={(newLang) => {
            setActiveLanguage(newLang);
            localStorage.setItem('sortwise_language', newLang);
            onLanguageChange?.(newLang);
          }}
        />
      )}
    </div>
  );
};
