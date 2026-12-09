import type { CampusZone } from './data/campusZones';
import type { VerificationMessage } from './db/schema';

export type ItemStatus = 'scanning' | 'matched' | 'verifying' | 'recovered' | 'disputed';

export interface ReporterPersonSummary {
  displayName: string;
  department: string;
  maskedCampusId: string;
  avatarColor: string;
  verifiedPerson: boolean;
  recoveriesCount: number;
  role: 'member' | 'security_admin';
}

export interface UserProfile {
  id: number;
  uid: string;
  username?: string | null;
  email: string;
  displayName: string;
  role: 'member' | 'security_admin';
  campusId: string;
  department: string;
  phone: string;
  bio: string;
  avatarColor: string;
  preferredHandoff: 'smart_locker' | 'security_desk' | 'supervised_meetup';
  verifiedPerson: boolean;
  recoveriesCount: number;
  isPreview?: boolean;
}

export interface WatchlistAlert {
  id: number;
  zoneId: string;
  itemId: number | null;
  label: string;
  notifyLiveLocation: boolean;
  createdAt: string;
}

export interface LiveLocationState {
  enabled: boolean;
  status: 'off' | 'locating' | 'active' | 'simulated' | 'error';
  latitude: number | null;
  longitude: number | null;
  deviceLatitude: number | null;
  deviceLongitude: number | null;
  isOffCampus: boolean;
  accuracyMeters: number | null;
  nearestZone: CampusZone | null;
  distanceToZoneMeters: number | null;
  updatedAt: string | null;
  sourceLabel: string;
  errorMessage?: string;
}

export interface DetectiveItem {
  id: number;
  caseCode: string;
  userId: number;
  type: 'lost' | 'found';
  status: ItemStatus;
  title: string;
  description: string;
  category: string;
  brand: string;
  primaryColor: string;
  secondaryColor: string;
  distinguishingMarks: string;
  serialNumber: string;
  condition: string;
  estimatedValueUsd: number;
  highValue: boolean;
  aiTags: string[];
  imageUrl: string;
  photoLocked?: boolean;
  locationZone: string;
  locationName: string;
  latitude: number;
  longitude: number;
  occurredAt: string;
  createdAt: string;
  isPreview?: boolean;
  reporter?: ReporterPersonSummary;
}

export interface DetectiveMatch {
  id: number;
  lostItemId: number;
  foundItemId: number;
  confidenceScore: number;
  visualSimilarity: number;
  spatialScore: number;
  temporalScore: number;
  reasoning: string;
  status: 'pending' | 'verifying' | 'verified' | 'rejected' | 'disputed';
  createdAt: string;
}

export interface DisputeCase {
  id: number;
  matchId: number;
  status: string;
  score: number;
  handoffLocation: string;
  disputeNote: string | null;
  messages: VerificationMessage[];
  createdAt: string;
  foundItemTitle: string;
  foundCaseCode: string;
  lostCaseCode: string;
  estimatedValueUsd: number;
}

export interface FeedAnalytics {
  totalCases: number;
  activeScanning: number;
  highConfidenceMatches: number;
  recoveredItems: number;
  avgConfidenceScore: number;
  disputeCount: number;
}

export interface ActiveVerificationSession {
  id: number | string;
  isDemo: boolean;
  matchId: number;
  status: 'in_progress' | 'passed' | 'failed' | 'escalated' | 'resolved';
  questions: Array<{ id: string; question: string; targetDetailLabel: string }>;
  messages: VerificationMessage[];
  currentQuestionIndex: number;
  score: number;
  handoffType: string;
  handoffLocation: string;
  handoffCode: string | null;
  unlockedImageUrl: string | null;
}

export interface RecoverySessionSummary {
  id: number;
  matchId: number;
  status: string;
  score: number;
  handoffType: string;
  handoffLocation: string;
  handoffCode: string | null;
  unlockedAt: string | null;
}

export interface FeedPayload {
  items: DetectiveItem[];
  matches: DetectiveMatch[];
  sessions: RecoverySessionSummary[];
  disputes: DisputeCase[];
  highValueItems: DetectiveItem[];
  analytics: FeedAnalytics;
  zones: CampusZone[];
  profile: UserProfile | null;
  watchlistAlerts: WatchlistAlert[];
}
