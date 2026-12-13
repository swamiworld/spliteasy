import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';

/** True when the browser can use a camera and the device seems to have one. */
export async function hasCamera(): Promise<boolean> {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) return false; // old browser, or not on https
  try { return (await md.enumerateDevices()).some((d) => d.kind === 'videoinput'); }
  catch { return true; } // can't tell: offer it and report any failure when opened
}

function cameraError(e: any): string {
  switch (e?.name) {
    case 'NotAllowedError': case 'SecurityError':
      return 'Camera access was blocked. Allow the camera for this site in your browser settings, then try again.';
    case 'NotFoundError': case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError': case 'AbortError':
      return 'The camera is busy in another app. Close that app and try again.';
    default:
      return 'Could not start the camera.';
  }
}

/** Live camera view: frame the bill, capture, then retake or use the shot. Hands back a JPEG blob. */
export default function Camera({ onShot, onClose }: { onShot: (photo: Blob) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [cameras, setCameras] = useState<string[]>([]); // device ids, known once permission is granted
  const [want, setWant] = useState<string | null>(null); // camera asked for; null: the browser picks, preferring the back one
  const [current, setCurrent] = useState(''); // camera actually showing
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);

  // Start (or restart) the stream; stop it when leaving, switching camera, or showing a taken shot.
  useEffect(() => {
    if (shot) return;
    let stream: MediaStream | null = null;
    let live = true;
    setReady(false);
    navigator.mediaDevices.getUserMedia({
      video: { ...(want ? { deviceId: { exact: want } } : { facingMode: { ideal: 'environment' } }), width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    }).then(async (s) => {
      if (!live) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      const v = video.current!;
      v.srcObject = s;
      await v.play().catch(() => {});
      setReady(true);
      setErr('');
      setCurrent(s.getVideoTracks()[0]?.getSettings().deviceId ?? '');
      // The full camera list is only available once permission is granted.
      navigator.mediaDevices.enumerateDevices()
        .then((ds) => live && setCameras(ds.filter((d) => d.kind === 'videoinput').map((d) => d.deviceId).filter(Boolean)))
        .catch(() => {});
    }).catch((e) => live && setErr(cameraError(e)));
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  }, [want, shot]);

  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => b ? setShot({ blob: b, url: URL.createObjectURL(b) }) : setErr('Could not take the photo.'), 'image/jpeg', 0.92);
  }

  return (
    <Modal title="Take photo of bill" onClose={onClose}>
      <div className="camera">
        {shot
          ? <img src={shot.url} alt="Captured bill" />
          : <video ref={video} playsInline muted autoPlay />}
        {!shot && !ready && !err && <p className="camera-msg muted">Starting camera…</p>}
        {err && <p className="camera-msg err">{err}</p>}
      </div>
      <div className="row camera-actions">
        {shot ? (
          <>
            <button className="primary" onClick={() => onShot(shot.blob)}>Use photo</button>
            <button onClick={() => setShot(null)}>Retake</button>
          </>
        ) : (
          <>
            {!err && <button className="primary" disabled={!ready} onClick={capture}>Capture</button>}
            {cameras.length > 1 && <button disabled={!ready} onClick={() => setWant(cameras[(cameras.indexOf(current) + 1) % cameras.length])}>Switch camera</button>}
            <button onClick={onClose}>Cancel</button>
          </>
        )}
      </div>
    </Modal>
  );
}
