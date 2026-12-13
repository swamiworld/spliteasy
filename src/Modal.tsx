import { ReactNode, useEffect, useState } from 'react';

let open = 0;

/** Stops the page behind a popup from scrolling while any popup is open. */
function useLockScroll() {
  useEffect(() => {
    if (open++ === 0) {
      const w = window.innerWidth - document.documentElement.clientWidth; // keep layout from shifting
      document.body.style.overflow = 'hidden';
      if (w > 0) document.body.style.paddingRight = `${w}px`;
    }
    return () => {
      if (--open === 0) { document.body.style.overflow = ''; document.body.style.paddingRight = ''; }
    };
  }, []);
}

const stack: object[] = []; // open popups, newest last

/** Bottom-sheet popup with a title and a ✕ in the top-right corner. Esc closes it (only the topmost, when popups are stacked). */
export default function Modal({ title, onClose, closeOnBackdrop = false, children }: {
  title: ReactNode; onClose: () => void; closeOnBackdrop?: boolean; children: ReactNode;
}) {
  useLockScroll();
  const [me] = useState(() => ({}));
  useEffect(() => {
    stack.push(me);
    return () => { stack.splice(stack.indexOf(me), 1); };
  }, [me]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && stack[stack.length - 1] === me && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose, me]);
  return (
    <div className="modal" onClick={closeOnBackdrop ? onClose : undefined}>
      <div className="card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="card-head">
          <h3>{title}</h3>
          <button className="xbtn" aria-label="Close" title="Close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
