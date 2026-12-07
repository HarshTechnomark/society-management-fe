import type { FileRef } from '@/types/vendors';

/**
 * A file embedded in a module 21 detail (README 3.9): a link to its signed `url` (15 min, opens inline in a new
 * tab) when the API sent one, else the plain name (the file is not CLEAN yet, or the link is not available).
 */
export function FileRefLink({ file }: { file: FileRef }) {
  const name = file.name ?? `File ${file.id}`;
  if (!file.url) return <span>{name}</span>;
  return (
    <a href={file.url} target="_blank" rel="noreferrer" className="font-semibold text-navy hover:underline">
      {name}
    </a>
  );
}
