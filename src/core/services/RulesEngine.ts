/**
 * Deterministic Rules Engine for India Waste Segregation.
 * Authoritative Regulatory Baseline: Solid Waste Management Rules, 2026 (SWM_2026).
 * Effective from: April 1, 2026.
 *
 * Core Principles:
 * 1. UNKNOWN IS A VALID RESULT: Ambiguous, mixed-material, or unresolvable items NEVER default to Dry waste.
 *    They enter 'UNRESOLVED_ABSTAIN' with assignedStream: null.
 * 2. Regulatory rule support (RULE_SUPPORTED) is strictly separated from local service verification (LOCAL_SERVICE_VERIFIED / UNVERIFIED).
 * 3. STRICT AI SAFETY DECOUPLING: isSpecialCareHazardCandidate can NEVER independently change assignedStream.
 *    Any stream assignment originates EXCLUSIVELY from an explicit deterministic SWM_2026 rule
 *    based on the resolved item and material. The AI hazard flag can ONLY add a caution/inspection requirement.
 * 4. Item-specific disposal pathways: Special-Care is a stream with distinct destination pathways
 *    (e.g. battery takeback, pharmacy return, mercury-safe recycling, chemical collection, e-waste dismantler).
 */

import { IRulesEngine } from './IRulesEngine';
import {
  AiRecognitionOutput,
  SegregationRecommendation,
  WasteStreamId,
  DisposalAvailabilityStatus,
  DeviceLifecycleState,
  BatteryConditionState,
  HazardSeverityLevel,
  ClarificationOption,
} from '../types/waste';
import { RegulatoryRule } from '../types/rules';
import { IndianLanguageCode } from '../types/language';
import {
  IVerifiedKnowledgeService,
  verifiedKnowledgeService,
} from './VerifiedKnowledgeService';

export function getElectronicsConditionClarification(itemName: string): {
  question: Record<IndianLanguageCode, string>;
  options: ClarificationOption[];
} {
  const isLaptop = itemName.toLowerCase().includes('laptop') || itemName.toLowerCase().includes('computer');
  const enQuestion = isLaptop
    ? 'Does this laptop still power on and function normally, or is the battery damaged/hot?'
    : 'Does this electronic device still power on normally, or is the battery damaged/hot?';
  const teQuestion = isLaptop
    ? 'ఈ ల్యాప్‌టాప్ ఇప్పటికీ పనిచేస్తుందా, లేదా బ్యాటరీ ఉబ్బిందా/వేడెక్కిందా?'
    : 'ఈ ఎలక్ట్రానిక్ పరికరం సాధారణంగా పనిచేస్తుందా, లేదా బ్యాటరీ దెబ్బతిందా?';
  const hiQuestion = isLaptop
    ? 'क्या यह लैपटॉप अभी भी सामान्य रूप से चालू है, या इसकी बैटरी फूल गई/गर्म है?'
    : 'क्या यह इलेक्ट्रॉनिक उपकरण सामान्य रूप से काम कर रहा है, या बैटरी खराब है?';

  return {
    question: { en: enQuestion, te: teQuestion, hi: hiQuestion },
    options: [
      {
        id: 'opt_elec_working',
        label: {
          en: 'Working normally (Powers on, intact battery)',
          te: 'సాధారణంగా పనిచేస్తోంది (ఆన్ అవుతోంది, బ్యాటరీ బాగుంది)',
          hi: 'सामान्य रूप से काम कर रहा है (चालू है, बैटरी ठीक है)',
        },
        material: 'e_waste_electronics',
        candidateStream: 'special_care',
        condition: 'intact',
        deviceLifecycle: 'reusable_working',
        batteryCondition: 'intact',
      },
      {
        id: 'opt_elec_nonworking',
        label: {
          en: 'Non-working / End-of-life (Safe e-waste)',
          te: 'పనిచేయడం లేదు / జీవితకాలం ముగిసింది (సురక్షిత ఈ-వ్యర్థం)',
          hi: 'काम नहीं कर रहा है / खराब (सुरक्षित ई-कचरा)',
        },
        material: 'e_waste_electronics',
        candidateStream: 'special_care',
        condition: 'broken',
        deviceLifecycle: 'non_functional_ewaste',
        batteryCondition: 'intact',
      },
      {
        id: 'opt_elec_battery_damaged',
        label: {
          en: 'Battery is swollen, cracked, or leaking',
          te: 'బ్యాటరీ ఉబ్బింది, పగిలింది లేదా కారుతోంది',
          hi: 'बैटरी फूल गई है, चटक गई है या लीक हो रही है',
        },
        material: 'e_waste_electronics',
        candidateStream: 'special_care',
        condition: 'broken',
        deviceLifecycle: 'hazardous_battery_damaged',
        batteryCondition: 'swollen',
      },
      {
        id: 'opt_elec_overheating_smoke',
        label: {
          en: 'Unusually hot, emitting smoke, or burning',
          te: 'చాలా వేడిగా ఉంది, పొగ వస్తోంది లేదా మండుతోంది',
          hi: 'अत्यधिक गर्म है, धुआं निकल रहा है या जल रहा है',
        },
        material: 'e_waste_electronics',
        candidateStream: 'special_care',
        condition: 'broken',
        deviceLifecycle: 'emergency_hazard',
        batteryCondition: 'smoking_fire',
      },
    ],
  };
}

export class RulesEngine implements IRulesEngine {
  private defaultJurisdiction = 'in_national_swm_2026';
  private knowledgeService: IVerifiedKnowledgeService = verifiedKnowledgeService;

  public setKnowledgeService(service: IVerifiedKnowledgeService): void {
    this.knowledgeService = service;
  }

  getSupportedStreams(_jurisdictionId?: string): WasteStreamId[] {
    return ['wet', 'dry', 'sanitary', 'special_care'];
  }

  async getRegulatoryRule(
    materialOrKeyword: string,
    jurisdictionId: string = this.defaultJurisdiction
  ): Promise<RegulatoryRule | null> {
    const key = materialOrKeyword.toLowerCase();

    // 1. Special-Care / Domestic Hazardous & Small E-Waste (SWM_2026) - Item-Specific Pathways
    if (key.includes('battery') || key.includes('batteries')) {
      const isCorrodedOrLeaking = key.includes('leak') || key.includes('corrod') || key.includes('swollen') || key.includes('damaged');
      return {
        id: 'rule_battery_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'spent_batteries',
        stream: 'special_care',
        itemSpecificPathway: 'battery_deposit_kiosk_or_takeback',
        preparationInstructions: {
          en: [
            isCorrodedOrLeaking
              ? 'SAFETY GUIDANCE: Avoid direct contact with leaking material (wear gloves). Place in a closed, non-conductive plastic container.'
              : 'Tape terminal ends with electrical tape to prevent short circuits.',
            'Store in a non-conductive, dry plastic or cardboard box away from children and heat.',
            'Never dispose of in fire, water, or general household garbage.',
          ],
          te: [
            isCorrodedOrLeaking
              ? 'భద్రతా సూచన: కారుతున్న రసాయనాన్ని నేరుగా తాకవద్దు (గ్లౌజులు ధరించండి). మూత ఉన్న ప్లాస్టిక్ డబ్బాలో ఉంచండి.'
              : 'షార్ట్ సర్క్యూట్ కాకుండా బ్యాటరీ చివరలను టేప్‌తో మూయండి.',
            'పిల్లలు, వేడికి దూరంగా పొడి ప్లాస్టిక్ లేదా అట్టపెట్టెలో భద్రపరచండి.',
            'ఎట్టిపరిస్థితుల్లోనూ నీటిలో, మంటల్లో లేదా సాధారణ చెత్తలో వేయవద్దు.',
          ],
          hi: [
            isCorrodedOrLeaking
              ? 'सुरक्षा निर्देश: लीक हो रहे पदार्थ को सीधे नंगे हाथों से न छुएं (दस्ताने पहनें)। इसे बंद प्लास्टिक डिब्बे में रखें।'
              : 'शॉर्ट सर्किट से बचाने के लिए बैटरी के सिरों पर टेप लगाएं।',
            'बच्चों और गर्मी से दूर सूखे प्लास्टिक या गत्ते के डिब्बे में रखें।',
            'आग, पानी या घर के सामान्य कचरे में कभी न डालें।',
          ],
        },
        disposalInstruction: {
          en: 'Deposit in designated battery take-back kiosks, authorized retail collection bins, or municipal domestic hazardous collection drives under Battery Waste Management & SWM Rules 2026.',
          te: 'అధీకృత బ్యాటరీ డ్రాప్ బాక్స్‌లలో లేదా మునిసిపల్ ప్రమాదకర వ్యర్థాల సేకరణ కేంద్రాలలో మాత్రమే ఇవ్వండి.',
          hi: 'प्रमाणित बैटरी संग्रह केंद्र या नगरपालिका घरेलू खतरनाक कचरा शिविर में ही जमा करें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 & Battery Waste Management Rules',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
        interimGuidance: {
          en: 'No verified battery take-back kiosk is currently verified for this location. Keep stored in a dry box away from children and heat.',
          te: 'ఈ ప్రాంతంలో ధృవీకరించబడిన బ్యాటరీ సేకరణ కేంద్రం ప్రస్తుతం అందుబాటులో లేదు. పిల్లలకు దూరంగా పొడి పెట్టెలో ఉంచండి.',
          hi: 'इस क्षेत्र में कोई सत्यापित बैटरी केंद्र उपलब्ध नहीं है। बच्चों और आग से दूर सूखे डिब्बे में रखें।',
        },
      };
    }

    if (key.includes('medicine') || key.includes('pharmaceutical')) {
      return {
        id: 'rule_medicine_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'discarded_pharmaceuticals',
        stream: 'special_care',
        itemSpecificPathway: 'pharmacy_takeback_or_hazardous_drive',
        preparationInstructions: {
          en: [
            'Keep in original blister strips or bottles to prevent accidental ingestion.',
            'Do NOT crush tablets or pour liquid syrups into the sink or toilet.',
            'Store safely locked away from children and pets.',
          ],
          te: [
            'మందులను అసలు ప్యాకెట్లలోనే ఉంచండి.',
            'మాత్రలను నలపవద్దు మరియు సిరప్‌లను డ్రైనేజీ లేదా సింక్‌లో పోయవద్దు.',
            'పిల్లలు మరియు పెంపుడు జంతువులకు అందకుండా దాచండి.',
          ],
          hi: [
            'दवाइयों को उनके मूल रैपर या शीशियों में ही रखें।',
            'गोलियों को न पीसें और सिरप को सिंक या नाली में न बहाएं।',
            'बच्चों और पालतू जानवरों की पहुँच से दूर रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Hand over exclusively during municipal domestic hazardous waste drives or participating pharmacy take-back programs. Never flush into wastewater systems.',
          te: 'మునిసిపల్ ప్రమాదకర వ్యర్థాల సేకరణ డ్రైవ్‌లలో లేదా అధీకృత ఫార్మసీలలో మాత్రమే ఇవ్వండి. డ్రైనేజీలో పోయవద్దు.',
          hi: 'नगरपालिका खतरनाक कचरा संग्रह शिविर या अधिकृत फार्मेसी संग्रह में ही दें। नाली में कभी न बहाएं।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Domestic Hazardous Waste Provisions)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
        interimGuidance: {
          en: 'No verified pharmacy take-back or hazardous pickup verified for this address. Store safely until an authorized drive is confirmed.',
          te: 'ఈ ప్రాంతంలో మందుల సేకరణ డ్రైవ్ ధృవీకరించబడలేదు. ఇంట్లోనే సురక్షితంగా దాచండి.',
          hi: 'इस पते के लिए कोई सत्यापित दवा संग्रह उपलब्ध नहीं है। सुरक्षित रूप से अलग रखें।',
        },
      };
    }

    if (key.includes('bulb') || key.includes('tube') || key.includes('cfl') || key.includes('thermometer')) {
      return {
        id: 'rule_mercury_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'mercury_bearing_lamps_and_devices',
        stream: 'special_care',
        itemSpecificPathway: 'mercury_safe_recycler_or_cfl_drive',
        preparationInstructions: {
          en: [
            'CRITICAL: Keep bulb or tube light intact. Do NOT break or crush, as mercury vapor is highly toxic.',
            'Place in original protective cardboard sleeve or wrap gently in bubble wrap/cloth.',
          ],
          te: [
            'ముఖ్య గమనిక: బల్బు లేదా ట్యూబ్‌లైట్ పగలకుండా చూడండి. పాదరసం ఆవిరి చాలా ప్రమాదకరం.',
            'అట్టపెట్టెలో లేదా క్లాత్‌లో జాగ్రత్తగా చుట్టి ఉంచండి.',
          ],
          hi: [
            'महत्वपूर्ण: ट्यूबलाइट या सीएफएल को टूटने न दें। पारे की भाप अत्यंत विषैली होती है।',
            'मूल गत्ते के कवर या कपड़े में लपेटकर रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Deposit intact at designated e-waste drop-off kiosks or specialized municipal hazardous camps for mercury recovery.',
          te: 'పాదరసం రికవరీ కోసం అధీకృత ఈ-వ్యర్థాల సేకరణ కేంద్రాలలో మాత్రమే ఇవ్వండి.',
          hi: 'पारा निष्कासन के लिए अधिकृत ई-कचरा केंद्र या विशेष शिविर में ही जमा करें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 & E-Waste Management Rules',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
        interimGuidance: {
          en: 'No verified mercury-safe drop point confirmed nearby. Keep safely stored without breakage.',
          te: 'పరిసరాల్లో పాదరస వ్యర్థాల సేకరణ కేంద్రం ధృవీకరించబడలేదు. పగలకుండా భద్రపరచండి.',
          hi: 'आस-पास कोई प्रमाणित पारा संग्रह केंद्र उपलब्ध नहीं है। बिना तोड़े सुरक्षित रखें।',
        },
      };
    }

    if (
      key.includes('thinner') ||
      key.includes('pesticide') ||
      key.includes('insecticide') ||
      key.includes('chemical') ||
      key.includes('toxic') ||
      key.includes('paint can') ||
      key.includes('paint tin') ||
      key.includes('paint container') ||
      key.includes('paint box') ||
      key.includes('varnish tin') ||
      (key.includes('paint') && !key.includes('painted'))
    ) {
      return {
        id: 'rule_domestic_hazardous_chemicals_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'domestic_hazardous_chemicals',
        stream: 'special_care',
        itemSpecificPathway: 'hazardous_chemical_collection_drive',
        preparationInstructions: {
          en: [
            'Keep tightly closed in the original container with warning labels intact.',
            'Never mix different chemicals, solvents, or thinners together.',
            'Store in a cool, ventilated area away from heat, open flames, and children.',
          ],
          te: [
            'అసలు డబ్బాలో మూత గట్టిగా వేసి ఉంచండి.',
            'వివిధ రసాయనాలను ఎప్పుడూ కలపవద్దు.',
            'మంటలు, వేడి మరియు పిల్లలకు దూరంగా ఉంచండి.',
          ],
          hi: [
            'मूल डिब्बे में ढक्कन कसकर बंद रखें।',
            'विभिन्न रसायनों या थिनर को आपस में कभी न मिलाएं।',
            'आग, धूप और बच्चों की पहुँच से दूर रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Hand over exclusively during municipal domestic hazardous collection drives or deposit at authorized hazardous drop-off points. Never pour down drains or mix into general bins.',
          te: 'మునిసిపల్ ప్రమాదకర వ్యర్థాల సేకరణ శిబిరాలలో మాత్రమే ఇవ్వండి. డ్రైనేజీలో పోయవద్దు.',
          hi: 'नगरपालिका घरेलू खतरनाक कचरा संग्रह शिविर में ही सौंपें। नाली में कभी न बहाएं।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Domestic Hazardous Chemical Provisions)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
        interimGuidance: {
          en: 'No verified hazardous chemical drop-off site confirmed nearby. Keep securely sealed in original container.',
          te: 'పరిసరాల్లో ప్రమాదకర రసాయనాల కేంద్రం ధృవీకరించబడలేదు. మూత వేసి జాగ్రత్తగా ఉంచండి.',
          hi: 'आस-पास कोई रासायनिक संग्रह केंद्र सत्यापित नहीं है। मूल डिब्बे में सुरक्षित रखें।',
        },
      };
    }

    // 1b. Laptops & Computers (Condition-Aware under SWM 2026, E-Waste Rules 2022, & Battery Waste Rules 2022)
    if (key.includes('laptop') || key.includes('notebook') || key.includes('macbook') || key.includes('personal computer')) {
      const isSmokingOrFire = key.includes('smoke') || key.includes('fire') || key.includes('burning');
      const isOverheating = key.includes('hot') || key.includes('overheat');
      const isSwollen = key.includes('swollen') || key.includes('bulging');
      const isDamagedBattery = key.includes('damaged battery') || key.includes('punctured') || key.includes('cracked battery') || key.includes('leaking battery');
      const isWorkingOrReusable = (key.includes('working') || key.includes('reusable') || key.includes('functional') || key.includes('clean') || key.includes('intact')) &&
        !isSmokingOrFire && !isOverheating && !isSwollen && !isDamagedBattery && !key.includes('broken') && !key.includes('non-working');

      let pathway = 'authorized_ewaste_collection_center_or_producer_takeback';
      if (isSmokingOrFire) {
        pathway = 'emergency_hazard_immediate_containment';
      } else if (isOverheating) {
        pathway = 'overheating_battery_isolation';
      } else if (isSwollen) {
        pathway = 'hazardous_battery_takeback_or_authorized_collector';
      } else if (isDamagedBattery) {
        pathway = 'damaged_battery_hazardous_collection';
      } else if (isWorkingOrReusable) {
        pathway = 'reuse_resale_refurbishment_or_donation';
      }

      return {
        id: 'rule_laptop_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'laptop_computers',
        stream: 'special_care',
        itemSpecificPathway: pathway,
        preparationInstructions: {
          en: isSmokingOrFire
            ? [
                'CRITICAL EMERGENCY: Evacuate immediately and avoid inhaling toxic lithium fumes.',
                'Do NOT pour small amounts of water or handle an actively burning device.',
                'Call Fire Emergency (101 / 112) immediately.',
              ]
            : isOverheating
            ? [
                'Unplug external charger immediately.',
                'Power down safely if possible without touching overheating battery area.',
                'Place on a cold non-combustible surface (stone or tile) away from flammable fabrics.',
                'Allow to cool completely for at least 2-3 hours before touching.',
              ]
            : isSwollen || isDamagedBattery
            ? [
                'CRITICAL SAFETY: Stop using and stop charging immediately.',
                'Do NOT puncture, squeeze, compress, or attempt to remove the battery.',
                'Store in a non-conductive, non-combustible container away from heat and children.',
                'Hand over to an authorized battery collector under Battery Waste Management Rules 2022.',
              ]
            : isWorkingOrReusable
            ? [
                'Keep charger, cords, and documentation together.',
                'Back up personal data, sign out of accounts, and perform a secure factory reset / disk wipe.',
                'Do NOT dismantle internal components or discard in waste bins.',
                'Prioritize reuse, repair, resale, refurbishment, or donation under circular economy standards.',
              ]
            : [
                'Back up and sanitize personal storage drives before handover where possible.',
                'Bundle power adapter and cables neatly.',
                'Do NOT dismantle internal components or burn casing.',
                'Hand over to an authorized e-waste collection centre or producer take-back drop-off.',
              ],
          te: isSmokingOrFire
            ? [
                'అత్యవసర హెచ్చరిక: వెంటనే దూరంగా వెళ్లండి మరియు విషపూరిత పొగ పీల్చవద్దు.',
                'నీరు చల్లవద్దు లేదా మండుతున్న పరికరాన్ని తాకవద్దు.',
                'వెంటనే ఫైర్ సర్వీస్ (101 / 112)కు కాల్ చేయండి.',
              ]
            : isWorkingOrReusable
            ? [
                'ఛార్జర్, కేబుల్స్ మరియు బాక్స్‌ను కలిపి ఉంచండి.',
                'వ్యక్తిగత డేటాను బ్యాకప్ చేసి ఫ్యాక్టరీ రీసెట్ చేయండి.',
                'దీనిని చెత్తలో వేయవద్దు లేదా విప్పదీయవద్దు.',
                'పునర్వినియోగం, మరమ్మత్తు, అమ్మకం లేదా విరాళానికి ప్రాధాన్యత ఇవ్వండి.',
              ]
            : [
                'ఇతరులకు ఇచ్చే ముందు వ్యక్తిగత డేటాను తొలగించండి.',
                'కేబుల్స్ మరియు ఛార్జర్‌ను ఒకచోట ఉంచండి.',
                'అధీకృత ఈ-వ్యర్థాల సేకరణ కేంద్రంలో మాత్రమే ఇవ్వండి.',
              ],
          hi: isSmokingOrFire
            ? [
                'आपातकालीन चेतावनी: तुरंत दूर हटें और विषैला धुआं न सूंघें।',
                'कम पानी न डालें और जलते उपकरण को न छुएं।',
                'तुरंत दमकल (101 / 112) को कॉल करें।',
              ]
            : isWorkingOrReusable
            ? [
                'चार्जर और केबल को साथ रखें।',
                'अपना व्यक्तिगत डेटा बैकअप करें और फ़ैक्टरी रीसेट करें।',
                'इसे कचरे में न फेंकें और न ही तोड़ें।',
                'पुन: उपयोग, मरम्मत, पुनर्विक्रय या दान को प्राथमिकता दें।',
              ]
            : [
                'सौंपने से पहले व्यक्तिगत डेटा मिटा दें।',
                'तारों को लपेट कर रखें।',
                'केवल अधिकृत ई-कचरा केंद्र या टेक-बैक बॉक्स में ही दें।',
              ],
        },
        disposalInstruction: {
          en: isSmokingOrFire
            ? 'EMERGENCY FIRE HAZARD: Evacuate and call fire services immediately. Never touch burning lithium batteries.'
            : isWorkingOrReusable
            ? 'Retain for continued use, repair, refurbishment, trade-in, or donation. Do NOT discard as e-waste.'
            : isSwollen || isDamagedBattery
            ? 'Hand over to authorized battery collection under Battery Waste Management Rules 2022. Never charge or puncture.'
            : 'Hand over to authorized e-waste collection centre, registered recycler, or producer take-back under E-Waste Rules 2022.',
          te: isWorkingOrReusable
            ? 'పునర్వినియోగం, మరమ్మత్తు, ట్రేడ్-ఇన్ లేదా విరాళం కోసం ఉంచండి. ఈ-చెత్తగా పారవేయవద్దు.'
            : 'అధీకృత ఈ-వ్యర్థాల లేదా బ్యాటరీల సేకరణ కేంద్రంలో మాత్రమే ఇవ్వండి.',
          hi: isWorkingOrReusable
            ? 'पुन: उपयोग, मरम्मत, ट्रेड-इन या दान के लिए रखें। इसे ई-कचरे के रूप में न फेंकें।'
            : 'अधिकृत ई-कचरा या बैटरी संग्रह केंद्र में ही जमा करें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026, E-Waste Rules 2022 & Battery Waste Rules 2022',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
      };
    }

    // 1c. Mobile Phones, Smartphones & Tablets
    if (key.includes('mobile phone') || key.includes('smartphone') || key.includes('cell phone') || key.includes('tablet') || key.includes('ipad')) {
      const isWorking = (key.includes('working') || key.includes('reusable') || key.includes('clean') || key.includes('intact')) &&
        !key.includes('broken') && !key.includes('swollen') && !key.includes('smoke');
      return {
        id: 'rule_mobile_phone_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'mobile_phones_and_tablets',
        stream: 'special_care',
        itemSpecificPathway: isWorking ? 'reuse_resale_refurbishment_or_donation' : 'authorized_ewaste_collection_center_or_producer_takeback',
        preparationInstructions: {
          en: [
            'Back up all personal contacts, photos, and files.',
            'Perform a factory reset to remove all personal accounts and private data.',
            'Remove SIM card and memory card before transfer.',
            'Keep charger and accessories together.',
          ],
          te: [
            'మీ కాంటాక్ట్‌లు, ఫోటోలను బ్యాకప్ చేసుకోండి.',
            'ఫ్యాక్టరీ రీసెట్ చేసి వ్యక్తిగత డేటాను పూర్తిగా తుడిచివేయండి.',
            'సిమ్ కార్డ్ మరియు మెమరీ కార్డును తీసివేయండి.',
          ],
          hi: [
            'अपने संपर्कों और फ़ोटो का बैकअप लें।',
            'फ़ैक्टरी रीसेट करें ताकि सारा निजी डेटा मिट जाए।',
            'सिम कार्ड और मेमोरी कार्ड निकाल लें।',
          ],
        },
        disposalInstruction: {
          en: isWorking
            ? 'Working device: Retain for reuse, donate to students/charity, or trade in through authorized re-commerce platforms.'
            : 'Non-functional device: Deposit at authorized e-waste collection bins, brand take-back kiosks, or municipal e-waste drives under E-Waste Rules 2022.',
          te: isWorking ? 'పనిచేసే ఫోన్: పునర్వినియోగం లేదా విరాళం కోసం ఇవ్వండి.' : 'అధీకృత ఈ-వ్యర్థాల సేకరణ కేంద్రంలో ఇవ్వండి.',
          hi: isWorking ? 'चालू फोन: पुन: उपयोग, विनिमय या दान के लिए दें।' : 'अधिकृत ई-कचरा केंद्र में जमा करें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 & E-Waste Management Rules, 2022',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
      };
    }

    // 1d. Power Banks & Lithium-Ion Cells
    if (key.includes('power bank') || key.includes('powerbank') || key.includes('lithium-ion') || key.includes('li-ion') || key.includes('18650') || key.includes('lithium cell')) {
      const isDamaged = key.includes('swollen') || key.includes('leak') || key.includes('damaged') || key.includes('hot');
      return {
        id: 'rule_powerbank_lithium_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'lithium_power_banks_and_cells',
        stream: 'special_care',
        itemSpecificPathway: isDamaged ? 'hazardous_battery_takeback_or_authorized_collector' : 'battery_deposit_kiosk_or_takeback',
        preparationInstructions: {
          en: [
            isDamaged
              ? 'CRITICAL SAFETY: Stop charging immediately. Store in a dry non-conductive box away from heat and flammable items.'
              : 'Tape terminal ends with non-conductive electrical tape to prevent accidental short circuits.',
            'Never puncture, dismantle, compress, or incinerate lithium-ion batteries.',
            'Never dispose of in domestic wet or dry waste bins.',
          ],
          te: [
            'షార్ట్ సర్క్యూట్ కాకుండా చివరలను టేప్‌తో మూయండి.',
            'లిథియం బ్యాటరీలను కాల్చవద్దు లేదా పగలగొట్టవద్దు.',
            'సాధారణ చెత్త డబ్బాలలో ఎప్పుడూ వేయవద్దు.',
          ],
          hi: [
            'शॉर्ट सर्किट से बचाने के लिए सिरों पर टेप लगाएं।',
            'लिथियम बैटरी को कभी न जलाएं और न ही खोलें।',
            'घरेलू कचरे में कभी न डालें।',
          ],
        },
        disposalInstruction: {
          en: 'Deposit at authorized battery take-back kiosks, electronics retail collection bins, or municipal domestic hazardous collection under Battery Waste Management Rules 2022.',
          te: 'బ్యాటరీ వేస్ట్ రూల్స్ 2022 కింద అధీకృత బ్యాటరీ డ్రాప్ బాక్స్‌లలో ఇవ్వండి.',
          hi: 'बैटरी अपशिष्ट प्रबंधन नियम 2022 के तहत अधिकृत बैटरी संग्रह केंद्र में दें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Battery Waste Management Rules, 2022 & Solid Waste Management Rules, 2026',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
      };
    }

    // 1e. Large Electronic Appliances & Refrigerators
    if (
      key.includes('refrigerator') ||
      key.includes('fridge') ||
      key.includes('washing machine') ||
      key.includes('air conditioner') ||
      key.includes('microwave') ||
      key.includes('television') ||
      key.includes('tv')
    ) {
      return {
        id: 'rule_large_appliance_ewaste_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'large_household_appliances',
        stream: 'special_care',
        itemSpecificPathway: 'authorized_ewaste_collection_center_or_producer_takeback',
        preparationInstructions: {
          en: [
            'CRITICAL: For refrigerators and air conditioners, do NOT puncture or cut refrigerant cooling coils. Refrigerant gases (CFC/HCFC/HFC) must be recovered by certified technicians.',
            'Clean and dry interior compartments.',
            'Secure doors with tape so they do not open during moving.',
            'Never dismantle compressors or motors at home.',
          ],
          te: [
            'ముఖ్య గమనిక: ఫ్రిజ్ మరియు ఏసీలలో గ్యాస్ పైపులను కత్తిరించవద్దు. నిపుణుల ద్వారా గ్యాస్ రికవరీ జరగాలి.',
            'ఇంట్లో మోటార్లు లేదా కంప్రెషర్‌లను విప్పదీయవద్దు.',
          ],
          hi: [
            'महत्वपूर्ण: फ्रिज या एसी की गैस पाइप को न काटें। अधिकृत तकनीशियन द्वारा गैस निकाली जानी चाहिए।',
            'घर पर कंप्रेसर या मोटर को न खोलें।',
          ],
        },
        disposalInstruction: {
          en: 'Schedule bulky e-waste pickup with producer EPR take-back, authorized recyclers, or municipal bulky collection under E-Waste Rules 2022. Never put in daily household bins.',
          te: 'ఈ-వేస్ట్ రూల్స్ 2022 కింద బల్క్ ఈ-వ్యర్థాల సేకరణ ద్వారా లేదా అధీకృత రీసైక్లర్ల ద్వారా మాత్రమే తరలించండి.',
          hi: 'ई-कचरा नियम 2022 के तहत उत्पादक टेक-बैक या अधिकृत बड़े ई-कचरा संग्रह में ही दें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'E-Waste (Management) Rules, 2022 & Solid Waste Management Rules, 2026',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
      };
    }

    // 1f. LED Bulbs (Solid-State Lighting under E-Waste Rules, distinct from mercury CFLs)
    if (key.includes('led bulb') || key.includes('led lamp') || key.includes('led light') || key.includes('led tube')) {
      return {
        id: 'rule_led_bulb_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'led_lighting_products',
        stream: 'special_care',
        itemSpecificPathway: 'authorized_ewaste_collection_center_or_producer_takeback',
        preparationInstructions: {
          en: [
            'LED bulbs contain electronic circuits and diodes, but do not contain toxic mercury vapor.',
            'Keep bulb intact. Wrap in paper or original packaging to prevent glass/diffuser breakage.',
            'Store in dry box with other consumer e-waste.',
          ],
          te: [
            'ఎల్ఈడీ బల్బులలో పాదరసం ఉండదు, కానీ ఎలక్ట్రానిక్ సర్క్యూట్లు ఉంటాయి.',
            'పగలకుండా కాగితంలో చుట్టి ఈ-వ్యర్థాలతో కలిపి భద్రపరచండి.',
          ],
          hi: [
            'एलईडी बल्ब में पारा नहीं होता, लेकिन इलेक्ट्रॉनिक सर्किट होते हैं।',
            'टूटा न हो तो कागज़ में लपेटकर ई-कचरे के साथ रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Hand over at authorized e-waste collection centers or manufacturer take-back boxes under E-Waste Rules 2022. Do NOT dispose in domestic dry waste or wet waste.',
          te: 'ఈ-వ్యర్థాల సేకరణ కేంద్రాలలో ఇవ్వండి. సాధారణ చెత్తలో వేయవద్దు.',
          hi: 'अधिकृत ई-कचरा केंद्र में दें। सामान्य कचरे में न डालें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'E-Waste (Management) Rules, 2022 & Solid Waste Management Rules, 2026',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
      };
    }

    // 1g. Chargers, Cables & General Small E-Waste Accessories
    if (key.includes('charger') || key.includes('cable') || key.includes('e-waste') || key.includes('electronic') || key.includes('wire')) {
      return {
        id: 'rule_ewaste_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'consumer_electronics_and_accessories',
        stream: 'special_care',
        itemSpecificPathway: 'authorized_ewaste_collection_center_or_producer_takeback',
        preparationInstructions: {
          en: [
            'Bundle wires neatly. Do not attempt to burn insulation or dismantle internal components.',
            'Store in a dry box away from water.',
          ],
          te: [
            'వైర్లను నీట్‌గా చుట్టండి. కాల్చవద్దు లేదా విప్పదీయవద్దు.',
            'తేమ లేని పొడి పెట్టెలో ఉంచండి.',
          ],
          hi: [
            'तारों को लपेट कर रखें। तार को जलाएं नहीं और न ही उपकरण को खोलें।',
            'सूखे डिब्बे में रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Deposit at authorized e-waste collection points, producer take-back drop boxes, or municipal e-waste drives under E-Waste Rules 2022.',
          te: 'అధీకృత ఈ-వ్యర్థాల సేకరణ కేంద్రం లేదా ఈ-చెత్త డ్రైవ్‌లలో ఇవ్వండి.',
          hi: 'अधिकृत ई-कचरा केंद्र या उत्पादक टेक-बैक बॉक्स में ही जमा करें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 & E-Waste Management Rules, 2022',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'UNVERIFIED',
        interimGuidance: {
          en: 'No verified e-waste collection center confirmed for this address. Keep stored in dry box.',
          te: 'ఈ అడ్రస్‌కు ఈ-వ్యర్థాల కేంద్రం ధృవీకరించబడలేదు. పొడి పెట్టెలో ఉంచండి.',
          hi: 'इस पते के लिए कोई ई-कचरा केंद्र सत्यापित नहीं है। सूखे डिब्बे में रखें।',
        },
      };
    }

    // 2. Sanitary Waste Rule (SWM_2026)
    if (
      key.includes('diaper') ||
      key.includes('sanitary') ||
      key.includes('pad') ||
      key.includes('napkin') ||
      key.includes('tampon') ||
      key.includes('condom') ||
      key.includes('bandage') ||
      key.includes('cotton') ||
      key.includes('mask') ||
      key.includes('glove') ||
      key.includes('tissue') ||
      key.includes('hygiene')
    ) {
      return {
        id: 'rule_sanitary_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'sanitary_waste',
        stream: 'sanitary',
        itemSpecificPathway: 'dedicated_sanitary_handover',
        preparationInstructions: {
          en: [
            'Wrap securely in clean newspaper or the paper wrapper provided by manufacturers.',
            'Clearly mark with a red cross (+) or red dot to alert waste collection personnel.',
          ],
          te: [
            'వార్తాపత్రికలో లేదా ప్యాకెట్‌తో వచ్చిన పేపర్ కవర్‌లో గట్టిగా చుట్టండి.',
            'పారిశుద్ధ్య కార్మికుల రక్షణ కోసం ఎరుపు గుర్తు (+) లేదా ఎరుపు చుక్క స్పష్టంగా వేయండి.',
          ],
          hi: [
            'अखबार या कागज़ के रैपर में अच्छी तरह लपेटें।',
            'सफाई कर्मचारियों की सुरक्षा के लिए उस पर लाल निशान (+) लगाएं।',
          ],
        },
        disposalInstruction: {
          en: 'Hand over separately to the door-to-door waste collector. Strictly prohibited from disposal in wet compost bins or dry recycling bins.',
          te: 'ఇంటింటికీ వచ్చే పారిశుద్ధ్య సిబ్బందికి విడిగా మాత్రమే ఇవ్వండి. తడి చెత్త లేదా పొడి రీసైక్లింగ్ డబ్బాలో ఎట్టిపరిస్థితుల్లోనూ వేయవద్దు.',
          hi: 'घर-घर आने वाले सफाईकर्मी को अलग से सौंपें। इसे गीले खाद के डिब्बे या सूखे रीसाइक्लिंग डिब्बे में डालना सख्त मना है।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Rule on Sanitary Waste Segregation)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'RULE_SUPPORTED',
      };
    }

    // 3. Packaging & Containers (Dry Waste)
    const isPackagingOrContainer =
      key.includes('packet') ||
      key.includes('wrapper') ||
      key.includes('packaging') ||
      key.includes('pouch') ||
      key.includes('bottle') ||
      key.includes('can') ||
      key.includes('box') ||
      key.includes('carton') ||
      key.includes('tin') ||
      key.includes('jar') ||
      key.includes('foil') ||
      key.includes('sachet');

    if (isPackagingOrContainer) {
      return {
        id: 'rule_dry_packaging_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'dry_packaging_and_containers',
        stream: 'dry',
        itemSpecificPathway: 'material_recovery_facility',
        preparationInstructions: {
          en: [
            'Ensure packaging is completely empty of food leftovers.',
            'Rinse off any liquid, oil, or food residue and allow to air dry.',
            'Flatten boxes and pouches to save household storage space.',
          ],
          te: [
            'ప్యాకెట్ లేదా డబ్బా పూర్తిగా ఖాళీగా ఉందని నిర్ధారించుకోండి.',
            'నూనె లేదా ఆహార అవశేషాలు ఉంటే కడిగి ఆరబెట్టండి.',
            'అట్టపెట్టెలను చదును చేసి స్థలాన్ని ఆదా చేయండి.',
          ],
          hi: [
            'सुनिश्चित करें कि पैकेट या डिब्बा पूरी तरह खाली हो।',
            'खाने या तेल के अवशेषों को धोकर सुखा लें।',
            'गत्ते और डिब्बों को चपटा करके रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Place clean and dry in the dry waste stream for scheduled municipal sorting and material recovery.',
          te: 'మునిసిపల్ రీసైక్లింగ్ సేకరణ కోసం శుభ్రంగా చేసి పొడి చెత్త డబ్బాలో వేయండి.',
          hi: 'नगरपालिका रीसाइक्लिंग संग्रह के लिए साफ और सूखा करके सूखे कचरे में डालें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Packaging and Non-biodegradable Standards)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'RULE_SUPPORTED',
      };
    }

    // 4. Wet Waste (Pure Biodegradable scraps, peels, leftovers, dal, curry, meat, fish, garden clippings)
    if (
      key.includes('food') ||
      key.includes('peel') ||
      key.includes('vegetable') ||
      key.includes('fruit') ||
      key.includes('organic') ||
      key.includes('garden') ||
      key.includes('leaf') ||
      key.includes('leaves') ||
      key.includes('egg') ||
      key.includes('tea') ||
      key.includes('coffee') ||
      key.includes('meat') ||
      key.includes('fish') ||
      key.includes('bone') ||
      key.includes('bread') ||
      key.includes('rice') ||
      key.includes('dal') ||
      key.includes('curry') ||
      key.includes('sambar') ||
      key.includes('sabzi') ||
      key.includes('pulse') ||
      key.includes('grain') ||
      key.includes('roti') ||
      key.includes('chapati') ||
      key.includes('flower') ||
      key.includes('tulsi')
    ) {
      return {
        id: 'rule_wet_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'biodegradable_wet_waste',
        stream: 'wet',
        itemSpecificPathway: 'composting_or_biomethanation',
        preparationInstructions: {
          en: [
            'Drain excess liquids, sambar, or broth before placing in bin.',
            'Do NOT wrap or liner-bag in non-biodegradable polythene.',
          ],
          te: [
            'డబ్బాలో వేసే ముందు అదనపు నీరు లేదా రసాన్ని పిండండి.',
            'ప్లాస్టిక్ కవర్లలో చుట్టి వేయవద్దు.',
          ],
          hi: [
            'कूड़ेदान में डालने से पहले अतिरिक्त पानी या तरी निथार लें।',
            'प्लास्टिक पॉलीथीन बैग में लपेटकर न डालें।',
          ],
        },
        disposalInstruction: {
          en: 'Deposit in the wet waste container for municipal composting or biomethanation collection.',
          te: 'మునిసిపల్ కంపోస్టింగ్ లేదా బయో-మిథనేషన్ సేకరణ కోసం తడి చెత్త డబ్బాలో వేయండి.',
          hi: 'नगरपालिका खाद या बायो-मिथेनेशन संग्रह के लिए गीले कचरे के डिब्बे में डालें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Biodegradable Waste Standards)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'RULE_SUPPORTED',
      };
    }

    // 5. Clean Dry Recyclables (Paper, Cardboard, Glass, Metal, Plastics, Wood, Rubber)
    if (
      key.includes('paper') ||
      key.includes('cardboard') ||
      key.includes('glass') ||
      key.includes('metal') ||
      key.includes('plastic') ||
      key.includes('aluminium') ||
      key.includes('steel') ||
      key.includes('wood') ||
      key.includes('rubber')
    ) {
      return {
        id: 'rule_dry_recyclable_swm2026',
        ruleVersion: 'SWM_2026',
        jurisdictionId,
        wasteTypeKeyword: 'non_biodegradable_dry_recyclable',
        stream: 'dry',
        itemSpecificPathway: 'material_recovery_facility',
        preparationInstructions: {
          en: [
            'Ensure containers are completely empty.',
            'Rinse off any milk, oil, or food residues and allow to air dry.',
            'Flatten cardboard and clean boxes to save space.',
          ],
          te: [
            'డబ్బా లేదా ప్యాకెట్ పూర్తిగా ఖాళీగా ఉందని నిర్ధారించుకోండి.',
            'పాల లేదా నూనె అవశేషాలు ఉంటే కడిగి ఆరబెట్టండి.',
            'అట్టపెట్టెలను చదును చేసి స్థలాన్ని ఆదా చేయండి.',
          ],
          hi: [
            'सुनिश्चित करें कि डिब्बा या पैकेट पूरी तरह खाली हो।',
            'दूध, तेल या खाने के अवशेषों को धोकर सुखा लें।',
            'गत्ते के डिब्बों को चपटा करके रखें।',
          ],
        },
        disposalInstruction: {
          en: 'Place clean and dry in the dry waste container for scheduled municipal recyclable collection.',
          te: 'మునిసిపల్ రీసైక్లింగ్ సేకరణ కోసం శుభ్రంగా చేసి పొడి చెత్త డబ్బాలో వేయండి.',
          hi: 'नगरपालिका रीसाइक्लिंग संग्रह के लिए साफ और सूखा करके सूखे कचरे के डिब्बे में डालें।',
        },
        source: 'NATIONAL_RULE',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Dry Waste Segregation Standards)',
        sourceUrl: 'https://moef.gov.in/',
        effectiveFrom: '2026-04-01',
        lastVerifiedAt: '2026-04-01',
        verificationStatus: 'VERIFIED',
        defaultAvailability: 'RULE_SUPPORTED',
      };
    }

    // No matching rule found for this keyword
    return null;
  }

  async evaluateRecognition(
    recognition: AiRecognitionOutput,
    jurisdictionId: string = this.defaultJurisdiction
  ): Promise<SegregationRecommendation> {
    const combinedQuery = `${recognition.detectedItem} ${recognition.material} ${recognition.condition}`.toLowerCase();

    const isClarifiedSafeLiquid =
      (combinedQuery.includes('water') ||
        combinedQuery.includes('cooking oil') ||
        recognition.material === 'liquid_water_container' ||
        recognition.material === 'liquid_oil_container') &&
      !combinedQuery.includes('unknown') &&
      !combinedQuery.includes('chemical') &&
      !combinedQuery.includes('toxic') &&
      !combinedQuery.includes('pesticide') &&
      !combinedQuery.includes('thinner') &&
      recognition.material !== 'unknown_liquid' &&
      recognition.material !== 'unknown_liquid_container';

    // HARD SAFETY PRINCIPLE: UNKNOWN IS A VALID RESULT
    // If the observation is ambiguous, mixed-material, unknown liquids, or has an unknown material that cannot be safely resolved:
    const isUnresolvedAmbiguity =
      recognition.confidenceLevel === 'UNKNOWN_ABSTAIN' ||
      combinedQuery.includes('ambiguous') ||
      combinedQuery.includes('unknown') ||
      (combinedQuery.includes('liquid') &&
        !combinedQuery.includes('medicine') &&
        !combinedQuery.includes('sambar') &&
        !combinedQuery.includes('curry') &&
        !isClarifiedSafeLiquid) ||
      recognition.material === 'mixed' ||
      recognition.material === 'unknown_material' ||
      recognition.material === 'unknown_liquid' ||
      recognition.material === 'unknown_liquid_container';

    if (isUnresolvedAmbiguity) {
      return {
        status: 'UNRESOLVED_ABSTAIN',
        detectedItem: recognition.detectedItem,
        material: recognition.material,
        assignedStream: null, // NEVER DEFAULT TO DRY
        confidenceLevel: 'UNKNOWN_ABSTAIN',
        explanationWhy: {
          en: 'This item cannot be safely classified from the visual evidence. To prevent contamination, it must not be guessed.',
          te: 'దృశ్య సమాచారం ఆధారంగా ఈ వస్తువును సురక్షితంగా వర్గీకరించలేకపోయాము. చెత్త కలుషితం కాకుండా ఉండటానికి అంచనా వేయవద్దు.',
          hi: 'दृश्य साक्ष्य के आधार पर इस वस्तु को सुरक्षित रूप से वर्गीकृत नहीं किया जा सकता। प्रदूषण से बचने के लिए अनुमान न लगाएं।',
        },
        preparationSteps: {
          en: [
            'Do not mix with household waste bins.',
            'Retake a clear, well-lit photo with a plain background, or check the visual sorting guide.',
          ],
          te: [
            'ఇంటి సాధారణ చెత్త డబ్బాలలో వేయవద్దు.',
            'మంచి వెలుతురులో స్పష్టమైన ఫోటో మళ్లీ తీయండి లేదా విజువల్ గైడ్ చూడండి.',
          ],
          hi: [
            'घर के सामान्य कूड़ेदान में न मिलाएं।',
            'साफ पृष्ठभूमि और अच्छी रोशनी में दोबारा फोटो लें या गाइड देखें।',
          ],
        },
        disposalAction: {
          en: 'Classification unresolved. Do not guess. Keep separate until verified.',
          te: 'వర్గీకరణ ఖరారు కాలేదు. అంచనా వేయవద్దు. ధృవీకరించే వరకు విడిగా ఉంచండి.',
          hi: 'वर्गीकरण अनिर्णीत है। अनुमान न लगाएं। पुष्टि होने तक अलग रखें।',
        },
        informationSource: 'UNKNOWN',
        ruleVersion: 'SWM_2026',
        effectiveFrom: '2026-04-01',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Safety & Non-contamination Policy)',
        sourceUrl: 'https://moef.gov.in/',
        availabilityStatus: 'UNVERIFIED',
        availabilityNotes: {
          en: 'Classification unresolved. No disposal stream assigned.',
          te: 'వర్గీకరణ కాలేదు. ఎటువంటి చెత్త విభాగం కేటాయించబడలేదు.',
          hi: 'वर्गीकरण अनिर्णीत। कोई अपशिष्ट श्रेणी निर्धारित नहीं।',
        },
        jurisdictionId,
        lastVerifiedAt: '2026-04-01',
      };
    }

    // REGULATORY GAP CHECK: Ceramics / Porcelain / Terracotta
    // SWM 2026 does not allow ceramic/porcelain into glass cullet recycling (ruins kiln melts) nor into wet composting.
    if (
      combinedQuery.includes('ceramic') ||
      combinedQuery.includes('porcelain') ||
      combinedQuery.includes('crockery') ||
      combinedQuery.includes('terracotta')
    ) {
      return {
        status: 'UNRESOLVED_ABSTAIN',
        detectedItem: recognition.detectedItem,
        material: recognition.material,
        assignedStream: null,
        confidenceLevel: 'UNKNOWN_ABSTAIN',
        explanationWhy: {
          en: 'Regulatory distinction: Ceramic and porcelain cannot be melted with glass recycling nor composted. They constitute non-recyclable inert domestic waste.',
          te: 'సిరామిక్ మరియు పింగాణీ గాజు రీసైక్లింగ్‌లో కరగవు, మరియు కంపోస్టింగ్‌కు పనికిరావు. ఇవి రీసైకిల్ చేయలేని జడ వ్యర్థాలు.',
          hi: 'सिरेमिक और चीनी मिट्टी के बर्तन कांच के साथ रीसाइकिल नहीं हो सकते। यह गैर-पुनर्चक्रण योग्य अक्रिय कचरा है।',
        },
        preparationSteps: {
          en: [
            'Wrap sharp broken ceramic edges securely in paper or cloth to prevent cuts.',
            'Do NOT place in the dry glass recycling container.',
            'Hand over during municipal bulk or inert domestic waste collection.',
          ],
          te: [
            'గాయాలు కాకుండా పగిలిన సిరామిక్ ముక్కలను కాగితంలో గట్టిగా చుట్టండి.',
            'గాజు రీసైక్లింగ్ డబ్బాలో వేయవద్దు.',
            'మునిసిపల్ బల్క్ లేదా ఇనర్ట్ వ్యర్థాల సేకరణలో ఇవ్వండి.',
          ],
          hi: [
            'चोट से बचने के लिए टूटे हुए सिरैमिक को कागज़ में अच्छी तरह लपेटें।',
            'इसे कांच के रीसाइक्लिंग डिब्बे में न डालें।',
            'नगरपालिका के अक्रिय अपशिष्ट संग्रह में सौंपें।',
          ],
        },
        disposalAction: {
          en: 'Rule Gap: Domestic inert ceramic fraction. Do not mix with glass or compost.',
          te: 'నిబంధన గ్యాప్: పింగాణీ జడ వ్యర్థం. గాజుతో లేదా తడి చెత్తతో కలపవద్దు.',
          hi: 'नियम अंतर: घरेलू अक्रिय सिरेमिक। इसे कांच या गीले कचरे में न मिलाएं।',
        },
        informationSource: 'NATIONAL_RULE',
        ruleVersion: 'SWM_2026',
        effectiveFrom: '2026-04-01',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026 (Domestic Inert Waste Provisions)',
        sourceUrl: 'https://moef.gov.in/',
        availabilityStatus: 'UNVERIFIED',
        availabilityNotes: {
          en: 'No verified local inert collection confirmed for this address.',
          te: 'ఈ చిరునామాకు జడ వ్యర్థాల సేకరణ ధృవీకరించబడలేదు.',
          hi: 'इस पते के लिए कोई अक्रिय अपशिष्ट संग्रह सत्यापित नहीं है।',
        },
        jurisdictionId,
        lastVerifiedAt: '2026-04-01',
      };
    }

    // Phase 9 Stage 3: Dynamic Verified Knowledge Lookup
    // Checks approved, publishable records from static baseline and dynamic Firestore
    const knowledgeMatch = await this.knowledgeService.matchRecognition(recognition);

    if (knowledgeMatch.matchType === 'MATERIAL_MISMATCH' || knowledgeMatch.matchType === 'AMBIGUOUS_MULTIPLE') {
      return {
        status: 'UNRESOLVED_ABSTAIN',
        detectedItem: recognition.detectedItem,
        material: recognition.material,
        assignedStream: null, // SWM 2026: NEVER DEFAULT TO DRY ON AMBIGUITY OR CONTRADICTION
        confidenceLevel: 'UNKNOWN_ABSTAIN',
        explanationWhy: {
          en: knowledgeMatch.ambiguityReason || 'Multiple conflicting items or material contradictions identified in verified knowledge. Manual sorting required.',
          te: 'ధృవీకరించబడిన సమాచారంలో పరస్పర విరుద్ధమైన వర్గీకరణలు ఉన్నాయి. పొరపాట్లు జరగకుండా ఉండటానికి అంచనా వేయవద్దు.',
          hi: 'सत्यापित ज्ञानकोष में परस्पर विरोधी वर्गीकरण पाए गए हैं। प्रदूषण से बचने के लिए अनुमान न लगाएं।',
        },
        preparationSteps: {
          en: ['Keep item separate until classification can be verified.'],
          te: ['వర్గీకరణ ధృవీకరించబడే వరకు వస్తువును విడిగా ఉంచండి.'],
          hi: ['वर्गीकरण की पुष्टि होने तक वस्तु को अलग रखें।'],
        },
        disposalAction: {
          en: 'Classification unresolved. Do not guess. Keep separate until verified.',
          te: 'వర్గీకరణ ఖరారు కాలేదు. అంచనా వేయవద్దు. ధృవీకరించే వరకు విడిగా ఉంచండి.',
          hi: 'वर्गीकरण अनिर्णीत है। अनुमान न लगाएं। पुष्टि होने तक अलग रखें।',
        },
        informationSource: 'UNKNOWN',
        ruleVersion: 'SWM_2026',
        effectiveFrom: '2026-04-01',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026',
        sourceUrl: 'https://moef.gov.in/',
        availabilityStatus: 'UNVERIFIED',
        availabilityNotes: {
          en: 'Classification unresolved due to verified knowledge ambiguity or material contradiction.',
          te: 'వర్గీకరణ కాలేదు. ఎటువంటి చెత్త విభాగం కేటాయించబడలేదు.',
          hi: 'वर्गीकरण अनिर्णीत। कोई अपशिष्ट श्रेणी निर्धारित नहीं।',
        },
        jurisdictionId,
        lastVerifiedAt: '2026-04-01',
      };
    }

    if (
      (knowledgeMatch.matchType === 'EXACT_MATCH' || knowledgeMatch.matchType === 'HIGH_CONFIDENCE') &&
      knowledgeMatch.matchedRecord
    ) {
      const rec = knowledgeMatch.matchedRecord;

      if (rec.classification.resolutionStatus === 'UNRESOLVED_ABSTAIN' || !rec.classification.assignedStream) {
        return {
          status: 'UNRESOLVED_ABSTAIN',
          detectedItem: recognition.detectedItem,
          material: recognition.material,
          assignedStream: null,
          confidenceLevel: 'UNKNOWN_ABSTAIN',
          explanationWhy: rec.identity.description || {
            en: 'Statutory baseline leaves this specific item unclassified to prevent contamination.',
            te: 'కలుషితం కాకుండా ఉండటానికి ఈ వస్తువును వర్గీకరించకుండా ఉంచబడింది.',
            hi: 'प्रदूषण से बचने के लिए इस वस्तु को अवर्गीकृत रखा गया है।',
          },
          preparationSteps: rec.handling.preparationSteps,
          disposalAction: rec.handling.disposalGuidance,
          informationSource: rec.provenance.sourceEvidence?.regulatoryCitation ? 'NATIONAL_RULE' : 'LOCAL_AUTHORITY',
          ruleVersion: 'SWM_2026',
          effectiveFrom: '2026-04-01',
          issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
          sourceTitle: rec.provenance.sourceEvidence?.regulatorySourceTitle || 'Solid Waste Management Rules, 2026',
          sourceUrl: rec.provenance.sourceEvidence?.sourceUrl || 'https://moef.gov.in/',
          availabilityStatus: rec.availability.availabilityStatus,
          availabilityNotes: rec.availability.localServiceDetails?.verificationEvidence
            ? {
                en: rec.availability.localServiceDetails.verificationEvidence,
                te: rec.availability.localServiceDetails.verificationEvidence,
                hi: rec.availability.localServiceDetails.verificationEvidence,
              }
            : {
                en: 'Classification unresolved. No disposal stream assigned.',
                te: 'వర్గీకరణ కాలేదు. ఎటువంటి చెత్త విభాగం కేటాయించబడలేదు.',
                hi: 'वर्गीकरण अनिर्णीत। कोई अपशिष्ट श्रेणी निर्धारित नहीं।',
              },
          jurisdictionId,
          lastVerifiedAt: rec.provenance.reviewDecision?.reviewedAt || '2026-04-01',
        };
      }

      const assignedStream = rec.classification.assignedStream;

      const preparationSteps: Record<'en' | 'te' | 'hi', string[]> = {
        en: [...rec.handling.preparationSteps.en],
        te: [...rec.handling.preparationSteps.te],
        hi: [...rec.handling.preparationSteps.hi],
      };

      // Worker safety checks
      if (rec.classification.safetyStatus === 'SAFETY_CHECK_REQUIRED') {
        const safetyEn = rec.classification.safetyCheckNote?.en || 'SAFETY CHECK REQUIRED: Handle with protective precautions.';
        const safetyTe = rec.classification.safetyCheckNote?.te || 'భద్రతా తనిఖీ అవసరం: తగిన జాగ్రత్తలతో మాత్రమే నిర్వహించండి.';
        const safetyHi = rec.classification.safetyCheckNote?.hi || 'सुरक्षा जांच आवश्यक: सुरक्षात्मक सावधानियों के साथ ही संभालें।';
        preparationSteps.en.unshift(safetyEn);
        preparationSteps.te.unshift(safetyTe);
        preparationSteps.hi.unshift(safetyHi);
      }

      // Condition refinements (broken glass, food soiled)
      if (recognition.condition === 'broken' && (rec.material.primaryMaterial.includes('glass') || combinedQuery.includes('glass'))) {
        preparationSteps.en.unshift('CRITICAL WORKER SAFETY: Wrap broken glass shards securely in thick cardboard or multiple layers of newspaper and mark as SHARP before placing in dry bin to prevent cuts to sanitation workers.');
        preparationSteps.te.unshift('ముఖ్య భద్రత: పారిశుద్ధ్య కార్మికులకు గాయాలు కాకుండా పగిలిన గాజు ముక్కలను మందపాటి పేపర్‌లో లేదా కార్టన్ బాక్స్‌లో చుట్టి మాత్రమే డబ్బాలో వేయండి.');
        preparationSteps.hi.unshift('कर्मचारी सुरक्षा: सफाई कर्मचारियों को कटने से बचाने के लिए टूटे हुए कांच को मोटे गत्ते या अखबार में अच्छी तरह लपेटकर ही सूखे डिब्बे में डालें।');
      }

      if (recognition.condition === 'food_soiled' && assignedStream === 'dry' && (rec.material.primaryMaterial.includes('paper') || combinedQuery.includes('paper'))) {
        preparationSteps.en.unshift('Important: Food-soiled/oily paper cannot be mechanically recycled. If grease cannot be rinsed, deposit in wet waste for composting.');
        preparationSteps.te.unshift('ముఖ్య గమనిక: నూనె లేదా ఆహారంతో తడిసిన కాగితాన్ని రీసైకిల్ చేయలేము. మరకలు పోకపోతే తడి చెత్తలో వేయండి.');
        preparationSteps.hi.unshift('महत्वपूर्ण: तेल या खाने से सना हुआ कागज़ रीसाइकिल नहीं हो सकता। अगर यह साफ न हो सके, तो इसे गीले कचरे में डालें।');
      }

      if (recognition.isSpecialCareHazardCandidate && assignedStream !== 'special_care') {
        preparationSteps.en.unshift('Cautionary inspection: AI flagged potential hazard. Verify item is completely free of batteries, toxic liquids, or medical sharps before binning.');
        preparationSteps.te.unshift('జాగ్రత్త తనిఖీ: చెత్త డబ్బాలో వేసే ముందు బ్యాటరీలు, రసాయనాలు లేదా సూదులు ఏవీ లేవని నిర్ధారించుకోండి.');
        preparationSteps.hi.unshift('सतर्कता जांच: कूड़ेदान में डालने से पहले जांच लें कि इसमें कोई बैटरी, रसायन या नुकीली वस्तु न हो।');
      }

      const availabilityNotes: Record<'en' | 'te' | 'hi', string> = {
        en:
          assignedStream === 'special_care'
            ? 'No verified domestic hazardous or e-waste collection centre confirmed for this specific address. Do NOT mix with household garbage. Store safely in interim holding.'
            : 'Mandatory source-segregated stream under SWM Rules 2026. Local door-to-door collection schedule depends on your urban local body (ULB).',
        te:
          assignedStream === 'special_care'
            ? 'ఈ ప్రాంతంలో ప్రమాదకర వ్యర్థాల కోసం ధృవీకరించబడిన సేకరణ కేంద్రం ప్రస్తుతం డేటాబేస్‌లో లేదు. ఇంట్లోనే ప్రత్యేక డబ్బాలో భద్రపరచండి.'
            : 'ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 ప్రకారం తప్పనిసరి వేర్పాటు విభాగం. ఇంటింటి సేకరణ మీ స్థానిక మునిసిపాలిటీ షెడ్యూల్‌పై ఆధారపడి ఉంటుంది.',
        hi:
          assignedStream === 'special_care'
            ? 'इस स्थान के लिए हमारे डेटाबेस में कोई सत्यापित संग्रह केंद्र उपलब्ध नहीं है। घर के कचरे में न मिलाएं, सुरक्षित रूप से अलग रखें।'
            : 'ठोस अपशिष्ट प्रबंधन नियम 2026 के तहत अनिवार्य पृथक्करण श्रेणी। घर-घर संग्रह का समय आपकी स्थानीय नगरपालिका के अनुसार होता है।',
      };

      const explanationWhy: Record<'en' | 'te' | 'hi', string> = rec.identity.description || {
        en: `Classified as ${assignedStream.replace('_', ' ').toUpperCase()} under the Solid Waste Management Rules, 2026 based on verified item identity (${rec.identity.canonicalName.en}) and material (${rec.material.primaryMaterial}).`,
        te: `ధృవీకరించబడిన వస్తువు (${rec.identity.canonicalName.en}) మరియు మెటీరియల్ (${rec.material.primaryMaterial}) ఆధారంగా ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 ప్రకారం ${assignedStream}గా వర్గీకరించబడింది.`,
        hi: `सत्यापित वस्तु (${rec.identity.canonicalName.en}) और सामग्री (${rec.material.primaryMaterial}) के आधार पर ठोस अपशिष्ट प्रबंधन नियम, 2026 के तहत वर्गीकृत किया गया।`,
      };

      return {
        status: 'RESOLVED',
        detectedItem: recognition.detectedItem,
        material: recognition.material,
        assignedStream,
        confidenceLevel: recognition.confidenceLevel,
        explanationWhy,
        preparationSteps,
        disposalAction: rec.handling.disposalGuidance,
        itemSpecificPathway: rec.classification.itemSpecificPathway,
        informationSource: rec.provenance.sourceEvidence?.regulatoryCitation ? 'NATIONAL_RULE' : 'LOCAL_AUTHORITY',
        ruleVersion: 'SWM_2026',
        effectiveFrom: '2026-04-01',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: rec.provenance.sourceEvidence?.regulatorySourceTitle || 'Solid Waste Management Rules, 2026',
        sourceUrl: rec.provenance.sourceEvidence?.sourceUrl || 'https://moef.gov.in/',
        availabilityStatus: rec.availability.availabilityStatus,
        availabilityNotes,
        interimHandlingGuidance: assignedStream === 'special_care' ? availabilityNotes : undefined,
        jurisdictionId,
        lastVerifiedAt: rec.provenance.reviewDecision?.reviewedAt || '2026-04-01',
      };
    }

    // Evaluate matching regulatory rule (deterministic keyword fallback)
    const rule = await this.getRegulatoryRule(combinedQuery, jurisdictionId);

    // If no rule matches, do NOT default to dry. Enter UNRESOLVED_ABSTAIN!
    if (!rule) {
      return {
        status: 'UNRESOLVED_ABSTAIN',
        detectedItem: recognition.detectedItem,
        material: recognition.material,
        assignedStream: null, // NEVER DEFAULT TO DRY
        confidenceLevel: 'UNKNOWN_ABSTAIN',
        explanationWhy: {
          en: 'No statutory rule matching this material or item was verified under the SWM Rules 2026 baseline.',
          te: 'ఈ మెటీరియల్‌కు సంబంధించిన నిబంధన ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026లో ధృవీకరించబడలేదు.',
          hi: 'ठोस अपशिष्ट प्रबंधन नियम 2026 के तहत इस सामग्री के लिए कोई नियम सत्यापित नहीं हुआ।',
        },
        preparationSteps: {
          en: ['Keep item separate until classification can be verified.'],
          te: ['వర్గీకరణ ధృవీకరించబడే వరకు వస్తువును విడిగా ఉంచండి.'],
          hi: ['वर्गीकरण की पुष्टि होने तक वस्तु को अलग रखें।'],
        },
        disposalAction: {
          en: 'Do not place in general bins. Consult local municipal sanitation guidelines.',
          te: 'సాధారణ డబ్బాలలో వేయవద్దు. స్థానిక మునిసిపల్ పారిశుద్ధ్య మార్గదర్శకాలను సంప్రదించండి.',
          hi: 'सामान्य कूड़ेदान में न डालें। स्थानीय नगरपालिका स्वच्छता नियमों का संदर्भ लें।',
        },
        informationSource: 'UNKNOWN',
        ruleVersion: 'SWM_2026',
        effectiveFrom: '2026-04-01',
        issuingAuthority: 'Ministry of Environment, Forest and Climate Change (MoEFCC), Government of India',
        sourceTitle: 'Solid Waste Management Rules, 2026',
        sourceUrl: 'https://moef.gov.in/',
        availabilityStatus: 'UNVERIFIED',
        availabilityNotes: {
          en: 'Unverified item. No disposal recommendation available.',
          te: 'ధృవీకరించబడని వస్తువు. చెత్త సిఫార్సు అందుబాటులో లేదు.',
          hi: 'असत्यापित वस्तु। कोई निपटान अनुशंसा उपलब्ध नहीं।',
        },
        jurisdictionId,
        lastVerifiedAt: '2026-04-01',
      };
    }

    // ARCHITECTURAL IMMUTABILITY PRINCIPLE:
    // assignedStream is derived EXCLUSIVELY and DETERMINISTICALLY from rule.stream.
    // isSpecialCareHazardCandidate CAN NEVER INDEPENDENTLY CHANGE assignedStream.
    // Any assignment to special_care originates strictly from rule.stream based on resolved material/item.
    const assignedStream: WasteStreamId = rule.stream;

    const preparationSteps: Record<'en' | 'te' | 'hi', string[]> = {
      en: [...rule.preparationInstructions.en],
      te: [...rule.preparationInstructions.te],
      hi: [...rule.preparationInstructions.hi],
    };

    // ITEM-SPECIFIC PREPARATION REFINEMENT (Dry Waste):
    // Differentiate durable reusable metal/glass items from flexible packaging and boxes.
    if (assignedStream === 'dry') {
      const isMetalMaterial =
        combinedQuery.includes('metal') ||
        combinedQuery.includes('steel') ||
        combinedQuery.includes('aluminium') ||
        combinedQuery.includes('copper') ||
        combinedQuery.includes('iron') ||
        recognition.material.includes('metal') ||
        recognition.material.includes('steel') ||
        recognition.material.includes('aluminium');

      const isDurableMetalBottleOrUtensil =
        isMetalMaterial &&
        (combinedQuery.includes('water bottle') ||
          combinedQuery.includes('flask') ||
          combinedQuery.includes('thermos') ||
          combinedQuery.includes('bottle') ||
          combinedQuery.includes('tumbler') ||
          combinedQuery.includes('utensil') ||
          combinedQuery.includes('container') ||
          combinedQuery.includes('tiffin') ||
          combinedQuery.includes('pan') ||
          combinedQuery.includes('pot') ||
          combinedQuery.includes('kettle') ||
          combinedQuery.includes('cutlery') ||
          combinedQuery.includes('plate'));

      const isMetalCanOrTin =
        isMetalMaterial &&
        (combinedQuery.includes('can') || combinedQuery.includes('tin')) &&
        !isDurableMetalBottleOrUtensil;

      if (isDurableMetalBottleOrUtensil) {
        preparationSteps.en = [
          'Empty any remaining water or liquid completely.',
          'Rinse with clean water and allow inside to air dry.',
          'Place clean and dry in the dry waste container for metal recycling.',
        ];
        preparationSteps.te = [
          'మిగిలిన నీరు లేదా ద్రవాన్ని పూర్తిగా ఖాళీ చేయండి.',
          'శుభ్రమైన నీటితో కడిగి ఆరబెట్టండి.',
          'లోహ రీసైక్లింగ్ కోసం పొడి చెత్త డబ్బాలో వేయండి.',
        ];
        preparationSteps.hi = [
          'बोतल या बर्तन से बचा हुआ पानी या तरल पूरी तरह खाली करें।',
          'साफ पानी से धोकर अंदर से सूखने दें।',
          'धातु पुनर्चक्रण (रीसाइक्लिंग) के लिए सूखे कचरे में रखें।',
        ];
      } else if (isMetalCanOrTin) {
        preparationSteps.en = [
          'Ensure can or tin is completely empty of contents.',
          'Rinse off any liquid, beverage, or food residue and allow to air dry.',
          'Place clean and dry in the dry waste container for metal recycling.',
        ];
        preparationSteps.te = [
          'డబ్బా లేదా టిన్ పూర్తిగా ఖాళీగా ఉందని నిర్ధారించుకోండి.',
          'ద్రవం లేదా ఆహార అవశేషాలు ఉంటే కడిగి ఆరబెట్టండి.',
          'లోహ రీసైక్లింగ్ కోసం పొడి చెత్త డబ్బాలో వేయండి.',
        ];
        preparationSteps.hi = [
          'कैन या टिन से सारी सामग्री पूरी तरह खाली करें।',
          'पेय या भोजन के अवशेषों को धोकर सुखा लें।',
          'धातु पुनर्चक्रण के लिए सूखे कचरे के डिब्बे में डालें।',
        ];
      }
    }

    // ITEM-SPECIFIC PREPARATION REFINEMENT (Containers with clarified liquids):
    const isOilContainer =
      (combinedQuery.includes('cooking oil') ||
        combinedQuery.includes('oil bottle') ||
        recognition.material === 'liquid_oil_container') &&
      !combinedQuery.includes('motor oil') &&
      !combinedQuery.includes('lubricant');

    const isWaterContainer =
      (combinedQuery.includes('water bottle') ||
        combinedQuery.includes('water container') ||
        recognition.material === 'liquid_water_container') &&
      !combinedQuery.includes('metal') &&
      !combinedQuery.includes('steel');

    if (assignedStream === 'dry' && isOilContainer) {
      preparationSteps.en = [
        'Pour remaining cooking oil into compost or a dedicated grease collector. NEVER pour cooking oil down sinks, toilets, or drains.',
        'Wipe residual grease from bottle interior with paper scrap or rinse with warm soapy water and air dry.',
        'Deposit empty, clean bottle or jar into the Dry Waste container for recycling.',
      ];
      preparationSteps.te = [
        'మిగిలిన వంట నూనెను కంపోస్ట్‌లో వేయండి. నూనెను సింక్‌లు లేదా డ్రైనేజీలలో ఎప్పుడూ పోయవద్దు.',
        'సీసా లోపల ఉన్న నూనెను కాగితంతో తుడవండి లేదా గోరువెచ్చని నీటితో కడిగి ఆరబెట్టండి.',
        'ఖాళీ మరియు శుభ్రమైన సీసాను పొడి చెత్త డబ్బాలో వేయండి.',
      ];
      preparationSteps.hi = [
        'बचे हुए खाने के तेल को कंपोस्ट या अलग डिब्बे में डालें। तेल कभी भी सिंक या नाली में न बहाएं।',
        'बोतल के अंदर के तेल को कागज से पोंछ लें या गुनगुने साबुन के पानी से धोकर सुखा लें।',
        'खाली और साफ बोतल को सूखे कचरे के डिब्बे में डालें।',
      ];
    } else if (assignedStream === 'dry' && isWaterContainer) {
      preparationSteps.en = [
        'Empty any remaining water or clear beverage completely.',
        'Rinse and allow the bottle to air dry.',
        'Place clean and dry in the dry waste container for recycling.',
      ];
      preparationSteps.te = [
        'మిగిలిన నీటిని పూర్తిగా ఖాళీ చేయండి.',
        'కడిగి సీసాను ఆరబెట్టండి.',
        'రీసైక్లింగ్ కోసం పొడి చెత్త డబ్బాలో వేయండి.',
      ];
      preparationSteps.hi = [
        'बोतल से बचा हुआ पानी पूरी तरह खाली करें।',
        'धोकर बोतल को सूखने दें।',
        'रीसाइक्लिंग के लिए सूखे कचरे के डिब्बे में डालें।',
      ];
    }

    // If AI flagged a potential hazard candidate on an item whose statutory rule is NOT special_care,
    // it can ONLY add a caution/inspection requirement to preparationSteps. It NEVER alters assignedStream.
    if (recognition.isSpecialCareHazardCandidate && assignedStream !== 'special_care') {
      preparationSteps.en.unshift('Cautionary inspection: AI flagged potential hazard. Verify item is completely free of batteries, toxic liquids, or medical sharps before binning.');
      preparationSteps.te.unshift('జాగ్రత్త తనిఖీ: చెత్త డబ్బాలో వేసే ముందు బ్యాటరీలు, రసాయనాలు లేదా సూదులు ఏవీ లేవని నిర్ధారించుకోండి.');
      preparationSteps.hi.unshift('सतर्कता जांच: कूड़ेदान में डालने से पहले जांच लें कि इसमें कोई बैटरी, रसायन या नुकीली वस्तु न हो।');
    }

    // Specific SWM 2026 worker safety rule: broken glass in dry recycling must be wrapped puncture-resistant
    if (recognition.condition === 'broken' && (combinedQuery.includes('glass') || recognition.material.includes('glass'))) {
      preparationSteps.en.unshift('CRITICAL WORKER SAFETY: Wrap broken glass shards securely in thick cardboard or multiple layers of newspaper and mark as SHARP before placing in dry bin to prevent cuts to sanitation workers.');
      preparationSteps.te.unshift('ముఖ్య భద్రత: పారిశుద్ధ్య కార్మికులకు గాయాలు కాకుండా పగిలిన గాజు ముక్కలను మందపాటి పేపర్‌లో లేదా కార్టన్ బాక్స్‌లో చుట్టి మాత్రమే డబ్బాలో వేయండి.');
      preparationSteps.hi.unshift('कर्मचारी सुरक्षा: सफाई कर्मचारियों को कटने से बचाने के लिए टूटे हुए कांच को मोटे गत्ते या अखबार में अच्छी तरह लपेटकर ही सूखे डिब्बे में डालें।');
    }

    // Specific SWM 2026 condition rule: greasy food-contaminated paper cannot be recycled mechanically
    if (recognition.condition === 'food_soiled' && assignedStream === 'dry' && (combinedQuery.includes('paper') || recognition.material.includes('paper'))) {
      preparationSteps.en.unshift('Important: Food-soiled/oily paper cannot be mechanically recycled. If grease cannot be rinsed, deposit in wet waste for composting.');
      preparationSteps.te.unshift('ముఖ్య గమనిక: నూనె లేదా ఆహారంతో తడిసిన కాగితాన్ని రీసైకిల్ చేయలేము. మరకలు పోకపోతే తడి చెత్తలో వేయండి.');
      preparationSteps.hi.unshift('महत्वपूर्ण: तेल या खाने से सना हुआ कागज़ रीसाइकिल नहीं हो सकता। अगर यह साफ न हो सके, तो इसे गीले कचरे में डालें।');
    }

    // Availability Determination (Strict separation between RULE_SUPPORTED and LOCAL_SERVICE_VERIFIED)
    const availabilityStatus: DisposalAvailabilityStatus =
      assignedStream === 'special_care' ? 'UNVERIFIED' : 'RULE_SUPPORTED';

    const availabilityNotes: Record<'en' | 'te' | 'hi', string> = {
      en:
        assignedStream === 'special_care'
          ? 'No verified domestic hazardous or e-waste collection centre confirmed for this specific address. Do NOT mix with household garbage. Store safely in interim holding.'
          : 'Mandatory source-segregated stream under SWM Rules 2026. Local door-to-door collection schedule depends on your urban local body (ULB).',
      te:
        assignedStream === 'special_care'
          ? 'ఈ ప్రాంతంలో ప్రమాదకర వ్యర్థాల కోసం ధృవీకరించబడిన సేకరణ కేంద్రం ప్రస్తుతం డేటాబేస్‌లో లేదు. ఇంట్లోనే ప్రత్యేక డబ్బాలో భద్రపరచండి.'
          : 'ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 ప్రకారం తప్పనిసరి వేర్పాటు విభాగం. ఇంటింటి సేకరణ మీ స్థానిక మునిసిపాలిటీ షెడ్యూల్‌పై ఆధారపడి ఉంటుంది.',
      hi:
        assignedStream === 'special_care'
          ? 'इस स्थान के लिए हमारे डेटाबेस में कोई सत्यापित संग्रह केंद्र उपलब्ध नहीं है। घर के कचरे में न मिलाएं, सुरक्षित रूप से अलग रखें।'
          : 'ठोस अपशिष्ट प्रबंधन नियम 2026 के तहत अनिवार्य पृथक्करण श्रेणी। घर-घर संग्रह का समय आपकी स्थानीय नगरपालिका के अनुसार होता है।',
    };

    const explanationWhy: Record<'en' | 'te' | 'hi', string> = {
      en: `Classified as ${assignedStream.replace('_', ' ').toUpperCase()} under the Solid Waste Management Rules, 2026 based on observed material (${recognition.material}) and condition (${recognition.condition}).`,
      te: `గమనించిన మెటీరియల్ (${recognition.material}) మరియు స్థితి (${recognition.condition}) ఆధారంగా ఘన వ్యర్థాల నిర్వహణ నిబంధనలు 2026 ప్రకారం ${assignedStream}గా వర్గీకరించబడింది.`,
      hi: `पहचानी गई सामग्री (${recognition.material}) और स्थिति (${recognition.condition}) के आधार पर ठोस अपशिष्ट प्रबंधन नियम, 2026 के तहत वर्गीकृत किया गया।`,
    };

    return {
      status: 'RESOLVED',
      detectedItem: recognition.detectedItem,
      material: recognition.material,
      assignedStream,
      confidenceLevel: recognition.confidenceLevel,
      explanationWhy,
      preparationSteps,
      disposalAction: rule.disposalInstruction,
      itemSpecificPathway: rule.itemSpecificPathway,
      informationSource: rule.source,
      ruleVersion: 'SWM_2026',
      effectiveFrom: rule.effectiveFrom,
      issuingAuthority: rule.issuingAuthority,
      sourceTitle: rule.sourceTitle,
      sourceUrl: rule.sourceUrl,
      availabilityStatus,
      availabilityNotes,
      interimHandlingGuidance: rule.interimGuidance,
      jurisdictionId,
      lastVerifiedAt: rule.lastVerifiedAt,
    };
  }
}

export const rulesEngine = new RulesEngine();
