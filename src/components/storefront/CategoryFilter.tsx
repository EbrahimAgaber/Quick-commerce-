import React from 'react';
import { BrandTheme } from '../../types/store';

interface CategoryFilterProps {
  categories: string[];
  activeCategory: string;
  onSelectCategory: (category: string) => void;
  categoryCounts: Record<string, number>;
  brandTheme?: BrandTheme;
}

export const CategoryFilter: React.FC<CategoryFilterProps> = ({
  categories,
  activeCategory,
  onSelectCategory,
  categoryCounts,
  brandTheme,
}) => {
  const brand = brandTheme || {
    primaryColor: '#0F172A',
    accentColor: '#2563EB',
    highlightColor: '#86EFAC',
    backgroundColor: '#F8FAFC',
    neutralColor: '#E2E8F0',
    textColor: '#0F172A',
  };

  return (
    <div className="relative mb-3 sm:mb-4">
      <div
        className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1 px-0.5"
        style={{ scrollSnapType: 'x proximity' }}
      >
        {/* All Products Tab */}
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          style={{
            backgroundColor: activeCategory === 'all' ? brand.primaryColor : '#FFFFFF',
            borderColor: activeCategory === 'all' ? brand.primaryColor : brand.neutralColor,
            scrollSnapAlign: 'start',
          }}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 flex items-center gap-2 border active:scale-95 cursor-pointer ${
            activeCategory === 'all'
              ? 'text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-50 hover:border-slate-300'
          }`}
        >
          <span>جميع الأقسام</span>
          <span
            className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md leading-none"
            style={{
              backgroundColor: activeCategory === 'all' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.06)',
              color: activeCategory === 'all' ? '#FFFFFF' : brand.textColor,
            }}
          >
            {categoryCounts['all'] || 0}
          </span>
        </button>

        {/* Dynamic Categories */}
        {categories.map((cat) => {
          const isActive = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              style={{
                backgroundColor: isActive ? brand.primaryColor : '#FFFFFF',
                borderColor: isActive ? brand.primaryColor : brand.neutralColor,
                scrollSnapAlign: 'start',
              }}
              className={`min-h-[42px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 flex items-center gap-2 border active:scale-95 cursor-pointer ${
                isActive
                  ? 'text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              <span className="whitespace-nowrap">{cat}</span>
              {categoryCounts[cat] !== undefined && (
                <span
                  className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md leading-none"
                  style={{
                    backgroundColor: isActive ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.06)',
                    color: isActive ? '#FFFFFF' : brand.textColor,
                  }}
                >
                  {categoryCounts[cat]}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
