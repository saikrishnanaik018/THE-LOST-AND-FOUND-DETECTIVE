import React from 'react';
import type { UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

export type ActiveView = 'feed' | 'map' | 'intake' | 'security' | 'profile';

export const NAV_LINKS: ReadonlyArray<{ id: ActiveView; label: string }> = [
  { id: 'feed', label: 'Live Feed' },
  { id: 'map', label: 'GPS Map' },
  { id: 'intake', label: 'Report Item' },
  { id: 'security', label: 'Security Desk' },
  { id: 'profile', label: 'Profile' },
];

export interface AppHeaderProps {
  activeView: ActiveView;
  authUser: UserProfile | null;
  onNavigate: (view: ActiveView) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

/**
 * Sticky 3-zone top navigation bar with desktop links and scrollable mobile navigation row.
 */
export const AppHeader: React.FC<AppHeaderProps> = React.memo(
  ({ activeView, authUser, onNavigate, onOpenAuth, onSignOut }) => (
    <header className="bg-[#0B0B0F]/98 backdrop-blur-md border-b border-amber-500/20 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
        <button
          type="button"
          onClick={() => onNavigate('feed')}
          className="inline-flex items-center gap-2 text-sm sm:text-lg font-bold tracking-tight min-w-0 text-left"
        >
          <BrandLogo size={26} className="shrink-0" />
          <span className="gold-shimmer-text truncate">The Lost &amp; Found Detective</span>
        </button>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {NAV_LINKS.map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => onNavigate(nav.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeView === nav.id
                  ? 'text-amber-400 border-amber-400 font-semibold'
                  : 'text-[#A89F91] border-transparent hover:text-[#F5F2EB]'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          {authUser ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-medium text-[#F5F2EB] bg-[#16161C] border border-amber-500/30 rounded-lg hover:bg-[#1F1F27] transition-colors whitespace-nowrap max-w-[140px] sm:max-w-[240px] truncate block"
            >
              Log out (@{authUser.username || authUser.displayName?.split(' ')[0] || 'member'})
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-[#09090B] bg-gradient-to-r from-amber-400 to-yellow-500 rounded-lg hover:from-amber-300 hover:to-yellow-400 transition-all shadow-sm whitespace-nowrap shrink-0"
            >
              Log in / Sign up
            </button>
          )}
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-amber-500/15 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto text-xs font-medium"
      >
        {NAV_LINKS.map((nav) => (
          <button
            key={nav.id}
            type="button"
            onClick={() => onNavigate(nav.id)}
            className={`px-2.5 py-1.5 rounded-md whitespace-nowrap shrink-0 ${
              activeView === nav.id
                ? 'bg-amber-500/15 text-amber-300 font-semibold border border-amber-500/30'
                : 'text-[#A89F91]'
            }`}
          >
            {nav.label}
          </button>
        ))}
      </nav>
    </header>
  )
);

AppHeader.displayName = 'AppHeader';
