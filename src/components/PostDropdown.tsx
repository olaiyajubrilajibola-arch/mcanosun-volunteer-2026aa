import { useMemo, useRef, useState } from 'react';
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
  loadErrorDetail?: string;
  onRetry?: () => void;
  defaultOpen?: boolean;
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
  loadErrorDetail = '',
  onRetry,
  defaultOpen = false,
}: PostDropdownProps) {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);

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

  const handleSelect = (postId: number | null) => {
    onChange(postId);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const emptyState = !loading && posts.length === 0;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-semibold text-[#0C2217]">
          {label}
        </label>
        {allowClear && selectedPost && (
          <button
            type="button"
            onClick={() => handleSelect(null)}
            className="text-xs font-semibold text-[#0D6E3F] hover:underline"
          >
            Clear choice
          </button>
        )}
      </div>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`mt-1.5 flex min-h-[50px] w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-base transition-colors focus:outline-none ${
          open
            ? 'border-[#0D6E3F] bg-white ring-2 ring-[#0D6E3F]/15'
            : 'border-[#C6D2C9] bg-[#FAFBF9] hover:border-[#0D6E3F]'
        }`}
      >
        <span className="min-w-0 flex-1">
          {loading && posts.length === 0 ? (
            <span className="text-[#43574C]">Loading available posts…</span>
          ) : selectedPost ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-[#0C2217]">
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

      {emptyState && !open && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5C97B] bg-[#FBF6E8] px-3.5 py-2.5 text-xs text-[#6B4E00]">
          <div className="min-w-0 flex-1">
            <p>
              {loadError
                ? 'Could not load volunteer posts. Check your connection and try again.'
                : 'No eligible volunteer posts are currently available.'}
            </p>
            {loadError && loadErrorDetail && (
              <p className="mt-0.5 text-[11px] text-[#7A6B4A]">{loadErrorDetail}</p>
            )}
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#0D6E3F] underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* In-flow expandable post list — never clipped, blocked by iframes, or closed by scroll/touch races */}
      {open && (
        <div
          id={`${id}-panel`}
          role="listbox"
          aria-labelledby={id}
          onKeyDown={handleKeyDown}
          className="mt-2 overflow-hidden rounded-xl border border-[#C6D2C9] bg-white shadow-sm"
        >
          {loading && posts.length === 0 ? (
            <div className="px-4 py-5 text-sm text-[#43574C]">Loading available volunteer posts…</div>
          ) : groupedPosts.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm text-[#43574C]">
              <div className="min-w-0 flex-1">
                <p>{loadError ? 'Unable to load volunteer posts right now.' : 'No eligible volunteer posts found.'}</p>
                {loadError && loadErrorDetail && (
                  <p className="mt-1 text-xs text-[#7A6B4A]">{loadErrorDetail}</p>
                )}
              </div>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#0D6E3F] px-3 text-xs font-semibold text-[#0D6E3F] hover:bg-[#EEF5F0]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reload posts
                </button>
              )}
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto overscroll-contain">
              {allowClear && (
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedPost === null}
                  onClick={() => handleSelect(null)}
                  className={`flex min-h-[46px] w-full items-center justify-between border-b border-[#E3EAE4] px-4 py-2.5 text-left text-sm transition-colors ${
                    selectedPost === null
                      ? 'bg-[#EEF5F0] font-semibold text-[#0D6E3F]'
                      : 'text-[#43574C] hover:bg-[#F4F8F5]'
                  }`}
                >
                  <span>{clearLabel}</span>
                  {selectedPost === null && <Check className="h-4 w-4 shrink-0 text-[#0D6E3F]" />}
                </button>
              )}

              {groupedPosts.map(([dept, deptPosts]) => (
                <div key={dept} role="group" aria-label={DEPARTMENT_NAMES[dept as DepartmentCode] ?? dept}>
                  <div className="border-b border-[#E3EAE4] bg-[#F1F5F2] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#43574C]">
                    {DEPARTMENT_NAMES[dept as DepartmentCode] ?? dept}
                  </div>
                  <div className="divide-y divide-[#F0F4F1]">
                    {deptPosts.map((post) => {
                      const status = getOptionStatus(post);
                      const disabled = status !== null;
                      const isSelected = selectedPost?.id === post.id;
                      return (
                        <button
                          key={post.id}
                          type="button"
                          role="option"
                          disabled={disabled}
                          aria-selected={isSelected}
                          onClick={() => {
                            if (!disabled) handleSelect(post.id);
                          }}
                          className={`flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors ${
                            disabled
                              ? 'cursor-not-allowed bg-[#FAFBF9] text-[#8B9B91]'
                              : isSelected
                                ? 'bg-[#EEF5F0] font-semibold text-[#0C2217]'
                                : 'text-[#0C2217] hover:bg-[#F4F8F5] active:bg-[#E7F0EA]'
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span>
                              {post.name}
                              {getGenderTag(post)}
                            </span>
                            {status ? (
                              <span className="ml-2 inline-block text-xs font-medium text-[#7A6B4A]">
                                — {status}
                              </span>
                            ) : post.applicationLimit !== null ? (
                              <span className="ml-2 inline-block text-xs font-normal text-[#5C7065] tabular-nums">
                                ({Math.max(0, post.applicationLimit - post.currentCount)} slot
                                {post.applicationLimit - post.currentCount === 1 ? '' : 's'} left)
                              </span>
                            ) : null}
                          </span>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-[#0D6E3F]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
