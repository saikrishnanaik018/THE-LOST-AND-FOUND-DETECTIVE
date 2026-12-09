import React, { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Crosshair,
  Image as ImageIcon,
  Search,
  Upload,
} from 'lucide-react';
import { CAMPUS_ZONES, type CampusZone } from '../data/campusZones';
import { haversineMeters } from '../agents/matchingLogic';
import { formatDistanceMeters } from '../agents/locationLogic';
import { Campus3DScene } from './Campus3DScene';
import type { VisionIntakeResult } from '../agents/geminiService';
import type { LiveLocationState } from '../types';

interface IntakeFormProps {
  isAuthenticated: boolean;
  liveLocation: LiveLocationState;
  onToggleLiveLocation: () => void;
  onRefreshCurrentLocation?: () => void;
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

const SAMPLE_PRESETS = [
  {
    label: 'Sony Headphones',
    imageUrl: '/src/assets/images/lost_headphones_sony_1796748384733.jpg',
    description:
      'Matte black Sony WH-1000XM5 over-ear wireless headphones left on a study table near the west window in Alder Commons Library 2F.',
  },
  {
    label: 'Waxed Canvas Backpack',
    imageUrl: '/src/assets/images/lost_backpack_canvas_1796748384788.jpg',
    description:
      'Charcoal gray waxed-canvas commuter backpack with brown leather bottom and brass D-ring clip on left shoulder strap.',
  },
  {
    label: 'Navy Laptop Sleeve',
    imageUrl: '/src/assets/images/found_laptop_sleeve_1796748386321.jpg',
    description:
      'Dark navy quilted sleeve with a crimson paracord zipper pull containing a silver 14-inch aluminum MacBook Pro.',
  },
];

async function imageUrlToBase64(url: string): Promise<{ base64: string; mimeType: string } | null> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) return resolve(null);
        resolve({
          base64: result.slice(commaIdx + 1),
          mimeType: blob.type || 'image/jpeg',
        });
      };
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export const IntakeForm: React.FC<IntakeFormProps> = ({
  isAuthenticated,
  liveLocation,
  onToggleLiveLocation,
  onRefreshCurrentLocation,
  onSignIn,
  onAnalyzeVision,
  onSubmitReport,
}) => {
  const [type, setType] = useState<'lost' | 'found'>('lost');
  const [description, setDescription] = useState('');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string | undefined>(undefined);
  const [imageMimeType, setImageMimeType] = useState<string | undefined>(undefined);
  const [selectedZone, setSelectedZone] = useState<CampusZone>(CAMPUS_ZONES[0]);
  const [pinCoords, setPinCoords] = useState({
    latitude: CAMPUS_ZONES[0].latitude,
    longitude: CAMPUS_ZONES[0].longitude,
  });
  const [occurredAt, setOccurredAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });

  const [dragOver, setDragOver] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [analysis, setAnalysis] = useState<VisionIntakeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSnapToLiveGps = () => {
    if (!liveLocation.enabled) {
      onToggleLiveLocation();
      return;
    }
    onRefreshCurrentLocation?.();
    const targetLat = liveLocation.deviceLatitude ?? liveLocation.latitude;
    const targetLng = liveLocation.deviceLongitude ?? liveLocation.longitude;
    if (targetLat !== null && targetLng !== null) {
      setPinCoords({
        latitude: targetLat,
        longitude: targetLng,
      });
      if (liveLocation.nearestZone) {
        setSelectedZone(liveLocation.nearestZone);
      }
    }
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setImagePreview(dataUrl);
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        setImageBase64(dataUrl.slice(commaIdx + 1));
        setImageMimeType(file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePresetClick = async (preset: (typeof SAMPLE_PRESETS)[number]) => {
    setError(null);
    setSuccessMsg(null);
    setDescription(preset.description);
    setImagePreview(preset.imageUrl);
    const encoded = await imageUrlToBase64(preset.imageUrl);
    if (encoded) {
      setImageBase64(encoded.base64);
      setImageMimeType(encoded.mimeType);
    }
  };

  const handleRunVision = async () => {
    if (!description.trim()) {
      setError('Add a short description before running the Vision & Intake Agent.');
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      let b64 = imageBase64;
      let mime = imageMimeType;
      if (!b64 && imagePreview.startsWith('/')) {
        const encoded = await imageUrlToBase64(imagePreview);
        if (encoded) {
          b64 = encoded.base64;
          mime = encoded.mimeType;
        }
      }
      const res = await onAnalyzeVision({
        type,
        description: description.trim(),
        imageBase64: b64,
        imageMimeType: mime,
      });
      setAnalysis(res);
    } catch (err: any) {
      setError(err.message || 'Vision analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('Please describe the item before submitting.');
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
          ? 'Report indexed in Cloud SQL and Spatial-Temporal Matching Agent executed.'
          : 'Report added to live preview and scanned against campus inventory.'
      );
      setDescription('');
      setImagePreview('');
      setImageBase64(undefined);
      setImageMimeType(undefined);
      setAnalysis(null);
    } catch (err: any) {
      setError(err.message || 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const liveDistanceToPin =
    liveLocation.enabled && liveLocation.latitude !== null && liveLocation.longitude !== null
      ? haversineMeters(
          liveLocation.latitude,
          liveLocation.longitude,
          pinCoords.latitude,
          pinCoords.longitude
        )
      : null;

  return (
    <section aria-labelledby="intake-heading" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 id="intake-heading" className="text-2xl font-bold tracking-tight text-[#F5F2EB]">
            Dual-Mode Quick Intake
          </h1>
          <p className="text-sm text-[#A89F91] mt-1">
            Upload an item photograph, drop a pin on the 3D campus twin or snap to your live GPS, and run Vision Agent tagging.
          </p>
        </div>

        {/* Segmented Mode Selector */}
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
            You are testing in live preview mode. Sign in with Google to persist new intake cases and vector embeddings to Cloud SQL.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="px-3.5 py-1.5 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Sign in with Google
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-6 bg-[#111116] border border-amber-500/20 rounded-xl p-6 space-y-5 panel-3d-elevated">
          {/* Drag-and-drop Photo Upload */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="intake-photo-upload" className="text-xs font-semibold text-amber-200/90">
                Item Photograph {type === 'found' ? '(kept sealed from claimants until verified)' : '(optional for lost reports)'}
              </label>
              <span className="text-[11px] text-[#A89F91]">PNG or JPG</span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFile(file);
              }}
              className={`relative border-2 border-dashed rounded-xl p-5 transition-colors ${
                dragOver
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-amber-500/25 bg-[#16161D]/80'
              }`}
            >
              {imagePreview ? (
                <div className="flex items-center gap-4">
                  <img
                    src={imagePreview}
                    alt="Uploaded item preview"
                    referrerPolicy="no-referrer"
                    className="w-28 h-20 object-cover rounded-lg border border-amber-500/25 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#F5F2EB] truncate">Evidence photo attached</p>
                    <p className="text-xs text-[#A89F91] mt-0.5">
                      Ready for Vision &amp; Intake Agent feature extraction
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setImagePreview('');
                        setImageBase64(undefined);
                        setImageMimeType(undefined);
                      }}
                      className="mt-2 text-xs font-medium text-rose-400 hover:underline"
                    >
                      Remove photo
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-2">
                  <Upload className="w-6 h-6 text-amber-400/70 mx-auto" aria-hidden="true" />
                  <p className="text-sm text-[#E5DEC9]">
                    Drag and drop an image here, or{' '}
                    <label
                      htmlFor="intake-photo-upload"
                      className="text-amber-400 font-medium cursor-pointer hover:underline"
                    >
                      browse files
                    </label>
                  </p>
                  <input
                    id="intake-photo-upload"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFile(file);
                    }}
                    className="sr-only"
                  />
                </div>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#A89F91]">Quick sample:</span>
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1"
                >
                  <ImageIcon className="w-3 h-3" aria-hidden="true" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="intake-description" className="block text-xs font-semibold text-amber-200/90 mb-1.5">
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

          {/* Date/Time & Zone + Live GPS Snap */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="intake-datetime" className="block text-xs font-semibold text-amber-200/90 mb-1.5">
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
                <label htmlFor="intake-zone-select" className="text-xs font-semibold text-amber-200/90">
                  Campus Building / Zone
                </label>
                <button
                  type="button"
                  onClick={handleSnapToLiveGps}
                  className="text-[11px] font-semibold text-amber-400 hover:underline flex items-center gap-1"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                  <span>{liveLocation.enabled ? 'Snap to Current Location' : 'Use Current Location'}</span>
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

          {liveDistanceToPin !== null && (
            <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 font-mono tabular-nums">
              {liveLocation.deviceLatitude !== null && liveLocation.deviceLongitude !== null
                ? `Current GPS: ${liveLocation.deviceLatitude.toFixed(5)}, ${liveLocation.deviceLongitude.toFixed(5)} · `
                : ''}
              Pinned spot is {formatDistanceMeters(liveDistanceToPin)} from campus anchor
            </p>
          )}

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
              onClick={handleRunVision}
              disabled={analyzing || submitting}
              className="px-4 py-2.5 text-sm font-medium bg-[#16161D] text-amber-300 border border-amber-500/30 rounded-lg hover:bg-amber-500/10 disabled:opacity-50 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{analyzing ? 'Extracting Tags...' : 'Preview Vision Tags'}</span>
            </button>

            <button
              type="submit"
              disabled={submitting || analyzing}
              className="px-5 py-2.5 text-sm font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-amber-500/20"
            >
              {submitting
                ? 'Running Multi-Agent Pipeline...'
                : type === 'lost'
                ? 'Submit Lost Report'
                : 'Submit Found Intake'}
            </button>
          </div>
        </div>

        {/* Right Column: Interactive 3D Campus Pin-Drop + AI Auto-Tagging Preview */}
        <div className="lg:col-span-6 space-y-6">
          <Campus3DScene
            mode="pin-drop"
            compact
            selectedZoneId={selectedZone.id}
            pinCoords={pinCoords}
            liveLocation={liveLocation}
            onToggleLiveLocation={onToggleLiveLocation}
            onDropPin={({ latitude, longitude, zone }) => {
              setPinCoords({ latitude, longitude });
              setSelectedZone(zone);
            }}
          />

          <div className="bg-[#111116] border border-amber-500/20 rounded-xl p-5 space-y-3 card-3d">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F2EB]">Vision &amp; Intake Agent Preview</h3>
              <span className="text-xs text-amber-400/80 font-mono">
                {analysis ? 'Extraction Ready' : 'Awaiting Analysis'}
              </span>
            </div>

            {analysis ? (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#A89F91] block">Normalized Title</span>
                    <span className="font-medium text-[#F5F2EB]">{analysis.title}</span>
                  </div>
                  <div>
                    <span className="text-[#A89F91] block">Category &amp; Brand</span>
                    <span className="font-medium text-[#F5F2EB]">
                      {analysis.category} · {analysis.brand}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#A89F91] block">Primary / Secondary Color</span>
                    <span className="font-medium text-[#F5F2EB]">
                      {analysis.primaryColor} · {analysis.secondaryColor}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#A89F91] block">Condition &amp; Value</span>
                    <span className="font-medium font-mono tabular-nums text-amber-300">
                      {analysis.condition} · ${analysis.estimatedValueUsd}
                    </span>
                  </div>
                </div>

                <div className="border-t border-amber-500/15 pt-2.5 text-xs text-[#E5DEC9]">
                  <span className="text-[#A89F91] mr-1.5">Extracted tags:</span>{' '}
                  <span>{analysis.aiTags.join(' · ')}</span>
                </div>

                {type === 'found' && analysis.hiddenDetails.length > 0 && (
                  <div className="border-t border-amber-500/15 pt-2.5 text-xs text-[#E5DEC9] space-y-1">
                    <span className="font-semibold text-amber-300 block">
                      Generated Security Questions ({analysis.hiddenDetails.length})
                    </span>
                    {analysis.hiddenDetails.map((hd) => (
                      <p key={hd.id} className="text-[#D4CCB8]">
                        {hd.questionPrompt}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#A89F91] leading-relaxed">
                Click <strong className="text-[#F5F2EB]">Preview Vision Tags</strong> to run Gemini multimodal analysis on your description and photo before submitting, or submit directly to run extraction and vector matching automatically.
              </p>
            )}
          </div>
        </div>
      </form>
    </section>
  );
};
