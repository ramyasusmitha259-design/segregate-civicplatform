/**
 * Visual design system tokens for waste streams.
 * Framework: Solid Waste Management Rules, 2026 (SWM_2026).
 *
 * CRITICAL ARCHITECTURAL CONSTITUTION:
 * - Waste STREAM is the authoritative statutory classification.
 * - Container colors (e.g. green, blue) are municipal suggestions / local presentation,
 *   NOT universally mandated federal law across all local bodies in India.
 * - Dual coding: ALWAYS pair visual presentation with universal pictograms,
 *   clear multilingual text, and spoken audio cues.
 */

import { VisualStreamPresentation, WasteStreamId } from '../../core/types/waste';
import { IndianLanguageCode } from '../../core/types/language';

export const INDIA_V1_STREAMS: Record<WasteStreamId, VisualStreamPresentation> = {
  wet: {
    id: 'wet',
    defaultColorHex: '#16a34a', // Emerald Green (common municipal practice)
    bgLightHex: '#052e16',
    borderColorHex: '#22c55e',
    symbolCode: 'apple_leaf',
    suggestedContainerName: 'Green Bin / Wet Container',
    isColorMandatedByLaw: false,
    translations: {
      en: {
        title: 'Wet Waste (Biodegradable)',
        subtitle: 'Food scraps, kitchen peels, cooked leftovers & garden waste',
        instruction: 'Drain excess liquids. Deposit directly into the wet container without non-biodegradable plastic liners.',
        acceptedItems: [
          'Fruit and vegetable peels',
          'Leftover cooked meals, rice & bread',
          'Tea leaves and coffee grounds',
          'Eggshells and bones',
          'Fallen leaves and flowers',
        ],
        prohibitedItems: [
          'Plastic bags and wrappers',
          'Diapers or sanitary pads',
          'Batteries or medicines',
          'Milk packets and foil',
        ],
        spokenPrompt: 'Wet waste includes kitchen scraps, food leftovers, and vegetable peels. Keep free of plastic bags.',
      },
      te: {
        title: 'తడి చెత్త (కుళ్ళిపోయే వ్యర్థాలు)',
        subtitle: 'కూరగాయల తొక్కలు, మిగిలిన ఆహారం మరియు తోట ఆకులు',
        instruction: 'అదనపు నీటిని తీసివేసి, ప్లాస్టిక్ కవర్లు లేకుండా తడి చెత్త డబ్బాలో వేయండి.',
        acceptedItems: [
          'కూరగాయలు మరియు పండ్ల తొక్కలు',
          'మిగిలిన భోజనం, అన్నం మరియు కూరలు',
          'వాడిన టీ పొడి, కాఫీ పొడి',
          'గుడ్డు పెంకులు',
          'తోట ఎండుటాకులు, పువ్వులు',
        ],
        prohibitedItems: [
          'ప్లాస్టిక్ కవర్లు, పాల ప్యాకెట్లు',
          'డయపర్లు లేదా శానిటరీ ప్యాడ్లు',
          'బ్యాటరీలు లేదా మందులు',
          'గాజు సీసాలు',
        ],
        spokenPrompt: 'తడి చెత్తలో వంటింటి వ్యర్థాలు, కూరగాయల తొక్కలు మరియు మిగిలిన భోజనం వేయండి. ప్లాస్టిక్ కవర్లు వేయవద్దు.',
      },
      hi: {
        title: 'गीला कचरा (जैवनिम्नीकरण योग्य)',
        subtitle: 'रसोई का बचा खाना, छिलके और पेड़-पौधों की पत्तियाँ',
        instruction: 'अतिरिक्त पानी निथार लें। बिना प्लास्टिक पॉलीथीन के गीले कचरे के डिब्बे में डालें।',
        acceptedItems: [
          'सब्जियों और फलों के छिलके',
          'बचा हुआ खाना, रोटी और चावल',
          'चाय पत्ती और कॉफी अवशेष',
          'अंडे के छिलके',
          'सूखी पत्तियाँ और फूल',
        ],
        prohibitedItems: [
          'प्लास्टिक की थैलियां',
          'डायपर या सैनिटरी नैपकिन',
          'दवाइयां और सेल',
          'दूध की थैलियां',
        ],
        spokenPrompt: 'गीला कचरा यानी रसोई का बचा खाना और फलों-सब्जियों के छिलके। इसमें प्लास्टिक बैग न डालें।',
      },
    },
  },
  dry: {
    id: 'dry',
    defaultColorHex: '#0284c7', // Sky Blue (common municipal practice)
    bgLightHex: '#082f49',
    borderColorHex: '#38bdf8',
    symbolCode: 'recycle_bottle',
    suggestedContainerName: 'Dry Waste Container',
    isColorMandatedByLaw: false,
    translations: {
      en: {
        title: 'Dry Waste (Non-biodegradable)',
        subtitle: 'Paper, cardboard, clean plastics, glass, metals & packaging',
        instruction: 'Ensure items are empty, rinsed of food residues, and completely dry before placing in the container.',
        acceptedItems: [
          'Plastic bottles, cups & clean wrappers',
          'Cardboard boxes, newspaper & office paper',
          'Rinsed and dried milk/oil pouches',
          'Metal beverage cans & food tins',
          'Glass jars and clean bottles',
        ],
        prohibitedItems: [
          'Greasy food-soaked paper (unwashed)',
          'Diapers and hygiene wipes',
          'Chemical bottles with leftover liquid',
          'Wet organic kitchen waste',
        ],
        spokenPrompt: 'Dry waste includes clean paper, plastic bottles, boxes, and metal cans. Rinse and dry any food containers first.',
      },
      te: {
        title: 'పొడి చెత్త (పునర్వినియోగ వ్యర్థాలు)',
        subtitle: 'కాగితం, అట్టపెట్టెలు, ప్లాస్టిక్, గాజు మరియు లోహాలు',
        instruction: 'ఆహార అవశేషాలు లేకుండా కడిగి, ఆరబెట్టి మాత్రమే పొడి చెత్త డబ్బాలో వేయండి.',
        acceptedItems: [
          'ప్లాస్టిక్ బాటిళ్ళు మరియు శుభ్రమైన కవర్లు',
          'వార్తాపత్రికలు, పుస్తకాలు మరియు అట్టపెట్టెలు',
          'కడిగి ఆరబెట్టిన పాల ప్యాకెట్లు',
          'కూల్‌డ్రింక్ టిన్ డబ్బాలు, లోహాలు',
          'గాజు సీసాలు',
        ],
        prohibitedItems: [
          'ఆహారంతో తడిసిన మురికి కాగితం',
          'డయపర్లు మరియు వాడిన ప్యాడ్లు',
          'రసాయనాల డబ్బాలు',
          'తడి వంటింటి వ్యర్థాలు',
        ],
        spokenPrompt: 'పొడి చెత్తలో శుభ్రమైన కాగితం, ప్లాస్టిక్ బాటిళ్ళు మరియు అట్టపెట్టెలు వేయండి. ఆహార మరకలు ఉంటే కడిగి ఆరబెట్టండి.',
      },
      hi: {
        title: 'सूखा कचरा (पुनर्चक्रण योग्य)',
        subtitle: 'कागज़, गत्ता, साफ़ प्लास्टिक, काँच और धातु के डिब्बे',
        instruction: 'खाली करके और खाने के अवशेषों को धोकर सुखाने के बाद ही सूखे कचरे में डालें।',
        acceptedItems: [
          'प्लास्टिक की बोतलें और साफ़ थैलियां',
          'अखबार, किताबें और कार्डबोर्ड',
          'धोई और सुखाई हुई दूध की थैलियां',
          'धातु के डिब्बे और कैन',
          'काँच की साफ़ बोतलें',
        ],
        prohibitedItems: [
          'तेल या खाने से सना हुआ गंदा कागज़',
          'डायपर और सेनेटरी पैड',
          'कीटनाशक या रासायनिक शीशियां',
          'गीला खाना',
        ],
        spokenPrompt: 'सूखे कचरे में साफ़ कागज़, प्लास्टिक बोतलें, गत्ते और डिब्बे आते हैं। डिब्बों को धोकर सुखाकर ही डालें।',
      },
    },
  },
  sanitary: {
    id: 'sanitary',
    defaultColorHex: '#e11d48', // Crimson / Rose
    bgLightHex: '#4c0519',
    borderColorHex: '#fb7185',
    symbolCode: 'sanitary_shield',
    suggestedContainerName: 'Marked Paper Wrap / Dedicated Bin',
    isColorMandatedByLaw: false,
    translations: {
      en: {
        title: 'Sanitary Waste (Hazardous Hygiene)',
        subtitle: 'Diapers, sanitary pads, medical cotton, bandages & masks',
        instruction: 'Wrap securely in newspaper or a paper pouch, mark distinctly with a red cross (+) or dot, and hand over separately.',
        acceptedItems: [
          'Baby and adult diapers',
          'Sanitary napkins and tampons',
          'Used bandages and medical cotton',
          'Disposable hygiene masks and gloves',
        ],
        prohibitedItems: [
          'Empty plastic bottles',
          'Clean kitchen scraps',
          'Glass bottles and jars',
          'Standard dry paper and books',
        ],
        spokenPrompt: 'Sanitary waste must be wrapped in newspaper, marked with a red cross, and handed over separately. Never mix with kitchen bins.',
      },
      te: {
        title: 'శానిటరీ వ్యర్థాలు (వ్యక్తిగత పరిశుభ్రత)',
        subtitle: 'డయపర్లు, శానిటరీ ప్యాడ్లు, బ్యాండేజ్లు మరియు వాడిన మాస్కులు',
        instruction: 'న్యూస్‌పేపర్‌లో గట్టిగా చుట్టి, ఎరుపు గుర్తు (+) వేసి పారిశుద్ధ్య కార్మికుడికి విడిగా ఇవ్వండి.',
        acceptedItems: [
          'పిల్లలు మరియు పెద్దల డయపర్లు',
          'శానిటరీ ప్యాడ్లు మరియు న్యాప్‌కిన్లు',
          'వాడిన బ్యాండేజ్లు, దూది',
          'వాడిన ఫేస్ మాస్కులు మరియు గ్లౌజులు',
        ],
        prohibitedItems: [
          'ప్లాస్టిక్ వాటర్ బాటిళ్ళు',
          'వంటింటి కూరగాయల తొక్కలు',
          'గాజు సీసాలు',
          'సాధారణ పుస్తకాలు మరియు కాగితం',
        ],
        spokenPrompt: 'శానిటరీ వ్యర్థాలను పేపరులో చుట్టి, ఎరుపు గుర్తు వేసి విడిగా ఇవ్వండి. వంటింటి లేదా పొడి చెత్తతో కలపవద్దు.',
      },
      hi: {
        title: 'सैनिटरी अपशिष्ट (निजी स्वच्छता)',
        subtitle: 'डायपर, सैनिटरी पैड, पट्टियाँ, रुई और इस्तेमाल किए गए मास्क',
        instruction: 'अखबार में अच्छी तरह लपेटकर लाल निशान (+) लगाएं और सफाईकर्मी को अलग से सौंपें।',
        acceptedItems: [
          'बच्चों और बड़ों के डायपर',
          'सैनिटरी पैड और नैपकिन',
          'इस्तेमाल की गई रुई और पट्टियाँ',
          'मास्क और मेडिकल ग्लव्स',
        ],
        prohibitedItems: [
          'प्लास्टिक की बोतलें',
          'रसोई का गीला खाना',
          'काँच के बर्तन',
          'साफ़ किताबें और अखबार',
        ],
        spokenPrompt: 'सैनिटरी कचरे को अखबार में लपेटकर उस पर लाल निशान लगाएं और अलग से दें। इसे गीले या सूखे कूड़ेदान में न डालें।',
      },
    },
  },
  special_care: {
    id: 'special_care',
    defaultColorHex: '#d97706', // Amber / Warning
    bgLightHex: '#451a03',
    borderColorHex: '#f59e0b',
    symbolCode: 'hazard_battery',
    suggestedContainerName: 'Secure Dry Container / Safe Box',
    isColorMandatedByLaw: false,
    translations: {
      en: {
        title: 'Special-Care Waste (Domestic Hazardous & E-Waste)',
        subtitle: 'Batteries, expired medicines, CFL/tube lights, paint & chargers',
        instruction: 'Store safely in a separate dry carton away from heat and children. Hand over only during authorized collection drives or verified centers.',
        acceptedItems: [
          'AA, AAA, button and lithium batteries',
          'Expired medicines and ointments',
          'Fluorescent tube lights & CFL bulbs',
          'Paint cans, thinners & pesticide tins',
          'Broken phone chargers, wires & small electronics',
        ],
        prohibitedItems: [
          'Organic kitchen food waste',
          'Ordinary clean cardboard and paper',
          'Sanitary pads and diapers',
          'Standard clean plastic food containers',
        ],
        spokenPrompt: 'Special-care waste includes batteries, medicines, and tube lights. Keep them safely stored in a dry box. Do not put in daily garbage.',
      },
      te: {
        title: 'ప్రత్యేక శ్రద్ధ వ్యర్థాలు (ప్రమాదకర & ఈ-వ్యర్థాలు)',
        subtitle: 'బ్యాటరీలు, కాలం చెల్లిన మందులు, ట్యూబ్‌లైట్లు, పెయింట్లు మరియు ఛార్జర్లు',
        instruction: 'పిల్లలకు దూరంగా ప్రత్యేక పెట్టెలో భద్రపరచండి. అధీకృత కలెక్షన్ డ్రైవ్ లేదా సేకరణ కేంద్రంలో మాత్రమే ఇవ్వండి.',
        acceptedItems: [
          'బ్యాటరీలు మరియు సెల్స్',
          'గడువు ముగిసిన మందులు, సిరంజీలు',
          'ట్యూబ్‌లైట్లు మరియు సీఎఫ్‌ఎల్ బల్బులు',
          'పెయింట్ డబ్బాలు, క్రిమిసంహారక మందుల డబ్బాలు',
          'పాత ఛార్జర్లు, కేబుల్స్ మరియు చిన్న ఎలక్ట్రానిక్స్',
        ],
        prohibitedItems: [
          'వంటింటి తడి ఆహార వ్యర్థాలు',
          'సాధారణ శుభ్రమైన అట్టపెట్టెలు',
          'శానిటరీ ప్యాడ్లు మరియు డయపర్లు',
          'ప్లాస్టిక్ భోజనం డబ్బాలు',
        ],
        spokenPrompt: 'ప్రత్యేక శ్రద్ధ వ్యర్థాలలో బ్యాటరీలు, మందులు మరియు బల్బులు ఉంటాయి. వీటిని ప్రత్యేక పెట్టెలో దాచండి. రోజువారీ చెత్తతో కలపవద్దు.',
      },
      hi: {
        title: 'विशेष देखभाल कचरा (घरेलू खतरनाक व ई-कचरा)',
        subtitle: 'बैटरी, पुरानी दवाइयां, ट्यूबलाइट, पेंट के डिब्बे और चार्जर',
        instruction: 'बच्चों और नमी से दूर अलग सूखे डिब्बे में सुरक्षित रखें। केवल अधिकृत संग्रह शिविरों या केंद्रों पर ही दें।',
        acceptedItems: [
          'बैटरी और सेल',
          'एक्सपायर्ड दवाइयां',
          'ट्यूबलाइट और सीएफएल बल्ब',
          'पेंट के डिब्बे, थिनर और कीटनाशक',
          'खराब चार्जर, तार और छोटे इलेक्ट्रॉनिक उपकरण',
        ],
        prohibitedItems: [
          'रसोई का गीला कचरा',
          'साधारण साफ़ गत्ता और कागज़',
          'सैनिटरी पैड और डायपर',
          'साधारण प्लास्टिक डिब्बे',
        ],
        spokenPrompt: 'विशेष देखभाल कचरे में बैटरी, एक्सपायर्ड दवाइयां और ट्यूबलाइट शामिल हैं। इन्हें अलग डिब्बे में सुरक्षित रखें। रोज के कचरे में न डालें।',
      },
    },
  },
};

export const WASTE_STREAM_DEFINITIONS = INDIA_V1_STREAMS;

export function getStreamContent(streamId: WasteStreamId, languageCode: IndianLanguageCode = 'en') {
  const stream = INDIA_V1_STREAMS[streamId];
  return stream.translations[languageCode] || stream.translations.en;
}
