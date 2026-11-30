import { NotebookPen } from 'lucide-react'

export function NotesPage(): React.JSX.Element {
  return (
    <div className="empty">
      <div className="empty-drop quiet">
        <NotebookPen size={30} />
        <h2>Notes are coming in the next update</h2>
        <p>
          Session notes with bold, italics, headings and pictures, saved right here in JonVision. Later you’ll be able to
          drop a map or a song into a note and click it to show or play it.
        </p>
      </div>
    </div>
  )
}
