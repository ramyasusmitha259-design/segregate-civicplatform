/**
 * Privacy & Camera Data Transparency Notice Modal.
 *
 * Provides an accessible, comprehensive, and truthful explanation of:
 * 1. How camera frames are captured and processed on the device.
 * 2. How images are transmitted via HTTPS to /api/classify and forwarded to Google Gemini API.
 * 3. Exact storage lifetimes: zero persistent image storage on server disk or database;
 *    ephemeral in-memory blob URLs on client revoked upon retake or session end.
 * 4. Telemetry collection: pseudonymous visitor/session tokens in an ephemeral 5,000-event ring buffer.
 * 5. Data differences between Guest users (localStorage only) and Signed-in users (Firestore /users and /wasteActions).
 * 6. Structured user feedback data flow: telemetry-only, zero images, zero auth tokens, zero RulesEngine alteration.
 * 7. Product Owner administrator contact information and active prototype transparency status.
 *
 * Fully localized in English, Telugu, and Hindi.
 */

import React, { useState } from 'react';
import {
  Shield,
  Camera,
  Database,
  Activity,
  UserCheck,
  MessageSquare,
  Mail,
  X,
  CheckCircle2,
  AlertCircle,
  Globe,
  Lock,
} from 'lucide-react';
import { IndianLanguageCode } from '../../core/types/language';
import { Button } from '../../ui/components/Button';

interface PrivacyNoticeModalProps {
  onClose: () => void;
  language?: IndianLanguageCode;
  onLanguageChange?: (lang: IndianLanguageCode) => void;
}

interface PrivacyContent {
  title: string;
  subtitle: string;
  closeBtn: string;
  lastUpdated: string;
  quickFactsTitle: string;
  quickFacts: string[];
  sections: {
    id: string;
    icon: 'camera' | 'database' | 'activity' | 'user' | 'feedback' | 'contact';
    title: string;
    verifiedBadge: string;
    content: string[];
  }[];
  transparencyNoteTitle: string;
  transparencyNote: string;
}

const PRIVACY_STRINGS: Record<IndianLanguageCode, PrivacyContent> = {
  en: {
    title: 'Privacy & Camera Data Transparency',
    subtitle: 'Clear, verified information on how your images, telemetry, and waste sorting records are processed.',
    closeBtn: 'Close',
    lastUpdated: 'Verified implementation as of October 2026',
    quickFactsTitle: 'Key Privacy Facts at a Glance',
    quickFacts: [
      'No camera photos are saved to server hard drives or databases.',
      'Images are processed in temporary RAM and relayed to Google Gemini API solely for visual recognition.',
      'Browser photos are stored in ephemeral memory and discarded when you retake or finish scanning.',
      'Guests do not need an account to scan; all guest records stay in local device storage.',
      'Telemetry uses pseudonymous session tokens without raw images or personal credentials.',
    ],
    sections: [
      {
        id: 'camera_processing',
        icon: 'camera',
        title: '1. Camera Images & Transmission',
        verifiedBadge: 'Verified Code Behavior',
        content: [
          'When you scan waste, the camera frame is captured locally into device browser memory as a standard JPEG image blob.',
          'To identify the waste item, the image is Base64-encoded and sent over an encrypted HTTPS connection to our backend route (/api/classify).',
          'The server relays the image directly to Google\'s Gemini Multimodal Vision API to detect object names, materials, and conditions under Solid Waste Management (SWM) Rules, 2026.',
          'Neither the Segregate server nor our cloud database saves your photos to disk, file storage, or cloud buckets. Images exist strictly in temporary server RAM while generating the classification result.',
          'On your device, the photo preview is held in temporary memory (URL.createObjectURL) during the scan session and is discarded as soon as you retake, scan another item, or navigate away.',
        ],
      },
      {
        id: 'derived_data',
        icon: 'database',
        title: '2. Image-Derived Data & Sorting Records',
        verifiedBadge: 'Verified Code Behavior',
        content: [
          'The vision model returns structured visual descriptions: item name, estimated material, physical condition, and a confidence score.',
          'Waste stream classification is calculated locally by Segregate\'s deterministic RulesEngine according to SWM Rules 2026.',
          'When you tap "Claim this sorting":',
          '• Guest users: Record details (item name, stream, timestamp, self-claim status) are saved only in your device\'s browser storage (sortwise_local_actions). No photos are saved.',
          '• Signed-in users: Record details are written to Cloud Firestore (/wasteActions) linked to your user account ID. Photos are never uploaded to Firestore.',
          '• Regulatory safety: All logged actions are recorded as unverified self-claims (actionVerified: false). Segregate never falsely claims official collector verification.',
        ],
      },
      {
        id: 'telemetry_analytics',
        icon: 'activity',
        title: '3. Product Analytics, Telemetry & Suggestions',
        verifiedBadge: 'Verified Code Behavior',
        content: [
          'We collect lightweight application telemetry to measure system uptime, scanning error rates, and user drop-offs.',
          'Events include scan starts, completed scans, abstentions, audio guidance toggles, feedback submissions, and route navigation.',
          'Device identifiers: Telemetry relies on a pseudonymous visitorId stored in browser localStorage and a temporary sessionId in sessionStorage.',
          'For signed-in users, the account ID is included with telemetry flushes. For guests, events are recorded as guest-only with no user ID.',
          'Telemetry & suggestion persistence: Recent telemetry events are buffered in a temporary server RAM ring buffer holding up to 5,000 recent events AND persisted to Cloud Firestore (/telemetryEvents) for product owner analytics. Voluntary improvement suggestions submitted in-app are stored in Cloud Firestore (/productSuggestions).',
        ],
      },
      {
        id: 'guest_vs_auth',
        icon: 'user',
        title: '4. Guest vs. Signed-In Accounts',
        verifiedBadge: 'Verified Code Behavior',
        content: [
          'Guest Mode: Anyone can scan, look up sorting rules, use voice guidance, and claim actions without signing in. Sorting records remain purely inside your local browser. Clearing browser cookies/cache removes these records.',
          'Signed-In Mode: Users can sign in using Google Authentication. Your display name, email address, and last sign-in timestamp are stored in Cloud Firestore (/users).',
          'Action Sync: When you sign in, any pending guest sorting records saved on your device are securely migrated to your Firestore account (/wasteActions) after verifying document ownership.',
        ],
      },
      {
        id: 'feedback_data',
        icon: 'feedback',
        title: '5. Structured User Feedback & Civic Issue Reports (Pilot Demo)',
        verifiedBadge: 'Verified Code Behavior',
        content: [
          'When you provide sorting accuracy feedback (Thumbs Up or Thumbs Down):',
          '• Thumbs Up logs an accuracy confirmation for product evaluation.',
          '• Thumbs Down allows selecting a reason (Wrong Item, Wrong Stream, or Unclear Instructions) and an optional note up to 100 characters.',
          '• Data privacy: Feedback notes are sanitized to remove HTML tags and scripts. Telemetry payloads strictly exclude photos, authorization tokens, or email addresses.',
          '• Engine isolation: Feedback is used strictly for product analytics. User feedback does NOT modify the deterministic SWM 2026 RulesEngine or alter sorting classifications.',
          '• Civic Waste Issue Reporting (Pilot Demo): If you submit a voluntary civic waste issue, the report details, optional contact details, and any optional attached photo (up to 2 MB) are saved using local server storage for this demonstration (not connected to a production municipal data system) — separate from camera scanning, which never saves photos. A private tracking token is generated for checking status, and a local receipt shortcut may be saved in your browser (sortwise_my_reported_issues).',
        ],
      },
      {
        id: 'contact_info',
        icon: 'contact',
        title: '6. Contact, Retention & Deletion Limits',
        verifiedBadge: 'Configured Settings',
        content: [
          'Product Owner / Administrator: ramyasusmitha.259@gmail.com',
          'For questions regarding household testing, privacy transparency, or data handling, you may contact the administrator at the email above.',
          'Retention & deletion limits: Guest users can clear local browser records at any time by clearing site storage. Signed-in Firestore records (/users, /wasteActions, /telemetryEvents, /productSuggestions) and server-side demonstration civic issue records do not currently have automated self-service deletion or automatic expiry TTL; contact the administrator above to request manual cleanup.',
        ],
      },
    ],
    transparencyNoteTitle: 'Transparency & Policy Notice',
    transparencyNote:
      'Segregate V1 is an active household waste sorting technology prototype and Dewas municipal pilot demonstration aligned with India\'s Solid Waste Management Rules, 2026. The technical safeguards and storage locations described above reflect actual verified application code. Formal legal compliance certifications and external third-party audit policies are not yet established beyond the technical guarantees documented here.',
  },
  te: {
    title: 'గోప్యత & కెమెరా డేటా పారదర్శకత',
    subtitle: 'మీ చిత్రాలు, టెలిమెట్రీ మరియు వ్యర్థాల వేర్పాటు రికార్డులను సెగ్రిగేట్ ఎలా ప్రాసెస్ చేస్తుందో స్పష్టమైన సమాచారం.',
    closeBtn: 'మూసివేయండి',
    lastUpdated: 'అక్టోబర్ 2026 నాటికి ధృవీకరించబడిన కోడ్ అమలు',
    quickFactsTitle: 'ప్రధాన గోప్యతా ముఖ్యాంశాలు',
    quickFacts: [
      'కెమెరా ఫోటోలు సర్వర్ హార్డ్ డ్రైవ్‌లలో లేదా డేటాబేస్‌లలో శాశ్వతంగా నిల్వ చేయబడవు.',
      'వస్తువులను గుర్తించడానికి మాత్రమే చిత్రాలు తాత్కాలిక RAM ద్వారా గూగుల్ జెమిని API కి పంపబడతాయి.',
      'మీ పరికరంలోని ఫోటోలు తాత్కాలిక మెమరీలో ఉంటాయి; స్కాన్ ముగిసిన వెంటనే తొలగించబడతాయి.',
      'స్కాన్ చేయడానికి సైన్-ఇన్ అవసరం లేదు; అతిథి రికార్డులు మీ పరికరంలో మాత్రమే ఉంటాయి.',
      'టెలిమెట్రీలో ముడి చిత్రాలు లేదా వ్యక్తిగత ఆధారాలు ఉండవు; సూడోనిమస్ టోకెన్లు మాత్రమే ఉంటాయి.',
    ],
    sections: [
      {
        id: 'camera_processing',
        icon: 'camera',
        title: '1. కెమెరా చిత్రాల ప్రాసెసింగ్ & ప్రసారం',
        verifiedBadge: 'ధృవీకరించబడిన ప్రవర్తన',
        content: [
          'మీరు వ్యర్థాలను స్కాన్ చేసినప్పుడు, కెమెరా చిత్రం మీ పరికర బ్రౌజర్ మెమరీలో ఒక తాత్కాలిక ఇమేజ్ బ్లాబ్‌గా సేవ్ అవుతుంది.',
          'వస్తువును గుర్తించడానికి, చిత్రం ఎన్‌క్రిప్ట్ చేయబడిన HTTPS ద్వారా మా సర్వర్‌కు (/api/classify) పంపబడుతుంది.',
          'భారత ఘన వ్యర్థాల నిర్వహణ నిబంధనలు (SWM 2026) ప్రకారం వస్తువు పేరు, మెటీరియల్ గుర్తించడానికి సర్వర్ గూగుల్ జెమిని విజన్ API కి చిత్రాన్ని పంపుతుంది.',
          'సెగ్రిగేట్ సర్వర్ లేదా క్లౌడ్ డేటాబేస్ మీ ఫోటోలను డిస్క్ లేదా ఫైల్ స్టోరేజ్‌లో సేవ్ చేయదు. వర్గీకరణ ఫలితాన్ని రూపొందించే సమయంలో మాత్రమే చిత్రం సర్వర్ RAM లో తాత్కాలికంగా ఉంటుంది.',
          'మీ పరికరంలో కూడా ప్రివ్యూ తాత్కాలిక మెమరీలో మాత్రమే ఉంటుంది; మీరు రీటేక్ చేసినప్పుడు లేదా పేజీ మారినప్పుడు తొలగించబడుతుంది.',
        ],
      },
      {
        id: 'derived_data',
        icon: 'database',
        title: '2. విశ్లేషణ సమాచారం & వేర్పాటు రికార్డులు',
        verifiedBadge: 'ధృవీకరించబడిన ప్రవర్తన',
        content: [
          'AI విజన్ మోడల్ వస్తువు పేరు, మెటీరియల్, భౌతిక స్థితి మరియు కాన్ఫిడెన్స్ స్కోర్‌ను మాత్రమే అందిస్తుంది.',
          'వ్యర్థ వర్గం (తడి, పొడి, శానిటరీ, ప్రత్యేక శ్రద్ధ) సెగ్రిగేట్ యొక్క నియమాల ఇంజిన్ (RulesEngine) ద్వారా చట్టబద్ధంగా నిర్ణయించబడుతుంది.',
          'మీరు "ఈ వర్గీకరణను ధృవీకరించండి" అని నొక్కినప్పుడు:',
          '• అతిథి వినియోగదారులు: వివరాలు మీ బ్రౌజర్ స్థానిక నిల్వలో (sortwise_local_actions) మాత్రమే భద్రపరచబడతాయి. ఫోటోలు సేవ్ కావు.',
          '• సైన్-ఇన్ చేసిన వినియోగదారులు: వివరాలు క్లౌడ్ ఫైర్‌స్టోర్ (/wasteActions) లో మీ ఖాతాకు లింక్ చేయబడతాయి. ఫోటోలు ఎప్పటికీ అప్‌లోడ్ కావు.',
          '• భద్రతా సమగ్రత: అన్ని చర్యలు వినియోగదారు స్వయం-క్లెయిమ్‌లుగా మాత్రమే నమోదు చేయబడతాయి (actionVerified: false). కలెక్టర్ ధృవీకరించినట్లు తప్పుడు సమాచారం ఇవ్వబడదు.',
        ],
      },
      {
        id: 'telemetry_analytics',
        icon: 'activity',
        title: '3. ఉత్పత్తి విశ్లేషణలు, టెలిమెట్రీ & సూచనలు',
        verifiedBadge: 'ధృవీకరించబడిన ప్రవర్తన',
        content: [
          'యాప్ విశ్వసనీయతను మరియు పనితీరును మెరుగుపరచడానికి మేము ప్రాథమిక టెలిమెట్రీని సేకరిస్తాము.',
          'స్కాన్ ప్రారంభం, విజయవంతమైన స్కాన్‌లు, సందేహాస్పద నిరాకరణలు, వాయిస్ టోగుల్ మరియు స్క్రీన్ నావిగేషన్ ఈ ఈవెంట్లలో ఉంటాయి.',
          'గుర్తింపు టోకెన్లు: టెలిమెట్రీ బ్రౌజర్‌లో నిల్వ చేయబడిన ఒక యాదృచ్ఛిక visitorId మరియు తాత్కాలిక sessionId ని ఉపయోగిస్తుంది.',
          'సైన్-ఇన్ చేసిన వినియోగదారుల ఈవెంట్లలో మాత్రమే వారి ఖాతా ID ఉంటుంది. అతిథి వినియోగదారులకు ఎటువంటి ఖాతా ID ఉండదు.',
          'టెలిమెట్రీ & సూచనల నిల్వ: తాజా 5,000 ఈవెంట్‌లు సర్వర్ RAM బఫర్‌లో ఉంచబడతాయి మరియు ఉత్పత్తి విశ్లేషణ కోసం క్లౌడ్ ఫైర్‌స్టోర్ (/telemetryEvents) లో కూడా నిల్వ చేయబడతాయి. యాప్‌లో పంపిన మెరుగుదల సూచనలు క్లౌడ్ ఫైర్‌స్టోర్ (/productSuggestions) లో సేవ్ చేయబడతాయి.',
        ],
      },
      {
        id: 'guest_vs_auth',
        icon: 'user',
        title: '4. అతిథి vs సైన్-ఇన్ ఖాతాలు',
        verifiedBadge: 'ధృవీకరించబడిన ప్రవర్తన',
        content: [
          'అతిథి మోడ్: లాగిన్ అవసరం లేకుండా ఎవరైనా స్కాన్ చేయవచ్చు, నియమాలను తనిఖీ చేయవచ్చు మరియు వేర్పాటు చర్యలను నమోదు చేయవచ్చు. మీ డేటా మీ బ్రౌజర్‌లో మాత్రమే ఉంటుంది. కాష్ క్లియర్ చేస్తే ఈ వివరాలు తొలగిపోతాయి.',
          'సైన్-ఇన్ మోడ్: గూగుల్ అథెంటికేషన్ ద్వారా సైన్-ఇన్ చేయవచ్చు. మీ ప్రొఫైల్ పేరు, ఈమెయిల్ మరియు లాగిన్ సమయం క్లౌడ్ ఫైర్‌స్టోర్ (/users) లో భద్రపరచబడతాయి.',
          'యాక్షన్ సింక్: మీరు సైన్-ఇన్ చేసినప్పుడు, మీ బ్రౌజర్‌లోని పెండింగ్ అతిథి రికార్డులు మీ ఖాతాకు సురక్షితంగా తరలించబడతాయి.',
        ],
      },
      {
        id: 'feedback_data',
        icon: 'feedback',
        title: '5. వినియోగదారు అభిప్రాయం & పౌర వ్యర్థాల సమస్య నివేదికలు (పైలట్ డెమో)',
        verifiedBadge: 'ధృవీకరించబడిన ప్రవర్తన',
        content: [
          'మీరు సిఫార్సుపై అభిప్రాయాన్ని సమర్పించినప్పుడు (థంబ్‌స్ అప్ లేదా థంబ్‌స్ డౌన్):',
          '• థంబ్‌స్ అప్ ఖచ్చితత్వాన్ని నమోదు చేస్తుంది.',
          '• థంబ్‌స్ డౌన్ కారణాన్ని (తప్పు వస్తువు, తప్పు వర్గం, లేదా అస్పష్టమైన సూచనలు) మరియు గరిష్టంగా 100 అక్షరాల చిన్న వివరాలను నమోదు చేయడానికి అనుమతిస్తుంది.',
          '• భద్రత: ఫీడ్‌బ్యాక్‌లో స్క్రిప్ట్‌లు తొలగించబడతాయి. ముడి ఫోటోలు లేదా ఖాతా టోకెన్లు టెలిమెట్రీలోకి ప్రవేశించవు.',
          '• నియమాల రక్షణ: ఫీడ్‌బ్యాక్ కేవలం విశ్లేషణల కోసం మాత్రమే ఉపయోగించబడుతుంది. ఇది నియమాల ఇంజిన్‌ను మార్చదు.',
          '• దేవాస్ పౌర వ్యర్థాల నివేదిక (పైలట్ డెమో): మీరు స్వచ్ఛందంగా పౌర వ్యర్థాల సమస్యను నివేదిస్తే, వివరాలు, ఐచ్ఛిక సంప్రదింపు వివరాలు మరియు మీరు జతచేసిన ఐచ్ఛిక ఫోటో (గరిష్టంగా 2 MB) సర్వర్ డెమో స్టోర్‌లో నిల్వ చేయబడతాయి (కెమెరా స్కాన్ ఫోటోలు ఎప్పుడూ సేవ్ కావు). స్థితిని ట్రాక్ చేయడానికి ఒక ప్రైవేట్ టోకెన్ ఇవ్వబడుతుంది మరియు మీ బ్రౌజర్‌లో స్థానిక రసీదు షార్ట్‌కట్ సేవ్ కావచ్చు.',
        ],
      },
      {
        id: 'contact_info',
        icon: 'contact',
        title: '6. సంప్రదింపు, నిల్వ & తొలగింపు పరిమితులు',
        verifiedBadge: 'కాన్ఫిగర్ చేసిన సమాచారం',
        content: [
          'ఉత్పత్తి నిర్వాహకురాలు (Product Owner): ramyasusmitha.259@gmail.com',
          'గృహ పరీక్షలు, గోప్యతా పారదర్శకత లేదా డేటా నిర్వహణపై ప్రశ్నల కోసం పై ఈమెయిల్ ద్వారా నిర్వాహకురాలిని సంప్రదించవచ్చు.',
          'నిల్వ & తొలగింపు పరిమితులు: అతిథి వినియోగదారులు బ్రౌజర్ స్టోరేజ్ క్లియర్ చేసి స్థానిక డేటాను తొలగించవచ్చు. ఫైర్‌స్టోర్ (/users, /wasteActions, /telemetryEvents, /productSuggestions) మరియు సర్వర్ డెమో సమస్య రికార్డులకు ప్రస్తుతం ఆటోమేటిక్ తొలగింపు లేదా గడువు (TTL) లేదు; తొలగింపు కోసం పై ఈమెయిల్‌లో నిర్వాహకురాలిని సంప్రదించండి.',
        ],
      },
    ],
    transparencyNoteTitle: 'పారదర్శకత & విధాన గమనిక',
    transparencyNote:
      'సెగ్రిగేట్ V1 అనేది భారతదేశ ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 కి అనుగుణంగా గృహ వ్యర్థాల వేర్పాటు ప్రోటోటైప్ మరియు దేవాస్ మున్సిపల్ పైలట్ డెమో. పైన వివరించిన భద్రతా చర్యలు మరియు నిల్వ వివరాలు వాస్తవ కోడ్ అమలును ప్రతిబింబిస్తాయి. ఈ సాంకేతిక హామీలను మించి ప్రత్యేక న్యాయపరమైన ధృవీకరణలు ఇంకా ఏర్పాటు చేయబడలేదు.',
  },
  hi: {
    title: 'गोपनीयता और कैमरा डेटा पारदर्शिता',
    subtitle: 'आपकी छवियों, टेलीमेट्री और कचरा छंटाई रिकॉर्ड को सेग्रिगेट कैसे संसाधित करता है, इसकी स्पष्ट जानकारी।',
    closeBtn: 'बंद करें',
    lastUpdated: 'अक्टूबर 2026 के अनुसार सत्यापित कोड कार्यान्वयन',
    quickFactsTitle: 'मुख्य गोपनीयता बिंदु एक नज़र में',
    quickFacts: [
      'कैमरा तस्वीरें सर्वर हार्ड ड्राइव या डेटाबेस में कभी भी स्थायी रूप से सहेजी नहीं जाती हैं।',
      'छवियों को केवल दृश्य पहचान के लिए अस्थायी रैम के माध्यम से गूगल जेमिनी API को भेजा जाता है।',
      'ब्राउज़र तस्वीरें अस्थायी मेमोरी में रहती हैं और स्कैन पूरा होते ही हटा दी जाती हैं।',
      'स्कैन करने के लिए साइन-इन आवश्यक नहीं है; सभी अतिथि रिकॉर्ड स्थानीय डिवाइस में रहते हैं।',
      'टेलीमेट्री में कच्ची तस्वीरें या व्यक्तिगत क्रेडेंशियल शामिल नहीं होते हैं; केवल छद्म नाम टोकन होते हैं।',
    ],
    sections: [
      {
        id: 'camera_processing',
        icon: 'camera',
        title: '1. कैमरा छवियां और ट्रांसमिशन',
        verifiedBadge: 'सत्यापित कोड व्यवहार',
        content: [
          'जब आप कचरा स्कैन करते हैं, तो कैमरे का फ्रेम आपके डिवाइस ब्राउज़र मेमोरी में एक जेपीईजी छवि के रूप में कैप्चर होता है।',
          'वस्तु की पहचान के लिए, छवि को सुरक्षित HTTPS कनेक्शन के माध्यम से हमारे बैकएंड (/api/classify) पर भेजा जाता है।',
          'सर्वर ठोस अपशिष्ट प्रबंधन नियम (SWM 2026) के तहत वस्तु और सामग्री की पहचान के लिए छवि को गूगल जेमिनी विज़न API को भेजता है।',
          'सेग्रिगेट सर्वर या क्लाउड डेटाबेस आपकी तस्वीरों को कभी डिस्क या स्टोरेज में नहीं सहेजता है। वर्गीकरण परिणाम उत्पन्न करते समय छवि केवल अस्थायी सर्वर रैम में रहती है।',
          'आपके डिवाइस पर भी फ़ोटो पूर्वावलोकन अस्थायी मेमोरी में रहता है और रीटेक करने या पेज बदलने पर तुरंत हटा दिया जाता है।',
        ],
      },
      {
        id: 'derived_data',
        icon: 'database',
        title: '2. विश्लेषण डेटा और छंटाई रिकॉर्ड',
        verifiedBadge: 'सत्यापित कोड व्यवहार',
        content: [
          'विज़न मॉडल वस्तु का नाम, अनुमानित सामग्री, स्थिति और विश्वास स्तर प्रदान करता है।',
          'कचरा श्रेणी का निर्धारण सेग्रिगेट के नियम इंजन (RulesEngine) द्वारा SWM 2026 के अनुसार स्थानीय रूप से किया जाता है।',
          'जब आप "इस छंटाई की पुष्टि करें" चुनते हैं:',
          '• अतिथि उपयोगकर्ता: रिकॉर्ड विवरण (वस्तु, श्रेणी, समय, स्व-दावा) केवल आपके ब्राउज़र स्टोरेज (sortwise_local_actions) में रहता है। तस्वीरें नहीं सहेजी जाती हैं।',
          '• साइन-इन उपयोगकर्ता: रिकॉर्ड विवरण क्लाउड फायरस्टोर (/wasteActions) में आपके खाते से जोड़ा जाता है। तस्वीरें कभी फायरस्टोर में अपलोड नहीं होती हैं।',
          '• सुरक्षा अखंडता: सभी कार्यवाहियां असत्यापित स्व-दावे (actionVerified: false) के रूप में दर्ज की जाती हैं। कलेक्टर सत्यापन का कोई झूठा दावा नहीं किया जाता है।',
        ],
      },
      {
        id: 'telemetry_analytics',
        icon: 'activity',
        title: '3. उत्पाद एनालिटिक्स, टेलीमेट्री और सुझाव',
        verifiedBadge: 'सत्यापित कोड व्यवहार',
        content: [
          'हम सिस्टम विश्वसनीयता और त्रुटि दरों को मापने के लिए बुनियादी टेलीमेट्री एकत्र करते हैं।',
          'इवेंट्स में स्कैन शुरू होना, सफल स्कैन, अनिर्णय (abstentions), ऑडियो टॉगल और स्क्रीन नेविगेशन शामिल हैं।',
          'पहचान टोकन: टेलीमेट्री ब्राउज़र में संग्रहीत एक visitorId और अस्थायी sessionId का उपयोग करती है।',
          'साइन-इन उपयोगकर्ताओं के लिए उनका खाता ID शामिल होता है। अतिथियों के लिए कोई उपयोगकर्ता ID दर्ज नहीं की जाती है।',
          'टेलीमेट्री और सुझाव भंडारण: हाल के अधिकतम 5,000 इवेंट्स अस्थायी सर्वर रैम रिंग बफर में रखे जाते हैं और उत्पाद एनालिटिक्स के लिए क्लाउड फायरस्टोर (/telemetryEvents) में भी सहेजे जाते हैं। ऐप में भेजे गए सुधार सुझाव क्लाउड फायरस्टोर (/productSuggestions) में संग्रहीत होते हैं।',
        ],
      },
      {
        id: 'guest_vs_auth',
        icon: 'user',
        title: '4. अतिथि बनाम साइन-इन खाते',
        verifiedBadge: 'सत्यापित कोड व्यवहार',
        content: [
          'अतिथि मोड: कोई भी व्यक्ति बिना लॉगिन किए स्कैन कर सकता है, नियम देख सकता है और छंटाई कार्य दर्ज कर सकता है। डेटा आपके ब्राउज़र में ही रहता है। ब्राउज़र कैश साफ़ करने पर यह हट जाता है।',
          'साइन-इन मोड: उपयोगकर्ता गूगल प्रमाणीकरण के साथ साइन-इन कर सकते हैं। आपका नाम, ईमेल और लॉगिन समय क्लाउड फायरस्टोर (/users) में सुरक्षित रहता है।',
          'एक्शन सिंक: साइन-इन करने पर आपके डिवाइस पर मौजूद लंबित अतिथि रिकॉर्ड आपके खाते में सुरक्षित रूप से स्थानांतरित कर दिए जाते हैं।',
        ],
      },
      {
        id: 'feedback_data',
        icon: 'feedback',
        title: '5. उपयोगकर्ता प्रतिक्रिया और नागरिक कचरा रिपोर्ट (पायलट डेमो)',
        verifiedBadge: 'सत्यापित कोड व्यवहार',
        content: [
          'जब आप प्रतिक्रिया देते हैं (थम्स अप या थम्स डाउन):',
          '• थम्स अप सटीकता की पुष्टि रिकॉर्ड करता है।',
          '• थम्स डाउन कारण चुनने (गलत वस्तु, गलत श्रेणी, या अस्पष्ट निर्देश) और 100 अक्षरों तक का संक्षिप्त नोट जोड़ने की अनुमति देता है।',
          '• गोपनीयता: नोट्स से HTML टैग हटा दिए जाते हैं। टेलीमेट्री में तस्वीरें, पासवर्ड या टोकन कभी शामिल नहीं होते हैं।',
          '• नियम सुरक्षा: फ़ीडबैक केवल उत्पाद सुधार के लिए है। यह नियम इंजन (RulesEngine) या ऐतिहासिक रिकॉर्ड को नहीं बदलता है।',
          '• देवास नागरिक कचरा समस्या रिपोर्टिंग (पायलट डेमो): यदि आप स्वैच्छिक रूप से कोई नागरिक कचरा समस्या दर्ज करते हैं, तो रिपोर्ट विवरण, वैकल्पिक संपर्क जानकारी और कोई भी संलग्न वैकल्पिक फ़ोटो (अधिकतम 2 MB) सर्वर-साइड डेमो स्टोर में सहेजे जाते हैं (कैमरा स्कैन फ़ोटो कभी सहेजे नहीं जाते)। स्थिति जांचने के लिए एक निजी ट्रैकिंग टोकन दिया जाता है और ब्राउज़र में स्थानीय रसीद शॉर्टकट सहेजा जा सकता है।',
        ],
      },
      {
        id: 'contact_info',
        icon: 'contact',
        title: '6. संपर्क, डेटा प्रतिधारण और हटाने की सीमाएं',
        verifiedBadge: 'कॉन्फ़िगर की गई जानकारी',
        content: [
          'उत्पाद स्वामी / व्यवस्थापक: ramyasusmitha.259@gmail.com',
          'घरेलू परीक्षण, डेटा पारदर्शिता या डेटा प्रबंधन पर प्रश्नों के लिए ऊपर दिए गए ईमेल पर संपर्क किया जा सकता है।',
          'प्रतिधारण और हटाने की सीमाएं: अतिथि उपयोगकर्ता ब्राउज़र डेटा साफ़ करके स्थानीय रिकॉर्ड हटा सकते हैं। फायरस्टोर (/users, /wasteActions, /telemetryEvents, /productSuggestions) और सर्वर डेमो नागरिक रिपोर्ट रिकॉर्ड के लिए वर्तमान में स्वचालित स्व-सेवा विलोपन या समाप्ति अवधि (TTL) उपलब्ध नहीं है; मैनुअल सफाई के लिए ऊपर दिए गए ईमेल पर संपर्क करें।',
        ],
      },
    ],
    transparencyNoteTitle: 'पारदर्शिता और नीति सूचना',
    transparencyNote:
      'सेग्रिगेट V1 भारत के ठोस अपशिष्ट प्रबंधन नियम 2026 के तहत घरेलू कचरा छंटाई प्रोटोटाइप और देवास नगर निगम पायलट डेमो है। ऊपर वर्णित तकनीकी उपाय और भंडारण स्थान वास्तविक कोड कार्यान्वयन को दर्शाते हैं। यहां प्रलेखित तकनीकी गारंटी के अलावा औपचारिक बाहरी कानूनी प्रमाणपत्र अभी स्थापित नहीं किए गए हैं।',
  },
};

export const PrivacyNoticeModal: React.FC<PrivacyNoticeModalProps> = ({
  onClose,
  language = 'en',
  onLanguageChange,
}) => {
  const [activeLang, setActiveLang] = useState<IndianLanguageCode>(language);

  const handleSelectLang = (code: IndianLanguageCode) => {
    setActiveLang(code);
    onLanguageChange?.(code);
  };

  const strings = PRIVACY_STRINGS[activeLang] || PRIVACY_STRINGS.en;

  const renderIcon = (type: string) => {
    switch (type) {
      case 'camera':
        return <Camera size={18} className="text-emerald-400" />;
      case 'database':
        return <Database size={18} className="text-sky-400" />;
      case 'activity':
        return <Activity size={18} className="text-amber-400" />;
      case 'user':
        return <UserCheck size={18} className="text-purple-400" />;
      case 'feedback':
        return <MessageSquare size={18} className="text-pink-400" />;
      case 'contact':
        return <Mail size={18} className="text-emerald-400" />;
      default:
        return <Lock size={18} className="text-slate-400" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl p-4 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header with Title and Language Selector */}
        <div className="flex items-start justify-between border-b border-slate-800 pb-4 gap-2">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 flex items-center justify-center shrink-0 mt-0.5">
              <Shield size={22} className="text-emerald-400" />
            </div>
            <div>
              <h2 id="privacy-modal-title" className="text-base sm:text-lg font-bold text-white tracking-tight">
                {strings.title}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {strings.subtitle}
              </p>
              <div className="text-[10px] text-emerald-400/90 font-medium mt-1">
                {strings.lastUpdated}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={strings.closeBtn}
            className="w-8 h-8 rounded-xl bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 flex items-center justify-center shrink-0 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* In-Modal Language Switcher */}
        <div className="flex items-center justify-between bg-slate-950/60 border border-slate-800 rounded-2xl p-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300 font-medium pl-1">
            <Globe size={14} className="text-slate-400" />
            <span>Notice Language:</span>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'te', label: 'తెలుగు' },
                { code: 'hi', label: 'हिन्दी' },
              ] as const
            ).map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => handleSelectLang(l.code)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                  activeLang === l.code
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Facts Banner */}
        <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300 uppercase tracking-wider">
            <CheckCircle2 size={16} className="text-emerald-400" />
            <span>{strings.quickFactsTitle}</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300 pl-1">
            {strings.quickFacts.map((fact, idx) => (
              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                <span className="text-emerald-400 font-bold shrink-0">•</span>
                <span>{fact}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Detailed Sections */}
        <div className="space-y-4">
          {strings.sections.map((sec) => (
            <div
              key={sec.id}
              className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-4 space-y-2.5 hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center shrink-0">
                    {renderIcon(sec.icon)}
                  </div>
                  <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight">
                    {sec.title}
                  </h3>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-400 shrink-0">
                  {sec.verifiedBadge}
                </span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-300 pl-1 leading-relaxed">
                {sec.content.map((p, pIdx) => (
                  <p key={pIdx} className="text-slate-300">
                    {p}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Transparency Boundary Note */}
        <div className="bg-amber-950/20 border border-amber-800/40 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <AlertCircle size={15} className="text-amber-400 shrink-0" />
            <span>{strings.transparencyNoteTitle}</span>
          </div>
          <p className="text-xs text-amber-200/90 leading-relaxed">
            {strings.transparencyNote}
          </p>
        </div>

        {/* Modal Footer */}
        <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            Segregate V1 • Solid Waste Management Rules 2026
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onClose}
            className="px-5 font-bold"
          >
            {strings.closeBtn}
          </Button>
        </div>
      </div>
    </div>
  );
};
