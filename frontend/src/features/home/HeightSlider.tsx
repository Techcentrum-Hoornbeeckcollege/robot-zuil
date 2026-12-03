import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { api } from '../../api/client';

/** At most one command per this many ms while dragging; the server allows 10/s. */
const SEND_EVERY_MS = 120;
const STEP = 10;

/**
 * "Hoogte": a narrow vertical slider for the piston, docked on the right edge
 * of every visitor screen. Top is 100 %, bottom is 0 %.
 *
 * Live while dragging: the latest value goes out at most every SEND_EVERY_MS,
 * and the final value is always sent when the finger lifts.
 */
export function HeightSlider() {
  const [position, setPosition] = useState(0);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);

  const track = useRef<HTMLDivElement>(null);
  const lastSent = useRef(0);
  const pending = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const sentValue = useRef(-1);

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
    if (value === null || value === sentValue.current) return;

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
      if (wait <= 0) flush();
      else if (timer.current === undefined) timer.current = window.setTimeout(flush, wait);
    },
    [flush],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const valueAt = (clientY: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return position;
    const ratio = (rect.bottom - clientY) / rect.height;
    return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  };

  const set = (value: number) => {
    const clamped = Math.min(100, Math.max(0, value));
    setPosition(clamped);
    queue(clamped);
  };

  return (
    <aside className="height" aria-label="Hoogte">
      <span className="height-label">Hoogte</span>
      <span className="height-value">{position}%</span>

      <button type="button" className="height-step" aria-label="Hoger" onClick={() => set(position + STEP)}>
        <ChevronUp />
      </button>

      <div
        ref={track}
        className={dragging ? 'height-track height-track-active' : 'height-track'}
        role="slider"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={position}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          set(valueAt(e.clientY));
        }}
        onPointerMove={(e) => {
          if (dragging) {
            const value = valueAt(e.clientY);
            setPosition(value);
            queue(value);
          }
        }}
        onPointerUp={(e) => {
          setDragging(false);
          pending.current = valueAt(e.clientY);
          flush();
        }}
        onPointerCancel={() => {
          setDragging(false);
          flush();
        }}
      >
        <div className="height-fill" style={{ height: `${position}%` }} />
        <div className="height-knob" style={{ bottom: `${position}%` }} />
      </div>

      <button type="button" className="height-step" aria-label="Lager" onClick={() => set(position - STEP)}>
        <ChevronDown />
      </button>

      {connected === false && <span className="height-offline">offline</span>}
    </aside>
  );
}
