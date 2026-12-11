/** Emirates for group settings and the group finder, with names in the app's language. */
import { t } from '../i18n';

export const GROUP_EMIRATES = ['abu-dhabi', 'dubai', 'sharjah', 'ajman', 'umm-al-quwain', 'ras-al-khaimah', 'fujairah'];
export const emirateName = (slug) => (slug ? t(`emirate.${slug}`) : '');
