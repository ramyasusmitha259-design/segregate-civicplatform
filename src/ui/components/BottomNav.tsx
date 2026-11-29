import React from 'react';
import { Home, Camera, BookOpen, TrendingUp, User } from 'lucide-react';
import { voiceManager } from '../voice/VoiceFeedbackManager';

export type AppRoute = 'home' | 'scan' | 'learn' | 'progress' | 'profile';

interface BottomNavProps {
  currentRoute: AppRoute;
  onRouteChange: (route: AppRoute) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentRoute, onRouteChange }) => {
  const navItems: { route: AppRoute; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
    { route: 'home', label: 'Home', icon: Home },
    { route: 'scan', label: 'Scan', icon: Camera },
    { route: 'learn', label: 'Learn', icon: BookOpen },
    { route: 'progress', label: 'Progress', icon: TrendingUp },
    { route: 'profile', label: 'Profile', icon: User },
  ];

  const handleNav = (route: AppRoute, label: string) => {
    voiceManager.playCue({ id: 'nav_tap', name: 'nav', soundType: 'scan_beep', frequencyHz: 600, durationMs: 40 });
    onRouteChange(route);
  };

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800/80 px-2 max-w-md mx-auto"
    >
      <div className="grid grid-cols-5 items-center h-16 pb-safe">
        {navItems.map((item) => {
          const isActive = currentRoute === item.route;
          const Icon = item.icon;
          const isScan = item.route === 'scan';

          if (isScan) {
            return (
              <button
                key={item.route}
                onClick={() => handleNav(item.route, item.label)}
                aria-label="Open Camera Scan"
                aria-current={isActive ? 'page' : undefined}
                className="flex flex-col items-center justify-center -mt-4 group min-h-[48px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-2xl"
              >
                <div
                  className={`w-13 h-13 rounded-2xl flex items-center justify-center shadow-lg transition-all duration-150 active:scale-95 ${
                    isActive
                      ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/25 ring-2 ring-emerald-300 scale-105'
                      : 'bg-slate-800/90 text-slate-400 border border-slate-700/80 shadow-md group-hover:bg-slate-700 group-hover:text-slate-200 group-hover:border-slate-600'
                  }`}
                >
                  <Icon size={24} className={isActive ? 'text-slate-950' : 'text-slate-400 group-hover:text-slate-200'} />
                </div>
                <span className={`text-[10px] font-medium tracking-tight mt-1 transition-colors duration-150 ${isActive ? 'text-emerald-400 font-semibold' : 'text-slate-400 group-hover:text-slate-300'}`}>
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.route}
              onClick={() => handleNav(item.route, item.label)}
              aria-label={`Go to ${item.label}`}
              aria-current={isActive ? 'page' : undefined}
              className="flex flex-col items-center justify-center min-h-[44px] py-1 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-xl"
            >
              <div
                className={`p-1 rounded-xl transition-all duration-150 ${
                  isActive
                    ? 'bg-emerald-500/10 text-emerald-400 scale-105'
                    : 'text-slate-400 group-hover:text-slate-200'
                }`}
              >
                <Icon size={20} />
              </div>
              <span className={`text-[10px] font-medium tracking-tight mt-0.5 transition-colors duration-150 ${isActive ? 'text-emerald-400 font-semibold' : 'text-slate-400 group-hover:text-slate-300'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
