import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import { CharacterCount, Placeholder } from '@tiptap/extensions'
import { Editor, EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Check,
  ChevronDown,
  Download,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  MonitorUp,
  MoreHorizontal,
  Quote,
  SquareLibrary,
  Redo2,
  Star,
  Strikethrough,
  TriangleAlert,
  Underline,
  Undo2
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { NotePatch } from '../../../shared/api'
import { tagColor, tagName } from '../../../shared/tags'
import type { Note, NoteExportFormat } from '../../../shared/types'
import { api, mediaUrl } from '../api'
import { timeAgo } from '../format'
import { folderTrail, useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useNotes } from '../stores/notes'
import { useUI } from '../stores/ui'
import { kb, words } from '../platform'
import { LoadingArea, Spinner } from './controls'
import { LibraryPicker } from './LibraryPicker'
import { MediaCue } from './MediaCue'

const TEXT_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Red', value: '#e5484d' },
  { label: 'Orange', value: '#f76b15' },
  { label: 'Gold', value: '#d4a10a' },
  { label: 'Green', value: '#30a46c' },
  { label: 'Blue', value: '#3e8ed0' },
  { label: 'Purple', value: '#8e4ec6' },
  { label: 'Grey', value: '#8b8d98' }
]
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48]
const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp'
}
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|tiff?)$/i

/** Loads a note's text, then shows the editor. Remounted for each note so undo never crosses notes. */
export function NoteEditor({ note }: { note: Note }): React.JSX.Element {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void api.notes.read(note.id).then((h) => alive && setHtml(h))
    return () => {
      alive = false
    }
  }, [note.id])
  if (html === null) return <LoadingArea />
  return <LoadedEditor note={note} initialHtml={html} />
}

function LoadedEditor({ note, initialHtml }: { note: Note; initialHtml: string }): React.JSX.Element {
  const [title, setTitle] = useState(note.title)
  const titleRef = useRef<HTMLInputElement>(null)
  const pending = useRef<NotePatch>({})
  const timer = useRef<number | null>(null)
  const focusTitle = useNotes((s) => s.focusTitle)
  const { setSaveState, setText } = useNotes.getState()

  const flush = useCallback(
    async (sync = false): Promise<void> => {
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = null
      const patch = pending.current
      if (!Object.keys(patch).length) return
      pending.current = {}
      if (sync) {
        api.notes.saveSync(note.id, patch)
        setSaveState('saved')
        return
      }
      try {
        await api.notes.save(note.id, patch)
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    },
    [note.id, setSaveState]
  )

  const queue = useCallback(
    (patch: NotePatch): void => {
      pending.current = { ...pending.current, ...patch }
      setSaveState('saving')
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), 500)
    },
    [flush, setSaveState]
  )

  // Never lose the last few keystrokes: save straight away on switching notes or closing.
  useEffect(() => {
    const onUnload = (): void => void flush(true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      void flush(true)
    }
  }, [flush])

  const editorRef = useRef<Editor | null>(null)
  const insertImages = useCallback(async (rels: string[], pos?: number): Promise<void> => {
    const editor = editorRef.current
    if (!editor || !rels.length) return
    const nodes = rels.map((rel) => ({ type: 'image', attrs: { src: mediaUrl(rel) } }))
    if (pos !== undefined) editor.chain().focus().insertContentAt(pos, nodes).run()
    else editor.chain().focus().insertContent(nodes).run()
  }, [])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, code: false, codeBlock: false, link: false }),
      TextStyle,
      Color,
      FontSize,
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({
        inline: false,
        allowBase64: false,
        resize: {
          enabled: true,
          directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
          minWidth: 80,
          minHeight: 40,
          alwaysPreserveAspectRatio: true
        }
      }),
      MediaCue,
      Placeholder.configure({ placeholder: 'Start writing… Paste or drop pictures straight in.' }),
      CharacterCount
    ],
    content: initialHtml,
    editorProps: {
      attributes: { class: 'note-content', spellcheck: 'true' },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => IMAGE_TYPES[f.type])
        if (!files.length) return false
        void (async () => {
          const rels: string[] = []
          for (const f of files) {
            rels.push(await api.notes.addImage({ bytes: new Uint8Array(await f.arrayBuffer()), ext: IMAGE_TYPES[f.type] }))
          }
          await insertImages(rels)
        })()
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false
        const files = Array.from(event.dataTransfer?.files ?? [])
        if (!files.length) return false
        // Files dropped on a note go into the note, never into the library.
        event.preventDefault()
        const images = files.filter((f) => IMAGE_EXT.test(f.name))
        if (images.length < files.length) {
          useUI.getState().toast('Only pictures can go into a note', { tone: 'warn' })
        }
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        void (async () => {
          const rels: string[] = []
          for (const f of images) {
            try {
              rels.push(await api.notes.addImage({ path: api.getPathForFile(f) }))
            } catch {
              useUI.getState().toast(`Couldn't add “${f.name}”`, { tone: 'warn' })
            }
          }
          await insertImages(rels, pos)
        })()
        return true
      }
    },
    onUpdate: ({ editor }) => {
      const text = editor.getText({ blockSeparator: '\n' })
      setText(note.id, text)
      queue({ html: editor.getHTML(), text })
    }
  })
  editorRef.current = editor

  useEffect(() => {
    if (focusTitle && titleRef.current) {
      titleRef.current.focus()
      titleRef.current.select()
    }
  }, [focusTitle])

  return (
    <div className="note-editor">
      <Toolbar editor={editor} note={note} onInsertImages={insertImages} flush={flush} />
      <div className="note-scroll" onMouseDown={(e) => e.target === e.currentTarget && editor.commands.focus('end')}>
        <div className="note-paper">
          <input
            ref={titleRef}
            className="note-title"
            value={title}
            placeholder="Untitled note"
            spellCheck
            onChange={(e) => {
              setTitle(e.target.value)
              queue({ title: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault()
                editor.commands.focus('start')
              }
            }}
          />
          <NoteMeta note={note} />
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}

function NoteMeta({ note }: { note: Note }): React.JSX.Element {
  const foldersById = useLibrary((s) => s.foldersById)
  const tagsById = useLibrary((s) => s.tagsById)
  const folder = note.folderIds.find((id) => foldersById.has(id))
  return (
    <div className="note-meta">
      <span>Edited {timeAgo(note.updatedAt)}</span>
      {folder && (
        <span>
          in{' '}
          {folderTrail(folder, foldersById)
            .map((f) => f.name)
            .join(' / ')}
        </span>
      )}
      {note.tagIds.map((id) => {
        const tag = tagsById.get(id)
        return tag ? (
          <span key={id} className="note-tag">
            <i style={{ background: tagColor(tag.color).hex }} />
            {tagName(tag)}
          </span>
        ) : null
      })}
      {note.favorite && <Star size={12} className="note-fav" fill="currentColor" />}
    </div>
  )
}

/** A button that opens a small panel below it, closing on any click outside. */
function Popover({
  button,
  title,
  children
}: {
  button: React.ReactNode
  title: string
  children: (close: () => void) => React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])
  return (
    <div className="popover-wrap" ref={ref}>
      <button
        className={'tb-btn tb-drop' + (open ? ' on' : '')}
        title={title}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {button}
        <ChevronDown size={11} />
      </button>
      {open && <div className="popover">{children(() => setOpen(false))}</div>}
    </div>
  )
}

function Toolbar({
  editor,
  note,
  onInsertImages,
  flush
}: {
  editor: Editor
  note: Note
  onInsertImages: (rels: string[]) => Promise<void>
  flush: () => Promise<void>
}): React.JSX.Element {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      highlight: e.isActive('highlight'),
      style: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : 'p',
      fontSize: ((e.getAttributes('textStyle').fontSize as string | undefined) ?? '').replace('px', ''),
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      words: (e.storage as { characterCount?: { words(): number } }).characterCount?.words() ?? 0
    })
  })
  const saveState = useNotes((st) => st.saveState)
  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()
  const view = useNotes((st) => st.view)
  const [picking, setPicking] = useState(false)

  /** The selected text, or (with nothing selected) the read-aloud quote or paragraph the cursor is in. */
  const showTextOnScreen = (): void => {
    const { state } = editor
    const { from, to, empty, $from } = state.selection
    let text = ''
    if (!empty) text = state.doc.textBetween(from, to, '\n', ' ')
    else {
      for (let d = $from.depth; d > 0 && !text; d--) {
        const node = $from.node(d)
        if (node.type.name === 'blockquote') text = node.textBetween(0, node.content.size, '\n', ' ')
      }
      if (!text) text = $from.parent.textContent
    }
    text = text.trim()
    if (!text) {
      useUI.getState().toast('Select some text first, or click inside a quote', { tone: 'warn' })
      return
    }
    useLive.getState().showText(text)
  }

  const btn = (active: boolean, title: string, onClick: () => void, icon: React.ReactNode, disabled = false): React.JSX.Element => (
    <button
      className={'tb-btn' + (active ? ' on' : '')}
      title={title}
      disabled={disabled}
      // Keep the text selection when clicking toolbar buttons.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </button>
  )

  const doExport = async (format: NoteExportFormat): Promise<void> => {
    await flush() // export what's on screen, including the last few keystrokes
    const path = await api.notes.export(note.id, format)
    if (path) {
      const name = path.split('/').pop()
      useUI.getState().toast(`Saved “${name}”`, { action: { label: words.showInFileManager, run: () => api.showInFinder(path) } })
    }
  }

  return (
    <div className="note-toolbar">
      <select
        className="select tb-select"
        value={s.style}
        title="Text style"
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') chain().setParagraph().run()
          else chain().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run()
        }}
      >
        <option value="p">Body</option>
        <option value="h1">Title</option>
        <option value="h2">Heading</option>
        <option value="h3">Subheading</option>
      </select>
      <select
        className="select tb-select tb-size"
        value={s.fontSize}
        title="Text size"
        onChange={(e) => {
          const v = e.target.value
          if (!v) chain().unsetFontSize().run()
          else chain().setFontSize(`${v}px`).run()
        }}
      >
        <option value="">Size</option>
        {SIZES.map((n) => (
          <option key={n} value={String(n)}>
            {n}
          </option>
        ))}
      </select>
      <span className="tb-sep" />
      {btn(s.bold, kb('Bold (⌘B)'), () => chain().toggleBold().run(), <Bold size={15} />)}
      {btn(s.italic, kb('Italic (⌘I)'), () => chain().toggleItalic().run(), <Italic size={15} />)}
      {btn(s.underline, kb('Underline (⌘U)'), () => chain().toggleUnderline().run(), <Underline size={15} />)}
      {btn(s.strike, 'Strikethrough', () => chain().toggleStrike().run(), <Strikethrough size={15} />)}
      <Popover
        title="Text colour"
        button={
          <span className="tb-color" style={{ borderBottomColor: s.color || 'var(--text)' }}>
            A
          </span>
        }
      >
        {(close) => (
          <div className="color-grid">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.label}
                className="color-swatch"
                title={c.label}
                style={{ background: c.value || 'var(--text)' }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (c.value) chain().setColor(c.value).run()
                  else chain().unsetColor().run()
                  close()
                }}
              >
                {(s.color || '') === c.value && <Check size={12} />}
              </button>
            ))}
          </div>
        )}
      </Popover>
      {btn(s.highlight, 'Highlight', () => chain().toggleHighlight().run(), <Highlighter size={15} />)}
      <span className="tb-sep" />
      {btn(s.bullet, 'Bulleted list', () => chain().toggleBulletList().run(), <List size={16} />)}
      {btn(s.ordered, 'Numbered list', () => chain().toggleOrderedList().run(), <ListOrdered size={16} />)}
      {btn(s.task, 'Checklist', () => chain().toggleTaskList().run(), <ListChecks size={16} />)}
      {btn(s.quote, 'Quote (for read-aloud text)', () => chain().toggleBlockquote().run(), <Quote size={15} />)}
      {btn(false, 'Divider', () => chain().setHorizontalRule().run(), <Minus size={16} />)}
      <span className="tb-sep" />
      {btn(false, 'Insert picture', () => void api.notes.pickImages().then(onInsertImages), <ImagePlus size={16} />)}
      <button
        className="tb-btn tb-labelled"
        title="Add a picture, video or track from your library as a button you can click during the session"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setPicking(true)}
      >
        <SquareLibrary size={15} /> From library
      </button>
      <button
        className="tb-btn tb-labelled tb-show"
        title="Show the selected text (or the quote you're in) on the players' screen"
        onMouseDown={(e) => e.preventDefault()}
        onClick={showTextOnScreen}
      >
        <MonitorUp size={15} /> Show on screen
      </button>
      <span className="tb-sep" />
      {btn(false, kb('Undo (⌘Z)'), () => chain().undo().run(), <Undo2 size={15} />, !s.canUndo)}
      {btn(false, kb('Redo (⇧⌘Z)'), () => chain().redo().run(), <Redo2 size={15} />, !s.canRedo)}

      <div className="spacer" />
      <span className="tb-status" title={`${s.words} words`}>
        {saveState === 'saving' ? (
          <>
            <Spinner size={11} delayed /> Saving…
          </>
        ) : saveState === 'error' ? (
          <span className="warn-text">
            <TriangleAlert size={12} /> Not saved
          </span>
        ) : (
          'Saved'
        )}
      </span>
      <Popover title={`Save to your ${words.computer} or print`} button={<><Download size={15} /> Export</>}>
        {(close) => (
          <div className="menu-list">
            {(
              [
                ['pdf', 'PDF'],
                ['docx', 'Word document'],
                ['html', 'Web page'],
                ['print', 'Print…']
              ] as [NoteExportFormat, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                onClick={() => {
                  close()
                  void doExport(f)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </Popover>
      <button
        className="tb-btn"
        title="Tags, folders, favourites and more"
        onClick={() => api.notes.showMenu(note.id, { folderId: view.kind === 'folder' ? view.id : null })}
      >
        <MoreHorizontal size={16} />
      </button>
      {picking && (
        <LibraryPicker
          onClose={() => {
            setPicking(false)
            editor.commands.focus()
          }}
          onPick={(item, mode) => {
            setPicking(false)
            chain()
              .insertContent([
                { type: 'mediaCue', attrs: { itemId: item.id, name: item.name, kind: item.type, mode } },
                { type: 'text', text: ' ' }
              ])
              .run()
          }}
        />
      )}
    </div>
  )
}
