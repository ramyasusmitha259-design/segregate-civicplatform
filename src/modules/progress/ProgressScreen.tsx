import React, { useState, useEffect } from 'react';
import { Award, Calendar, Volume2, VolumeX, TrendingUp, Sparkles, CheckCircle, Square, ShieldCheck } from 'lucide-react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { User as FirebaseUser } from 'firebase/auth';
import { db, auth } from '../../lib/firebase/config';
import { IndianLanguageCode } from '../../core/types/language';
import { useVoicePlayback } from '../../ui/voice/useVoicePlayback';
import { voiceManager } from '../../ui/voice/VoiceFeedbackManager';

interface ProgressScreenProps {
  householdName: string;
  language?: IndianLanguageCode;
  user?: FirebaseUser | null;
}

function computeConsecutiveDayStreak(timestamps: Array<unknown>): number {
  const uniqueDayKeys = new Set<string>();
  timestamps.forEach((raw) => {
    if (!raw) return;
    let dateObj: Date | null = null;
    if (typeof raw === 'string' || typeof raw === 'number') {
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) dateObj = parsed;
    } else if (typeof raw === 'object' && raw !== null && typeof (raw as any).toDate === 'function') {
      const parsed = (raw as any).toDate();
      if (parsed instanceof Date && !isNaN(parsed.getTime())) dateObj = parsed;
    }
    if (dateObj) {
      const yyyy = dateObj.getFullYear();
      const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
      const dd = String(dateObj.getDate()).padStart(2, '0');
      uniqueDayKeys.add(`${yyyy}-${mm}-${dd}`);
    }
  });

  if (uniqueDayKeys.size === 0) return 0;

  // Sort unique local calendar days descending and count contiguous daily streak
  const sortedDays = Array.from(uniqueDayKeys).sort().reverse();
  let streak = 1;
  for (let i = 0; i < sortedDays.length - 1; i++) {
    const curr = new Date(`${sortedDays[i]}T00:00:00`);
    const next = new Date(`${sortedDays[i + 1]}T00:00:00`);
    const diffDays = Math.round((curr.getTime() - next.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export const ProgressScreen: React.FC<ProgressScreenProps> = ({ householdName, language = 'en', user }) => {
  const [stats, setStats] = useState({
    claimedCount: 0,
    verifiedCount: 0,
    streakDays: 0,
  });

  const promptId = 'progress_summary';
  const { isSpeaking, activePromptId, isMuted, speak, stopSpeaking } = useVoicePlayback();
  const isProgressSpeaking = isSpeaking && activePromptId === promptId;

  useEffect(() => {
    const activeUser = user !== undefined ? user : auth?.currentUser;

    const readLocalStorage = () => {
      try {
        const stored = localStorage.getItem('sortwise_local_actions');
        if (stored) {
          const list = JSON.parse(stored);
          const safeList = Array.isArray(list) ? list : [];
          const timestamps = safeList.map((item: any) => item?.timestamp || item?.createdAt || item?.claimedAt);
          setStats({
            claimedCount: safeList.length,
            verifiedCount: 0,
            streakDays: computeConsecutiveDayStreak(timestamps),
          });
        } else {
          setStats({
            claimedCount: 0,
            verifiedCount: 0,
            streakDays: 0,
          });
        }
      } catch {
        // Safe fallback
      }
    };

    if (!db || !activeUser) {
      readLocalStorage();
      const handleSynced = () => readLocalStorage();
      window.addEventListener('sortwise:actions_synced', handleSynced);
      return () => {
        window.removeEventListener('sortwise:actions_synced', handleSynced);
      };
    }

    try {
      const q = query(collection(db, 'wasteActions'), where('userId', '==', activeUser.uid));
      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          let claimed = 0;
          let verified = 0;
          const timestamps: Array<unknown> = [];
          snapshot.forEach((doc) => {
            const data = doc.data();
            if (data.actionClaimed || data.streamId) {
              claimed++;
              timestamps.push(data.timestamp || data.createdAt || data.claimedAt);
            }
            if (data.verified) verified++;
          });
          setStats({
            claimedCount: claimed,
            verifiedCount: verified,
            streakDays: computeConsecutiveDayStreak(timestamps),
          });
        },
        () => {
          // Keep fallback on permissions or error
          readLocalStorage();
        }
      );

      const handleSynced = () => {
        // Snapshot updates automatically on Firestore commit, but refresh local fallback as safety
      };
      window.addEventListener('sortwise:actions_synced', handleSynced);

      return () => {
        unsubscribe();
        window.removeEventListener('sortwise:actions_synced', handleSynced);
      };
    } catch {
      readLocalStorage();
    }
  }, [user]);

  const progressAnnouncements: Record<IndianLanguageCode, { text: string; langTag: string }> = {
    en: {
      text: `Your household has logged ${stats.claimedCount} segregation actions. ${stats.verifiedCount} have been independently verified.`,
      langTag: 'en-IN',
    },
    te: {
      text: `మీ కుటుంబం ${stats.claimedCount} చెత్త వేరుచేసే పనులను నమోదు చేసింది. ${stats.verifiedCount} ధృవీకరించబడ్డాయి.`,
      langTag: 'te-IN',
    },
    hi: {
      text: `आपके परिवार ने ${stats.claimedCount} कचरा पृथक्करण दर्ज किया है। ${stats.verifiedCount} सत्यापित किए गए हैं।`,
      langTag: 'hi-IN',
    },
  };

  const handleToggleAnnounce = async () => {
    if (isProgressSpeaking) {
      stopSpeaking();
      return;
    }

    voiceManager.playCue({ id: 'btn_click', name: 'click', soundType: 'scan_beep', frequencyHz: 800, durationMs: 40 });
    const announcement = progressAnnouncements[language] || progressAnnouncements.en;
    await speak(announcement.text, announcement.langTag, promptId);
  };

  return (
    <div className="space-y-5 pb-24">
      {/* Top Header */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-lg font-bold text-white">Household Progress & Habit Audit</h1>
          <p className="text-xs text-slate-400">Strictly separates self-claimed sorting from verified audits</p>
        </div>
        <button
          type="button"
          onClick={handleToggleAnnounce}
          aria-label={isProgressSpeaking ? 'Stop progress announcement' : 'Listen to progress summary'}
          className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-all ${
            isProgressSpeaking
              ? 'bg-emerald-500 text-slate-950 border-emerald-400 animate-pulse'
              : isMuted
              ? 'bg-slate-800/40 text-slate-500 border-slate-700/40'
              : 'bg-slate-800 text-emerald-400 border-slate-700 hover:bg-slate-700'
          }`}
        >
          {isProgressSpeaking ? <Square size={16} className="fill-current" /> : isMuted ? <VolumeX size={18} /> : <Volume2 size={20} />}
        </button>
      </div>

      {/* Real Metric Foundation (Distinguishing Claimed vs Verified) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <Calendar size={16} className="text-emerald-400" />
            <span>Actions Claimed</span>
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.claimedCount} <span className="text-xs font-normal text-slate-400">self-logged</span>
          </div>
        </div>

        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <CheckCircle size={16} className="text-sky-400" />
            <span>Actions Verified</span>
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">
            {stats.verifiedCount} <span className="text-xs font-normal text-slate-400">audited</span>
          </div>
        </div>
      </div>

      {/* Zero State / Activity Feed */}
      {stats.claimedCount === 0 ? (
        <div className="rounded-3xl bg-slate-900 border border-slate-800 p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 mx-auto flex items-center justify-center text-slate-400">
            <TrendingUp size={24} />
          </div>
          <div className="text-sm font-semibold text-slate-200">No Segregation Actions Recorded Yet</div>
          <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
            As your household uses the scanner and confirms waste segregation, genuine actions will be audited and logged here.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Auditable Behavior Log</span>
            <span className="text-[11px] text-slate-400">{stats.claimedCount} Total Records</span>
          </div>
          <div className="p-3 rounded-2xl bg-slate-800/50 border border-slate-700/60 text-xs text-slate-300 space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold">
              <ShieldCheck size={16} />
              <span>Integrity Principle</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Confirmations are logged as &ldquo;claimed actions&rdquo;. Independent verification requires municipal collection audit or household peer check. No simulated analytics are generated.
            </p>
          </div>
        </div>
      )}

      {/* Daily Habit Guidance */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-950/40 to-slate-900 border border-emerald-900/30 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
          <Sparkles size={16} />
          <span>Behavior Architecture (V1 Foundation)</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Daily segregation records will build household behavior profiles in V1.5, identifying repeated contamination mistakes (e.g. food-soiled packaging) to provide targeted visual learning.
        </p>
      </div>

      {/* Household Unit Indicator */}
      <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-800/40 border border-slate-700/50 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <Award size={16} className="text-amber-400" />
          <span>Tracking Household: {householdName}</span>
        </div>
      </div>
    </div>
  );
};
