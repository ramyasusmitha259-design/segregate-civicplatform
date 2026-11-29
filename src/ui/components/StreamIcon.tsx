import React from 'react';
import { WasteStreamId } from '../../core/types/waste';
import { Apple, RefreshCw, ShieldAlert, AlertTriangle } from 'lucide-react';

interface StreamIconProps {
  streamId: WasteStreamId;
  className?: string;
  size?: number;
}

export const StreamIcon: React.FC<StreamIconProps> = ({ streamId, className = '', size = 28 }) => {
  switch (streamId) {
    case 'wet':
      return <Apple size={size} className={className} aria-label="Wet Waste symbol" />;
    case 'dry':
      return <RefreshCw size={size} className={className} aria-label="Dry Waste recyclable symbol" />;
    case 'sanitary':
      return <ShieldAlert size={size} className={className} aria-label="Sanitary Waste symbol" />;
    case 'special_care':
      return <AlertTriangle size={size} className={className} aria-label="Special Care hazardous waste symbol" />;
    default:
      return <RefreshCw size={size} className={className} />;
  }
};
