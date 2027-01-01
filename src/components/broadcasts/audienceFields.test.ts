import { createInstance } from 'i18next';
import { expect, it } from 'vitest';
import ru from '../../locales/ru.json';
import en from '../../locales/en.json';
import fa from '../../locales/fa.json';
import zh from '../../locales/zh.json';
import { buildAudienceFields } from './audienceFields';

const locales = { ru, en, fa, zh };
const labels = {
  ru: ['Полная', 'Тег полной подписки'],
  en: ['Full', 'Full Subscription Tag'],
  fa: ['کامل', 'برچسب اشتراک کامل'],
  zh: ['完整', '完整订阅标签'],
};

it.each(Object.keys(locales) as (keyof typeof locales)[])(
  'keeps the paid filter value and distinguishes full from trial in %s',
  async (language) => {
    const i18n = createInstance();
    await i18n.init({
      lng: language,
      fallbackLng: false,
      resources: { [language]: { translation: locales[language] } },
    });
    const [full, tag] = labels[language];
    for (const channel of ['telegram', 'email'] as const) {
      const values = buildAudienceFields(i18n.t, channel, []).find(
        (item) => item.field === 'subscription_type',
      )?.values;
      expect(values).toEqual([
        { value: 'trial', label: i18n.t('admin.broadcasts.atomic.trial') },
        { value: 'paid', label: full },
      ]);
      expect(values?.[0].label).not.toBe(full);
    }
    expect(i18n.t('admin.settings.settingNames.Paid Subscription User Tag')).toBe(tag);
    expect(
      i18n.t('admin.bulkActions.deleteSubscription.activePaidWarning', { count: 3, total: 7 }),
    ).toMatch(/3.*7|7.*3/);
  },
);
