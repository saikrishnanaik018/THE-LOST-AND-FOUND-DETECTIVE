import type { VisionIntakeResult } from '../agents/geminiService';
import {
  buildBlindQuestionsFromHiddenDetails,
  evaluateAnswerFallback,
  generateHandoffCode,
} from '../agents/verificationLogic';
import { CAMPUS_ZONES, findNearestZone } from './campusZones';
import type {
  ActiveVerificationSession,
  DetectiveItem,
  DetectiveMatch,
  FeedPayload,
} from '../types';

const DEMO_HIDDEN_ANSWERS: Readonly<Record<string, { id: string; label: string; answer: string; questionPrompt: string }[]>> = {
  'FD-9104': [
    {
      id: 'hd-sony-1',
      label: 'Inner hinge sticker',
      answer: 'Teal geometric mountain triangle sticker inside the right earcup hinge',
      questionPrompt:
        'There is a small custom decal tucked inside one of the folding earcup hinges. Which side is it on and what design/color is it?',
    },
    {
      id: 'hd-sony-2',
      label: 'Study table context',
      answer: 'Spiral notebook and architecture or history books on the wooden desk',
      questionPrompt:
        'What personal study materials were left near or beside the headphones before you stepped away?',
    },
  ],
  'FD-9188': [
    {
      id: 'hd-mac-1',
      label: 'Zipper pull paracord',
      answer: 'Crimson red braided paracord zipper pull',
      questionPrompt:
        'The quilted navy sleeve has a custom paracord pull attached to the zipper. What color is the paracord?',
    },
    {
      id: 'hd-mac-2',
      label: 'Sleeve stitching tabs',
      answer: 'Brown stitched leather corner tabs on the navy sleeve',
      questionPrompt:
        'Describe the material and color of the two small stitched tabs on the front of the quilted sleeve.',
    },
  ],
  'FD-9201': [
    {
      id: 'hd-fuji-1',
      label: 'Strap embossing',
      answer: 'CRAFTED stamped on the round leather medallion',
      questionPrompt:
        'What word is embossed on the circular leather medallion of the braided wrist strap?',
    },
    {
      id: 'hd-fuji-2',
      label: 'Mounted lens',
      answer: 'Fujifilm XF 18-55mm or 23mm black prime lens',
      questionPrompt:
        'Which lens model/aperture range was mounted on the camera body when it was lost?',
    },
  ],
};

/**
 * Provides the public showcase catalog and verification baseline when the app runs
 * on a static host where `/api/feed` is absent.
 */
export function buildClientFallbackFeed(): FeedPayload {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const mayaReporter = {
    displayName: 'Maya Lin',
    department: 'M.S. Computer Science',
    maskedCampusId: 'NB-••418',
    avatarColor: '#1d4ed8',
    verifiedPerson: true,
    recoveriesCount: 3,
    role: 'member' as const,
  };

  const liamReporter = {
    displayName: 'Liam Okafor',
    department: 'B.S. Mechanical Engineering',
    maskedCampusId: 'NB-••821',
    avatarColor: '#0f766e',
    verifiedPerson: true,
    recoveriesCount: 5,
    role: 'member' as const,
  };

  const dispatchReporter = {
    displayName: 'Campus Security Dispatch',
    department: 'Campus Safety & Central Custody',
    maskedCampusId: 'NB-••001',
    avatarColor: '#334155',
    verifiedPerson: true,
    recoveriesCount: 142,
    role: 'security_admin' as const,
  };

  const items: DetectiveItem[] = [
    {
      id: 1,
      caseCode: 'LF-4012',
      userId: 1,
      type: 'lost',
      status: 'matched',
      title: 'Sony WH-1000XM5 Wireless Headphones',
      description:
        'Left matte midnight-black over-ear headphones on an oak study table near the west windows in Alder Library 2F Reading Room.',
      category: 'Electronics',
      brand: 'Sony',
      primaryColor: 'Midnight Black',
      secondaryColor: 'Brushed Charcoal',
      distinguishingMarks: 'Light scuffing along outer headband arch',
      serialNumber: 'SN-••241',
      condition: 'Good · Minor wear',
      estimatedValueUsd: 349,
      highValue: true,
      aiTags: ['Sony WH-1000XM5', 'Over-ear Audio', 'Matte Black', 'USB-C'],
      imageUrl: '/src/assets/images/lost_headphones_sony_1796748384733.jpg',
      photoLocked: false,
      locationZone: 'alder-library',
      locationName: 'Alder Commons Library · 2F Reading Room',
      latitude: 37.8719,
      longitude: -122.2595,
      occurredAt: hoursAgo(9),
      createdAt: hoursAgo(9),
      reporter: mayaReporter,
    },
    {
      id: 2,
      caseCode: 'FD-9104',
      userId: 2,
      type: 'found',
      status: 'matched',
      title: 'Matte Black Over-Ear Wireless Headphones',
      description:
        'Turned in from the second-floor reading tables at Alder Library. Matte black finish with soft leather earpads.',
      category: 'Electronics',
      brand: 'Sony',
      primaryColor: 'Midnight Black',
      secondaryColor: 'Teal Accent',
      distinguishingMarks: 'Protected until blind verification',
      serialNumber: 'SEALED-UNTIL-VERIFIED',
      condition: 'Good · Minor headband scuff',
      estimatedValueUsd: 349,
      highValue: true,
      aiTags: ['Sony WH-1000XM5', 'Over-ear Audio', 'Matte Black', 'Leather Earpads'],
      imageUrl: '',
      photoLocked: true,
      locationZone: 'alder-library',
      locationName: 'Alder Commons Library · 2F Reading Room',
      latitude: 37.87195,
      longitude: -122.25942,
      occurredAt: hoursAgo(6),
      createdAt: hoursAgo(6),
      reporter: liamReporter,
    },
    {
      id: 3,
      caseCode: 'FD-9188',
      userId: 3,
      type: 'found',
      status: 'matched',
      title: 'Quilted Navy Sleeve & Silver MacBook Pro',
      description:
        'Found unattended on a charging bench near Innovation Pavilion atrium entrance. Logged at Central Security.',
      category: 'Computing',
      brand: 'Apple',
      primaryColor: 'Navy Blue',
      secondaryColor: 'Silver',
      distinguishingMarks: 'Protected until blind verification',
      serialNumber: 'SEALED-UNTIL-VERIFIED',
      condition: 'Excellent',
      estimatedValueUsd: 1899,
      highValue: true,
      aiTags: ['MacBook Pro', 'Quilted Sleeve', 'Navy Blue', '14-inch Laptop'],
      imageUrl: '',
      photoLocked: true,
      locationZone: 'innovation-pavilion',
      locationName: 'Innovation Pavilion · Main Atrium',
      latitude: 37.8726,
      longitude: -122.2578,
      occurredAt: hoursAgo(4),
      createdAt: hoursAgo(4),
      reporter: dispatchReporter,
    },
    {
      id: 4,
      caseCode: 'LF-4041',
      userId: 1,
      type: 'lost',
      status: 'matched',
      title: '14" Silver MacBook Pro in Quilted Navy Case',
      description:
        'Misplaced my silver MacBook Pro inside a dark navy quilted zipper sleeve after the afternoon keynote in Innovation Pavilion.',
      category: 'Computing',
      brand: 'Apple',
      primaryColor: 'Navy Blue',
      secondaryColor: 'Silver',
      distinguishingMarks: 'Crimson woven zipper pull',
      serialNumber: 'C02••GH5',
      condition: 'Excellent',
      estimatedValueUsd: 1899,
      highValue: true,
      aiTags: ['MacBook Pro', 'Quilted Sleeve', 'Navy Blue', 'Silver Aluminum'],
      imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
      photoLocked: false,
      locationZone: 'innovation-pavilion',
      locationName: 'Innovation Pavilion · Main Atrium',
      latitude: 37.87255,
      longitude: -122.25785,
      occurredAt: hoursAgo(5),
      createdAt: hoursAgo(5),
      reporter: mayaReporter,
    },
    {
      id: 5,
      caseCode: 'LF-4059',
      userId: 2,
      type: 'lost',
      status: 'scanning',
      title: 'Charcoal Waxed-Canvas Commuter Backpack',
      description:
        'Charcoal gray canvas daypack with brown leather base and brass zippers, left by the concrete bench in Engineering Quad.',
      category: 'Bags & Carry',
      brand: 'Bellroy',
      primaryColor: 'Charcoal Gray',
      secondaryColor: 'Saddle Brown',
      distinguishingMarks: 'Brass D-ring clip on left shoulder strap',
      serialNumber: '',
      condition: 'Good · Patina on leather base',
      estimatedValueUsd: 215,
      highValue: false,
      aiTags: ['Waxed Canvas', 'Backpack', 'Leather Base', 'Brass Hardware'],
      imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
      photoLocked: false,
      locationZone: 'engineering-quad',
      locationName: 'Engineering Quad · North Courtyard',
      latitude: 37.8732,
      longitude: -122.2589,
      occurredAt: hoursAgo(14),
      createdAt: hoursAgo(14),
      reporter: liamReporter,
    },
    {
      id: 6,
      caseCode: 'FD-9201',
      userId: 3,
      type: 'found',
      status: 'disputed',
      title: 'Fujifilm X-T30 Silver Mirrorless Camera',
      description:
        'Turned in after the evening showcase at Founders Fieldhouse concourse. Compact silver/black body with leather strap.',
      category: 'Photography',
      brand: 'Fujifilm',
      primaryColor: 'Silver',
      secondaryColor: 'Black',
      distinguishingMarks: 'Protected until blind verification',
      serialNumber: 'SEALED-UNTIL-VERIFIED',
      condition: 'Near Mint',
      estimatedValueUsd: 1190,
      highValue: true,
      aiTags: ['Fujifilm X-T30', 'Mirrorless Camera', 'Braided Strap', 'High Value'],
      imageUrl: '',
      photoLocked: true,
      locationZone: 'fieldhouse-arena',
      locationName: 'Founders Fieldhouse · Event Concourse',
      latitude: 37.8708,
      longitude: -122.2564,
      occurredAt: hoursAgo(18),
      createdAt: hoursAgo(18),
      reporter: dispatchReporter,
    },
    {
      id: 7,
      caseCode: 'LF-3990',
      userId: 1,
      type: 'lost',
      status: 'disputed',
      title: 'Fujifilm Retro Silver Camera & Leather Strap',
      description:
        'Misplaced compact silver Fujifilm camera near the Fieldhouse concourse exit after the awards ceremony.',
      category: 'Photography',
      brand: 'Fujifilm',
      primaryColor: 'Silver',
      secondaryColor: 'Black',
      distinguishingMarks: 'Braided tan wrist strap',
      serialNumber: '',
      condition: 'Near Mint',
      estimatedValueUsd: 1190,
      highValue: true,
      aiTags: ['Fujifilm', 'Silver Camera', 'Wrist Strap', 'Event Concourse'],
      imageUrl: '/src/assets/images/found_camera_fujifilm_1796748386356.jpg',
      photoLocked: false,
      locationZone: 'fieldhouse-arena',
      locationName: 'Founders Fieldhouse · Event Concourse',
      latitude: 37.87085,
      longitude: -122.25645,
      occurredAt: hoursAgo(20),
      createdAt: hoursAgo(20),
      reporter: mayaReporter,
    },
  ];

  const feedMatches: DetectiveMatch[] = [
    {
      id: 1,
      lostItemId: 1,
      foundItemId: 2,
      confidenceScore: 94,
      visualSimilarity: 93,
      spatialScore: 98,
      temporalScore: 95,
      reasoning:
        '93% visual-semantic match on matte black Sony WH-1000XM5 earcup geometry and headband wear; located 7m from reported reading desk 3.0 hours after loss.',
      status: 'pending',
      createdAt: hoursAgo(5),
    },
    {
      id: 2,
      lostItemId: 4,
      foundItemId: 3,
      confidenceScore: 89,
      visualSimilarity: 86,
      spatialScore: 98,
      temporalScore: 98,
      reasoning:
        '86% semantic alignment (14-inch Silver MacBook Pro + quilted navy sleeve); recovered at Innovation Pavilion Atrium 1.0 hour after keynote exit.',
      status: 'pending',
      createdAt: hoursAgo(4),
    },
    {
      id: 3,
      lostItemId: 7,
      foundItemId: 6,
      confidenceScore: 84,
      visualSimilarity: 82,
      spatialScore: 97,
      temporalScore: 96,
      reasoning:
        '82% multimodal match on silver Fujifilm X-series body and braided tan leather strap; found 6m from reported Fieldhouse exit 2.0 hours later.',
      status: 'disputed',
      createdAt: hoursAgo(12),
    },
  ];

  return {
    items,
    matches: feedMatches,
    sessions: [],
    disputes: [
      {
        id: 1,
        matchId: 3,
        status: 'escalated',
        score: 42,
        handoffLocation: 'Fieldhouse North Gate Security Desk',
        disputeNote:
          'High-value item ($1,190). Claimant uncertain about strap medallion embossing ("CRAFTED"); requires serial number check at Security Desk.',
        messages: [],
        createdAt: hoursAgo(3),
        foundItemTitle: 'Fujifilm X-T30 Silver Mirrorless Camera',
        foundCaseCode: 'FD-9201',
        lostCaseCode: 'LF-3990',
        estimatedValueUsd: 1190,
      },
    ],
    highValueItems: items.filter((i) => i.highValue),
    analytics: {
      totalCases: items.length,
      activeScanning: 1,
      highConfidenceMatches: feedMatches.length,
      recoveredItems: 0,
      avgConfidenceScore: 89,
      disputeCount: 1,
    },
    zones: CAMPUS_ZONES,
    profile: {
      id: 1,
      uid: 'preview-member',
      username: 'maya.lin',
      email: 'maya.lin@northbridge.edu',
      displayName: 'Maya Lin',
      role: 'member',
      campusId: 'NB-2026-4418',
      department: 'M.S. Computer Science · Alder Fellow',
      phone: '+1 (510) 555-0148',
      bio: 'Graduate researcher splitting hours between Alder Library 2F and Innovation Pavilion labs.',
      avatarColor: '#1d4ed8',
      preferredHandoff: 'smart_locker',
      verifiedPerson: true,
      recoveriesCount: 3,
      isPreview: true,
    },
    watchlistAlerts: [
      {
        id: 1,
        zoneId: 'alder-library',
        itemId: null,
        label: 'Alder Library · Electronics Watch',
        notifyLiveLocation: true,
        createdAt: hoursAgo(10),
      },
    ],
  };
}

/**
 * Pure browser-side intake attribute extractor fallback (never pulls heavy server AI SDKs).
 */
export function buildClientVisionFallback(params: {
  type: 'lost' | 'found';
  description: string;
}): VisionIntakeResult {
  const raw = params.description.trim();
  const lower = raw.toLowerCase();

  const brands = ['Sony', 'Apple', 'Bellroy', 'Fujifilm', 'Bose', 'Samsung', 'Canon', 'Nike'];
  const colors = ['Black', 'Midnight Black', 'Navy', 'Silver', 'Charcoal', 'Brown', 'Teal'];

  const brand = brands.find((b) => lower.includes(b.toLowerCase())) || 'Unbranded';
  const primaryColor = colors.find((c) => lower.includes(c.toLowerCase())) || 'Dark';

  let category = 'Personal Belonging';
  let estimatedValueUsd = 85;
  let highValue = false;

  if (/macbook|laptop|notebook/.test(lower)) {
    category = 'Electronics · Laptop';
    estimatedValueUsd = 1400;
    highValue = true;
  } else if (/headphone|earbud|airpod|wh-1000/.test(lower)) {
    category = 'Electronics · Audio';
    estimatedValueUsd = 320;
    highValue = true;
  } else if (/camera|fujifilm|canon/.test(lower)) {
    category = 'Electronics · Camera';
    estimatedValueUsd = 900;
    highValue = true;
  } else if (/backpack|bag|sleeve/.test(lower)) {
    category = 'Bags & Carry';
    estimatedValueUsd = 110;
  }

  const concise = raw.split(/\s+/).filter(Boolean).slice(0, 7).join(' ');
  const title = concise || `${primaryColor} ${brand !== 'Unbranded' ? brand : category}`;

  return {
    title,
    category,
    brand,
    primaryColor,
    secondaryColor: 'None',
    distinguishingMarks: raw.slice(0, 120),
    serialNumber: '',
    condition: 'Good',
    estimatedValueUsd,
    highValue,
    aiTags: [brand !== 'Unbranded' ? brand : category, primaryColor, params.type === 'found' ? 'Sealed Intake' : 'Active Search'],
    hiddenDetails:
      params.type === 'found'
        ? [
            {
              id: 'hd-local-1',
              label: 'Distinguishing mark',
              answer: raw.slice(0, 100),
              questionPrompt:
                'Describe any specific sticker, zipper pull, engraving, or surface wear mark on this item.',
            },
          ]
        : [],
    summaryText: raw || title,
    usedFallback: true,
  };
}

/**
 * Starts a local interactive blind verification session for client preview matches
 * or static deployments where backend verification endpoints are absent.
 */
export function startLocalVerificationSession(params: {
  match: DetectiveMatch;
  foundItem?: DetectiveItem;
}): ActiveVerificationSession {
  const { match, foundItem } = params;
  const zone = foundItem
    ? findNearestZone(foundItem.latitude, foundItem.longitude)
    : CAMPUS_ZONES[0];
  const hiddenDetails =
    (foundItem?.caseCode && DEMO_HIDDEN_ANSWERS[foundItem.caseCode]) ||
    (foundItem?.distinguishingMarks && foundItem.distinguishingMarks !== 'Protected until blind verification'
      ? [
          {
            id: 'hd-local-mark',
            label: 'Distinguishing detail',
            answer: foundItem.distinguishingMarks,
            questionPrompt:
              'Can you describe a distinguishing mark, sticker, or personal detail on this item?',
          },
        ]
      : []);

  const questions = buildBlindQuestionsFromHiddenDetails(
    hiddenDetails,
    foundItem?.category || 'belonging'
  );

  return {
    id: `local-${match.id}-${Date.now()}`,
    isDemo: true,
    matchId: match.id,
    status: 'in_progress',
    score: 0,
    questions,
    messages: [
      {
        id: `lmsg-${Date.now()}-0`,
        role: 'agent',
        text: `I located a ${match.confidenceScore}% confidence candidate near ${
          foundItem?.locationName || zone.name
        }. Evidence photo stays sealed until you answer ${questions.length} ownership questions. Question 1 of ${
          questions.length
        }: ${questions[0].question}`,
        timestamp: new Date().toISOString(),
        questionId: questions[0].id,
      },
    ],
    currentQuestionIndex: 0,
    handoffType: foundItem?.highValue ? 'security_desk' : 'smart_locker',
    handoffLocation: zone.handoffSpot,
    handoffCode: null,
    unlockedImageUrl: null,
  };
}

/**
 * Evaluates a claimant answer against local ground truth and advances the blind verification chat.
 */
export function answerLocalVerificationSession(params: {
  session: ActiveVerificationSession;
  foundItem?: DetectiveItem;
  answerText: string;
}): ActiveVerificationSession {
  const { session, foundItem, answerText } = params;
  if (session.status !== 'in_progress') return session;

  const qIdx = session.currentQuestionIndex;
  const activeQ = session.questions[qIdx];
  const hiddenAnswers =
    (foundItem?.caseCode && DEMO_HIDDEN_ANSWERS[foundItem.caseCode]) || [];
  const detail =
    hiddenAnswers.find((d) => d.id === activeQ?.id) || hiddenAnswers[qIdx];
  const groundTruth =
    detail?.answer ||
    (foundItem?.distinguishingMarks !== 'Protected until blind verification'
      ? foundItem?.distinguishingMarks
      : '') ||
    foundItem?.description ||
    foundItem?.title ||
    '';

  const evalResult = evaluateAnswerFallback(answerText, groundTruth);
  const nextMessages = [
    ...session.messages,
    {
      id: `lmsg-${Date.now()}-u`,
      role: 'claimant' as const,
      text: answerText,
      timestamp: new Date().toISOString(),
      questionId: activeQ?.id,
    },
  ];

  const scores = nextMessages
    .filter((m) => m.evaluation)
    .map((m) => m.evaluation!.score);
  scores.push(evalResult.score);
  const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);

  const nextIdx = qIdx + 1;
  let nextStatus: ActiveVerificationSession['status'] = session.status;
  let handoffCode = session.handoffCode;
  let unlockedImageUrl = session.unlockedImageUrl;
  let replyText = '';

  if (nextIdx < session.questions.length) {
    replyText = `${evalResult.feedback} Question ${nextIdx + 1} of ${session.questions.length}: ${
      session.questions[nextIdx].question
    }`;
  } else if (avgScore >= 65) {
    nextStatus = 'passed';
    handoffCode = generateHandoffCode(session.matchId, 713);
    unlockedImageUrl =
      foundItem?.imageUrl || '/src/assets/images/found_headphones_sony_1796748384768.jpg';
    replyText = `Ownership verified (${avgScore}% corroboration). Your ${
      session.handoffType === 'security_desk' ? 'Security Desk pass' : 'Smart Locker PIN'
    } (${handoffCode}) is ready for pickup at ${session.handoffLocation}.`;
  } else {
    nextStatus = 'escalated';
    replyText = `Verification score (${avgScore}%) fell below the automated threshold. Claim escalated to the Security Desk dispute queue.`;
  }

  return {
    ...session,
    status: nextStatus,
    score: avgScore,
    currentQuestionIndex: Math.min(nextIdx, session.questions.length),
    handoffCode,
    unlockedImageUrl,
    messages: [
      ...nextMessages,
      {
        id: `lmsg-${Date.now()}-a`,
        role: 'agent' as const,
        text: replyText,
        timestamp: new Date().toISOString(),
        questionId: nextIdx < session.questions.length ? session.questions[nextIdx].id : undefined,
        evaluation: evalResult,
      },
    ],
  };
}
