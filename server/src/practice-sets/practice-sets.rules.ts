import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/types/domain.types';

/** The columns of practice_sets the access rules need. */
export interface SetAccessRow {
  owner_id: string;
  is_published: boolean;
}

/**
 * Who may edit a general practice set: an admin edits every set, a teacher
 * only the sets they created. Students never manage sets.
 */
export function canManageSet(set: SetAccessRow, user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === Role.ADMIN) return true;
  return user.role === Role.TEACHER && set.owner_id === user.id;
}

/**
 * Who may practise a set: a published set is free for everyone, logged-out
 * visitors included; a draft only for the people who may edit it (preview).
 */
export function canPractiseSet(set: SetAccessRow, user: AuthUser | null): boolean {
  return set.is_published || canManageSet(set, user);
}
