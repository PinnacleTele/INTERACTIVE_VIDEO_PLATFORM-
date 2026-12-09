import { useAppSelector } from '../store';
import type { Role } from '../api/types';

const rank: Record<Role, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

export function useCan(min: Role) {
  const role = useAppSelector((s) => s.auth.user?.role);
  return !!role && rank[role] >= rank[min];
}
