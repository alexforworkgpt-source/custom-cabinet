import { usePermissionStore } from '@/store/permissions';
import axios from 'axios';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminSettingsApi } from '../../api/adminSettings';
import { useToast } from '../Toast';
import { getLocalizedApiErrorMessage } from '../../utils/api-error-display';

/**
 * Save and reset for the settings lists. A refused change is shown, not
 * swallowed: 403 for a critical key edited by a delegated admin, 409 for a
 * key pinned in .env, 400 for an unsafe value.
 */
export function useSettingMutations() {
  const canEdit = usePermissionStore((state) => state.hasPermission('settings:edit'));
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const onError = (err: unknown) => {
    const response = axios.isAxiosError(err) ? err.response : undefined;
    const detail: unknown = response?.data?.detail;
    let message = getLocalizedApiErrorMessage(err, t('common.error'), t);
    if (typeof detail === 'string') {
      if (response?.status === 409 && detail.includes('is fixed in the environment (.env)')) {
        message = t('admin.settings.envLockedHint');
      } else if (
        response?.status === 400 &&
        /^[A-Z0-9_]+: (invalid URL|URL |webhook path |path must )/.test(detail)
      ) {
        message = t('admin.settings.invalidCriticalUrl');
      }
    }
    showToast({ type: 'error', message });
  };
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['admin-settings'] });

  const updateSettingMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string | boolean }) =>
      adminSettingsApi.updateSetting(key, value),
    onSettled,
    onError,
  });

  const resetSettingMutation = useMutation({
    mutationFn: (key: string) => adminSettingsApi.resetSetting(key),
    onSettled,
    onError,
  });

  return { canEdit, updateSettingMutation, resetSettingMutation };
}
