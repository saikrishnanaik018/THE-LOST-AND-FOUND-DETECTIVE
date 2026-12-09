import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  items,
  matches,
  users,
  verificationSessions,
  watchlistAlerts,
  type HiddenDetail,
  type VerificationMessage,
} from './src/db/schema.ts';
import { ensureSeedData } from './src/db/seed.ts';
import {
  findUserByLogin,
  getUserById,
  registerPasswordUser,
  sanitizeUserForClient,
  updateUserProfile,
} from './src/db/users.ts';
import {
  hashPassword,
  isValidUsername,
  normalizeUsername,
  signSessionToken,
  verifyPassword,
} from './src/lib/passwordAuth.ts';
import {
  getSessionSecret,
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  executeIntakeAndMatchingPipeline,
  processVerificationAnswer,
  runAllPendingMatches,
  startVerificationForMatch,
} from './src/agents/pipeline.ts';
import { evaluateClaimantResponse, runVisionIntakeWithFallback } from './src/agents/geminiService.ts';
import {
  buildBlindQuestionsFromHiddenDetails,
  evaluateAnswerFallback,
  generateHandoffCode,
  sanitizeFoundItemForClient,
} from './src/agents/verificationLogic.ts';
import { maskCampusId } from './src/agents/locationLogic.ts';
import { CAMPUS_ZONES, findNearestZone } from './src/data/campusZones.ts';
import { getErrorMessage, validateIntakeSubmission } from './src/services/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let seedPromise: Promise<void> | null = null;
async function ensureSeedOnce() {
  if (!seedPromise) {
    seedPromise = ensureSeedData().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const demoSessions = new Map<
  string,
  {
    id: string;
    matchId: number;
    foundItemId: number;
    lostItemId: number;
    status: 'in_progress' | 'passed' | 'escalated';
    questions: Array<{ id: string; question: string; targetDetailLabel: string }>;
    messages: VerificationMessage[];
    currentQuestionIndex: number;
    score: number;
    handoffType: string;
    handoffLocation: string;
    handoffCode: string | null;
    unlockedImageUrl: string | null;
  }
>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'lost-and-found-detective' });
  });

  // Instagram-style Username & Password Registration
  app.post('/api/auth/register', async (req, res) => {
    try {
      await ensureSeedOnce();
      const { username, password, displayName, email } = req.body as {
        username?: string;
        password?: string;
        displayName?: string;
        email?: string;
      };

      const normalized = normalizeUsername(username || '');
      if (!isValidUsername(normalized)) {
        return res.status(400).json({
          error: 'Username must be 3–30 characters using letters, numbers, dots, or underscores.',
        });
      }
      if (!password || typeof password !== 'string' || password.length < 6) {
        return res.status(400).json({
          error: 'Password must be at least 6 characters long.',
        });
      }

      const passwordHash = hashPassword(password);
      const user = await registerPasswordUser({
        username: normalized,
        passwordHash,
        displayName,
        email,
      });

      const token = signSessionToken(
        {
          sub: user.id,
          uid: user.uid,
          username: user.username || normalized,
          email: user.email,
          name: user.displayName,
          role: (user.role as 'member' | 'security_admin') || 'member',
        },
        getSessionSecret()
      );

      res.status(201).json({
        token,
        user: { ...sanitizeUserForClient(user), isPreview: false },
      });
    } catch (error: unknown) {
      const msg = getErrorMessage(error, 'Registration failed.');
      res.status(msg.includes('taken') ? 409 : 500).json({ error: msg });
    }
  });

  // Instagram-style Username & Password Login
  app.post('/api/auth/login', async (req, res) => {
    try {
      await ensureSeedOnce();
      const { username, password } = req.body as { username?: string; password?: string };
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
      }

      const user = await findUserByLogin(username);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Incorrect username or password.' });
      }

      const token = signSessionToken(
        {
          sub: user.id,
          uid: user.uid,
          username: user.username || user.uid,
          email: user.email,
          name: user.displayName,
          role: (user.role as 'member' | 'security_admin') || 'member',
        },
        getSessionSecret()
      );

      res.json({
        token,
        user: { ...sanitizeUserForClient(user), isPreview: false },
      });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Login failed.') });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getUserById(req.user!.sub);
      if (!user) {
        return res.status(404).json({ error: 'Account not found.' });
      }
      res.json({ user: { ...sanitizeUserForClient(user), isPreview: false } });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Unable to load account.') });
    }
  });

  app.get('/api/feed', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedOnce();

      const allUsers = await db.select().from(users);
      const userById = new Map(allUsers.map((u) => [u.id, u]));

      const allItems = await db.select().from(items).orderBy(desc(items.createdAt));
      const allMatches = await db.select().from(matches).orderBy(desc(matches.confidenceScore));
      const allSessions = await db
        .select()
        .from(verificationSessions)
        .orderBy(desc(verificationSessions.createdAt));

      const unlockedFoundIds = new Set<number>();
      for (const s of allSessions) {
        if (s.status === 'passed' || s.status === 'resolved') {
          const m = allMatches.find((row) => row.id === s.matchId);
          if (m) unlockedFoundIds.add(m.foundItemId);
        }
      }

      const sanitizedItems = allItems.map((item) => {
        const isUnlocked = item.status === 'recovered' || unlockedFoundIds.has(item.id);
        const safe = sanitizeFoundItemForClient(item, isUnlocked);
        const author = userById.get(item.userId);
        return {
          ...safe,
          reporter: author
            ? {
                displayName: author.displayName,
                department: author.department,
                maskedCampusId: maskCampusId(author.campusId),
                avatarColor: author.avatarColor,
                verifiedPerson: author.verifiedPerson,
                recoveriesCount: author.recoveriesCount,
                role: author.role as 'member' | 'security_admin',
              }
            : undefined,
        };
      });

      const highValueItems = sanitizedItems.filter((i) => i.highValue);
      const disputedSessions = allSessions
        .filter((s) => s.status === 'escalated' || s.status === 'failed')
        .map((s) => {
          const match = allMatches.find((m) => m.id === s.matchId);
          const found = sanitizedItems.find((i) => i.id === match?.foundItemId);
          const lost = sanitizedItems.find((i) => i.id === match?.lostItemId);
          return {
            id: s.id,
            matchId: s.matchId,
            status: s.status,
            score: s.score,
            handoffLocation: s.handoffLocation,
            disputeNote: s.disputeNote,
            messages: s.messages,
            createdAt: s.createdAt,
            foundItemTitle: found?.title || 'Found Item',
            foundCaseCode: found?.caseCode || 'FD-0000',
            lostCaseCode: lost?.caseCode || 'LF-0000',
            estimatedValueUsd: found?.estimatedValueUsd || 0,
          };
        });

      const recoveredCount = allItems.filter((i) => i.status === 'recovered').length;
      const matchedCount = allMatches.filter((m) => m.confidenceScore >= 75).length;
      const avgConfidence = allMatches.length
        ? Math.round(allMatches.reduce((acc, m) => acc + m.confidenceScore, 0) / allMatches.length)
        : 0;

      let activeProfile = null;
      let userAlerts: Array<typeof watchlistAlerts.$inferSelect> = [];
      if (req.user) {
        const currentUser = await getUserById(req.user.sub);
        if (currentUser) {
          activeProfile = { ...sanitizeUserForClient(currentUser), isPreview: false };
          userAlerts = await db
            .select()
            .from(watchlistAlerts)
            .where(eq(watchlistAlerts.userId, currentUser.id))
            .orderBy(desc(watchlistAlerts.createdAt));
        }
      } else {
        const previewMember = allUsers.find((u) => u.uid === 'seed-claimant-maya') || allUsers[0];
        if (previewMember) {
          activeProfile = {
            ...sanitizeUserForClient(previewMember),
            isPreview: true,
          };
          userAlerts = await db
            .select()
            .from(watchlistAlerts)
            .where(eq(watchlistAlerts.userId, previewMember.id))
            .orderBy(desc(watchlistAlerts.createdAt));
        }
      }

      res.json({
        items: sanitizedItems,
        matches: allMatches,
        sessions: allSessions.map((s) => ({
          id: s.id,
          matchId: s.matchId,
          status: s.status,
          score: s.score,
          handoffType: s.handoffType,
          handoffLocation: s.handoffLocation,
          handoffCode: s.status === 'passed' || s.status === 'resolved' ? s.handoffCode : null,
          unlockedAt: s.unlockedAt,
        })),
        disputes: disputedSessions,
        highValueItems,
        analytics: {
          totalCases: allItems.length,
          activeScanning: allItems.filter((i) => i.status === 'scanning').length,
          highConfidenceMatches: matchedCount,
          recoveredItems: recoveredCount,
          avgConfidenceScore: avgConfidence,
          disputeCount: disputedSessions.length,
        },
        zones: CAMPUS_ZONES,
        profile: activeProfile,
        watchlistAlerts: userAlerts,
      });
    } catch (error: unknown) {
      console.error('Error loading feed:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Failed to load feed.') });
    }
  });

  app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getUserById(req.user!.sub);
      if (!user) return res.status(404).json({ error: 'Account not found.' });
      const updated = await updateUserProfile(user.id, req.body || {});
      res.json({ profile: { ...sanitizeUserForClient(updated), isPreview: false } });
    } catch (error: unknown) {
      console.error('Profile update error:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Failed to update profile details.') });
    }
  });

  app.post('/api/watchlist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getUserById(req.user!.sub);
      if (!user) return res.status(404).json({ error: 'Account not found.' });
      const { zoneId, itemId, label, notifyLiveLocation } = req.body as {
        zoneId?: string;
        itemId?: number | null;
        label?: string;
        notifyLiveLocation?: boolean;
      };
      if (!zoneId || !label) {
        return res.status(400).json({ error: 'zoneId and label are required.' });
      }
      const [created] = await db
        .insert(watchlistAlerts)
        .values({
          userId: user.id,
          zoneId,
          itemId: typeof itemId === 'number' ? itemId : null,
          label: label.trim().slice(0, 120),
          notifyLiveLocation: notifyLiveLocation !== false,
        })
        .returning();
      res.status(201).json({ alert: created });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Failed to create watchlist alert.') });
    }
  });

  app.delete('/api/watchlist/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const alertId = Number(req.params.id);
      const user = await getUserById(req.user!.sub);
      if (!user) return res.status(404).json({ error: 'Account not found.' });
      await db
        .delete(watchlistAlerts)
        .where(and(eq(watchlistAlerts.id, alertId), eq(watchlistAlerts.userId, user.id)));
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Failed to remove watchlist alert.') });
    }
  });

  // Auto-tagging preview endpoint with graceful deterministic fallback
  app.post('/api/intake/analyze', async (req, res) => {
    try {
      const { type, description, imageBase64, imageMimeType } = req.body as {
        type?: 'lost' | 'found';
        description?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!description || !description.trim()) {
        return res.status(400).json({ error: 'Please provide an item description before extracting tags.' });
      }

      const result = await runVisionIntakeWithFallback({
        type: type === 'found' ? 'found' : 'lost',
        description: description.trim(),
        imageBase64,
        imageMimeType,
      });

      res.json({ analysis: result });
    } catch (error: unknown) {
      console.error('Intake tag extraction error:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Failed to extract item attributes.') });
    }
  });

  // Authenticated DB submission + matching pipeline
  app.post('/api/items', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedOnce();
      const user = await getUserById(req.user!.sub);
      if (!user) return res.status(404).json({ error: 'Account not found.' });

      const {
        type,
        description,
        imageUrl,
        imageBase64,
        imageMimeType,
        locationZone,
        locationName,
        latitude,
        longitude,
        occurredAt,
        preAnalyzed,
      } = req.body;

      const validation = validateIntakeSubmission({
        type: String(type || ''),
        description: String(description || ''),
        latitude: Number(latitude),
        longitude: Number(longitude),
        occurredAt: String(occurredAt || new Date().toISOString()),
        imageMimeType,
      });
      if (!validation.valid) {
        return res.status(400).json({ error: validation.firstError });
      }

      const result = await executeIntakeAndMatchingPipeline({
        userId: user.id,
        type: type === 'found' ? 'found' : 'lost',
        description: String(description).trim(),
        imageUrl: imageUrl || '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
        imageBase64,
        imageMimeType,
        locationZone,
        locationName,
        latitude: Number(latitude),
        longitude: Number(longitude),
        occurredAt: occurredAt ? new Date(occurredAt) : new Date(),
        preAnalyzed,
      });

      res.status(201).json({
        item: sanitizeFoundItemForClient(result.item, false),
        matches: result.matches,
      });
    } catch (error: unknown) {
      console.error('Create item error:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Failed to submit item report.') });
    }
  });

  app.post('/api/matches/run', requireAuth, async (_req, res) => {
    try {
      const count = await runAllPendingMatches();
      res.json({ newMatches: count });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Matching scan failed.') });
    }
  });

  // Authenticated Ownership Verification Session endpoints
  app.post('/api/verifications/start', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { matchId } = req.body as { matchId: number };
      if (!matchId) {
        return res.status(400).json({ error: 'matchId is required.' });
      }
      const user = await getUserById(req.user!.sub);
      if (!user) return res.status(404).json({ error: 'Account not found.' });

      const session = await startVerificationForMatch({
        matchId: Number(matchId),
        claimantUserId: user.id,
      });

      let unlockedImageUrl: string | null = null;
      if (session.status === 'passed' || session.status === 'resolved') {
        const [m] = await db.select().from(matches).where(eq(matches.id, session.matchId)).limit(1);
        if (m) {
          const [f] = await db.select().from(items).where(eq(items.id, m.foundItemId)).limit(1);
          unlockedImageUrl = f?.imageUrl || null;
        }
      }

      res.json({ session, unlockedImageUrl });
    } catch (error: unknown) {
      console.error('Start verification error:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Could not start verification session.') });
    }
  });

  app.post('/api/verifications/:id/answer', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      const { answerText } = req.body as { answerText?: string };
      if (!answerText || !answerText.trim()) {
        return res.status(400).json({ error: 'Please provide an answer.' });
      }

      const [existingSession] = await db
        .select()
        .from(verificationSessions)
        .where(eq(verificationSessions.id, sessionId))
        .limit(1);
      if (!existingSession || existingSession.claimantUserId !== req.user!.sub) {
        return res.status(403).json({ error: 'Forbidden: You can only answer your own verification session.' });
      }

      const session = await processVerificationAnswer({
        sessionId,
        answerText: answerText.trim(),
      });

      let unlockedImageUrl: string | null = null;
      if (session.status === 'passed' || session.status === 'resolved') {
        const [m] = await db.select().from(matches).where(eq(matches.id, session.matchId)).limit(1);
        if (m) {
          const [f] = await db.select().from(items).where(eq(items.id, m.foundItemId)).limit(1);
          unlockedImageUrl = f?.imageUrl || null;
        }
      }

      res.json({ session, unlockedImageUrl });
    } catch (error: unknown) {
      console.error('Answer verification error:', error);
      res.status(500).json({ error: getErrorMessage(error, 'Could not evaluate answer.') });
    }
  });

  // Sandbox Verification endpoints for immediate testing of seeded matches
  app.post('/api/demo/verify/start', async (req, res) => {
    try {
      await ensureSeedOnce();
      const { matchId } = req.body as { matchId: number };
      const [matchRow] = await db.select().from(matches).where(eq(matches.id, Number(matchId))).limit(1);
      if (!matchRow) {
        return res.status(404).json({ error: 'Match record not found.' });
      }
      const [foundItem] = await db.select().from(items).where(eq(items.id, matchRow.foundItemId)).limit(1);
      if (!foundItem) {
        return res.status(404).json({ error: 'Matched found item not found.' });
      }

      const hiddenDetails = (foundItem.hiddenDetails || []) as HiddenDetail[];
      const questions = buildBlindQuestionsFromHiddenDetails(hiddenDetails, foundItem.category);
      const zone = findNearestZone(foundItem.latitude, foundItem.longitude);
      const handoffType = foundItem.highValue ? 'security_desk' : 'smart_locker';
      const sessionKey = `demo-${matchRow.id}-${Date.now()}`;

      const initialSession = {
        id: sessionKey,
        matchId: matchRow.id,
        foundItemId: foundItem.id,
        lostItemId: matchRow.lostItemId,
        status: 'in_progress' as const,
        questions,
        messages: [
          {
            id: `dmsg-${Date.now()}-0`,
            role: 'agent' as const,
            text: `I located a ${matchRow.confidenceScore}% confidence candidate near ${foundItem.locationName}. The recovery photo stays sealed until you answer ${questions.length} ownership questions. Question 1 of ${questions.length}: ${questions[0].question}`,
            timestamp: new Date().toISOString(),
            questionId: questions[0].id,
          },
        ],
        currentQuestionIndex: 0,
        score: 0,
        handoffType,
        handoffLocation: zone.handoffSpot,
        handoffCode: null,
        unlockedImageUrl: null,
      };

      demoSessions.set(sessionKey, initialSession);
      res.json({ session: initialSession });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Could not start verification.') });
    }
  });

  app.post('/api/demo/verify/answer', async (req, res) => {
    try {
      const { sessionId, answerText } = req.body as { sessionId: string; answerText?: string };
      const session = demoSessions.get(sessionId);
      if (!session) {
        return res.status(404).json({ error: 'Verification session expired or not found.' });
      }
      if (!answerText || !answerText.trim()) {
        return res.status(400).json({ error: 'Please enter an answer.' });
      }
      if (session.status !== 'in_progress') {
        return res.json({ session });
      }

      const [foundItem] = await db.select().from(items).where(eq(items.id, session.foundItemId)).limit(1);
      const hiddenDetails = (foundItem?.hiddenDetails || []) as HiddenDetail[];
      const qIdx = session.currentQuestionIndex;
      const activeQuestion = session.questions[qIdx];
      const detail =
        hiddenDetails.find(
          (d) =>
            d.id === activeQuestion?.id ||
            d.label.toLowerCase() === activeQuestion?.targetDetailLabel?.toLowerCase()
        ) || hiddenDetails[qIdx];

      const groundTruth = detail?.answer || foundItem?.distinguishingMarks || foundItem?.description || '';

      let evalResult: { passed: boolean; score: number; feedback: string };
      if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') {
        try {
          evalResult = await evaluateClaimantResponse({
            question: activeQuestion?.question || '',
            groundTruthAnswer: groundTruth,
            claimantAnswer: answerText.trim(),
          });
        } catch {
          evalResult = evaluateAnswerFallback(answerText.trim(), groundTruth);
        }
      } else {
        evalResult = evaluateAnswerFallback(answerText.trim(), groundTruth);
      }

      session.messages.push({
        id: `dmsg-${Date.now()}-u`,
        role: 'claimant',
        text: answerText.trim(),
        timestamp: new Date().toISOString(),
        questionId: activeQuestion?.id,
      });

      const prevScores = session.messages
        .filter((m) => m.evaluation)
        .map((m) => m.evaluation!.score);
      const avgScore = Math.round(
        [...prevScores, evalResult.score].reduce((a, b) => a + b, 0) / (prevScores.length + 1)
      );

      session.score = avgScore;
      const nextIdx = qIdx + 1;
      session.currentQuestionIndex = Math.min(nextIdx, session.questions.length);

      let replyText = '';
      if (nextIdx < session.questions.length) {
        replyText = `${evalResult.feedback} Question ${nextIdx + 1} of ${session.questions.length}: ${session.questions[nextIdx].question}`;
      } else if (avgScore >= 65) {
        session.status = 'passed';
        session.handoffCode = generateHandoffCode(session.matchId, 713);
        session.unlockedImageUrl = foundItem?.imageUrl || null;
        replyText = `Ownership verified (${avgScore}% corroboration). Evidence photo unlocked and your ${
          session.handoffType === 'security_desk' ? 'Campus Security Desk pass' : 'Smart Locker PIN'
        } (${session.handoffCode}) is scheduled for pickup at ${session.handoffLocation}.`;
      } else {
        session.status = 'escalated';
        replyText = `Verification score (${avgScore}%) fell below the automated release threshold. This claim has been escalated to the Security Desk dispute queue for in-person ID check.`;
      }

      session.messages.push({
        id: `dmsg-${Date.now()}-a`,
        role: 'agent',
        text: replyText,
        timestamp: new Date().toISOString(),
        questionId: nextIdx < session.questions.length ? session.questions[nextIdx].id : undefined,
        evaluation: evalResult,
      });

      res.json({ session });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Verification evaluation failed.') });
    }
  });

  // Admin / Security Desk Dispute Resolution
  app.post('/api/admin/disputes/:id/resolve', requireAuth, async (req: AuthRequest, res) => {
    try {
      const actor = await getUserById(req.user!.sub);
      if (!actor || actor.role !== 'security_admin') {
        return res
          .status(403)
          .json({ error: 'Forbidden: Security Dispatch administrator access required.' });
      }

      const sessionId = Number(req.params.id);
      const { resolution, note } = req.body as {
        resolution: 'approve_release' | 'reject_claim';
        note?: string;
      };

      const [session] = await db
        .select()
        .from(verificationSessions)
        .where(eq(verificationSessions.id, sessionId))
        .limit(1);

      if (!session) {
        return res.status(404).json({ error: 'Dispute session not found.' });
      }

      const [matchRow] = await db
        .select()
        .from(matches)
        .where(eq(matches.id, session.matchId))
        .limit(1);

      const newStatus = resolution === 'approve_release' ? 'resolved' : 'failed';
      const handoffCode =
        resolution === 'approve_release' ? generateHandoffCode(session.id, 901) : null;

      const [updated] = await db
        .update(verificationSessions)
        .set({
          status: newStatus,
          handoffCode,
          unlockedAt: resolution === 'approve_release' ? new Date() : null,
          disputeNote: note || `Security Desk decision: ${resolution}`,
        })
        .where(eq(verificationSessions.id, sessionId))
        .returning();

      if (matchRow) {
        if (resolution === 'approve_release') {
          await db.update(matches).set({ status: 'verified' }).where(eq(matches.id, matchRow.id));
          await db.update(items).set({ status: 'recovered' }).where(eq(items.id, matchRow.lostItemId));
          await db.update(items).set({ status: 'recovered' }).where(eq(items.id, matchRow.foundItemId));
        } else {
          await db.update(matches).set({ status: 'rejected' }).where(eq(matches.id, matchRow.id));
          await db.update(items).set({ status: 'scanning' }).where(eq(items.id, matchRow.foundItemId));
        }
      }

      res.json({ session: updated });
    } catch (error: unknown) {
      res.status(500).json({ error: getErrorMessage(error, 'Failed to resolve dispute.') });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    process.stdout.write(`Lost & Found Detective server listening on http://localhost:${port}\n`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
