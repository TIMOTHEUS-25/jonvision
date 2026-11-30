import { mergeAttributes, Node, NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import { CloudRainWind, Film, Image as ImageIcon, Music, Play, TriangleAlert } from 'lucide-react'
import { mediaUrl } from '../api'
import { useAmbience } from '../stores/ambience'
import { useLibrary } from '../stores/library'
import { useLive } from '../stores/live'
import { useMusic } from '../stores/music'

// A button inside a note that shows a library picture/video on the players'
// screen, or plays music or ambience. Saved in the note's HTML as
// <span data-cue="…">, which also reads sensibly in exports.

export type CueMode = 'show' | 'music' | 'ambience'

export function activateCue(itemId: string, mode: CueMode): void {
  const item = useLibrary.getState().byId.get(itemId)
  if (!item) return
  if (item.type !== 'audio') return useLive.getState().goLive(item)
  if (mode === 'ambience') void useAmbience.getState().play(itemId)
  else void useMusic.getState().play(itemId, [itemId])
}

function CueView({ node, selected }: NodeViewProps): React.JSX.Element {
  const itemId = node.attrs.itemId as string
  const mode = node.attrs.mode as CueMode
  const item = useLibrary((s) => s.byId.get(itemId))
  const live = useLive((s) => s.content?.itemId === itemId && !s.blackout)
  const playing = useMusic((s) => s.currentId === itemId && s.playing)
  const ambient = useAmbience((s) => s.currentId === itemId && s.playing)
  const name = item?.name ?? (node.attrs.name as string)
  const kind = item?.type ?? (node.attrs.kind as string)
  const Icon = !item ? TriangleAlert : kind === 'video' ? Film : kind === 'audio' ? (mode === 'ambience' ? CloudRainWind : Music) : ImageIcon
  const action = kind === 'audio' ? (mode === 'ambience' ? 'Ambience' : 'Play') : 'Show'
  const state = live ? ' live' : playing || ambient ? ' playing' : ''

  return (
    <NodeViewWrapper
      as="span"
      className={`cue${state}${selected ? ' selected' : ''}${item ? '' : ' missing'}`}
      contentEditable={false}
      data-drag-handle
      title={item ? `${action}: ${name}` : `“${name}” is no longer in your library`}
      onClick={(e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (item) activateCue(itemId, mode)
      }}
    >
      {item?.thumb ? <img className="cue-thumb" src={mediaUrl(item.thumb)} alt="" draggable={false} /> : <Icon size={13} className="cue-icon" />}
      <span className="cue-name">{name}</span>
      <span className="cue-action">
        <Play size={9} fill="currentColor" /> {live ? 'Live' : playing || ambient ? 'Playing' : action}
      </span>
    </NodeViewWrapper>
  )
}

export const MediaCue = Node.create({
  name: 'mediaCue',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      itemId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-cue'),
        renderHTML: (a) => ({ 'data-cue': a.itemId })
      },
      name: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-name') ?? el.textContent ?? '',
        renderHTML: (a) => ({ 'data-name': a.name })
      },
      kind: {
        default: 'image',
        parseHTML: (el) => el.getAttribute('data-kind') ?? 'image',
        renderHTML: (a) => ({ 'data-kind': a.kind })
      },
      mode: {
        default: 'show',
        parseHTML: (el) => el.getAttribute('data-mode') ?? 'show',
        renderHTML: (a) => ({ 'data-mode': a.mode })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-cue]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const symbol = node.attrs.kind === 'audio' ? '♪' : '▶'
    return ['span', mergeAttributes(HTMLAttributes, { class: 'cue' }), `${symbol} ${node.attrs.name}`]
  },

  renderText({ node }) {
    return String(node.attrs.name ?? '')
  },

  addNodeView() {
    return ReactNodeViewRenderer(CueView, { as: 'span' })
  }
})
