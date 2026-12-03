import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { ArrowBigUp, CornerDownLeft, Delete, KeyboardOff } from 'lucide-react';

type Field = HTMLInputElement | HTMLTextAreaElement;
type Page = 'letters' | 'symbols';

const TEXT_TYPES = new Set(['text', 'password', 'search', 'url', 'email', 'number', 'tel', '']);

const LETTERS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.'],
];

const SYMBOLS = [
  ['!', '@', '#', '€', '%', '&', '*', '(', ')', '='],
  ['-', '_', '+', '/', '\\', ':', ';', '"', "'", '?'],
  ['é', 'ë', 'è', 'ï', 'ó', 'ö', 'ü', 'á', 'ç'],
  ['<', '>', '[', ']', '{', '}', '|', '~', '$'],
];

const NUMPAD = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

function isField(element: Element | null): element is Field {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  return (
    element instanceof HTMLInputElement &&
    TEXT_TYPES.has(element.type) &&
    !element.readOnly &&
    !element.disabled
  );
}

/**
 * Types into the focused field the way a real keystroke would, so React's
 * onChange fires: the native value setter, then an input event.
 */
function insert(field: Field, text: string | null) {
  const value = field.value;
  // type=number has no selection API; it always edits at the end.
  let start = value.length;
  let end = value.length;
  try {
    start = field.selectionStart ?? value.length;
    end = field.selectionEnd ?? value.length;
  } catch {
    // number inputs throw on selectionStart in some browsers
  }

  let next: string;
  let caret: number;
  if (text === null) {
    if (start === end && start > 0) start -= 1;
    next = value.slice(0, start) + value.slice(end);
    caret = start;
  } else {
    next = value.slice(0, start) + text + value.slice(end);
    caret = start + text.length;
  }

  const proto = field instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, next);
  field.dispatchEvent(new Event('input', { bubbles: true }));

  try {
    field.setSelectionRange(caret, caret);
  } catch {
    // not supported on number inputs
  }
}

interface Props {
  /** Only fields inside this element get the keyboard. */
  scope: RefObject<HTMLElement | null>;
}

/**
 * A Dutch QWERTY keyboard docked at the bottom of the screen. Appears when a
 * text field inside `scope` gets focus; numeric fields get a number pad.
 * Keys never take focus (pointerdown is cancelled), so the caret stays put.
 */
export function OnScreenKeyboard({ scope }: Props) {
  const [field, setField] = useState<Field | null>(null);
  const [page, setPage] = useState<Page>('letters');
  const [shift, setShift] = useState(false);

  useEffect(() => {
    const root = scope.current;
    if (!root) return;

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Element | null;
      if (isField(target)) {
        setField(target);
        window.setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Element | null;
      if (!isField(next) || !root.contains(next)) setField(null);
    };

    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    return () => {
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
    };
  }, [scope]);

  useEffect(() => {
    document.body.classList.toggle('osk-open', field !== null);
    return () => document.body.classList.remove('osk-open');
  }, [field]);

  if (!field) return null;

  const numeric =
    field.inputMode === 'numeric' || field.inputMode === 'decimal' || field.type === 'number';

  const type = (text: string | null) => insert(field, text);
  const press = (key: string) => {
    type(shift ? key.toUpperCase() : key);
    if (shift) setShift(false);
  };
  const close = () => {
    field.blur();
    setField(null);
  };
  const enter = () => {
    if (field instanceof HTMLTextAreaElement) {
      type('\n');
    } else {
      close();
    }
  };

  const keep = (event: React.PointerEvent) => event.preventDefault();

  return (
    <div className="osk" onPointerDown={keep} role="group" aria-label="Schermtoetsenbord">
      {numeric ? (
        <div className="osk-numpad">
          {NUMPAD.map((row, i) => (
            <div key={i} className="osk-row">
              {row.map((key) => (
                <button key={key} type="button" className="osk-key" onClick={() => type(key)}>
                  {key}
                </button>
              ))}
            </div>
          ))}
          <div className="osk-row">
            <button type="button" className="osk-key osk-key-wide" onClick={() => type(null)}>
              <Delete />
            </button>
            <button type="button" className="osk-key" onClick={() => type('0')}>
              0
            </button>
            <button type="button" className="osk-key osk-key-primary" onClick={close}>
              Klaar
            </button>
          </div>
        </div>
      ) : (
        <div className="osk-full">
          {(page === 'letters' ? LETTERS : SYMBOLS).map((row, i) => (
            <div key={i} className="osk-row">
              {i === 3 && page === 'letters' && (
                <button
                  type="button"
                  className={shift ? 'osk-key osk-key-wide osk-key-on' : 'osk-key osk-key-wide'}
                  aria-label="Hoofdletter"
                  onClick={() => setShift((s) => !s)}
                >
                  <ArrowBigUp />
                </button>
              )}
              {row.map((key) => (
                <button key={key} type="button" className="osk-key" onClick={() => press(key)}>
                  {shift ? key.toUpperCase() : key}
                </button>
              ))}
              {i === 0 && (
                <button
                  type="button"
                  className="osk-key osk-key-wide"
                  aria-label="Wissen"
                  onClick={() => type(null)}
                >
                  <Delete />
                </button>
              )}
              {i === 3 && (
                <button
                  type="button"
                  className="osk-key osk-key-wide"
                  aria-label="Enter"
                  onClick={enter}
                >
                  <CornerDownLeft />
                </button>
              )}
            </div>
          ))}
          <div className="osk-row">
            <button
              type="button"
              className="osk-key osk-key-wide"
              onClick={() => setPage((p) => (p === 'letters' ? 'symbols' : 'letters'))}
            >
              {page === 'letters' ? '?#é' : 'abc'}
            </button>
            <button type="button" className="osk-key" onClick={() => type('@')}>
              @
            </button>
            <button type="button" className="osk-key osk-key-space" onClick={() => type(' ')}>
              spatie
            </button>
            <button type="button" className="osk-key" onClick={() => type('-')}>
              -
            </button>
            <button type="button" className="osk-key" onClick={() => type('.nl')}>
              .nl
            </button>
            <button
              type="button"
              className="osk-key osk-key-wide osk-key-primary"
              aria-label="Toetsenbord sluiten"
              onClick={close}
            >
              <KeyboardOff /> Klaar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
