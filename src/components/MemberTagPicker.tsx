import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Plus, X } from 'lucide-react';

interface MemberTagPickerProps {
  idPrefix: string;
  label: string;
  helperText?: string;
  suggestions: readonly string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  maxItems?: number;
}

export function MemberTagPicker({
  idPrefix,
  label,
  helperText,
  suggestions,
  selected,
  onChange,
  placeholder = 'Add your own...',
  maxItems = 20,
}: MemberTagPickerProps) {
  const [customDraft, setCustomDraft] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);

  const normalizedSelected = new Set(selected.map((s) => s.toLowerCase()));

  const customTags = selected.filter(
    (tag) => !suggestions.some((sug) => sug.toLowerCase() === tag.toLowerCase()),
  );

  const toggleTag = (tag: string) => {
    const key = tag.toLowerCase();
    if (normalizedSelected.has(key)) {
      onChange(selected.filter((item) => item.toLowerCase() !== key));
      return;
    }
    if (selected.length >= maxItems) return;
    onChange([...selected, tag]);
  };

  const handleAddCustom = () => {
    const cleaned = customDraft.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!cleaned) {
      setAddingCustom(false);
      return;
    }
    if (!normalizedSelected.has(cleaned.toLowerCase()) && selected.length < maxItems) {
      onChange([...selected, cleaned]);
    }
    setCustomDraft('');
    setAddingCustom(false);
  };

  return (
    <div className="space-y-2.5" data-testid={`${idPrefix}-picker`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-extrabold text-[#0A0A0A]">{label}</p>
        {selected.length > 0 && (
          <span className="text-[11px] font-bold text-[#5C5C5C] tabular-nums">
            {selected.length} selected
          </span>
        )}
      </div>
      {helperText && (
        <p className="text-xs text-[#5C5C5C] -mt-1">{helperText}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {suggestions.map((item) => {
          const isSelected = normalizedSelected.has(item.toLowerCase());
          return (
            <motion.button
              key={item}
              type="button"
              whileTap={{ scale: 0.94 }}
              animate={isSelected ? { scale: [0.96, 1.05, 1] } : { scale: 1 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              aria-pressed={isSelected}
              data-testid={`${idPrefix}-chip-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              onClick={() => toggleTag(item)}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                isSelected
                  ? 'bg-[#FFC20E] text-[#0A0A0A] border-[#FFC20E] shadow-[0_3px_10px_rgba(255,194,14,0.35)]'
                  : 'bg-white text-[#0A0A0A] border-[#0A0A0A]/12 hover:border-[#0A0A0A]/30 hover:bg-[#FAFAF7]'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />}
              <span>{item}</span>
            </motion.button>
          );
        })}

        {/* User-added custom tags */}
        {customTags.map((tag) => (
          <motion.button
            key={tag}
            type="button"
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            whileTap={{ scale: 0.94 }}
            aria-label={`Remove ${tag}`}
            onClick={() => toggleTag(tag)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#FFC20E] text-[#0A0A0A] border border-[#FFC20E] shadow-[0_3px_10px_rgba(255,194,14,0.35)]"
          >
            <span>{tag}</span>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.button>
        ))}

        {/* Add your own trigger or inline input */}
        {!addingCustom ? (
          <button
            type="button"
            data-testid={`${idPrefix}-add-custom-btn`}
            disabled={selected.length >= maxItems}
            onClick={() => setAddingCustom(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold border border-dashed border-[#0A0A0A]/25 text-[#5C5C5C] hover:text-[#0A0A0A] hover:border-[#0A0A0A]/50 bg-[#FAFAF7] transition-colors disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add your own
          </button>
        ) : (
          <div className="inline-flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              maxLength={60}
              value={customDraft}
              onChange={(e) => setCustomDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                } else if (e.key === 'Escape') {
                  setCustomDraft('');
                  setAddingCustom(false);
                }
              }}
              placeholder={placeholder}
              data-testid={`${idPrefix}-custom-input`}
              aria-label={`Add custom ${label.toLowerCase()}`}
              className="min-h-[38px] w-44 px-3.5 py-1.5 rounded-full border border-[#0A0A0A] bg-white text-xs font-semibold text-[#0A0A0A] focus:outline-none"
            />
            <button
              type="button"
              data-testid={`${idPrefix}-custom-save-btn`}
              onClick={handleAddCustom}
              className="min-h-[38px] px-3.5 rounded-full bg-[#0A0A0A] text-white text-xs font-bold hover:bg-[#1E1E1E] transition-colors"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomDraft('');
                setAddingCustom(false);
              }}
              aria-label="Cancel custom entry"
              className="min-h-[38px] w-9 rounded-full flex items-center justify-center text-[#5C5C5C] hover:bg-[#0A0A0A]/[0.06]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
