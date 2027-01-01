import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export type EditorTab = 'settings' | 'thresholds' | 'prizes' | 'notifications';
export const editorTabs: EditorTab[] = ['settings', 'thresholds', 'prizes', 'notifications'];

export function RaffleEditorTabs({
  value,
  onChange,
  disabled,
}: {
  value: EditorTab;
  onChange: (value: EditorTab) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="scrollbar-hide flex gap-1 overflow-x-auto rounded-xl bg-dark-800/30 p-1">
      {editorTabs.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-pressed={tab === value}
          disabled={disabled}
          onClick={() => onChange(tab)}
          className={cn(
            'shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-xs font-medium transition-colors sm:text-sm',
            tab === value ? 'bg-dark-700/60 text-dark-100' : 'text-dark-400 hover:text-dark-300',
          )}
        >
          {t(`admin.raffles.editTabs.${tab}`)}
        </button>
      ))}
    </div>
  );
}
