import { MonitorPlay, X } from 'lucide-react'
import { embedUrl, useYouTube } from '../stores/youtube'

/**
 * The YouTube player floats in the corner on every tab, so it keeps playing
 * wherever Jon is (YouTube's rules also require the player to stay visible).
 */
export function YouTubePlayer(): React.JSX.Element | null {
  const link = useYouTube((s) => s.playing)
  const close = useYouTube((s) => s.close)
  if (!link) return null
  return (
    <div className="yt-float">
      <div className="yt-float-head">
        <MonitorPlay size={13} />
        <span title={link.title}>{link.title}</span>
        <button className="icon-btn" onClick={close} title="Stop and close">
          <X size={13} />
        </button>
      </div>
      <iframe
        key={link.id}
        src={embedUrl(link)}
        title={link.title}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  )
}
