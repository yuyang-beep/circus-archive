import type { RoleDef, RoleId } from './types.js';

// 十种角色，初始属性总和固定为10，分布 4/3/2/1（震撼/技艺/欢笑/神秘），来自《马戏团 游戏规则终稿》三、角色与初始属性
export const ROLES: Record<RoleId, RoleDef> = {
  trapeze: { id: 'trapeze', label: '空中飞人', base: { shock: 4, skill: 3, joy: 1, mystery: 2 } },
  tamer: { id: 'tamer', label: '驯兽师', base: { shock: 4, skill: 2, joy: 3, mystery: 1 } },
  strongman: { id: 'strongman', label: '大力士', base: { shock: 4, skill: 1, joy: 2, mystery: 3 } },
  tightrope: { id: 'tightrope', label: '走钢丝者', base: { shock: 2, skill: 4, joy: 1, mystery: 3 } },
  acrobat: { id: 'acrobat', label: '杂技演员', base: { shock: 3, skill: 4, joy: 2, mystery: 1 } },
  equestrian: { id: 'equestrian', label: '马术师', base: { shock: 1, skill: 4, joy: 3, mystery: 2 } },
  clown: { id: 'clown', label: '小丑', base: { shock: 1, skill: 2, joy: 4, mystery: 3 } },
  announcer: { id: 'announcer', label: '报幕人', base: { shock: 3, skill: 1, joy: 4, mystery: 2 } },
  magician: { id: 'magician', label: '魔术师', base: { shock: 2, skill: 3, joy: 1, mystery: 4 } },
  firebreather: { id: 'firebreather', label: '吞火者', base: { shock: 3, skill: 1, joy: 2, mystery: 4 } },
};

export const ROLE_LIST: RoleDef[] = Object.values(ROLES);
