'use client';

import { Suspense } from 'react';
import { Skeleton } from '@/components/ui';
import { PracticeRoute } from '@/components/practice/PracticeRoute';

/** General sets list or one session; lesson practice lives in the lesson player. */
export default function FlashcardsPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <PracticeRoute mode="flashcards" />
    </Suspense>
  );
}
