import { useMemo, useState, type KeyboardEvent } from 'react';
import { History } from 'lucide-react';
import { filterPlayerSuggestions } from '../engine/storage';

interface PlayerSuggestInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  knownNames: string[];
  excludeNames?: string[];
  placeholder?: string;
  autoFocus?: boolean;
  /**
   * When true, typing comma-separated values filters suggestions by the last token.
   */
  allowCommaList?: boolean;
  /**
   * Optional callback invoked when the user picks a suggestion while entering a single name.
   * If provided, selecting a suggestion adds it directly instead of only filling the input.
   */
  onSelectDirect?: (name: string) => void;
  className?: string;
}

export function PlayerSuggestInput({
  value,
  onChange,
  knownNames,
  excludeNames = [],
  placeholder = 'Player name',
  autoFocus = false,
  allowCommaList = false,
  onSelectDirect,
  className = '',
}: PlayerSuggestInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const { prefixTokens, currentToken } = useMemo(() => {
    if (!allowCommaList || !value.includes(',')) {
      return { prefixTokens: [] as string[], currentToken: value };
    }
    const parts = value.split(',');
    const last = parts[parts.length - 1] ?? '';
    const before = parts
      .slice(0, -1)
      .map((s) => s.trim())
      .filter(Boolean);
    return { prefixTokens: before, currentToken: last };
  }, [value, allowCommaList]);

  const effectiveExcluded = useMemo(
    () => [...excludeNames, ...prefixTokens],
    [excludeNames, prefixTokens],
  );

  // Only show suggestions when the user has typed at least 1 character in the current token
  const trimmedQuery = currentToken.trim();
  const suggestions = useMemo(() => {
    if (!trimmedQuery) return [];
    return filterPlayerSuggestions(
      knownNames,
      trimmedQuery,
      effectiveExcluded,
      6,
    );
  }, [knownNames, trimmedQuery, effectiveExcluded]);

  const showDropdown = isFocused && suggestions.length > 0;

  const commitSuggestion = (name: string) => {
    if (prefixTokens.length > 0) {
      onChange(`${[...prefixTokens, name].join(', ')}, `);
    } else if (onSelectDirect) {
      onSelectDirect(name);
      onChange('');
    } else {
      onChange(name);
    }
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) =>
        idx <= 0 ? suggestions.length - 1 : idx - 1,
      );
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      commitSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className={`relative min-w-0 flex-1 ${className}`}>
      <input
        type="text"
        value={value}
        autoFocus={autoFocus}
        autoComplete="off"
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          setIsFocused(false);
          setActiveIndex(-1);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none"
      />

      {showDropdown && (
        <ul
          role="listbox"
          className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-lg"
        >
          <li className="flex items-center gap-1.5 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
            <History className="h-3 w-3" />
            Previous players
          </li>
          {suggestions.map((name, idx) => (
            <li key={name}>
              <button
                type="button"
                onMouseDown={(e) => {
                  // Prevent input blur before click registers
                  e.preventDefault();
                  commitSuggestion(name);
                }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm font-semibold transition ${
                  idx === activeIndex
                    ? 'bg-emerald-50 text-emerald-950'
                    : 'text-stone-800 hover:bg-stone-50'
                }`}
              >
                <span>{name}</span>
                <span className="text-[11px] font-medium text-emerald-700">
                  {onSelectDirect && prefixTokens.length === 0 ? '+ Add' : 'Use'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
