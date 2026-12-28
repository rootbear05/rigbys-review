// The way in: "Add files" buttons, and what a screen says while there is nothing to study yet.
import type { ReactNode } from 'react';
import { openImport } from '@/features/importer/importStore';
import { play } from '@/services/sound';
import { PixelIcon } from './PixelIcon';
import { Empty } from './ui';

export function AddFilesButton({ subjectId, label = 'Add files', className = 'btn primary' }: { subjectId?: number | null; label?: string; className?: string }) {
  return (
    <button className={className} onClick={() => { play('click'); openImport(subjectId); }} title="Turn your files into lessons, questions and flashcards">
      <PixelIcon name="add" size={16} />{label}
    </button>
  );
}

export function NoFiles({ title = 'Nothing to study yet', children, subjectId, icon = 'library' }: { title?: string; children?: ReactNode; subjectId?: number | null; icon?: string }) {
  return (
    <Empty title={title} icon={<PixelIcon name={icon} size={48} />}>
      <p className="no-files-text">{children ?? 'Add a PDF, slides, a document or a photo of your notes. It becomes lessons, practice questions, flashcards and games.'}</p>
      <AddFilesButton subjectId={subjectId} />
    </Empty>
  );
}
