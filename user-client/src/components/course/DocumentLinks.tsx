import type { DocumentLink } from '@/lib/types';
import s from './DocumentLinks.module.css';

/** External academic links on a document the viewer is allowed to open. */
export function DocumentLinks({ links }: { links: DocumentLink[] }) {
  if (links.length === 0) return null;
  return (
    <ul className={s.list}>
      {links.map((link, i) => (
        <li key={`${link.url}-${i}`}>
          <a href={link.url} target="_blank" rel="noopener noreferrer">
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
