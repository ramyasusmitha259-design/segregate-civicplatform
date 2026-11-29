import React from 'react';
import { voiceManager } from '../voice/VoiceFeedbackManager';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'audio';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  playAudioCue?: boolean;
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  playAudioCue = true,
  isLoading = false,
  className = '',
  onClick,
  disabled,
  ...props
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || isLoading) return;
    if (playAudioCue) {
      voiceManager.playCue({ id: 'btn_click', name: 'click', soundType: 'scan_beep', frequencyHz: 650, durationMs: 60 });
    }
    onClick?.(e);
  };

  const baseStyles =
    'relative inline-flex items-center justify-center font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 disabled:opacity-50 disabled:pointer-events-none select-none rounded-xl';

  const sizeStyles = {
    sm: 'min-h-[44px] px-3.5 py-2 text-xs',
    md: 'min-h-[48px] px-4 py-2.5 text-sm',
    lg: 'min-h-[52px] px-6 py-3.5 text-base font-semibold',
  };

  const variantStyles = {
    primary: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-sm shadow-emerald-500/20',
    secondary: 'bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700/60',
    outline: 'bg-transparent text-slate-200 border border-slate-700 hover:bg-slate-800/60',
    danger: 'bg-red-500 text-white hover:bg-red-600 shadow-sm shadow-red-500/20',
    audio: 'bg-indigo-600/90 text-white hover:bg-indigo-500 border border-indigo-400/30',
  };

  const widthStyle = fullWidth ? 'w-full' : '';

  return (
    <button
      onClick={handleClick}
      disabled={disabled || isLoading}
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${widthStyle} ${className}`}
      {...props}
    >
      {isLoading ? (
        <span className="flex items-center gap-2">
          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
          <span className="whitespace-nowrap truncate">{children}</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-2 whitespace-nowrap truncate">
          {children}
        </span>
      )}
    </button>
  );
};
