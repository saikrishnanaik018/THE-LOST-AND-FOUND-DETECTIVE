import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Building2,
  CheckCircle2,
  Crosshair,
  Mail,
  MapPin,
  Phone,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { CAMPUS_ZONES } from '../data/campusZones';
import { formatDistanceMeters } from '../agents/locationLogic';
import { getErrorMessage } from '../services/validation';
import type {
  DetectiveItem,
  LiveLocationState,
  UserProfile,
  WatchlistAlert,
} from '../types';

interface ProfileViewProps {
  profile: UserProfile | null;
  items: DetectiveItem[];
  watchlistAlerts: WatchlistAlert[];
  liveLocation: LiveLocationState;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onToggleLiveLocation: () => void;
  onRefreshCurrentLocation?: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    campusId: string;
    department: string;
    phone: string;
    bio: string;
    avatarColor: string;
    preferredHandoff: 'smart_locker' | 'security_desk' | 'supervised_meetup';
  }) => Promise<void>;
  onAddWatchlistAlert: (zoneId: string, label: string) => Promise<void>;
  onRemoveWatchlistAlert: (alertId: number) => Promise<void>;
}

const AVATAR_COLORS = ['#b45309', '#d97706', '#0f766e', '#334155', '#9f1239'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ML';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  items,
  watchlistAlerts,
  liveLocation,
  isAuthenticated,
  onSignIn,
  onToggleLiveLocation,
  onRefreshCurrentLocation,
  onSaveProfile,
  onAddWatchlistAlert,
  onRemoveWatchlistAlert,
}) => {
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName || 'Maya Lin');
  const [campusId, setCampusId] = useState(profile?.campusId || 'NB-2026-4418');
  const [department, setDepartment] = useState(
    profile?.department || 'M.S. Computer Science · Alder Fellow'
  );
  const [phone, setPhone] = useState(profile?.phone || '+1 (510) 555-0148');
  const [bio, setBio] = useState(
    profile?.bio ||
      'Grad researcher working in Alder Commons 2F and Engineering Innovation Wing. Prefers contactless Smart Locker pickups.'
  );
  const [avatarColor, setAvatarColor] = useState(profile?.avatarColor || '#b45309');
  const [preferredHandoff, setPreferredHandoff] = useState<
    'smart_locker' | 'security_desk' | 'supervised_meetup'
  >(profile?.preferredHandoff || 'smart_locker');

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [newAlertZone, setNewAlertZone] = useState(CAMPUS_ZONES[0].id);
  const [newAlertLabel, setNewAlertLabel] = useState('');
  const [addingAlert, setAddingAlert] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setCampusId(profile.campusId);
      setDepartment(profile.department);
      setPhone(profile.phone);
      setBio(profile.bio);
      setAvatarColor(profile.avatarColor || '#b45309');
      setPreferredHandoff(profile.preferredHandoff);
    }
  }, [profile]);

  const myCases = items.filter((i) =>
    profile ? i.userId === profile.id || (i.isPreview && profile.isPreview) : false
  );

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setSaveError('Full name is required.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        campusId: campusId.trim(),
        department: department.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
        avatarColor,
        preferredHandoff,
      });
      setEditing(false);
      setSaveNotice(
        isAuthenticated
          ? 'Person profile saved to your account.'
          : 'Person profile updated in preview. Log in with your username and password to save permanently.'
      );
    } catch (err: unknown) {
      setSaveError(getErrorMessage(err, 'Unable to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const zone = CAMPUS_ZONES.find((z) => z.id === newAlertZone) || CAMPUS_ZONES[0];
    const label = newAlertLabel.trim() || `${zone.shortLabel} · New Intake Watch`;
    setAddingAlert(true);
    try {
      await onAddWatchlistAlert(zone.id, label);
      setNewAlertLabel('');
    } finally {
      setAddingAlert(false);
    }
  };

  return (
    <section aria-labelledby="profile-heading" className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 id="profile-heading" className="text-2xl font-bold tracking-tight text-[#F5F2EB]">
            Campus Person Profile &amp; Watchlist
          </h1>
          <p className="text-sm text-[#A89F91] mt-1">
            Verified person identity details, real GPS proximity coordinates, handoff preferences, and zone alerts.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {!isAuthenticated && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-medium bg-[#16161D] text-amber-300 border border-amber-500/30 rounded-lg hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0"
            >
              Log in / Sign up
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditing((prev) => !prev);
              setSaveNotice(null);
            }}
            className="px-4 py-2 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 shadow-sm shadow-amber-500/20"
          >
            {editing ? 'Cancel Edit' : 'Edit Profile Details'}
          </button>
        </div>
      </div>

      {saveNotice && (
        <div className="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>{saveNotice}</span>
        </div>
      )}

      {saveError && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
          {saveError}
        </div>
      )}

      {/* Top Split: Verified Person Information Dossier & Live GPS Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#111116] border border-amber-500/25 rounded-xl p-6 card-3d flex flex-col justify-between space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start gap-5">
            <div
              className="w-20 h-20 rounded-xl text-[#F5F2EB] font-display font-bold text-2xl flex items-center justify-center shrink-0 ring-2 ring-amber-400/50 shadow-lg shadow-amber-500/10"
              style={{ backgroundColor: avatarColor }}
              aria-hidden="true"
            >
              {getInitials(displayName)}
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-2xl font-bold text-[#F5F2EB]">{displayName}</h2>
                <span className="text-xs font-medium text-emerald-400 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Verified Person</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-xs pt-0.5">
                <div className="flex items-center gap-2 text-[#E5DEC9]">
                  <Building2 className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{department}</span>
                </div>
                <div className="flex items-center gap-2 text-amber-300 font-mono tabular-nums">
                  <BadgeCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>Campus ID: {campusId}</span>
                </div>
                <div className="flex items-center gap-2 text-[#D4CCB8]">
                  <Mail className="w-3.5 h-3.5 text-amber-400/80 shrink-0" aria-hidden="true" />
                  <span className="truncate">{profile?.email || 'maya.lin@northbridge.edu'}</span>
                </div>
                <div className="flex items-center gap-2 text-[#D4CCB8] font-mono tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-amber-400/80 shrink-0" aria-hidden="true" />
                  <span>{phone || '+1 (510) 555-0148'}</span>
                </div>
              </div>

              {bio && (
                <p className="text-xs text-[#A89F91] leading-relaxed pt-1 border-t border-amber-500/10">
                  {bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-amber-500/15 text-xs">
            <div>
              <span className="text-[#A89F91] block">Recoveries</span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                {profile?.recoveriesCount ?? 3}
              </span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Reported Cases</span>
              <span className="text-lg font-bold font-mono tabular-nums text-amber-400">
                {myCases.length}
              </span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Trust Tier</span>
              <span className="font-semibold text-[#F5F2EB] flex items-center gap-1 mt-1">
                <Shield className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>{isAuthenticated ? 'Verified SSO' : 'Active Member'}</span>
              </span>
            </div>
            <div>
              <span className="text-[#A89F91] block">Preferred Handoff</span>
              <span className="font-semibold text-[#F5F2EB] block mt-1">
                {preferredHandoff === 'smart_locker'
                  ? 'Smart Locker PIN'
                  : preferredHandoff === 'security_desk'
                  ? 'Security Desk'
                  : 'Supervised Meetup'}
              </span>
            </div>
          </div>
        </div>

        {/* Current Location & GPS Proximity Card */}
        <div className="lg:col-span-5 bg-[#111116] border border-amber-500/20 rounded-xl p-6 card-3d flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F5F2EB]">Current Location &amp; GPS</h2>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  liveLocation.enabled ? 'text-emerald-400' : 'text-amber-400/80'
                }`}
              >
                {liveLocation.enabled ? 'Tracking On' : 'Standby'}
              </span>
            </div>
            <p className="text-xs text-[#A89F91] leading-relaxed">
              Live coordinates from your device GPS to compute real-time walking distances and pinpoint reports.
            </p>
          </div>

          {liveLocation.enabled &&
          (liveLocation.deviceLatitude ?? liveLocation.latitude) !== null &&
          (liveLocation.deviceLongitude ?? liveLocation.longitude) !== null ? (
            <div className="bg-[#16161D] border border-amber-500/25 rounded-lg p-3.5 space-y-1.5 text-xs">
              <p className="font-medium text-[#F5F2EB] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  {liveLocation.isOffCampus
                    ? `Device GPS · Nearest hub: ${liveLocation.nearestZone?.shortLabel || 'Northbridge'}`
                    : liveLocation.nearestZone?.name || 'Northbridge Campus'}
                </span>
              </p>
              <p className="font-mono tabular-nums text-amber-300">
                {(liveLocation.deviceLatitude ?? liveLocation.latitude)!.toFixed(5)},{' '}
                {(liveLocation.deviceLongitude ?? liveLocation.longitude)!.toFixed(5)} · ±
                {liveLocation.accuracyMeters ?? 15}m
              </p>
              <p className="text-[#A89F91]">
                {liveLocation.sourceLabel}
                {liveLocation.distanceToZoneMeters !== null
                  ? ` · ${formatDistanceMeters(liveLocation.distanceToZoneMeters)} from nearest hub`
                  : ''}
              </p>
            </div>
          ) : (
            <div className="bg-[#16161D] border border-amber-500/15 rounded-lg p-3.5 text-xs text-[#A89F91]">
              Current location is currently paused. Enable tracking to show live GPS coordinates across feed cards and the 3D scene.
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLiveLocation}
              className={`flex-1 py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 ${
                liveLocation.enabled
                  ? 'bg-[#16161D] text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/10'
                  : 'bg-amber-500 text-[#070709] hover:bg-amber-400'
              }`}
            >
              <Crosshair className="w-4 h-4" aria-hidden="true" />
              <span>{liveLocation.enabled ? 'Pause Location' : 'Enable Current Location'}</span>
            </button>

            {liveLocation.enabled && onRefreshCurrentLocation && (
              <button
                type="button"
                onClick={onRefreshCurrentLocation}
                className="py-2.5 px-3.5 text-xs font-semibold rounded-lg bg-[#16161D] text-amber-300 border border-amber-500/30 hover:bg-amber-500/10 transition-colors whitespace-nowrap shrink-0"
              >
                Update GPS
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Inline Person Profile Editor */}
      {editing && (
        <form
          onSubmit={handleProfileSubmit}
          className="bg-[#111116] border border-amber-500/30 rounded-xl p-6 space-y-5 panel-3d-elevated"
        >
          <div className="flex items-center justify-between border-b border-amber-500/15 pb-3">
            <h2 className="text-base font-semibold text-[#F5F2EB]">Edit Person Details</h2>
            <span className="text-xs text-[#A89F91]">
              Verified attributes appear safely on case cards
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-semibold text-amber-200/90 mb-1">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              />
            </div>

            <div>
              <label htmlFor="profile-campus-id" className="block text-xs font-semibold text-amber-200/90 mb-1">
                Campus / Badge ID
              </label>
              <input
                id="profile-campus-id"
                type="text"
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              />
            </div>

            <div>
              <label htmlFor="profile-dept" className="block text-xs font-semibold text-amber-200/90 mb-1">
                Department / Affiliation
              </label>
              <input
                id="profile-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              />
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-xs font-semibold text-amber-200/90 mb-1">
                Recovery Contact Phone (private)
              </label>
              <input
                id="profile-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              />
            </div>

            <div>
              <label htmlFor="profile-handoff" className="block text-xs font-semibold text-amber-200/90 mb-1">
                Preferred Recovery Handoff
              </label>
              <select
                id="profile-handoff"
                value={preferredHandoff}
                onChange={(e) =>
                  setPreferredHandoff(
                    e.target.value as 'smart_locker' | 'security_desk' | 'supervised_meetup'
                  )
                }
                className="w-full px-3 py-2 text-sm bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
              >
                <option value="smart_locker">Smart Locker PIN (24/7)</option>
                <option value="security_desk">Campus Security Desk</option>
                <option value="supervised_meetup">Supervised Quad Meetup</option>
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-amber-200/90 mb-2">
                Profile Accent Color
              </span>
              <div className="flex items-center gap-2">
                {AVATAR_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setAvatarColor(hex)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${
                      avatarColor === hex ? 'border-amber-300 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="profile-bio" className="block text-xs font-semibold text-amber-200/90 mb-1">
              Campus Bio &amp; Frequent Zones
            </label>
            <textarea
              id="profile-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 text-xs font-medium text-[#D4CCB8] bg-[#16161D] border border-amber-500/20 rounded-lg hover:bg-[#1E1E28]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Person Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Bottom Split: Zone Watchlist Subscriptions & My Reported Cases */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-[#111116] border border-amber-500/20 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#F5F2EB]">
                Zone Watchlist &amp; Alerts ({watchlistAlerts.length})
              </h2>
            </div>
          </div>

          <form onSubmit={handleCreateAlert} className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Select campus zone to watch"
              value={newAlertZone}
              onChange={(e) => setNewAlertZone(e.target.value)}
              className="px-3 py-2 text-xs bg-[#16161D] text-[#F5F2EB] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
            >
              {CAMPUS_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.shortLabel}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newAlertLabel}
              onChange={(e) => setNewAlertLabel(e.target.value)}
              placeholder="Alert label (e.g. AirPods or Keys)"
              aria-label="Watchlist alert label"
              className="flex-1 px-3 py-2 text-xs bg-[#16161D] text-[#F5F2EB] placeholder:text-[#787163] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
            />
            <button
              type="submit"
              disabled={addingAlert}
              className="px-3.5 py-2 text-xs font-semibold bg-amber-500 text-[#070709] rounded-lg hover:bg-amber-400 disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Alert</span>
            </button>
          </form>

          <div className="divide-y divide-amber-500/10">
            {watchlistAlerts.length === 0 ? (
              <p className="text-xs text-[#A89F91] py-4">
                No active zone alerts yet. Add one above to receive instant notifications when new Found reports match.
              </p>
            ) : (
              watchlistAlerts.map((alert) => {
                const z = CAMPUS_ZONES.find((cz) => cz.id === alert.zoneId);
                return (
                  <div
                    key={alert.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F5F2EB]">{alert.label}</p>
                      <p className="text-[#A89F91] mt-0.5">
                        {z?.shortLabel || alert.zoneId} · Proximity alerts{' '}
                        {alert.notifyLiveLocation ? 'enabled' : 'paused'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlistAlert(alert.id)}
                      aria-label={`Remove alert ${alert.label}`}
                      className="p-1.5 text-[#A89F91] hover:text-rose-400 rounded-md hover:bg-rose-500/15 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#111116] border border-amber-500/20 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#F5F2EB]">
                Personal Intake History ({myCases.length})
              </h2>
            </div>
          </div>

          <div className="divide-y divide-amber-500/10">
            {myCases.length === 0 ? (
              <p className="text-xs text-[#A89F91] py-4">
                No cases submitted under this person profile yet.
              </p>
            ) : (
              myCases.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#F5F2EB] truncate">{item.title}</p>
                    <p className="text-[#A89F91] mt-0.5 font-mono tabular-nums">
                      {item.caseCode} · {item.type.toUpperCase()} · {item.locationName}
                    </p>
                  </div>
                  <span className="font-semibold text-amber-400 capitalize whitespace-nowrap shrink-0">
                    {item.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
