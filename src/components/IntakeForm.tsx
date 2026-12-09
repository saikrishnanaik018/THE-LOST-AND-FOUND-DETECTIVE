import React, { useCallback, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Crosshair,
  Globe,
  Layers,
  Search,
} from 'lucide-react';
import { CAMPUS_ZONES, type CampusZone } from '../data/campusZones';
import { haversineMeters } from '../agents/matchingLogic';
import { formatDistanceMeters } from '../agents/locationLogic';
import type { VisionIntakeResult } from '../agents/geminiService';
import type { OptimizedImageResult } from '../services/imageOptimizer';
import { getErrorMessage, validateIntakeSubmission } from '../services/validation';
import type { LiveLocationState } from '../types';
import { AttributePreviewCard } from './AttributePreviewCard';
import { Campus3DScene } from './Campus3DScene';
import { PhotoDropzone } from './PhotoDropzone';
import { RealGpsMap } from './RealGpsMap';

export interface IntakeFormProps {
  isAuthenticated: boolean;
  liveLocation: LiveLocationState;
  onToggleLiveLocation: () => void;
  onRefreshCurrentLocation?: () => void;
  onSetMapLocation?: (lat: number, lng: number, label?: string) => void;
  onSignIn: () => void;
  onAnalyzeVision: (payload: {
    type: 'lost' | 'found';
    description: string;
    imageBase64?: string;
    imageMimeType?: string;
  }) => Promise<VisionIntakeResult>;
  onSubmitReport: (payload: {
    type: 'lost' | 'found';
    description: string;
    imageUrl: string;
    imageBase64?: string;
    imageMimeType?: string;
    locationZone: string;
    locationName: string;
    latitude: number;
    longitude: number;
    occurredAt: string;
    preAnalyzed?: VisionIntakeResult;
  }) => Promise<void>;
}

/**
 * Dual-mode Lost/Found report form with image compression, real GPS pin-drop,
 * form validation, and automated attribute extraction preview.
 */
export const IntakeForm: React.FC<IntakeFormProps> = React.memo(
  ({
    isAuthenticated,
    liveLocation,
    onToggleLiveLocation,
    onRefreshCurrentLocation,
    onSetMapLocation,
    onSignIn,
    onAnalyzeVision,
    onSubmitReport,
  }) => {
    const [type, setType] = useState<'lost' | 'found'>('lost');
    const [mapMode, setMapMode] = useState<'gps-map' | '3d-twin'>('gps-map');
    const [description, setDescription] = useState('');
    const [imagePreview, setImagePreview] = useState<string>('');
    const [imageBase64, setImageBase64] = useState<string | undefined>(undefined);
    const [imageMimeType, setImageMimeType] = useState<string | undefined>(undefined);
    const [compressionSummary, setCompressionSummary] = useState<string | null>(null);
    const [selectedZone, setSelectedZone] = useState<CampusZone>(CAMPUS_ZONES[0]);
    const [pinCoords, setPinCoords] = useState({
      latitude: liveLocation.latitude ?? CAMPUS_ZONES[0].latitude,
      longitude: liveLocation.longitude ?? CAMPUS_ZONES[0].longitude,
    });
    const [occurredAt, setOccurredAt] = useState(() => {
      const d = new Date();
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      return d.toISOString().slice(0, 16);
    });

    const [analyzing, setAnalyzing] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [analysis, setAnalysis] = useState<VisionIntakeResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);

    const handleSnapToLiveGps = useCallback(() => {
      if (!liveLocation.enabled) {
        onToggleLiveLocation();
        return;
      }
      onRefreshCurrentLocation?.();
      const targetLat = liveLocation.deviceLatitude ?? liveLocation.latitude;
      const targetLng = liveLocation.deviceLongitude ?? liveLocation.longitude;
      if (targetLat !== null && targetLng !== null) {
        setPinCoords({ latitude: targetLat, longitude: targetLng });
        if (liveLocation.nearestZone) {
          setSelectedZone(liveLocation.nearestZone);
        }
      }
    }, [liveLocation, onRefreshCurrentLocation, onToggleLiveLocation]);

    const handleImageSelected = useCallback(
      (optimized: OptimizedImageResult, presetDescription?: string) => {
        setError(null);
        setSuccessMsg(null);
        setImagePreview(optimized.dataUrl);
        setImageBase64(optimized.base64 || undefined);
        setImageMimeType(optimized.mimeType || undefined);
        if (presetDescription) {
          setDescription(presetDescription);
        }
        if (optimized.wasCompressed && optimized.originalBytes > 0) {
          const origKb = Math.round(optimized.originalBytes / 1024);
          const nextKb = Math.max(1, Math.round(optimized.optimizedBytes / 1024));
          setCompressionSummary(`Optimized from ${origKb} KB to ${nextKb} KB for fast extraction`);
        } else {
          setCompressionSummary('Ready for attribute extraction');
        }
      },
      []
    );

    const handleClearImage = useCallback(() => {
      setImagePreview('');
      setImageBase64(undefined);
      setImageMimeType(undefined);
      setCompressionSummary(null);
    }, []);

    const handleDropPin = useCallback(
      ({ latitude, longitude, zone }: { latitude: number; longitude: number; zone: CampusZone }) => {
        setPinCoords({ latitude, longitude });
        setSelectedZone(zone);
      },
      []
    );

    const handleRunVision = useCallback(async () => {
      const check = validateIntakeSubmission({
        type,
        description,
        latitude: pinCoords.latitude,
        longitude: pinCoords.longitude,
        occurredAt,
        imageMimeType,
      });
      if (check.errors.description) {
        setError(check.errors.description);
        return;
      }

      setError(null);
      setAnalyzing(true);
      try {
        const res = await onAnalyzeVision({
          type,
          description: description.trim(),
          imageBase64,
          imageMimeType,
        });
        setAnalysis(res);
      } catch (err: unknown) {
        setError(getErrorMessage(err, 'Attribute extraction failed.'));
      } finally {
        setAnalyzing(false);
      }
    }, [
      description,
      imageBase64,
      imageMimeType,
      occurredAt,
      onAnalyzeVision,
      pinCoords.latitude,
      pinCoords.longitude,
      type,
    ]);

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const validation = validateIntakeSubmission({
        type,
        description,
        latitude: pinCoords.latitude,
        longitude: pinCoords.longitude,
        occurredAt,
        imageMimeType,
      });
      if (!validation.valid) {
        setError(validation.firstError);
        return;
      }

      setError(null);
      setSuccessMsg(null);
      setSubmitting(true);
      try {
        await onSubmitReport({
          type,
          description: description.trim(),
          imageUrl: imagePreview || '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
          imageBase64,
          imageMimeType,
          locationZone: selectedZone.id,
          locationName: selectedZone.name,
          latitude: pinCoords.latitude,
          longitude: pinCoords.longitude,
          occurredAt: new Date(occurredAt).toISOString(),
          preAnalyzed: analysis || undefined,
        });
        setSuccessMsg(
          isAuthenticated
            ? 'Report saved to database and scanned against active matches.'
            : 'Report added to live preview and scanned against open inventory.'
        );
        setDescription('');
        handleClearImage();
        setAnalysis(null);
      } catch (err: unknown) {
        setError(getErrorMessage(err, 'Could not submit report.'));
      } finally {
        setSubmitting(false);
      }
    };

    const liveDistanceToPin = useMemo(() => {
      if (
        !liveLocation.enabled ||
        liveLocation.latitude === null ||
        liveLocation.longitude === null
      ) {
        return null;
      }
      return haversineMeters(
        liveLocation.latitude,
        liveLocation.longitude,
        pinCoords.latitude,
        pinCoords.longitude
      );
    }, [
      liveLocation.enabled,
      liveLocation.latitude,
      liveLocation.longitude,
      pinCoords.latitude,
      pinCoords.longitude,
    ]);

    return (
      <section aria-labelledby="intake-heading" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 id="intake-heading" className="text-2xl font-bold tracking-tight text-[#F5F2EB]">
              Report Lost or Found Item
            </h1>
            <p className="text-sm text-[#A89F91] mt-1">
              Upload an item photograph, drop a pin on the real GPS map or snap to your current
              location, and preview item tags.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-[#16161D] border border-amber-500/20 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setType('lost');
                setAnalysis(null);
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                type === 'lost'
                  ? 'bg-amber-500 text-[#070709] shadow-xs'
                  : 'text-[#A89F91] hover:text-[#F5F2EB]'
              }`}
            >
              I Lost Something
            </button>
            <button
              type="button"
              onClick={() => {
                setType('found');
                setAnalysis(null);
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                type === 'found'
                  ? 'bg-amber-500 text-[#070709] shadow-xs'
                  : 'text-[#A89F91] hover:text-[#F5F2EB]'
              }`}
            >
              I Found Something
            </button>
          </div>
        </div>

        {!isAuthenticated && (
          <div className="bg-[#111116] border border-amber-500/20 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#A89F91]">
              Log in with your username and password to save new reports permanently to your account.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-1.5 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Log in / Sign up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-[#111116] border border-amber-500/20 rounded-xl p-6 space-y-5 panel-3d-elevated">
            <PhotoDropzone
              type={type}
              imagePreview={imagePreview}
              compressionSummary={compressionSummary}
              onImageSelected={handleImageSelected}
              onClearImage={handleClearImage}
              onValidationError={setError}
            />

            <div>
              <label
                htmlFor="intake-description"
                className="block text-xs font-semibold text-amber-200/90 mb-1.5"
              >
                Description &amp; Distinguishing Details
              </label>
              <textarea
                id="intake-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === 'lost'
                    ? 'Describe brand, color, stickers, lock-screen details, and where you last saw it...'
                    : 'Describe where you found the item and any visible or inner details for ownership verification...'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#787163] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="intake-datetime"
                  className="block text-xs font-semibold text-amber-200/90 mb-1.5"
                >
                  {type === 'lost' ? 'Approximate Time Lost' : 'Time Found'}
                </label>
                <div className="relative">
                  <Calendar
                    className="w-4 h-4 text-amber-400/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="intake-datetime"
                    type="datetime-local"
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="intake-zone-select"
                    className="text-xs font-semibold text-amber-200/90"
                  >
                    Location Zone
                  </label>
                  <button
                    type="button"
                    onClick={handleSnapToLiveGps}
                    className="text-[11px] font-semibold text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <Crosshair className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {liveLocation.enabled ? 'Snap to Current Location' : 'Use Current Location'}
                    </span>
                  </button>
                </div>
                <select
                  id="intake-zone-select"
                  value={selectedZone.id}
                  onChange={(e) => {
                    const found = CAMPUS_ZONES.find((z) => z.id === e.target.value);
                    if (found) {
                      setSelectedZone(found);
                      setPinCoords({ latitude: found.latitude, longitude: found.longitude });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                >
                  {CAMPUS_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 font-mono tabular-nums">
              Selected Pin: {pinCoords.latitude.toFixed(5)}, {pinCoords.longitude.toFixed(5)}
              {liveDistanceToPin !== null ? ` · ${formatDistanceMeters(liveDistanceToPin)} from your GPS` : ''}
            </p>

            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-start gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleRunVision()}
                disabled={analyzing || submitting}
                className="px-4 py-2.5 text-sm font-medium bg-[#16161D] text-amber-300 border border-amber-500/30 rounded-lg hover:bg-amber-500/10 disabled:opacity-50 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>{analyzing ? 'Extracting Tags...' : 'Preview Item Tags'}</span>
              </button>

              <button
                type="submit"
                disabled={submitting || analyzing}
                className="px-5 py-2.5 text-sm font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-amber-500/20"
              >
                {submitting
                  ? 'Submitting Report...'
                  : type === 'lost'
                  ? 'Submit Lost Report'
                  : 'Submit Found Intake'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1 p-1 bg-[#111116] border border-amber-500/20 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMapMode('gps-map')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
                    mapMode === 'gps-map'
                      ? 'bg-amber-500 text-[#070709]'
                      : 'text-[#A89F91] hover:text-[#F5F2EB]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Real GPS Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapMode('3d-twin')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
                    mapMode === '3d-twin'
                      ? 'bg-amber-500 text-[#070709]'
                      : 'text-[#A89F91] hover:text-[#F5F2EB]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>3D View</span>
                </button>
              </div>

              {mapMode === 'gps-map' ? (
                <RealGpsMap
                  mode="pin-drop"
                  compact
                  selectedZoneId={selectedZone.id}
                  pinCoords={pinCoords}
                  liveLocation={liveLocation}
                  onRefreshCurrentLocation={onRefreshCurrentLocation}
                  onSetMapLocation={onSetMapLocation}
                  onDropPin={handleDropPin}
                />
              ) : (
                <Campus3DScene
                  mode="pin-drop"
                  compact
                  selectedZoneId={selectedZone.id}
                  pinCoords={pinCoords}
                  liveLocation={liveLocation}
                  onToggleLiveLocation={onToggleLiveLocation}
                  onDropPin={handleDropPin}
                />
              )}
            </div>

            <AttributePreviewCard type={type} analysis={analysis} />
          </div>
        </form>
      </section>
    );
  }
);

IntakeForm.displayName = 'IntakeForm';
