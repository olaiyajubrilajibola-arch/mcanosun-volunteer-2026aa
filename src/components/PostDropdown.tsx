import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, RefreshCw } from 'lucide-react';
import type { PublicPost } from '../types/api.ts';
import { DEPARTMENT_NAMES, type DepartmentCode } from '../shared/constants.ts';

const DEPARTMENT_ORDER: readonly DepartmentCode[] = ['ICT', 'DAW', 'CMP', 'WLF'];

interface PostDropdownProps {
  id: string;
  label: string;
  placeholder: string;
  posts: PublicPost[];
  value: number | null;
  onChange: (postId: number | null) => void;
  disabledPostId?: number | null;
  disabledReason?: string;
  allowClear?: boolean;
  clearLabel?: string;
  loading?: boolean;
  loadError?: boolean;
  onRetry?: () => void;
}

export function PostDropdown({
  id,
  label,
  placeholder,
  posts,
  value,
  onChange,
  disabledPostId = null,
  disabledReason = 'Already selected',
  allowClear = false,
  clearLabel = 'No second choice',
  loading = false,
  loadError = false,
  onRetry,
}: PostDropdownProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedPost = useMemo(
    () => (value !== null ? posts.find((p) => p.id === value) ?? null : null),
    [posts, value],
  );

  const groupedPosts = useMemo(() => {
    const groups = new Map<string, PublicPost[]>();
    for (const dept of DEPARTMENT_ORDER) {
      groups.set(dept, []);
    }
    for (const p of posts) {
      const list = groups.get(p.department) ?? [];
      list.push(p);
      groups.set(p.department, list);
    }
    return Array.from(groups.entries()).filter(([, list]) => list.length > 0);
  }, [posts]);

  const flatSelectable = useMemo(() => {
    const items: Array<{ id: number | null; disabled: boolean }> = [];
    if (allowClear) {
      items.push({ id: null, disabled: false });
    }
    for (const [, deptPosts] of groupedPosts) {
      for (const p of deptPosts) {
        const isDisabled = !p.available || (disabledPostId !== null && p.id === disabledPostId);
        items.push({ id: p.id, disabled: isDisabled });
      }
    }
    return items;
  }, [allowClear, disabledPostId, groupedPosts]);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  // Scroll highlighted option into view when navigating via keyboard
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const optionEls = listRef.current.querySelectorAll<HTMLButtonElement>('[data-option-index]');
    const target = Array.from(optionEls).find((el) => Number(el.dataset.optionIndex) === activeIndex);
    target?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleToggle = () => {
    if (loading) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const currentIdx = flatSelectable.findIndex((item) => item.id === (selectedPost?.id ?? null));
        setActiveIndex(currentIdx >= 0 ? currentIdx : -1);
      }
      return next;
    });
  };

  const handleSelect = (postId: number | null) => {
    onChange(postId);
    setOpen(false);
  };

  const findNextEnabled = (start: number, step: 1 | -1): number => {
    const len = flatSelectable.length;
    if (len === 0) return -1;
    let idx = start;
    for (let i = 0; i < len; i++) {
      idx = (idx + step + len) % len;
      if (!flatSelectable[idx].disabled) return idx;
    }
    return -1;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleToggle();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => findNextEnabled(prev, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => findNextEnabled(prev < 0 ? 0 : prev, -1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex >= 0 && flatSelectable[activeIndex] && !flatSelectable[activeIndex].disabled) {
        handleSelect(flatSelectable[activeIndex].id);
      }
    }
  };

  const getOptionStatus = (post: PublicPost): string | null => {
    if (!post.isOpen) return 'Closed';
    if (post.limitReached) return 'Limit reached';
    if (disabledPostId !== null && post.id === disabledPostId) return disabledReason;
    return null;
  };

  const getGenderTag = (post: PublicPost): string => {
    if (post.genderRestriction === 'male') return ' (Brothers only)';
    if (post.genderRestriction === 'female') return ' (Sisters only)';
    return '';
  };

  const emptyState = !loading && posts.length === 0;
  let runningIndex = -1;

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-sm font-semibold text-[#0C2217]">
        {label}
      </label>

      <button
        id={id}
        type="button"
        disabled={loading}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={`mt-1.5 flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-base transition-colors focus:outline-none ${
          open
            ? 'border-[#0D6E3F] bg-white ring-2 ring-[#0D6E3F]/15'
            : 'border-[#C6D2C9] bg-[#FAFBF9] hover:border-[#0D6E3F]'
        } ${loading ? 'cursor-wait opacity-75' : 'cursor-pointer'}`}
      >
        <span className="min-w-0 flex-1 truncate">
          {loading ? (
            <span className="text-[#43574C]">Loading available posts…</span>
          ) : selectedPost ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium text-[#0C2217]">
                {selectedPost.name}
                {getGenderTag(selectedPost)}
              </span>
              <span className="text-xs font-normal text-[#43574C]">
                {DEPARTMENT_NAMES[selectedPost.department as DepartmentCode] ?? selectedPost.department}
              </span>
            </span>
          ) : (
            <span className="text-[#5C7065]">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#43574C] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#0D6E3F]' : ''
          }`}
        />
      </button>

      {emptyState && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5C97B] bg-[#FBF6E8] px-3.5 py-2.5 text-xs text-[#6B4E00]">
          <span>
            {loadError
              ? 'Could not load volunteer posts. Check your connection and try again.'
              : 'No eligible volunteer posts are currently available.'}
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 font-semibold text-[#0D6E3F] underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {open && !loading && (
        <div
          id={`${id}-listbox`}
          ref={listRef}
          role="listbox"
          aria-labelledby={id}
          className="absolute left-0 right-0 z-30 mt-1.5 max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-[#C6D2C9] bg-white shadow-lg"
        >
          {allowClear && (() => {
            runningIndex += 1;
            const idx = runningIndex;
            const isSelected = selectedPost === null;
            const isActive = idx === activeIndex;
            return (
              <button
                type="button"
                role="option"
                data-option-index={idx}
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleSelect(null)}
                className={`flex min-h-[44px] w-full items-center justify-between border-b border-[#E3EAE4] px-4 py-2.5 text-left text-sm transition-colors ${
                  isSelected
                    ? 'bg-[#EEF5F0] font-semibold text-[#0D6E3F]'
                    : isActive
                      ? 'bg-[#F4F8F5] text-[#0C2217]'
                      : 'text-[#43574C] hover:bg-[#F4F8F5]'
                }`}
              >
                <span>{clearLabel}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-[#0D6E3F]" />}
              </button>
            );
          })()}

          {groupedPosts.length === 0 ? (
            <div className="px-4 py-4 text-sm text-[#43574C]">
              {loadError ? 'Unable to load posts right now.' : 'No eligible volunteer posts found.'}
            </div>
          ) : (
            groupedPosts.map(([dept, deptPosts]) => (
              <div key={dept} role="group" aria-label={DEPARTMENT_NAMES[dept as DepartmentCode] ?? dept}>
                <div className="sticky top-0 z-10 border-b border-[#E3EAE4] bg-[#F1F5F2] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#43574C]">
                  {DEPARTMENT_NAMES[dept as DepartmentCode] ?? dept}
                </div>
                <div className="divide-y divide-[#F0F4F1]">
                  {deptPosts.map((post) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const status = getOptionStatus(post);
                    const disabled = status !== null;
                    const isSelected = selectedPost?.id === post.id;
                    const isActive = idx === activeIndex && !disabled;
                    return (
                      <button
                        key={post.id}
                        type="button"
                        role="option"
                        disabled={disabled}
                        data-option-index={idx}
                        aria-selected={isSelected}
                        onMouseEnter={() => {
                          if (!disabled) setActiveIndex(idx);
                        }}
                        onClick={() => {
                          if (!disabled) handleSelect(post.id);
                        }}
                        className={`flex min-h-[46px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                          disabled
                            ? 'cursor-not-allowed bg-[#FAFBF9] text-[#8B9B91]'
                            : isSelected
                              ? 'bg-[#EEF5F0] font-semibold text-[#0C2217]'
                              : isActive
                                ? 'bg-[#F4F8F5] text-[#0C2217]'
                                : 'text-[#0C2217] hover:bg-[#F4F8F5]'
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span>
                            {post.name}
                            {getGenderTag(post)}
                          </span>
                          {status && (
                            <span className="ml-2 inline-block text-xs font-medium text-[#7A6B4A]">
                              — {status}
                            </span>
                          )}
                        </span>
                        {isSelected && <Check className="h-4 w-4 shrink-0 text-[#0D6E3F]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
