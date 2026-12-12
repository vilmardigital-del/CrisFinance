import React from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { LayoutMode } from '../types';
import { BrandLogo } from './BrandLogo';

interface DeviceModeScreenProps {
  onSelectMode: (mode: LayoutMode) => void;
}

export const DeviceModeScreen: React.FC<DeviceModeScreenProps> = ({
  onSelectMode,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-7 border-b border-slate-200 flex flex-col items-center gap-3 text-center">
          <BrandLogo size="lg" />
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Escolha o modo de visualização
          </h1>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => onSelectMode('mobile')}
            className="p-5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-900 transition-colors flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer group"
          >
            <Smartphone className="w-7 h-7 text-slate-700 group-hover:text-white transition-colors" />
            <div>
              <span className="block text-sm font-semibold">Modo Celular</span>
              <span className="block text-xs text-slate-500 group-hover:text-slate-300 mt-0.5">
                Layout compacto
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('pc')}
            className="p-5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-900 transition-colors flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer group"
          >
            <Monitor className="w-7 h-7 text-slate-700 group-hover:text-white transition-colors" />
            <div>
              <span className="block text-sm font-semibold">Modo PC</span>
              <span className="block text-xs text-slate-500 group-hover:text-slate-300 mt-0.5">
                Layout completo
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
