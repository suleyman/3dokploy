import { useStore } from '../store';
import { fullscreenSupported, toggleFullscreen, useFullscreen } from './fullscreen';
import { ExpandIcon, FrameIcon, MinusIcon, PlusIcon, ResetIcon, ShrinkIcon } from './icons';

export function MapControls() {
  const cmd = useStore((s) => s.cameraCommand);
  const frame = useStore((s) => s.frame);
  const fullscreen = useFullscreen();

  return (
    <nav className="rail" aria-label="Camera controls">
      <div className="btn-group">
        <button type="button" className="icon-btn" onClick={() => cmd('zoomIn')} aria-label="Zoom in" title="Zoom in (+)">
          <PlusIcon width={14} height={14} />
        </button>
        <button type="button" className="icon-btn" onClick={() => cmd('zoomOut')} aria-label="Zoom out" title="Zoom out (-)">
          <MinusIcon width={14} height={14} />
        </button>
        <button type="button" className="icon-btn" onClick={() => cmd('reset')} aria-label="Reset view" title="Reset view (R)">
          <ResetIcon width={14} height={14} />
        </button>
        <button type="button" className="icon-btn" onClick={frame} aria-label="Fit frame" title="Fit frame (F)">
          <FrameIcon width={14} height={14} />
        </button>
        {fullscreenSupported() && (
          <button
            type="button"
            className={`icon-btn ${fullscreen ? 'is-on' : ''}`}
            onClick={toggleFullscreen}
            aria-pressed={fullscreen}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={fullscreen ? 'Exit fullscreen (Shift+F)' : 'Fullscreen (Shift+F)'}
          >
            {fullscreen ? <ShrinkIcon width={14} height={14} /> : <ExpandIcon width={14} height={14} />}
          </button>
        )}
      </div>
    </nav>
  );
}
