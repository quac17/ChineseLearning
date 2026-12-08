'use client';

import { PracticeSetsList } from '../../teacher/PracticeSetsList';
import { AdminOnly } from '../AdminOnly';

/** Every general practice set ("Bộ đề chung"), whoever created it. */
export default function AdminPracticeSetsPage() {
  return (
    <AdminOnly>
      <PracticeSetsList base="/admin/practice-sets" />
    </AdminOnly>
  );
}
