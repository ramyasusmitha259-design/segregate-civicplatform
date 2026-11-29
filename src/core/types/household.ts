/**
 * Household Collection Arrangement and Profile Context.
 *
 * Captures voluntary, non-sensitive building collection context
 * to tailor practical household segregation tips without inferring
 * precise location, GPS, municipality, or building identity.
 */

export type WasteCollectionContext =
  | 'segregated_doorstep' // Separate waste streams are collected separately
  | 'commingled_drum' // Household waste is collected together in a common bin or drum
  | 'specialized_takeback' // An organisation collects selected materials, such as plastic, separately
  | 'not_sure' // I am not sure
  | 'other'; // Other

export interface CollectionContextOption {
  id: WasteCollectionContext;
  label: {
    en: string;
    te: string;
    hi: string;
  };
  description: {
    en: string;
    te: string;
    hi: string;
  };
}

export const COLLECTION_CONTEXT_OPTIONS: CollectionContextOption[] = [
  {
    id: 'segregated_doorstep',
    label: {
      en: 'Separate streams collected separately',
      te: 'వేర్వేరు చెత్త వర్గాలను విడివిడిగా సేకరిస్తారు',
      hi: 'अलग-अलग कचरा श्रेणियों को अलग एकत्र किया जाता है',
    },
    description: {
      en: 'Doorstep collector takes wet, dry, and sanitary waste in separate bags or bins.',
      te: 'తడి, పొడి మరియు శానిటరీ వ్యర్థాలను విడివిడి సంచుల్లో లేదా డబ్బాల్లో తీసుకుంటారు.',
      hi: 'गीला, सूखा और सैनिटरी कचरा अलग-अलग थैलियों या डिब्बों में लिया जाता है।',
    },
  },
  {
    id: 'commingled_drum',
    label: {
      en: 'Collected together in common bin or drum',
      te: 'ఉమ్మడి డబ్బా లేదా డ్రమ్‌లో కలిపి సేకరిస్తారు',
      hi: 'सामान्य डिब्बे या ड्रम में एक साथ एकत्र किया जाता है',
    },
    description: {
      en: 'Building uses a single shared container; home pre-sorting keeps clean dry items salvageable.',
      te: 'భవనంలో ఒకే ఉమ్మడి కంటైనర్ ఉంటుంది; ఇంట్లోనే వేరు చేయడం వల్ల పొడి వస్తువులు శుభ్రంగా ఉంటాయి.',
      hi: 'इमारत में एक साझा कंटेनर है; घर पर पहले से छंटाई से सूखी वस्तुएं साफ रहती हैं।',
    },
  },
  {
    id: 'specialized_takeback',
    label: {
      en: 'Organisation collects selected recyclables',
      te: 'ప్రత్యేక సంస్థ లేదా కబాడీవాలా ఎంపిక చేసినవి సేకరిస్తారు',
      hi: 'कोई संगठन या कबाड़ी चुनिंदा पुनर्चक्रण सामग्री लेता है',
    },
    description: {
      en: 'Specific materials like hard plastics or paper are picked up separately by informal or NGO channels.',
      te: 'ప్లాస్టిక్ లేదా కాగితం వంటి నిర్దిష్ట పదార్థాలను ప్రత్యేకంగా సేకరిస్తారు.',
      hi: 'कठोर प्लास्टिक या कागज जैसी विशेष सामग्री अलग से ली जाती है।',
    },
  },
  {
    id: 'not_sure',
    label: {
      en: 'I am not sure',
      te: 'నాకు ఖచ్చితంగా తెలియదు',
      hi: 'मुझे निश्चित रूप से पता नहीं है',
    },
    description: {
      en: 'Standard SWM 2026 guidelines will be recommended for all household items.',
      te: 'అన్ని గృహ వస్తువులకు ప్రామాణిక SWM 2026 మార్గదర్శకాలు వర్తిస్తాయి.',
      hi: 'सभी घरेलू वस्तुओं के लिए मानक SWM 2026 दिशानिर्देश लागू होंगे।',
    },
  },
  {
    id: 'other',
    label: {
      en: 'Other arrangement',
      te: 'ఇతర సేకరణ విధానం',
      hi: 'अन्य व्यवस्था',
    },
    description: {
      en: 'Custom local arrangement; follow national 4-stream guidelines at source.',
      te: 'స్థానిక ప్రత్యేక విధానం; మూలం వద్ద జాతీయ 4-వర్గాల నిబంధనలను పాటించండి.',
      hi: 'स्थानीय व्यवस्था; स्रोत पर राष्ट्रीय 4-श्रेणी नियमों का पालन करें।',
    },
  },
];
