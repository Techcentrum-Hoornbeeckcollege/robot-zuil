import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine } from 'lucide-react';
import { api } from '../../api/client';

function knobWidth(): number {
  return (Math.min(window.innerWidth, window.innerHeight) / 100) * 10;
}

/** At most one command per this many ms while dragging; the server allows 10/s. */
const SEND_EVERY_MS = 120;

/**
 * A big, chunky slider for the piston, made to look like a physical fader.
 *
 * Live while dragging: the latest position goes out at most every
 * SEND_EVERY_MS, and the final position is always sent when the finger lifts,
 * so the piston ends where the knob ends.
 */
export function PistonSlider() {
  const [position, setPosition] = useState(0);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);

  const track = useRef<HTMLDivElement>(null);
  const lastSent = useRef(0);
  const pending = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const sentValue = useRef<number>(-1);

  useEffect(() => {
    const controller = new AbortController();
    api
      .piston(controller.signal)
      .then((state) => {
        setPosition(state.position);
        sentValue.current = state.position;
        setConnected(state.connected);
      })
      .catch(() => setConnected(false));
    return () => controller.abort();
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;

    const value = pending.current;
    pending.current = null;
    if (value === null || value === sentValue.current) {
      return;
    }

    sentValue.current = value;
    lastSent.current = Date.now();
    api
      .setPiston(value)
      .then((state) => setConnected(state.connected))
      .catch(() => setConnected(false));
  }, []);

  const queue = useCallback(
    (value: number) => {
      pending.current = value;
      const wait = SEND_EVERY_MS - (Date.now() - lastSent.current);
      if (wait <= 0) {
        flush();
      } else if (timer.current === undefined) {
        timer.current = window.setTimeout(flush, wait);
      }
    },
    [flush],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const valueAt = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return position;
    // The knob centre travels from half a knob in to half a knob from the end,
    // so it never covers the step buttons.
    const knob = knobWidth();
    const ratio = (clientX - rect.left - knob / 2) / Math.max(1, rect.width - knob);
    return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  };

  const move = (clientX: number) => {
    const value = valueAt(clientX);
    setPosition(value);
    queue(value);
  };

  const step = (delta: number) => {
    const value = Math.min(100, Math.max(0, position + delta));
    setPosition(value);
    queue(value);
  };

  return (
    <section className="piston" aria-label="Zuiger bedienen">
      <div className="piston-head">
        <span className="piston-title">Zuiger</span>
        <span className="piston-value">{position}%</span>
        {connected === false && <span className="piston-offline">niet verbonden</span>}
      </div>

      <div className="piston-row">
        <button
          type="button"
          className="piston-step"
          aria-label="Omlaag"
          onClick={() => step(-10)}
        >
          <ArrowDownToLine />
        </button>

        <div
          ref={track}
          className={dragging ? 'piston-track piston-track-active' : 'piston-track'}
          role="slider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={position}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            move(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragging) move(e.clientX);
          }}
          onPointerUp={(e) => {
            setDragging(false);
            pending.current = valueAt(e.clientX);
            flush();
          }}
          onPointerCancel={() => {
            setDragging(false);
            flush();
          }}
        >
          <div className="piston-ticks">
            {Array.from({ length: 11 }, (_, i) => (
              <span key={i} className={i % 5 === 0 ? 'piston-tick piston-tick-major' : 'piston-tick'} />
            ))}
          </div>
          <div
            className="piston-fill"
            style={{ width: `calc(var(--knob) / 2 + (100% - var(--knob)) * ${position / 100})` }}
          />
          <div
            className="piston-knob"
            style={{ left: `calc(var(--knob) / 2 + (100% - var(--knob)) * ${position / 100})` }}
          >
            <span className="piston-grip" />
            <span className="piston-grip" />
            <span className="piston-grip" />
          </div>
        </div>

        <button
          type="button"
          className="piston-step"
          aria-label="Omhoog"
          onClick={() => step(10)}
        >
          <ArrowUpToLine />
        </button>
      </div>
    </section>
  );
}
