import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { embeddings, items, matches, users, verificationSessions, watchlistAlerts } from './schema.ts';
import { buildDeterministicEmbedding } from '../agents/matchingLogic.ts';

async function ensureSeedPersonProfiles() {
  await db
    .update(users)
    .set({
      campusId: 'NB-2026-4418',
      department: 'M.S. Computer Science · Alder Fellow',
      phone: '+1 (510) 555-0148',
      bio: 'Graduate researcher splitting hours between Alder Library 2F and Innovation Pavilion labs.',
      avatarColor: '#1d4ed8',
      preferredHandoff: 'smart_locker',
      verifiedPerson: true,
      recoveriesCount: 3,
    })
    .where(eq(users.uid, 'seed-claimant-maya'));

  await db
    .update(users)
    .set({
      campusId: 'NB-2026-7821',
      department: 'B.S. Mechanical Engineering',
      phone: '+1 (510) 555-0192',
      bio: 'Robotics club lead and frequent Engineering Quad volunteer finder.',
      avatarColor: '#0f766e',
      preferredHandoff: 'smart_locker',
      verifiedPerson: true,
      recoveriesCount: 5,
    })
    .where(eq(users.uid, 'seed-finder-liam'));

  await db
    .update(users)
    .set({
      campusId: 'NB-SEC-0001',
      department: 'Campus Safety & Central Custody',
      phone: '+1 (510) 555-0911',
      bio: '24/7 verified campus dispatchers overseeing Smart Locker Banks A–C and high-value custody.',
      avatarColor: '#334155',
      preferredHandoff: 'security_desk',
      verifiedPerson: true,
      recoveriesCount: 142,
    })
    .where(eq(users.uid, 'seed-security-desk'));
}

export async function ensureSeedData() {
  const [{ value: itemCount }] = await db.select({ value: count() }).from(items);
  if (Number(itemCount) > 0) {
    await ensureSeedPersonProfiles();
    const [{ value: alertCount }] = await db.select({ value: count() }).from(watchlistAlerts);
    if (Number(alertCount) === 0) {
      const [maya] = await db.select().from(users).where(eq(users.uid, 'seed-claimant-maya')).limit(1);
      if (maya) {
        await db.insert(watchlistAlerts).values([
          {
            userId: maya.id,
            zoneId: 'alder-library',
            label: 'Alder Library · Electronics Watch',
            notifyLiveLocation: true,
          },
          {
            userId: maya.id,
            zoneId: 'innovation-pavilion',
            label: 'Innovation Pavilion · Laptop Recovery Alert',
            notifyLiveLocation: true,
          },
        ]);
      }
    }
    return;
  }

  const seededUsers = await db
    .insert(users)
    .values([
      {
        uid: 'seed-claimant-maya',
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
      },
      {
        uid: 'seed-finder-liam',
        email: 'liam.okafor@northbridge.edu',
        displayName: 'Liam Okafor',
        role: 'member',
        campusId: 'NB-2026-7821',
        department: 'B.S. Mechanical Engineering',
        phone: '+1 (510) 555-0192',
        bio: 'Robotics club lead and frequent Engineering Quad volunteer finder.',
        avatarColor: '#0f766e',
        preferredHandoff: 'smart_locker',
        verifiedPerson: true,
        recoveriesCount: 5,
      },
      {
        uid: 'seed-security-desk',
        email: 'dispatch@northbridge.edu',
        displayName: 'Campus Security Dispatch',
        role: 'security_admin',
        campusId: 'NB-SEC-0001',
        department: 'Campus Safety & Central Custody',
        phone: '+1 (510) 555-0911',
        bio: '24/7 verified campus dispatchers overseeing Smart Locker Banks A–C and high-value custody.',
        avatarColor: '#334155',
        preferredHandoff: 'security_desk',
        verifiedPerson: true,
        recoveriesCount: 142,
      },
    ])
    .returning();

  const maya = seededUsers[0];
  const liam = seededUsers[1];
  const dispatch = seededUsers[2];

  await db.insert(watchlistAlerts).values([
    {
      userId: maya.id,
      zoneId: 'alder-library',
      label: 'Alder Library · Electronics Watch',
      notifyLiveLocation: true,
    },
    {
      userId: maya.id,
      zoneId: 'innovation-pavilion',
      label: 'Innovation Pavilion · Laptop Recovery Alert',
      notifyLiveLocation: true,
    },
  ]);

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000);

  const insertedItems = await db
    .insert(items)
    .values([
      {
        caseCode: 'LF-4012',
        userId: maya.id,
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
        serialNumber: 'SN-XM5-88241',
        condition: 'Good · Minor wear',
        estimatedValueUsd: 349,
        highValue: true,
        aiTags: ['Sony WH-1000XM5', 'Over-ear Audio', 'Matte Black', 'USB-C'],
        hiddenDetails: [],
        imageUrl: '/src/assets/images/lost_headphones_sony_1796748384733.jpg',
        locationZone: 'alder-library',
        locationName: 'Alder Commons Library · 2F Reading Room',
        latitude: 37.8719,
        longitude: -122.2595,
        occurredAt: hoursAgo(9),
      },
      {
        caseCode: 'FD-9104',
        userId: liam.id,
        type: 'found',
        status: 'matched',
        title: 'Matte Black Over-Ear Wireless Headphones',
        description:
          'Turned in from the second-floor reading tables at Alder Library. Matte black finish with soft leather earpads.',
        category: 'Electronics',
        brand: 'Sony',
        primaryColor: 'Midnight Black',
        secondaryColor: 'Teal Accent',
        distinguishingMarks: 'Small geometric sticker tucked inside right hinge',
        serialNumber: 'SN-XM5-88241',
        condition: 'Good · Minor headband scuff',
        estimatedValueUsd: 349,
        highValue: true,
        aiTags: ['Sony WH-1000XM5', 'Over-ear Audio', 'Matte Black', 'Leather Earpads'],
        hiddenDetails: [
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
        imageUrl: '/src/assets/images/found_headphones_sony_1796748384768.jpg',
        locationZone: 'alder-library',
        locationName: 'Alder Commons Library · 2F Reading Room',
        latitude: 37.87195,
        longitude: -122.25942,
        occurredAt: hoursAgo(6),
      },
      {
        caseCode: 'FD-9188',
        userId: dispatch.id,
        type: 'found',
        status: 'matched',
        title: 'Quilted Navy Sleeve & Silver MacBook Pro',
        description:
          'Found unattended on a charging bench near Innovation Pavilion atrium entrance. Logged at Central Security.',
        category: 'Computing',
        brand: 'Apple',
        primaryColor: 'Navy Blue',
        secondaryColor: 'Silver',
        distinguishingMarks: 'Custom braided zipper pull on sleeve',
        serialNumber: 'C02YM4K8JGH5',
        condition: 'Excellent',
        estimatedValueUsd: 1899,
        highValue: true,
        aiTags: ['MacBook Pro', 'Quilted Sleeve', 'Navy Blue', '14-inch Laptop'],
        hiddenDetails: [
          {
            id: 'hd-mac-1',
            label: 'Zipper pull paracord',
            answer: 'Crimson red braided paracord zipper pull',
            questionPrompt:
              'The quilted navy sleeve has a custom paracord pull attached to the zipper. What color is the paracord?',
          },
          {
            id: 'hd-mac-2',
            label: 'Evidence tag / lock screen',
            answer: 'Silver aluminum MacBook with clean lid and leather corner tabs on the navy sleeve',
            questionPrompt:
              'Describe the material and color of the two small stitched tabs on the front of the quilted sleeve.',
          },
        ],
        imageUrl: '/src/assets/images/found_laptop_sleeve_1796748386321.jpg',
        locationZone: 'innovation-pavilion',
        locationName: 'Innovation Pavilion · Main Atrium',
        latitude: 37.8726,
        longitude: -122.2578,
        occurredAt: hoursAgo(4),
      },
      {
        caseCode: 'LF-4041',
        userId: maya.id,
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
        serialNumber: 'C02YM4K8JGH5',
        condition: 'Excellent',
        estimatedValueUsd: 1899,
        highValue: true,
        aiTags: ['MacBook Pro', 'Quilted Sleeve', 'Navy Blue', 'Silver Aluminum'],
        hiddenDetails: [],
        imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
        locationZone: 'innovation-pavilion',
        locationName: 'Innovation Pavilion · Main Atrium',
        latitude: 37.87255,
        longitude: -122.25785,
        occurredAt: hoursAgo(5),
      },
      {
        caseCode: 'LF-4059',
        userId: liam.id,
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
        hiddenDetails: [],
        imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
        locationZone: 'engineering-quad',
        locationName: 'Engineering Quad · North Courtyard',
        latitude: 37.8732,
        longitude: -122.2589,
        occurredAt: hoursAgo(14),
      },
      {
        caseCode: 'FD-9201',
        userId: dispatch.id,
        type: 'found',
        status: 'disputed',
        title: 'Fujifilm X-T30 Silver Mirrorless Camera',
        description:
          'Turned in after the evening showcase at Founders Fieldhouse concourse. Compact silver/black body with leather strap.',
        category: 'Photography',
        brand: 'Fujifilm',
        primaryColor: 'Silver',
        secondaryColor: 'Black',
        distinguishingMarks: 'Braided tan leather wrist strap with embossed medallion',
        serialNumber: 'FJ-930124-XT',
        condition: 'Near Mint',
        estimatedValueUsd: 1190,
        highValue: true,
        aiTags: ['Fujifilm X-T30', 'Mirrorless Camera', 'Braided Strap', 'High Value'],
        hiddenDetails: [
          {
            id: 'hd-fuji-1',
            label: 'Strap engraving',
            answer: 'Woven tan leather wrist strap stamped CRAFTED on the round leather rivet patch',
            questionPrompt:
              'What word is embossed on the circular leather medallion of the braided wrist strap?',
          },
          {
            id: 'hd-fuji-2',
            label: 'Mounted lens',
            answer: 'Fujifilm XF 18-55mm or 23mm black prime lens with capped front element',
            questionPrompt:
              'Which lens model/aperture range was mounted on the camera body when it was lost?',
          },
        ],
        imageUrl: '/src/assets/images/found_camera_fujifilm_1796748386356.jpg',
        locationZone: 'fieldhouse-arena',
        locationName: 'Founders Fieldhouse · Event Concourse',
        latitude: 37.8708,
        longitude: -122.2564,
        occurredAt: hoursAgo(18),
      },
      {
        caseCode: 'LF-3990',
        userId: maya.id,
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
        hiddenDetails: [],
        imageUrl: '/src/assets/images/found_camera_fujifilm_1796748386356.jpg',
        locationZone: 'fieldhouse-arena',
        locationName: 'Founders Fieldhouse · Event Concourse',
        latitude: 37.87085,
        longitude: -122.25645,
        occurredAt: hoursAgo(20),
      },
    ])
    .returning();

  // Build deterministic 768-d embeddings so pgvector searches work immediately
  for (const item of insertedItems) {
    const summary = `${item.title} ${item.category} ${item.brand} ${item.primaryColor} ${item.secondaryColor} ${item.aiTags.join(' ')} ${item.description}`;
    await db.insert(embeddings).values({
      itemId: item.id,
      model: 'gemini-embedding-2',
      embedding: buildDeterministicEmbedding(summary, 768),
      summaryText: summary,
    });
  }

  const lostSony = insertedItems[0];
  const foundSony = insertedItems[1];
  const foundMac = insertedItems[2];
  const lostMac = insertedItems[3];
  const foundFuji = insertedItems[5];
  const lostFuji = insertedItems[6];

  const insertedMatches = await db
    .insert(matches)
    .values([
      {
        lostItemId: lostSony.id,
        foundItemId: foundSony.id,
        confidenceScore: 94,
        visualSimilarity: 93,
        spatialScore: 98,
        temporalScore: 95,
        reasoning:
          '93% visual-semantic match on matte black Sony WH-1000XM5 earcup geometry and headband wear; located 7m from reported reading desk 3.0 hours after loss.',
        status: 'pending',
      },
      {
        lostItemId: lostMac.id,
        foundItemId: foundMac.id,
        confidenceScore: 89,
        visualSimilarity: 86,
        spatialScore: 98,
        temporalScore: 98,
        reasoning:
          '86% semantic alignment (14-inch Silver MacBook Pro + quilted navy sleeve); recovered at Innovation Pavilion Atrium 1.0 hour after keynote exit.',
        status: 'pending',
      },
      {
        lostItemId: lostFuji.id,
        foundItemId: foundFuji.id,
        confidenceScore: 84,
        visualSimilarity: 82,
        spatialScore: 97,
        temporalScore: 96,
        reasoning:
          '82% multimodal match on silver Fujifilm X-series body and braided tan leather strap; found 6m from reported Fieldhouse exit 2.0 hours later.',
        status: 'disputed',
      },
    ])
    .returning();

  // Seed one disputed verification session for the Security Desk Portal queue
  await db.insert(verificationSessions).values({
    matchId: insertedMatches[2].id,
    claimantUserId: maya.id,
    status: 'escalated',
    questions: [
      {
        id: 'hd-fuji-1',
        question:
          'What word is embossed on the circular leather medallion of the braided wrist strap?',
        targetDetailLabel: 'Strap engraving',
      },
      {
        id: 'hd-fuji-2',
        question: 'Which lens model/aperture range was mounted on the camera body when it was lost?',
        targetDetailLabel: 'Mounted lens',
      },
    ],
    messages: [
      {
        id: 'seed-m1',
        role: 'agent',
        text: 'Question 1 of 2: What word is embossed on the circular leather medallion of the braided wrist strap?',
        timestamp: hoursAgo(3).toISOString(),
        questionId: 'hd-fuji-1',
      },
      {
        id: 'seed-m2',
        role: 'claimant',
        text: 'I think it has a small Peak Design logo or maybe blank leather.',
        timestamp: hoursAgo(2.9).toISOString(),
        questionId: 'hd-fuji-1',
      },
      {
        id: 'seed-m3',
        role: 'agent',
        text: 'Verification score (42%) did not meet the automated release threshold. Escalated to Campus Security Desk for ID and serial verification.',
        timestamp: hoursAgo(2.8).toISOString(),
        evaluation: {
          passed: false,
          score: 42,
          feedback: 'Medallion stamp description did not match evidence.',
        },
      },
    ],
    currentQuestionIndex: 2,
    score: 42,
    handoffType: 'security_desk',
    handoffLocation: 'Fieldhouse North Gate Security Desk',
    disputeNote:
      'High-value item ($1,190). Claimant uncertain about strap medallion embossing ("CRAFTED"); requires serial number check at Security Desk.',
  });
}
