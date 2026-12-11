import { ReactNode, useEffect } from 'react';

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

/** Bottom-sheet popup with a title and a ✕ in the top-right corner. Esc also closes it. */
export default function Modal({ title, onClose, closeOnBackdrop = false, children }: {
  title: ReactNode; onClose: () => void; closeOnBackdrop?: boolean; children: ReactNode;
}) {
  useLockScroll();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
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
