import React from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { AppMode } from '../types/circuit';

interface ModeSwitcherProps {
  mode: AppMode;
  suggestedMode: AppMode;
  onChange: (mode: AppMode) => void;
}

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({
  mode,
  suggestedMode,
  onChange,
}) => {
  return (
    <div className="mode-switcher" role="group" aria-label="Interface layout mode">
      <button
        type="button"
        className={`mode-btn ${mode === 'laptop' ? 'active' : ''}`}
        onClick={() => onChange('laptop')}
        title={suggestedMode === 'laptop' ? 'Suggested for your screen width' : 'Switch to Laptop LTspice-style mode'}
      >
        <Monitor size={14} />
        <span>Laptop</span>
        {suggestedMode === 'laptop' && <span className="mode-dot" aria-label="Auto-suggested" />}
      </button>
      <button
        type="button"
        className={`mode-btn ${mode === 'mobile' ? 'active' : ''}`}
        onClick={() => onChange('mobile')}
        title={suggestedMode === 'mobile' ? 'Suggested for your screen width' : 'Switch to Mobile touch-first mode'}
      >
        <Smartphone size={14} />
        <span>Mobile</span>
        {suggestedMode === 'mobile' && <span className="mode-dot" aria-label="Auto-suggested" />}
      </button>
    </div>
  );
};
